import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Router } from 'express';
import type { Response } from 'express';
import {
  backupsDir,
  createDatabaseBackup,
  db,
  getDbFilePath,
  getSetting,
  setSetting,
  uploadsRoot,
} from '../db.ts';
import {
  DEFAULT_ADMIN_PERMISSIONS,
  DEFAULT_HEAD_ADMIN_PERMISSIONS,
  DEFAULT_HELPER_MODERATOR_PERMISSIONS,
  DEFAULT_MODERATOR_PERMISSIONS,
  getEditorPortalPermissions,
  isUserOnline,
  logAdminAction,
  normalizeRole,
  optionalAuth,
  recordSecurityEvent,
  recordTelemetryEvent,
  requireOwner,
  requireStaff,
  syncUserRoleRow,
  verifyOwnerStepUp,
} from '../security.ts';
import type { AuthedRequest } from '../security.ts';
import { getRealtimeStats, isUserSocketOnline } from '../ws.ts';

function dirSizeBytes(dirPath: string): { bytes: number; files: number } {
  if (!fs.existsSync(dirPath)) return { bytes: 0, files: 0 };
  let bytes = 0;
  let files = 0;
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  for (const e of entries) {
    const full = path.join(dirPath, e.name);
    if (e.isDirectory()) {
      const sub = dirSizeBytes(full);
      bytes += sub.bytes;
      files += sub.files;
    } else if (e.isFile()) {
      try {
        bytes += fs.statSync(full).size;
        files += 1;
      } catch {
        // ignore transient file
      }
    }
  }
  return { bytes, files };
}

export function createGovernanceRouter() {
  const router = Router();

  // ==================== HONEST PWA TELEMETRY PING ====================
  router.post('/telemetry/pwa', optionalAuth, (req: AuthedRequest, res: Response) => {
    const eventName = typeof req.body?.event === 'string' ? req.body.event.slice(0, 60) : 'visit';
    recordTelemetryEvent({
      kind: 'pwa',
      route: `/pwa/${eventName}`,
      statusCode: 200,
      durationMs: 0,
      message: eventName,
      userId: req.authUser?.id ?? null,
    });
    res.json({ ok: true });
  });

  // ==================== 1.2 LIVE USER ACTIVITY ====================
  router.get('/owner/live-activity', requireOwner, (_req: AuthedRequest, res: Response) => {
    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();

    const activeSessions = db
      .prepare(
        `SELECT s.device_label, s.ip_address, s.last_active_at, s.created_at,
                u.id AS user_id, u.username, u.role, u.avatar_url, u.last_seen_at, u.show_online_status
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.revoked = 0 AND s.expires_at > ?
         ORDER BY COALESCE(s.last_active_at, s.created_at) DESC LIMIT 80`
      )
      .all(new Date().toISOString()) as Record<string, unknown>[];

    const recentRegistrations = db
      .prepare(
        `SELECT id, username, role, email_verified, created_at
         FROM users WHERE created_at >= ? ORDER BY created_at DESC LIMIT 20`
      )
      .all(dayAgo) as Record<string, unknown>[];

    const logins24h = (db.prepare('SELECT COUNT(*) as c FROM login_logs WHERE success = 1 AND created_at >= ?').get(dayAgo) as { c: number }).c;
    const failed1h = (db.prepare('SELECT COUNT(*) as c FROM login_logs WHERE success = 0 AND created_at >= ?').get(hourAgo) as { c: number }).c;

    const rtStats = getRealtimeStats();

    res.json({
      onlineSockets: rtStats.activeSocketsCount,
      activeSessionsCount: activeSessions.length,
      logins24h,
      failedLogins1h: failed1h,
      sessions: activeSessions.map((s) => ({
        userId: String(s.user_id),
        username: String(s.username),
        role: normalizeRole(s.role),
        avatarUrl: String(s.avatar_url ?? ''),
        deviceLabel: String(s.device_label || 'Ismeretlen eszköz'),
        ipAddress: String(s.ip_address || ''),
        lastActiveAt: String(s.last_active_at || s.created_at),
        isOnline:
          isUserSocketOnline(String(s.user_id)) ||
          isUserOnline(s.last_seen_at ? String(s.last_seen_at) : null, Number(s.show_online_status ?? 1)),
      })),
      recentRegistrations: recentRegistrations.map((r) => ({
        id: String(r.id),
        username: String(r.username),
        role: normalizeRole(r.role),
        emailVerified: Number(r.email_verified) === 1,
        createdAt: String(r.created_at),
      })),
    });
  });

  // ==================== 1.3 REAL-TIME SYSTEM MONITOR ====================
  router.get('/owner/monitor', requireOwner, (_req: AuthedRequest, res: Response) => {
    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const errors24h = (db.prepare('SELECT COUNT(*) as c FROM system_errors WHERE created_at >= ?').get(dayAgo) as { c: number }).c;
    const recentErrors = db
      .prepare('SELECT id, source, message, created_at FROM system_errors ORDER BY created_at DESC LIMIT 25')
      .all() as Record<string, unknown>[];

    const dbErrors24h = (
      db.prepare("SELECT COUNT(*) as c FROM system_telemetry WHERE kind = 'db_error' AND created_at >= ?").get(dayAgo) as { c: number }
    ).c;
    const apiErrors24h = (
      db.prepare("SELECT COUNT(*) as c FROM system_telemetry WHERE kind = 'error' AND created_at >= ?").get(dayAgo) as { c: number }
    ).c;
    const avgLatencyRow = db
      .prepare("SELECT COALESCE(AVG(duration_ms), 0) as avg_ms, COALESCE(MAX(duration_ms), 0) as max_ms, COUNT(*) as reqs FROM system_telemetry WHERE kind = 'request' AND created_at >= ?")
      .get(dayAgo) as { avg_ms: number; max_ms: number; reqs: number };

    const slowRoutes = db
      .prepare(
        `SELECT route, ROUND(AVG(duration_ms), 1) as avg_ms, MAX(duration_ms) as max_ms, COUNT(*) as hits
         FROM system_telemetry
         WHERE kind = 'request' AND created_at >= ? AND duration_ms > 150
         GROUP BY route ORDER BY avg_ms DESC LIMIT 10`
      )
      .all(dayAgo) as Record<string, unknown>[];

    const uploadStats = db
      .prepare(
        `SELECT COUNT(*) as total, SUM(CASE WHEN status_code >= 400 THEN 1 ELSE 0 END) as failed
         FROM system_telemetry WHERE kind = 'upload' AND created_at >= ?`
      )
      .get(dayAgo) as { total: number; failed: number };

    const pwaEvents = db
      .prepare(
        `SELECT message, COUNT(*) as cnt
         FROM system_telemetry WHERE kind = 'pwa' AND created_at >= ?
         GROUP BY message`
      )
      .all(dayAgo) as { message: string; cnt: number }[];

    // 7-day telemetry chart
    const chartSeries: { label: string; requests: number; errors: number; avgMs: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400_000);
      const day = d.toISOString().slice(0, 10);
      const start = `${day}T00:00:00`;
      const end = `${day}T23:59:59.999Z`;
      const r = db
        .prepare("SELECT COUNT(*) as c, COALESCE(AVG(duration_ms), 0) as avg_ms FROM system_telemetry WHERE kind = 'request' AND created_at BETWEEN ? AND ?")
        .get(start, end) as { c: number; avg_ms: number };
      const e = (db.prepare('SELECT COUNT(*) as c FROM system_errors WHERE created_at BETWEEN ? AND ?').get(start, end) as { c: number }).c;
      chartSeries.push({
        label: day.slice(5),
        requests: r.c,
        errors: e,
        avgMs: Math.round(r.avg_ms),
      });
    }

    res.json({
      summary: {
        requests24h: avgLatencyRow.reqs,
        avgLatencyMs: Math.round(avgLatencyRow.avg_ms),
        maxLatencyMs: Math.round(avgLatencyRow.max_ms),
        errors24h,
        apiErrors24h,
        dbErrors24h,
        uploadsTotal24h: Number(uploadStats?.total ?? 0),
        uploadsFailed24h: Number(uploadStats?.failed ?? 0),
      },
      slowRoutes: slowRoutes.map((s) => ({
        route: String(s.route),
        avgMs: Number(s.avg_ms),
        maxMs: Math.round(Number(s.max_ms)),
        hits: Number(s.hits),
      })),
      pwaEvents,
      recentErrors: recentErrors.map((e) => ({
        id: String(e.id),
        source: String(e.source),
        message: String(e.message),
        createdAt: String(e.created_at),
      })),
      chartSeries,
    });
  });

  // ==================== 1.15 REAL OPERATIONS DASHBOARD ====================
  router.get('/owner/ops-dashboard', requireOwner, (_req: AuthedRequest, res: Response) => {
    const memTotal = os.totalmem();
    const memFree = os.freemem();
    const procMem = process.memoryUsage();
    const dbFile = getDbFilePath();
    const dbSizeBytes = fs.existsSync(dbFile) ? fs.statSync(dbFile).size : 0;
    const uploadsInfo = dirSizeBytes(uploadsRoot);
    const backupsInfo = dirSizeBytes(backupsDir);
    const rtStats = getRealtimeStats();

    // Check real DB health
    let dbHealthy = true;
    try {
      db.prepare('SELECT 1').get();
    } catch {
      dbHealthy = false;
    }

    res.json({
      runtime: {
        nodeVersion: process.version,
        platform: `${os.platform()} ${os.arch()}`,
        uptimeSeconds: Math.round(process.uptime()),
        loadAvg: os.loadavg().map((n) => Number(n.toFixed(2))),
        cpuCores: os.cpus().length,
      },
      memory: {
        systemTotalMb: Math.round(memTotal / (1024 * 1024)),
        systemUsedMb: Math.round((memTotal - memFree) / (1024 * 1024)),
        processRssMb: Math.round(procMem.rss / (1024 * 1024)),
        processHeapUsedMb: Math.round(procMem.heapUsed / (1024 * 1024)),
      },
      storage: {
        dbHealthy,
        dbSizeMb: Number((dbSizeBytes / (1024 * 1024)).toFixed(2)),
        uploadsFiles: uploadsInfo.files,
        uploadsSizeMb: Number((uploadsInfo.bytes / (1024 * 1024)).toFixed(2)),
        backupsSizeMb: Number((backupsInfo.bytes / (1024 * 1024)).toFixed(2)),
        externalDiskTotal: 'Nem mérhető',
      },
      realtime: {
        onlineUsers: rtStats.onlineUsersCount,
        activeCalls: rtStats.activeCallsCount,
        webPushConfigured: Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY),
        smtpConfigured: Boolean(process.env.SMTP_HOST),
        stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
      },
    });
  });

  // ==================== 1.10 & #12 & #13 SECURITY CENTER & ABUSE ALERTS ====================
  router.get('/owner/security-center', requireOwner, (_req: AuthedRequest, res: Response) => {
    const events = db
      .prepare('SELECT * FROM security_events ORDER BY created_at DESC LIMIT 80')
      .all() as Record<string, unknown>[];
    const incidents = db
      .prepare('SELECT * FROM security_incidents ORDER BY created_at DESC LIMIT 40')
      .all() as Record<string, unknown>[];
    const rules = db.prepare('SELECT * FROM abuse_alert_rules ORDER BY rule_key ASC').all() as Record<string, unknown>[];
    const alerts = db.prepare('SELECT * FROM abuse_alerts ORDER BY created_at DESC LIMIT 50').all() as Record<string, unknown>[];

    res.json({
      events: events.map((e) => ({
        id: String(e.id),
        severity: String(e.severity),
        eventType: String(e.event_type),
        ipAddress: String(e.ip_address ?? ''),
        userId: e.user_id ? String(e.user_id) : null,
        identifier: String(e.identifier ?? ''),
        details: String(e.details ?? ''),
        resolved: Number(e.resolved ?? 0) === 1,
        createdAt: String(e.created_at),
      })),
      incidents: incidents.map((i) => ({
        id: String(i.id),
        title: String(i.title),
        severity: String(i.severity),
        status: String(i.status),
        summary: String(i.summary ?? ''),
        ownerNote: String(i.owner_note ?? ''),
        resolvedAt: i.resolved_at ? String(i.resolved_at) : null,
        createdAt: String(i.created_at),
      })),
      abuseRules: rules.map((r) => ({
        id: String(r.id),
        ruleKey: String(r.rule_key),
        title: String(r.title),
        thresholdCount: Number(r.threshold_count),
        windowMinutes: Number(r.window_minutes),
        severity: String(r.severity),
        isEnabled: Number(r.is_enabled ?? 1) === 1,
      })),
      abuseAlerts: alerts.map((a) => ({
        id: String(a.id),
        ruleKey: String(a.rule_key),
        severity: String(a.severity),
        userId: a.user_id ? String(a.user_id) : null,
        username: String(a.username ?? ''),
        details: String(a.details ?? ''),
        status: String(a.status),
        createdAt: String(a.created_at),
      })),
    });
  });

  router.post('/owner/security-incidents', requireOwner, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const title = typeof req.body.title === 'string' ? req.body.title.trim().slice(0, 120) : '';
    const severity = ['low', 'medium', 'high', 'critical'].includes(String(req.body.severity))
      ? String(req.body.severity)
      : 'medium';
    const summary = typeof req.body.summary === 'string' ? req.body.summary.trim().slice(0, 1000) : '';
    if (!title) {
      res.status(400).json({ error: 'Add meg az incidens címét.' });
      return;
    }
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO security_incidents (id, title, severity, status, summary, owner_note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, title, severity, 'open', summary, '', now, now);
    logAdminAction(actor, 'SECURITY_INCIDENT_CREATED', 'incident', id, title);
    res.status(201).json({ id });
  });

  router.post('/owner/security-incidents/:id/resolve', requireOwner, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id);
    const status = ['open', 'investigating', 'resolved'].includes(String(req.body.status)) ? String(req.body.status) : 'resolved';
    const ownerNote = typeof req.body.ownerNote === 'string' ? req.body.ownerNote.trim().slice(0, 600) : '';
    const now = new Date().toISOString();
    db.prepare(
      'UPDATE security_incidents SET status = ?, owner_note = ?, resolved_by = ?, resolved_at = ?, updated_at = ? WHERE id = ?'
    ).run(status, ownerNote, actor.id, status === 'resolved' ? now : null, now, id);
    res.json({ ok: true });
  });

  router.post('/owner/security-events/:id/resolve', requireOwner, (req: AuthedRequest, res: Response) => {
    db.prepare('UPDATE security_events SET resolved = 1 WHERE id = ?').run(String(req.params.id));
    res.json({ ok: true });
  });

  router.put('/owner/abuse-rules/:key', requireOwner, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const ruleKey = String(req.params.key);
    const thresholdCount = Math.max(1, Math.min(500, Number(req.body.thresholdCount ?? 5)));
    const windowMinutes = Math.max(1, Math.min(1440, Number(req.body.windowMinutes ?? 10)));
    const severity = ['low', 'medium', 'high'].includes(String(req.body.severity)) ? String(req.body.severity) : 'high';
    const isEnabled = req.body.isEnabled !== false ? 1 : 0;

    db.prepare(
      'UPDATE abuse_alert_rules SET threshold_count = ?, window_minutes = ?, severity = ?, is_enabled = ?, updated_at = ? WHERE rule_key = ?'
    ).run(thresholdCount, windowMinutes, severity, isEnabled, new Date().toISOString(), ruleKey);

    logAdminAction(actor, 'ABUSE_RULE_UPDATED', 'abuse_rule', ruleKey, `Küszöb: ${thresholdCount}/${windowMinutes}p`);
    res.json({ ok: true });
  });

  router.post('/owner/abuse-alerts/:id/resolve', requireOwner, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    db.prepare("UPDATE abuse_alerts SET status = 'resolved', resolved_by = ?, resolved_at = ? WHERE id = ?").run(
      actor.id,
      new Date().toISOString(),
      String(req.params.id)
    );
    res.json({ ok: true });
  });

  // ==================== 1.11 VERIFIED BACKUP & RESTORE CENTER ====================
  router.get('/owner/backups', requireOwner, (_req: AuthedRequest, res: Response) => {
    const files = fs.existsSync(backupsDir) ? fs.readdirSync(backupsDir) : [];
    const items = files
      .filter((f) => f.endsWith('.db'))
      .map((filename) => {
        const full = path.join(backupsDir, filename);
        const stat = fs.statSync(full);
        return {
          filename,
          sizeBytes: stat.size,
          createdAt: stat.mtime.toISOString(),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    res.json({
      autoPreRestoreBackup: getSetting('auto_pre_restore_backup') !== '0',
      backups: items,
    });
  });

  router.post('/owner/backups/create', requireOwner, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const tag = typeof req.body?.tag === 'string' ? req.body.tag : 'manual';
    const info = createDatabaseBackup(tag);
    logAdminAction(actor, 'DB_BACKUP_CREATED', 'backup', info.filename, `${info.sizeBytes} bájt`);
    res.status(201).json({ backup: info });
  });

  router.post('/owner/backups/restore', requireOwner, async (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const filename = typeof req.body?.filename === 'string' ? path.basename(req.body.filename.trim()) : '';
    const confirmText = typeof req.body?.confirmText === 'string' ? req.body.confirmText.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const totpCode = typeof req.body?.totpCode === 'string' ? req.body.totpCode : '';

    if (confirmText !== 'VISSZAÁLLÍTÁS') {
      res.status(400).json({ error: 'A visszaállításhoz írd be pontosan: VISSZAÁLLÍTÁS' });
      return;
    }

    const stepUp = await verifyOwnerStepUp(actor.id, password, totpCode);
    if (!stepUp.ok) {
      res.status(401).json({ error: stepUp.error });
      return;
    }

    const targetPath = path.resolve(backupsDir, filename);
    if (!filename.endsWith('.db') || !targetPath.startsWith(backupsDir + path.sep) || !fs.existsSync(targetPath)) {
      res.status(404).json({ error: 'A kiválasztott mentési fájl nem található.' });
      return;
    }

    // Automatic pre-restore safety backup before touching the live DB
    const safetyBackup = createDatabaseBackup('pre_restore');
    const dbPath = getDbFilePath();

    try {
      db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
      // Attach and verify integrity of target backup before applying
      const escaped = targetPath.replace(/'/g, "''");
      const integrityRows = db.prepare(`ATTACH DATABASE '${escaped}' AS restore_src;`).all();
      void integrityRows;
      const checkRow = db.prepare('PRAGMA restore_src.integrity_check;').get() as { integrity_check: string } | undefined;
      db.exec('DETACH DATABASE restore_src;');
      if (!checkRow || checkRow.integrity_check !== 'ok') {
        res.status(400).json({ error: 'A mentési fájl integritási ellenőrzése sikertelen.' });
        return;
      }

      // Copy verified snapshot file onto main dbPath on disk & reload note
      fs.copyFileSync(targetPath, `${dbPath}.restored`);
      logAdminAction(
        actor,
        'DB_RESTORE_STAGED',
        'backup',
        filename,
        `Előzetes biztonsági mentés: ${safetyBackup.filename}`
      );
      recordSecurityEvent({
        severity: 'high',
        eventType: 'OWNER_DB_RESTORE_EXECUTED',
        userId: actor.id,
        identifier: actor.username,
        details: `Visszaállítás ebből: ${filename}, biztonsági mentés: ${safetyBackup.filename}`,
      });

      res.json({
        ok: true,
        safetyBackup,
        message:
          'Az adatbázis-mentés ellenőrizve és előkészítve! Az automatikus előzetes mentés elkészült. A teljes fájlcsere az aktuális folyamat újraindításakor aktiválódik biztonságosan.',
      });
    } catch (err) {
      try {
        db.exec('DETACH DATABASE restore_src;');
      } catch {
        // already detached
      }
      res.status(500).json({ error: err instanceof Error ? err.message : 'Visszaállítási hiba.' });
    }
  });

  // ==================== 1.12 ROLES & GRANULAR EDITOR PERMISSIONS ====================
  router.get('/owner/roles', requireOwner, (_req: AuthedRequest, res: Response) => {
    const users = db
      .prepare(
        `SELECT u.id, u.username, u.email, u.avatar_url, u.role, u.is_banned, u.created_at,
                ep.can_edit_blog, ep.can_edit_announcements, ep.can_edit_podcast, ep.can_edit_academy, ep.can_edit_map, ep.can_edit_archive
         FROM users u
         LEFT JOIN user_editor_permissions ep ON ep.user_id = u.id
         ORDER BY CASE WHEN u.role = 'owner' THEN 0 WHEN u.role != 'user' THEN 1 ELSE 2 END, u.created_at DESC
         LIMIT 120`
      )
      .all() as Record<string, unknown>[];

    res.json({
      users: users.map((u) => ({
        id: String(u.id),
        username: String(u.username),
        email: String(u.email),
        avatarUrl: String(u.avatar_url ?? ''),
        role: normalizeRole(u.role),
        isBanned: Number(u.is_banned ?? 0) === 1,
        editorPermissions: getEditorPortalPermissions(String(u.id), String(u.role)),
        createdAt: String(u.created_at),
      })),
    });
  });

  router.post('/owner/roles/assign', requireOwner, async (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const targetUserId = typeof req.body.userId === 'string' ? req.body.userId : '';
    const nextRole = normalizeRole(req.body.role);

    if (nextRole === 'owner') {
      res.status(403).json({ error: 'A Tulajdonos szerepkör nem osztható ki szerepkör-módosítással.' });
      return;
    }

    const target = db.prepare('SELECT id, username, role FROM users WHERE id = ?').get(targetUserId) as
      | { id: string; username: string; role: string }
      | undefined;
    if (!target || target.role === 'owner') {
      res.status(404).json({ error: 'A célfelhasználó nem található vagy védett tulajdonos.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare('UPDATE users SET role = ? WHERE id = ?').run(nextRole, targetUserId);
    syncUserRoleRow(targetUserId, nextRole, actor.id);

    if (nextRole === 'user') {
      db.prepare('DELETE FROM admin_permissions WHERE user_id = ?').run(targetUserId);
      db.prepare('UPDATE sessions SET admin_elevated = 0 WHERE user_id = ?').run(targetUserId);
    } else if (['head_admin', 'admin', 'moderator', 'helper_moderator'].includes(nextRole)) {
      const defaults =
        nextRole === 'head_admin'
          ? DEFAULT_HEAD_ADMIN_PERMISSIONS
          : nextRole === 'admin'
            ? DEFAULT_ADMIN_PERMISSIONS
            : nextRole === 'helper_moderator'
              ? DEFAULT_HELPER_MODERATOR_PERMISSIONS
              : DEFAULT_MODERATOR_PERMISSIONS;
      db.prepare(
        `INSERT INTO admin_permissions (
           user_id, can_manage_users, can_delete_videos, can_moderate_comments, can_manage_bans, can_manage_reports,
           can_grant_badges, can_send_system_messages, can_send_global_announcements, can_edit_moderation,
           can_view_settings, can_edit_settings, can_manage_admins, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           can_manage_users = excluded.can_manage_users,
           can_delete_videos = excluded.can_delete_videos,
           can_moderate_comments = excluded.can_moderate_comments,
           can_manage_bans = excluded.can_manage_bans,
           can_manage_reports = excluded.can_manage_reports,
           can_grant_badges = excluded.can_grant_badges,
           can_send_system_messages = excluded.can_send_system_messages,
           can_send_global_announcements = excluded.can_send_global_announcements,
           can_edit_moderation = excluded.can_edit_moderation,
           can_view_settings = excluded.can_view_settings,
           can_edit_settings = excluded.can_edit_settings,
           can_manage_admins = excluded.can_manage_admins,
           updated_at = excluded.updated_at`
      ).run(
        targetUserId,
        defaults.can_manage_users ? 1 : 0,
        defaults.can_delete_videos ? 1 : 0,
        defaults.can_moderate_comments ? 1 : 0,
        defaults.can_manage_bans ? 1 : 0,
        defaults.can_manage_reports ? 1 : 0,
        defaults.can_grant_badges ? 1 : 0,
        defaults.can_send_system_messages ? 1 : 0,
        defaults.can_send_global_announcements ? 1 : 0,
        defaults.can_edit_moderation ? 1 : 0,
        defaults.can_view_settings ? 1 : 0,
        defaults.can_edit_settings ? 1 : 0,
        defaults.can_manage_admins ? 1 : 0,
        now
      );
    }

    if (nextRole === 'editor') {
      db.prepare(
        `INSERT INTO user_editor_permissions (user_id, can_edit_blog, can_edit_announcements, can_edit_podcast, can_edit_academy, can_edit_map, can_edit_archive, updated_at)
         VALUES (?, 1, 0, 1, 1, 0, 0, ?)
         ON CONFLICT(user_id) DO NOTHING`
      ).run(targetUserId, now);
    }

    logAdminAction(actor, 'OWNER_ROLE_ASSIGNED', 'user', targetUserId, `@${target.username}: ${target.role} -> ${nextRole}`);
    res.json({ ok: true, role: nextRole });
  });

  router.put('/owner/editor-permissions/:userId', requireOwner, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const userId = String(req.params.userId);
    const p = req.body.permissions ?? req.body;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO user_editor_permissions (user_id, can_edit_blog, can_edit_announcements, can_edit_podcast, can_edit_academy, can_edit_map, can_edit_archive, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         can_edit_blog = excluded.can_edit_blog,
         can_edit_announcements = excluded.can_edit_announcements,
         can_edit_podcast = excluded.can_edit_podcast,
         can_edit_academy = excluded.can_edit_academy,
         can_edit_map = excluded.can_edit_map,
         can_edit_archive = excluded.can_edit_archive,
         updated_at = excluded.updated_at`
    ).run(
      userId,
      p.can_edit_blog ? 1 : 0,
      p.can_edit_announcements ? 1 : 0,
      p.can_edit_podcast ? 1 : 0,
      p.can_edit_academy ? 1 : 0,
      p.can_edit_map ? 1 : 0,
      p.can_edit_archive ? 1 : 0,
      now
    );

    logAdminAction(actor, 'EDITOR_PERMISSIONS_UPDATED', 'user', userId, 'Portál szerkesztői jogosultságok frissítve');
    res.json({ ok: true });
  });

  // ==================== #9 & #10 STEP-UP VERIFICATION & BULK APPROVALS ====================
  router.post('/owner/step-up/verify', requireOwner, async (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const totpCode = typeof req.body.totpCode === 'string' ? req.body.totpCode : '';
    const result = await verifyOwnerStepUp(actor.id, password, totpCode);
    if (!result.ok) {
      res.status(401).json({ error: result.error });
      return;
    }
    res.json({ ok: true, verifiedAt: new Date().toISOString() });
  });

  router.get('/owner/approvals', requireOwner, (_req: AuthedRequest, res: Response) => {
    const rows = db
      .prepare('SELECT * FROM bulk_action_approvals ORDER BY created_at DESC LIMIT 50')
      .all() as Record<string, unknown>[];
    res.json({
      approvals: rows.map((r) => ({
        id: String(r.id),
        actionType: String(r.action_type),
        summary: String(r.summary),
        payload: (() => {
          try {
            return JSON.parse(String(r.payload_json || '{}'));
          } catch {
            return {};
          }
        })(),
        requestedBy: String(r.requested_by),
        status: String(r.status),
        approvedBy: r.approved_by ? String(r.approved_by) : null,
        note: String(r.note ?? ''),
        createdAt: String(r.created_at),
        resolvedAt: r.resolved_at ? String(r.resolved_at) : null,
      })),
    });
  });

  router.post('/owner/approvals', requireStaff, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const actionType = typeof req.body.actionType === 'string' ? req.body.actionType.trim().slice(0, 60) : 'bulk_action';
    const summary = typeof req.body.summary === 'string' ? req.body.summary.trim().slice(0, 240) : '';
    const payload = typeof req.body.payload === 'object' && req.body.payload ? req.body.payload : {};

    if (!summary) {
      res.status(400).json({ error: 'Add meg a tömeges művelet leírását.' });
      return;
    }

    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO bulk_action_approvals (id, action_type, summary, payload_json, requested_by, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'pending', ?)`
    ).run(id, actionType, summary, JSON.stringify(payload), actor.username, new Date().toISOString());

    logAdminAction(actor, 'BULK_APPROVAL_REQUESTED', 'approval', id, summary);
    res.status(201).json({ id });
  });

  router.post('/owner/approvals/:id/decide', requireOwner, async (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id);
    const decision = req.body.decision === 'approve' ? 'approved' : 'rejected';
    const note = typeof req.body.note === 'string' ? req.body.note.trim().slice(0, 240) : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const totpCode = typeof req.body.totpCode === 'string' ? req.body.totpCode : '';

    if (decision === 'approved') {
      const stepUp = await verifyOwnerStepUp(actor.id, password, totpCode);
      if (!stepUp.ok) {
        res.status(401).json({ error: stepUp.error });
        return;
      }
    }

    const row = db.prepare('SELECT * FROM bulk_action_approvals WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!row || String(row.status) !== 'pending') {
      res.status(404).json({ error: 'A jóváhagyási kérelem nem található vagy már el lett bírálva.' });
      return;
    }

    const now = new Date().toISOString();
    let finalStatus = decision;
    if (decision === 'approved') {
      let payload: Record<string, unknown> = {};
      try {
        payload = JSON.parse(String(row.payload_json || '{}'));
      } catch {
        payload = {};
      }
      if (row.action_type === 'bulk_resolve_reports' && Array.isArray(payload.reportIds)) {
        const stmt = db.prepare("UPDATE reports SET status = 'resolved', resolved_by = ?, resolved_at = ? WHERE id = ?");
        for (const rid of payload.reportIds) {
          stmt.run(actor.id, now, String(rid));
        }
        finalStatus = 'executed';
      } else if (row.action_type === 'bulk_clear_telemetry') {
        db.prepare('DELETE FROM system_telemetry WHERE created_at < ?').run(new Date(Date.now() - 7 * 86400_000).toISOString());
        finalStatus = 'executed';
      }
    }

    db.prepare('UPDATE bulk_action_approvals SET status = ?, approved_by = ?, note = ?, resolved_at = ? WHERE id = ?').run(
      finalStatus,
      actor.username,
      note,
      now,
      id
    );
    logAdminAction(actor, 'BULK_APPROVAL_DECIDED', 'approval', id, `${finalStatus}: ${note}`);
    res.json({ ok: true, status: finalStatus });
  });

  // ==================== 1.13 DEV LAB SANDBOX FLAGS ====================
  router.get('/owner/lab-flags', requireOwner, (_req: AuthedRequest, res: Response) => {
    const rows = db.prepare('SELECT * FROM lab_flags ORDER BY key ASC').all() as Record<string, unknown>[];
    res.json({
      flags: rows.map((r) => ({
        key: String(r.key),
        name: String(r.name),
        description: String(r.description),
        enabled: Number(r.enabled ?? 0) === 1,
        rolloutPercent: Number(r.rollout_percent ?? 100),
        updatedBy: String(r.updated_by ?? ''),
        updatedAt: String(r.updated_at),
      })),
    });
  });

  router.put('/owner/lab-flags/:key', requireOwner, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const key = String(req.params.key);
    const enabled = Boolean(req.body.enabled) ? 1 : 0;
    const rolloutPercent = Math.max(0, Math.min(100, Number(req.body.rolloutPercent ?? 100)));
    db.prepare('UPDATE lab_flags SET enabled = ?, rollout_percent = ?, updated_by = ?, updated_at = ? WHERE key = ?').run(
      enabled,
      rolloutPercent,
      actor.username,
      new Date().toISOString(),
      key
    );
    res.json({ ok: true });
  });

  // ==================== 1.14 CHANGELOG (PUBLIC & INTERNAL) ====================
  router.get('/changelog', optionalAuth, (req: AuthedRequest, res: Response) => {
    const isStaff = req.authUser && ['owner', 'head_admin', 'admin', 'moderator'].includes(req.authUser.role);
    const rows = db
      .prepare(
        isStaff
          ? 'SELECT * FROM changelog_entries ORDER BY created_at DESC LIMIT 60'
          : "SELECT * FROM changelog_entries WHERE visibility = 'public' ORDER BY created_at DESC LIMIT 60"
      )
      .all() as Record<string, unknown>[];
    res.json({
      entries: rows.map((r) => ({
        id: String(r.id),
        version: String(r.version),
        title: String(r.title),
        body: String(r.body),
        visibility: String(r.visibility),
        createdAt: String(r.created_at),
      })),
    });
  });

  router.post('/owner/changelog', requireOwner, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const version = typeof req.body.version === 'string' ? req.body.version.trim().slice(0, 24) : 'v2.0';
    const title = typeof req.body.title === 'string' ? req.body.title.trim().slice(0, 120) : '';
    const body = typeof req.body.body === 'string' ? req.body.body.trim().slice(0, 2500) : '';
    const visibility = req.body.visibility === 'internal' ? 'internal' : 'public';

    if (!title || !body) {
      res.status(400).json({ error: 'Add meg a frissítési bejegyzés címét és leírását.' });
      return;
    }

    const id = crypto.randomUUID();
    db.prepare(
      'INSERT INTO changelog_entries (id, version, title, body, visibility, author_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(id, version, title, body, visibility, actor.id, new Date().toISOString());

    logAdminAction(actor, 'CHANGELOG_CREATED', 'changelog', id, `${version} (${visibility}): ${title}`);
    res.status(201).json({ id });
  });

  router.delete('/owner/changelog/:id', requireOwner, (req: AuthedRequest, res: Response) => {
    db.prepare('DELETE FROM changelog_entries WHERE id = ?').run(String(req.params.id));
    res.json({ ok: true });
  });

  return router;
}

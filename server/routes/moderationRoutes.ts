import crypto from 'node:crypto';
import { Router } from 'express';
import type { Request, Response } from 'express';
import { db } from '../db.ts';
import {
  findBannedWordsInText,
  logAdminAction,
  normalizeRole,
  recordSecurityEvent,
  requireAuth,
  requirePermission,
  requireStaff,
  verifyPassword,
} from '../security.ts';
import type { AuthedRequest } from '../security.ts';

export interface AutoModMatch {
  ruleId: string;
  ruleName: string;
  ruleType: string;
  severity: string;
  action: string;
  matchedText: string;
}

export function evaluateAutoModText(text: string): { flagged: boolean; matches: AutoModMatch[] } {
  const trimmed = text.trim();
  if (!trimmed) return { flagged: false, matches: [] };
  const matches: AutoModMatch[] = [];

  const banned = findBannedWordsInText(trimmed);
  for (const w of banned) {
    matches.push({
      ruleId: 'builtin_banned_word',
      ruleName: 'Tiltott szólista',
      ruleType: 'banned_word',
      severity: 'high',
      action: 'flag_review',
      matchedText: w,
    });
  }

  const rules = db.prepare('SELECT * FROM auto_mod_rules WHERE is_active = 1').all() as Record<string, unknown>[];
  for (const r of rules) {
    const rType = String(r.rule_type);
    const pattern = String(r.pattern ?? '').trim();
    if (!pattern) continue;
    try {
      const regex = new RegExp(pattern, 'i');
      const m = trimmed.match(regex);
      if (m) {
        matches.push({
          ruleId: String(r.id),
          ruleName: String(r.name),
          ruleType: rType,
          severity: String(r.severity),
          action: String(r.action),
          matchedText: m[0],
        });
      }
    } catch {
      if (trimmed.toLowerCase().includes(pattern.toLowerCase())) {
        matches.push({
          ruleId: String(r.id),
          ruleName: String(r.name),
          ruleType: rType,
          severity: String(r.severity),
          action: String(r.action),
          matchedText: pattern,
        });
      }
    }
  }

  return { flagged: matches.length > 0, matches };
}

export function createModerationRouter(
  createNotification: (userId: string, actorId: string, type: string, entityId: string | null, message: string) => void
) {
  const router = Router();

  // ==================== MODERATOR SHIFT SCHEDULE ====================
  router.get('/admin/shifts', requireStaff, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const canManageAll = actor.role === 'owner' || actor.role === 'head_admin';

    const rows = (
      canManageAll
        ? db
            .prepare(
              `SELECT s.*, u.username AS moderator_username, u.avatar_url AS moderator_avatar, u.role AS moderator_role
               FROM mod_shifts s
               JOIN users u ON u.id = s.moderator_id
               ORDER BY s.shift_date ASC, s.start_time ASC LIMIT 200`
            )
            .all()
        : db
            .prepare(
              `SELECT s.*, u.username AS moderator_username, u.avatar_url AS moderator_avatar, u.role AS moderator_role
               FROM mod_shifts s
               JOIN users u ON u.id = s.moderator_id
               WHERE s.moderator_id = ?
               ORDER BY s.shift_date ASC, s.start_time ASC LIMIT 100`
            )
            .all(actor.id)
    ) as Record<string, unknown>[];

    const now = new Date();
    const todayStr = now.toISOString().slice(0, 10);
    const hhmm = now.toTimeString().slice(0, 5);

    const onDutyRows = db
      .prepare(
        `SELECT s.id, u.id AS user_id, u.username, u.role, s.start_time, s.end_time
         FROM mod_shifts s JOIN users u ON u.id = s.moderator_id
         WHERE s.shift_date = ? AND s.start_time <= ? AND s.end_time >= ?`
      )
      .all(todayStr, hhmm, hhmm) as Record<string, unknown>[];

    const staffList = canManageAll
      ? (db
          .prepare(
            "SELECT id, username, role FROM users WHERE role IN ('owner', 'head_admin', 'admin', 'moderator', 'helper_moderator') AND is_banned = 0 ORDER BY username ASC"
          )
          .all() as { id: string; username: string; role: string }[])
      : [];

    res.json({
      canManageAll,
      shifts: rows.map((r) => ({
        id: String(r.id),
        moderatorId: String(r.moderator_id),
        moderatorUsername: String(r.moderator_username),
        moderatorAvatar: String(r.moderator_avatar ?? ''),
        moderatorRole: normalizeRole(r.moderator_role),
        shiftDate: String(r.shift_date),
        startTime: String(r.start_time),
        endTime: String(r.end_time),
        note: String(r.note ?? ''),
        isLiveNow: String(r.shift_date) === todayStr && String(r.start_time) <= hhmm && String(r.end_time) >= hhmm,
        createdAt: String(r.created_at),
      })),
      onDutyNow: onDutyRows.map((o) => ({
        shiftId: String(o.id),
        userId: String(o.user_id),
        username: String(o.username),
        role: normalizeRole(o.role),
        startTime: String(o.start_time),
        endTime: String(o.end_time),
      })),
      staffMembers: staffList,
    });
  });

  router.post('/admin/shifts', requireStaff, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    if (actor.role !== 'owner' && actor.role !== 'head_admin') {
      res.status(403).json({ error: 'Műszakbeosztást csak a Tulajdonos vagy Főadminisztrátor hozhat létre.' });
      return;
    }

    const moderatorId = typeof req.body.moderatorId === 'string' ? req.body.moderatorId : '';
    const shiftDate = typeof req.body.shiftDate === 'string' ? req.body.shiftDate.trim() : '';
    const startTime = typeof req.body.startTime === 'string' ? req.body.startTime.trim() : '';
    const endTime = typeof req.body.endTime === 'string' ? req.body.endTime.trim() : '';
    const note = typeof req.body.note === 'string' ? req.body.note.trim().slice(0, 200) : '';

    if (!moderatorId || !/^\d{4}-\d{2}-\d{2}$/.test(shiftDate) || !/^\d{2}:\d{2}$/.test(startTime) || !/^\d{2}:\d{2}$/.test(endTime)) {
      res.status(400).json({ error: 'Adj meg érvényes moderátort, dátumot (ÉÉÉÉ-HH-NN) és időintervallumot.' });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO mod_shifts (id, moderator_id, shift_date, start_time, end_time, note, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, moderatorId, shiftDate, startTime, endTime, note, actor.id, now);

    createNotification(
      moderatorId,
      actor.id,
      'system',
      id,
      `Új moderátori műszak beosztás: ${shiftDate} ${startTime}–${endTime}${note ? ` (${note})` : ''}`
    );
    logAdminAction(actor, 'MOD_SHIFT_CREATED', 'shift', id, `${shiftDate} ${startTime}-${endTime}`);
    res.status(201).json({ id });
  });

  router.delete('/admin/shifts/:id', requireStaff, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    if (actor.role !== 'owner' && actor.role !== 'head_admin') {
      res.status(403).json({ error: 'Csak a Tulajdonos vagy Főadminisztrátor törölhet műszakot.' });
      return;
    }
    db.prepare('DELETE FROM mod_shifts WHERE id = ?').run(String(req.params.id));
    res.json({ ok: true });
  });

  // ==================== AUTO-MODERATION RULES & DRY-RUN TEST SANDBOX ====================
  router.get('/admin/automod/rules', requireStaff, (_req: AuthedRequest, res: Response) => {
    const rows = db.prepare('SELECT * FROM auto_mod_rules ORDER BY created_at DESC').all() as Record<string, unknown>[];
    res.json({
      rules: rows.map((r) => ({
        id: String(r.id),
        name: String(r.name),
        ruleType: String(r.rule_type),
        pattern: String(r.pattern ?? ''),
        action: String(r.action),
        severity: String(r.severity),
        isActive: Number(r.is_active ?? 1) === 1,
        hitsCount: Number(r.hits_count ?? 0),
        createdAt: String(r.created_at),
      })),
    });
  });

  router.post('/admin/automod/rules', requirePermission('can_edit_moderation'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const name = typeof req.body.name === 'string' ? req.body.name.trim().slice(0, 100) : '';
    const ruleType = ['banned_word', 'offensive', 'spam', 'duplicate', 'harassment', 'suspicious_link', 'mass_dm'].includes(
      String(req.body.ruleType)
    )
      ? String(req.body.ruleType)
      : 'offensive';
    const pattern = typeof req.body.pattern === 'string' ? req.body.pattern.trim().slice(0, 300) : '';
    const action = ['flag_review', 'warn', 'hide'].includes(String(req.body.action))
      ? String(req.body.action)
      : 'flag_review';
    const severity = ['low', 'medium', 'high'].includes(String(req.body.severity)) ? String(req.body.severity) : 'medium';

    if (!name) {
      res.status(400).json({ error: 'Add meg az automatikus moderációs szabály nevét.' });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO auto_mod_rules (id, name, rule_type, pattern, action, severity, is_active, hits_count, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, 0, ?, ?, ?)`
    ).run(id, name, ruleType, pattern, action, severity, actor.id, now, now);

    logAdminAction(actor, 'AUTOMOD_RULE_CREATED', 'automod_rule', id, `${name} (${ruleType})`);
    res.status(201).json({ id });
  });

  router.put('/admin/automod/rules/:id', requirePermission('can_edit_moderation'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id);
    const existing = db.prepare('SELECT * FROM auto_mod_rules WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'A szabály nem található.' });
      return;
    }
    const name = typeof req.body.name === 'string' && req.body.name.trim() ? req.body.name.trim().slice(0, 100) : String(existing.name);
    const pattern = typeof req.body.pattern === 'string' ? req.body.pattern.trim().slice(0, 300) : String(existing.pattern);
    const action = ['flag_review', 'warn', 'hide'].includes(String(req.body.action)) ? String(req.body.action) : String(existing.action);
    const severity = ['low', 'medium', 'high'].includes(String(req.body.severity)) ? String(req.body.severity) : String(existing.severity);
    const isActive = typeof req.body.isActive === 'boolean' ? (req.body.isActive ? 1 : 0) : Number(existing.is_active);

    db.prepare('UPDATE auto_mod_rules SET name = ?, pattern = ?, action = ?, severity = ?, is_active = ?, updated_at = ? WHERE id = ?').run(
      name,
      pattern,
      action,
      severity,
      isActive,
      new Date().toISOString(),
      id
    );
    logAdminAction(actor, 'AUTOMOD_RULE_UPDATED', 'automod_rule', id, `${name} (${isActive ? 'aktív' : 'inaktív'})`);
    res.json({ ok: true });
  });

  router.delete('/admin/automod/rules/:id', requirePermission('can_edit_moderation'), (req: AuthedRequest, res: Response) => {
    db.prepare('DELETE FROM auto_mod_rules WHERE id = ?').run(String(req.params.id));
    res.json({ ok: true });
  });

  router.post('/admin/automod/test', requireStaff, (req: AuthedRequest, res: Response) => {
    const text = typeof req.body.text === 'string' ? req.body.text : '';
    const result = evaluateAutoModText(text);
    res.json({
      flagged: result.flagged,
      recommendation: result.flagged
        ? 'Megjelölés emberi moderátori ellenőrzésre (automatikus végleges tiltás nélkül).'
        : 'Nem talált szabályütközést a tesztelt szöveg.',
      matches: result.matches,
    });
  });

  // ==================== APPEALS CENTER (FELLEBBEZÉSEK) ====================
  router.get('/appeals/mine', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const appeals = db
      .prepare('SELECT * FROM appeals WHERE user_id = ? ORDER BY created_at DESC LIMIT 30')
      .all(user.id) as Record<string, unknown>[];
    const warnings = db
      .prepare('SELECT id, reason, severity, created_at FROM user_warnings WHERE user_id = ? ORDER BY created_at DESC LIMIT 20')
      .all(user.id) as Record<string, unknown>[];

    res.json({
      sanctions: {
        isBanned: user.is_banned === 1,
        banReason: user.ban_reason,
        banUntil: user.ban_until,
        warnings: warnings.map((w) => ({
          id: String(w.id),
          reason: String(w.reason),
          severity: String(w.severity),
          createdAt: String(w.created_at),
        })),
      },
      appeals: appeals.map((a) => ({
        id: String(a.id),
        sanctionType: String(a.sanction_type),
        sanctionRefId: a.sanction_ref_id ? String(a.sanction_ref_id) : null,
        reason: String(a.reason),
        details: String(a.details ?? ''),
        status: String(a.status),
        modNote: String(a.mod_note ?? ''),
        reviewedAt: a.reviewed_at ? String(a.reviewed_at) : null,
        createdAt: String(a.created_at),
      })),
    });
  });

  router.post('/appeals', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const sanctionType = ['ban', 'warning', 'video_removed', 'comment_deleted', 'lock'].includes(String(req.body.sanctionType))
      ? String(req.body.sanctionType)
      : 'warning';
    const sanctionRefId = typeof req.body.sanctionRefId === 'string' ? req.body.sanctionRefId.trim().slice(0, 80) : null;
    const reason = typeof req.body.reason === 'string' ? req.body.reason.trim().slice(0, 240) : '';
    const details = typeof req.body.details === 'string' ? req.body.details.trim().slice(0, 1500) : '';

    if (reason.length < 5) {
      res.status(400).json({ error: 'Írd le röviden, miért szeretnél fellebbezni (min. 5 karakter).' });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO appeals (id, user_id, sanction_type, sanction_ref_id, reason, details, status, mod_note, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', '', ?, ?)`
    ).run(id, user.id, sanctionType, sanctionRefId, reason, details, now, now);

    res.status(201).json({ id });
  });

  // Public ban appeal submission (for banned users unable to sign in)
  router.post('/appeals/public-ban-appeal', async (req: Request, res: Response) => {
    const identifier = typeof req.body.identifier === 'string' ? req.body.identifier.trim().toLowerCase() : '';
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const reason = typeof req.body.reason === 'string' ? req.body.reason.trim().slice(0, 240) : '';
    const details = typeof req.body.details === 'string' ? req.body.details.trim().slice(0, 1500) : '';

    if (!identifier || !password || reason.length < 5) {
      res.status(400).json({ error: 'Add meg a felhasználóneved/e-mail-címed, jelszavad és a fellebbezés indokát.' });
      return;
    }

    const userRow = db
      .prepare('SELECT id, password_hash, is_banned, is_locked FROM users WHERE LOWER(email) = LOWER(?) OR LOWER(username) = LOWER(?)')
      .get(identifier, identifier) as
      | { id: string; password_hash: string; is_banned: number; is_locked: number }
      | undefined;

    if (!userRow || !(await verifyPassword(password, userRow.password_hash))) {
      res.status(401).json({ error: 'Hibás belépési adatok a fellebbezéshez.' });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO appeals (id, user_id, sanction_type, reason, details, status, mod_note, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'pending', '', ?, ?)`
    ).run(id, userRow.id, userRow.is_locked ? 'lock' : 'ban', reason, details, now, now);

    recordSecurityEvent({
      severity: 'low',
      eventType: 'BAN_APPEAL_SUBMITTED',
      userId: userRow.id,
      identifier,
      details: `Fellebbezés érkezett felfüggesztés ellen (${id})`,
    });
    res.status(201).json({ id, message: 'A fellebbezésedet rögzítettük, moderátoraink hamarosan megvizsgálják.' });
  });

  router.get('/admin/appeals', requireStaff, (_req: AuthedRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT a.*, u.username, u.avatar_url, u.is_banned, u.ban_reason, rev.username AS reviewer_username
         FROM appeals a
         JOIN users u ON u.id = a.user_id
         LEFT JOIN users rev ON rev.id = a.reviewed_by
         ORDER BY CASE WHEN a.status IN ('pending', 'in_review', 'need_info') THEN 0 ELSE 1 END, a.created_at DESC
         LIMIT 100`
      )
      .all() as Record<string, unknown>[];

    res.json({
      appeals: rows.map((a) => ({
        id: String(a.id),
        userId: String(a.user_id),
        username: String(a.username),
        avatarUrl: String(a.avatar_url ?? ''),
        isBannedNow: Number(a.is_banned ?? 0) === 1,
        banReason: String(a.ban_reason ?? ''),
        sanctionType: String(a.sanction_type),
        sanctionRefId: a.sanction_ref_id ? String(a.sanction_ref_id) : null,
        reason: String(a.reason),
        details: String(a.details ?? ''),
        status: String(a.status),
        modNote: String(a.mod_note ?? ''),
        reviewerUsername: a.reviewer_username ? String(a.reviewer_username) : null,
        reviewedAt: a.reviewed_at ? String(a.reviewed_at) : null,
        createdAt: String(a.created_at),
      })),
    });
  });

  router.post('/admin/appeals/:id/review', requirePermission('can_manage_reports'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id);
    const status = ['approved', 'rejected', 'need_info', 'modified', 'in_review'].includes(String(req.body.status))
      ? String(req.body.status)
      : 'in_review';
    const modNote = typeof req.body.modNote === 'string' ? req.body.modNote.trim().slice(0, 600) : '';

    const appeal = db.prepare('SELECT * FROM appeals WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!appeal) {
      res.status(404).json({ error: 'A fellebbezés nem található.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare('UPDATE appeals SET status = ?, mod_note = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE id = ?').run(
      status,
      modNote,
      actor.id,
      now,
      now,
      id
    );

    const userId = String(appeal.user_id);
    if (status === 'approved') {
      if (appeal.sanction_type === 'ban') {
        db.prepare("UPDATE users SET is_banned = 0, ban_until = NULL, ban_reason = '' WHERE id = ?").run(userId);
      } else if (appeal.sanction_type === 'lock') {
        db.prepare("UPDATE users SET is_locked = 0, lock_reason = '' WHERE id = ?").run(userId);
      }
    }

    createNotification(
      userId,
      actor.id,
      'system',
      id,
      `Fellebbezésed állapota frissült (${status})${modNote ? `: ${modNote}` : ''}`
    );
    logAdminAction(actor, 'APPEAL_REVIEWED', 'appeal', id, `${status} (${String(appeal.sanction_type)})`);
    res.json({ ok: true, status });
  });

  // ==================== MODERATOR PERFORMANCE REPORT (OWNER / HEAD ADMIN ONLY) ====================
  router.get('/owner/mod-performance', requireStaff, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    if (actor.role !== 'owner' && actor.role !== 'head_admin') {
      res.status(403).json({ error: 'A moderátorok teljesítményriportját csak a Tulajdonos és Főadminisztrátor láthatja.' });
      return;
    }

    const period = req.query.period === 'daily' ? 'daily' : req.query.period === 'monthly' ? 'monthly' : 'weekly';
    const days = period === 'daily' ? 1 : period === 'monthly' ? 30 : 7;
    const sinceIso = new Date(Date.now() - days * 86400_000).toISOString();

    const mods = db
      .prepare(
        "SELECT id, username, avatar_url, role FROM users WHERE role IN ('owner', 'head_admin', 'admin', 'moderator', 'helper_moderator') ORDER BY username ASC"
      )
      .all() as { id: string; username: string; avatar_url: string; role: string }[];

    const metrics = mods.map((m) => {
      const resolvedReports = (
        db
          .prepare("SELECT COUNT(*) as c FROM reports WHERE resolved_by = ? AND status IN ('resolved', 'dismissed') AND resolved_at >= ?")
          .get(m.id, sinceIso) as { c: number }
      ).c;
      const inProgressReports = (
        db
          .prepare("SELECT COUNT(*) as c FROM reports WHERE (resolved_by = ? OR assigned_to = ?) AND status = 'in_progress'")
          .get(m.id, m.id) as { c: number }
      ).c;
      const totalActions = (
        db.prepare('SELECT COUNT(*) as c FROM admin_logs WHERE actor_id = ? AND created_at >= ?').get(m.id, sinceIso) as { c: number }
      ).c;
      const appealsReviewed = (
        db.prepare('SELECT COUNT(*) as c FROM appeals WHERE reviewed_by = ? AND reviewed_at >= ?').get(m.id, sinceIso) as { c: number }
      ).c;
      const shiftsCount = (
        db.prepare('SELECT COUNT(*) as c FROM mod_shifts WHERE moderator_id = ?').get(m.id) as { c: number }
      ).c;
      const avgResponseRow = db
        .prepare(
          `SELECT AVG((julianday(resolved_at) - julianday(created_at)) * 1440.0) AS avg_mins
           FROM reports WHERE resolved_by = ? AND resolved_at IS NOT NULL AND resolved_at >= ?`
        )
        .get(m.id, sinceIso) as { avg_mins: number | null };

      // Overturned sanctions: bans/warnings issued by this moderator where user's appeal was later approved
      const bansIssued = (
        db
          .prepare("SELECT COUNT(*) as c FROM admin_logs WHERE actor_id = ? AND action IN ('ADMIN_BAN', 'REPORT_RESOLVED') AND created_at >= ?")
          .get(m.id, sinceIso) as { c: number }
      ).c;
      const overturnedApprox = (
        db
          .prepare(
            `SELECT COUNT(*) as c FROM appeals ap
             WHERE ap.status = 'approved' AND ap.created_at >= ?
               AND EXISTS (SELECT 1 FROM admin_logs al WHERE al.actor_id = ? AND al.target_id = ap.user_id AND al.action LIKE '%BAN%')`
          )
          .get(sinceIso, m.id) as { c: number }
      ).c;

      return {
        userId: m.id,
        username: m.username,
        avatarUrl: m.avatar_url || '',
        role: normalizeRole(m.role),
        reviewedTotal: resolvedReports + appealsReviewed,
        resolvedReports,
        inProgressReports,
        appealsReviewed,
        totalActions,
        bansIssued,
        overturnedCount: overturnedApprox,
        shiftsCount,
        avgResponseMinutes: avgResponseRow?.avg_mins != null ? Math.round(avgResponseRow.avg_mins) : null,
      };
    });

    res.json({ period, sinceIso, moderators: metrics });
  });

  return router;
}

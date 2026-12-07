import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { Router } from 'express';
import type { Response } from 'express';
import {
  BUILTIN_BADGE_INFO,
  DEFAULT_MAINTENANCE_MESSAGE,
  backupsDir,
  createDatabaseBackup,
  db,
  getDbFilePath,
  getSetting,
  grantBadgeIfNew,
  setSetting,
} from '../db.ts';
import {
  ALL_TRUE_PERMISSIONS,
  DEFAULT_ADMIN_PERMISSIONS,
  DEFAULT_HEAD_ADMIN_PERMISSIONS,
  DEFAULT_HELPER_MODERATOR_PERMISSIONS,
  DEFAULT_MODERATOR_PERMISSIONS,
  PERMISSION_KEYS,
  checkLockout,
  clearFailedAttempts,
  createSession,
  generateTotpSecret,
  getEffectivePermissions,
  hashPassword,
  logAdminAction,
  recordFailedAttempt,
  requireAuth,
  requireOwner,
  requirePermission,
  requireStaff,
  safeEqualString,
  syncUserRoleRow,
  verifyPassword,
  verifyTotpCode,
} from '../security.ts';
import type { AuthedRequest, PermissionKey } from '../security.ts';
import { broadcastAll, getRealtimeStats } from '../ws.ts';
import { uploadFile } from '../storage.ts';

const ALLOWED_STUDIO_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/svg+xml',
]);

export function createOwnerRouter(
  createNotification: (userId: string, actorId: string, type: string, entityId: string | null, message: string) => void
) {
  const router = Router();

  // Check if an owner exists & whether the current user is owner
  router.get('/owner/status', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const ownerRow = db.prepare("SELECT id, username, owner_totp_enabled FROM users WHERE role = 'owner' LIMIT 1").get() as
      | { id: string; username: string; owner_totp_enabled: number }
      | undefined;
    const envPasscode = process.env.OWNER_PASSCODE?.trim() ?? '';

    res.json({
      hasOwner: Boolean(ownerRow),
      ownerUsername: ownerRow?.username ?? null,
      isOwner: user.role === 'owner',
      ownerElevated: user.role === 'owner' && Boolean(req.adminElevated),
      requiresEnvPasscode: envPasscode.length > 0,
      totpEnabled: Boolean(ownerRow && Number(ownerRow.owner_totp_enabled ?? 0) === 1),
    });
  });

  // One-time Owner claim (locked permanently once claimed)
  router.post('/owner/claim', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const passcode = typeof req.body.passcode === 'string' ? req.body.passcode.trim() : '';

    const existingOwner = db.prepare("SELECT id FROM users WHERE role = 'owner' LIMIT 1").get() as
      | { id: string }
      | undefined;
    const alreadyClaimedBy = getSetting('owner_claimed_by');
    if (existingOwner || alreadyClaimedBy) {
      res.status(403).json({
        error: 'A HóTikTok tulajdonosi pozíciója már véglegesen le van foglalva.',
      });
      return;
    }

    const envPasscode = process.env.OWNER_PASSCODE?.trim() ?? '';
    if (envPasscode.length > 0) {
      if (!safeEqualString(passcode, envPasscode)) {
        res.status(403).json({ error: 'Hibás OWNER_PASSCODE kulcs.' });
        return;
      }
      const hash = await hashPassword(passcode);
      setSetting('owner_passcode_hash', hash);
    } else {
      if (passcode.length < 10 || passcode.length > 128) {
        res.status(400).json({
          error: 'Válassz egy erős, legalább 10 karakteres tulajdonosi mesterkódot.',
        });
        return;
      }
      const hash = await hashPassword(passcode);
      setSetting('owner_passcode_hash', hash);
    }

    setSetting('owner_claimed_by', user.id);
    db.prepare("UPDATE users SET role = 'owner' WHERE id = ?").run(user.id);
    syncUserRoleRow(user.id, 'owner', user.id);
    if (req.authTokenHash) {
      db.prepare('UPDATE sessions SET admin_elevated = 1 WHERE token_hash = ?').run(req.authTokenHash);
    }
    grantBadgeIfNew(user.id, 'vip_winter');
    grantBadgeIfNew(user.id, 'rare_frost_legend');

    logAdminAction({ id: user.id, username: user.username, role: 'owner' }, 'OWNER_CLAIMED', 'user', user.id, 'Tulajdonosi rang aktiválva');

    res.json({ ok: true, role: 'owner', adminElevated: true });
  });

  // Belépés kizárólag a közös tulajdonosi kóddal (a tulajdonosi weboldalon)
  router.post('/owner/code-login', async (req: AuthedRequest, res: Response) => {
    const ip = req.ip ?? '';
    const lockKey = `owner_code_login:${ip}`;
    const lock = checkLockout(lockKey);
    if (lock.locked) {
      res.status(429).json({
        error: `Túl sok sikertelen kódbeírás. Zárolva ${Math.ceil(lock.remainingSeconds / 60)} percre.`,
      });
      return;
    }

    const code = typeof req.body.code === 'string' ? req.body.code.trim() : '';
    const envPasscode = process.env.OWNER_PASSCODE?.trim() ?? '';
    const storedHash = getSetting('owner_passcode_hash');

    let verified = false;
    // Ha nincs beállítva se env, se stored hash, használjunk egy alapértelmezett kódot a bootstrap-hez
    const bootstrapCode = 'hotiktok2026';
    if (code && envPasscode && safeEqualString(code, envPasscode)) {
      verified = true;
    } else if (code && storedHash) {
      verified = await verifyPassword(code, storedHash);
    } else if (code && !envPasscode && !storedHash && safeEqualString(code, bootstrapCode)) {
      verified = true;
    }

    if (!verified) {
      const attempt = recordFailedAttempt(lockKey, 5);
      res.status(401).json({
        error: attempt.locked
          ? 'Hibás tulajdonosi kód. A belépés 15 percre zárolva lett.'
          : `Hibás tulajdonosi kód. Hátralévő próba: ${attempt.remainingAttempts}.`,
      });
      return;
    }

    let owner = db.prepare("SELECT id, username FROM users WHERE role = 'owner' LIMIT 1").get() as
      | { id: string; username: string }
      | undefined;
    if (!owner) {
      // Bootstrap: ha nincs owner, de a kód helyes, hozzunk létre egy tulajdonosi fiókot
      const ownerId = crypto.randomUUID();
      const now = new Date().toISOString();
      const fallbackEmail = 'owner@hotiktok.local';
      const fallbackUsername = 'Tulajdonos';
      const randomPassHash = await hashPassword(crypto.randomBytes(24).toString('hex'));
      db.prepare(
        `INSERT INTO users (id, username, email, password_hash, bio, role, email_verified, terms_accepted_at, created_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?, 'owner', 1, ?, ?, ?)`
      ).run(ownerId, fallbackUsername, fallbackEmail, randomPassHash, 'HóTikTok tulajdonos', now, now, now);
      db.prepare("INSERT OR IGNORE INTO coin_wallets (user_id, balance, updated_at) VALUES (?, 100000, ?)").run(ownerId, now);
      owner = { id: ownerId, username: fallbackUsername };
    }

    clearFailedAttempts(lockKey);
    const token = createSession(owner.id, true, {
      ipAddress: ip,
      userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '',
    });
    logAdminAction(
      { id: owner.id, username: owner.username, role: 'owner' },
      'OWNER_CODE_LOGIN',
      'user',
      owner.id,
      'Tulajdonosi belépés közös kóddal'
    );

    res.json({ token, user: { id: owner.id, username: owner.username, role: 'owner' } });
  });

  // Közös tulajdonosi belépőkód (megtekintés / beállítás)
  router.get('/owner/access-code', requireStaff, (req: AuthedRequest, res: Response) => {
    if (req.authUser!.role !== 'owner') {
      res.status(403).json({ error: 'Csak a tulajdonos tekintheti meg a közös belépőkódot.' });
      return;
    }
    res.json({ code: getSetting('owner_access_code_display') || null });
  });

  router.post('/owner/access-code', requireStaff, async (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    if (actor.role !== 'owner') {
      res.status(403).json({ error: 'Csak a tulajdonos állíthatja be a közös belépőkódot.' });
      return;
    }
    const provided = typeof req.body.code === 'string' ? req.body.code.trim() : '';
    let code = provided;
    if (!code) {
      const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      code = Array.from({ length: 14 }, () => alphabet[crypto.randomInt(0, alphabet.length)]).join('');
    }
    if (code.length < 10 || code.length > 128) {
      res.status(400).json({ error: 'A tulajdonosi belépőkódnak 10 és 128 karakter között kell lennie.' });
      return;
    }
    setSetting('owner_passcode_hash', await hashPassword(code));
    setSetting('owner_access_code_display', code);
    logAdminAction(actor, 'OWNER_ACCESS_CODE_SET', 'settings', null, 'Közös tulajdonosi belépőkód frissítve');
    res.json({ ok: true, code });
  });

  // Elevated Owner verification (if already owner, verify owner passcode)
  router.post('/owner/elevate', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    if (user.role !== 'owner') {
      res.status(403).json({ error: 'Csak a tulajdonos használhatja a tulajdonosi belépést.' });
      return;
    }

    const lockKey = `owner_elevate:${user.id}`;
    const lock = checkLockout(lockKey);
    if (lock.locked) {
      res.status(429).json({
        error: `Túl sok sikertelen próbálkozás. Zárolva ${Math.ceil(lock.remainingSeconds / 60)} percre.`,
      });
      return;
    }

    const passcode = typeof req.body.passcode === 'string' ? req.body.passcode.trim() : '';
    const totpCode = typeof req.body.totpCode === 'string' ? req.body.totpCode.trim() : '';
    const envPasscode = process.env.OWNER_PASSCODE?.trim() ?? '';
    const storedHash = getSetting('owner_passcode_hash');

    let verified = false;
    if (envPasscode.length > 0 && safeEqualString(passcode, envPasscode)) {
      verified = true;
    } else if (storedHash) {
      verified = await verifyPassword(passcode, storedHash);
    }

    if (!verified) {
      const attempt = recordFailedAttempt(lockKey, 3);
      res.status(401).json({
        error: attempt.locked
          ? 'Hibás tulajdonosi mesterkód. Zárolva 15 percre.'
          : `Hibás tulajdonosi mesterkód. Hátralévő próba: ${attempt.remainingAttempts}.`,
      });
      return;
    }

    const ownerSecurityRow = db
      .prepare('SELECT owner_totp_enabled, owner_totp_secret FROM users WHERE id = ?')
      .get(user.id) as { owner_totp_enabled: number; owner_totp_secret: string | null } | undefined;

    if (ownerSecurityRow && Number(ownerSecurityRow.owner_totp_enabled) === 1 && ownerSecurityRow.owner_totp_secret) {
      if (!verifyTotpCode(ownerSecurityRow.owner_totp_secret, totpCode)) {
        const attempt = recordFailedAttempt(lockKey, 4);
        res.status(401).json({
          error: attempt.locked
            ? 'Érvénytelen 2FA hitelesítő kód. Zárolva 15 percre.'
            : 'Érvénytelen vagy hiányzó 6 jegyű 2FA hitelesítő kód.',
          requiresTotp: true,
        });
        return;
      }
    }

    clearFailedAttempts(lockKey);
    if (req.authTokenHash) {
      db.prepare('UPDATE sessions SET admin_elevated = 1 WHERE token_hash = ?').run(req.authTokenHash);
    }
    logAdminAction({ id: user.id, username: user.username, role: 'owner' }, 'OWNER_ELEVATED', 'session', user.id, 'Tulajdonosi munkamenet megerősítve');
    res.json({ ok: true, adminElevated: true });
  });

  // ==================== REAL ANALYTICS & 14-DAY CHARTS ====================
  router.get('/owner/analytics', requireStaff, (req: AuthedRequest, res: Response) => {
    if (req.authUser!.role !== 'owner' && !req.permissions?.can_view_settings) {
      res.status(403).json({ error: 'Nincs jogosultságod a tulajdonosi statisztikák megtekintéséhez.' });
      return;
    }

    const nowMs = Date.now();
    const dayAgo = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();
    const weekAgo = new Date(nowMs - 7 * 24 * 60 * 60 * 1000).toISOString();
    const monthAgo = new Date(nowMs - 30 * 24 * 60 * 60 * 1000).toISOString();

    const totalUsers = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
    const active24h = (
      db.prepare('SELECT COUNT(*) as c FROM users WHERE last_seen_at >= ? AND is_banned = 0').get(dayAgo) as { c: number }
    ).c;
    const active7d = (
      db.prepare('SELECT COUNT(*) as c FROM users WHERE last_seen_at >= ? AND is_banned = 0').get(weekAgo) as { c: number }
    ).c;
    const newUsers24h = (db.prepare('SELECT COUNT(*) as c FROM users WHERE created_at >= ?').get(dayAgo) as { c: number }).c;
    const newUsers7d = (db.prepare('SELECT COUNT(*) as c FROM users WHERE created_at >= ?').get(weekAgo) as { c: number }).c;
    const newUsers30d = (db.prepare('SELECT COUNT(*) as c FROM users WHERE created_at >= ?').get(monthAgo) as { c: number }).c;
    const totalVideos = (db.prepare('SELECT COUNT(*) as c FROM videos WHERE is_removed = 0').get() as { c: number }).c;
    const videos7d = (
      db.prepare('SELECT COUNT(*) as c FROM videos WHERE is_removed = 0 AND created_at >= ?').get(weekAgo) as { c: number }
    ).c;
    const totalViews = (
      db.prepare('SELECT COALESCE(SUM(views_count), 0) as s FROM videos WHERE is_removed = 0').get() as { s: number }
    ).s;
    const totalLikes = (db.prepare('SELECT COUNT(*) as c FROM video_likes').get() as { c: number }).c;
    const totalComments = (db.prepare('SELECT COUNT(*) as c FROM comments WHERE is_deleted = 0').get() as { c: number }).c;
    const totalFollows = (db.prepare('SELECT COUNT(*) as c FROM follows').get() as { c: number }).c;
    const activeAdmins = (
      db
        .prepare("SELECT COUNT(*) as c FROM users WHERE role IN ('owner', 'head_admin', 'admin', 'moderator', 'helper_moderator') AND is_banned = 0")
        .get() as { c: number }
    ).c;
    const openReports = (db.prepare("SELECT COUNT(*) as c FROM reports WHERE status = 'open'").get() as { c: number }).c;
    const bannedUsers = (db.prepare('SELECT COUNT(*) as c FROM users WHERE is_banned = 1').get() as { c: number }).c;
    const warningsCount = (db.prepare('SELECT COUNT(*) as c FROM user_warnings').get() as { c: number }).c;

    // 14-day series for SVG charts
    const dailySeries: {
      date: string;
      label: string;
      registrations: number;
      videos: number;
      likes: number;
      comments: number;
    }[] = [];

    for (let i = 13; i >= 0; i--) {
      const d = new Date(nowMs - i * 24 * 60 * 60 * 1000);
      const dayStr = d.toISOString().slice(0, 10);
      const start = `${dayStr}T00:00:00`;
      const end = `${dayStr}T23:59:59.999Z`;
      const regs = (
        db.prepare('SELECT COUNT(*) as c FROM users WHERE created_at >= ? AND created_at <= ?').get(start, end) as {
          c: number;
        }
      ).c;
      const vids = (
        db
          .prepare('SELECT COUNT(*) as c FROM videos WHERE is_removed = 0 AND created_at >= ? AND created_at <= ?')
          .get(start, end) as { c: number }
      ).c;
      const lks = (
        db.prepare('SELECT COUNT(*) as c FROM video_likes WHERE created_at >= ? AND created_at <= ?').get(start, end) as {
          c: number;
        }
      ).c;
      const cmts = (
        db
          .prepare('SELECT COUNT(*) as c FROM comments WHERE is_deleted = 0 AND created_at >= ? AND created_at <= ?')
          .get(start, end) as { c: number }
      ).c;

      dailySeries.push({
        date: dayStr,
        label: dayStr.slice(5),
        registrations: regs,
        videos: vids,
        likes: lks,
        comments: cmts,
      });
    }

    res.json({
      kpis: {
        totalUsers,
        active24h,
        active7d,
        newUsers24h,
        newUsers7d,
        newUsers30d,
        totalVideos,
        videos7d,
        totalViews,
        totalLikes,
        totalComments,
        totalFollows,
        activeAdmins,
        openReports,
        bannedUsers,
        warningsCount,
      },
      dailySeries,
    });
  });

  // ==================== STAFF & 12-PERMISSION RBAC MATRIX ====================
  router.get('/owner/staff', requirePermission('can_manage_admins'), (req: AuthedRequest, res: Response) => {
    if (req.authUser!.role !== 'owner' && !req.permissions?.can_manage_admins) {
      res.status(403).json({ error: 'Nincs jogosultságod az adminisztrátorok listájának megtekintéséhez.' });
      return;
    }

    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const rows = db
      .prepare(
        `SELECT id, username, email, avatar_url, role, is_banned, hocoins, created_at, last_seen_at
         FROM users
         WHERE 1 = 1 ${q ? 'AND (LOWER(username) LIKE ? OR LOWER(email) LIKE ?)' : ''}
         ORDER BY CASE role WHEN 'owner' THEN 0 WHEN 'head_admin' THEN 1 WHEN 'admin' THEN 2 WHEN 'moderator' THEN 3 WHEN 'helper_moderator' THEN 4 ELSE 5 END, created_at DESC
         LIMIT 200`
      )
      .all(...(q ? [`%${q}%`, `%${q}%`] : [])) as Record<string, unknown>[];

    res.json({
      staff: rows.map((r) => ({
        id: String(r.id),
        username: String(r.username),
        email: String(r.email),
        avatarUrl: String(r.avatar_url ?? ''),
        role: String(r.role),
        isBanned: Number(r.is_banned ?? 0) === 1,
        hocoins: Number(r.hocoins ?? 0),
        permissions: getEffectivePermissions(String(r.id), String(r.role)),
        createdAt: String(r.created_at),
      })),
    });
  });

  router.post('/owner/staff/:userId/role', requirePermission('can_manage_admins'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const targetId = String(req.params.userId);
    const nextRole = req.body.role;

    if (!['user', 'helper_moderator', 'moderator', 'admin', 'head_admin'].includes(nextRole)) {
      res.status(400).json({ error: 'Érvénytelen rang (user, helper_moderator, moderator, admin, head_admin).' });
      return;
    }

    const target = db.prepare('SELECT id, username, role FROM users WHERE id = ?').get(targetId) as
      | { id: string; username: string; role: string }
      | undefined;
    if (!target) {
      res.status(404).json({ error: 'A felhasználó nem található.' });
      return;
    }
    if (target.role === 'owner') {
      res.status(403).json({ error: 'A tulajdonosi rang nem módosítható és nem vonható vissza.' });
      return;
    }
    if ((nextRole === 'head_admin' || target.role === 'head_admin') && actor.role !== 'owner') {
      res.status(403).json({ error: 'Főadminisztrátori rangot kizárólag a tulajdonos adhat vagy módosíthat.' });
      return;
    }
    if (targetId === actor.id && actor.role !== 'owner') {
      res.status(403).json({ error: 'Saját jogosultságodat nem módosíthatod.' });
      return;
    }

    db.prepare('UPDATE users SET role = ? WHERE id = ?').run(nextRole, targetId);
    syncUserRoleRow(targetId, nextRole, actor.id);
    if (nextRole === 'user') {
      db.prepare('DELETE FROM admin_permissions WHERE user_id = ?').run(targetId);
      db.prepare('UPDATE sessions SET admin_elevated = 0 WHERE user_id = ?').run(targetId);
    } else {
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
          user_id, can_manage_users, can_delete_videos, can_moderate_comments, can_manage_bans,
          can_manage_reports, can_grant_badges, can_send_system_messages, can_send_global_announcements,
          can_edit_moderation, can_view_settings, can_edit_settings, can_manage_admins, updated_at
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
        targetId,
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
        new Date().toISOString()
      );
    }

    logAdminAction(actor, 'STAFF_ROLE_CHANGED', 'user', targetId, `@${target.username}: ${target.role} -> ${nextRole}`);
    createNotification(targetId, actor.id, 'system', null, `A jogosultsági szinted frissült a HóTikTokon: ${nextRole.toUpperCase()}`);
    res.json({ ok: true, role: nextRole, permissions: getEffectivePermissions(targetId, nextRole) });
  });

  router.put('/owner/staff/:userId/permissions', requirePermission('can_manage_admins'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const targetId = String(req.params.userId);
    const incoming = (req.body.permissions ?? {}) as Partial<Record<PermissionKey, boolean>>;

    const target = db.prepare('SELECT id, username, role FROM users WHERE id = ?').get(targetId) as
      | { id: string; username: string; role: string }
      | undefined;
    if (!target) {
      res.status(404).json({ error: 'A felhasználó nem található.' });
      return;
    }
    if (target.role === 'owner') {
      res.status(403).json({ error: 'A tulajdonosi jogosultságok nem módosíthatók.' });
      return;
    }
    if (target.role === 'user') {
      res.status(400).json({ error: 'Előbb léptesd elő moderátorrá vagy adminná a felhasználót.' });
      return;
    }
    if (actor.role !== 'owner' && targetId === actor.id) {
      res.status(403).json({ error: 'Saját magadnak nem adhatsz plusz jogosultságokat.' });
      return;
    }

    const current = getEffectivePermissions(targetId, target.role);
    const merged: Record<PermissionKey, boolean> = { ...current };
    for (const key of PERMISSION_KEYS) {
      if (typeof incoming[key] === 'boolean') {
        // Only owner can grant can_manage_admins or can_edit_settings
        if (actor.role !== 'owner' && (key === 'can_manage_admins' || key === 'can_edit_settings') && incoming[key]) {
          continue;
        }
        merged[key] = incoming[key]!;
      }
    }

    db.prepare(
      `INSERT INTO admin_permissions (
        user_id, can_manage_users, can_delete_videos, can_moderate_comments, can_manage_bans,
        can_manage_reports, can_grant_badges, can_send_system_messages, can_send_global_announcements,
        can_edit_moderation, can_view_settings, can_edit_settings, can_manage_admins, updated_at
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
      targetId,
      merged.can_manage_users ? 1 : 0,
      merged.can_delete_videos ? 1 : 0,
      merged.can_moderate_comments ? 1 : 0,
      merged.can_manage_bans ? 1 : 0,
      merged.can_manage_reports ? 1 : 0,
      merged.can_grant_badges ? 1 : 0,
      merged.can_send_system_messages ? 1 : 0,
      merged.can_send_global_announcements ? 1 : 0,
      merged.can_edit_moderation ? 1 : 0,
      merged.can_view_settings ? 1 : 0,
      merged.can_edit_settings ? 1 : 0,
      merged.can_manage_admins ? 1 : 0,
      new Date().toISOString()
    );

    logAdminAction(actor, 'PERMISSIONS_UPDATED', 'user', targetId, `@${target.username} jogosultsági mátrixa frissítve`);
    res.json({ ok: true, permissions: merged });
  });

  // ==================== BADGE STUDIO (OWNER / PERMITTED STAFF) ====================
  router.get('/owner/badges', requirePermission('can_grant_badges'), (_req: AuthedRequest, res: Response) => {
    const custom = db.prepare('SELECT * FROM custom_badges ORDER BY created_at DESC').all() as Record<string, unknown>[];
    const builtinList = Object.entries(BUILTIN_BADGE_INFO).map(([id, info]) => ({
      id,
      name: info.name,
      description: info.description,
      color: info.color,
      icon: info.icon,
      isTemporary: false,
      expiresDays: null,
      isRare: id.startsWith('rare_') || id === 'vip_winter',
      isCustom: false,
      createdAt: '',
    }));

    const customList = custom.map((c) => ({
      id: String(c.id),
      name: String(c.name),
      description: String(c.description),
      color: String(c.color),
      icon: String(c.icon),
      isTemporary: Number(c.is_temporary) === 1,
      expiresDays: c.expires_days !== null ? Number(c.expires_days) : null,
      isRare: Number(c.is_rare) === 1,
      isCustom: true,
      createdAt: String(c.created_at),
    }));

    res.json({ badges: [...customList, ...builtinList] });
  });

  // Only Owner can create/delete official custom badges
  router.post('/owner/badges', requireOwner, (req: AuthedRequest, res: Response) => {
    const owner = req.authUser!;
    const name = typeof req.body.name === 'string' ? req.body.name.trim().slice(0, 48) : '';
    const description = typeof req.body.description === 'string' ? req.body.description.trim().slice(0, 200) : '';
    const color =
      typeof req.body.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(req.body.color.trim())
        ? req.body.color.trim()
        : '#38BDF8';
    const icon = typeof req.body.icon === 'string' ? req.body.icon.trim().slice(0, 24) : 'award';
    const isTemporary = Boolean(req.body.isTemporary);
    const expiresDays = isTemporary ? Math.max(1, Math.min(365, Math.trunc(Number(req.body.expiresDays || 14)))) : null;
    const isRare = Boolean(req.body.isRare);

    if (name.length < 2) {
      res.status(400).json({ error: 'A jelvény neve legalább 2 karakter legyen.' });
      return;
    }

    const id = `custom_${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO custom_badges (id, name, description, color, icon, is_temporary, expires_days, is_rare, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, name, description, color, icon, isTemporary ? 1 : 0, expiresDays, isRare ? 1 : 0, owner.id, now);

    logAdminAction(owner, 'CUSTOM_BADGE_CREATED', 'badge', id, `${name} (${isTemporary ? `${expiresDays} napos` : 'állandó'})`);
    res.status(201).json({
      badge: {
        id,
        name,
        description,
        color,
        icon,
        isTemporary,
        expiresDays,
        isRare,
        isCustom: true,
        createdAt: now,
      },
    });
  });

  router.delete('/owner/badges/:id', requireOwner, (req: AuthedRequest, res: Response) => {
    const owner = req.authUser!;
    const id = String(req.params.id);
    db.prepare('DELETE FROM user_custom_badges WHERE badge_id = ?').run(id);
    db.prepare('DELETE FROM custom_badges WHERE id = ?').run(id);
    logAdminAction(owner, 'CUSTOM_BADGE_DELETED', 'badge', id, 'Egyedi jelvény törölve');
    res.json({ ok: true });
  });

  router.get('/owner/badges/holders', requirePermission('can_grant_badges'), (_req: AuthedRequest, res: Response) => {
    const nowIso = new Date().toISOString();
    const customRows = db
      .prepare(
        `SELECT ucb.id, ucb.user_id, ucb.badge_id, ucb.note, ucb.expires_at, ucb.created_at,
                u.username, u.avatar_url, cb.name AS custom_name, cb.color AS custom_color, cb.icon AS custom_icon, cb.is_rare
         FROM user_custom_badges ucb
         JOIN users u ON u.id = ucb.user_id
         LEFT JOIN custom_badges cb ON cb.id = ucb.badge_id
         WHERE ucb.expires_at IS NULL OR ucb.expires_at > ?
         ORDER BY ucb.created_at DESC LIMIT 200`
      )
      .all(nowIso) as Record<string, unknown>[];

    const holders = customRows.map((r) => {
      const bid = String(r.badge_id);
      const builtin = BUILTIN_BADGE_INFO[bid];
      return {
        grantId: String(r.id),
        userId: String(r.user_id),
        username: String(r.username),
        avatarUrl: String(r.avatar_url ?? ''),
        badgeId: bid,
        badgeName: r.custom_name ? String(r.custom_name) : builtin?.name ?? bid,
        color: r.custom_color ? String(r.custom_color) : builtin?.color ?? '#38BDF8',
        icon: r.custom_icon ? String(r.custom_icon) : builtin?.icon ?? 'award',
        isRare: Number(r.is_rare ?? 0) === 1,
        note: String(r.note ?? ''),
        expiresAt: r.expires_at ? String(r.expires_at) : null,
        grantedAt: String(r.created_at),
      };
    });

    res.json({ holders });
  });

  router.post('/owner/badges/grant', requirePermission('can_grant_badges'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const userId = typeof req.body.userId === 'string' ? req.body.userId.trim() : '';
    const badgeId = typeof req.body.badgeId === 'string' ? req.body.badgeId.trim() : '';
    const note = typeof req.body.note === 'string' ? req.body.note.trim().slice(0, 140) : '';
    const durationDaysRaw = req.body.durationDays !== undefined && req.body.durationDays !== null ? Number(req.body.durationDays) : null;

    const target = db.prepare('SELECT id, username FROM users WHERE id = ?').get(userId) as
      | { id: string; username: string }
      | undefined;
    if (!target) {
      res.status(404).json({ error: 'A kiválasztott felhasználó nem található.' });
      return;
    }

    const customBadge = db.prepare('SELECT * FROM custom_badges WHERE id = ?').get(badgeId) as
      | Record<string, unknown>
      | undefined;
    const builtin = BUILTIN_BADGE_INFO[badgeId];
    if (!customBadge && !builtin) {
      res.status(404).json({ error: 'A kiválasztott jelvény nem található.' });
      return;
    }

    if (customBadge && actor.role !== 'owner') {
      res.status(403).json({ error: 'Hivatalos egyedi jelvényt kizárólag a tulajdonos adományozhat.' });
      return;
    }

    let expiresAt: string | null = null;
    if (durationDaysRaw && Number.isFinite(durationDaysRaw) && durationDaysRaw > 0) {
      expiresAt = new Date(Date.now() + Math.min(365, Math.trunc(durationDaysRaw)) * 86400_000).toISOString();
    } else if (customBadge && Number(customBadge.is_temporary) === 1 && customBadge.expires_days) {
      expiresAt = new Date(Date.now() + Number(customBadge.expires_days) * 86400_000).toISOString();
    }

    const now = new Date().toISOString();
    const grantId = crypto.randomUUID();
    db.prepare(
      `INSERT INTO user_custom_badges (id, user_id, badge_id, granted_by, note, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, badge_id) DO UPDATE SET granted_by = excluded.granted_by, note = excluded.note, expires_at = excluded.expires_at, created_at = excluded.created_at`
    ).run(grantId, target.id, badgeId, actor.id, note, expiresAt, now);

    const badgeTitle = customBadge ? String(customBadge.name) : builtin!.name;
    logAdminAction(
      actor,
      'BADGE_GRANTED',
      'user',
      target.id,
      `@${target.username} kapta: ${badgeTitle}${expiresAt ? ` (${expiresAt.slice(0, 10)}-ig)` : ' (állandó)'}`
    );
    createNotification(
      target.id,
      actor.id,
      'system',
      null,
      `Különleges jelvényt kaptál: ${badgeTitle}! ${note ? `(${note})` : ''}`
    );

    res.json({ ok: true, badgeTitle, expiresAt });
  });

  router.post('/owner/badges/revoke', requirePermission('can_grant_badges'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const userId = typeof req.body.userId === 'string' ? req.body.userId.trim() : '';
    const badgeId = typeof req.body.badgeId === 'string' ? req.body.badgeId.trim() : '';

    db.prepare('DELETE FROM user_custom_badges WHERE user_id = ? AND badge_id = ?').run(userId, badgeId);
    db.prepare('DELETE FROM user_badges WHERE user_id = ? AND badge_id = ?').run(userId, badgeId);

    const target = db.prepare('SELECT username FROM users WHERE id = ?').get(userId) as { username: string } | undefined;
    logAdminAction(actor, 'BADGE_REVOKED', 'user', userId, `@${target?.username ?? userId}: ${badgeId} visszavonva`);
    res.json({ ok: true });
  });

  // ==================== PLATFORM SETTINGS (WEATHER, SEASON, EVENTS, MAINTENANCE, LOCKS, DAILY GIFT) ====================
  router.get('/owner/settings', requireStaff, (req: AuthedRequest, res: Response) => {
    if (req.authUser!.role !== 'owner' && !req.permissions?.can_view_settings) {
      res.status(403).json({ error: 'Nincs jogosultságod a platformbeállítások megtekintéséhez.' });
      return;
    }

    res.json({
      settings: {
        snowIntensity: Number(getSetting('snow_intensity') ?? '65'),
        snowstormActive: getSetting('snowstorm_active') === '1',
        auroraEnabled: getSetting('aurora_enabled') === '1',
        snowLoginAnim: getSetting('snow_login_anim') === '1',
        christmasThemeEnabled: getSetting('christmas_theme_enabled') !== '0',
        registrationEnabled: getSetting('registration_enabled') !== '0',
        coinPurchaseEnabled: getSetting('coin_purchase_enabled') !== '0',
        coinEarningEnabled: getSetting('coin_earning_enabled') !== '0',
        coinEarningDailyGift: getSetting('coin_earning_daily_gift') !== '0',
        coinEarningTasks: getSetting('coin_earning_tasks') !== '0',
        coinEarningActiveMenu: getSetting('coin_earning_active_menu') ?? 'both',
        coinGiftingEnabled: getSetting('coin_gifting_enabled') !== '0',
        shopEnabled: getSetting('shop_enabled') !== '0',
        paymentMode: getSetting('payment_mode') === 'live' ? 'live' : 'test',
        paymentProvider: getSetting('payment_provider') === 'simplepay' ? 'simplepay' : 'stripe',
        authHeroTitle: getSetting('auth_hero_title') ?? 'Örülünk, hogy itt vagy!',
        authChristmasGreeting: getSetting('auth_christmas_greeting') ?? 'Boldog karácsonyt! 🎄',
        authSubtitle: getSetting('auth_subtitle') ?? 'Csatlakozz a HóTikTok közösségéhez!',
        homeWelcomeText: getSetting('home_welcome_text') ?? '',
        season: getSetting('season') ?? 'winter',
        snowEventTitle: getSetting('snow_event_title') ?? '',
        snowEventUntil: getSetting('snow_event_until') ?? '',
        maintenanceMode: getSetting('maintenance_mode') === '1',
        maintenanceMessage: getSetting('maintenance_message') || DEFAULT_MAINTENANCE_MESSAGE,
        maintenanceUntil: getSetting('maintenance_until') ?? '',
        lockUploads: getSetting('lock_uploads') === '1',
        lockComments: getSetting('lock_comments') === '1',
        lockMessages: getSetting('lock_messages') === '1',
        dailyGiftCoins: Number(getSetting('daily_gift_coins') ?? '25'),
        monthlyFeaturedUserId: getSetting('monthly_featured_user_id') ?? '',
        appName: getSetting('app_name') ?? 'HóTikTok',
        brandSubtitle: getSetting('brand_subtitle') ?? 'Téli közösségi videómegosztó',
        brandColor: getSetting('brand_color') ?? '#38BDF8',
        appLogoUrl: getSetting('app_logo_url') ?? '',
        appBackgroundImage: getSetting('app_background_image') ?? '',
        appFooterText: getSetting('app_footer_text') ?? '',
        appAboutText: getSetting('app_about_text') ?? '',
        appWelcomeScreenEnabled: getSetting('app_welcome_screen_enabled') !== '0',
        appWelcomeScreenTitle: getSetting('app_welcome_screen_title') ?? 'Üdvözlünk a HóTikTokon! ❄️',
        appWelcomeScreenText: getSetting('app_welcome_screen_text') ?? 'Csatlakozz a téli közösséghez!',
        appWelcomeScreenImage: getSetting('app_welcome_screen_image') ?? '',
        minAppVersion: getSetting('min_app_version') ?? '1.0.0',
        currentAppVersion: getSetting('current_app_version') ?? '2.0.0',
        featureCallsEnabled: getSetting('feature_calls_enabled') !== '0',
        featureVoiceEnabled: getSetting('feature_voice_enabled') !== '0',
        featureGroupsEnabled: getSetting('feature_groups_enabled') !== '0',
        featureAdsEnabled: getSetting('feature_ads_enabled') !== '0',
        featurePromosEnabled: getSetting('feature_promos_enabled') !== '0',
        featureSubscriptionsEnabled: getSetting('feature_subscriptions_enabled') !== '0',
        featurePremiumEnabled: getSetting('feature_premium_enabled') !== '0',
        creatorSupportEnabled: getSetting('creator_support_enabled') !== '0',
      },
    });
  });

  router.put('/owner/settings', requirePermission('can_edit_settings'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const body = req.body as Record<string, unknown>;

    if (body.snowIntensity !== undefined) {
      const val = Math.max(0, Math.min(100, Math.round(Number(body.snowIntensity))));
      if (Number.isFinite(val)) setSetting('snow_intensity', String(val));
    }
    if (typeof body.snowstormActive === 'boolean') setSetting('snowstorm_active', body.snowstormActive ? '1' : '0');
    if (typeof body.auroraEnabled === 'boolean') setSetting('aurora_enabled', body.auroraEnabled ? '1' : '0');
    if (typeof body.snowLoginAnim === 'boolean') setSetting('snow_login_anim', body.snowLoginAnim ? '1' : '0');
    if (typeof body.christmasThemeEnabled === 'boolean') {
      setSetting('christmas_theme_enabled', body.christmasThemeEnabled ? '1' : '0');
    }
    if (typeof body.registrationEnabled === 'boolean') {
      setSetting('registration_enabled', body.registrationEnabled ? '1' : '0');
    }
    if (typeof body.coinPurchaseEnabled === 'boolean') {
      setSetting('coin_purchase_enabled', body.coinPurchaseEnabled ? '1' : '0');
    }
    if (typeof body.coinGiftingEnabled === 'boolean') {
      setSetting('coin_gifting_enabled', body.coinGiftingEnabled ? '1' : '0');
    }
    if (typeof body.shopEnabled === 'boolean') {
      setSetting('shop_enabled', body.shopEnabled ? '1' : '0');
    }
    if (typeof body.paymentMode === 'string' && ['test', 'live'].includes(body.paymentMode)) {
      setSetting('payment_mode', body.paymentMode);
    }
    if (typeof body.paymentProvider === 'string' && ['stripe', 'simplepay'].includes(body.paymentProvider)) {
      setSetting('payment_provider', body.paymentProvider);
    }
    if (typeof body.authHeroTitle === 'string') {
      setSetting('auth_hero_title', body.authHeroTitle.trim().slice(0, 120) || 'Örülünk, hogy itt vagy!');
    }
    if (typeof body.authChristmasGreeting === 'string') {
      setSetting('auth_christmas_greeting', body.authChristmasGreeting.trim().slice(0, 120) || 'Boldog karácsonyt! 🎄');
    }
    if (typeof body.authSubtitle === 'string') {
      setSetting('auth_subtitle', body.authSubtitle.trim().slice(0, 160) || 'Csatlakozz a HóTikTok közösségéhez!');
    }
    if (typeof body.homeWelcomeText === 'string') {
      setSetting('home_welcome_text', body.homeWelcomeText.trim().slice(0, 200));
    }
    if (typeof body.season === 'string' && ['winter', 'christmas', 'aurora', 'frost'].includes(body.season)) {
      setSetting('season', body.season);
    }
    if (typeof body.snowEventTitle === 'string') setSetting('snow_event_title', body.snowEventTitle.trim().slice(0, 120));
    if (typeof body.snowEventUntil === 'string') setSetting('snow_event_until', body.snowEventUntil.trim().slice(0, 60));

    if (typeof body.maintenanceMode === 'boolean') setSetting('maintenance_mode', body.maintenanceMode ? '1' : '0');
    if (typeof body.maintenanceMessage === 'string') {
      setSetting('maintenance_message', body.maintenanceMessage.trim().slice(0, 300) || DEFAULT_MAINTENANCE_MESSAGE);
    }
    if (typeof body.maintenanceUntil === 'string') setSetting('maintenance_until', body.maintenanceUntil.trim().slice(0, 60));

    if (typeof body.lockUploads === 'boolean') setSetting('lock_uploads', body.lockUploads ? '1' : '0');
    if (typeof body.lockComments === 'boolean') setSetting('lock_comments', body.lockComments ? '1' : '0');
    if (typeof body.lockMessages === 'boolean') setSetting('lock_messages', body.lockMessages ? '1' : '0');

    if (body.dailyGiftCoins !== undefined) {
      const coins = Math.max(1, Math.min(1000, Math.round(Number(body.dailyGiftCoins))));
      if (Number.isFinite(coins)) setSetting('daily_gift_coins', String(coins));
    }
    if (typeof body.monthlyFeaturedUserId === 'string') {
      setSetting('monthly_featured_user_id', body.monthlyFeaturedUserId.trim().slice(0, 64));
    }

    // HóGlobal Settings, HóForce Update, HóFeature Control
    if (typeof body.appName === 'string' && body.appName.trim()) {
      setSetting('app_name', body.appName.trim().slice(0, 40));
    }
    if (typeof body.brandSubtitle === 'string') {
      setSetting('brand_subtitle', body.brandSubtitle.trim().slice(0, 100));
    }
    if (typeof body.brandColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.brandColor.trim())) {
      setSetting('brand_color', body.brandColor.trim());
    }
    if (typeof body.appLogoUrl === 'string') {
      setSetting('app_logo_url', body.appLogoUrl.trim().slice(0, 500));
    }
    if (typeof body.appBackgroundImage === 'string') {
      setSetting('app_background_image', body.appBackgroundImage.trim().slice(0, 500));
    }
    if (typeof body.appFooterText === 'string') {
      setSetting('app_footer_text', body.appFooterText.trim().slice(0, 500));
    }
    if (typeof body.appAboutText === 'string') {
      setSetting('app_about_text', body.appAboutText.trim().slice(0, 2000));
    }
    if (typeof body.appWelcomeScreenEnabled === 'boolean') {
      setSetting('app_welcome_screen_enabled', body.appWelcomeScreenEnabled ? '1' : '0');
    }
    if (typeof body.appWelcomeScreenTitle === 'string') {
      setSetting('app_welcome_screen_title', body.appWelcomeScreenTitle.trim().slice(0, 120));
    }
    if (typeof body.appWelcomeScreenText === 'string') {
      setSetting('app_welcome_screen_text', body.appWelcomeScreenText.trim().slice(0, 500));
    }
    if (typeof body.appWelcomeScreenImage === 'string') {
      setSetting('app_welcome_screen_image', body.appWelcomeScreenImage.trim().slice(0, 500));
    }
    if (typeof body.minAppVersion === 'string' && /^\d+\.\d+\.\d+$/.test(body.minAppVersion.trim())) {
      setSetting('min_app_version', body.minAppVersion.trim());
    }
    if (typeof body.currentAppVersion === 'string' && /^\d+\.\d+\.\d+$/.test(body.currentAppVersion.trim())) {
      setSetting('current_app_version', body.currentAppVersion.trim());
    }
    if (typeof body.featureCallsEnabled === 'boolean') setSetting('feature_calls_enabled', body.featureCallsEnabled ? '1' : '0');
    if (typeof body.featureVoiceEnabled === 'boolean') setSetting('feature_voice_enabled', body.featureVoiceEnabled ? '1' : '0');
    if (typeof body.featureGroupsEnabled === 'boolean') setSetting('feature_groups_enabled', body.featureGroupsEnabled ? '1' : '0');
    if (typeof body.featureAdsEnabled === 'boolean') setSetting('feature_ads_enabled', body.featureAdsEnabled ? '1' : '0');
    if (typeof body.featurePromosEnabled === 'boolean') setSetting('feature_promos_enabled', body.featurePromosEnabled ? '1' : '0');
    if (typeof body.featureSubscriptionsEnabled === 'boolean') {
      setSetting('feature_subscriptions_enabled', body.featureSubscriptionsEnabled ? '1' : '0');
    }
    if (typeof body.featurePremiumEnabled === 'boolean') {
      setSetting('feature_premium_enabled', body.featurePremiumEnabled ? '1' : '0');
    }
    if (typeof body.creatorSupportEnabled === 'boolean') {
      setSetting('creator_support_enabled', body.creatorSupportEnabled ? '1' : '0');
    }

    if (typeof body.coinEarningEnabled === 'boolean') setSetting('coin_earning_enabled', body.coinEarningEnabled ? '1' : '0');
    if (typeof body.coinEarningDailyGift === 'boolean') setSetting('coin_earning_daily_gift', body.coinEarningDailyGift ? '1' : '0');
    if (typeof body.coinEarningTasks === 'boolean') setSetting('coin_earning_tasks', body.coinEarningTasks ? '1' : '0');
    if (typeof body.coinEarningActiveMenu === 'string' && ['daily_gift', 'tasks', 'both'].includes(body.coinEarningActiveMenu)) {
      setSetting('coin_earning_active_menu', body.coinEarningActiveMenu);
    }

    broadcastAll('platform:updated', { ts: Date.now() });
    logAdminAction(actor, 'PLATFORM_SETTINGS_UPDATED', 'settings', null, 'Platformbeállítások / funkciókapcsolók frissítve');
    res.json({ ok: true });
  });

  // ==================== HÓOWNER SECURITY (2FA TOTP) ====================
  router.get('/owner/security/2fa', requireOwner, (req: AuthedRequest, res: Response) => {
    const owner = req.authUser!;
    const row = db
      .prepare('SELECT owner_totp_enabled, owner_totp_secret FROM users WHERE id = ?')
      .get(owner.id) as { owner_totp_enabled: number; owner_totp_secret: string | null } | undefined;

    let secret = row?.owner_totp_secret || '';
    if (!secret) {
      secret = generateTotpSecret();
      db.prepare('UPDATE users SET owner_totp_secret = ? WHERE id = ?').run(secret, owner.id);
    }
    const issuer = encodeURIComponent(getSetting('app_name') || 'HóTikTok');
    const label = encodeURIComponent(`HóTikTok:${owner.username}`);
    const otpauthUrl = `otpauth://totp/${label}?secret=${secret}&issuer=${issuer}`;

    res.json({
      enabled: Number(row?.owner_totp_enabled ?? 0) === 1,
      secret: Number(row?.owner_totp_enabled ?? 0) === 1 ? undefined : secret,
      otpauthUrl: Number(row?.owner_totp_enabled ?? 0) === 1 ? undefined : otpauthUrl,
    });
  });

  router.post('/owner/security/2fa/enable', requireOwner, (req: AuthedRequest, res: Response) => {
    const owner = req.authUser!;
    const code = typeof req.body.code === 'string' ? req.body.code.trim() : '';
    const row = db
      .prepare('SELECT owner_totp_secret, owner_totp_enabled FROM users WHERE id = ?')
      .get(owner.id) as { owner_totp_secret: string | null; owner_totp_enabled: number } | undefined;

    if (!row?.owner_totp_secret) {
      res.status(400).json({ error: 'Előbb kérd le a 2FA beállítási kulcsot.' });
      return;
    }
    if (!verifyTotpCode(row.owner_totp_secret, code)) {
      res.status(400).json({ error: 'Hibás 6 jegyű hitelesítő kód. Ellenőrizd az időt és a kódot!' });
      return;
    }

    db.prepare('UPDATE users SET owner_totp_enabled = 1 WHERE id = ?').run(owner.id);
    logAdminAction(owner, 'OWNER_2FA_ENABLED', 'security', owner.id, 'Tulajdonosi TOTP kétfaktoros hitelesítés aktiválva');
    res.json({ ok: true, enabled: true });
  });

  router.post('/owner/security/2fa/disable', requireOwner, (req: AuthedRequest, res: Response) => {
    const owner = req.authUser!;
    const code = typeof req.body.code === 'string' ? req.body.code.trim() : '';
    const row = db
      .prepare('SELECT owner_totp_secret, owner_totp_enabled FROM users WHERE id = ?')
      .get(owner.id) as { owner_totp_secret: string | null; owner_totp_enabled: number } | undefined;

    if (row?.owner_totp_enabled === 1 && row.owner_totp_secret) {
      if (!verifyTotpCode(row.owner_totp_secret, code)) {
        res.status(400).json({ error: 'A kikapcsoláshoz érvényes 2FA kód szükséges.' });
        return;
      }
    }
    db.prepare('UPDATE users SET owner_totp_enabled = 0, owner_totp_secret = NULL WHERE id = ?').run(owner.id);
    logAdminAction(owner, 'OWNER_2FA_DISABLED', 'security', owner.id, 'Tulajdonosi 2FA kikapcsolva');
    res.json({ ok: true, enabled: false });
  });

  // ==================== HÓLIVE USERS & HÓDEVICE MANAGER ====================
  router.get('/owner/live-users', requireStaff, (req: AuthedRequest, res: Response) => {
    if (req.authUser!.role !== 'owner' && !req.permissions?.can_view_settings) {
      res.status(403).json({ error: 'Nincs jogosultságod.' });
      return;
    }
    const rt = getRealtimeStats();
    const recentCutoff = new Date(Date.now() - 5 * 60_000).toISOString();
    const onlineIdsSet = new Set(rt.onlineUserIds);

    const rows = db
      .prepare(
        `SELECT id, username, avatar_url, role, last_seen_at, is_verified_creator
         FROM users
         WHERE is_banned = 0 AND is_locked = 0 AND (last_seen_at >= ? ${
           rt.onlineUserIds.length > 0 ? `OR id IN (${rt.onlineUserIds.map(() => '?').join(',')})` : ''
         })
         ORDER BY last_seen_at DESC LIMIT 80`
      )
      .all(recentCutoff, ...rt.onlineUserIds) as Record<string, unknown>[];

    res.json({
      onlineUsersCount: rt.onlineUsersCount,
      activeSocketsCount: rt.activeSocketsCount,
      activeCallsCount: rt.activeCallsCount,
      users: rows.map((u) => ({
        id: String(u.id),
        username: String(u.username),
        avatarUrl: String(u.avatar_url ?? ''),
        role: String(u.role),
        isVerifiedCreator: Number(u.is_verified_creator ?? 0) === 1,
        wsConnected: onlineIdsSet.has(String(u.id)),
        lastSeenAt: u.last_seen_at ? String(u.last_seen_at) : null,
      })),
    });
  });

  router.get('/owner/devices', requireStaff, (req: AuthedRequest, res: Response) => {
    if (req.authUser!.role !== 'owner' && !req.permissions?.can_manage_users) {
      res.status(403).json({ error: 'Nincs jogosultságod az eszközök kezeléséhez.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const rows = db
      .prepare(
        `SELECT s.token_hash, s.user_id, s.admin_elevated, s.device_label, s.ip_address, s.user_agent,
                s.last_active_at, s.expires_at, s.created_at,
                u.username, u.role, u.avatar_url
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.revoked = 0 AND s.expires_at > ?
         ORDER BY COALESCE(s.last_active_at, s.created_at) DESC LIMIT 120`
      )
      .all(nowIso) as Record<string, unknown>[];

    res.json({
      devices: rows.map((r) => ({
        sessionKey: String(r.token_hash).slice(0, 16),
        userId: String(r.user_id),
        username: String(r.username),
        role: String(r.role),
        avatarUrl: String(r.avatar_url ?? ''),
        deviceLabel: String(r.device_label || 'Ismeretlen eszköz'),
        ipAddress: String(r.ip_address || '-'),
        userAgent: String(r.user_agent || ''),
        adminElevated: Number(r.admin_elevated ?? 0) === 1,
        isCurrent: req.authTokenHash ? String(r.token_hash) === req.authTokenHash : false,
        lastActiveAt: r.last_active_at ? String(r.last_active_at) : String(r.created_at),
        createdAt: String(r.created_at),
      })),
    });
  });

  router.delete('/owner/devices/:sessionKey', requirePermission('can_manage_users'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const key = String(req.params.sessionKey).trim();
    if (!/^[a-f0-9]{16}$/i.test(key)) {
      res.status(400).json({ error: 'Érvénytelen munkamenet-azonosító.' });
      return;
    }

    const row = db
      .prepare(
        `SELECT s.token_hash, s.user_id, u.username, u.role
         FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash LIKE ? LIMIT 1`
      )
      .get(`${key}%`) as { token_hash: string; user_id: string; username: string; role: string } | undefined;

    if (!row) {
      res.status(404).json({ error: 'A munkamenet nem található.' });
      return;
    }
    if (row.role === 'owner' && actor.role !== 'owner') {
      res.status(403).json({ error: 'A tulajdonosi munkamenetet nem léptetheted ki.' });
      return;
    }

    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(row.token_hash);
    logAdminAction(actor, 'DEVICE_SESSION_REVOKED', 'session', row.user_id, `@${row.username} munkamenet kényszerített kiléptetése`);
    res.json({ ok: true });
  });

  // ==================== HÓACCOUNT LOCK & HÓVERIFIED ====================
  router.post('/owner/users/:id/lock', requirePermission('can_manage_bans'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const targetId = String(req.params.id);
    const locked = Boolean(req.body.locked);
    const reason = typeof req.body.reason === 'string' ? req.body.reason.trim().slice(0, 200) : 'Biztonsági fiókzárolás';

    if (targetId === actor.id) {
      res.status(400).json({ error: 'Saját fiókodat nem zárolhatod.' });
      return;
    }
    const target = db.prepare('SELECT id, username, role FROM users WHERE id = ?').get(targetId) as
      | { id: string; username: string; role: string }
      | undefined;
    if (!target) {
      res.status(404).json({ error: 'A felhasználó nem található.' });
      return;
    }
    if (target.role === 'owner') {
      res.status(403).json({ error: 'A tulajdonos fiókja védett.' });
      return;
    }

    db.prepare('UPDATE users SET is_locked = ?, lock_reason = ? WHERE id = ?').run(locked ? 1 : 0, locked ? reason : '', targetId);
    if (locked) {
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId);
    }
    logAdminAction(
      actor,
      locked ? 'ACCOUNT_LOCKED' : 'ACCOUNT_UNLOCKED',
      'user',
      targetId,
      locked ? `@${target.username}: ${reason}` : `@${target.username} zárolás feloldva`
    );
    res.json({ ok: true, isLocked: locked });
  });

  router.post('/owner/users/:id/verify', requirePermission('can_manage_users'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const targetId = String(req.params.id);
    const verified = Boolean(req.body.verified);

    const target = db.prepare('SELECT id, username FROM users WHERE id = ?').get(targetId) as
      | { id: string; username: string }
      | undefined;
    if (!target) {
      res.status(404).json({ error: 'A felhasználó nem található.' });
      return;
    }

    db.prepare('UPDATE users SET is_verified_creator = ? WHERE id = ?').run(verified ? 1 : 0, targetId);
    logAdminAction(
      actor,
      verified ? 'CREATOR_VERIFIED' : 'CREATOR_UNVERIFIED',
      'user',
      targetId,
      `@${target.username} hitelesített státusz: ${verified ? 'AKTÍV' : 'VISSZAVONVA'}`
    );
    if (verified) {
      createNotification(targetId, actor.id, 'system', null, 'Gratulálunk! Fiókod megkapta a Hitelesített HóAlkotó jelölést.');
    }
    res.json({ ok: true, isVerifiedCreator: verified });
  });

  // ==================== FELHASZNÁLÓ KEZELÉS ====================
  router.get('/owner/users', requirePermission('can_manage_users'), (req: AuthedRequest, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const role = typeof req.query.role === 'string' ? req.query.role.trim() : '';
    const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 50)));
    const offset = Math.max(0, Number(req.query.offset ?? 0));

    const conditions: string[] = [];
    const params: unknown[] = [];
    if (q) {
      conditions.push('(username LIKE ? OR email LIKE ?)');
      params.push(`%${q}%`, `%${q}%`);
    }
    if (role) {
      conditions.push('role = ?');
      params.push(role);
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const total = (db.prepare(`SELECT COUNT(*) AS c FROM users ${where}`).get(...params) as { c: number }).c;
    const rows = db.prepare(
      `SELECT id, username, email, role, is_banned, ban_reason, is_verified_creator, hocoins, hopoints, created_at, last_seen_at FROM users ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`
    ).all(...params, limit, offset) as {
      id: string; username: string; email: string; role: string; is_banned: number; ban_reason: string;
      is_verified_creator: number; hocoins: number; hopoints: number; created_at: string; last_seen_at: string | null;
    }[];
    res.json({ total, users: rows.map((r) => ({
      id: r.id, username: r.username, email: r.email, role: r.role,
      isBanned: r.is_banned === 1, banReason: r.ban_reason,
      isVerifiedCreator: r.is_verified_creator === 1,
      hocoins: r.hocoins, hopoints: r.hopoints,
      createdAt: r.created_at, lastSeenAt: r.last_seen_at,
    })) });
  });

  router.post('/owner/users/:id/role', requirePermission('can_manage_admins'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const targetId = String(req.params.id);
    const newRole = typeof req.body?.role === 'string' ? req.body.role.trim() : '';
    const validRoles = ['user', 'helper_moderator', 'moderator', 'admin', 'head_admin'];
    if (!validRoles.includes(newRole)) {
      res.status(400).json({ error: 'Érvénytelen rang.' });
      return;
    }
    if (targetId === actor.id) {
      res.status(400).json({ error: 'Saját rangodat nem módosíthatod.' });
      return;
    }
    const target = db.prepare('SELECT id, username, role FROM users WHERE id = ?').get(targetId) as
      | { id: string; username: string; role: string }
      | undefined;
    if (!target) {
      res.status(404).json({ error: 'A felhasználó nem található.' });
      return;
    }
    if (target.role === 'owner') {
      res.status(403).json({ error: 'A tulajdonos rangja védett.' });
      return;
    }
    db.prepare('UPDATE users SET role = ? WHERE id = ?').run(newRole, targetId);
    logAdminAction(actor, 'ROLE_CHANGED', 'user', targetId, `@${target.username}: ${target.role} → ${newRole}`);
    res.json({ ok: true, role: newRole });
  });

  router.delete('/owner/users/:id', requirePermission('can_manage_users'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const targetId = String(req.params.id);
    if (targetId === actor.id) {
      res.status(400).json({ error: 'Saját fiókodat nem törölheted.' });
      return;
    }
    const target = db.prepare('SELECT id, username, role FROM users WHERE id = ?').get(targetId) as
      | { id: string; username: string; role: string }
      | undefined;
    if (!target) {
      res.status(404).json({ error: 'A felhasználó nem található.' });
      return;
    }
    if (target.role === 'owner') {
      res.status(403).json({ error: 'A tulajdonos fiókja védett.' });
      return;
    }
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId);
    db.prepare('DELETE FROM users WHERE id = ?').run(targetId);
    logAdminAction(actor, 'USER_DELETED', 'user', targetId, `@${target.username} törölve`);
    res.json({ ok: true });
  });

  // ==================== VIDEÓ MODERÁLÁS ====================
  router.get('/owner/videos', requirePermission('can_delete_videos'), (req: AuthedRequest, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 50)));
    const offset = Math.max(0, Number(req.query.offset ?? 0));
    const conditions: string[] = [];
    const params: unknown[] = [];
    if (q) {
      conditions.push('(v.description LIKE ? OR u.username LIKE ?)');
      params.push(`%${q}%`, `%${q}%`);
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const total = (db.prepare(`SELECT COUNT(*) AS c FROM videos v JOIN users u ON u.id = v.user_id ${where}`).get(...params) as { c: number }).c;
    const rows = db.prepare(
      `SELECT v.id, v.user_id, v.description, v.thumbnail_url, v.views_count, v.is_removed, v.featured_until, v.created_at, u.username FROM videos v JOIN users u ON u.id = v.user_id ${where} ORDER BY v.created_at DESC LIMIT ? OFFSET ?`
    ).all(...params, limit, offset) as {
      id: string; user_id: string; description: string; thumbnail_url: string; views_count: number;
      is_removed: number; featured_until: string | null; created_at: string; username: string;
    }[];
    res.json({ total, videos: rows.map((r) => ({
      id: r.id, userId: r.user_id, username: r.username, description: r.description,
      thumbnailUrl: r.thumbnail_url, viewsCount: r.views_count,
      isRemoved: r.is_removed === 1, featuredUntil: r.featured_until,
      createdAt: r.created_at,
    })) });
  });

  router.post('/owner/videos/:id/remove', requirePermission('can_delete_videos'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const videoId = String(req.params.id);
    const removed = Boolean(req.body.removed);
    const target = db.prepare('SELECT id, user_id FROM videos WHERE id = ?').get(videoId) as { id: string; user_id: string } | undefined;
    if (!target) { res.status(404).json({ error: 'A videó nem található.' }); return; }
    db.prepare('UPDATE videos SET is_removed = ? WHERE id = ?').run(removed ? 1 : 0, videoId);
    logAdminAction(actor, removed ? 'VIDEO_REMOVED' : 'VIDEO_RESTORED', 'video', videoId, `video ${videoId}`);
    res.json({ ok: true, isRemoved: removed });
  });

  router.post('/owner/videos/:id/feature', requirePermission('can_delete_videos'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const videoId = String(req.params.id);
    const days = Math.max(1, Math.min(30, Number(req.body?.days ?? 7)));
    const target = db.prepare('SELECT id FROM videos WHERE id = ?').get(videoId) as { id: string } | undefined;
    if (!target) { res.status(404).json({ error: 'A videó nem található.' }); return; }
    const until = new Date(Date.now() + days * 86400000).toISOString();
    db.prepare('UPDATE videos SET featured_until = ? WHERE id = ?').run(until, videoId);
    logAdminAction(actor, 'VIDEO_FEATURED', 'video', videoId, `${days} napig featured`);
    res.json({ ok: true, featuredUntil: until });
  });

  router.post('/owner/videos/:id/unfeature', requirePermission('can_delete_videos'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const videoId = String(req.params.id);
    db.prepare('UPDATE videos SET featured_until = NULL WHERE id = ?').run(videoId);
    logAdminAction(actor, 'VIDEO_UNFEATURED', 'video', videoId, 'featured eltávolítva');
    res.json({ ok: true });
  });

  // ==================== ARculat és DEKORÁCIÓ KÖZPONT ====================
  const DECORATION_THEMES = [
    { id: 'normal', name: '✨ Normál, ünnep nélküli', emoji: '✨' },
    { id: 'christmas', name: '🎄 Karácsonyi dekoráció', emoji: '🎄' },
    { id: 'newyear', name: '🎆 Szilveszteri dekoráció', emoji: '🎆' },
    { id: 'easter', name: '🐰 Húsvéti dekoráció', emoji: '🐰' },
    { id: 'valentine', name: '❤️ Valentin-napi dekoráció', emoji: '❤️' },
    { id: 'halloween', name: '🎃 Halloween dekoráció', emoji: '🎃' },
    { id: 'national', name: '🇭🇺 Nemzeti ünnepi dekoráció', emoji: '🇭🇺' },
    { id: 'summer', name: '☀️ Nyári dekoráció', emoji: '☀️' },
    { id: 'spring', name: '🌸 Tavaszi dekoráció', emoji: '🌸' },
    { id: 'winter', name: '❄️ Téli dekoráció', emoji: '❄️' },
    { id: 'birthday', name: '🎉 Születésnapi dekoráció', emoji: '🎉' },
    { id: 'event', name: '🎊 Egyedi rendezvénydekoráció', emoji: '🎊' },
    { id: 'custom', name: '🎨 Teljesen egyedi dekoráció', emoji: '🎨' },
  ];

  router.get('/owner/decoration/themes', requireOwner, (_req: AuthedRequest, res: Response) => {
    res.json({ themes: DECORATION_THEMES });
  });

  router.get('/owner/decoration', requireOwner, (_req: AuthedRequest, res: Response) => {
    const raw = getSetting('decoration_config');
    let config: Record<string, unknown> = {};
    try { if (raw) config = JSON.parse(raw); } catch { /* ignore */ }
    const scheduleRaw = getSetting('decoration_schedule');
    let schedule: Record<string, unknown> = {};
    try { if (scheduleRaw) schedule = JSON.parse(scheduleRaw); } catch { /* ignore */ }
    res.json({ config, schedule, themes: DECORATION_THEMES });
  });

  router.put('/owner/decoration', requireOwner, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const { config, schedule } = req.body as { config?: unknown; schedule?: unknown };
    if (config !== undefined) {
      setSetting('decoration_config', JSON.stringify(config ?? {}));
    }
    if (schedule !== undefined) {
      setSetting('decoration_schedule', JSON.stringify(schedule ?? {}));
    }
    logAdminAction(actor, 'DECORATION_UPDATED', 'decoration', 'global', 'Arculat és dekoráció beállítások frissítve');
    broadcastAll('platform:updated', { ts: Date.now() });
    res.json({ ok: true });
  });

  router.post('/owner/decoration/preview', requireOwner, (req: AuthedRequest, res: Response) => {
    // Returns the config as-is for preview (client-side renders it)
    res.json({ ok: true, config: req.body?.config ?? {} });
  });

  router.post('/owner/decoration/reset', requireOwner, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    setSetting('decoration_config', '{}');
    setSetting('decoration_schedule', '{}');
    logAdminAction(actor, 'DECORATION_RESET', 'decoration', 'global', 'Arculat alapértelmezettre visszaállítva');
    broadcastAll('platform:updated', { ts: Date.now() });
    res.json({ ok: true });
  });

  // ==================== DEKORÁCIÓ KÉP KEZELÉS ====================
  const decorationUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      if (ALLOWED_STUDIO_MIME.has(file.mimetype)) cb(null, true);
      else cb(new Error('Csak PNG, JPG, WEBP, GIF vagy SVG fájl tölthető fel.'));
    },
  });

  router.post('/owner/decoration/images/upload', requireOwner, decorationUpload.single('image'), async (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    if (!req.file) {
      res.status(400).json({ error: 'Válassz ki egy képet.' });
      return;
    }
    const fileUrl = await uploadFile(req.file.buffer, 'studio', req.file.originalname, req.file.mimetype);
    const mediaId = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO studio_media (id, title, category, file_url, mime_type, size_bytes, uploaded_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(mediaId, req.file.originalname.slice(0, 80), 'decoration', fileUrl, req.file.mimetype, req.file.size, actor.id, now);
    logAdminAction(actor, 'DECORATION_IMAGE_UPLOADED', 'decoration_image', mediaId, req.file.originalname);
    res.status(201).json({ fileUrl, mediaId, originalName: req.file.originalname });
  });

  router.get('/owner/decoration/images', requireOwner, (_req: AuthedRequest, res: Response) => {
    const rows = db.prepare(
      "SELECT id, title, file_url, mime_type, size_bytes, created_at FROM studio_media WHERE category = 'decoration' ORDER BY created_at DESC"
    ).all() as { id: string; title: string; file_url: string; mime_type: string; size_bytes: number; created_at: string }[];
    res.json({ images: rows.map((r) => ({
      id: r.id, title: r.title, url: r.file_url, mimeType: r.mime_type,
      sizeBytes: r.size_bytes, createdAt: r.created_at,
    })) });
  });

  router.delete('/owner/decoration/images/:id', requireOwner, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id);
    const row = db.prepare("SELECT file_url FROM studio_media WHERE id = ? AND category = 'decoration'").get(id) as { file_url: string } | undefined;
    if (!row) { res.status(404).json({ error: 'A kép nem található.' }); return; }
    db.prepare("DELETE FROM studio_media WHERE id = ? AND category = 'decoration'").run(id);
    logAdminAction(actor, 'DECORATION_IMAGE_DELETED', 'decoration_image', id, 'Kép törölve');
    res.json({ ok: true });
  });

  // ==================== HÓSYSTEM MONITOR & HÓBACKUP ====================
  router.get('/owner/system', requireStaff, (req: AuthedRequest, res: Response) => {
    if (req.authUser!.role !== 'owner' && !req.permissions?.can_view_settings) {
      res.status(403).json({ error: 'Nincs jogosultságod a rendszermonitorhoz.' });
      return;
    }

    const mem = process.memoryUsage();
    let dbSizeBytes = 0;
    try {
      dbSizeBytes = fs.statSync(getDbFilePath()).size;
    } catch {
      dbSizeBytes = 0;
    }

    const counts = {
      users: (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c,
      videos: (db.prepare('SELECT COUNT(*) as c FROM videos WHERE is_removed = 0').get() as { c: number }).c,
      messages: (db.prepare('SELECT COUNT(*) as c FROM messages').get() as { c: number }).c,
      groupMessages: (db.prepare('SELECT COUNT(*) as c FROM group_messages').get() as { c: number }).c,
      activeSessions: (
        db.prepare('SELECT COUNT(*) as c FROM sessions WHERE revoked = 0 AND expires_at > ?').get(new Date().toISOString()) as {
          c: number;
        }
      ).c,
      payments: (db.prepare('SELECT COUNT(*) as c FROM payments').get() as { c: number }).c,
    };

    const rt = getRealtimeStats();
    const errors = db
      .prepare('SELECT * FROM system_errors ORDER BY created_at DESC LIMIT 30')
      .all() as Record<string, unknown>[];

    res.json({
      uptimeSeconds: Math.round(process.uptime()),
      nodeVersion: process.version,
      memory: {
        rssBytes: mem.rss,
        heapUsedBytes: mem.heapUsed,
        heapTotalBytes: mem.heapTotal,
      },
      dbSizeBytes,
      counts,
      realtime: rt,
      integrations: {
        stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY?.trim()),
        smtpConfigured: Boolean(process.env.SMTP_HOST?.trim()),
        turnConfigured: Boolean(process.env.TURN_URL?.trim()),
      },
      recentErrors: errors.map((e) => ({
        id: String(e.id),
        source: String(e.source),
        message: String(e.message),
        createdAt: String(e.created_at),
      })),
    });
  });

  router.get('/owner/backups', requireOwner, (_req: AuthedRequest, res: Response) => {
    const files = fs
      .readdirSync(backupsDir)
      .filter((f) => f.endsWith('.db'))
      .map((filename) => {
        const full = path.resolve(backupsDir, filename);
        const st = fs.statSync(full);
        return {
          filename,
          sizeBytes: st.size,
          createdAt: st.mtime.toISOString(),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    res.json({ backups: files });
  });

  router.post('/owner/backups', requireOwner, (req: AuthedRequest, res: Response) => {
    const owner = req.authUser!;
    const tag = typeof req.body?.tag === 'string' ? req.body.tag : 'manual';
    const created = createDatabaseBackup(tag);
    logAdminAction(owner, 'BACKUP_CREATED', 'backup', created.filename, `${Math.round(created.sizeBytes / 1024)} KB`);
    res.status(201).json({
      backup: {
        filename: created.filename,
        sizeBytes: created.sizeBytes,
        createdAt: created.createdAt,
      },
    });
  });

  router.get('/owner/backups/:filename/download', requireOwner, (req: AuthedRequest, res: Response) => {
    const filename = String(req.params.filename);
    if (!/^[a-zA-Z0-9._-]+\.db$/.test(filename)) {
      res.status(400).json({ error: 'Érvénytelen fájlnév.' });
      return;
    }
    const fullPath = path.resolve(backupsDir, filename);
    if (!fullPath.startsWith(backupsDir + path.sep) || !fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'A mentésfájl nem található.' });
      return;
    }
    res.download(fullPath, filename);
  });

  router.delete('/owner/backups/:filename', requireOwner, (req: AuthedRequest, res: Response) => {
    const owner = req.authUser!;
    const filename = String(req.params.filename);
    if (!/^[a-zA-Z0-9._-]+\.db$/.test(filename)) {
      res.status(400).json({ error: 'Érvénytelen fájlnév.' });
      return;
    }
    const fullPath = path.resolve(backupsDir, filename);
    if (!fullPath.startsWith(backupsDir + path.sep) || !fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'A mentésfájl nem található.' });
      return;
    }
    fs.unlinkSync(fullPath);
    logAdminAction(owner, 'BACKUP_DELETED', 'backup', filename, 'Biztonsági mentés törölve');
    res.json({ ok: true });
  });

  // ==================== HÓPROMO CODES ====================
  router.get('/owner/promos', requireStaff, (_req: AuthedRequest, res: Response) => {
    const rows = db.prepare('SELECT * FROM promo_codes ORDER BY created_at DESC').all() as Record<string, unknown>[];
    res.json({
      promos: rows.map((p) => ({
        id: String(p.id),
        code: String(p.code),
        discountPercent: Number(p.discount_percent ?? 0),
        bonusCoins: Number(p.bonus_coins ?? 0),
        maxUses: Number(p.max_uses ?? 0),
        usedCount: Number(p.used_count ?? 0),
        expiresAt: p.expires_at ? String(p.expires_at) : null,
        isActive: Number(p.is_active ?? 1) === 1,
        createdAt: String(p.created_at),
      })),
    });
  });

  router.post('/owner/promos', requirePermission('can_edit_settings'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const code = typeof req.body.code === 'string' ? req.body.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24) : '';
    const discountPercent = Math.max(0, Math.min(80, Math.trunc(Number(req.body.discountPercent ?? 0) || 0)));
    const bonusCoins = Math.max(0, Math.min(5000, Math.trunc(Number(req.body.bonusCoins ?? 0) || 0)));
    const maxUses = Math.max(0, Math.min(100000, Math.trunc(Number(req.body.maxUses ?? 0) || 0)));
    const expiresAt = typeof req.body.expiresAt === 'string' && req.body.expiresAt.trim() ? req.body.expiresAt.trim() : null;

    if (code.length < 3) {
      res.status(400).json({ error: 'A promókód legalább 3 karakter (A-Z, 0-9) legyen.' });
      return;
    }
    if (discountPercent === 0 && bonusCoins === 0) {
      res.status(400).json({ error: 'Adj meg százalékos kedvezményt vagy bónusz HóCoint.' });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    try {
      db.prepare(
        `INSERT INTO promo_codes (id, code, discount_percent, bonus_coins, max_uses, used_count, expires_at, is_active, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, 1, ?, ?)`
      ).run(id, code, discountPercent, bonusCoins, maxUses, expiresAt, actor.id, now);
      logAdminAction(actor, 'PROMO_CREATED', 'promo', id, `${code} (${discountPercent}% / +${bonusCoins} HóCoin)`);
      res.status(201).json({ id, code });
    } catch {
      res.status(409).json({ error: 'Ez a promóciós kód már létezik.' });
    }
  });

  router.patch('/owner/promos/:id', requirePermission('can_edit_settings'), (req: AuthedRequest, res: Response) => {
    const id = String(req.params.id);
    const isActive = Boolean(req.body.isActive);
    db.prepare('UPDATE promo_codes SET is_active = ? WHERE id = ?').run(isActive ? 1 : 0, id);
    res.json({ ok: true });
  });

  router.delete('/owner/promos/:id', requirePermission('can_edit_settings'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id);
    db.prepare('DELETE FROM promo_codes WHERE id = ?').run(id);
    logAdminAction(actor, 'PROMO_DELETED', 'promo', id, 'Promóciós kód törölve');
    res.json({ ok: true });
  });

  // ==================== HÓSUBSCRIPTIONS & HÓPREMIUM ====================
  router.get('/owner/subscriptions', requireStaff, (_req: AuthedRequest, res: Response) => {
    const plans = db.prepare('SELECT * FROM subscription_plans ORDER BY sort_order ASC, price_huf ASC').all() as Record<
      string,
      unknown
    >[];
    const subscribers = db
      .prepare(
        `SELECT us.*, sp.name AS plan_name, u.username, u.avatar_url
         FROM user_subscriptions us
         JOIN subscription_plans sp ON sp.id = us.plan_id
         JOIN users u ON u.id = us.user_id
         ORDER BY us.started_at DESC LIMIT 80`
      )
      .all() as Record<string, unknown>[];

    res.json({
      plans: plans.map((p) => ({
        id: String(p.id),
        name: String(p.name),
        description: String(p.description),
        priceHuf: Number(p.price_huf),
        priceCoins: Number(p.price_coins),
        durationDays: Number(p.duration_days),
        isActive: Number(p.is_active) === 1,
      })),
      subscribers: subscribers.map((s) => ({
        id: String(s.id),
        userId: String(s.user_id),
        username: String(s.username),
        planName: String(s.plan_name),
        status: String(s.status),
        startedAt: String(s.started_at),
        expiresAt: String(s.expires_at),
      })),
    });
  });

  router.post('/owner/subscriptions/plans', requirePermission('can_edit_settings'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const name = typeof req.body.name === 'string' ? req.body.name.trim().slice(0, 60) : '';
    const description = typeof req.body.description === 'string' ? req.body.description.trim().slice(0, 200) : '';
    const priceHuf = Math.max(0, Math.trunc(Number(req.body.priceHuf ?? 0) || 0));
    const priceCoins = Math.max(10, Math.trunc(Number(req.body.priceCoins ?? 200) || 200));
    const durationDays = Math.max(1, Math.min(365, Math.trunc(Number(req.body.durationDays ?? 30) || 30)));
    if (name.length < 2) {
      res.status(400).json({ error: 'Add meg a csomag nevét.' });
      return;
    }
    const id = `plan_${crypto.randomUUID().slice(0, 10)}`;
    db.prepare(
      `INSERT INTO subscription_plans (id, name, description, price_huf, price_coins, duration_days, features_json, is_active, sort_order, created_at)
       VALUES (?, ?, ?, ?, ?, ?, '[]', 1, 10, ?)`
    ).run(id, name, description, priceHuf, priceCoins, durationDays, new Date().toISOString());
    logAdminAction(actor, 'SUBSCRIPTION_PLAN_CREATED', 'plan', id, name);
    res.status(201).json({ id });
  });

  router.patch('/owner/subscriptions/plans/:id', requirePermission('can_edit_settings'), (req: AuthedRequest, res: Response) => {
    const id = String(req.params.id);
    const isActive = Boolean(req.body.isActive);
    db.prepare('UPDATE subscription_plans SET is_active = ? WHERE id = ?').run(isActive ? 1 : 0, id);
    res.json({ ok: true });
  });

  // ==================== HÓADVERTISING ====================
  router.get('/owner/ads', requireStaff, (_req: AuthedRequest, res: Response) => {
    const rows = db.prepare('SELECT * FROM ad_placements ORDER BY created_at DESC').all() as Record<string, unknown>[];
    res.json({
      ads: rows.map((a) => ({
        id: String(a.id),
        title: String(a.title),
        body: String(a.body),
        ctaLabel: String(a.cta_label),
        ctaUrl: String(a.cta_url),
        placement: String(a.placement),
        isActive: Number(a.is_active) === 1,
        impressions: Number(a.impressions ?? 0),
        clicks: Number(a.clicks ?? 0),
        createdAt: String(a.created_at),
      })),
    });
  });

  router.post('/owner/ads', requirePermission('can_edit_settings'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const title = typeof req.body.title === 'string' ? req.body.title.trim().slice(0, 80) : '';
    const body = typeof req.body.body === 'string' ? req.body.body.trim().slice(0, 240) : '';
    const ctaLabel = typeof req.body.ctaLabel === 'string' && req.body.ctaLabel.trim() ? req.body.ctaLabel.trim().slice(0, 32) : 'Megnézem';
    const ctaUrl = typeof req.body.ctaUrl === 'string' ? req.body.ctaUrl.trim().slice(0, 240) : '';
    const placement = typeof req.body.placement === 'string' && ['portal', 'economy'].includes(req.body.placement) ? req.body.placement : 'portal';

    if (!title || !body) {
      res.status(400).json({ error: 'Add meg a hirdetés címét és szövegét.' });
      return;
    }
    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO ad_placements (id, title, body, cta_label, cta_url, placement, is_active, impressions, clicks, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, 0, 0, ?, ?)`
    ).run(id, title, body, ctaLabel, ctaUrl, placement, actor.id, new Date().toISOString());
    logAdminAction(actor, 'AD_CREATED', 'ad', id, title);
    res.status(201).json({ id });
  });

  router.patch('/owner/ads/:id', requirePermission('can_edit_settings'), (req: AuthedRequest, res: Response) => {
    const id = String(req.params.id);
    const isActive = Boolean(req.body.isActive);
    db.prepare('UPDATE ad_placements SET is_active = ? WHERE id = ?').run(isActive ? 1 : 0, id);
    res.json({ ok: true });
  });

  router.delete('/owner/ads/:id', requirePermission('can_edit_settings'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id);
    db.prepare('DELETE FROM ad_placements WHERE id = ?').run(id);
    logAdminAction(actor, 'AD_DELETED', 'ad', id, 'Hirdetési hely törölve');
    res.json({ ok: true });
  });

  // ==================== HÓOWNER NOTIFICATIONS (REAL ACTIONABLE EVENTS) ====================
  router.get('/owner/notifications', requireStaff, (req: AuthedRequest, res: Response) => {
    if (req.authUser!.role !== 'owner' && !req.permissions?.can_view_settings) {
      res.status(403).json({ error: 'Nincs jogosultságod.' });
      return;
    }
    const openReports = db
      .prepare("SELECT r.id, r.target_type, r.reason, r.created_at, u.username FROM reports r JOIN users u ON u.id = r.reporter_id WHERE r.status = 'open' ORDER BY r.created_at DESC LIMIT 15")
      .all() as Record<string, unknown>[];
    const openTickets = db
      .prepare("SELECT t.id, t.subject, t.priority, t.created_at, u.username FROM support_tickets t JOIN users u ON u.id = t.user_id WHERE t.status = 'open' ORDER BY CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END, t.created_at DESC LIMIT 15")
      .all() as Record<string, unknown>[];
    const failedLogins = db
      .prepare('SELECT id, identifier, ip_address, failure_reason, created_at FROM login_logs WHERE success = 0 ORDER BY created_at DESC LIMIT 15')
      .all() as Record<string, unknown>[];
    const sysErrors = db
      .prepare('SELECT id, source, message, created_at FROM system_errors ORDER BY created_at DESC LIMIT 10')
      .all() as Record<string, unknown>[];

    const items = [
      ...openReports.map((r) => ({
        id: `rep_${r.id}`,
        severity: 'high',
        category: 'Jelentés',
        title: `Nyitott ${String(r.target_type)} jelentés (@${String(r.username)})`,
        details: String(r.reason),
        createdAt: String(r.created_at),
      })),
      ...openTickets.map((t) => ({
        id: `tkt_${t.id}`,
        severity: 'medium',
        category: 'Támogatás',
        title: `${String(t.priority) === 'high' ? '⭐ Elsőbbségi' : 'Új'} támogatási jegy (@${String(t.username)})`,
        details: String(t.subject),
        createdAt: String(t.created_at),
      })),
      ...failedLogins.map((l) => ({
        id: `log_${l.id}`,
        severity: 'medium',
        category: 'Biztonság',
        title: `Sikertelen belépés (${String(l.identifier)})`,
        details: `IP: ${String(l.ip_address)} · ${String(l.failure_reason)}`,
        createdAt: String(l.created_at),
      })),
      ...sysErrors.map((e) => ({
        id: `err_${e.id}`,
        severity: 'high',
        category: 'Rendszerhiba',
        title: String(e.source),
        details: String(e.message),
        createdAt: String(e.created_at),
      })),
    ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    res.json({ notifications: items.slice(0, 40) });
  });

  // ==================== AUDIT LOGS ====================
  router.get('/owner/logs', requireStaff, (req: AuthedRequest, res: Response) => {
    if (req.authUser!.role !== 'owner' && !req.permissions?.can_view_settings) {
      res.status(403).json({ error: 'Nincs jogosultságod a naplók megtekintéséhez.' });
      return;
    }

    const rows = db.prepare('SELECT * FROM admin_logs ORDER BY created_at DESC LIMIT 150').all() as Record<
      string,
      unknown
    >[];

    res.json({
      logs: rows.map((r) => ({
        id: String(r.id),
        actorId: String(r.actor_id),
        actorUsername: String(r.actor_username),
        actorRole: String(r.actor_role),
        action: String(r.action),
        targetType: String(r.target_type),
        targetId: r.target_id ? String(r.target_id) : null,
        details: String(r.details),
        createdAt: String(r.created_at),
      })),
    });
  });

  // ==================== MODERATION TASK DELEGATION (STAFF TASKS) ====================
  router.get('/owner/mod-tasks', requireStaff, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const rows = db
      .prepare(
        `SELECT mt.*, u1.username AS assignee_username, u1.role AS assignee_role, u2.username AS assigner_username
         FROM mod_tasks mt
         JOIN users u1 ON u1.id = mt.assigned_to
         JOIN users u2 ON u2.id = mt.assigned_by
         ${actor.role === 'owner' || actor.role === 'head_admin' || req.permissions?.can_manage_admins ? '' : 'WHERE mt.assigned_to = ?'}
         ORDER BY CASE mt.status WHEN 'open' THEN 0 WHEN 'in_progress' THEN 1 ELSE 2 END, mt.created_at DESC LIMIT 80`
      )
      .all(...(actor.role === 'owner' || actor.role === 'head_admin' || req.permissions?.can_manage_admins ? [] : [actor.id])) as Record<
      string,
      unknown
    >[];

    res.json({
      tasks: rows.map((t) => ({
        id: String(t.id),
        title: String(t.title),
        description: String(t.description ?? ''),
        assignedTo: String(t.assigned_to),
        assigneeUsername: String(t.assignee_username),
        assigneeRole: String(t.assignee_role),
        assignedByUsername: String(t.assigner_username),
        priority: String(t.priority),
        status: String(t.status),
        dueAt: t.due_at ? String(t.due_at) : null,
        createdAt: String(t.created_at),
        updatedAt: String(t.updated_at),
      })),
    });
  });

  router.post('/owner/mod-tasks', requirePermission('can_manage_admins'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const title = typeof req.body.title === 'string' ? req.body.title.trim().slice(0, 120) : '';
    const description = typeof req.body.description === 'string' ? req.body.description.trim().slice(0, 600) : '';
    const assignedTo = typeof req.body.assignedTo === 'string' ? req.body.assignedTo.trim() : '';
    const priority = ['low', 'normal', 'high', 'urgent'].includes(String(req.body.priority))
      ? String(req.body.priority)
      : 'normal';
    const dueAt = typeof req.body.dueAt === 'string' && req.body.dueAt.trim() ? req.body.dueAt.trim() : null;

    if (!title || !assignedTo) {
      res.status(400).json({ error: 'Add meg a feladat címét és a felelős munkatársat.' });
      return;
    }
    const assignee = db.prepare('SELECT id, username, role FROM users WHERE id = ?').get(assignedTo) as
      | { id: string; username: string; role: string }
      | undefined;
    if (!assignee || assignee.role === 'user') {
      res.status(400).json({ error: 'Csak staff jogosultságú munkatársnak osztható ki moderációs feladat.' });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO mod_tasks (id, title, description, assigned_to, assigned_by, priority, status, due_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, title, description, assignedTo, actor.id, priority, 'open', dueAt, now, now);

    createNotification(assignedTo, actor.id, 'system', id, `Új moderációs feladatot kaptál: ${title}`);
    logAdminAction(actor, 'MOD_TASK_ASSIGNED', 'user', assignedTo, `@${assignee.username}: ${title}`);
    res.status(201).json({ id });
  });

  router.patch('/owner/mod-tasks/:id', requireStaff, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id);
    const status = ['open', 'in_progress', 'done'].includes(String(req.body.status)) ? String(req.body.status) : '';
    if (!status) {
      res.status(400).json({ error: 'Érvénytelen feladatstátusz.' });
      return;
    }
    const row = db.prepare('SELECT assigned_to, title FROM mod_tasks WHERE id = ?').get(id) as
      | { assigned_to: string; title: string }
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'A feladat nem található.' });
      return;
    }
    if (
      row.assigned_to !== actor.id &&
      actor.role !== 'owner' &&
      actor.role !== 'head_admin' &&
      !req.permissions?.can_manage_admins
    ) {
      res.status(403).json({ error: 'Csak a saját vagy kiemelt feladatok státuszát módosíthatod.' });
      return;
    }
    db.prepare('UPDATE mod_tasks SET status = ?, updated_at = ? WHERE id = ?').run(status, new Date().toISOString(), id);
    logAdminAction(actor, 'MOD_TASK_UPDATED', 'task', id, `${row.title} -> ${status}`);
    res.json({ ok: true, status });
  });

  router.delete('/owner/mod-tasks/:id', requirePermission('can_manage_admins'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id);
    db.prepare('DELETE FROM mod_tasks WHERE id = ?').run(id);
    logAdminAction(actor, 'MOD_TASK_DELETED', 'task', id, 'Moderációs feladat törölve');
    res.json({ ok: true });
  });

  // Keep unused import silenced cleanly
  void ALL_TRUE_PERMISSIONS;

  return router;
}

import crypto from 'node:crypto';
import { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';
import { db } from '../db.ts';
import { getEffectivePermissions, logAdminAction, normalizeRole, requireAuth } from '../security.ts';
import type { AdminPermissions, AuthedRequest } from '../security.ts';

type Notify = (
  userId: string,
  actorId: string,
  type: string,
  entityId: string | null,
  message: string
) => void;

const MOD_ROLES = ['owner', 'head_admin', 'admin', 'moderator', 'helper_moderator'];

function isModeratorRole(role: string): boolean {
  return MOD_ROLES.includes(role);
}

export function createModeratorRouter(createNotification: Notify) {
  const router = Router();

  // Minden végpont bejelentkezést és kinevezett moderátori (staff) rangot igényel.
  // Szándékosan NEM kér adminisztrátori "elevation"-t: a kinevezett moderátor
  // a saját bejelentkezésével éri el a pultot, a háttér pedig rang + jogosultság
  // alapján dönt minden egyes műveletnél.
  // A védelem csak a moderátori (/mod/...) végpontokra vonatkozik. Korábban
  // globális router.use volt, ami minden később regisztrált /api végpontot
  // (pl. /api/contests) is lezárt a normál felhasználók elől.
  router.use('/mod', requireAuth);
  router.use('/mod', (req: AuthedRequest, res: Response, next: NextFunction) => {
    const role = req.authUser?.role ?? 'user';
    if (!isModeratorRole(role)) {
      res.status(403).json({ error: 'Ehhez a felülethez kinevezett moderátori jogosultság szükséges.' });
      return;
    }
    next();
  });

  const perm = (req: AuthedRequest): AdminPermissions =>
    req.permissions ?? getEffectivePermissions(req.authUser!.id, req.authUser!.role);

  const has = (req: AuthedRequest, key: keyof AdminPermissions): boolean => {
    const role = req.authUser?.role;
    return role === 'owner' || Boolean(perm(req)[key]);
  };

  const requireAny = (req: AuthedRequest, res: Response, keys: (keyof AdminPermissions)[]): boolean => {
    if (keys.some((k) => has(req, k))) return true;
    res.status(403).json({ error: 'Ehhez a moderátori művelethez nincs jogosultságod.' });
    return false;
  };

  const todayIso = () => new Date().toISOString().slice(0, 10);

  // ==================== ÁTTEKINTÉS ====================
  router.get('/mod/overview', (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const dayStart = `${todayIso()}T00:00:00.000Z`;

    const openReports = (db.prepare("SELECT COUNT(*) AS c FROM reports WHERE status = 'open'").get() as { c: number }).c;
    const inProgressReports = (
      db.prepare("SELECT COUNT(*) AS c FROM reports WHERE status = 'in_progress'").get() as { c: number }
    ).c;
    const resolvedToday = (
      db
        .prepare("SELECT COUNT(*) AS c FROM reports WHERE status IN ('resolved','dismissed') AND resolved_at >= ?")
        .get(dayStart) as { c: number }
    ).c;
    const warningsToday = (
      db.prepare('SELECT COUNT(*) AS c FROM user_warnings WHERE created_at >= ?').get(dayStart) as { c: number }
    ).c;
    const actionsToday = (
      db.prepare('SELECT COUNT(*) AS c FROM admin_logs WHERE actor_id = ? AND created_at >= ?').get(actor.id, dayStart) as {
        c: number;
      }
    ).c;
    const bannedUsers = (db.prepare('SELECT COUNT(*) AS c FROM users WHERE is_banned = 1').get() as { c: number }).c;
    const openTasks = (
      db.prepare("SELECT COUNT(*) AS c FROM mod_tasks WHERE status IN ('open','in_progress')").get() as { c: number }
    ).c;
    const myTasks = (
      db.prepare("SELECT COUNT(*) AS c FROM mod_tasks WHERE assigned_to = ? AND status IN ('open','in_progress')").get(actor.id) as {
        c: number;
      }
    ).c;

    const recentLog = db
      .prepare(
        `SELECT id, actor_username, actor_role, action AS action_text, target_type, target_id, details, created_at
         FROM admin_logs ORDER BY created_at DESC LIMIT 8`
      )
      .all() as Record<string, unknown>[];

    const pendingReports = db
      .prepare(
        `SELECT r.id, r.target_type, r.reason, r.created_at, u.username AS reporter_username
         FROM reports r JOIN users u ON u.id = r.reporter_id
         WHERE r.status = 'open' ORDER BY r.created_at DESC LIMIT 5`
      )
      .all() as Record<string, unknown>[];

    res.json({
      role: normalizeRole(actor.role),
      permissions: perm(req),
      stats: {
        openReports,
        inProgressReports,
        resolvedToday,
        warningsToday,
        actionsToday,
        bannedUsers,
        openTasks,
        myTasks,
      },
      recentLog: recentLog.map((l) => ({
        id: String(l.id),
        actorUsername: String(l.actor_username),
        actorRole: normalizeRole(l.actor_role),
        action: String(l.action_text ?? l.action ?? ''),
        targetType: String(l.target_type ?? ''),
        targetId: l.target_id ? String(l.target_id) : null,
        details: String(l.details ?? ''),
        createdAt: String(l.created_at),
      })),
      pendingReports: pendingReports.map((r) => ({
        id: String(r.id),
        targetType: String(r.target_type),
        reason: String(r.reason),
        reporterUsername: String(r.reporter_username),
        createdAt: String(r.created_at),
      })),
    });
  });

  // ==================== FELHASZNÁLÓK KEZELÉSE ====================
  router.get('/mod/users', (req: AuthedRequest, res: Response) => {
    if (!requireAny(req, res, ['can_manage_users', 'can_manage_bans'])) return;
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const rows = db
      .prepare(
        `SELECT u.id, u.username, u.email, u.avatar_url, u.role, u.is_banned, u.ban_reason, u.ban_until,
                u.warnings_count, u.is_locked, u.created_at,
                (SELECT COUNT(*) FROM videos v WHERE v.user_id = u.id AND v.is_removed = 0) AS videos_count
         FROM users u
         ${q ? 'WHERE LOWER(u.username) LIKE ? OR LOWER(u.email) LIKE ?' : ''}
         ORDER BY CASE u.role WHEN 'owner' THEN 0 WHEN 'head_admin' THEN 1 WHEN 'admin' THEN 2
                 WHEN 'moderator' THEN 3 WHEN 'helper_moderator' THEN 4 ELSE 5 END, u.created_at DESC
         LIMIT 120`
      )
      .all(...(q ? [`%${q}%`, `%${q}%`] : [])) as Record<string, unknown>[];

    res.json({
      users: rows.map((u) => ({
        id: String(u.id),
        username: String(u.username),
        email: String(u.email),
        avatarUrl: String(u.avatar_url ?? ''),
        role: normalizeRole(u.role),
        isBanned: Number(u.is_banned ?? 0) === 1,
        banReason: String(u.ban_reason ?? ''),
        banUntil: u.ban_until ? String(u.ban_until) : null,
        warningsCount: Number(u.warnings_count ?? 0),
        isLocked: Number(u.is_locked ?? 0) === 1,
        videosCount: Number(u.videos_count ?? 0),
        createdAt: String(u.created_at),
      })),
    });
  });

  router.post('/mod/users/:id/warn', (req: AuthedRequest, res: Response) => {
    if (!requireAny(req, res, ['can_manage_users', 'can_manage_bans'])) return;
    const actor = req.authUser!;
    const targetId = String(req.params.id);
    const reason = typeof req.body.reason === 'string' ? req.body.reason.trim().slice(0, 240) : '';
    const severity = req.body.severity === 'critical' ? 'critical' : 'warning';

    if (!reason) {
      res.status(400).json({ error: 'Add meg a figyelmeztetés indokát.' });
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
      res.status(403).json({ error: 'A tulajdonos nem figyelmeztethető.' });
      return;
    }
    if (isModeratorRole(target.role) && actor.role !== 'owner') {
      res.status(403).json({ error: 'Moderátort vagy admint csak a tulajdonos figyelmeztethet.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO user_warnings (id, user_id, issued_by, reason, severity, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(crypto.randomUUID(), targetId, actor.id, reason, severity, now);
    db.prepare('UPDATE users SET warnings_count = warnings_count + 1 WHERE id = ?').run(targetId);
    db.prepare(
      'INSERT INTO system_messages (id, sender_id, recipient_id, title, body, is_global, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)'
    ).run(
      crypto.randomUUID(),
      actor.id,
      targetId,
      'Moderációs figyelmeztetés',
      `Figyelmeztetést kaptál: ${reason}`,
      now
    );
    createNotification(targetId, actor.id, 'system', null, `Figyelmeztetés érkezett: ${reason}`);
    logAdminAction(actor, 'USER_WARNED', 'user', targetId, `@${target.username}: ${reason}`);
    res.json({ ok: true });
  });

  router.post('/mod/users/:id/ban', (req: AuthedRequest, res: Response) => {
    if (!requireAny(req, res, ['can_manage_bans'])) return;
    const actor = req.authUser!;
    const targetId = String(req.params.id);
    const ban = Boolean(req.body.ban);
    const durationHours = req.body.durationHours ? Number(req.body.durationHours) : 0;
    const reason = typeof req.body.reason === 'string' ? req.body.reason.trim().slice(0, 200) : 'Szabályzatsértés';

    if (targetId === actor.id) {
      res.status(400).json({ error: 'Saját fiókodat nem tilthatod le.' });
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
      res.status(403).json({ error: 'A tulajdonos fiókja védett és nem tiltható le.' });
      return;
    }
    if (isModeratorRole(target.role) && actor.role !== 'owner') {
      res.status(403).json({ error: 'Csak a tulajdonos tilthat le adminisztrátort vagy moderátort.' });
      return;
    }

    let banUntil: string | null = null;
    if (ban && Number.isFinite(durationHours) && durationHours > 0) {
      banUntil = new Date(Date.now() + Math.min(24 * 365, durationHours) * 3600_000).toISOString();
    }

    db.prepare('UPDATE users SET is_banned = ?, ban_reason = ?, ban_until = ? WHERE id = ?').run(
      ban ? 1 : 0,
      ban ? reason : '',
      ban ? banUntil : null,
      targetId
    );
    if (ban) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId);

    logAdminAction(
      actor,
      ban ? (banUntil ? 'USER_TEMP_BANNED' : 'USER_PERM_BANNED') : 'USER_UNBANNED',
      'user',
      targetId,
      ban ? `@${target.username}: ${reason}${banUntil ? ` (${durationHours} óra)` : ' (végleges)'}` : `@${target.username} feloldva`
    );
    res.json({ ok: true, banUntil });
  });

  // ==================== BEJELENTÉSEK ====================
  router.get('/mod/reports', (req: AuthedRequest, res: Response) => {
    const status = typeof req.query.status === 'string' ? req.query.status : 'open';
    const where =
      status === 'all'
        ? ''
        : status === 'closed'
          ? "WHERE r.status IN ('resolved','dismissed')"
          : "WHERE r.status IN ('open','in_progress')";

    const rows = db
      .prepare(
        `SELECT r.*, u.username AS reporter_username,
                (SELECT v.description FROM videos v WHERE r.target_type = 'video' AND v.id = r.target_id) AS video_text,
                (SELECT c.content FROM comments c WHERE r.target_type = 'comment' AND c.id = r.target_id) AS comment_text,
                (SELECT tu.username FROM users tu WHERE r.target_type = 'user' AND tu.id = r.target_id) AS user_target,
                (SELECT m.content FROM messages m WHERE r.target_type = 'message' AND m.id = r.target_id) AS message_text
         FROM reports r JOIN users u ON u.id = r.reporter_id
         ${where}
         ORDER BY r.created_at DESC LIMIT 150`
      )
      .all() as Record<string, unknown>[];

    res.json({
      reports: rows.map((r) => ({
        id: String(r.id),
        reporterUsername: String(r.reporter_username),
        targetType: String(r.target_type),
        targetId: String(r.target_id),
        targetPreview: String(
          r.video_text ?? r.comment_text ?? r.user_target ?? r.message_text ?? ''
        ).slice(0, 220),
        reason: String(r.reason),
        details: String(r.details ?? ''),
        status: String(r.status),
        resolvedAt: r.resolved_at ? String(r.resolved_at) : null,
        createdAt: String(r.created_at),
      })),
    });
  });

  router.post('/mod/reports/:id/resolve', (req: AuthedRequest, res: Response) => {
    if (!requireAny(req, res, ['can_manage_reports'])) return;
    const actor = req.authUser!;
    const id = String(req.params.id);
    const status = ['resolved', 'dismissed', 'in_progress', 'open'].includes(String(req.body.status))
      ? String(req.body.status)
      : 'resolved';
    const report = db.prepare('SELECT * FROM reports WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!report) {
      res.status(404).json({ error: 'A bejelentés nem található.' });
      return;
    }
    const now = new Date().toISOString();
    const resolving = status === 'resolved' || status === 'dismissed';
    db.prepare('UPDATE reports SET status = ?, resolved_by = ?, resolved_at = ? WHERE id = ?').run(
      status,
      resolving ? actor.id : null,
      resolving ? now : null,
      id
    );
    if (report.reporter_id) {
      createNotification(String(report.reporter_id), actor.id, 'system', id, `Bejelentésed állapota: ${status}`);
    }
    logAdminAction(actor, 'REPORT_RESOLVED', 'report', id, `${status} (${String(report.target_type)}:${String(report.target_id)})`);
    res.json({ ok: true, status });
  });

  // ==================== ÜZENETEK MODERÁLÁSA ====================
  router.get('/mod/messages', (req: AuthedRequest, res: Response) => {
    if (!requireAny(req, res, ['can_moderate_comments'])) return;
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    const dms = db
      .prepare(
        `SELECT m.id, m.content, m.media_url, m.created_at, su.username AS sender_username, ru.username AS receiver_username
         FROM messages m JOIN users su ON su.id = m.sender_id JOIN users ru ON ru.id = m.receiver_id
         ${q ? 'WHERE LOWER(m.content) LIKE ?' : ''}
         ORDER BY m.created_at DESC LIMIT 80`
      )
      .all(...(q ? [`%${q}%`] : [])) as Record<string, unknown>[];

    const groups = db
      .prepare(
        `SELECT gm.id, gm.content, gm.media_url, gm.created_at, su.username AS sender_username, cg.name AS group_name
         FROM group_messages gm JOIN users su ON su.id = gm.sender_id JOIN chat_groups cg ON cg.id = gm.group_id
         ${q ? 'WHERE LOWER(gm.content) LIKE ?' : ''}
         ORDER BY gm.created_at DESC LIMIT 40`
      )
      .all(...(q ? [`%${q}%`] : [])) as Record<string, unknown>[];

    res.json({
      messages: [
        ...dms.map((m) => ({
          kind: 'dm' as const,
          id: String(m.id),
          senderUsername: String(m.sender_username),
          chatLabel: `@${String(m.receiver_username)}`,
          content: String(m.content ?? ''),
          mediaUrl: String(m.media_url ?? ''),
          createdAt: String(m.created_at),
        })),
        ...groups.map((m) => ({
          kind: 'group' as const,
          id: String(m.id),
          senderUsername: String(m.sender_username),
          chatLabel: String(m.group_name ?? 'Csoport'),
          content: String(m.content ?? ''),
          mediaUrl: String(m.media_url ?? ''),
          createdAt: String(m.created_at),
        })),
      ].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    });
  });

  router.delete('/mod/messages/:id', (req: AuthedRequest, res: Response) => {
    if (!requireAny(req, res, ['can_moderate_comments'])) return;
    const actor = req.authUser!;
    const id = String(req.params.id);
    const kind = req.query.kind === 'group' ? 'group' : 'dm';
    const table = kind === 'group' ? 'group_messages' : 'messages';
    const row = db.prepare(`SELECT content FROM ${table} WHERE id = ?`).get(id) as { content: string } | undefined;
    if (!row) {
      res.status(404).json({ error: 'Az üzenet nem található.' });
      return;
    }
    db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
    logAdminAction(actor, 'MESSAGE_REMOVED', kind === 'group' ? 'group_message' : 'message', id, String(row.content).slice(0, 120));
    res.json({ ok: true });
  });

  // ==================== TARTALMAK ELLENŐRZÉSE ====================
  router.get('/mod/content', (req: AuthedRequest, res: Response) => {
    if (!requireAny(req, res, ['can_delete_videos', 'can_moderate_comments'])) return;

    const videos = db
      .prepare(
        `SELECT v.id, v.description, v.video_url, v.thumbnail_url, v.category, v.views_count, v.created_at,
                u.username AS author_username, u.avatar_url AS author_avatar
         FROM videos v JOIN users u ON u.id = v.user_id
         WHERE v.is_removed = 0 ORDER BY v.created_at DESC LIMIT 60`
      )
      .all() as Record<string, unknown>[];

    const comments = db
      .prepare(
        `SELECT c.id, c.content, c.created_at, u.username AS author_username, v.id AS video_id, v.description AS video_text
         FROM comments c JOIN users u ON u.id = c.user_id JOIN videos v ON v.id = c.video_id
         WHERE c.is_deleted = 0 ORDER BY c.created_at DESC LIMIT 60`
      )
      .all() as Record<string, unknown>[];

    res.json({
      videos: videos.map((v) => ({
        id: String(v.id),
        description: String(v.description ?? ''),
        videoUrl: String(v.video_url),
        thumbnailUrl: String(v.thumbnail_url ?? ''),
        category: String(v.category ?? ''),
        viewsCount: Number(v.views_count ?? 0),
        authorUsername: String(v.author_username),
        authorAvatar: String(v.author_avatar ?? ''),
        createdAt: String(v.created_at),
      })),
      comments: comments.map((c) => ({
        id: String(c.id),
        content: String(c.content ?? ''),
        videoId: String(c.video_id),
        videoText: String(c.video_text ?? '').slice(0, 80),
        authorUsername: String(c.author_username),
        createdAt: String(c.created_at),
      })),
    });
  });

  router.delete('/mod/videos/:id', (req: AuthedRequest, res: Response) => {
    if (!requireAny(req, res, ['can_delete_videos'])) return;
    const actor = req.authUser!;
    const id = String(req.params.id);
    const video = db.prepare('SELECT description FROM videos WHERE id = ?').get(id) as { description: string } | undefined;
    if (!video) {
      res.status(404).json({ error: 'A videó nem található.' });
      return;
    }
    db.prepare('UPDATE videos SET is_removed = 1 WHERE id = ?').run(id);
    logAdminAction(actor, 'VIDEO_REMOVED', 'video', id, String(video.description ?? '').slice(0, 120));
    res.json({ ok: true });
  });

  router.delete('/mod/comments/:id', (req: AuthedRequest, res: Response) => {
    if (!requireAny(req, res, ['can_moderate_comments'])) return;
    const actor = req.authUser!;
    const id = String(req.params.id);
    const comment = db.prepare('SELECT content FROM comments WHERE id = ?').get(id) as { content: string } | undefined;
    if (!comment) {
      res.status(404).json({ error: 'A komment nem található.' });
      return;
    }
    db.prepare('UPDATE comments SET is_deleted = 1 WHERE id = ?').run(id);
    logAdminAction(actor, 'COMMENT_DELETED', 'comment', id, String(comment.content ?? '').slice(0, 120));
    res.json({ ok: true });
  });

  // ==================== KITILTOTT FELHASZNÁLÓK ====================
  router.get('/mod/bans', (req: AuthedRequest, res: Response) => {
    if (!requireAny(req, res, ['can_manage_bans'])) return;
    const rows = db
      .prepare(
        `SELECT id, username, email, avatar_url, role, ban_reason, ban_until, created_at
         FROM users WHERE is_banned = 1 ORDER BY ban_until IS NOT NULL, ban_until DESC LIMIT 200`
      )
      .all() as Record<string, unknown>[];
    res.json({
      bans: rows.map((u) => ({
        id: String(u.id),
        username: String(u.username),
        email: String(u.email),
        avatarUrl: String(u.avatar_url ?? ''),
        role: normalizeRole(u.role),
        banReason: String(u.ban_reason ?? ''),
        banUntil: u.ban_until ? String(u.ban_until) : null,
        createdAt: String(u.created_at),
      })),
    });
  });

  router.post('/mod/bans/:id/lift', (req: AuthedRequest, res: Response) => {
    if (!requireAny(req, res, ['can_manage_bans'])) return;
    const actor = req.authUser!;
    const id = String(req.params.id);
    const target = db.prepare('SELECT username FROM users WHERE id = ?').get(id) as { username: string } | undefined;
    if (!target) {
      res.status(404).json({ error: 'A felhasználó nem található.' });
      return;
    }
    db.prepare("UPDATE users SET is_banned = 0, ban_reason = '', ban_until = NULL WHERE id = ?").run(id);
    logAdminAction(actor, 'USER_UNBANNED', 'user', id, `@${target.username} kitiltás feloldva`);
    res.json({ ok: true });
  });

  // ==================== FIGYELMEZTETÉSEK ====================
  router.get('/mod/warnings', (req: AuthedRequest, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const rows = db
      .prepare(
        `SELECT w.id, w.reason, w.severity, w.created_at, u.username AS target_username, i.username AS issuer_username
         FROM user_warnings w
         JOIN users u ON u.id = w.user_id
         JOIN users i ON i.id = w.issued_by
         ${q ? 'WHERE LOWER(u.username) LIKE ?' : ''}
         ORDER BY w.created_at DESC LIMIT 150`
      )
      .all(...(q ? [`%${q}%`] : [])) as Record<string, unknown>[];
    res.json({
      warnings: rows.map((w) => ({
        id: String(w.id),
        targetUsername: String(w.target_username),
        issuerUsername: String(w.issuer_username),
        reason: String(w.reason),
        severity: String(w.severity),
        createdAt: String(w.created_at),
      })),
    });
  });

  // ==================== MODERÁTORI NAPLÓ ====================
  router.get('/mod/log', (req: AuthedRequest, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const rows = db
      .prepare(
        `SELECT id, actor_username, actor_role, action AS action_text, target_type, target_id, details, created_at
         FROM admin_logs
         ${q ? 'WHERE LOWER(action) LIKE ? OR LOWER(actor_username) LIKE ? OR LOWER(details) LIKE ?' : ''}
         ORDER BY created_at DESC LIMIT 200`
      )
      .all(...(q ? [`%${q}%`, `%${q}%`, `%${q}%`] : [])) as Record<string, unknown>[];
    res.json({
      log: rows.map((l) => ({
        id: String(l.id),
        actorUsername: String(l.actor_username),
        actorRole: normalizeRole(l.actor_role),
        action: String(l.action_text ?? l.action ?? ''),
        targetType: String(l.target_type ?? ''),
        targetId: l.target_id ? String(l.target_id) : null,
        details: String(l.details ?? ''),
        createdAt: String(l.created_at),
      })),
    });
  });

  // ==================== BEÁLLÍTÁSOK (jogosultságok / elérhető funkciók) ====================
  router.get('/mod/settings', (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    res.json({
      role: normalizeRole(actor.role),
      permissions: perm(req),
    });
  });

  return router;
}

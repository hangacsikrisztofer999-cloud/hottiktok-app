import crypto from 'node:crypto';
import { Router } from 'express';
import type { Response } from 'express';
import multer from 'multer';
import { awardUserProgress, db, getSetting, grantSnowflakeIfNew, voiceRoomsDir } from '../db.ts';
import { findBannedWordsInText, isStaffRole, normalizeRole, optionalAuth, requireAuth, safeUnlinkUpload } from '../security.ts';
import type { AuthedRequest } from '../security.ts';
import { emitToUser } from '../ws.ts';

const ALLOWED_AUDIO_MIME = new Set([
  'audio/webm',
  'audio/ogg',
  'audio/mp3',
  'audio/mpeg',
  'audio/wav',
  'audio/mp4',
  'audio/aac',
]);

const voiceRoomUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, voiceRoomsDir),
    filename: (_req, file, cb) => {
      const ext = file.mimetype.includes('ogg')
        ? '.ogg'
        : file.mimetype.includes('mp4')
          ? '.m4a'
          : file.mimetype.includes('mpeg') || file.mimetype.includes('mp3')
            ? '.mp3'
            : file.mimetype.includes('wav')
              ? '.wav'
              : '.webm';
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_AUDIO_MIME.has(file.mimetype)) cb(null, true);
    else cb(new Error('Csak támogatott hangformátum (WEBM, OGG, MP3, WAV, M4A) tölthető fel.'));
  },
});

export function createRoomsAndCreatorRouter(
  createNotification: (userId: string, actorId: string, type: string, entityId: string | null, message: string) => void
) {
  const router = Router();

  // ==================== 2. VIDEÓLÁNC (VIDEO CHAINS) ====================
  router.get('/videos/:id/chain', optionalAuth, (req: AuthedRequest, res: Response) => {
    const viewerId = req.authUser?.id ?? '';
    const videoId = String(req.params.id);

    const anchor = db
      .prepare('SELECT id, parent_video_id, chain_root_id FROM videos WHERE id = ? AND is_removed = 0')
      .get(videoId) as { id: string; parent_video_id: string | null; chain_root_id: string | null } | undefined;

    if (!anchor) {
      res.status(404).json({ error: 'A videó nem található.' });
      return;
    }

    const rootId = anchor.chain_root_id || anchor.id;
    const rows = db
      .prepare(
        `SELECT v.id, v.user_id, v.video_url, v.thumbnail_url, v.description, v.category,
                v.views_count, v.parent_video_id, v.chain_root_id, v.created_at,
                u.username AS author_username, u.avatar_url AS author_avatar, u.role AS author_role,
                (SELECT COUNT(*) FROM video_likes vl WHERE vl.video_id = v.id) AS likes_count,
                (SELECT COUNT(*) FROM comments c WHERE c.video_id = v.id AND c.is_deleted = 0) AS comments_count
         FROM videos v
         JOIN users u ON u.id = v.user_id
         WHERE v.is_removed = 0 AND u.is_banned = 0
           AND (v.id = ? OR v.chain_root_id = ?)
         ORDER BY v.created_at ASC`
      )
      .all(rootId, rootId) as Record<string, unknown>[];

    const isChainSaved = viewerId
      ? Boolean(
          db.prepare('SELECT 1 FROM video_chain_saves WHERE user_id = ? AND chain_root_id = ?').get(viewerId, rootId)
        )
      : false;

    res.json({
      rootId,
      isSaved: isChainSaved,
      nodes: rows.map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        authorUsername: String(r.author_username),
        authorAvatar: String(r.author_avatar ?? ''),
        authorRole: normalizeRole(r.author_role),
        videoUrl: String(r.video_url),
        thumbnailUrl: String(r.thumbnail_url ?? ''),
        description: String(r.description ?? ''),
        category: String(r.category ?? 'Egyéb'),
        viewsCount: Number(r.views_count ?? 0),
        likesCount: Number(r.likes_count ?? 0),
        commentsCount: Number(r.comments_count ?? 0),
        parentVideoId: r.parent_video_id ? String(r.parent_video_id) : null,
        chainRootId: r.chain_root_id ? String(r.chain_root_id) : rootId,
        createdAt: String(r.created_at),
      })),
    });
  });

  router.post('/videos/:id/chain/save', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const videoId = String(req.params.id);
    const anchor = db
      .prepare('SELECT id, chain_root_id FROM videos WHERE id = ? AND is_removed = 0')
      .get(videoId) as { id: string; chain_root_id: string | null } | undefined;
    if (!anchor) {
      res.status(404).json({ error: 'A videólánc nem található.' });
      return;
    }
    const rootId = anchor.chain_root_id || anchor.id;
    const existing = db
      .prepare('SELECT 1 FROM video_chain_saves WHERE user_id = ? AND chain_root_id = ?')
      .get(me.id, rootId);
    let saved = false;
    if (existing) {
      db.prepare('DELETE FROM video_chain_saves WHERE user_id = ? AND chain_root_id = ?').run(me.id, rootId);
    } else {
      db.prepare('INSERT INTO video_chain_saves (user_id, chain_root_id, created_at) VALUES (?, ?, ?)').run(
        me.id,
        rootId,
        new Date().toISOString()
      );
      saved = true;
    }
    res.json({ saved, rootId });
  });

  // ==================== 3. HANGÜZENET-SZOBÁK ====================
  router.get('/voice-rooms', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const rows = db
      .prepare(
        `SELECT vr.*, u.username AS creator_username, u.avatar_url AS creator_avatar,
                (SELECT COUNT(*) FROM voice_room_messages vrm WHERE vrm.room_id = vr.id AND vrm.is_deleted = 0) AS notes_count,
                (SELECT COUNT(*) FROM voice_room_members vrmb WHERE vrmb.room_id = vr.id AND vrmb.is_banned = 0) AS members_count
         FROM voice_rooms vr
         JOIN users u ON u.id = vr.creator_id
         WHERE vr.is_closed = 0 AND (
           vr.is_private = 0 OR vr.creator_id = ?
           OR EXISTS (SELECT 1 FROM voice_room_members m WHERE m.room_id = vr.id AND m.user_id = ? AND m.is_banned = 0)
         )
         ORDER BY vr.created_at DESC LIMIT 40`
      )
      .all(me.id, me.id) as Record<string, unknown>[];

    res.json({
      rooms: rows.map((r) => ({
        id: String(r.id),
        creatorId: String(r.creator_id),
        creatorUsername: String(r.creator_username),
        creatorAvatar: String(r.creator_avatar ?? ''),
        title: String(r.title),
        description: String(r.description ?? ''),
        isPrivate: Number(r.is_private ?? 0) === 1,
        notesCount: Number(r.notes_count ?? 0),
        membersCount: Number(r.members_count ?? 0),
        createdAt: String(r.created_at),
      })),
    });
  });

  router.post('/voice-rooms', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    if (getSetting('feature_voice_enabled') === '0') {
      res.status(503).json({ error: 'A hangüzenet funkció jelenleg szünetel.' });
      return;
    }
    const title = typeof req.body.title === 'string' ? req.body.title.trim().slice(0, 80) : '';
    const description = typeof req.body.description === 'string' ? req.body.description.trim().slice(0, 240) : '';
    const isPrivate = Boolean(req.body.isPrivate);

    if (title.length < 3) {
      res.status(400).json({ error: 'Adj meg legalább 3 karakteres szobacímet.' });
      return;
    }
    if (findBannedWordsInText(`${title} ${description}`).length > 0) {
      res.status(400).json({ error: 'A szoba adatai tiltott kifejezést tartalmaznak.' });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO voice_rooms (id, creator_id, title, description, is_private, is_closed, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)'
    ).run(id, me.id, title, description, isPrivate ? 1 : 0, now);
    db.prepare(
      "INSERT INTO voice_room_members (room_id, user_id, role, is_muted, is_banned, joined_at) VALUES (?, ?, 'host', 0, 0, ?)"
    ).run(id, me.id, now);

    grantSnowflakeIfNew(me.id, 'sf_silver_echo');
    res.status(201).json({ id });
  });

  router.get('/voice-rooms/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const roomId = String(req.params.id);
    const room = db
      .prepare(
        `SELECT vr.*, u.username AS creator_username
         FROM voice_rooms vr JOIN users u ON u.id = vr.creator_id
         WHERE vr.id = ?`
      )
      .get(roomId) as Record<string, unknown> | undefined;

    if (!room || Number(room.is_closed ?? 0) === 1) {
      res.status(404).json({ error: 'A hangüzenet-szoba nem található vagy lezárult.' });
      return;
    }

    const member = db
      .prepare('SELECT * FROM voice_room_members WHERE room_id = ? AND user_id = ?')
      .get(roomId, me.id) as { role: string; is_muted: number; is_banned: number } | undefined;

    if (member && member.is_banned === 1) {
      res.status(403).json({ error: 'Ki lettél zárva ebből a hangüzenet-szobából.' });
      return;
    }
    if (Number(room.is_private ?? 0) === 1 && String(room.creator_id) !== me.id && !member && !isStaffRole(me.role)) {
      res.status(403).json({ error: 'Ez egy zárt, meghívásos hangüzenet-szoba.' });
      return;
    }
    if (!member && Number(room.is_private ?? 0) === 0) {
      db.prepare(
        "INSERT OR IGNORE INTO voice_room_members (room_id, user_id, role, is_muted, is_banned, joined_at) VALUES (?, ?, 'member', 0, 0, ?)"
      ).run(roomId, me.id, new Date().toISOString());
    }

    const notes = db
      .prepare(
        `SELECT m.*, u.username AS author_username, u.avatar_url AS author_avatar
         FROM voice_room_messages m JOIN users u ON u.id = m.user_id
         WHERE m.room_id = ? AND m.is_deleted = 0
         ORDER BY m.created_at DESC LIMIT 80`
      )
      .all(roomId) as Record<string, unknown>[];

    const members = db
      .prepare(
        `SELECT vrm.user_id, vrm.role, vrm.is_muted, vrm.is_banned, u.username, u.avatar_url
         FROM voice_room_members vrm JOIN users u ON u.id = vrm.user_id
         WHERE vrm.room_id = ? AND vrm.is_banned = 0`
      )
      .all(roomId) as Record<string, unknown>[];

    res.json({
      room: {
        id: String(room.id),
        creatorId: String(room.creator_id),
        creatorUsername: String(room.creator_username),
        title: String(room.title),
        description: String(room.description ?? ''),
        isPrivate: Number(room.is_private ?? 0) === 1,
        selfMuted: Number(member?.is_muted ?? 0) === 1,
        isHost: String(room.creator_id) === me.id || isStaffRole(me.role),
      },
      members: members.map((m) => ({
        userId: String(m.user_id),
        username: String(m.username),
        avatarUrl: String(m.avatar_url ?? ''),
        role: String(m.role),
        isMuted: Number(m.is_muted ?? 0) === 1,
      })),
      notes: notes.map((n) => ({
        id: String(n.id),
        userId: String(n.user_id),
        authorUsername: String(n.author_username),
        authorAvatar: String(n.author_avatar ?? ''),
        audioUrl: String(n.audio_url),
        durationSec: Number(n.duration_sec ?? 0),
        caption: String(n.caption ?? ''),
        createdAt: String(n.created_at),
      })),
    });
  });

  router.post('/voice-rooms/:id/invite', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const roomId = String(req.params.id);
    const username = typeof req.body.username === 'string' ? req.body.username.trim().replace(/^@/, '') : '';
    const room = db.prepare('SELECT id, creator_id, title FROM voice_rooms WHERE id = ? AND is_closed = 0').get(roomId) as
      | { id: string; creator_id: string; title: string }
      | undefined;

    if (!room) {
      res.status(404).json({ error: 'A szoba nem található.' });
      return;
    }
    if (room.creator_id !== me.id && !isStaffRole(me.role)) {
      res.status(403).json({ error: 'Csak a szoba létrehozója hívhat meg tagokat.' });
      return;
    }
    const target = db.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND is_banned = 0').get(username) as
      | { id: string }
      | undefined;
    if (!target) {
      res.status(404).json({ error: 'A meghívni kívánt felhasználó nem található.' });
      return;
    }

    db.prepare(
      "INSERT OR IGNORE INTO voice_room_members (room_id, user_id, role, is_muted, is_banned, joined_at) VALUES (?, ?, 'member', 0, 0, ?)"
    ).run(roomId, target.id, new Date().toISOString());
    createNotification(target.id, me.id, 'system', roomId, `@${me.username} meghívott a(z) "${room.title}" hangüzenet-szobába!`);
    res.json({ ok: true });
  });

  router.post('/voice-rooms/:id/notes', requireAuth, voiceRoomUpload.single('audio'), (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const roomId = String(req.params.id);
    const audioUrl = req.file ? `/uploads/voice-rooms/${req.file.filename}` : '';

    try {
      if (!req.file) {
        res.status(400).json({ error: 'Válassz vagy vegyél fel egy hangüzenetet!' });
        return;
      }
      const room = db.prepare('SELECT id, creator_id, is_private, is_closed FROM voice_rooms WHERE id = ?').get(roomId) as
        | { id: string; creator_id: string; is_private: number; is_closed: number }
        | undefined;
      if (!room || room.is_closed === 1) {
        safeUnlinkUpload(audioUrl);
        res.status(404).json({ error: 'A hangüzenet-szoba nem elérhető.' });
        return;
      }
      const member = db
        .prepare('SELECT is_muted, is_banned FROM voice_room_members WHERE room_id = ? AND user_id = ?')
        .get(roomId, me.id) as { is_muted: number; is_banned: number } | undefined;

      if (member?.is_banned === 1 || member?.is_muted === 1) {
        safeUnlinkUpload(audioUrl);
        res.status(403).json({ error: 'Ebben a szobában némítva vagy vagy ki lettél zárva.' });
        return;
      }
      if (room.is_private === 1 && room.creator_id !== me.id && !member) {
        safeUnlinkUpload(audioUrl);
        res.status(403).json({ error: 'Nincs hozzáférésed ehhez a zárt szobához.' });
        return;
      }

      const caption = typeof req.body.caption === 'string' ? req.body.caption.trim().slice(0, 140) : '';
      const durationSec = Math.max(0, Math.min(300, Number(req.body.durationSec || 0) || 0));
      if (findBannedWordsInText(caption).length > 0) {
        safeUnlinkUpload(audioUrl);
        res.status(400).json({ error: 'A felirat tiltott kifejezést tartalmaz.' });
        return;
      }

      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      db.prepare(
        'INSERT INTO voice_room_messages (id, room_id, user_id, audio_url, duration_sec, caption, is_deleted, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)'
      ).run(id, roomId, me.id, audioUrl, durationSec, caption, now);
      grantSnowflakeIfNew(me.id, 'sf_silver_echo');

      res.status(201).json({
        note: {
          id,
          userId: me.id,
          authorUsername: me.username,
          authorAvatar: me.avatar_url,
          audioUrl,
          durationSec,
          caption,
          createdAt: now,
        },
      });
    } catch (err) {
      if (audioUrl) safeUnlinkUpload(audioUrl);
      res.status(500).json({ error: err instanceof Error ? err.message : 'Hangüzenet feltöltési hiba.' });
    }
  });

  router.delete('/voice-rooms/:roomId/notes/:noteId', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const roomId = String(req.params.roomId);
    const noteId = String(req.params.noteId);
    const note = db
      .prepare('SELECT m.id, m.user_id, m.audio_url, r.creator_id FROM voice_room_messages m JOIN voice_rooms r ON r.id = m.room_id WHERE m.id = ? AND m.room_id = ?')
      .get(noteId, roomId) as { id: string; user_id: string; audio_url: string; creator_id: string } | undefined;

    if (!note) {
      res.status(404).json({ error: 'A hangüzenet nem található.' });
      return;
    }
    if (note.user_id !== me.id && note.creator_id !== me.id && !isStaffRole(me.role)) {
      res.status(403).json({ error: 'Nincs jogosultságod a hangüzenet törléséhez.' });
      return;
    }
    db.prepare('UPDATE voice_room_messages SET is_deleted = 1 WHERE id = ?').run(noteId);
    safeUnlinkUpload(note.audio_url);
    res.json({ ok: true });
  });

  router.post('/voice-rooms/:id/moderate', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const roomId = String(req.params.id);
    const action = String(req.body.action || '');
    const targetUserId = typeof req.body.targetUserId === 'string' ? req.body.targetUserId : '';

    const room = db.prepare('SELECT id, creator_id FROM voice_rooms WHERE id = ?').get(roomId) as
      | { id: string; creator_id: string }
      | undefined;
    if (!room) {
      res.status(404).json({ error: 'A szoba nem található.' });
      return;
    }
    if (room.creator_id !== me.id && !isStaffRole(me.role)) {
      res.status(403).json({ error: 'Csak a szoba tulajdonosa vagy moderátor hajthat végre moderációt.' });
      return;
    }
    if (action === 'close') {
      db.prepare('UPDATE voice_rooms SET is_closed = 1 WHERE id = ?').run(roomId);
      res.json({ ok: true, closed: true });
      return;
    }
    if (!targetUserId || targetUserId === room.creator_id) {
      res.status(400).json({ error: 'Érvénytelen célfelhasználó.' });
      return;
    }
    if (action === 'mute') {
      db.prepare('UPDATE voice_room_members SET is_muted = 1 WHERE room_id = ? AND user_id = ?').run(roomId, targetUserId);
    } else if (action === 'unmute') {
      db.prepare('UPDATE voice_room_members SET is_muted = 0 WHERE room_id = ? AND user_id = ?').run(roomId, targetUserId);
    } else if (action === 'ban') {
      db.prepare('UPDATE voice_room_members SET is_banned = 1 WHERE room_id = ? AND user_id = ?').run(roomId, targetUserId);
    }
    res.json({ ok: true });
  });

  // ==================== 4. ÉLŐ BESZÉLGETŐSZOBÁK (LIVE AUDIO ROOMS) ====================
  router.get('/live-rooms', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const rows = db
      .prepare(
        `SELECT lr.*, u.username AS host_username, u.avatar_url AS host_avatar,
                (SELECT COUNT(*) FROM live_room_participants lrp WHERE lrp.room_id = lr.id AND lrp.is_banned = 0) AS participants_count
         FROM live_rooms lr
         JOIN users u ON u.id = lr.host_id
         WHERE lr.is_closed = 0 AND (
           lr.is_private = 0 OR lr.host_id = ?
           OR EXISTS (SELECT 1 FROM live_room_participants p WHERE p.room_id = lr.id AND p.user_id = ? AND p.is_banned = 0)
         )
         ORDER BY lr.created_at DESC LIMIT 40`
      )
      .all(me.id, me.id) as Record<string, unknown>[];

    res.json({
      rooms: rows.map((r) => ({
        id: String(r.id),
        hostId: String(r.host_id),
        hostUsername: String(r.host_username),
        hostAvatar: String(r.host_avatar ?? ''),
        title: String(r.title),
        topic: String(r.topic ?? ''),
        isPrivate: Number(r.is_private ?? 0) === 1,
        maxParticipants: Number(r.max_participants ?? 12),
        participantsCount: Number(r.participants_count ?? 1),
        createdAt: String(r.created_at),
      })),
    });
  });

  router.post('/live-rooms', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    if (getSetting('feature_calls_enabled') === '0') {
      res.status(503).json({ error: 'Az élő hangszobák jelenleg szünetelnek.' });
      return;
    }
    const title = typeof req.body.title === 'string' ? req.body.title.trim().slice(0, 80) : '';
    const topic = typeof req.body.topic === 'string' ? req.body.topic.trim().slice(0, 140) : '';
    const isPrivate = Boolean(req.body.isPrivate);
    const maxParticipants = Math.max(2, Math.min(20, Math.trunc(Number(req.body.maxParticipants ?? 12) || 12)));

    if (title.length < 3) {
      res.status(400).json({ error: 'Adj meg legalább 3 karakteres szobacímet.' });
      return;
    }
    if (findBannedWordsInText(`${title} ${topic}`).length > 0) {
      res.status(400).json({ error: 'A szoba adatai tiltott kifejezést tartalmaznak.' });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO live_rooms (id, host_id, title, topic, is_private, max_participants, is_closed, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)'
    ).run(id, me.id, title, topic, isPrivate ? 1 : 0, maxParticipants, now);
    db.prepare(
      "INSERT INTO live_room_participants (room_id, user_id, role, is_muted, is_banned, joined_at) VALUES (?, ?, 'host', 0, 0, ?)"
    ).run(id, me.id, now);
    grantSnowflakeIfNew(me.id, 'sf_silver_echo');

    res.status(201).json({ id });
  });

  router.get('/live-rooms/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const roomId = String(req.params.id);
    const room = db
      .prepare('SELECT lr.*, u.username AS host_username FROM live_rooms lr JOIN users u ON u.id = lr.host_id WHERE lr.id = ?')
      .get(roomId) as Record<string, unknown> | undefined;

    if (!room || Number(room.is_closed ?? 0) === 1) {
      res.status(404).json({ error: 'Az élő szoba nem található vagy lezárult.' });
      return;
    }
    const participant = db
      .prepare('SELECT role, is_muted, is_banned FROM live_room_participants WHERE room_id = ? AND user_id = ?')
      .get(roomId, me.id) as { role: string; is_muted: number; is_banned: number } | undefined;

    if (participant?.is_banned === 1) {
      res.status(403).json({ error: 'Ki lettél zárva ebből a szobából.' });
      return;
    }
    if (Number(room.is_private ?? 0) === 1 && String(room.host_id) !== me.id && !participant && !isStaffRole(me.role)) {
      res.status(403).json({ error: 'Ez egy meghívásos élő beszélgetőszoba.' });
      return;
    }

    const participants = db
      .prepare(
        `SELECT p.user_id, p.role, p.is_muted, u.username, u.avatar_url
         FROM live_room_participants p JOIN users u ON u.id = p.user_id
         WHERE p.room_id = ? AND p.is_banned = 0 ORDER BY CASE p.role WHEN 'host' THEN 0 WHEN 'moderator' THEN 1 ELSE 2 END`
      )
      .all(roomId) as Record<string, unknown>[];

    res.json({
      room: {
        id: String(room.id),
        hostId: String(room.host_id),
        hostUsername: String(room.host_username),
        title: String(room.title),
        topic: String(room.topic ?? ''),
        isPrivate: Number(room.is_private ?? 0) === 1,
        maxParticipants: Number(room.max_participants ?? 12),
        isModerator:
          String(room.host_id) === me.id ||
          participant?.role === 'moderator' ||
          isStaffRole(me.role),
      },
      participants: participants.map((p) => ({
        userId: String(p.user_id),
        username: String(p.username),
        avatarUrl: String(p.avatar_url ?? ''),
        role: String(p.role),
        isMuted: Number(p.is_muted ?? 0) === 1,
      })),
    });
  });

  router.post('/live-rooms/:id/invite', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const roomId = String(req.params.id);
    const username = typeof req.body.username === 'string' ? req.body.username.trim().replace(/^@/, '') : '';
    const room = db.prepare('SELECT id, host_id, title FROM live_rooms WHERE id = ? AND is_closed = 0').get(roomId) as
      | { id: string; host_id: string; title: string }
      | undefined;

    if (!room) {
      res.status(404).json({ error: 'A szoba nem található.' });
      return;
    }
    if (room.host_id !== me.id && !isStaffRole(me.role)) {
      res.status(403).json({ error: 'Csak a házigazda hívhat meg beszélgetőpartnereket.' });
      return;
    }
    const target = db.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND is_banned = 0').get(username) as
      | { id: string }
      | undefined;
    if (!target) {
      res.status(404).json({ error: 'A felhasználó nem található.' });
      return;
    }

    db.prepare(
      "INSERT OR IGNORE INTO live_room_participants (room_id, user_id, role, is_muted, is_banned, joined_at) VALUES (?, ?, 'speaker', 0, 0, ?)"
    ).run(roomId, target.id, new Date().toISOString());
    createNotification(target.id, me.id, 'system', roomId, `@${me.username} meghívott a(z) "${room.title}" élő beszélgetőszobába!`);
    res.json({ ok: true });
  });

  router.post('/live-rooms/:id/moderate', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const roomId = String(req.params.id);
    const action = String(req.body.action || '');
    const targetUserId = typeof req.body.targetUserId === 'string' ? req.body.targetUserId : '';

    const room = db.prepare('SELECT id, host_id FROM live_rooms WHERE id = ?').get(roomId) as
      | { id: string; host_id: string }
      | undefined;
    if (!room) {
      res.status(404).json({ error: 'A szoba nem található.' });
      return;
    }
    const myPart = db
      .prepare('SELECT role FROM live_room_participants WHERE room_id = ? AND user_id = ?')
      .get(roomId, me.id) as { role: string } | undefined;

    const canMod = room.host_id === me.id || myPart?.role === 'moderator' || isStaffRole(me.role);
    if (!canMod) {
      res.status(403).json({ error: 'Ehhez nincs szobamoderátori jogosultságod.' });
      return;
    }

    if (action === 'close') {
      if (room.host_id !== me.id && !isStaffRole(me.role)) {
        res.status(403).json({ error: 'Csak a házigazda vagy platform admin zárhatja le a szobát.' });
        return;
      }
      db.prepare('UPDATE live_rooms SET is_closed = 1 WHERE id = ?').run(roomId);
      const participants = db
        .prepare('SELECT user_id FROM live_room_participants WHERE room_id = ?')
        .all(roomId) as { user_id: string }[];
      for (const p of participants) {
        emitToUser(p.user_id, 'live_room:closed', { roomId });
      }
      res.json({ ok: true, closed: true });
      return;
    }

    if (!targetUserId || targetUserId === room.host_id) {
      res.status(400).json({ error: 'Érvénytelen résztvevő.' });
      return;
    }

    if (action === 'mute') {
      db.prepare('UPDATE live_room_participants SET is_muted = 1 WHERE room_id = ? AND user_id = ?').run(roomId, targetUserId);
      emitToUser(targetUserId, 'live_room:force_muted', { roomId, muted: true });
    } else if (action === 'unmute') {
      db.prepare('UPDATE live_room_participants SET is_muted = 0 WHERE room_id = ? AND user_id = ?').run(roomId, targetUserId);
      emitToUser(targetUserId, 'live_room:force_muted', { roomId, muted: false });
    } else if (action === 'kick') {
      db.prepare('UPDATE live_room_participants SET is_banned = 1 WHERE room_id = ? AND user_id = ?').run(roomId, targetUserId);
      emitToUser(targetUserId, 'live_room:kicked', { roomId });
    } else if (action === 'promote' && room.host_id === me.id) {
      db.prepare("UPDATE live_room_participants SET role = 'moderator' WHERE room_id = ? AND user_id = ?").run(roomId, targetUserId);
    }
    res.json({ ok: true });
  });

  // ==================== 18. ALKOTÓI KÖZPONT (STRICTLY PRIVATE TO SELF) ====================
  router.get('/creator/analytics', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const period = ['1d', '7d', '30d', 'all'].includes(String(req.query.period)) ? String(req.query.period) : '7d';

    const nowMs = Date.now();
    const days = period === '1d' ? 1 : period === '30d' ? 30 : period === 'all' ? 365 : 7;
    const sinceIso = new Date(nowMs - days * 86400_000).toISOString();
    const prevSinceIso = new Date(nowMs - days * 2 * 86400_000).toISOString();

    const videos = db
      .prepare(
        `SELECT v.id, v.description, v.category, v.views_count, v.parent_video_id, v.chain_root_id, v.created_at,
                (SELECT COUNT(*) FROM video_likes vl WHERE vl.video_id = v.id) AS likes_count,
                (SELECT COUNT(*) FROM comments c WHERE c.video_id = v.id AND c.is_deleted = 0) AS comments_count,
                (SELECT COUNT(*) FROM videos vc WHERE vc.parent_video_id = v.id AND vc.is_removed = 0) AS chain_continuations
         FROM videos v WHERE v.user_id = ? AND v.is_removed = 0 ORDER BY v.created_at DESC`
      )
      .all(me.id) as Record<string, unknown>[];

    const totalViews = videos.reduce((acc, v) => acc + Number(v.views_count ?? 0), 0);
    const totalLikes = videos.reduce((acc, v) => acc + Number(v.likes_count ?? 0), 0);
    const totalComments = videos.reduce((acc, v) => acc + Number(v.comments_count ?? 0), 0);
    const totalChainContinuations = videos.reduce((acc, v) => acc + Number(v.chain_continuations ?? 0), 0);

    const totalFollowers = Number(
      (db.prepare('SELECT COUNT(*) as c FROM follows WHERE following_id = ?').get(me.id) as { c: number }).c
    );
    const followersPeriod = Number(
      (
        db
          .prepare('SELECT COUNT(*) as c FROM follows WHERE following_id = ? AND created_at >= ?')
          .get(me.id, sinceIso) as { c: number }
      ).c
    );
    const followersPrevPeriod = Number(
      (
        db
          .prepare('SELECT COUNT(*) as c FROM follows WHERE following_id = ? AND created_at >= ? AND created_at < ?')
          .get(me.id, prevSinceIso, sinceIso) as { c: number }
      ).c
    );

    const likesPeriod = Number(
      (
        db
          .prepare(
            `SELECT COUNT(*) as c FROM video_likes vl JOIN videos v ON v.id = vl.video_id
             WHERE v.user_id = ? AND v.is_removed = 0 AND vl.created_at >= ?`
          )
          .get(me.id, sinceIso) as { c: number }
      ).c
    );
    const likesPrevPeriod = Number(
      (
        db
          .prepare(
            `SELECT COUNT(*) as c FROM video_likes vl JOIN videos v ON v.id = vl.video_id
             WHERE v.user_id = ? AND v.is_removed = 0 AND vl.created_at >= ? AND vl.created_at < ?`
          )
          .get(me.id, prevSinceIso, sinceIso) as { c: number }
      ).c
    );

    const chartDays = Math.min(30, Math.max(7, days));
    const followerSeries: { date: string; label: string; newFollowers: number; cumulative: number }[] = [];
    let running = Math.max(
      0,
      totalFollowers -
        Number(
          (
            db
              .prepare('SELECT COUNT(*) as c FROM follows WHERE following_id = ? AND created_at >= ?')
              .get(me.id, new Date(nowMs - chartDays * 86400_000).toISOString()) as { c: number }
          ).c
        )
    );
    for (let i = chartDays - 1; i >= 0; i--) {
      const dStr = new Date(nowMs - i * 86400_000).toISOString().slice(0, 10);
      const countDay = Number(
        (
          db
            .prepare('SELECT COUNT(*) as c FROM follows WHERE following_id = ? AND created_at >= ? AND created_at <= ?')
            .get(me.id, `${dStr}T00:00:00`, `${dStr}T23:59:59.999Z`) as { c: number }
        ).c
      );
      running += countDay;
      followerSeries.push({
        date: dStr,
        label: dStr.slice(5),
        newFollowers: countDay,
        cumulative: running,
      });
    }

    const supportStats = db
      .prepare(
        `SELECT COUNT(*) as count, COALESCE(SUM(amount_coins), 0) as total_coins, COALESCE(SUM(net_huf), 0) as total_net_huf
         FROM creator_supports WHERE creator_id = ? AND status = 'completed'`
      )
      .get(me.id) as { count: number; total_coins: number; total_net_huf: number };

    res.json({
      period,
      summary: {
        videosCount: videos.length,
        totalViews,
        totalLikes,
        totalComments,
        totalChainContinuations,
        totalFollowers,
        followersPeriod,
        followersPrevPeriod,
        likesPeriod,
        likesPrevPeriod,
        supportsCount: Number(supportStats.count ?? 0),
        totalCoinsSupported: Number(supportStats.total_coins ?? 0),
        totalNetHufSupported: Number(supportStats.total_net_huf ?? 0),
      },
      followerSeries,
      videos: videos.map((v) => ({
        id: String(v.id),
        description: String(v.description || '(leírás nélkül)'),
        category: String(v.category),
        viewsCount: Number(v.views_count ?? 0),
        likesCount: Number(v.likes_count ?? 0),
        commentsCount: Number(v.comments_count ?? 0),
        chainContinuations: Number(v.chain_continuations ?? 0),
        isChainNode: Boolean(v.parent_video_id),
        createdAt: String(v.created_at),
      })),
    });
  });

  // ==================== 19. ALKOTÓI TÁMOGATÁS ====================
  router.get('/support-creators/:userId', optionalAuth, (req: AuthedRequest, res: Response) => {
    const targetId = String(req.params.userId);
    const creator = db.prepare('SELECT id, username, avatar_url FROM users WHERE id = ? AND is_banned = 0').get(targetId) as
      | { id: string; username: string; avatar_url: string }
      | undefined;
    if (!creator) {
      res.status(404).json({ error: 'Az alkotó nem található.' });
      return;
    }

    const settings = db.prepare('SELECT * FROM creator_support_settings WHERE user_id = ?').get(targetId) as
      | { support_enabled: number; thank_you_message: string }
      | undefined;

    const totals = db
      .prepare(
        `SELECT COUNT(*) as count, COALESCE(SUM(amount_coins), 0) as total_coins, COALESCE(SUM(net_huf), 0) as total_net_huf
         FROM creator_supports WHERE creator_id = ? AND status = 'completed'`
      )
      .get(targetId) as { count: number; total_coins: number; total_net_huf: number };

    const recent = db
      .prepare(
        `SELECT cs.id, cs.amount_coins, cs.amount_huf, cs.mode, cs.message, cs.created_at, u.username AS supporter_username
         FROM creator_supports cs JOIN users u ON u.id = cs.supporter_id
         WHERE cs.creator_id = ? AND cs.status = 'completed'
         ORDER BY cs.created_at DESC LIMIT 12`
      )
      .all(targetId) as Record<string, unknown>[];

    res.json({
      creatorId: creator.id,
      creatorUsername: creator.username,
      creatorAvatar: creator.avatar_url,
      supportEnabled: getSetting('creator_support_enabled') !== '0' && Number(settings?.support_enabled ?? 1) === 1,
      thankYouMessage: settings?.thank_you_message ?? 'Köszönöm szépen a támogatásodat! ❄️',
      totals: {
        count: Number(totals.count ?? 0),
        totalCoins: Number(totals.total_coins ?? 0),
        totalNetHuf: Number(totals.total_net_huf ?? 0),
      },
      recent: recent.map((r) => ({
        id: String(r.id),
        supporterUsername: String(r.supporter_username),
        amountCoins: Number(r.amount_coins ?? 0),
        amountHuf: Number(r.amount_huf ?? 0),
        mode: String(r.mode),
        message: String(r.message ?? ''),
        createdAt: String(r.created_at),
      })),
    });
  });

  router.put('/support-creators/settings', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const supportEnabled = req.body.supportEnabled === false ? 0 : 1;
    const thankYouMessage =
      typeof req.body.thankYouMessage === 'string' && req.body.thankYouMessage.trim()
        ? req.body.thankYouMessage.trim().slice(0, 220)
        : 'Köszönöm szépen a támogatásodat! ❄️';

    if (findBannedWordsInText(thankYouMessage).length > 0) {
      res.status(400).json({ error: 'A köszönőüzenet tiltott kifejezést tartalmaz.' });
      return;
    }

    db.prepare(
      `INSERT INTO creator_support_settings (user_id, support_enabled, thank_you_message, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         support_enabled = excluded.support_enabled,
         thank_you_message = excluded.thank_you_message,
         updated_at = excluded.updated_at`
    ).run(me.id, supportEnabled, thankYouMessage, new Date().toISOString());

    res.json({ ok: true, supportEnabled: supportEnabled === 1, thankYouMessage });
  });

  router.post('/support-creators/:userId/send', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const creatorId = String(req.params.userId);
    const mode = req.body.mode === 'huf_test' ? 'huf_test' : 'coins';
    const message = typeof req.body.message === 'string' ? req.body.message.trim().slice(0, 180) : '';

    if (getSetting('creator_support_enabled') === '0') {
      res.status(503).json({ error: 'Az alkotói támogatások jelenleg szünetelnek.' });
      return;
    }
    if (creatorId === me.id) {
      res.status(400).json({ error: 'Saját magadnak nem küldhetsz alkotói támogatást.' });
      return;
    }
    const creator = db.prepare('SELECT id, username FROM users WHERE id = ? AND is_banned = 0').get(creatorId) as
      | { id: string; username: string }
      | undefined;
    if (!creator) {
      res.status(404).json({ error: 'A támogatni kívánt alkotó nem található.' });
      return;
    }

    const creatorSetting = db
      .prepare('SELECT support_enabled, thank_you_message FROM creator_support_settings WHERE user_id = ?')
      .get(creatorId) as { support_enabled: number; thank_you_message: string } | undefined;
    if (creatorSetting && creatorSetting.support_enabled === 0) {
      res.status(403).json({ error: 'Ez az alkotó jelenleg kikapcsolta a támogatások fogadását.' });
      return;
    }
    if (findBannedWordsInText(message).length > 0) {
      res.status(400).json({ error: 'A támogatási üzenet tiltott kifejezést tartalmaz.' });
      return;
    }

    // Daily anti-abuse cap: max 20 supports per supporter per day
    const todayStart = `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`;
    const dailySupports = (
      db
        .prepare('SELECT COUNT(*) as c FROM creator_supports WHERE supporter_id = ? AND created_at >= ?')
        .get(me.id, todayStart) as { c: number }
    ).c;
    if (dailySupports >= 20) {
      res.status(429).json({ error: 'Elérted a napi támogatási küldési limitet (20/nap).' });
      return;
    }

    const now = new Date().toISOString();
    const id = crypto.randomUUID();

    if (mode === 'coins') {
      const amountCoins = Math.trunc(Number(req.body.amountCoins ?? 0));
      if (!Number.isFinite(amountCoins) || amountCoins < 5 || amountCoins > 5000) {
        res.status(400).json({ error: 'A HóCoin támogatás 5 és 5 000 HóCoin között lehet.' });
        return;
      }
      if (me.hocoins < amountCoins) {
        res.status(400).json({ error: 'Nincs elegendő HóCoinod ehhez a támogatáshoz.' });
        return;
      }

      awardUserProgress(me.id, -amountCoins, 5, `Alkotói támogatás @${creator.username} részére`, 'support_sent');
      awardUserProgress(creatorId, amountCoins, 10, `Alkotói támogatás @${me.username} felhasználótól`, 'support_received');
      db.prepare(
        `INSERT INTO creator_supports (id, supporter_id, creator_id, amount_coins, amount_huf, fee_huf, net_huf, mode, status, message, created_at)
         VALUES (?, ?, ?, ?, 0, 0, 0, 'coins', 'completed', ?, ?)`
      ).run(id, me.id, creatorId, amountCoins, message, now);
      createNotification(
        creatorId,
        me.id,
        'gift',
        id,
        `@${me.username} ${amountCoins} HóCoinnal támogatott téged!${message ? ` „${message}”` : ''}`
      );
      res.status(201).json({
        ok: true,
        id,
        thankYouMessage: creatorSetting?.thank_you_message ?? 'Köszönöm szépen a támogatásodat! ❄️',
      });
      return;
    }

    // Transparent HUF support (test checkout breakdown: 5% platform + payment gateway fee)
    const amountHuf = Math.trunc(Number(req.body.amountHuf ?? 0));
    if (!Number.isFinite(amountHuf) || amountHuf < 300 || amountHuf > 50000) {
      res.status(400).json({ error: 'A HUF támogatás 300 Ft és 50 000 Ft között lehet.' });
      return;
    }
    const feeHuf = Math.max(15, Math.round(amountHuf * 0.05));
    const netHuf = Math.max(0, amountHuf - feeHuf);
    const bonusCoinsForCreator = Math.max(10, Math.round(netHuf / 4));

    db.prepare(
      `INSERT INTO creator_supports (id, supporter_id, creator_id, amount_coins, amount_huf, fee_huf, net_huf, mode, status, message, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'huf_test', 'completed', ?, ?)`
    ).run(id, me.id, creatorId, bonusCoinsForCreator, amountHuf, feeHuf, netHuf, message, now);

    awardUserProgress(
      creatorId,
      bonusCoinsForCreator,
      20,
      `Támogatás jóváírás (${amountHuf} Ft teszt, nettó ${netHuf} Ft @${me.username})`,
      'support_received'
    );
    createNotification(
      creatorId,
      me.id,
      'gift',
      id,
      `@${me.username} ${amountHuf} Ft (teszt) összeggel támogatott téged (+${bonusCoinsForCreator} HóCoin)!`
    );

    res.status(201).json({
      ok: true,
      id,
      amountHuf,
      feeHuf,
      netHuf,
      bonusCoinsForCreator,
      thankYouMessage: creatorSetting?.thank_you_message ?? 'Köszönöm szépen a támogatásodat! ❄️',
    });
  });

  // ==================== 21. SZEMÉLYRE SZABOTT ADATVÉDELMI KÖZPONT ====================
  router.get('/privacy/settings', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    let consents: Record<string, boolean> = {};
    try {
      consents = JSON.parse(me.privacy_consents_json || '{}');
    } catch {
      consents = {};
    }

    const blockedUsers = db
      .prepare(
        `SELECT b.blocked_id, b.created_at, u.username, u.avatar_url
         FROM blocks b JOIN users u ON u.id = b.blocked_id
         WHERE b.blocker_id = ? ORDER BY b.created_at DESC`
      )
      .all(me.id) as Record<string, unknown>[];

    const notifPrefs = db
      .prepare('SELECT * FROM notification_preferences WHERE user_id = ?')
      .get(me.id) as Record<string, unknown> | undefined;

    res.json({
      privacy: {
        profileVisibility: me.profile_visibility || 'public',
        videosVisibility: me.videos_visibility || 'public',
        whoCanDm: me.who_can_dm || 'everyone',
        whoCanFriend: me.who_can_friend || 'everyone',
        whoVisitsRoom: me.who_visits_room || 'friends',
        whoVisitsWorld: me.who_visits_world || 'friends',
        showOnlineStatus: me.show_online_status === 1,
        allowDms: me.allow_dms === 1,
        privateProfile: me.private_profile === 1,
        discoverableInFriends: me.discoverable_in_friends === 1,
        consents: {
          analytics: Boolean(consents.analytics ?? true),
          friendRecommendations: Boolean(consents.friendRecommendations ?? true),
          newsletterUpdates: Boolean(consents.newsletterUpdates ?? true),
        },
        notifications: {
          followers: Number(notifPrefs?.followers ?? 1) === 1,
          messages: Number(notifPrefs?.messages ?? 1) === 1,
          comments: Number(notifPrefs?.comments ?? 1) === 1,
          gifts: Number(notifPrefs?.gifts ?? 1) === 1,
          announcements: Number(notifPrefs?.announcements ?? 1) === 1,
          pushEnabled: Number(notifPrefs?.push_enabled ?? 1) === 1,
        },
      },
      blockedUsers: blockedUsers.map((b) => ({
        id: String(b.blocked_id),
        username: String(b.username),
        avatarUrl: String(b.avatar_url ?? ''),
        blockedAt: String(b.created_at),
      })),
    });
  });

  router.put('/privacy/settings', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const profileVisibility = ['public', 'friends', 'private'].includes(String(req.body.profileVisibility))
      ? String(req.body.profileVisibility)
      : me.profile_visibility;
    const videosVisibility = ['public', 'friends', 'private'].includes(String(req.body.videosVisibility))
      ? String(req.body.videosVisibility)
      : me.videos_visibility;
    const whoCanDm = ['everyone', 'friends', 'nobody'].includes(String(req.body.whoCanDm))
      ? String(req.body.whoCanDm)
      : me.who_can_dm;
    const whoCanFriend = ['everyone', 'mutual_friends', 'nobody'].includes(String(req.body.whoCanFriend))
      ? String(req.body.whoCanFriend)
      : me.who_can_friend;
    const whoVisitsRoom = ['public', 'friends', 'private'].includes(String(req.body.whoVisitsRoom))
      ? String(req.body.whoVisitsRoom)
      : me.who_visits_room;
    const whoVisitsWorld = ['public', 'friends', 'private'].includes(String(req.body.whoVisitsWorld))
      ? String(req.body.whoVisitsWorld)
      : me.who_visits_world;

    const showOnlineStatus = typeof req.body.showOnlineStatus === 'boolean' ? (req.body.showOnlineStatus ? 1 : 0) : me.show_online_status;
    const discoverableInFriends =
      typeof req.body.discoverableInFriends === 'boolean'
        ? req.body.discoverableInFriends
          ? 1
          : 0
        : me.discoverable_in_friends;

    const allowDms = whoCanDm === 'nobody' ? 0 : 1;
    const privateProfile = profileVisibility === 'private' ? 1 : 0;

    const consents = req.body.consents && typeof req.body.consents === 'object' ? req.body.consents : {};
    const consentsJson = JSON.stringify({
      analytics: Boolean((consents as Record<string, unknown>).analytics ?? true),
      friendRecommendations: Boolean((consents as Record<string, unknown>).friendRecommendations ?? true),
      newsletterUpdates: Boolean((consents as Record<string, unknown>).newsletterUpdates ?? true),
    });

    db.prepare(
      `UPDATE users SET
         profile_visibility = ?, videos_visibility = ?, who_can_dm = ?, who_can_friend = ?,
         who_visits_room = ?, who_visits_world = ?, show_online_status = ?, allow_dms = ?,
         private_profile = ?, discoverable_in_friends = ?, privacy_consents_json = ?
       WHERE id = ?`
    ).run(
      profileVisibility,
      videosVisibility,
      whoCanDm,
      whoCanFriend,
      whoVisitsRoom,
      whoVisitsWorld,
      showOnlineStatus,
      allowDms,
      privateProfile,
      discoverableInFriends,
      consentsJson,
      me.id
    );

    // Sync room & snowworld privacy tables as well
    db.prepare('UPDATE virtual_rooms SET privacy = ? WHERE user_id = ?').run(whoVisitsRoom, me.id);
    db.prepare('UPDATE snow_worlds SET privacy = ? WHERE user_id = ?').run(whoVisitsWorld, me.id);

    if (req.body.notifications && typeof req.body.notifications === 'object') {
      const n = req.body.notifications as Record<string, unknown>;
      db.prepare(
        `INSERT INTO notification_preferences (user_id, followers, messages, comments, gifts, announcements, push_enabled, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           followers = excluded.followers, messages = excluded.messages, comments = excluded.comments,
           gifts = excluded.gifts, announcements = excluded.announcements, push_enabled = excluded.push_enabled,
           updated_at = excluded.updated_at`
      ).run(
        me.id,
        n.followers === false ? 0 : 1,
        n.messages === false ? 0 : 1,
        n.comments === false ? 0 : 1,
        n.gifts === false ? 0 : 1,
        n.announcements === false ? 0 : 1,
        n.pushEnabled === false ? 0 : 1,
        new Date().toISOString()
      );
    }

    res.json({ ok: true });
  });

  return router;
}

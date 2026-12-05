import crypto from 'node:crypto';
import { Router } from 'express';
import type { Response } from 'express';
import multer from 'multer';
import { chatMediaDir, db, getSetting } from '../db.ts';
import {
  findBannedWordsInText,
  isUserOnline,
  requireAuth,
  safeUnlinkUpload,
} from '../security.ts';
import type { AuthedRequest } from '../security.ts';
import { emitToGroup, emitToUser, isUserSocketOnline } from '../ws.ts';

const IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const VIDEO_MIME = new Set(['video/mp4', 'video/webm', 'video/quicktime', 'video/ogg']);
const AUDIO_MIME = new Set([
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/wav',
  'audio/aac',
  'audio/x-m4a',
  'video/webm', // some browsers record audio-only streams as video/webm unless flagged
]);
const FILE_MIME = new Set([
  'application/pdf',
  'text/plain',
  'application/zip',
  'application/x-zip-compressed',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
]);

function normalizeMime(mime: string): string {
  return mime.split(';')[0].trim().toLowerCase();
}

function chatExt(mimeRaw: string, origName = ''): string {
  const mime = normalizeMime(mimeRaw);
  switch (mime) {
    case 'image/jpeg':
      return '.jpg';
    case 'image/png':
      return '.png';
    case 'image/webp':
      return '.webp';
    case 'image/gif':
      return '.gif';
    case 'video/mp4':
      return '.mp4';
    case 'video/webm':
      return '.webm';
    case 'video/quicktime':
      return '.mov';
    case 'video/ogg':
      return '.ogv';
    case 'audio/webm':
      return '.webm';
    case 'audio/ogg':
      return '.ogg';
    case 'audio/mp4':
    case 'audio/x-m4a':
      return '.m4a';
    case 'audio/mpeg':
      return '.mp3';
    case 'audio/wav':
      return '.wav';
    case 'audio/aac':
      return '.aac';
    case 'application/pdf':
      return '.pdf';
    case 'text/plain':
      return '.txt';
    case 'application/zip':
    case 'application/x-zip-compressed':
      return '.zip';
    case 'application/msword':
      return '.doc';
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
      return '.docx';
    case 'application/vnd.ms-excel':
      return '.xls';
    case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
      return '.xlsx';
    default: {
      const lower = origName.toLowerCase();
      const match = lower.match(/\.(jpg|jpeg|png|webp|gif|mp4|webm|mov|ogg|mp3|wav|m4a|pdf|txt|zip|docx|xlsx)$/);
      return match ? `.${match[1]}` : '.bin';
    }
  }
}

function resolveChatMediaType(mimeRaw: string, isVoiceHint = false): 'image' | 'video' | 'audio' | 'file' {
  const mime = normalizeMime(mimeRaw);
  if (isVoiceHint || (mime.startsWith('audio/') && AUDIO_MIME.has(mime))) return 'audio';
  if (IMAGE_MIME.has(mime)) return 'image';
  if (VIDEO_MIME.has(mime)) return 'video';
  return 'file';
}

const chatUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, chatMediaDir),
    filename: (_req, file, cb) => cb(null, `${crypto.randomUUID()}${chatExt(file.mimetype, file.originalname)}`),
  }),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const mime = normalizeMime(file.mimetype);
    if (IMAGE_MIME.has(mime) || VIDEO_MIME.has(mime) || AUDIO_MIME.has(mime) || FILE_MIME.has(mime)) {
      cb(null, true);
    } else {
      cb(new Error('Nem támogatott csatolmánytípus. Engedélyezett: kép, videó, hangüzenet, PDF, dokumentum vagy ZIP.'));
    }
  },
});

const groupAvatarUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, chatMediaDir),
    filename: (_req, file, cb) => cb(null, `grp_${crypto.randomUUID()}${chatExt(file.mimetype)}`),
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (IMAGE_MIME.has(normalizeMime(file.mimetype))) cb(null, true);
    else cb(new Error('Csoportképként csak JPG, PNG, WEBP vagy GIF kép tölthető fel.'));
  },
});

function isBlocked(a: string, b: string): boolean {
  return Boolean(
    db
      .prepare('SELECT 1 FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?) LIMIT 1')
      .get(a, b, b, a)
  );
}

function previewForAttachment(content: string, mediaType: string, attachmentName: string, isDeleted: number): string {
  if (isDeleted === 1) return 'Üzenet törölve';
  if (content) return content;
  if (mediaType === 'sticker') return 'Matrica küldve';
  if (mediaType === 'video') return 'Videóüzenet';
  if (mediaType === 'audio') return 'Hangüzenet';
  if (mediaType === 'file') return attachmentName ? `Fájl: ${attachmentName}` : 'Csatolt fájl';
  if (mediaType === 'image') return 'Képüzenet';
  return '';
}

function formatDirectMessageRow(
  m: Record<string, unknown>,
  reactions: { emoji: string; count: number; byMe: boolean }[]
) {
  const isDeleted = Number(m.is_deleted ?? 0) === 1;
  return {
    id: String(m.id),
    senderId: String(m.sender_id),
    receiverId: String(m.receiver_id),
    content: isDeleted ? '' : String(m.content ?? ''),
    mediaUrl: isDeleted ? '' : String(m.media_url ?? ''),
    mediaType: isDeleted ? '' : String(m.media_type ?? ''),
    attachmentName: isDeleted ? '' : String(m.attachment_name ?? ''),
    attachmentSize: isDeleted ? 0 : Number(m.attachment_size ?? 0),
    durationSec: isDeleted ? 0 : Number(m.duration_sec ?? 0),
    replyToId: m.reply_to_id ? String(m.reply_to_id) : null,
    replyPreview: m.reply_content ? `@${m.reply_username}: ${String(m.reply_content).slice(0, 60)}` : null,
    forwardedFromId: m.forwarded_from_id ? String(m.forwarded_from_id) : null,
    reactions,
    isRead: Number(m.is_read) === 1,
    deliveredAt: m.delivered_at ? String(m.delivered_at) : null,
    readAt: m.read_at ? String(m.read_at) : null,
    editedAt: m.edited_at ? String(m.edited_at) : null,
    isDeleted,
    createdAt: String(m.created_at),
  };
}

function formatGroupMessageRow(
  m: Record<string, unknown>,
  reactions: { emoji: string; count: number; byMe: boolean }[]
) {
  const isDeleted = Number(m.is_deleted ?? 0) === 1;
  return {
    id: String(m.id),
    senderId: String(m.sender_id),
    senderUsername: String(m.sender_username),
    senderAvatar: String(m.sender_avatar ?? ''),
    content: isDeleted ? '' : String(m.content ?? ''),
    mediaUrl: isDeleted ? '' : String(m.media_url ?? ''),
    mediaType: isDeleted ? '' : String(m.media_type ?? ''),
    attachmentName: isDeleted ? '' : String(m.attachment_name ?? ''),
    attachmentSize: isDeleted ? 0 : Number(m.attachment_size ?? 0),
    durationSec: isDeleted ? 0 : Number(m.duration_sec ?? 0),
    replyToId: m.reply_to_id ? String(m.reply_to_id) : null,
    replyPreview: m.reply_content ? `@${m.reply_username}: ${String(m.reply_content).slice(0, 60)}` : null,
    forwardedFromId: m.forwarded_from_id ? String(m.forwarded_from_id) : null,
    reactions,
    editedAt: m.edited_at ? String(m.edited_at) : null,
    isDeleted,
    createdAt: String(m.created_at),
  };
}

export function createMessengerRouter(
  createNotification: (userId: string, actorId: string, type: string, entityId: string | null, message: string) => void
) {
  const router = Router();

  // Contacts & User finder for Messenger
  router.get('/messenger/contacts', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    const friendRows = db
      .prepare(
        `SELECT u.id, u.username, u.avatar_url, u.equipped_frame, u.show_online_status, u.last_seen_at, u.is_verified_creator
         FROM friendships f
         JOIN users u ON u.id = CASE WHEN f.requester_id = ? THEN f.addressee_id ELSE f.requester_id END
         WHERE (f.requester_id = ? OR f.addressee_id = ?) AND f.status = 'accepted' AND u.is_banned = 0 AND u.is_locked = 0`
      )
      .all(user.id, user.id, user.id) as Record<string, unknown>[];

    const friendIds = new Set(friendRows.map((f) => String(f.id)));

    const searchRows = q
      ? (db
          .prepare(
            `SELECT id, username, avatar_url, equipped_frame, show_online_status, last_seen_at, is_verified_creator
             FROM users
             WHERE id != ? AND is_banned = 0 AND is_locked = 0 AND LOWER(username) LIKE ?
             ORDER BY last_seen_at DESC LIMIT 25`
          )
          .all(user.id, `%${q}%`) as Record<string, unknown>[])
      : (db
          .prepare(
            `SELECT u.id, u.username, u.avatar_url, u.equipped_frame, u.show_online_status, u.last_seen_at, u.is_verified_creator
             FROM follows fl
             JOIN users u ON u.id = fl.following_id
             WHERE fl.follower_id = ? AND u.is_banned = 0 AND u.is_locked = 0
             LIMIT 25`
          )
          .all(user.id) as Record<string, unknown>[]);

    const mergedMap = new Map<string, Record<string, unknown>>();
    for (const r of [...friendRows, ...searchRows]) {
      const id = String(r.id);
      if (isBlocked(user.id, id)) continue;
      if (!mergedMap.has(id)) mergedMap.set(id, r);
    }

    const contacts = Array.from(mergedMap.values()).map((u) => {
      const id = String(u.id);
      const showOnline = Number(u.show_online_status ?? 1);
      const online = showOnline === 1 && (isUserSocketOnline(id) || isUserOnline(u.last_seen_at ? String(u.last_seen_at) : null, showOnline));
      return {
        id,
        username: String(u.username),
        avatarUrl: String(u.avatar_url ?? ''),
        equippedFrame: String(u.equipped_frame ?? 'none'),
        isVerifiedCreator: Number(u.is_verified_creator ?? 0) === 1,
        isFriend: friendIds.has(id),
        isOnline: online,
        lastSeenAt: showOnline === 1 && u.last_seen_at ? String(u.last_seen_at) : null,
      };
    });

    res.json({ contacts });
  });

  // Conversations list with online indicator, archive/mute status, and deleted cutoff
  router.get('/messages/conversations', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const showArchived = req.query.archived === '1';

    const settingsRows = db
      .prepare('SELECT partner_id, is_archived, is_muted, deleted_before_at FROM conversation_settings WHERE user_id = ?')
      .all(user.id) as { partner_id: string; is_archived: number; is_muted: number; deleted_before_at: string | null }[];
    const settingsMap = new Map(settingsRows.map((s) => [s.partner_id, s]));

    const rows = db
      .prepare(
        `SELECT m.*,
          CASE WHEN m.sender_id = ? THEN m.receiver_id ELSE m.sender_id END AS partner_id
         FROM messages m
         WHERE m.sender_id = ? OR m.receiver_id = ?
         ORDER BY m.created_at DESC`
      )
      .all(user.id, user.id, user.id) as Record<string, unknown>[];

    const seen = new Set<string>();
    const conversations: Record<string, unknown>[] = [];

    for (const r of rows) {
      const partnerId = String(r.partner_id);
      if (seen.has(partnerId) || isBlocked(user.id, partnerId)) continue;
      const cs = settingsMap.get(partnerId);
      if (cs?.deleted_before_at && String(r.created_at) <= cs.deleted_before_at) {
        continue;
      }
      seen.add(partnerId);

      const isArchived = Number(cs?.is_archived ?? 0) === 1;
      if (isArchived !== showArchived) continue;

      const partner = db
        .prepare(
          'SELECT id, username, avatar_url, equipped_frame, show_online_status, last_seen_at, is_verified_creator FROM users WHERE id = ? AND is_banned = 0 AND is_locked = 0'
        )
        .get(partnerId) as
        | {
            id: string;
            username: string;
            avatar_url: string;
            equipped_frame: string;
            show_online_status: number;
            last_seen_at: string | null;
            is_verified_creator: number;
          }
        | undefined;
      if (!partner) continue;

      const unreadCount = (
        db
          .prepare(
            `SELECT COUNT(*) as c FROM messages
             WHERE sender_id = ? AND receiver_id = ? AND is_read = 0 AND is_deleted = 0
             ${cs?.deleted_before_at ? 'AND created_at > ?' : ''}`
          )
          .get(...(cs?.deleted_before_at ? [partnerId, user.id, cs.deleted_before_at] : [partnerId, user.id])) as {
          c: number;
        }
      ).c;

      const previewText = previewForAttachment(
        String(r.content ?? ''),
        String(r.media_type ?? ''),
        String(r.attachment_name ?? ''),
        Number(r.is_deleted ?? 0)
      );

      const showOnline = Number(partner.show_online_status ?? 1);
      const online = showOnline === 1 && (isUserSocketOnline(partner.id) || isUserOnline(partner.last_seen_at, showOnline));

      conversations.push({
        partnerId: partner.id,
        partnerUsername: partner.username,
        partnerAvatar: partner.avatar_url,
        partnerFrame: partner.equipped_frame || 'none',
        isVerifiedCreator: Number(partner.is_verified_creator ?? 0) === 1,
        isOnline: online,
        lastSeenAt: showOnline === 1 ? partner.last_seen_at : null,
        isArchived,
        isMuted: Number(cs?.is_muted ?? 0) === 1,
        lastMessage: previewText,
        lastMessageAt: String(r.created_at),
        unreadCount,
      });
    }

    res.json({ conversations });
  });

  // Update conversation settings (archive, mute, clear history)
  router.put('/conversations/:partnerId/settings', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const partnerId = String(req.params.partnerId);
    const existing = db
      .prepare('SELECT is_archived, is_muted, deleted_before_at FROM conversation_settings WHERE user_id = ? AND partner_id = ?')
      .get(user.id, partnerId) as { is_archived: number; is_muted: number; deleted_before_at: string | null } | undefined;

    const isArchived = typeof req.body.isArchived === 'boolean' ? (req.body.isArchived ? 1 : 0) : (existing?.is_archived ?? 0);
    const isMuted = typeof req.body.isMuted === 'boolean' ? (req.body.isMuted ? 1 : 0) : (existing?.is_muted ?? 0);
    const deletedBeforeAt =
      req.body.clearHistory === true ? new Date().toISOString() : (existing?.deleted_before_at ?? null);
    const nowIso = new Date().toISOString();

    db.prepare(
      `INSERT INTO conversation_settings (user_id, partner_id, is_archived, is_muted, deleted_before_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, partner_id) DO UPDATE SET
         is_archived = excluded.is_archived,
         is_muted = excluded.is_muted,
         deleted_before_at = excluded.deleted_before_at,
         updated_at = excluded.updated_at`
    ).run(user.id, partnerId, isArchived, isMuted, deletedBeforeAt, nowIso);

    if (req.body.clearHistory === true) {
      db.prepare('UPDATE messages SET is_read = 1, read_at = COALESCE(read_at, ?) WHERE sender_id = ? AND receiver_id = ? AND is_read = 0').run(
        nowIso,
        partnerId,
        user.id
      );
    }

    res.json({ ok: true, isArchived: isArchived === 1, isMuted: isMuted === 1, deletedBeforeAt });
  });

  // Direct message thread
  router.get('/messages/:partnerId', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const partnerId = String(req.params.partnerId);

    const partner = db
      .prepare(
        'SELECT id, username, avatar_url, equipped_frame, show_online_status, last_seen_at, allow_dms, is_verified_creator FROM users WHERE id = ? AND is_banned = 0 AND is_locked = 0'
      )
      .get(partnerId) as
      | {
          id: string;
          username: string;
          avatar_url: string;
          equipped_frame: string;
          show_online_status: number;
          last_seen_at: string | null;
          allow_dms: number;
          is_verified_creator: number;
        }
      | undefined;

    if (!partner) {
      res.status(404).json({ error: 'A felhasználó nem található.' });
      return;
    }

    if (isBlocked(user.id, partnerId)) {
      res.status(403).json({ error: 'Letiltás miatt az üzenetváltás nem elérhető.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const newlyRead = db
      .prepare('SELECT id FROM messages WHERE sender_id = ? AND receiver_id = ? AND is_read = 0')
      .all(partnerId, user.id) as { id: string }[];

    if (newlyRead.length > 0) {
      db.prepare(
        'UPDATE messages SET is_read = 1, read_at = COALESCE(read_at, ?), delivered_at = COALESCE(delivered_at, ?) WHERE sender_id = ? AND receiver_id = ? AND is_read = 0'
      ).run(nowIso, nowIso, partnerId, user.id);

      emitToUser(partnerId, 'message:receipt', {
        partnerId: user.id,
        kind: 'read',
        messageIds: newlyRead.map((r) => r.id),
        timestamp: nowIso,
      });
    }

    const convSettings = db
      .prepare('SELECT is_archived, is_muted, deleted_before_at FROM conversation_settings WHERE user_id = ? AND partner_id = ?')
      .get(user.id, partnerId) as { is_archived: number; is_muted: number; deleted_before_at: string | null } | undefined;

    const deletedCutoff = convSettings?.deleted_before_at ?? '';

    const messages = db
      .prepare(
        `SELECT m.*,
          rm.content AS reply_content,
          ru.username AS reply_username
         FROM messages m
         LEFT JOIN messages rm ON rm.id = m.reply_to_id
         LEFT JOIN users ru ON ru.id = rm.sender_id
         WHERE ((m.sender_id = ? AND m.receiver_id = ?) OR (m.sender_id = ? AND m.receiver_id = ?))
         ${deletedCutoff ? 'AND m.created_at > ?' : ''}
         ORDER BY m.created_at ASC LIMIT 300`
      )
      .all(...(deletedCutoff ? [user.id, partnerId, partnerId, user.id, deletedCutoff] : [user.id, partnerId, partnerId, user.id])) as Record<
      string,
      unknown
    >[];

    const reactionsRows = db
      .prepare(
        `SELECT mr.message_id, mr.emoji, mr.user_id
         FROM message_reactions mr
         WHERE mr.message_id IN (
           SELECT id FROM messages WHERE (sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?)
         )`
      )
      .all(user.id, partnerId, partnerId, user.id) as { message_id: string; emoji: string; user_id: string }[];

    const reactionMap = new Map<string, { emoji: string; count: number; byMe: boolean }[]>();
    for (const rr of reactionsRows) {
      const list = reactionMap.get(rr.message_id) ?? [];
      const existing = list.find((x) => x.emoji === rr.emoji);
      if (existing) {
        existing.count += 1;
        if (rr.user_id === user.id) existing.byMe = true;
      } else {
        list.push({ emoji: rr.emoji, count: 1, byMe: rr.user_id === user.id });
      }
      reactionMap.set(rr.message_id, list);
    }

    const showOnline = Number(partner.show_online_status ?? 1);
    const online = showOnline === 1 && (isUserSocketOnline(partner.id) || isUserOnline(partner.last_seen_at, showOnline));

    res.json({
      partner: {
        id: partner.id,
        username: partner.username,
        avatarUrl: partner.avatar_url,
        equippedFrame: partner.equipped_frame || 'none',
        isVerifiedCreator: Number(partner.is_verified_creator ?? 0) === 1,
        isOnline: online,
        lastSeenAt: showOnline === 1 ? partner.last_seen_at : null,
        isArchived: Number(convSettings?.is_archived ?? 0) === 1,
        isMuted: Number(convSettings?.is_muted ?? 0) === 1,
      },
      messages: messages.map((m) => formatDirectMessageRow(m, reactionMap.get(String(m.id)) ?? [])),
    });
  });

  // Send direct message (text + optional image/video/voice audio/document file + replyToId)
  router.post('/messages/:partnerId', requireAuth, chatUpload.single('media'), (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    if (getSetting('lock_messages') === '1' && !(['owner', 'admin'].includes(user.role) && req.adminElevated)) {
      if (req.file) safeUnlinkUpload(`/uploads/chat/${req.file.filename}`);
      res.status(503).json({ error: 'Vészhelyzeti zár: az üzenetküldés ideiglenesen le van tiltva.' });
      return;
    }
    const partnerId = String(req.params.partnerId);
    const content = typeof req.body.content === 'string' ? req.body.content.trim() : '';
    const replyToId = typeof req.body.replyToId === 'string' && req.body.replyToId.trim() ? req.body.replyToId.trim() : null;
    const isVoiceHint = req.body.isVoice === 'true' || req.body.mediaType === 'audio';
    const durationSec = Math.max(0, Math.min(600, Number(req.body.durationSec ?? 0) || 0));

    if (isVoiceHint && getSetting('feature_voice_enabled') === '0') {
      if (req.file) safeUnlinkUpload(`/uploads/chat/${req.file.filename}`);
      res.status(403).json({ error: 'A hangüzenetek küldése jelenleg ki van kapcsolva.' });
      return;
    }

    const stickerId = typeof req.body.stickerId === 'string' && req.body.stickerId.trim() ? req.body.stickerId.trim() : '';
    let stickerRow: { id: string; name: string; image_url: string } | undefined;
    if (stickerId) {
      stickerRow = db
        .prepare('SELECT id, name, image_url FROM stickers WHERE id = ? AND is_removed = 0')
        .get(stickerId) as { id: string; name: string; image_url: string } | undefined;
      if (!stickerRow) {
        if (req.file) safeUnlinkUpload(`/uploads/chat/${req.file.filename}`);
        res.status(404).json({ error: 'A kiválasztott matrica nem található.' });
        return;
      }
    }

    const mediaUrl = req.file ? `/uploads/chat/${req.file.filename}` : stickerRow ? stickerRow.image_url : '';
    const mediaType = req.file ? resolveChatMediaType(req.file.mimetype, isVoiceHint) : stickerRow ? 'sticker' : '';
    const attachmentName = req.file
      ? req.file.originalname.replace(/[^\w.\-áéíóöőúüűÁÉÍÓÖŐÚÜŰ ]/g, '').slice(0, 120)
      : stickerRow
        ? stickerRow.name
        : '';
    const attachmentSize = req.file ? req.file.size : 0;

    if (!content && !mediaUrl) {
      res.status(400).json({ error: 'Adj meg üzenetet, matricát vagy válassz csatolmányt.' });
      return;
    }
    if (content.length > 2000) {
      if (mediaUrl) safeUnlinkUpload(mediaUrl);
      res.status(400).json({ error: 'Az üzenet legfeljebb 2000 karakter lehet.' });
      return;
    }
    if (partnerId === user.id) {
      if (mediaUrl) safeUnlinkUpload(mediaUrl);
      res.status(400).json({ error: 'Saját magadnak nem küldhetsz üzenetet.' });
      return;
    }

    const partner = db
      .prepare('SELECT id, allow_dms, who_can_dm FROM users WHERE id = ? AND is_banned = 0 AND is_locked = 0')
      .get(partnerId) as { id: string; allow_dms: number; who_can_dm?: string } | undefined;
    if (!partner) {
      if (mediaUrl) safeUnlinkUpload(mediaUrl);
      res.status(404).json({ error: 'A címzett nem található.' });
      return;
    }
    if (isBlocked(user.id, partnerId)) {
      if (mediaUrl) safeUnlinkUpload(mediaUrl);
      res.status(403).json({ error: 'Letiltás miatt nem küldhetsz üzenetet ennek a felhasználónak.' });
      return;
    }
    const dmPolicy = partner.who_can_dm || (partner.allow_dms === 0 ? 'nobody' : 'everyone');
    if (partner.allow_dms === 0 || dmPolicy === 'nobody') {
      if (mediaUrl) safeUnlinkUpload(mediaUrl);
      res.status(403).json({ error: 'Ez a felhasználó kikapcsolta a privát üzenetek fogadását.' });
      return;
    }
    if (dmPolicy === 'friends') {
      const areFriends = db
        .prepare(
          `SELECT 1 FROM friendships
           WHERE ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?))
             AND status = 'accepted' LIMIT 1`
        )
        .get(user.id, partnerId, partnerId, user.id);
      if (!areFriends) {
        if (mediaUrl) safeUnlinkUpload(mediaUrl);
        res.status(403).json({ error: 'Ez a felhasználó csak barátoktól fogad privát üzenetet.' });
        return;
      }
    }

    const banned = findBannedWordsInText(content);
    if (banned.length > 0) {
      if (mediaUrl) safeUnlinkUpload(mediaUrl);
      res.status(400).json({ error: 'Az üzenet tiltott kifejezést tartalmaz.' });
      return;
    }

    const messageId = crypto.randomUUID();
    const now = new Date().toISOString();
    const partnerOnline = isUserSocketOnline(partnerId);
    const deliveredAt = partnerOnline ? now : null;

    db.prepare(
      `INSERT INTO messages (
        id, sender_id, receiver_id, content, media_url, media_type, sticker_id, attachment_name, attachment_size, duration_sec,
        reply_to_id, is_read, delivered_at, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
    ).run(
      messageId,
      user.id,
      partnerId,
      content,
      mediaUrl,
      mediaType,
      stickerRow?.id ?? '',
      attachmentName,
      attachmentSize,
      durationSec,
      replyToId,
      deliveredAt,
      now
    );

    let replyPreview: string | null = null;
    if (replyToId) {
      const rep = db
        .prepare('SELECT m.content, u.username FROM messages m JOIN users u ON u.id = m.sender_id WHERE m.id = ?')
        .get(replyToId) as { content: string; username: string } | undefined;
      if (rep) replyPreview = `@${rep.username}: ${rep.content.slice(0, 60)}`;
    }

    const formatted = {
      id: messageId,
      senderId: user.id,
      receiverId: partnerId,
      content,
      mediaUrl,
      mediaType,
      attachmentName,
      attachmentSize,
      durationSec,
      replyToId,
      replyPreview,
      forwardedFromId: null,
      reactions: [],
      isRead: false,
      deliveredAt,
      readAt: null,
      editedAt: null,
      isDeleted: false,
      createdAt: now,
    };

    const cs = db
      .prepare('SELECT is_muted FROM conversation_settings WHERE user_id = ? AND partner_id = ?')
      .get(partnerId, user.id) as { is_muted: number } | undefined;
    if (!cs || cs.is_muted !== 1) {
      createNotification(partnerId, user.id, 'message', user.id, `${user.username} új üzenetet küldött.`);
    }

    emitToUser(partnerId, 'dm:new', {
      message: formatted,
      sender: { id: user.id, username: user.username, avatarUrl: user.avatar_url },
    });
    emitToUser(user.id, 'dm:new', {
      message: formatted,
      sender: { id: user.id, username: user.username, avatarUrl: user.avatar_url },
    });

    res.status(201).json({ message: formatted });
  });

  // Edit own direct or group message
  router.patch('/messages/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const msgId = String(req.params.id);
    const nextContent = typeof req.body.content === 'string' ? req.body.content.trim() : '';

    if (!nextContent || nextContent.length > 2000) {
      res.status(400).json({ error: 'Az üzenet szövege 1 és 2000 karakter között lehet.' });
      return;
    }
    if (findBannedWordsInText(nextContent).length > 0) {
      res.status(400).json({ error: 'Az üzenet tiltott kifejezést tartalmaz.' });
      return;
    }

    const now = new Date().toISOString();
    const dm = db.prepare('SELECT id, sender_id, receiver_id, is_deleted FROM messages WHERE id = ?').get(msgId) as
      | { id: string; sender_id: string; receiver_id: string; is_deleted: number }
      | undefined;

    if (dm) {
      if (dm.sender_id !== user.id) {
        res.status(403).json({ error: 'Csak a saját üzenetedet szerkesztheted.' });
        return;
      }
      if (dm.is_deleted === 1) {
        res.status(400).json({ error: 'Törölt üzenet nem szerkeszthető.' });
        return;
      }
      db.prepare('UPDATE messages SET content = ?, edited_at = ? WHERE id = ?').run(nextContent, now, msgId);
      const payload = { id: msgId, content: nextContent, editedAt: now, targetType: 'dm' };
      emitToUser(dm.receiver_id, 'message:edited', payload);
      emitToUser(dm.sender_id, 'message:edited', payload);
      res.json({ ok: true, editedAt: now, content: nextContent });
      return;
    }

    const gm = db.prepare('SELECT id, group_id, sender_id, is_deleted FROM group_messages WHERE id = ?').get(msgId) as
      | { id: string; group_id: string; sender_id: string; is_deleted: number }
      | undefined;

    if (!gm) {
      res.status(404).json({ error: 'Az üzenet nem található.' });
      return;
    }
    if (gm.sender_id !== user.id) {
      res.status(403).json({ error: 'Csak a saját üzenetedet szerkesztheted.' });
      return;
    }
    if (gm.is_deleted === 1) {
      res.status(400).json({ error: 'Törölt üzenet nem szerkeszthető.' });
      return;
    }
    db.prepare('UPDATE group_messages SET content = ?, edited_at = ? WHERE id = ?').run(nextContent, now, msgId);
    emitToGroup(gm.group_id, 'message:edited', {
      id: msgId,
      groupId: gm.group_id,
      content: nextContent,
      editedAt: now,
      targetType: 'group',
    });
    res.json({ ok: true, editedAt: now, content: nextContent });
  });

  // Soft-delete own direct or group message
  router.delete('/messages/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const msgId = String(req.params.id);

    const dm = db.prepare('SELECT id, sender_id, receiver_id, media_url FROM messages WHERE id = ?').get(msgId) as
      | { id: string; sender_id: string; receiver_id: string; media_url: string }
      | undefined;

    if (dm) {
      if (dm.sender_id !== user.id && user.role !== 'owner') {
        res.status(403).json({ error: 'Csak a saját üzenetedet törölheted.' });
        return;
      }
      if (dm.media_url) safeUnlinkUpload(dm.media_url);
      db.prepare(
        "UPDATE messages SET is_deleted = 1, content = '', media_url = '', media_type = '', attachment_name = '' WHERE id = ?"
      ).run(msgId);
      const payload = { id: msgId, targetType: 'dm' };
      emitToUser(dm.receiver_id, 'message:deleted', payload);
      emitToUser(dm.sender_id, 'message:deleted', payload);
      res.json({ ok: true });
      return;
    }

    const gm = db.prepare('SELECT id, group_id, sender_id, media_url FROM group_messages WHERE id = ?').get(msgId) as
      | { id: string; group_id: string; sender_id: string; media_url: string }
      | undefined;

    if (!gm) {
      res.status(404).json({ error: 'Az üzenet nem található.' });
      return;
    }
    if (gm.sender_id !== user.id && user.role !== 'owner') {
      res.status(403).json({ error: 'Csak a saját üzenetedet törölheted.' });
      return;
    }
    if (gm.media_url) safeUnlinkUpload(gm.media_url);
    db.prepare(
      "UPDATE group_messages SET is_deleted = 1, content = '', media_url = '', media_type = '', attachment_name = '' WHERE id = ?"
    ).run(msgId);
    emitToGroup(gm.group_id, 'message:deleted', { id: msgId, groupId: gm.group_id, targetType: 'group' });
    res.json({ ok: true });
  });

  // Forward a message to another DM partner or group
  router.post('/messages/:id/forward', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const msgId = String(req.params.id);
    const targetPartnerId = typeof req.body.targetPartnerId === 'string' ? req.body.targetPartnerId.trim() : '';
    const targetGroupId = typeof req.body.targetGroupId === 'string' ? req.body.targetGroupId.trim() : '';

    if (!targetPartnerId && !targetGroupId) {
      res.status(400).json({ error: 'Válassz címzettet vagy csoportot a továbbításhoz.' });
      return;
    }

    // Verify user has access to source message
    let source:
      | { content: string; media_url: string; media_type: string; attachment_name: string; attachment_size: number; duration_sec: number }
      | undefined;

    const dmSrc = db
      .prepare('SELECT * FROM messages WHERE id = ? AND (sender_id = ? OR receiver_id = ?) AND is_deleted = 0')
      .get(msgId, user.id, user.id) as Record<string, unknown> | undefined;

    if (dmSrc) {
      source = {
        content: String(dmSrc.content ?? ''),
        media_url: String(dmSrc.media_url ?? ''),
        media_type: String(dmSrc.media_type ?? ''),
        attachment_name: String(dmSrc.attachment_name ?? ''),
        attachment_size: Number(dmSrc.attachment_size ?? 0),
        duration_sec: Number(dmSrc.duration_sec ?? 0),
      };
    } else {
      const gmSrc = db
        .prepare(
          `SELECT gm.* FROM group_messages gm
           JOIN chat_group_members m ON m.group_id = gm.group_id AND m.user_id = ?
           WHERE gm.id = ? AND gm.is_deleted = 0`
        )
        .get(user.id, msgId) as Record<string, unknown> | undefined;
      if (gmSrc) {
        source = {
          content: String(gmSrc.content ?? ''),
          media_url: String(gmSrc.media_url ?? ''),
          media_type: String(gmSrc.media_type ?? ''),
          attachment_name: String(gmSrc.attachment_name ?? ''),
          attachment_size: Number(gmSrc.attachment_size ?? 0),
          duration_sec: Number(gmSrc.duration_sec ?? 0),
        };
      }
    }

    if (!source) {
      res.status(404).json({ error: 'A továbbítandó üzenet nem található vagy nincs hozzáférésed.' });
      return;
    }

    const now = new Date().toISOString();
    const newId = crypto.randomUUID();

    if (targetPartnerId) {
      const targetUser = db
        .prepare('SELECT id, allow_dms, who_can_dm FROM users WHERE id = ? AND is_banned = 0 AND is_locked = 0')
        .get(targetPartnerId) as { id: string; allow_dms: number; who_can_dm?: string } | undefined;
      if (!targetUser || isBlocked(user.id, targetPartnerId) || targetUser.allow_dms === 0 || targetUser.who_can_dm === 'nobody') {
        res.status(403).json({ error: 'Ennek a felhasználónak nem továbbítható üzenet.' });
        return;
      }
      if (targetUser.who_can_dm === 'friends') {
        const areFriends = db
          .prepare(
            `SELECT 1 FROM friendships
             WHERE ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?))
               AND status = 'accepted' LIMIT 1`
          )
          .get(user.id, targetPartnerId, targetPartnerId, user.id);
        if (!areFriends) {
          res.status(403).json({ error: 'Ez a felhasználó csak barátoktól fogad üzenetet.' });
          return;
        }
      }
      const deliveredAt = isUserSocketOnline(targetPartnerId) ? now : null;
      db.prepare(
        `INSERT INTO messages (
          id, sender_id, receiver_id, content, media_url, media_type, attachment_name, attachment_size, duration_sec,
          forwarded_from_id, is_read, delivered_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
      ).run(
        newId,
        user.id,
        targetPartnerId,
        source.content,
        source.media_url,
        source.media_type,
        source.attachment_name,
        source.attachment_size,
        source.duration_sec,
        msgId,
        deliveredAt,
        now
      );

      const formatted = {
        id: newId,
        senderId: user.id,
        receiverId: targetPartnerId,
        content: source.content,
        mediaUrl: source.media_url,
        mediaType: source.media_type,
        attachmentName: source.attachment_name,
        attachmentSize: source.attachment_size,
        durationSec: source.duration_sec,
        replyToId: null,
        replyPreview: null,
        forwardedFromId: msgId,
        reactions: [],
        isRead: false,
        deliveredAt,
        readAt: null,
        editedAt: null,
        isDeleted: false,
        createdAt: now,
      };
      emitToUser(targetPartnerId, 'dm:new', {
        message: formatted,
        sender: { id: user.id, username: user.username, avatarUrl: user.avatar_url },
      });
      emitToUser(user.id, 'dm:new', {
        message: formatted,
        sender: { id: user.id, username: user.username, avatarUrl: user.avatar_url },
      });
      res.status(201).json({ ok: true, id: newId });
      return;
    }

    const isMember = db
      .prepare('SELECT 1 FROM chat_group_members WHERE group_id = ? AND user_id = ?')
      .get(targetGroupId, user.id);
    if (!isMember) {
      res.status(403).json({ error: 'Nem vagy tagja a célcsoportnak.' });
      return;
    }

    db.prepare(
      `INSERT INTO group_messages (
        id, group_id, sender_id, content, media_url, media_type, attachment_name, attachment_size, duration_sec,
        forwarded_from_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      newId,
      targetGroupId,
      user.id,
      source.content,
      source.media_url,
      source.media_type,
      source.attachment_name,
      source.attachment_size,
      source.duration_sec,
      msgId,
      now
    );

    const formattedGroupMsg = {
      id: newId,
      senderId: user.id,
      senderUsername: user.username,
      senderAvatar: user.avatar_url,
      content: source.content,
      mediaUrl: source.media_url,
      mediaType: source.media_type,
      attachmentName: source.attachment_name,
      attachmentSize: source.attachment_size,
      durationSec: source.duration_sec,
      replyToId: null,
      replyPreview: null,
      forwardedFromId: msgId,
      reactions: [],
      editedAt: null,
      isDeleted: false,
      createdAt: now,
    };
    emitToGroup(targetGroupId, 'group:new', { groupId: targetGroupId, message: formattedGroupMsg });
    res.status(201).json({ ok: true, id: newId });
  });

  // React to direct or group message
  router.post('/messages/:id/react', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const messageId = String(req.params.id);
    const emoji = typeof req.body.emoji === 'string' ? req.body.emoji.trim().slice(0, 8) : '';
    if (!emoji) {
      res.status(400).json({ error: 'Válassz egy reakciót.' });
      return;
    }

    const existing = db
      .prepare('SELECT emoji FROM message_reactions WHERE message_id = ? AND user_id = ?')
      .get(messageId, user.id) as { emoji: string } | undefined;

    if (existing && existing.emoji === emoji) {
      db.prepare('DELETE FROM message_reactions WHERE message_id = ? AND user_id = ?').run(messageId, user.id);
    } else {
      db.prepare(
        `INSERT INTO message_reactions (message_id, user_id, emoji, created_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(message_id, user_id) DO UPDATE SET emoji = excluded.emoji`
      ).run(messageId, user.id, emoji, new Date().toISOString());
    }

    const dm = db.prepare('SELECT sender_id, receiver_id FROM messages WHERE id = ?').get(messageId) as
      | { sender_id: string; receiver_id: string }
      | undefined;
    if (dm) {
      emitToUser(dm.sender_id, 'message:reaction', { messageId, targetType: 'dm' });
      emitToUser(dm.receiver_id, 'message:reaction', { messageId, targetType: 'dm' });
    } else {
      const gm = db.prepare('SELECT group_id FROM group_messages WHERE id = ?').get(messageId) as
        | { group_id: string }
        | undefined;
      if (gm) {
        emitToGroup(gm.group_id, 'message:reaction', { messageId, groupId: gm.group_id, targetType: 'group' });
      }
    }

    res.json({ ok: true });
  });

  // ==================== GROUP CHATS ====================
  router.get('/groups', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const rows = db
      .prepare(
        `SELECT g.*,
          (SELECT COUNT(*) FROM chat_group_members gm2 WHERE gm2.group_id = g.id) AS members_count,
          (SELECT content FROM group_messages gm WHERE gm.group_id = g.id AND gm.is_deleted = 0 ORDER BY gm.created_at DESC LIMIT 1) AS last_message
         FROM chat_groups g
         JOIN chat_group_members m ON m.group_id = g.id
         WHERE m.user_id = ?
         ORDER BY g.created_at DESC`
      )
      .all(user.id) as Record<string, unknown>[];

    res.json({
      groups: rows.map((g) => ({
        id: String(g.id),
        name: String(g.name),
        description: String(g.description ?? ''),
        avatarUrl: String(g.avatar_url ?? ''),
        ownerId: String(g.owner_id),
        membersCount: Number(g.members_count ?? 1),
        lastMessage: g.last_message ? String(g.last_message) : 'Új csoportos beszélgetés',
        createdAt: String(g.created_at),
      })),
    });
  });

  router.post('/groups', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    if (getSetting('feature_groups_enabled') === '0') {
      res.status(403).json({ error: 'A csoportos beszélgetések létrehozása jelenleg ki van kapcsolva.' });
      return;
    }
    const name = typeof req.body.name === 'string' ? req.body.name.trim().slice(0, 60) : '';
    const description = typeof req.body.description === 'string' ? req.body.description.trim().slice(0, 180) : '';
    const memberUsernames: string[] = Array.isArray(req.body.memberUsernames)
      ? req.body.memberUsernames.map((x: unknown) => String(x).trim()).filter(Boolean)
      : [];

    if (name.length < 2) {
      res.status(400).json({ error: 'A csoport neve legalább 2 karakter legyen.' });
      return;
    }
    if (findBannedWordsInText(`${name} ${description}`).length > 0) {
      res.status(400).json({ error: 'A csoport adatai tiltott kifejezést tartalmaznak.' });
      return;
    }

    const groupId = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare('INSERT INTO chat_groups (id, name, description, avatar_url, owner_id, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      groupId,
      name,
      description,
      '',
      user.id,
      now
    );
    db.prepare('INSERT INTO chat_group_members (group_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)').run(
      groupId,
      user.id,
      'owner',
      now
    );

    for (const uname of memberUsernames.slice(0, 20)) {
      const target = db
        .prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND is_banned = 0 AND is_locked = 0')
        .get(uname.replace(/^@/, '')) as { id: string } | undefined;
      if (target && target.id !== user.id && !isBlocked(user.id, target.id)) {
        db.prepare('INSERT OR IGNORE INTO chat_group_members (group_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)').run(
          groupId,
          target.id,
          'member',
          now
        );
        createNotification(target.id, user.id, 'message', groupId, `${user.username} hozzáadott a(z) "${name}" csoporthoz.`);
      }
    }

    res.status(201).json({ id: groupId, name, description });
  });

  router.post('/groups/:id/avatar', requireAuth, groupAvatarUpload.single('avatar'), (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const groupId = String(req.params.id);
    const avatarUrl = req.file ? `/uploads/chat/${req.file.filename}` : '';
    if (!avatarUrl) {
      res.status(400).json({ error: 'Válassz egy képfájlt.' });
      return;
    }

    const member = db
      .prepare('SELECT role FROM chat_group_members WHERE group_id = ? AND user_id = ?')
      .get(groupId, user.id) as { role: string } | undefined;
    if (!member) {
      safeUnlinkUpload(avatarUrl);
      res.status(403).json({ error: 'Nem vagy tagja ennek a csoportnak.' });
      return;
    }

    const oldGroup = db.prepare('SELECT avatar_url FROM chat_groups WHERE id = ?').get(groupId) as
      | { avatar_url: string }
      | undefined;
    if (oldGroup?.avatar_url) safeUnlinkUpload(oldGroup.avatar_url);

    db.prepare('UPDATE chat_groups SET avatar_url = ? WHERE id = ?').run(avatarUrl, groupId);
    res.json({ ok: true, avatarUrl });
  });

  router.post('/groups/:id/members', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const groupId = String(req.params.id);
    const username = typeof req.body.username === 'string' ? req.body.username.trim().replace(/^@/, '') : '';

    const isMember = db
      .prepare('SELECT 1 FROM chat_group_members WHERE group_id = ? AND user_id = ?')
      .get(groupId, user.id);
    if (!isMember) {
      res.status(403).json({ error: 'Csak csoporttag adhat hozzá új tagot.' });
      return;
    }

    const target = db
      .prepare('SELECT id, username FROM users WHERE LOWER(username) = LOWER(?) AND is_banned = 0 AND is_locked = 0')
      .get(username) as { id: string; username: string } | undefined;
    if (!target) {
      res.status(404).json({ error: 'A megadott felhasználó nem található.' });
      return;
    }

    db.prepare('INSERT OR IGNORE INTO chat_group_members (group_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)').run(
      groupId,
      target.id,
      'member',
      new Date().toISOString()
    );
    res.json({ ok: true, addedUsername: target.username });
  });

  router.delete('/groups/:id/members/:userId', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const groupId = String(req.params.id);
    const targetId = String(req.params.userId);

    const group = db.prepare('SELECT owner_id FROM chat_groups WHERE id = ?').get(groupId) as
      | { owner_id: string }
      | undefined;
    if (!group) {
      res.status(404).json({ error: 'A csoport nem található.' });
      return;
    }

    if (targetId !== user.id && group.owner_id !== user.id) {
      res.status(403).json({ error: 'Csak a csoport létrehozója távolíthat el más tagokat.' });
      return;
    }

    if (targetId === group.owner_id && targetId === user.id) {
      // If owner leaves, either transfer ownership or delete empty group
      const otherMember = db
        .prepare('SELECT user_id FROM chat_group_members WHERE group_id = ? AND user_id != ? LIMIT 1')
        .get(groupId, user.id) as { user_id: string } | undefined;
      if (otherMember) {
        db.prepare('UPDATE chat_groups SET owner_id = ? WHERE id = ?').run(otherMember.user_id, groupId);
        db.prepare("UPDATE chat_group_members SET role = 'owner' WHERE group_id = ? AND user_id = ?").run(
          groupId,
          otherMember.user_id
        );
      } else {
        db.prepare('DELETE FROM chat_groups WHERE id = ?').run(groupId);
        res.json({ ok: true, deletedGroup: true });
        return;
      }
    }

    db.prepare('DELETE FROM chat_group_members WHERE group_id = ? AND user_id = ?').run(groupId, targetId);
    res.json({ ok: true });
  });

  router.get('/groups/:id/messages', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const groupId = String(req.params.id);

    const isMember = db
      .prepare('SELECT 1 FROM chat_group_members WHERE group_id = ? AND user_id = ?')
      .get(groupId, user.id);
    if (!isMember) {
      res.status(403).json({ error: 'Nem vagy tagja ennek a csoportnak.' });
      return;
    }

    const group = db.prepare('SELECT * FROM chat_groups WHERE id = ?').get(groupId) as Record<string, unknown> | undefined;
    const members = db
      .prepare(
        `SELECT u.id, u.username, u.avatar_url, u.show_online_status, u.last_seen_at, gm.role
         FROM chat_group_members gm
         JOIN users u ON u.id = gm.user_id
         WHERE gm.group_id = ?`
      )
      .all(groupId) as Record<string, unknown>[];

    const msgs = db
      .prepare(
        `SELECT m.*, u.username AS sender_username, u.avatar_url AS sender_avatar,
          rm.content AS reply_content, ru.username AS reply_username
         FROM group_messages m
         JOIN users u ON u.id = m.sender_id
         LEFT JOIN group_messages rm ON rm.id = m.reply_to_id
         LEFT JOIN users ru ON ru.id = rm.sender_id
         WHERE m.group_id = ?
         ORDER BY m.created_at ASC LIMIT 300`
      )
      .all(groupId) as Record<string, unknown>[];

    const reactionsRows = db
      .prepare(
        `SELECT mr.message_id, mr.emoji, mr.user_id
         FROM message_reactions mr
         WHERE mr.message_id IN (SELECT id FROM group_messages WHERE group_id = ?)`
      )
      .all(groupId) as { message_id: string; emoji: string; user_id: string }[];

    const reactionMap = new Map<string, { emoji: string; count: number; byMe: boolean }[]>();
    for (const rr of reactionsRows) {
      const list = reactionMap.get(rr.message_id) ?? [];
      const existing = list.find((x) => x.emoji === rr.emoji);
      if (existing) {
        existing.count += 1;
        if (rr.user_id === user.id) existing.byMe = true;
      } else {
        list.push({ emoji: rr.emoji, count: 1, byMe: rr.user_id === user.id });
      }
      reactionMap.set(rr.message_id, list);
    }

    res.json({
      group: group
        ? {
            id: String(group.id),
            name: String(group.name),
            description: String(group.description ?? ''),
            avatarUrl: String(group.avatar_url ?? ''),
            ownerId: String(group.owner_id),
            membersCount: members.length,
          }
        : null,
      members: members.map((m) => {
        const showOnline = Number(m.show_online_status ?? 1);
        const mId = String(m.id);
        return {
          id: mId,
          username: String(m.username),
          avatarUrl: String(m.avatar_url ?? ''),
          role: String(m.role ?? 'member'),
          isOnline: showOnline === 1 && (isUserSocketOnline(mId) || isUserOnline(m.last_seen_at ? String(m.last_seen_at) : null, showOnline)),
        };
      }),
      messages: msgs.map((m) => formatGroupMessageRow(m, reactionMap.get(String(m.id)) ?? [])),
    });
  });

  router.post('/groups/:id/messages', requireAuth, chatUpload.single('media'), (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    if (getSetting('lock_messages') === '1' && !(['owner', 'admin'].includes(user.role) && req.adminElevated)) {
      if (req.file) safeUnlinkUpload(`/uploads/chat/${req.file.filename}`);
      res.status(503).json({ error: 'Vészhelyzeti zár: a csoportos üzenetküldés ideiglenesen le van tiltva.' });
      return;
    }
    const groupId = String(req.params.id);
    const content = typeof req.body.content === 'string' ? req.body.content.trim() : '';
    const replyToId = typeof req.body.replyToId === 'string' && req.body.replyToId.trim() ? req.body.replyToId.trim() : null;
    const isVoiceHint = req.body.isVoice === 'true' || req.body.mediaType === 'audio';
    const durationSec = Math.max(0, Math.min(600, Number(req.body.durationSec ?? 0) || 0));

    if (isVoiceHint && getSetting('feature_voice_enabled') === '0') {
      if (req.file) safeUnlinkUpload(`/uploads/chat/${req.file.filename}`);
      res.status(403).json({ error: 'A hangüzenetek küldése jelenleg ki van kapcsolva.' });
      return;
    }

    const stickerId = typeof req.body.stickerId === 'string' && req.body.stickerId.trim() ? req.body.stickerId.trim() : '';
    let stickerRow: { id: string; name: string; image_url: string } | undefined;
    if (stickerId) {
      stickerRow = db
        .prepare('SELECT id, name, image_url FROM stickers WHERE id = ? AND is_removed = 0')
        .get(stickerId) as { id: string; name: string; image_url: string } | undefined;
      if (!stickerRow) {
        if (req.file) safeUnlinkUpload(`/uploads/chat/${req.file.filename}`);
        res.status(404).json({ error: 'A kiválasztott matrica nem található.' });
        return;
      }
    }

    const mediaUrl = req.file ? `/uploads/chat/${req.file.filename}` : stickerRow ? stickerRow.image_url : '';
    const mediaType = req.file ? resolveChatMediaType(req.file.mimetype, isVoiceHint) : stickerRow ? 'sticker' : '';
    const attachmentName = req.file
      ? req.file.originalname.replace(/[^\w.\-áéíóöőúüűÁÉÍÓÖŐÚÜŰ ]/g, '').slice(0, 120)
      : stickerRow
        ? stickerRow.name
        : '';
    const attachmentSize = req.file ? req.file.size : 0;

    const isMember = db
      .prepare('SELECT 1 FROM chat_group_members WHERE group_id = ? AND user_id = ?')
      .get(groupId, user.id);
    if (!isMember) {
      if (mediaUrl && !stickerRow) safeUnlinkUpload(mediaUrl);
      res.status(403).json({ error: 'Nem vagy tagja ennek a csoportnak.' });
      return;
    }

    if (!content && !mediaUrl) {
      res.status(400).json({ error: 'Adj meg üzenetet, matricát vagy médiafájlt.' });
      return;
    }
    if (content.length > 2000) {
      if (mediaUrl && !stickerRow) safeUnlinkUpload(mediaUrl);
      res.status(400).json({ error: 'Az üzenet legfeljebb 2000 karakter lehet.' });
      return;
    }
    if (findBannedWordsInText(content).length > 0) {
      if (mediaUrl && !stickerRow) safeUnlinkUpload(mediaUrl);
      res.status(400).json({ error: 'Az üzenet tiltott kifejezést tartalmaz.' });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO group_messages (
        id, group_id, sender_id, content, media_url, media_type, sticker_id, attachment_name, attachment_size, duration_sec, reply_to_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, groupId, user.id, content, mediaUrl, mediaType, stickerRow?.id ?? '', attachmentName, attachmentSize, durationSec, replyToId, now);

    let replyPreview: string | null = null;
    if (replyToId) {
      const rep = db
        .prepare('SELECT m.content, u.username FROM group_messages m JOIN users u ON u.id = m.sender_id WHERE m.id = ?')
        .get(replyToId) as { content: string; username: string } | undefined;
      if (rep) replyPreview = `@${rep.username}: ${rep.content.slice(0, 60)}`;
    }

    const formatted = {
      id,
      senderId: user.id,
      senderUsername: user.username,
      senderAvatar: user.avatar_url,
      content,
      mediaUrl,
      mediaType,
      attachmentName,
      attachmentSize,
      durationSec,
      replyToId,
      replyPreview,
      forwardedFromId: null,
      reactions: [],
      editedAt: null,
      isDeleted: false,
      createdAt: now,
    };

    emitToGroup(groupId, 'group:new', { groupId, message: formatted });

    res.status(201).json({ message: formatted });
  });

  // Recent WebRTC call logs for current user
  router.get('/calls/history', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const rows = db
      .prepare(
        `SELECT cl.*, uc.username AS caller_username, uc.avatar_url AS caller_avatar,
                ud.username AS callee_username, ud.avatar_url AS callee_avatar
         FROM call_logs cl
         JOIN users uc ON uc.id = cl.caller_id
         JOIN users ud ON ud.id = cl.callee_id
         WHERE cl.caller_id = ? OR cl.callee_id = ?
         ORDER BY cl.created_at DESC LIMIT 30`
      )
      .all(user.id, user.id) as Record<string, unknown>[];

    res.json({
      calls: rows.map((r) => ({
        id: String(r.id),
        callerId: String(r.caller_id),
        callerUsername: String(r.caller_username),
        calleeId: String(r.callee_id),
        calleeUsername: String(r.callee_username),
        callType: String(r.call_type),
        status: String(r.status),
        durationSec: Number(r.duration_sec ?? 0),
        createdAt: String(r.created_at),
      })),
    });
  });

  return router;
}

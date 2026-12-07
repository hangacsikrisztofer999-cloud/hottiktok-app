import crypto from 'node:crypto';
import { Router } from 'express';
import type { Response } from 'express';
import multer from 'multer';
import { awardUserProgress, db, getSetting, grantBadgeIfNew } from '../db.ts';
import {
  findBannedWordsInText,
  logAdminAction,
  optionalAuth,
  requireAuth,
  requireOwner,
} from '../security.ts';
import { uploadFile, deleteUpload } from '../storage.ts';
import type { AuthedRequest } from '../security.ts';

const STICKER_MIME = new Set(['image/png', 'image/webp', 'image/gif', 'image/jpeg']);

const stickerUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 4 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (STICKER_MIME.has(file.mimetype)) cb(null, true);
    else cb(new Error('Matrica csak PNG, WEBP, GIF vagy JPG lehet.'));
  },
});

const contestCoverUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 6 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (STICKER_MIME.has(file.mimetype)) cb(null, true);
    else cb(new Error('Csak JPG, PNG vagy WEBP borítókép tölthető fel.'));
  },
});

export function createStickerAndContestRouter(
  createNotification: (userId: string, actorId: string, type: string, entityId: string | null, message: string) => void
) {
  const router = Router();

  // ==================== #2 STICKERS & EMOJI STUDIO ====================
  router.get('/stickers', optionalAuth, (req: AuthedRequest, res: Response) => {
    const userId = req.authUser?.id ?? '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    const packs = db
      .prepare(
        `SELECT sp.*, u.username AS creator_username
         FROM sticker_packs sp
         LEFT JOIN users u ON u.id = sp.user_id
         WHERE sp.is_official = 1 OR sp.is_public = 1 OR sp.user_id = ?
         ORDER BY sp.is_official DESC, sp.created_at DESC`
      )
      .all(userId) as Record<string, unknown>[];

    const stickersRows = db
      .prepare(
        `SELECT s.*, sp.title AS pack_title, u.username AS creator_username,
                EXISTS(SELECT 1 FROM sticker_favorites sf WHERE sf.sticker_id = s.id AND sf.user_id = ?) AS is_favorite
         FROM stickers s
         JOIN sticker_packs sp ON sp.id = s.pack_id
         LEFT JOIN users u ON u.id = s.user_id
         WHERE s.is_removed = 0 AND (sp.is_official = 1 OR sp.is_public = 1 OR s.user_id = ?)
         ORDER BY s.is_official DESC, s.created_at DESC LIMIT 200`
      )
      .all(userId, userId) as Record<string, unknown>[];

    const filtered = q
      ? stickersRows.filter(
          (r) =>
            String(r.name).toLowerCase().includes(q) ||
            String(r.tags ?? '').toLowerCase().includes(q) ||
            String(r.pack_title ?? '').toLowerCase().includes(q)
        )
      : stickersRows;

    res.json({
      enabled: getSetting('feature_stickers_enabled') !== '0',
      packs: packs.map((p) => ({
        id: String(p.id),
        userId: String(p.user_id),
        creatorUsername: p.creator_username ? String(p.creator_username) : 'HóTikTok',
        title: String(p.title),
        description: String(p.description ?? ''),
        isOfficial: Number(p.is_official ?? 0) === 1,
        isPublic: Number(p.is_public ?? 1) === 1,
        createdAt: String(p.created_at),
      })),
      stickers: filtered.map((s) => ({
        id: String(s.id),
        packId: String(s.pack_id),
        packTitle: String(s.pack_title ?? ''),
        userId: String(s.user_id),
        creatorUsername: s.creator_username ? String(s.creator_username) : 'HóTikTok',
        name: String(s.name),
        imageUrl: String(s.image_url),
        tags: String(s.tags ?? ''),
        isOfficial: Number(s.is_official ?? 0) === 1,
        isFavorite: Number(s.is_favorite ?? 0) === 1,
        createdAt: String(s.created_at),
      })),
    });
  });

  router.post('/stickers/packs', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const title = typeof req.body.title === 'string' ? req.body.title.trim().slice(0, 60) : '';
    const description = typeof req.body.description === 'string' ? req.body.description.trim().slice(0, 200) : '';
    const isPublic = req.body.isPublic !== false ? 1 : 0;

    if (title.length < 2) {
      res.status(400).json({ error: 'Adj meg egy legalább 2 karakteres csomagnevet.' });
      return;
    }
    if (findBannedWordsInText(`${title} ${description}`).length > 0) {
      res.status(400).json({ error: 'A matricacsomag neve tiltott kifejezést tartalmaz.' });
      return;
    }

    const id = crypto.randomUUID();
    db.prepare(
      'INSERT INTO sticker_packs (id, user_id, title, description, is_official, is_public, created_at) VALUES (?, ?, ?, ?, 0, ?, ?)'
    ).run(id, user.id, title, description, isPublic, new Date().toISOString());

    res.status(201).json({ id, title, description, isPublic: isPublic === 1 });
  });

  router.post('/stickers', requireAuth, stickerUpload.single('image'), async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    if (getSetting('feature_stickers_enabled') === '0') {
      res.status(403).json({ error: 'A matricafeltöltés jelenleg szünetel.' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'Válassz ki vagy készíts el egy matrica képfájlt.' });
      return;
    }

    const imageUrl = await uploadFile(req.file.buffer, 'stickers', req.file.originalname, req.file.mimetype);
    const name = typeof req.body.name === 'string' ? req.body.name.trim().slice(0, 48) : '';
    const tags = typeof req.body.tags === 'string' ? req.body.tags.trim().slice(0, 120) : '';
    let packId = typeof req.body.packId === 'string' ? req.body.packId.trim() : '';

    if (name.length < 2) {
      void deleteUpload(imageUrl);
      res.status(400).json({ error: 'Adj meg nevet a matricának (min. 2 karakter).' });
      return;
    }
    if (findBannedWordsInText(`${name} ${tags}`).length > 0) {
      void deleteUpload(imageUrl);
      res.status(400).json({ error: 'A matrica adatai tiltott kifejezést tartalmaznak.' });
      return;
    }

    const now = new Date().toISOString();
    if (packId) {
      const ownedPack = db
        .prepare('SELECT id FROM sticker_packs WHERE id = ? AND (user_id = ? OR ? = 1)')
        .get(packId, user.id, user.role === 'owner' ? 1 : 0);
      if (!ownedPack) packId = '';
    }
    if (!packId) {
      const existingPersonal = db
        .prepare('SELECT id FROM sticker_packs WHERE user_id = ? ORDER BY created_at ASC LIMIT 1')
        .get(user.id) as { id: string } | undefined;
      if (existingPersonal) {
        packId = existingPersonal.id;
      } else {
        packId = crypto.randomUUID();
        db.prepare(
          'INSERT INTO sticker_packs (id, user_id, title, description, is_official, is_public, created_at) VALUES (?, ?, ?, ?, 0, 1, ?)'
        ).run(packId, user.id, `${user.username} matricái`, 'Saját készítésű HóTikTok matricacsomag', now);
      }
    }

    const isOfficial = user.role === 'owner' && req.body.isOfficial === 'true' ? 1 : 0;
    const id = crypto.randomUUID();
    db.prepare(
      'INSERT INTO stickers (id, pack_id, user_id, name, image_url, tags, is_official, is_removed, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)'
    ).run(id, packId, user.id, name, imageUrl, tags, isOfficial, now);

    awardUserProgress(user.id, 5, 10, 'Egyéni matrica létrehozása');
    res.status(201).json({ id, packId, name, imageUrl, tags });
  });

  router.post('/stickers/:id/favorite', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const stickerId = String(req.params.id);
    const existing = db
      .prepare('SELECT 1 FROM sticker_favorites WHERE user_id = ? AND sticker_id = ?')
      .get(user.id, stickerId);
    if (existing) {
      db.prepare('DELETE FROM sticker_favorites WHERE user_id = ? AND sticker_id = ?').run(user.id, stickerId);
      res.json({ isFavorite: false });
    } else {
      db.prepare('INSERT INTO sticker_favorites (user_id, sticker_id, created_at) VALUES (?, ?, ?)').run(
        user.id,
        stickerId,
        new Date().toISOString()
      );
      res.json({ isFavorite: true });
    }
  });

  router.delete('/stickers/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const stickerId = String(req.params.id);
    const st = db.prepare('SELECT user_id, image_url, is_official FROM stickers WHERE id = ?').get(stickerId) as
      | { user_id: string; image_url: string; is_official: number }
      | undefined;
    if (!st) {
      res.status(404).json({ error: 'A matrica nem található.' });
      return;
    }
    const isStaff = user.role === 'owner' || user.role === 'head_admin' || user.role === 'admin' || user.role === 'moderator';
    if (st.user_id !== user.id && !isStaff) {
      res.status(403).json({ error: 'Csak a saját matricádat törölheted.' });
      return;
    }
    if (st.is_official === 1 && user.role !== 'owner') {
      res.status(403).json({ error: 'Hivatalos matricát csak a Tulajdonos távolíthat el.' });
      return;
    }

    db.prepare('UPDATE stickers SET is_removed = 1 WHERE id = ?').run(stickerId);
    void deleteUpload(st.image_url);
    res.json({ ok: true });
  });

  // ==================== #15 WEEKLY CREATOR CONTEST (STRICTLY OWNER-MANAGED) ====================
  router.get('/contests', optionalAuth, (req: AuthedRequest, res: Response) => {
    const viewerId = req.authUser?.id ?? '';
    const contests = db
      .prepare('SELECT * FROM weekly_contests ORDER BY CASE WHEN status = \'active\' THEN 0 WHEN status = \'voting\' THEN 1 ELSE 2 END, created_at DESC LIMIT 30')
      .all() as Record<string, unknown>[];

    const enriched = contests.map((c) => {
      const cid = String(c.id);
      const entries = db
        .prepare(
          `SELECT e.*, u.username AS author_username, u.avatar_url AS author_avatar, v.video_url AS linked_video_url, v.thumbnail_url AS linked_thumb_url
           FROM contest_entries e
           JOIN users u ON u.id = e.user_id
           LEFT JOIN videos v ON v.id = e.video_id
           WHERE e.contest_id = ? AND e.is_removed = 0
           ORDER BY e.votes_count DESC, e.created_at ASC`
        )
        .all(cid) as Record<string, unknown>[];

      const myVoteRow = viewerId
        ? (db.prepare('SELECT entry_id FROM contest_votes WHERE contest_id = ? AND user_id = ?').get(cid, viewerId) as
            | { entry_id: string }
            | undefined)
        : undefined;

      const myEntriesCount = viewerId
        ? entries.filter((e) => String(e.user_id) === viewerId).length
        : 0;

      return {
        id: cid,
        title: String(c.title),
        theme: String(c.theme),
        description: String(c.description),
        rulesText: String(c.rules_text ?? ''),
        coverUrl: String(c.cover_url ?? ''),
        startAt: String(c.start_at),
        endAt: String(c.end_at),
        votingEndAt: String(c.voting_end_at),
        maxEntriesPerUser: Number(c.max_entries_per_user ?? 1),
        rewardCoins: Number(c.reward_coins ?? 150),
        rewardBadgeName: String(c.reward_badge_name ?? 'Heti Alkotó Bajnok'),
        status: String(c.status),
        winnerEntryId: c.winner_entry_id ? String(c.winner_entry_id) : null,
        winnerUserId: c.winner_user_id ? String(c.winner_user_id) : null,
        myVotedEntryId: myVoteRow?.entry_id ?? null,
        myEntriesCount,
        entries: entries.map((e) => ({
          id: String(e.id),
          userId: String(e.user_id),
          authorUsername: String(e.author_username),
          authorAvatar: String(e.author_avatar ?? ''),
          videoId: e.video_id ? String(e.video_id) : null,
          linkedVideoUrl: e.linked_video_url ? String(e.linked_video_url) : '',
          linkedThumbUrl: e.linked_thumb_url ? String(e.linked_thumb_url) : '',
          title: String(e.title),
          description: String(e.description ?? ''),
          mediaUrl: String(e.media_url ?? ''),
          votesCount: Number(e.votes_count ?? 0),
          createdAt: String(e.created_at),
        })),
        createdAt: String(c.created_at),
      };
    });

    res.json({
      enabled: getSetting('feature_weekly_contest_enabled') !== '0',
      contests: enriched,
    });
  });

  // OWNER ONLY: Create Contest
  router.post('/admin/contests', requireOwner, contestCoverUpload.single('cover'), async (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const coverUrl = req.file ? await uploadFile(req.file.buffer, 'community', req.file.originalname, req.file.mimetype) : '';
    const title = typeof req.body.title === 'string' ? req.body.title.trim().slice(0, 120) : '';
    const theme = typeof req.body.theme === 'string' ? req.body.theme.trim().slice(0, 80) : '';
    const description = typeof req.body.description === 'string' ? req.body.description.trim().slice(0, 1500) : '';
    const rulesText = typeof req.body.rulesText === 'string' ? req.body.rulesText.trim().slice(0, 2000) : '';
    const maxEntriesPerUser = Math.max(1, Math.min(5, Number(req.body.maxEntriesPerUser ?? 1)));
    const rewardCoins = Math.max(10, Math.min(5000, Number(req.body.rewardCoins ?? 150)));
    const rewardBadgeName =
      typeof req.body.rewardBadgeName === 'string' && req.body.rewardBadgeName.trim()
        ? req.body.rewardBadgeName.trim().slice(0, 50)
        : 'Heti Alkotó Bajnok';

    const now = new Date();
    const startAt = typeof req.body.startAt === 'string' && req.body.startAt.trim() ? req.body.startAt.trim() : now.toISOString();
    const endAt =
      typeof req.body.endAt === 'string' && req.body.endAt.trim()
        ? req.body.endAt.trim()
        : new Date(now.getTime() + 5 * 86400_000).toISOString();
    const votingEndAt =
      typeof req.body.votingEndAt === 'string' && req.body.votingEndAt.trim()
        ? req.body.votingEndAt.trim()
        : new Date(now.getTime() + 7 * 86400_000).toISOString();

    if (title.length < 3 || !theme) {
      if (coverUrl) void deleteUpload(coverUrl);
      res.status(400).json({ error: 'Add meg a heti verseny címét és témáját.' });
      return;
    }

    const id = crypto.randomUUID();
    const nowIso = now.toISOString();
    db.prepare(
      `INSERT INTO weekly_contests (
         id, title, theme, description, rules_text, cover_url, start_at, end_at, voting_end_at,
         max_entries_per_user, reward_coins, reward_badge_name, status, created_by, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`
    ).run(
      id,
      title,
      theme,
      description,
      rulesText,
      coverUrl,
      startAt,
      endAt,
      votingEndAt,
      maxEntriesPerUser,
      rewardCoins,
      rewardBadgeName,
      actor.id,
      nowIso,
      nowIso
    );

    logAdminAction(actor, 'CONTEST_CREATED', 'contest', id, `${title} (${rewardCoins} HóCoin)`);
    res.status(201).json({ id, coverUrl });
  });

  // OWNER ONLY: Edit or Close/Archive Contest
  router.put('/admin/contests/:id', requireOwner, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id);
    const existing = db.prepare('SELECT * FROM weekly_contests WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'A verseny nem található.' });
      return;
    }

    const title = typeof req.body.title === 'string' && req.body.title.trim() ? req.body.title.trim().slice(0, 120) : String(existing.title);
    const theme = typeof req.body.theme === 'string' && req.body.theme.trim() ? req.body.theme.trim().slice(0, 80) : String(existing.theme);
    const description = typeof req.body.description === 'string' ? req.body.description.trim().slice(0, 1500) : String(existing.description);
    const rulesText = typeof req.body.rulesText === 'string' ? req.body.rulesText.trim().slice(0, 2000) : String(existing.rules_text);
    const status = ['active', 'voting', 'archived'].includes(String(req.body.status)) ? String(req.body.status) : String(existing.status);
    const rewardCoins = Number.isFinite(Number(req.body.rewardCoins)) ? Number(req.body.rewardCoins) : Number(existing.reward_coins);

    db.prepare(
      'UPDATE weekly_contests SET title = ?, theme = ?, description = ?, rules_text = ?, status = ?, reward_coins = ?, updated_at = ? WHERE id = ?'
    ).run(title, theme, description, rulesText, status, rewardCoins, new Date().toISOString(), id);

    logAdminAction(actor, 'CONTEST_UPDATED', 'contest', id, `${title} (${status})`);
    res.json({ ok: true });
  });

  // OWNER ONLY: Delete Contest
  router.delete('/admin/contests/:id', requireOwner, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id);
    const existing = db.prepare('SELECT * FROM weekly_contests WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'A verseny nem található.' });
      return;
    }
    db.prepare('DELETE FROM contest_votes WHERE contest_id = ?').run(id);
    db.prepare('DELETE FROM contest_entries WHERE contest_id = ?').run(id);
    db.prepare('DELETE FROM weekly_contests WHERE id = ?').run(id);
    logAdminAction(actor, 'CONTEST_DELETED', 'contest', id, String(existing.title));
    res.json({ ok: true });
  });

  // OWNER ONLY: Announce Winner & Grant Rewards + Archive
  router.post('/admin/contests/:id/announce-winner', requireOwner, (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id);
    const contest = db.prepare('SELECT * FROM weekly_contests WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!contest) {
      res.status(404).json({ error: 'A verseny nem található.' });
      return;
    }

    const requestedEntryId = typeof req.body.entryId === 'string' ? req.body.entryId : '';
    const winnerEntry = (
      requestedEntryId
        ? db.prepare('SELECT * FROM contest_entries WHERE id = ? AND contest_id = ? AND is_removed = 0').get(requestedEntryId, id)
        : db.prepare('SELECT * FROM contest_entries WHERE contest_id = ? AND is_removed = 0 ORDER BY votes_count DESC, created_at ASC LIMIT 1').get(id)
    ) as Record<string, unknown> | undefined;

    if (!winnerEntry) {
      res.status(400).json({ error: 'Nincs érvényes pályamű a győztes kihirdetéséhez.' });
      return;
    }

    const winnerUserId = String(winnerEntry.user_id);
    const winnerEntryId = String(winnerEntry.id);
    const rewardCoins = Number(contest.reward_coins ?? 150);

    db.prepare("UPDATE weekly_contests SET winner_entry_id = ?, winner_user_id = ?, status = 'archived', updated_at = ? WHERE id = ?").run(
      winnerEntryId,
      winnerUserId,
      new Date().toISOString(),
      id
    );

    awardUserProgress(winnerUserId, rewardCoins, 100, `Heti Alkotói Verseny győzelem: ${String(contest.title)}`);
    grantBadgeIfNew(winnerUserId, 'rare_frost_legend');
    createNotification(
      winnerUserId,
      actor.id,
      'system',
      id,
      `Gratulálunk! Megnyerted a "${String(contest.title)}" heti alkotói versenyt (+${rewardCoins} HóCoin)!`
    );

    logAdminAction(actor, 'CONTEST_WINNER_ANNOUNCED', 'contest', id, `Győztes pályamű: ${String(winnerEntry.title)}`);
    res.json({ ok: true, winnerEntryId, winnerUserId });
  });

  // USER: Submit Contest Entry
  router.post('/contests/:id/entries', requireAuth, contestCoverUpload.single('media'), async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const contestId = String(req.params.id);
    const mediaUrl = req.file ? await uploadFile(req.file.buffer, 'community', req.file.originalname, req.file.mimetype) : '';

    const contest = db.prepare('SELECT * FROM weekly_contests WHERE id = ?').get(contestId) as Record<string, unknown> | undefined;
    if (!contest || String(contest.status) !== 'active') {
      if (mediaUrl) void deleteUpload(mediaUrl);
      res.status(400).json({ error: 'Ez a verseny jelenleg nem fogad új nevezéseket.' });
      return;
    }
    if (new Date(String(contest.end_at)).getTime() < Date.now()) {
      if (mediaUrl) void deleteUpload(mediaUrl);
      res.status(400).json({ error: 'A nevezési határidő már lejárt.' });
      return;
    }

    const existingCount = (
      db
        .prepare('SELECT COUNT(*) as c FROM contest_entries WHERE contest_id = ? AND user_id = ? AND is_removed = 0')
        .get(contestId, user.id) as { c: number }
    ).c;
    if (existingCount >= Number(contest.max_entries_per_user ?? 1)) {
      if (mediaUrl) void deleteUpload(mediaUrl);
      res.status(400).json({ error: `Ebben a versenyben legfeljebb ${contest.max_entries_per_user} pályaművel indulhatsz.` });
      return;
    }

    const title = typeof req.body.title === 'string' ? req.body.title.trim().slice(0, 100) : '';
    const description = typeof req.body.description === 'string' ? req.body.description.trim().slice(0, 600) : '';
    const videoId = typeof req.body.videoId === 'string' && req.body.videoId.trim() ? req.body.videoId.trim() : null;

    if (title.length < 3) {
      if (mediaUrl) void deleteUpload(mediaUrl);
      res.status(400).json({ error: 'Adj meg egy címet a nevezésednek (min. 3 karakter).' });
      return;
    }
    if (findBannedWordsInText(`${title} ${description}`).length > 0) {
      if (mediaUrl) void deleteUpload(mediaUrl);
      res.status(400).json({ error: 'A pályamű adatai tiltott kifejezést tartalmaznak.' });
      return;
    }

    const entryId = crypto.randomUUID();
    db.prepare(
      'INSERT INTO contest_entries (id, contest_id, user_id, video_id, title, description, media_url, votes_count, is_removed, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?)'
    ).run(entryId, contestId, user.id, videoId, title, description, mediaUrl, new Date().toISOString());

    awardUserProgress(user.id, 10, 20, `Versenynevezés: ${String(contest.title)}`);
    res.status(201).json({ id: entryId });
  });

  // USER: Vote in Contest (anti-fraud duplicate & self-vote check)
  router.post('/contests/:id/vote', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const contestId = String(req.params.id);
    const entryId = typeof req.body.entryId === 'string' ? req.body.entryId : '';

    const contest = db.prepare('SELECT * FROM weekly_contests WHERE id = ?').get(contestId) as Record<string, unknown> | undefined;
    if (!contest || String(contest.status) === 'archived') {
      res.status(400).json({ error: 'A szavazás ezen a versenyen már lezárult.' });
      return;
    }
    if (new Date(String(contest.voting_end_at)).getTime() < Date.now()) {
      res.status(400).json({ error: 'A szavazási időszak lejárt.' });
      return;
    }

    const entry = db
      .prepare('SELECT id, user_id FROM contest_entries WHERE id = ? AND contest_id = ? AND is_removed = 0')
      .get(entryId, contestId) as { id: string; user_id: string } | undefined;
    if (!entry) {
      res.status(404).json({ error: 'A pályamű nem található.' });
      return;
    }
    if (entry.user_id === user.id) {
      res.status(400).json({ error: 'A saját pályaművedre nem szavazhatsz.' });
      return;
    }

    const existingVote = db
      .prepare('SELECT entry_id FROM contest_votes WHERE contest_id = ? AND user_id = ?')
      .get(contestId, user.id) as { entry_id: string } | undefined;
    if (existingVote) {
      res.status(409).json({ error: 'Ebben a versenyben már leadtad a szavazatodat.' });
      return;
    }

    const ip = (typeof req.headers['x-forwarded-for'] === 'string' ? req.headers['x-forwarded-for'].split(',')[0] : req.ip) || '';
    db.exec('BEGIN TRANSACTION;');
    try {
      db.prepare('INSERT INTO contest_votes (contest_id, entry_id, user_id, ip_address, created_at) VALUES (?, ?, ?, ?, ?)').run(
        contestId,
        entryId,
        user.id,
        ip.slice(0, 80),
        new Date().toISOString()
      );
      db.prepare('UPDATE contest_entries SET votes_count = votes_count + 1 WHERE id = ?').run(entryId);
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      res.status(400).json({ error: err instanceof Error ? err.message : 'Szavazási hiba.' });
      return;
    }

    res.json({ ok: true, entryId });
  });

  return router;
}

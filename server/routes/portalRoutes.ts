import crypto from 'node:crypto';
import { Router } from 'express';
import type { Response } from 'express';
import multer from 'multer';
import {
  DEFAULT_MAINTENANCE_MESSAGE,
  awardUserProgress,
  communityMediaDir,
  db,
  getSetting,
  podcastMediaDir,
} from '../db.ts';
import {
  findBannedWordsInText,
  getEditorPortalPermissions,
  optionalAuth,
  requireAuth,
  safeUnlinkUpload,
} from '../security.ts';
import type { AuthedRequest } from '../security.ts';

const ALLOWED_AUDIO_MIME = new Set(['audio/mpeg', 'audio/mp3', 'audio/ogg', 'audio/wav', 'audio/webm', 'audio/mp4']);
const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

const portalMediaUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, file, cb) => {
      if (file.fieldname === 'audio') cb(null, podcastMediaDir);
      else cb(null, communityMediaDir);
    },
    filename: (_req, file, cb) => {
      if (file.fieldname === 'audio') {
        const ext = file.mimetype.includes('ogg')
          ? '.ogg'
          : file.mimetype.includes('wav')
            ? '.wav'
            : file.mimetype.includes('webm')
              ? '.webm'
              : '.mp3';
        cb(null, `${crypto.randomUUID()}${ext}`);
      } else {
        const ext = file.mimetype === 'image/png' ? '.png' : file.mimetype === 'image/webp' ? '.webp' : '.jpg';
        cb(null, `ptl_${crypto.randomUUID()}${ext}`);
      }
    },
  }),
  limits: { fileSize: 40 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.fieldname === 'audio') {
      if (ALLOWED_AUDIO_MIME.has(file.mimetype)) cb(null, true);
      else cb(new Error('Csak MP3, WAV, OGG vagy WEBM hangfájl tölthető fel.'));
      return;
    }
    if (ALLOWED_IMAGE_MIME.has(file.mimetype)) cb(null, true);
    else cb(new Error('Csak JPG, PNG, WEBP vagy GIF borítókép tölthető fel.'));
  },
});

export function createPortalRouter() {
  const router = Router();

  // Current user's Portal Editor permissions
  router.get('/portal/permissions', optionalAuth, (req: AuthedRequest, res: Response) => {
    if (!req.authUser) {
      res.json({
        can_edit_blog: false,
        can_edit_announcements: false,
        can_edit_podcast: false,
        can_edit_academy: false,
        can_edit_map: false,
        can_edit_archive: false,
      });
      return;
    }
    res.json(getEditorPortalPermissions(req.authUser.id, req.authUser.role));
  });

  // ==================== HÓBLOG (STRICTLY OWNER & AUTHORIZED EDITORS TO WRITE) ====================
  router.get('/blog', optionalAuth, (req: AuthedRequest, res: Response) => {
    const perms = req.authUser
      ? getEditorPortalPermissions(req.authUser.id, req.authUser.role)
      : null;
    const canSeeDrafts = Boolean(perms?.can_edit_blog);

    const rows = db
      .prepare(
        `SELECT b.*, u.username AS author_username, u.avatar_url AS author_avatar, u.role AS author_role
         FROM blog_posts b JOIN users u ON u.id = b.user_id
         WHERE u.is_banned = 0 ${canSeeDrafts ? '' : "AND COALESCE(b.status, 'published') = 'published'"}
         ORDER BY b.created_at DESC LIMIT 80`
      )
      .all() as Record<string, unknown>[];

    res.json({
      posts: rows.map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        authorUsername: String(r.author_username),
        authorAvatar: String(r.author_avatar ?? ''),
        authorRole: String(r.author_role ?? 'user'),
        title: String(r.title),
        summary: String(r.summary ?? ''),
        content: String(r.content),
        category: String(r.category),
        coverUrl: String(r.cover_url ?? ''),
        status: String(r.status ?? 'published'),
        updatedAt: r.updated_at ? String(r.updated_at) : null,
        createdAt: String(r.created_at),
      })),
    });
  });

  router.post('/blog', requireAuth, portalMediaUpload.single('cover'), (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const coverUrl = req.file ? `/uploads/community/${req.file.filename}` : '';
    const perms = getEditorPortalPermissions(user.id, user.role);
    if (!perms.can_edit_blog) {
      if (coverUrl) safeUnlinkUpload(coverUrl);
      res.status(403).json({
        error: 'HóBlog cikket kizárólag a Tulajdonos és a cikkírásra feljogosított Szerkesztők hozhatnak létre.',
      });
      return;
    }

    const title = typeof req.body.title === 'string' ? req.body.title.trim().slice(0, 140) : '';
    const summary = typeof req.body.summary === 'string' ? req.body.summary.trim().slice(0, 300) : '';
    const content = typeof req.body.content === 'string' ? req.body.content.trim().slice(0, 15000) : '';
    const category = typeof req.body.category === 'string' ? req.body.category.trim().slice(0, 40) : 'HóMagazin';
    const status = req.body.status === 'draft' ? 'draft' : 'published';

    if (title.length < 4 || content.length < 15) {
      if (coverUrl) safeUnlinkUpload(coverUrl);
      res.status(400).json({ error: 'Adj meg címet (min. 4 kar.) és cikktartalmat (min. 15 kar.).' });
      return;
    }
    if (findBannedWordsInText(`${title} ${summary} ${content}`).length > 0) {
      if (coverUrl) safeUnlinkUpload(coverUrl);
      res.status(400).json({ error: 'A blogbejegyzés tiltott kifejezést tartalmaz.' });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO blog_posts (id, user_id, title, summary, content, category, cover_url, status, updated_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, user.id, title, summary, content, category, coverUrl, status, now, now);

    awardUserProgress(user.id, 10, 20, 'HóBlog cikk készítése');
    res.status(201).json({ id, coverUrl, status });
  });

  router.put('/blog/:id', requireAuth, portalMediaUpload.single('cover'), (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const newCoverUrl = req.file ? `/uploads/community/${req.file.filename}` : null;
    const perms = getEditorPortalPermissions(user.id, user.role);
    if (!perms.can_edit_blog) {
      if (newCoverUrl) safeUnlinkUpload(newCoverUrl);
      res.status(403).json({ error: 'Nincs jogosultságod a HóBlog cikkek szerkesztéséhez.' });
      return;
    }

    const id = String(req.params.id);
    const existing = db.prepare('SELECT * FROM blog_posts WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      if (newCoverUrl) safeUnlinkUpload(newCoverUrl);
      res.status(404).json({ error: 'A blogcikk nem található.' });
      return;
    }
    if (user.role !== 'owner' && String(existing.user_id) !== user.id) {
      if (newCoverUrl) safeUnlinkUpload(newCoverUrl);
      res.status(403).json({ error: 'Csak a saját cikkedet szerkesztheted.' });
      return;
    }

    const title = typeof req.body.title === 'string' && req.body.title.trim() ? req.body.title.trim().slice(0, 140) : String(existing.title);
    const summary = typeof req.body.summary === 'string' ? req.body.summary.trim().slice(0, 300) : String(existing.summary ?? '');
    const content = typeof req.body.content === 'string' && req.body.content.trim() ? req.body.content.trim().slice(0, 15000) : String(existing.content);
    const category = typeof req.body.category === 'string' && req.body.category.trim() ? req.body.category.trim().slice(0, 40) : String(existing.category);
    const status = req.body.status === 'draft' ? 'draft' : req.body.status === 'published' ? 'published' : String(existing.status ?? 'published');
    const finalCover = newCoverUrl ?? String(existing.cover_url ?? '');
    if (newCoverUrl && existing.cover_url) safeUnlinkUpload(String(existing.cover_url));

    db.prepare(
      'UPDATE blog_posts SET title = ?, summary = ?, content = ?, category = ?, cover_url = ?, status = ?, updated_at = ? WHERE id = ?'
    ).run(title, summary, content, category, finalCover, status, new Date().toISOString(), id);

    res.json({ ok: true, coverUrl: finalCover, status });
  });

  router.delete('/blog/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const perms = getEditorPortalPermissions(user.id, user.role);
    const id = String(req.params.id);
    const existing = db.prepare('SELECT user_id, cover_url FROM blog_posts WHERE id = ?').get(id) as
      | { user_id: string; cover_url: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'A blogcikk nem található.' });
      return;
    }
    if (user.role !== 'owner' && (!perms.can_edit_blog || existing.user_id !== user.id)) {
      res.status(403).json({ error: 'Nincs jogosultságod a cikk törléséhez.' });
      return;
    }
    if (existing.cover_url) safeUnlinkUpload(existing.cover_url);
    db.prepare('DELETE FROM blog_posts WHERE id = ?').run(id);
    res.json({ ok: true });
  });

  // ==================== HÓPODCAST ====================
  router.get('/podcasts', (_req, res: Response) => {
    const rows = db
      .prepare(
        `SELECT p.*, u.username AS author_username, u.avatar_url AS author_avatar
         FROM podcasts p JOIN users u ON u.id = p.user_id
         WHERE u.is_banned = 0 ORDER BY p.created_at DESC LIMIT 50`
      )
      .all() as Record<string, unknown>[];

    res.json({
      podcasts: rows.map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        authorUsername: String(r.author_username),
        authorAvatar: String(r.author_avatar ?? ''),
        title: String(r.title),
        description: String(r.description),
        audioUrl: String(r.audio_url),
        coverUrl: String(r.cover_url ?? ''),
        category: String(r.category ?? 'Téli beszélgetés'),
        durationText: String(r.duration_text ?? ''),
        playsCount: Number(r.plays_count ?? 0),
        createdAt: String(r.created_at),
      })),
    });
  });

  router.post(
    '/podcasts',
    requireAuth,
    portalMediaUpload.fields([
      { name: 'audio', maxCount: 1 },
      { name: 'cover', maxCount: 1 },
    ]),
    (req: AuthedRequest, res: Response) => {
      const user = req.authUser!;
      const files = req.files as Record<string, Express.Multer.File[]> | undefined;
      const audioFile = files?.audio?.[0];
      const coverFile = files?.cover?.[0];
      const coverUrl = coverFile ? `/uploads/community/${coverFile.filename}` : '';

      if (!audioFile) {
        if (coverUrl) safeUnlinkUpload(coverUrl);
        res.status(400).json({ error: 'Válassz ki egy hangfájlt (MP3/WAV/OGG).' });
        return;
      }

      const audioUrl = `/uploads/podcasts/${audioFile.filename}`;
      const title = typeof req.body.title === 'string' ? req.body.title.trim().slice(0, 100) : '';
      const description = typeof req.body.description === 'string' ? req.body.description.trim().slice(0, 500) : '';
      const category = typeof req.body.category === 'string' && req.body.category.trim() ? req.body.category.trim().slice(0, 40) : 'Téli beszélgetés';
      const durationText = typeof req.body.durationText === 'string' ? req.body.durationText.trim().slice(0, 20) : '';

      if (title.length < 3) {
        safeUnlinkUpload(audioUrl);
        if (coverUrl) safeUnlinkUpload(coverUrl);
        res.status(400).json({ error: 'Add meg a podcast epizód címét.' });
        return;
      }
      if (findBannedWordsInText(`${title} ${description}`).length > 0) {
        safeUnlinkUpload(audioUrl);
        if (coverUrl) safeUnlinkUpload(coverUrl);
        res.status(400).json({ error: 'A podcast adatai tiltott kifejezést tartalmaznak.' });
        return;
      }

      const id = crypto.randomUUID();
      db.prepare(
        'INSERT INTO podcasts (id, user_id, title, description, audio_url, cover_url, category, duration_text, plays_count, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)'
      ).run(id, user.id, title, description, audioUrl, coverUrl, category, durationText, new Date().toISOString());

      awardUserProgress(user.id, 15, 25, 'HóPodcast epizód feltöltése');
      res.status(201).json({ id, audioUrl, coverUrl });
    }
  );

  router.post('/podcasts/:id/play', (req, res: Response) => {
    db.prepare('UPDATE podcasts SET plays_count = plays_count + 1 WHERE id = ?').run(String(req.params.id));
    res.json({ ok: true });
  });

  // ==================== HÓTÉRKÉP (VIRTUÁLIS KÖZÖSSÉGI ZÓNÁK & HELYSZÍNEK — VALÓS GPS NÉLKÜL) ====================
  router.get('/places', (_req, res: Response) => {
    const rows = db
      .prepare(
        `SELECT cp.*, u.username AS author_username
         FROM community_places cp JOIN users u ON u.id = cp.user_id
         WHERE u.is_banned = 0 ORDER BY cp.is_featured DESC, cp.created_at DESC LIMIT 80`
      )
      .all() as Record<string, unknown>[];

    res.json({
      places: rows.map((r) => ({
        id: String(r.id),
        authorUsername: String(r.author_username),
        name: String(r.name),
        city: String(r.city),
        description: String(r.description),
        category: String(r.category),
        zone: String(r.zone ?? 'Főterület'),
        icon: String(r.icon ?? 'sparkles'),
        isFeatured: Number(r.is_featured ?? 0) === 1,
        createdAt: String(r.created_at),
      })),
    });
  });

  router.post('/places', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const name = typeof req.body.name === 'string' ? req.body.name.trim().slice(0, 80) : '';
    const city = typeof req.body.city === 'string' ? req.body.city.trim().slice(0, 60) : 'HóTikTok Zóna';
    const description = typeof req.body.description === 'string' ? req.body.description.trim().slice(0, 300) : '';
    const category = typeof req.body.category === 'string' ? req.body.category.trim().slice(0, 40) : 'Téli találkozóhely';
    const zone = typeof req.body.zone === 'string' ? req.body.zone.trim().slice(0, 40) : 'Főterület';
    const icon = typeof req.body.icon === 'string' ? req.body.icon.trim().slice(0, 30) : 'sparkles';

    if (!name) {
      res.status(400).json({ error: 'Add meg a virtuális helyszín vagy találkozópont nevét.' });
      return;
    }
    if (findBannedWordsInText(`${name} ${city} ${description}`).length > 0) {
      res.status(400).json({ error: 'A helyszín adatai tiltott kifejezést tartalmaznak.' });
      return;
    }

    const isFeatured = user.role === 'owner' && req.body.isFeatured === true ? 1 : 0;
    const id = crypto.randomUUID();
    db.prepare(
      'INSERT INTO community_places (id, user_id, name, city, description, category, zone, icon, is_featured, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, user.id, name, city, description, category, zone, icon, isFeatured, new Date().toISOString());
    awardUserProgress(user.id, 5, 10, 'HóTérkép virtuális helyszín megosztása');
    res.status(201).json({ id });
  });

  // ==================== HÓAKADÉMIA ====================
  router.get('/academy', optionalAuth, (req: AuthedRequest, res: Response) => {
    const viewerId = req.authUser?.id ?? '';
    const rows = db
      .prepare(
        `SELECT l.*, u.username AS author_username,
          EXISTS(SELECT 1 FROM academy_progress ap WHERE ap.lesson_id = l.id AND ap.user_id = ?) AS completed
         FROM academy_lessons l JOIN users u ON u.id = l.user_id
         ORDER BY l.created_at DESC LIMIT 60`
      )
      .all(viewerId) as Record<string, unknown>[];

    res.json({
      lessons: rows.map((r) => ({
        id: String(r.id),
        authorUsername: String(r.author_username),
        title: String(r.title),
        summary: String(r.summary),
        content: String(r.content),
        level: String(r.level),
        category: String(r.category ?? 'Alkotói útmutató'),
        status: String(r.status ?? 'published'),
        completed: Number(r.completed ?? 0) === 1,
        createdAt: String(r.created_at),
      })),
    });
  });

  router.post('/academy', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const title = typeof req.body.title === 'string' ? req.body.title.trim().slice(0, 100) : '';
    const summary = typeof req.body.summary === 'string' ? req.body.summary.trim().slice(0, 240) : '';
    const content = typeof req.body.content === 'string' ? req.body.content.trim().slice(0, 5000) : '';
    const level = typeof req.body.level === 'string' ? req.body.level.trim().slice(0, 30) : 'Kezdő';
    const category = typeof req.body.category === 'string' && req.body.category.trim() ? req.body.category.trim().slice(0, 40) : 'Alkotói útmutató';

    if (title.length < 4 || content.length < 20) {
      res.status(400).json({ error: 'Adj meg leckecímet és részletes útmutatót.' });
      return;
    }
    if (findBannedWordsInText(`${title} ${summary} ${content}`).length > 0) {
      res.status(400).json({ error: 'A tananyag tiltott kifejezést tartalmaz.' });
      return;
    }

    const id = crypto.randomUUID();
    db.prepare(
      "INSERT INTO academy_lessons (id, user_id, title, summary, content, level, category, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'published', ?)"
    ).run(id, user.id, title, summary, content, level, category, new Date().toISOString());
    awardUserProgress(user.id, 10, 20, 'HóAkadémia tananyag megosztása');
    res.status(201).json({ id });
  });

  router.post('/academy/:id/complete', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const lessonId = String(req.params.id);
    const existing = db
      .prepare('SELECT 1 FROM academy_progress WHERE user_id = ? AND lesson_id = ?')
      .get(user.id, lessonId);
    if (!existing) {
      db.prepare('INSERT INTO academy_progress (user_id, lesson_id, completed_at) VALUES (?, ?, ?)').run(
        user.id,
        lessonId,
        new Date().toISOString()
      );
      awardUserProgress(user.id, 5, 10, 'HóAkadémia lecke teljesítése');
    }
    res.json({ ok: true });
  });

  // ==================== HÓARCHÍVUM (NON-DESTRUCTIVE ARCHIVE) ====================
  router.get('/archive', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const videos = db
      .prepare('SELECT id, description, thumbnail_url, video_url, views_count, created_at FROM videos WHERE user_id = ? AND is_removed = 0 ORDER BY created_at DESC LIMIT 40')
      .all(user.id) as Record<string, unknown>[];
    const posts = db
      .prepare('SELECT id, content, media_url, created_at FROM wall_posts WHERE user_id = ? ORDER BY created_at DESC LIMIT 40')
      .all(user.id) as Record<string, unknown>[];
    const ornaments = db
      .prepare('SELECT id, kind, message, created_at FROM tree_ornaments WHERE user_id = ? ORDER BY created_at DESC LIMIT 30')
      .all(user.id) as Record<string, unknown>[];
    const snowflakes = db
      .prepare(
        `SELECT sc.id, sc.name, sc.rarity, sc.color, us.earned_at
         FROM user_snowflakes us JOIN snowflakes_catalog sc ON sc.id = us.snowflake_id
         WHERE us.user_id = ? ORDER BY us.earned_at DESC`
      )
      .all(user.id) as Record<string, unknown>[];
    const contestEntries = db
      .prepare(
        `SELECT ce.id, ce.title, ce.votes_count, ce.created_at, wc.title AS contest_title
         FROM contest_entries ce JOIN weekly_contests wc ON wc.id = ce.contest_id
         WHERE ce.user_id = ? AND ce.is_removed = 0 ORDER BY ce.created_at DESC LIMIT 20`
      )
      .all(user.id) as Record<string, unknown>[];

    res.json({
      videos: videos.map((v) => ({
        id: String(v.id),
        description: String(v.description ?? ''),
        thumbnailUrl: String(v.thumbnail_url ?? ''),
        videoUrl: String(v.video_url),
        viewsCount: Number(v.views_count ?? 0),
        createdAt: String(v.created_at),
      })),
      posts: posts.map((p) => ({
        id: String(p.id),
        content: String(p.content),
        mediaUrl: String(p.media_url ?? ''),
        createdAt: String(p.created_at),
      })),
      ornaments: ornaments.map((o) => ({
        id: String(o.id),
        kind: String(o.kind),
        message: String(o.message ?? ''),
        createdAt: String(o.created_at),
      })),
      snowflakes: snowflakes.map((s) => ({
        id: String(s.id),
        name: String(s.name),
        rarity: String(s.rarity),
        color: String(s.color),
        earnedAt: String(s.earned_at),
      })),
      contestEntries: contestEntries.map((c) => ({
        id: String(c.id),
        title: String(c.title),
        contestTitle: String(c.contest_title),
        votesCount: Number(c.votes_count ?? 0),
        createdAt: String(c.created_at),
      })),
    });
  });

  // ==================== HÓÉLŐ (TERVEZETT ÉLŐ KÖZVETÍTÉS) ====================
  router.get('/live', (_req, res: Response) => {
    const rows = db
      .prepare(
        `SELECT l.*, u.username AS author_username, u.avatar_url AS author_avatar
         FROM live_streams l JOIN users u ON u.id = l.user_id
         WHERE u.is_banned = 0 ORDER BY l.created_at DESC LIMIT 30`
      )
      .all() as Record<string, unknown>[];

    res.json({
      streams: rows.map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        authorUsername: String(r.author_username),
        authorAvatar: String(r.author_avatar ?? ''),
        title: String(r.title),
        scheduledFor: String(r.scheduled_for),
        status: String(r.status),
        createdAt: String(r.created_at),
      })),
    });
  });

  router.post('/live', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const title = typeof req.body.title === 'string' ? req.body.title.trim().slice(0, 100) : '';
    const scheduledFor = typeof req.body.scheduledFor === 'string' ? req.body.scheduledFor.trim() : '';
    const status = req.body.status === 'élő' ? 'élő' : 'tervezett';

    if (!title || !scheduledFor) {
      res.status(400).json({ error: 'Add meg az élő közvetítés címét és időpontját.' });
      return;
    }
    if (findBannedWordsInText(title).length > 0) {
      res.status(400).json({ error: 'A közvetítés címe tiltott kifejezést tartalmaz.' });
      return;
    }

    const id = crypto.randomUUID();
    db.prepare(
      'INSERT INTO live_streams (id, user_id, title, scheduled_for, status, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(id, user.id, title, scheduledFor, status, new Date().toISOString());
    res.status(201).json({ id });
  });

  // ==================== HÓKÖZLEMÉNYEK & KARBANTARTÁS ====================
  router.get('/announcements', optionalAuth, (req: AuthedRequest, res: Response) => {
    const nowIso = new Date().toISOString();
    const kindFilter = typeof req.query.kind === 'string' ? req.query.kind.trim() : '';
    const onlyFeatured = req.query.featured === '1';
    const includeAll =
      req.query.includeAll === '1' &&
      Boolean(req.authUser && ['owner', 'head_admin', 'admin', 'moderator'].includes(req.authUser.role));

    const where: string[] = [];
    const params: string[] = [];
    if (!includeAll) {
      where.push("(a.starts_at IS NULL OR a.starts_at = '' OR a.starts_at <= ?)");
      where.push("(a.expires_at IS NULL OR a.expires_at = '' OR a.expires_at > ?)");
      params.push(nowIso, nowIso);
    }
    if (kindFilter && kindFilter !== 'all') {
      where.push('a.kind = ?');
      params.push(kindFilter);
    }
    if (onlyFeatured) {
      where.push('a.is_featured = 1');
    }

    const sql = `SELECT a.*, u.username AS author_username
      FROM announcements a JOIN users u ON u.id = a.author_id
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY a.is_featured DESC, a.created_at DESC LIMIT 60`;

    const rows = db.prepare(sql).all(...params) as Record<string, unknown>[];

    const maintenanceMode = getSetting('maintenance_mode') === '1';
    const maintenanceMessage = getSetting('maintenance_message') || DEFAULT_MAINTENANCE_MESSAGE;

    res.json({
      maintenanceMode,
      maintenanceMessage,
      announcements: rows.map((r) => ({
        id: String(r.id),
        authorUsername: String(r.author_username),
        title: String(r.title),
        body: String(r.body),
        kind: String(r.kind),
        imageUrl: String(r.image_url ?? ''),
        isFeatured: Number(r.is_featured ?? 0) === 1,
        startsAt: r.starts_at ? String(r.starts_at) : null,
        expiresAt: r.expires_at ? String(r.expires_at) : null,
        updatedAt: r.updated_at ? String(r.updated_at) : null,
        createdAt: String(r.created_at),
      })),
    });
  });

  // ==================== HÓTÁMOGATÁS & HIBABEJELENTÉS (USER SEES ONLY OWN TICKETS) ====================
  router.get('/support', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const rows = db
      .prepare('SELECT * FROM support_tickets WHERE user_id = ? ORDER BY created_at DESC LIMIT 40')
      .all(user.id) as Record<string, unknown>[];

    res.json({
      tickets: rows.map((r) => ({
        id: String(r.id),
        kind: String(r.kind),
        subject: String(r.subject),
        message: String(r.message),
        status: String(r.status),
        adminReply: String(r.admin_reply ?? ''),
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      })),
    });
  });

  router.post('/support', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const kind = req.body.kind === 'bug' ? 'bug' : req.body.kind === 'safety' ? 'safety' : 'support';
    const subject = typeof req.body.subject === 'string' ? req.body.subject.trim().slice(0, 120) : '';
    const message = typeof req.body.message === 'string' ? req.body.message.trim().slice(0, 1500) : '';

    if (subject.length < 3 || message.length < 8) {
      res.status(400).json({ error: 'Add meg a tárgyat és a részletes leírást.' });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO support_tickets (id, user_id, kind, subject, message, status, admin_reply, created_at, updated_at, priority) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      id,
      user.id,
      kind,
      subject,
      message,
      'open',
      '',
      now,
      now,
      user.is_premium === 1 && (!user.premium_until || new Date(String(user.premium_until)).getTime() > Date.now())
        ? 'high'
        : 'normal'
    );

    res.status(201).json({ id });
  });

  return router;
}

import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import {
  DEFAULT_MAINTENANCE_MESSAGE,
  avatarsDir,
  awardUserProgress,
  communityMediaDir,
  coversDir,
  db,
  dbMode,
  getRankForPoints,
  getSetting,
  getUserDisplayedBadges,
  grantBadgeIfNew,
  grantSnowflakeIfNew,
  setSetting,
  thumbnailsDir,
  uploadsRoot,
  videosDir,
} from './server/db.ts';
import {
  checkLockout,
  clearFailedAttempts,
  createSession,
  DEFAULT_ADMIN_PERMISSIONS,
  DEFAULT_HEAD_ADMIN_PERMISSIONS,
  DEFAULT_HELPER_MODERATOR_PERMISSIONS,
  DEFAULT_MODERATOR_PERMISSIONS,
  findBannedWordsInText,
  generateNumericCode,
  generateTotpSecret,
  hashPassword,
  hashToken,
  isStaffRole,
  isUserOnline,
  logAdminAction,
  normalizeRole,
  optionalAuth,
  recordFailedAttempt,
  recordLoginLog,
  recordSecurityEvent,
  recordSystemError,
  recordTelemetryEvent,
  requireAuth,
  requirePermission,
  requireStaff,
  safeEqualString,
  syncUserRoleRow,
  verifyPassword,
  verifyTotpCode,
} from './server/security.ts';
import type { AuthedRequest } from './server/security.ts';
import { sendWebPushToUser } from './server/push.ts';
import { broadcastAll, initWebSocketServer, isUserSocketOnline } from './server/ws.ts';
import { createMessengerRouter } from './server/routes/messengerRoutes.ts';
import { createCommunityRouter } from './server/routes/communityRoutes.ts';
import { createEconomyRouter } from './server/routes/economyRoutes.ts';
import { createLiveRouter } from './server/routes/liveRoutes.ts';
import { createPortalRouter } from './server/routes/portalRoutes.ts';
import { createOwnerRouter } from './server/routes/ownerRoutes.ts';
import { createPaymentRouter } from './server/routes/paymentRoutes.ts';
import { createWorldRouter } from './server/routes/worldRoutes.ts';
import { createRoomsAndCreatorRouter } from './server/routes/roomsAndCreatorRoutes.ts';
import { createStudioRouter } from './server/routes/studioRoutes.ts';
import { createGovernanceRouter } from './server/routes/governanceRoutes.ts';
import { createModerationRouter, evaluateAutoModText } from './server/routes/moderationRoutes.ts';
import { createModeratorRouter } from './server/routes/moderatorRoutes.ts';
import { createStickerAndContestRouter } from './server/routes/stickerAndContestRoutes.ts';
import { uploadFile, deleteUpload } from './server/storage.ts';
import { startOwnerSite } from './server/ownerSite.ts';
import {
  createPreviewToken,
  discardDraft,
  getDraftConfig,
  getLiveConfig,
  isValidPreviewToken,
  listVersions,
  normalizeConfig,
  publishDraft,
  restoreVersion,
  saveDraft,
  THEME_PRESETS,
} from './server/siteConfig.ts';

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';

const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const ALLOWED_VIDEO_MIME = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/ogg',
  'video/x-m4v',
]);

function extFromMime(mime: string): string {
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
    case 'video/x-m4v':
      return '.mp4';
    case 'video/webm':
      return '.webm';
    case 'video/quicktime':
      return '.mov';
    case 'video/ogg':
      return '.ogv';
    default:
      return '';
  }
}

const profileUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 6 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_IMAGE_MIME.has(file.mimetype)) cb(null, true);
    else cb(new Error('Csak JPG, PNG, WEBP vagy GIF kép tölthető fel.'));
  },
});

const mediaUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.fieldname === 'thumbnail') {
      if (ALLOWED_IMAGE_MIME.has(file.mimetype)) return cb(null, true);
      return cb(new Error('A borítókép csak JPG, PNG vagy WEBP formátumú lehet.'));
    }
    if (file.fieldname === 'video') {
      if (ALLOWED_VIDEO_MIME.has(file.mimetype)) return cb(null, true);
      return cb(new Error('Csak MP4, WEBM, MOV vagy OGG videófájl tölthető fel.'));
    }
    return cb(new Error('Ismeretlen feltöltési mező.'));
  },
});

const announcementImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_IMAGE_MIME.has(file.mimetype)) cb(null, true);
    else cb(new Error('Csak JPG, PNG, WEBP vagy GIF kép csatolható.'));
  },
});

function sanitizeUser(row: Record<string, unknown>) {
  const id = String(row.id);
  const points = Number(row.hopoints ?? 10);
  const premiumUntil = row.premium_until ? String(row.premium_until) : null;
  const isPremiumActive =
    Number(row.is_premium ?? 0) === 1 && (!premiumUntil || new Date(premiumUntil).getTime() > Date.now());
  return {
    id,
    username: String(row.username),
    email: String(row.email),
    bio: String(row.bio ?? ''),
    avatarUrl: String(row.avatar_url ?? ''),
    coverUrl: String(row.cover_url ?? ''),
    role: normalizeRole(row.role),
    emailVerified: Number(row.email_verified) === 1,
    termsAcceptedAt: String(row.terms_accepted_at),
    isBanned: Number(row.is_banned) === 1,
    banUntil: row.ban_until ? String(row.ban_until) : null,
    isLocked: Number(row.is_locked ?? 0) === 1,
    lockReason: String(row.lock_reason ?? ''),
    isVerifiedCreator: Number(row.is_verified_creator ?? 0) === 1,
    isPremium: isPremiumActive,
    premiumPlan: isPremiumActive && row.premium_plan ? String(row.premium_plan) : null,
    premiumUntil,
    warningsCount: Number(row.warnings_count ?? 0),
    hocoins: Number(row.hocoins ?? 50),
    hopoints: points,
    equippedFrame: String(row.equipped_frame ?? 'none'),
    profileBg: String(row.profile_bg ?? 'default'),
    videoFrame: String(row.video_frame ?? 'none'),
    snowProfileTheme: String(row.snow_profile_theme ?? 'classic'),
    badges: getUserDisplayedBadges(id),
    rank: getRankForPoints(points),
    showOnlineStatus: Number(row.show_online_status ?? 1) === 1,
    allowDms: Number(row.allow_dms ?? 1) === 1,
    privateProfile: Number(row.private_profile ?? 0) === 1,
    profileVisibility: String(row.profile_visibility ?? 'public'),
    videosVisibility: String(row.videos_visibility ?? 'public'),
    whoCanDm: String(row.who_can_dm ?? 'everyone'),
    whoCanFriend: String(row.who_can_friend ?? 'everyone'),
    whoVisitsRoom: String(row.who_visits_room ?? 'friends'),
    whoVisitsWorld: String(row.who_visits_world ?? 'friends'),
    discoverableInFriends: Number(row.discoverable_in_friends ?? 1) === 1,
    interests: (() => {
      try {
        return JSON.parse(String(row.interests_json || '[]'));
      } catch {
        return [];
      }
    })(),
    createdAt: String(row.created_at),
  };
}

function isBlockedBetween(userA: string, userB: string): boolean {
  const row = db
    .prepare(
      'SELECT 1 FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?) LIMIT 1'
    )
    .get(userA, userB, userB, userA);
  return Boolean(row);
}

function mapNotificationTypeToPrefColumn(type: string): string | null {
  switch (type) {
    case 'follow':
      return 'followers';
    case 'message':
    case 'dm':
      return 'messages';
    case 'comment':
    case 'reply':
    case 'comment_like':
    case 'video_reply':
      return 'comments';
    case 'gift':
      return 'gifts';
    case 'payment':
    case 'coin':
      return 'payments';
    case 'system':
    case 'news':
      return 'announcements';
    default:
      return null;
  }
}

function createNotification(
  userId: string,
  actorId: string,
  type: string,
  entityId: string | null,
  message: string
): void {
  if (!userId) return;
  // Allow self-notifications for payment/system receipts, skip social self-pings
  if (userId === actorId && !['payment', 'coin', 'system'].includes(type)) return;
  if (userId !== actorId && isBlockedBetween(userId, actorId)) return;

  const prefRow = db.prepare('SELECT * FROM notification_preferences WHERE user_id = ?').get(userId) as
    | Record<string, unknown>
    | undefined;
  const prefCol = mapNotificationTypeToPrefColumn(type);
  if (prefRow && prefCol && Number(prefRow[prefCol] ?? 1) === 0) {
    return;
  }

  db.prepare(
    'INSERT INTO notifications (id, user_id, actor_id, type, entity_id, message, is_read, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)'
  ).run(crypto.randomUUID(), userId, actorId, type, entityId, message, new Date().toISOString());

  if (!prefRow || Number(prefRow.push_enabled ?? 1) === 1) {
    sendWebPushToUser(userId, {
      title: 'HóTikTok',
      body: message,
      url: '/',
      tag: `hotiktok-${type}`,
    });
  }
}

function parseHashtags(raw: string): string[] {
  const cleaned = raw
    .split(/[\s,]+/)
    .map((t) => t.trim().replace(/^#+/, '').toLowerCase())
    .filter((t) => t.length >= 2 && t.length <= 32 && /^[a-z0-9áéíóöőúüű_]+$/i.test(t));
  return Array.from(new Set(cleaned)).slice(0, 10);
}

function extractHashtagsFromText(text: string): string[] {
  const matches = text.match(/#[a-zA-Z0-9áéíóöőúüűÁÉÍÓÖŐÚÜŰ_]{2,32}/g) ?? [];
  return Array.from(new Set(matches.map((m) => m.slice(1).toLowerCase()))).slice(0, 10);
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || 'unknown';
}

function formatVideoRow(row: Record<string, unknown>) {
  let hashtags: string[] = [];
  try {
    hashtags = JSON.parse(String(row.hashtags || '[]'));
  } catch {
    hashtags = [];
  }
  const userId = String(row.user_id);
  return {
    id: String(row.id),
    userId,
    authorUsername: String(row.author_username),
    authorAvatar: String(row.author_avatar ?? ''),
    authorFrame: String(row.author_frame ?? 'none'),
    authorRole: normalizeRole(row.author_role),
    authorVideoFrame: String(row.author_video_frame ?? 'none'),
    authorBadges: getUserDisplayedBadges(userId),
    videoUrl: String(row.video_url),
    thumbnailUrl: String(row.thumbnail_url ?? ''),
    description: String(row.description ?? ''),
    hashtags,
    category: String(row.category ?? 'Egyéb'),
    viewsCount: Number(row.views_count ?? 0),
    likesCount: Number(row.likes_count ?? 0),
    commentsCount: Number(row.comments_count ?? 0),
    isLikedByMe: Number(row.is_liked_by_me ?? 0) === 1,
    isBookmarkedByMe: Number(row.is_bookmarked_by_me ?? 0) === 1,
    isFollowingAuthor: Number(row.is_following_author ?? 0) === 1,
    replyToCommentId: row.reply_to_comment_id ? String(row.reply_to_comment_id) : null,
    replyToVideoId: row.reply_to_video_id ? String(row.reply_to_video_id) : null,
    replyToCommentText: row.reply_to_comment_text ? String(row.reply_to_comment_text) : null,
    replyToUsername: row.reply_to_username ? String(row.reply_to_username) : null,
    parentVideoId: row.parent_video_id ? String(row.parent_video_id) : null,
    chainRootId: row.chain_root_id ? String(row.chain_root_id) : null,
    featuredUntil: row.featured_until ? String(row.featured_until) : null,
    isFeatured: Boolean(row.featured_until && new Date(String(row.featured_until)).getTime() > Date.now()),
    createdAt: String(row.created_at),
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  app.use(
    express.json({
      limit: '2mb',
      verify: (req, _res, buf) => {
        (req as Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );
  app.use(express.urlencoded({ extended: true }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  });

  // Real API request latency & error telemetry
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const start = Date.now();
    res.on('finish', () => {
      const durationMs = Date.now() - start;
      const routePath = req.path.slice(0, 140);
      if (routePath.startsWith('/owner/monitor')) return;
      if (durationMs > 400) {
        console.warn(`[slow-request] ${req.method} ${routePath} ${durationMs}ms`);
      }
      recordTelemetryEvent({
        kind: res.statusCode >= 500 ? 'error' : routePath.includes('upload') || routePath === '/videos' ? 'upload' : 'request',
        route: `${req.method} ${routePath}`,
        statusCode: res.statusCode,
        durationMs,
        message: res.statusCode >= 500 ? `HTTP ${res.statusCode}` : '',
        userId: (req as AuthedRequest).authUser?.id ?? null,
      });
    });
    next();
  });

  app.use(
    '/uploads',
    express.static(uploadsRoot, {
      fallthrough: false,
      maxAge: '7d',
    })
  );

  // ==================== HEALTH CHECK (hoszting platformokhoz, pl. Render/Fly/Docker) ====================
  app.get('/api/health', (_req: Request, res: Response) => {
    try {
      db.prepare('SELECT 1').get();
      res.json({
        ok: true,
        app: 'HóTikTok',
        dbMode,
        uptimeSeconds: Math.round(process.uptime()),
        now: new Date().toISOString(),
      });
    } catch (err) {
      res.status(503).json({ ok: false, error: err instanceof Error ? err.message : 'Adatbázis hiba' });
    }
  });

  // ==================== TULAJDONOSI OLDAL: KONFIGURÁCIÓ, VERZIÓK, ELŐNÉZET ====================
  const requireOwner = (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.authUser) {
      res.status(401).json({ error: 'A művelethez tulajdonosi bejelentkezés szükséges.' });
      return;
    }
    if (req.authUser.role !== 'owner') {
      res.status(403).json({ error: 'Ez a felület kizárólag a HóTikTok tulajdonosának érhető el.' });
      return;
    }
    next();
  };

  // Nyilvános: az éppen közzétett megjelenés
  app.get('/api/site-config', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ config: getLiveConfig() });
  });

  // Előnézet a közzététel előtt (rövid életű tokenhez kötve)
  app.get('/api/site-config/preview', (req: Request, res: Response) => {
    const token = typeof req.query.t === 'string' ? req.query.t : '';
    if (!token || !isValidPreviewToken(token)) {
      res.status(403).json({ error: 'Az előnézeti hivatkozás lejárt vagy érvénytelen.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ config: getDraftConfig(), preview: true });
  });

  app.get('/api/owner/site-config', requireAuth, requireOwner, (_req: AuthedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ live: getLiveConfig(), draft: getDraftConfig(), versions: listVersions() });
  });

  app.put('/api/owner/site-config', requireAuth, requireOwner, (req: AuthedRequest, res: Response) => {
    const draft = saveDraft(req.body?.config ?? req.body);
    res.json({ ok: true, draft });
  });

  app.post('/api/owner/site-config/publish', requireAuth, requireOwner, (req: AuthedRequest, res: Response) => {
    const label = typeof req.body?.label === 'string' ? req.body.label : 'Közzététel';
    const result = publishDraft(req.authUser!.username, label);
    broadcastAll('platform:updated', { ts: Date.now() });
    res.json({ ok: true, config: result.config, version: result.version });
  });

  app.post('/api/owner/site-config/discard', requireAuth, requireOwner, (_req: AuthedRequest, res: Response) => {
    const result = discardDraft();
    broadcastAll('platform:updated', { ts: Date.now() });
    res.json({ ok: true, draft: result });
  });

  app.post('/api/owner/site-config/restore', requireAuth, requireOwner, (req: AuthedRequest, res: Response) => {
    const versionId = typeof req.body?.versionId === 'string' ? req.body.versionId : '';
    const restored = restoreVersion(versionId);
    if (!restored) {
      res.status(404).json({ error: 'A kiválasztott verzió nem található.' });
      return;
    }
    broadcastAll('platform:updated', { ts: Date.now() });
    res.json({ ok: true, draft: restored });
  });

  app.post('/api/owner/site-config/preview-token', requireAuth, requireOwner, (req: AuthedRequest, res: Response) => {
    res.json({ token: createPreviewToken(req.authUser!.id), expiresInSeconds: 900 });
  });

  // Téma-preset alkalmazása (csak a piszkozatot frissíti)
  app.post('/api/owner/site-config/theme-preset', requireAuth, requireOwner, (req: AuthedRequest, res: Response) => {
    const presetId = typeof req.body?.presetId === 'string' ? req.body.presetId.trim() : '';
    const preset = THEME_PRESETS.find((p) => p.id === presetId);
    if (!preset) {
      res.status(404).json({ error: 'A megadott téma-preset nem található.' });
      return;
    }
    const draft = getDraftConfig();
    const updated = { ...draft, theme: preset.theme };
    saveDraft(updated);
    res.json({ ok: true, preset: preset.theme });
  });

  // Időzített közzététel beállítása
  app.post('/api/owner/site-config/schedule-publish', requireAuth, requireOwner, (req: AuthedRequest, res: Response) => {
    const publishAt = typeof req.body?.publishAt === 'string' ? req.body.publishAt.trim() : '';
    const draft = getDraftConfig();
    const updated = { ...draft, scheduledPublishAt: publishAt || null };
    saveDraft(updated);
    res.json({ ok: true, scheduledPublishAt: updated.scheduledPublishAt });
  });

  // HóCoin kiosztás (tulajdonosi)
  app.post('/api/owner/award-coins', requireAuth, requireOwner, (req: AuthedRequest, res: Response) => {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const coins = Math.max(0, Math.min(10000, Math.trunc(Number(req.body?.coins ?? 0) || 0)));
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 200) : 'Tulajdonosi kiosztás';
    if (!username || coins <= 0) {
      res.status(400).json({ error: 'Adj meg felhasználónevet és HóCoin mennyiséget.' });
      return;
    }
    const user = db.prepare('SELECT id, username FROM users WHERE username = ?').get(username) as { id: string; username: string } | undefined;
    if (!user) {
      res.status(404).json({ error: 'A felhasználó nem található.' });
      return;
    }
    awardUserProgress(user.id, coins, 0, reason);
    logAdminAction(req.authUser!, 'COINS_AWARDED', 'user', user.id, `${coins} HóCoin -> @${user.username}`);
    res.json({ ok: true, username: user.username, coins });
  });

  // Tulajdonosi áttekintés a vezérlőpulthoz
  app.get('/api/owner/overview', requireAuth, requireOwner, (_req: AuthedRequest, res: Response) => {
    const one = (sql: string) => Number((db.prepare(sql).get() as { c: number } | undefined)?.c ?? 0);
    res.json({
      users: one('SELECT COUNT(*) AS c FROM users'),
      videos: one('SELECT COUNT(*) AS c FROM videos WHERE is_removed = 0'),
      comments: one('SELECT COUNT(*) AS c FROM comments'),
      openReports: one("SELECT COUNT(*) AS c FROM reports WHERE status = 'open'"),
      publishedVersions: listVersions().length,
      updatedAt: getLiveConfig().updatedAt,
      maintenanceMode: getSetting('maintenance_mode') === '1',
      registrationEnabled: getSetting('registration_enabled') !== '0',
    });
  });

  // ==================== TULAJDONOSI AI ASSZISZTENS ====================
  app.post('/api/owner/ai', requireAuth, requireOwner, async (req: AuthedRequest, res: Response) => {
    const apiKey = process.env.OPENAI_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        error:
          'Nincs beállítva AI-kulcs. Add meg az OPENAI_API_KEY környezeti változót a szerveren (Sites → Secrets vagy .env), majd indítsd újra. AI nélkül a szerkesztő többi funkciója továbbra is működik.',
        code: 'AI_KEY_MISSING',
      });
      return;
    }

    const baseUrl = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
    const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
    const history = Array.isArray(req.body?.messages) ? req.body.messages : [];
    const messages: Record<string, unknown>[] = [
      {
        role: 'system',
        content:
          'Te a HóTikTok tulajdonosi AI-fejlesztő asszisztense vagy. Magyarul válaszolj, tömören. ' +
          'Eszközeiddel olvashatsz projektfájlokat és módosíthatod a weboldal megjelenési konfigurációját (téma, belépő panel, menük). ' +
          'Fájlmódosítást ne ígérj: csak azt állítsd, amit tényleg végrehajtottál. Ha valamihez kulcs vagy külső szolgáltatás kell, mondd meg.',
      },
      ...history.slice(-12).map((m: { role?: string; content?: string }) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: String(m.content ?? '').slice(0, 4000),
      })),
    ];

    const tools = [
      {
        type: 'function',
        function: {
          name: 'list_project_files',
          description: 'Projektfájlok listázása (src, server könyvtárak).',
          parameters: { type: 'object', properties: { folder: { type: 'string', description: 'src vagy server' } } },
        },
      },
      {
        type: 'function',
        function: {
          name: 'read_project_file',
          description: 'Egy projektfájl tartalmának olvasása (max 20000 karakter).',
          parameters: {
            type: 'object',
            properties: { path: { type: 'string', description: 'pl. src/components/AuthModal.tsx' } },
            required: ['path'],
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'update_site_config',
          description:
            'A weboldal megjelenési konfigurációjának (téma, belépő panel, menük) módosítása. Csak a módosítandó részeket add meg.',
          parameters: {
            type: 'object',
            properties: {
              theme: { type: 'object' },
              authPanel: { type: 'object' },
              nav: { type: 'array', items: { type: 'object' } },
            },
          },
        },
      },
    ];

    const projectRoot = process.cwd();
    const readAllowed = (rel: string): string | null => {
      const clean = rel.replace(/\\/g, '/').replace(/^\.\//, '');
      if (clean.includes('..') || clean.startsWith('/')) return null;
      if (!/^(src|server)\//.test(clean) && !['package.json', 'server.ts', 'vite.config.ts', 'index.html'].includes(clean)) {
        return null;
      }
      return path.resolve(projectRoot, clean);
    };

    const actions: string[] = [];
    try {
      for (let step = 0; step < 5; step++) {
        const aiRes = await fetch(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ model, messages, tools, tool_choice: 'auto', temperature: 0.3 }),
        });
        if (!aiRes.ok) {
          const detail = await aiRes.text();
          recordSystemError('owner-ai', `AI hiba ${aiRes.status}`, detail.slice(0, 500));
          res.status(502).json({ error: `Az AI szolgáltatás hibát adott (${aiRes.status}).` });
          return;
        }
        const data = (await aiRes.json()) as {
          choices?: { message?: { content?: string | null; tool_calls?: { id: string; function: { name: string; arguments: string } }[] } }[];
        };
        const choice = data.choices?.[0]?.message;
        if (!choice) {
          res.status(502).json({ error: 'Az AI nem adott értékelhető választ.' });
          return;
        }
        messages.push(choice as unknown as Record<string, unknown>);

        if (!choice.tool_calls || choice.tool_calls.length === 0) {
          res.json({ reply: choice.content ?? '', actions });
          return;
        }

        for (const call of choice.tool_calls) {
          let resultText = '';
          try {
            const args = JSON.parse(call.function.arguments || '{}') as Record<string, unknown>;
            if (call.function.name === 'list_project_files') {
              const folder = args.folder === 'server' ? 'server' : 'src';
              const dir = path.resolve(projectRoot, folder);
              const files: string[] = [];
              const walk = (current: string, depth: number) => {
                if (depth > 4) return;
                for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
                  if (files.length > 150) return;
                  const full = path.join(current, entry.name);
                  if (entry.isDirectory()) walk(full, depth + 1);
                  else if (/\.(ts|tsx|css|html|json)$/.test(entry.name)) {
                    files.push(path.relative(projectRoot, full).replace(/\\/g, '/'));
                  }
                }
              };
              walk(dir, 0);
              resultText = files.join('\n');
            } else if (call.function.name === 'read_project_file') {
              const target = readAllowed(String(args.path ?? ''));
              if (!target || !fs.existsSync(target)) {
                resultText = 'HIBA: a fájl nem olvasható vagy nem létezik.';
              } else {
                resultText = fs.readFileSync(target, 'utf8').slice(0, 20000);
              }
            } else if (call.function.name === 'update_site_config') {
              const current = getDraftConfig();
              const merged = normalizeConfig({
                ...current,
                theme: { ...current.theme, ...(args.theme as object) },
                authPanel: { ...current.authPanel, ...(args.authPanel as object) },
                nav: Array.isArray(args.nav) ? args.nav : current.nav,
              });
              saveDraft(merged);
              actions.push('Megjelenési konfiguráció mentése (piszkozat)');
              resultText = 'A piszkozat mentve. A közzétételhez a tulajdonosnak a Közzététel gombot kell használnia.';
            } else {
              resultText = 'Ismeretlen eszköz.';
            }
          } catch (err) {
            resultText = `HIBA: ${err instanceof Error ? err.message : 'ismeretlen hiba'}`;
          }
          messages.push({ role: 'tool', tool_call_id: call.id, content: resultText.slice(0, 20000) });
        }
      }
      res.json({ reply: 'Az AI elérte a lépéskorlátot. Kérdezz rá pontosabban.', actions });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'AI hiba történt.' });
    }
  });

  // ==================== PUBLIC PLATFORM STATE & SYSTEM MESSAGES ====================
  app.get('/api/platform/state', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const nowIso = new Date().toISOString();
    const latestAnnouncement = db
      .prepare(
        `SELECT a.id, a.title, a.body, a.kind, a.image_url, a.is_featured, a.created_at, u.username AS author_username
         FROM announcements a JOIN users u ON u.id = a.author_id
         WHERE (a.starts_at IS NULL OR a.starts_at = '' OR a.starts_at <= ?)
           AND (a.expires_at IS NULL OR a.expires_at = '' OR a.expires_at > ?)
         ORDER BY a.is_featured DESC, a.created_at DESC LIMIT 1`
      )
      .get(nowIso, nowIso) as Record<string, unknown> | undefined;

    res.json({
      snowIntensity: Number(getSetting('snow_intensity') ?? '65'),
      snowstormActive: getSetting('snowstorm_active') === '1',
      auroraEnabled: getSetting('aurora_enabled') === '1',
      snowLoginAnim: getSetting('snow_login_anim') === '1',
      christmasThemeEnabled: getSetting('christmas_theme_enabled') !== '0',
      registrationEnabled: getSetting('registration_enabled') !== '0',
      coinPurchaseEnabled: getSetting('coin_purchase_enabled') !== '0',
      coinGiftingEnabled: getSetting('coin_gifting_enabled') !== '0',
      shopEnabled: getSetting('shop_enabled') !== '0',
      paymentMode: getSetting('payment_mode') === 'live' ? 'live' : 'test',
      paymentProvider: getSetting('payment_provider') === 'simplepay' ? 'simplepay' : 'stripe',
      authHeroTitle: getSetting('auth_hero_title') ?? 'Örülünk, hogy itt vagy!',
      authChristmasGreeting: getSetting('auth_christmas_greeting') ?? 'Boldog karácsonyt! 🎄',
      authSubtitle: getSetting('auth_subtitle') ?? 'Csatlakozz a HóTikTok közösségéhez!',
      homeWelcomeText: getSetting('home_welcome_text') ?? '',
      season: getSetting('season') ?? 'winter',
      snowEventTitle: getSetting('snow_event_title') ?? 'Téli Hófesztivál',
      snowEventUntil: getSetting('snow_event_until') ?? '',
      maintenanceMode: getSetting('maintenance_mode') === '1',
      maintenanceMessage: getSetting('maintenance_message') || DEFAULT_MAINTENANCE_MESSAGE,
      maintenanceUntil: getSetting('maintenance_until') ?? '',
      lockUploads: getSetting('lock_uploads') === '1',
      lockComments: getSetting('lock_comments') === '1',
      lockMessages: getSetting('lock_messages') === '1',
      dailyGiftCoins: Number(getSetting('daily_gift_coins') ?? '25'),
      appName: getSetting('app_name') ?? 'HóTikTok',
      brandSubtitle: getSetting('brand_subtitle') ?? 'Téli közösségi videómegosztó',
      brandColor: getSetting('brand_color') ?? '#38BDF8',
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
      siteConfig: getLiveConfig(),
      decorationConfig: (() => { try { return JSON.parse(getSetting('decoration_config') ?? '{}'); } catch { return {}; } })(),
      decorationSchedule: (() => { try { return JSON.parse(getSetting('decoration_schedule') ?? '{}'); } catch { return {}; } })(),
      latestAnnouncement: latestAnnouncement
        ? {
            id: String(latestAnnouncement.id),
            title: String(latestAnnouncement.title),
            body: String(latestAnnouncement.body),
            kind: String(latestAnnouncement.kind),
            imageUrl: String(latestAnnouncement.image_url ?? ''),
            isFeatured: Number(latestAnnouncement.is_featured ?? 0) === 1,
            authorUsername: String(latestAnnouncement.author_username),
            createdAt: String(latestAnnouncement.created_at),
          }
        : null,
    });
  });

  app.get('/api/system-messages', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const rows = db
      .prepare(
        `SELECT sm.*, u.username AS sender_username, u.role AS sender_role
         FROM system_messages sm
         JOIN users u ON u.id = sm.sender_id
         WHERE sm.is_global = 1 OR sm.recipient_id = ?
         ORDER BY sm.created_at DESC LIMIT 40`
      )
      .all(user.id) as Record<string, unknown>[];

    const warnings = db
      .prepare(
        `SELECT w.*, u.username AS issuer_username
         FROM user_warnings w
         JOIN users u ON u.id = w.issued_by
         WHERE w.user_id = ?
         ORDER BY w.created_at DESC LIMIT 20`
      )
      .all(user.id) as Record<string, unknown>[];

    res.json({
      messages: rows.map((r) => ({
        id: String(r.id),
        senderUsername: String(r.sender_username),
        senderRole: normalizeRole(r.sender_role),
        title: String(r.title),
        body: String(r.body),
        isGlobal: Number(r.is_global) === 1,
        createdAt: String(r.created_at),
      })),
      warnings: warnings.map((w) => ({
        id: String(w.id),
        issuerUsername: String(w.issuer_username),
        reason: String(w.reason),
        severity: String(w.severity),
        createdAt: String(w.created_at),
      })),
    });
  });

  // ==================== AUTH ROUTES ====================
  app.post('/api/auth/register', profileUpload.single('avatar'), async (req: Request, res: Response) => {
    let uploadedAvatar = '';
    try {
      uploadedAvatar = req.file ? await uploadFile(req.file.buffer, 'avatars', req.file.originalname, req.file.mimetype) : '';
      if (getSetting('registration_enabled') === '0') {
        if (uploadedAvatar) void deleteUpload(uploadedAvatar);
        res.status(403).json({
          error: 'Az új regisztráció jelenleg szünetel az adminisztrátori beállítások alapján.',
        });
        return;
      }

      const usernameRaw = typeof req.body.username === 'string' ? req.body.username.trim() : '';
      const emailRaw = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const password = typeof req.body.password === 'string' ? req.body.password : '';
      const confirmPassword = typeof req.body.confirmPassword === 'string' ? req.body.confirmPassword : '';
      const termsAccepted = req.body.termsAccepted === true || req.body.termsAccepted === 'true';

      if (!termsAccepted) {
        if (uploadedAvatar) void deleteUpload(uploadedAvatar);
        res.status(400).json({ error: 'A regisztrációhoz kötelező elfogadni az adatvédelmi és felhasználási szabályzatot.' });
        return;
      }

      if (!/^[a-zA-Z0-9áéíóöőúüűÁÉÍÓÖŐÚÜŰ_.-]{3,24}$/.test(usernameRaw)) {
        if (uploadedAvatar) void deleteUpload(uploadedAvatar);
        res.status(400).json({
          error: 'A felhasználónév 3–24 karakter hosszú lehet (betűk, számok, _, ., - engedélyezettek).',
        });
        return;
      }

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw) || emailRaw.length > 120) {
        if (uploadedAvatar) void deleteUpload(uploadedAvatar);
        res.status(400).json({ error: 'Kérjük, adj meg egy érvényes e-mail-címet.' });
        return;
      }

      if (password.length < 8 || password.length > 128) {
        if (uploadedAvatar) void deleteUpload(uploadedAvatar);
        res.status(400).json({ error: 'A jelszónak legalább 8 karakter hosszúnak kell lennie.' });
        return;
      }

      if (password !== confirmPassword) {
        if (uploadedAvatar) void deleteUpload(uploadedAvatar);
        res.status(400).json({ error: 'A két jelszó nem egyezik meg.' });
        return;
      }

      const bannedInUsername = findBannedWordsInText(usernameRaw);
      if (bannedInUsername.length > 0) {
        if (uploadedAvatar) void deleteUpload(uploadedAvatar);
        res.status(400).json({ error: 'A megadott felhasználónév tiltott kifejezést tartalmaz.' });
        return;
      }

      const existingUser = db
        .prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)')
        .get(usernameRaw, emailRaw);
      if (existingUser) {
        if (uploadedAvatar) void deleteUpload(uploadedAvatar);
        res.status(409).json({ error: 'Ez a felhasználónév vagy e-mail-cím már foglalt.' });
        return;
      }

      const userId = crypto.randomUUID();
      const passwordHash = await hashPassword(password);
      const verificationCode = generateNumericCode();
      const now = new Date();
      const expiresAt = new Date(now.getTime() + 30 * 60 * 1000).toISOString();
      const termsAcceptedAt = now.toISOString();

      db.prepare(
        `INSERT INTO users (
          id, username, email, password_hash, bio, avatar_url, cover_url, role,
          email_verified, verification_code, verification_expires_at,
          terms_accepted_at, is_banned, hocoins, hopoints, equipped_frame, last_seen_at, created_at
        ) VALUES (?, ?, ?, ?, '', ?, '', 'user', 0, ?, ?, ?, 0, 50, 10, 'none', ?, ?)`
      ).run(
        userId,
        usernameRaw,
        emailRaw,
        passwordHash,
        uploadedAvatar,
        verificationCode,
        expiresAt,
        termsAcceptedAt,
        now.toISOString(),
        now.toISOString()
      );

      syncUserRoleRow(userId, 'user', null);
      db.prepare('INSERT OR IGNORE INTO coin_wallets (user_id, balance, updated_at) VALUES (?, 50, ?)').run(
        userId,
        now.toISOString()
      );
      db.prepare('INSERT OR IGNORE INTO notification_preferences (user_id, updated_at) VALUES (?, ?)').run(
        userId,
        now.toISOString()
      );

      grantBadgeIfNew(userId, 'welcome_winter');
      db.prepare(
        'INSERT INTO coin_transactions (id, user_id, amount, kind, description, created_at) VALUES (?, ?, 50, ?, ?, ?)'
      ).run(crypto.randomUUID(), userId, 'earn', 'Üdvözlő HóCoin ajándék', now.toISOString());

      const token = createSession(userId, false, {
        ipAddress: getClientIp(req),
        userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '',
      });
      const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Record<string, unknown>;

      // Suspicious registration burst monitoring (logs security alert without blocking legitimate signups)
      try {
        const regIp = getClientIp(req);
        const recentSameIp = (
          db
            .prepare(
              `SELECT COUNT(*) as c FROM login_logs
               WHERE ip_address = ? AND identifier LIKE 'reg:%' AND created_at >= ?`
            )
            .get(regIp, new Date(Date.now() - 30 * 60_000).toISOString()) as { c: number }
        ).c;
        recordLoginLog({ userId, identifier: `reg:${usernameRaw}`, ipAddress: regIp, success: true });
        const signupRule = db
          .prepare("SELECT threshold_count, is_enabled FROM abuse_alert_rules WHERE rule_key = 'suspicious_signup'")
          .get() as { threshold_count: number; is_enabled: number } | undefined;
        if (signupRule && signupRule.is_enabled === 1 && recentSameIp + 1 >= signupRule.threshold_count) {
          recordSecurityEvent({
            severity: 'high',
            eventType: 'SUSPICIOUS_SIGNUP_BURST',
            ipAddress: regIp,
            userId,
            identifier: usernameRaw,
            details: `${recentSameIp + 1} regisztráció rövid időn belül ugyanarról az IP-ről`,
          });
          db.prepare(
            `INSERT INTO abuse_alerts (id, rule_key, severity, user_id, username, details, status, created_at)
             VALUES (?, 'suspicious_signup', 'high', ?, ?, ?, 'open', ?)`
          ).run(
            crypto.randomUUID(),
            userId,
            usernameRaw,
            `Gyanús regisztrációs hullám (${recentSameIp + 1} fiók / 30 perc) IP: ${regIp}`,
            now.toISOString()
          );
        }
      } catch {
        // non-fatal monitoring
      }

      console.info(`[HóTikTok Auth] E-mail megerősítő kód (${emailRaw}): ${verificationCode}`);

      res.status(201).json({
        token,
        user: sanitizeUser(userRow),
        verificationNotice: `Elküldtük a 6 jegyű megerősítő kódot a(z) ${emailRaw} címre.`,
        devVerificationCode: process.env.SMTP_HOST ? undefined : verificationCode,
      });
    } catch (err) {
      if (uploadedAvatar) void deleteUpload(uploadedAvatar);
      res.status(500).json({ error: err instanceof Error ? err.message : 'Regisztrációs hiba történt.' });
    }
  });

  app.post('/api/auth/login', async (req: Request, res: Response) => {
    try {
      const rawIdentifier = typeof req.body.identifier === 'string' ? req.body.identifier.trim().toLowerCase() : '';
      // A felhasználók gyakran "@"-tal írják be a nevüket; a keresés mindkét alakot kezeli.
      const identifier = rawIdentifier.replace(/^@+/, '');
      const password = typeof req.body.password === 'string' ? req.body.password : '';
      const ip = getClientIp(req);
      const ua = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '';

      if (!identifier || !password) {
        res.status(400).json({ error: 'Add meg az e-mail-címed (vagy felhasználóneved) és a jelszavad.' });
        return;
      }

      const ipKey = `ip:${ip}`;
      const idKey = `login:${identifier}`;
      const ipLock = checkLockout(ipKey);
      const idLock = checkLockout(idKey);
      if (ipLock.locked || idLock.locked) {
        const waitSec = Math.max(ipLock.remainingSeconds, idLock.remainingSeconds);
        const mins = Math.ceil(waitSec / 60);
        recordLoginLog({ identifier, ipAddress: ip, userAgent: ua, success: false, failureReason: 'Zárolt fiók/IP' });
        res.status(429).json({
          error: `Túl sok sikertelen bejelentkezési kísérlet. Kérjük, próbáld újra ${mins} perc múlva.`,
          lockedUntilSeconds: waitSec,
        });
        return;
      }

      const userRow = db
        .prepare(
          'SELECT * FROM users WHERE LOWER(email) = LOWER(?) OR LOWER(username) = LOWER(?) OR LOWER(username) = LOWER(?)'
        )
        .get(identifier, identifier, rawIdentifier) as Record<string, unknown> | undefined;

      if (!userRow) {
        const resAttempt = recordFailedAttempt(idKey);
        recordFailedAttempt(ipKey, 15);
        recordLoginLog({ identifier, ipAddress: ip, userAgent: ua, success: false, failureReason: 'Ismeretlen fiók' });
        res.status(401).json({
          error: resAttempt.locked
            ? 'Túl sok sikertelen kísérlet miatt a belépést ideiglenesen zároltuk (15 perc).'
            : `A fiók nem található. Regisztrálj új fiókot, vagy ellenőrizd a beírt adatokat. Hátralévő próbálkozások: ${resAttempt.remainingAttempts}.`,
        });
        return;
      }

      const valid = await verifyPassword(password, String(userRow.password_hash));
      if (!valid) {
        const resAttempt = recordFailedAttempt(idKey);
        recordFailedAttempt(ipKey, 15);
        recordLoginLog({
          userId: String(userRow.id),
          identifier,
          ipAddress: ip,
          userAgent: ua,
          success: false,
          failureReason: 'Hibás jelszó',
        });
        res.status(401).json({
          error: resAttempt.locked
            ? 'Túl sok sikertelen kísérlet miatt a belépést ideiglenesen zároltuk (15 perc).'
            : `Hibás belépési adatok. Hátralévő próbálkozások: ${resAttempt.remainingAttempts}.`,
        });
        return;
      }

      if (Number(userRow.is_banned) === 1) {
        const banUntilStr = userRow.ban_until ? String(userRow.ban_until) : null;
        if (banUntilStr && new Date(banUntilStr).getTime() <= Date.now()) {
          db.prepare('UPDATE users SET is_banned = 0, ban_until = NULL, ban_reason = ? WHERE id = ?').run(
            '',
            String(userRow.id)
          );
          userRow.is_banned = 0;
          userRow.ban_until = null;
          userRow.ban_reason = '';
        } else {
          const untilMsg = banUntilStr ? ` (Lejárat: ${new Date(banUntilStr).toLocaleString('hu-HU')})` : ' (Végleges)';
          recordLoginLog({
            userId: String(userRow.id),
            identifier,
            ipAddress: ip,
            userAgent: ua,
            success: false,
            failureReason: 'Felfüggesztett fiók',
          });
          res.status(403).json({
            error: `A fiókod fel lett függesztve${untilMsg}. Indok: ${userRow.ban_reason || 'Szabályzatsértés'}`,
          });
          return;
        }
      }

      if (Number(userRow.is_locked ?? 0) === 1) {
        recordLoginLog({
          userId: String(userRow.id),
          identifier,
          ipAddress: ip,
          userAgent: ua,
          success: false,
          failureReason: 'Zárolt fiók',
        });
        res.status(403).json({
          error: `A fiókod biztonsági okokból zárolva van. Indok: ${String(userRow.lock_reason || 'Tulajdonosi zárolás')}`,
        });
        return;
      }

      clearFailedAttempts(idKey);
      clearFailedAttempts(ipKey);
      recordLoginLog({
        userId: String(userRow.id),
        identifier,
        ipAddress: ip,
        userAgent: ua,
        success: true,
      });

      const rememberMe = req.body?.rememberMe === true;
      const token = createSession(String(userRow.id), false, { ipAddress: ip, userAgent: ua, rememberMe });
      res.json({
        token,
        user: sanitizeUser(userRow),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Bejelentkezési hiba.' });
    }
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res: Response) => {
    if (req.authTokenHash) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.authTokenHash);
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const unreadNotifications = (
      db.prepare('SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND is_read = 0').get(user.id) as { c: number }
    ).c;
    const unreadMessages = (
      db.prepare('SELECT COUNT(*) as c FROM messages WHERE receiver_id = ? AND is_read = 0 AND is_deleted = 0').get(user.id) as {
        c: number;
      }
    ).c;
    const mutedIds = (
      db.prepare('SELECT muted_id FROM mutes WHERE muter_id = ?').all(user.id) as { muted_id: string }[]
    ).map((r) => r.muted_id);
    const blockedIds = (
      db.prepare('SELECT blocked_id FROM blocks WHERE blocker_id = ?').all(user.id) as { blocked_id: string }[]
    ).map((r) => r.blocked_id);

    const isPremiumActive =
      user.is_premium === 1 && (!user.premium_until || new Date(user.premium_until).getTime() > Date.now());
    const premiumPlanRow = db.prepare('SELECT premium_plan FROM users WHERE id = ?').get(user.id) as
      | { premium_plan: string | null }
      | undefined;

    res.json({
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        bio: user.bio,
        avatarUrl: user.avatar_url,
        coverUrl: user.cover_url,
        role: user.role,
        emailVerified: user.email_verified === 1,
        termsAcceptedAt: user.terms_accepted_at,
        isBanned: user.is_banned === 1,
        banUntil: user.ban_until,
        isLocked: user.is_locked === 1,
        isVerifiedCreator: user.is_verified_creator === 1,
        isPremium: isPremiumActive,
        premiumPlan: isPremiumActive ? premiumPlanRow?.premium_plan ?? null : null,
        premiumUntil: user.premium_until,
        warningsCount: user.warnings_count,
        hocoins: user.hocoins,
        hopoints: user.hopoints,
        equippedFrame: user.equipped_frame,
        profileBg: user.profile_bg,
        videoFrame: user.video_frame,
        snowProfileTheme: user.snow_profile_theme,
        badges: getUserDisplayedBadges(user.id),
        rank: getRankForPoints(user.hopoints),
        showOnlineStatus: user.show_online_status === 1,
        allowDms: user.allow_dms === 1,
        privateProfile: user.private_profile === 1,
        profileVisibility: user.profile_visibility || 'public',
        videosVisibility: user.videos_visibility || 'public',
        whoCanDm: user.who_can_dm || 'everyone',
        whoCanFriend: user.who_can_friend || 'everyone',
        whoVisitsRoom: user.who_visits_room || 'friends',
        whoVisitsWorld: user.who_visits_world || 'friends',
        discoverableInFriends: user.discoverable_in_friends === 1,
        interests: (() => {
          try {
            return JSON.parse(user.interests_json || '[]');
          } catch {
            return [];
          }
        })(),
        createdAt: user.created_at,
      },
      adminElevated: Boolean(req.adminElevated),
      permissions: req.permissions,
      unreadNotifications,
      unreadMessages,
      mutedIds,
      blockedIds,
    });
  });

  app.get('/api/auth/export', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const videos = db.prepare('SELECT id, description, hashtags, category, views_count, parent_video_id, chain_root_id, created_at FROM videos WHERE user_id = ?').all(user.id);
    const transactions = db.prepare('SELECT amount, kind, description, created_at FROM coin_transactions WHERE user_id = ?').all(user.id);
    const virtualRoom = db.prepare('SELECT * FROM virtual_rooms WHERE user_id = ?').get(user.id);
    const snowWorld = db.prepare('SELECT * FROM snow_worlds WHERE user_id = ?').get(user.id);
    const pet = db.prepare('SELECT * FROM virtual_pets WHERE user_id = ?').get(user.id);
    const confidenceGoals = db.prepare('SELECT * FROM confidence_goals WHERE user_id = ?').all(user.id);
    const confidenceJournal = db.prepare('SELECT * FROM confidence_journal WHERE user_id = ?').all(user.id);

    const payload = {
      exportedAt: new Date().toISOString(),
      account: {
        id: user.id,
        username: user.username,
        email: user.email,
        bio: user.bio,
        role: user.role,
        hocoins: user.hocoins,
        hopoints: user.hopoints,
        profileVisibility: user.profile_visibility,
        videosVisibility: user.videos_visibility,
        termsAcceptedAt: user.terms_accepted_at,
        createdAt: user.created_at,
      },
      videos,
      transactions,
      virtualRoom: virtualRoom ?? null,
      snowWorld: snowWorld ?? null,
      pet: pet ?? null,
      confidenceGoals,
      confidenceJournal,
    };
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="hotiktok-adataim-${user.username}.json"`);
    res.send(JSON.stringify(payload, null, 2));
  });

  app.delete('/api/auth/account', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    if (user.role === 'owner') {
      res.status(403).json({ error: 'A platform tulajdonosi fiókja nem törölhető önkiszolgáló módon.' });
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      res.status(400).json({ error: 'Add meg a jelenlegi jelszavad a fiók végleges törléséhez.' });
      return;
    }
    const row = db.prepare('SELECT password_hash, avatar_url, cover_url FROM users WHERE id = ?').get(user.id) as
      | { password_hash: string; avatar_url: string; cover_url: string }
      | undefined;
    if (!row || !(await verifyPassword(password, row.password_hash))) {
      res.status(401).json({ error: 'Hibás jelszó.' });
      return;
    }

    const userVideos = db.prepare('SELECT video_url, thumbnail_url FROM videos WHERE user_id = ?').all(user.id) as {
      video_url: string;
      thumbnail_url: string;
    }[];
    for (const v of userVideos) {
      void deleteUpload(v.video_url);
      void deleteUpload(v.thumbnail_url);
    }
    if (row.avatar_url) void deleteUpload(row.avatar_url);
    if (row.cover_url) void deleteUpload(row.cover_url);

    db.prepare('DELETE FROM users WHERE id = ?').run(user.id);
    res.json({ ok: true });
  });

  // ==================== TRUST & SAFETY CENTER: SESSIONS, USER 2FA, TIMED EXPORT, REVERSIBLE DELETION ====================
  app.get('/api/auth/sessions', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const rows = db
      .prepare(
        `SELECT token_hash, device_label, ip_address, last_active_at, expires_at, created_at
         FROM sessions
         WHERE user_id = ? AND revoked = 0 AND expires_at > ?
         ORDER BY COALESCE(last_active_at, created_at) DESC`
      )
      .all(user.id, new Date().toISOString()) as Record<string, unknown>[];

    res.json({
      sessions: rows.map((s) => ({
        id: String(s.token_hash).slice(0, 16),
        isCurrent: String(s.token_hash) === req.authTokenHash,
        deviceLabel: String(s.device_label || 'Böngésző munkamenet'),
        ipAddress: String(s.ip_address || ''),
        lastActiveAt: String(s.last_active_at || s.created_at),
        expiresAt: String(s.expires_at),
        createdAt: String(s.created_at),
      })),
    });
  });

  app.post('/api/auth/sessions/revoke-others', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    db.prepare('UPDATE sessions SET revoked = 1 WHERE user_id = ? AND token_hash != ?').run(user.id, req.authTokenHash || '');
    res.json({ ok: true });
  });

  app.delete('/api/auth/sessions/:prefix', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const prefix = String(req.params.prefix).replace(/[^a-f0-9]/gi, '').slice(0, 16);
    if (prefix.length < 8) {
      res.status(400).json({ error: 'Érvénytelen munkamenet-azonosító.' });
      return;
    }
    db.prepare('UPDATE sessions SET revoked = 1 WHERE user_id = ? AND SUBSTR(token_hash, 1, 16) = ?').run(user.id, prefix);
    res.json({ ok: true });
  });

  app.get('/api/auth/2fa/status', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const row = db.prepare('SELECT totp_enabled FROM users WHERE id = ?').get(user.id) as { totp_enabled?: number } | undefined;
    res.json({ enabled: Number(row?.totp_enabled ?? 0) === 1 });
  });

  app.post('/api/auth/2fa/setup', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const secret = generateTotpSecret();
    db.prepare('UPDATE users SET totp_secret = ? WHERE id = ?').run(secret, user.id);
    const otpauthUrl = `otpauth://totp/HoTikTok:${encodeURIComponent(user.username)}?secret=${secret}&issuer=HoTikTok`;
    res.json({ secret, otpauthUrl });
  });

  app.post('/api/auth/2fa/enable', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const code = typeof req.body.code === 'string' ? req.body.code.trim() : '';
    const row = db.prepare('SELECT totp_secret FROM users WHERE id = ?').get(user.id) as { totp_secret?: string } | undefined;
    if (!row?.totp_secret || !verifyTotpCode(row.totp_secret, code)) {
      res.status(400).json({ error: 'Hibás 6 jegyű hitelesítő kód.' });
      return;
    }
    db.prepare('UPDATE users SET totp_enabled = 1 WHERE id = ?').run(user.id);
    res.json({ ok: true, enabled: true });
  });

  app.post('/api/auth/2fa/disable', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(user.id) as { password_hash: string } | undefined;
    if (!row || !(await verifyPassword(password, row.password_hash))) {
      res.status(401).json({ error: 'Hibás jelszó a 2FA kikapcsolásához.' });
      return;
    }
    db.prepare('UPDATE users SET totp_enabled = 0, totp_secret = NULL WHERE id = ?').run(user.id);
    res.json({ ok: true, enabled: false });
  });

  app.post('/api/auth/export-request', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = hashToken(rawToken);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 15 * 60_000).toISOString();
    db.prepare('INSERT INTO data_export_tokens (token_hash, user_id, expires_at, downloaded_count, created_at) VALUES (?, ?, ?, 0, ?)').run(
      tokenHash,
      user.id,
      expiresAt,
      now.toISOString()
    );
    res.json({
      downloadUrl: `/api/auth/export-download/${rawToken}`,
      expiresAt,
    });
  });

  app.get('/api/auth/export-download/:token', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const tokenHash = hashToken(String(req.params.token));
    const row = db
      .prepare('SELECT * FROM data_export_tokens WHERE token_hash = ? AND user_id = ?')
      .get(tokenHash, user.id) as { expires_at: string } | undefined;
    if (!row || new Date(row.expires_at).getTime() < Date.now()) {
      res.status(410).json({ error: 'Ez az adatexport link lejárt vagy érvénytelen.' });
      return;
    }
    db.prepare('UPDATE data_export_tokens SET downloaded_count = downloaded_count + 1 WHERE token_hash = ?').run(tokenHash);
    const videos = db
      .prepare('SELECT id, description, hashtags, category, views_count, created_at FROM videos WHERE user_id = ?')
      .all(user.id);
    const transactions = db
      .prepare('SELECT amount, kind, description, created_at FROM coin_transactions WHERE user_id = ?')
      .all(user.id);
    const payload = {
      exportedAt: new Date().toISOString(),
      account: { id: user.id, username: user.username, email: user.email, bio: user.bio, createdAt: user.created_at },
      videos,
      transactions,
    };
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="hotiktok-gdpr-${user.username}.json"`);
    res.send(JSON.stringify(payload, null, 2));
  });

  app.get('/api/auth/deletion-request', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const row = db.prepare('SELECT * FROM deletion_requests WHERE user_id = ?').get(user.id) as Record<string, unknown> | undefined;
    res.json({
      request: row
        ? {
            id: String(row.id),
            reason: String(row.reason ?? ''),
            status: String(row.status),
            scheduledFor: String(row.scheduled_for),
            createdAt: String(row.created_at),
          }
        : null,
    });
  });

  app.post('/api/auth/deletion-request', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    if (user.role === 'owner') {
      res.status(403).json({ error: 'A platform tulajdonosi fiókja nem törölhető.' });
      return;
    }
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    const reason = typeof req.body.reason === 'string' ? req.body.reason.trim().slice(0, 300) : '';
    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(user.id) as { password_hash: string } | undefined;
    if (!row || !(await verifyPassword(password, row.password_hash))) {
      res.status(401).json({ error: 'Hibás jelszó.' });
      return;
    }
    const now = new Date();
    const scheduledFor = new Date(now.getTime() + 7 * 86400_000).toISOString();
    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO deletion_requests (id, user_id, reason, status, scheduled_for, created_at, updated_at)
       VALUES (?, ?, ?, 'pending', ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET reason = excluded.reason, status = 'pending', scheduled_for = excluded.scheduled_for, updated_at = excluded.updated_at`
    ).run(id, user.id, reason, scheduledFor, now.toISOString(), now.toISOString());

    res.json({ ok: true, scheduledFor, status: 'pending' });
  });

  app.post('/api/auth/deletion-cancel', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    db.prepare("UPDATE deletion_requests SET status = 'cancelled', updated_at = ? WHERE user_id = ?").run(
      new Date().toISOString(),
      user.id
    );
    res.json({ ok: true, status: 'cancelled' });
  });

  app.get('/api/rtc/config', requireAuth, (_req: AuthedRequest, res: Response) => {
    const iceServers: { urls: string | string[]; username?: string; credential?: string }[] = [
      { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
    ];
    if (process.env.TURN_URL?.trim()) {
      iceServers.push({
        urls: process.env.TURN_URL.trim(),
        username: process.env.TURN_USERNAME?.trim() || undefined,
        credential: process.env.TURN_CREDENTIAL?.trim() || undefined,
      });
    }
    res.json({ iceServers });
  });

  app.post('/api/auth/verify-email', requireAuth, (req: AuthedRequest, res: Response) => {
    const code = typeof req.body.code === 'string' ? req.body.code.trim() : '';
    const user = req.authUser!;
    if (!code) {
      res.status(400).json({ error: 'Add meg a 6 jegyű megerősítő kódot.' });
      return;
    }

    const row = db
      .prepare('SELECT verification_code, verification_expires_at, email_verified FROM users WHERE id = ?')
      .get(user.id) as { verification_code: string | null; verification_expires_at: string | null; email_verified: number };

    if (row.email_verified === 1) {
      res.json({ ok: true, emailVerified: true });
      return;
    }
    if (!row.verification_code || !row.verification_expires_at) {
      res.status(400).json({ error: 'Nincs aktív megerősítő kód. Kérj újat!' });
      return;
    }
    if (new Date(row.verification_expires_at).getTime() < Date.now()) {
      res.status(400).json({ error: 'A megerősítő kód lejárt. Kérj újat!' });
      return;
    }
    if (!safeEqualString(code, row.verification_code)) {
      res.status(400).json({ error: 'Hibás megerősítő kód.' });
      return;
    }

    db.prepare('UPDATE users SET email_verified = 1, verification_code = NULL, verification_expires_at = NULL WHERE id = ?').run(
      user.id
    );
    awardUserProgress(user.id, 20, 15, 'E-mail-cím megerősítve');
    res.json({ ok: true, emailVerified: true });
  });

  app.post('/api/auth/resend-verification', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const code = generateNumericCode();
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    db.prepare('UPDATE users SET verification_code = ?, verification_expires_at = ? WHERE id = ?').run(
      code,
      expiresAt,
      user.id
    );
    console.info(`[HóTikTok Auth] Új megerősítő kód (${user.email}): ${code}`);
    res.json({
      ok: true,
      message: `Új megerősítő kódot generáltunk a(z) ${user.email} címre.`,
      devVerificationCode: process.env.SMTP_HOST ? undefined : code,
    });
  });

  app.post('/api/auth/forgot-password', (req: Request, res: Response) => {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!email) {
      res.status(400).json({ error: 'Add meg az e-mail-címedet.' });
      return;
    }

    const ipKey = `forgot:${getClientIp(req)}`;
    const lock = checkLockout(ipKey);
    if (lock.locked) {
      res.status(429).json({ error: 'Túl sok kérés. Kérjük, próbáld újra később.' });
      return;
    }
    recordFailedAttempt(ipKey, 10);

    const userRow = db.prepare('SELECT id, email FROM users WHERE LOWER(email) = LOWER(?)').get(email) as
      | { id: string; email: string }
      | undefined;

    if (userRow) {
      const code = generateNumericCode();
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      db.prepare('UPDATE users SET reset_code = ?, reset_expires_at = ? WHERE id = ?').run(code, expiresAt, userRow.id);
      console.info(`[HóTikTok Auth] Jelszó-visszaállító kód (${userRow.email}): ${code}`);
    }

    res.json({
      ok: true,
      message:
        'Ha létezik ilyen e-mail-cím a rendszerben, elküldtük a 6 jegyű jelszó-visszaállító kódot (SMTP hiányában a szervernaplóban érhető el).',
    });
  });

  app.post('/api/auth/reset-password', async (req: Request, res: Response) => {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const code = typeof req.body.code === 'string' ? req.body.code.trim() : '';
    const newPassword = typeof req.body.newPassword === 'string' ? req.body.newPassword : '';
    const confirmPassword = typeof req.body.confirmPassword === 'string' ? req.body.confirmPassword : '';

    if (!email || !code || !newPassword) {
      res.status(400).json({ error: 'Minden mező kitöltése kötelező.' });
      return;
    }
    if (newPassword.length < 8 || newPassword !== confirmPassword) {
      res.status(400).json({ error: 'Az új jelszónak legalább 8 karakteresnek kell lennie és egyeznie kell.' });
      return;
    }

    const attemptKey = `reset:${email}`;
    const lock = checkLockout(attemptKey);
    if (lock.locked) {
      res.status(429).json({ error: 'Túl sok hibás próbálkozás. Próbáld újra 15 perc múlva.' });
      return;
    }

    const userRow = db
      .prepare('SELECT id, reset_code, reset_expires_at FROM users WHERE LOWER(email) = LOWER(?)')
      .get(email) as { id: string; reset_code: string | null; reset_expires_at: string | null } | undefined;

    if (
      !userRow ||
      !userRow.reset_code ||
      !userRow.reset_expires_at ||
      new Date(userRow.reset_expires_at).getTime() < Date.now() ||
      !safeEqualString(code, userRow.reset_code)
    ) {
      recordFailedAttempt(attemptKey);
      res.status(400).json({ error: 'Érvénytelen vagy lejárt visszaállító kód.' });
      return;
    }

    clearFailedAttempts(attemptKey);
    const newHash = await hashPassword(newPassword);
    db.prepare('UPDATE users SET password_hash = ?, reset_code = NULL, reset_expires_at = NULL WHERE id = ?').run(
      newHash,
      userRow.id
    );
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userRow.id);

    res.json({ ok: true, message: 'A jelszavad sikeresen frissült. Most már bejelentkezhetsz.' });
  });

  app.post('/api/auth/change-password', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const currentPassword = typeof req.body.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body.newPassword === 'string' ? req.body.newPassword : '';
    const confirmPassword = typeof req.body.confirmPassword === 'string' ? req.body.confirmPassword : '';

    if (newPassword.length < 8 || newPassword !== confirmPassword) {
      res.status(400).json({ error: 'Az új jelszó legalább 8 karakter legyen és egyezzen.' });
      return;
    }

    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(user.id) as { password_hash: string };
    const ok = await verifyPassword(currentPassword, row.password_hash);
    if (!ok) {
      res.status(400).json({ error: 'A jelenlegi jelszó hibás.' });
      return;
    }

    const nextHash = await hashPassword(newPassword);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(nextHash, user.id);
    res.json({ ok: true, message: 'Jelszó sikeresen módosítva.' });
  });

  // ==================== VIDEOS & FEED ROUTES ====================
  app.get('/api/videos', optionalAuth, (req: AuthedRequest, res: Response) => {
    const viewerId = req.authUser?.id ?? '';
    const feed = typeof req.query.feed === 'string' ? req.query.feed : 'for_you';
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const hashtag = typeof req.query.hashtag === 'string' ? req.query.hashtag.trim().replace(/^#/, '').toLowerCase() : '';
    const authorId = typeof req.query.userId === 'string' ? req.query.userId.trim() : '';
    const likedBy = typeof req.query.likedBy === 'string' ? req.query.likedBy.trim() : '';
    const bookmarkedBy = typeof req.query.bookmarkedBy === 'string' ? req.query.bookmarkedBy.trim() : '';

    const conditions: string[] = ['v.is_removed = 0', 'u.is_banned = 0'];
    const params: (string | number)[] = [viewerId, viewerId, viewerId];

    if (viewerId) {
      conditions.push(
        `(u.videos_visibility = 'public' OR v.user_id = ? OR (u.videos_visibility = 'friends' AND EXISTS (SELECT 1 FROM friendships fr WHERE fr.status = 'accepted' AND ((fr.requester_id = ? AND fr.addressee_id = v.user_id) OR (fr.requester_id = v.user_id AND fr.addressee_id = ?)))))`
      );
      params.push(viewerId, viewerId, viewerId);
      conditions.push(
        `NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = v.user_id) OR (b.blocker_id = v.user_id AND b.blocked_id = ?))`
      );
      params.push(viewerId, viewerId);
      conditions.push(`NOT EXISTS (SELECT 1 FROM mutes m WHERE m.muter_id = ? AND m.muted_id = v.user_id)`);
      params.push(viewerId);
    } else {
      conditions.push(`u.videos_visibility = 'public'`);
    }

    if (feed === 'following') {
      if (!viewerId) {
        res.json({ videos: [] });
        return;
      }
      conditions.push(`EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = v.user_id)`);
      params.push(viewerId);
    }

    if (category && category !== 'Mind') {
      conditions.push('v.category = ?');
      params.push(category);
    }
    if (authorId) {
      conditions.push('v.user_id = ?');
      params.push(authorId);
    }
    if (likedBy) {
      conditions.push('EXISTS (SELECT 1 FROM video_likes vl_filter WHERE vl_filter.video_id = v.id AND vl_filter.user_id = ?)');
      params.push(likedBy);
    }
    if (bookmarkedBy) {
      conditions.push(
        'EXISTS (SELECT 1 FROM video_bookmarks vb_filter WHERE vb_filter.video_id = v.id AND vb_filter.user_id = ?)'
      );
      params.push(bookmarkedBy);
    }
    if (q) {
      conditions.push('(LOWER(v.description) LIKE ? OR LOWER(v.hashtags) LIKE ? OR LOWER(u.username) LIKE ?)');
      const likeQ = `%${q}%`;
      params.push(likeQ, likeQ, likeQ);
    }
    if (hashtag) {
      conditions.push('LOWER(v.hashtags) LIKE ?');
      params.push(`%"${hashtag}"%`);
    }

    const nowIso = new Date().toISOString();
    const orderBy =
      feed === 'popular'
        ? '(v.views_count + (SELECT COUNT(*) FROM video_likes vl2 WHERE vl2.video_id = v.id) * 3) DESC, v.created_at DESC'
        : 'CASE WHEN v.featured_until IS NOT NULL AND v.featured_until > ? THEN 0 ELSE 1 END ASC, v.created_at DESC';

    const finalParams = feed === 'popular' ? params : [...params, nowIso];

    const sql = `
      SELECT v.*,
        u.username AS author_username,
        u.avatar_url AS author_avatar,
        u.equipped_frame AS author_frame,
        u.role AS author_role,
        u.video_frame AS author_video_frame,
        (SELECT COUNT(*) FROM video_likes vl WHERE vl.video_id = v.id) AS likes_count,
        (SELECT COUNT(*) FROM comments c WHERE c.video_id = v.id AND c.is_deleted = 0) AS comments_count,
        EXISTS(SELECT 1 FROM video_likes vl_me WHERE vl_me.video_id = v.id AND vl_me.user_id = ?) AS is_liked_by_me,
        EXISTS(SELECT 1 FROM video_bookmarks vb_me WHERE vb_me.video_id = v.id AND vb_me.user_id = ?) AS is_bookmarked_by_me,
        EXISTS(SELECT 1 FROM follows f_me WHERE f_me.follower_id = ? AND f_me.following_id = v.user_id) AS is_following_author
      FROM videos v
      JOIN users u ON u.id = v.user_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY ${orderBy}
      LIMIT 100
    `;

    const rows = db.prepare(sql).all(...finalParams) as Record<string, unknown>[];
    res.json({ videos: rows.map(formatVideoRow) });
  });

  app.get('/api/videos/:id', optionalAuth, (req: AuthedRequest, res: Response) => {
    const viewerId = req.authUser?.id ?? '';
    const videoId = String(req.params.id);

    const row = db
      .prepare(
        `SELECT v.*,
          u.username AS author_username,
          u.avatar_url AS author_avatar,
          u.equipped_frame AS author_frame,
          u.role AS author_role,
          u.video_frame AS author_video_frame,
          (SELECT COUNT(*) FROM video_likes vl WHERE vl.video_id = v.id) AS likes_count,
          (SELECT COUNT(*) FROM comments c WHERE c.video_id = v.id AND c.is_deleted = 0) AS comments_count,
          EXISTS(SELECT 1 FROM video_likes vl_me WHERE vl_me.video_id = v.id AND vl_me.user_id = ?) AS is_liked_by_me,
          EXISTS(SELECT 1 FROM video_bookmarks vb_me WHERE vb_me.video_id = v.id AND vb_me.user_id = ?) AS is_bookmarked_by_me,
          EXISTS(SELECT 1 FROM follows f_me WHERE f_me.follower_id = ? AND f_me.following_id = v.user_id) AS is_following_author
        FROM videos v
        JOIN users u ON u.id = v.user_id
        WHERE v.id = ? AND v.is_removed = 0 AND u.is_banned = 0`
      )
      .get(viewerId, viewerId, viewerId, videoId) as Record<string, unknown> | undefined;

    if (!row) {
      res.status(404).json({ error: 'A videó nem található.' });
      return;
    }
    if (viewerId && isBlockedBetween(viewerId, String(row.user_id))) {
      res.status(403).json({ error: 'Ez a tartalom nem elérhető.' });
      return;
    }

    res.json({ video: formatVideoRow(row) });
  });

  app.post(
    '/api/videos',
    requireAuth,
    mediaUpload.fields([
      { name: 'video', maxCount: 1 },
      { name: 'thumbnail', maxCount: 1 },
    ]),
    async (req: AuthedRequest, res: Response) => {
      const files = req.files as Record<string, Express.Multer.File[]> | undefined;
      const videoFile = files?.video?.[0];
      const thumbFile = files?.thumbnail?.[0];
      let videoUrl = '';
      let thumbnailUrl = '';
      try {
        videoUrl = videoFile ? await uploadFile(videoFile.buffer, 'videos', videoFile.originalname, videoFile.mimetype) : '';
        thumbnailUrl = thumbFile ? await uploadFile(thumbFile.buffer, 'thumbnails', thumbFile.originalname, thumbFile.mimetype) : '';
        const user = req.authUser!;
        if (getSetting('lock_uploads') === '1' && !(['owner', 'admin'].includes(user.role) && req.adminElevated)) {
          if (videoUrl) void deleteUpload(videoUrl);
          if (thumbnailUrl) void deleteUpload(thumbnailUrl);
          res.status(503).json({ error: 'Vészhelyzeti zár: az új videófeltöltés ideiglenesen le van tiltva.' });
          return;
        }
        if (!videoFile) {
          if (thumbnailUrl) void deleteUpload(thumbnailUrl);
          res.status(400).json({ error: 'Kérjük, válassz ki egy videófájlt feltöltésre.' });
          return;
        }
        const description = typeof req.body.description === 'string' ? req.body.description.trim().slice(0, 500) : '';
        const rawHashtags = typeof req.body.hashtags === 'string' ? req.body.hashtags : '';
        const category =
          typeof req.body.category === 'string' && req.body.category.trim() ? req.body.category.trim().slice(0, 40) : 'Egyéb';
        const replyToCommentId =
          typeof req.body.replyToCommentId === 'string' && req.body.replyToCommentId.trim()
            ? req.body.replyToCommentId.trim()
            : null;
        const parentVideoIdRaw =
          typeof req.body.parentVideoId === 'string' && req.body.parentVideoId.trim()
            ? req.body.parentVideoId.trim()
            : null;

        const bannedMatches = findBannedWordsInText(`${description} ${rawHashtags}`);
        if (bannedMatches.length > 0) {
          void deleteUpload(videoUrl);
          if (thumbnailUrl) void deleteUpload(thumbnailUrl);
          res.status(400).json({
            error: `A videóleírás vagy a hashtagek tiltott kifejezést tartalmaznak (${bannedMatches[0]}).`,
          });
          return;
        }

        const mergedTags = Array.from(
          new Set([...parseHashtags(rawHashtags), ...extractHashtagsFromText(description)])
        ).slice(0, 10);

        let replyToVideoId: string | null = null;
        let replyToCommentText: string | null = null;
        let replyToUsername: string | null = null;
        let replyTargetUserId: string | null = null;

        if (replyToCommentId) {
          const parentComment = db
            .prepare(
              `SELECT c.id, c.video_id, c.content, c.user_id, u.username
               FROM comments c JOIN users u ON u.id = c.user_id
               WHERE c.id = ? AND c.is_deleted = 0`
            )
            .get(replyToCommentId) as
            | { id: string; video_id: string; content: string; user_id: string; username: string }
            | undefined;

          if (parentComment) {
            replyToVideoId = parentComment.video_id;
            replyToCommentText = parentComment.content.slice(0, 120);
            replyToUsername = parentComment.username;
            replyTargetUserId = parentComment.user_id;
          }
        }

        let parentVideoId: string | null = null;
        let chainRootId: string | null = null;
        let chainTargetUserId: string | null = null;
        if (parentVideoIdRaw) {
          const parentVid = db
            .prepare('SELECT id, user_id, chain_root_id FROM videos WHERE id = ? AND is_removed = 0')
            .get(parentVideoIdRaw) as { id: string; user_id: string; chain_root_id: string | null } | undefined;
          if (parentVid) {
            parentVideoId = parentVid.id;
            chainRootId = parentVid.chain_root_id || parentVid.id;
            chainTargetUserId = parentVid.user_id;
          }
        }

        const videoId = crypto.randomUUID();
        const now = new Date().toISOString();

        db.prepare(
          `INSERT INTO videos (
            id, user_id, video_url, thumbnail_url, description, hashtags, category,
            views_count, reply_to_comment_id, reply_to_video_id, reply_to_comment_text,
            reply_to_username, parent_video_id, chain_root_id, is_removed, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, 0, ?)`
        ).run(
          videoId,
          user.id,
          videoUrl,
          thumbnailUrl,
          description,
          JSON.stringify(mergedTags),
          category,
          replyToCommentId,
          replyToVideoId,
          replyToCommentText,
          replyToUsername,
          parentVideoId,
          chainRootId,
          now
        );

        awardUserProgress(user.id, 15, 25, parentVideoId ? 'Videólánc folytatása' : 'Új videó feltöltése');
        grantBadgeIfNew(user.id, 'first_video');
        if (parentVideoId) {
          grantSnowflakeIfNew(user.id, 'sf_chain_weaver');
        }

        if (replyTargetUserId) {
          createNotification(
            replyTargetUserId,
            user.id,
            'video_reply',
            videoId,
            `${user.username} videóválaszt készített a kommentedre.`
          );
        }
        if (chainTargetUserId && chainTargetUserId !== user.id) {
          createNotification(
            chainTargetUserId,
            user.id,
            'video_reply',
            videoId,
            `${user.username} folytatta a videódat egy új Videólánc epizóddal!`
          );
        }

        const created = db
          .prepare(
            `SELECT v.*, u.username AS author_username, u.avatar_url AS author_avatar, u.equipped_frame AS author_frame,
              u.role AS author_role, u.video_frame AS author_video_frame,
              0 AS likes_count, 0 AS comments_count, 0 AS is_liked_by_me, 0 AS is_bookmarked_by_me, 0 AS is_following_author
             FROM videos v JOIN users u ON u.id = v.user_id WHERE v.id = ?`
          )
          .get(videoId) as Record<string, unknown>;

        res.status(201).json({ video: formatVideoRow(created) });
      } catch (err) {
        if (videoUrl) void deleteUpload(videoUrl);
        if (thumbnailUrl) void deleteUpload(thumbnailUrl);
        res.status(500).json({ error: err instanceof Error ? err.message : 'Videófeltöltési hiba.' });
      }
    }
  );

  app.post('/api/videos/:id/view', (req: Request, res: Response) => {
    const videoId = String(req.params.id);
    db.prepare('UPDATE videos SET views_count = views_count + 1 WHERE id = ? AND is_removed = 0').run(videoId);
    const row = db.prepare('SELECT views_count FROM videos WHERE id = ?').get(videoId) as { views_count: number } | undefined;
    res.json({ viewsCount: row?.views_count ?? 0 });
  });

  app.post('/api/videos/:id/like', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const videoId = String(req.params.id);
    const video = db.prepare('SELECT id, user_id FROM videos WHERE id = ? AND is_removed = 0').get(videoId) as
      | { id: string; user_id: string }
      | undefined;

    if (!video) {
      res.status(404).json({ error: 'A videó nem található.' });
      return;
    }

    const existing = db
      .prepare('SELECT 1 FROM video_likes WHERE user_id = ? AND video_id = ?')
      .get(user.id, videoId);

    let liked = false;
    if (existing) {
      db.prepare('DELETE FROM video_likes WHERE user_id = ? AND video_id = ?').run(user.id, videoId);
    } else {
      db.prepare('INSERT INTO video_likes (user_id, video_id, created_at) VALUES (?, ?, ?)').run(
        user.id,
        videoId,
        new Date().toISOString()
      );
      liked = true;
      awardUserProgress(video.user_id, 0, 2, 'Videó kedvelés kapott');
      createNotification(video.user_id, user.id, 'like', videoId, `${user.username} kedvelte a videódat.`);
    }

    const countRow = db.prepare('SELECT COUNT(*) as c FROM video_likes WHERE video_id = ?').get(videoId) as { c: number };
    res.json({ liked, likesCount: countRow.c });
  });

  app.post('/api/videos/:id/bookmark', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const videoId = String(req.params.id);
    const video = db.prepare('SELECT id FROM videos WHERE id = ? AND is_removed = 0').get(videoId);
    if (!video) {
      res.status(404).json({ error: 'A videó nem található.' });
      return;
    }
    const existing = db
      .prepare('SELECT 1 FROM video_bookmarks WHERE user_id = ? AND video_id = ?')
      .get(user.id, videoId);
    let bookmarked = false;
    if (existing) {
      db.prepare('DELETE FROM video_bookmarks WHERE user_id = ? AND video_id = ?').run(user.id, videoId);
    } else {
      db.prepare('INSERT INTO video_bookmarks (user_id, video_id, created_at) VALUES (?, ?, ?)').run(
        user.id,
        videoId,
        new Date().toISOString()
      );
      bookmarked = true;
    }
    res.json({ bookmarked });
  });

  app.delete('/api/videos/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const videoId = String(req.params.id);
    const video = db.prepare('SELECT id, user_id, video_url, thumbnail_url FROM videos WHERE id = ?').get(videoId) as
      | { id: string; user_id: string; video_url: string; thumbnail_url: string }
      | undefined;

    if (!video) {
      res.status(404).json({ error: 'A videó nem található.' });
      return;
    }

    const isOwner = video.user_id === user.id;
    const isPermittedStaff =
      isStaffRole(user.role) &&
      Boolean(req.adminElevated) &&
      (user.role === 'owner' || Boolean(req.permissions?.can_delete_videos));
    if (!isOwner && !isPermittedStaff) {
      res.status(403).json({ error: 'Nincs jogosultságod a videó törléséhez.' });
      return;
    }

    db.prepare('UPDATE videos SET is_removed = 1 WHERE id = ?').run(videoId);
    void deleteUpload(video.video_url);
    void deleteUpload(video.thumbnail_url);
    if (!isOwner && isPermittedStaff) {
      logAdminAction(user, 'VIDEO_DELETED', 'video', videoId, 'Videó eltávolítva a feedből');
    }
    res.json({ ok: true });
  });

  // ==================== COMMENTS ROUTES ====================
  app.get('/api/videos/:id/comments', optionalAuth, (req: AuthedRequest, res: Response) => {
    const viewerId = req.authUser?.id ?? '';
    const videoId = String(req.params.id);

    const rows = db
      .prepare(
        `SELECT c.*,
          u.username AS author_username,
          u.avatar_url AS author_avatar,
          u.role AS author_role,
          (SELECT COUNT(*) FROM comment_likes cl WHERE cl.comment_id = c.id) AS likes_count,
          EXISTS(SELECT 1 FROM comment_likes cl_me WHERE cl_me.comment_id = c.id AND cl_me.user_id = ?) AS is_liked_by_me
         FROM comments c
         JOIN users u ON u.id = c.user_id
         WHERE c.video_id = ? AND c.is_deleted = 0 AND u.is_banned = 0
         ${
           viewerId
             ? `AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = c.user_id) OR (b.blocker_id = c.user_id AND b.blocked_id = ?))`
             : ''
         }
         ORDER BY c.created_at ASC`
      )
      .all(...(viewerId ? [viewerId, videoId, viewerId, viewerId] : [viewerId, videoId])) as Record<string, unknown>[];

    const replyVideos = db
      .prepare(
        `SELECT v.id, v.reply_to_comment_id, v.thumbnail_url, v.video_url, u.username AS author_username
         FROM videos v JOIN users u ON u.id = v.user_id
         WHERE v.reply_to_video_id = ? AND v.is_removed = 0 AND u.is_banned = 0`
      )
      .all(videoId) as Record<string, unknown>[];

    const replyMap = new Map<string, { id: string; thumbnailUrl: string; videoUrl: string; authorUsername: string }[]>();
    for (const rv of replyVideos) {
      const cid = String(rv.reply_to_comment_id ?? '');
      if (!cid) continue;
      const list = replyMap.get(cid) ?? [];
      list.push({
        id: String(rv.id),
        thumbnailUrl: String(rv.thumbnail_url ?? ''),
        videoUrl: String(rv.video_url),
        authorUsername: String(rv.author_username),
      });
      replyMap.set(cid, list);
    }

    res.json({
      comments: rows.map((r) => ({
        id: String(r.id),
        videoId: String(r.video_id),
        userId: String(r.user_id),
        authorUsername: String(r.author_username),
        authorAvatar: String(r.author_avatar ?? ''),
        authorRole: normalizeRole(r.author_role),
        authorBadges: getUserDisplayedBadges(String(r.user_id)),
        parentCommentId: r.parent_comment_id ? String(r.parent_comment_id) : null,
        content: String(r.content),
        stickerId: String(r.sticker_id ?? ''),
        stickerUrl: String(r.sticker_url ?? ''),
        likesCount: Number(r.likes_count ?? 0),
        isLikedByMe: Number(r.is_liked_by_me ?? 0) === 1,
        videoReplies: replyMap.get(String(r.id)) ?? [],
        createdAt: String(r.created_at),
      })),
    });
  });

  app.post('/api/videos/:id/comments', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    if (getSetting('lock_comments') === '1' && !(['owner', 'admin'].includes(user.role) && req.adminElevated)) {
      res.status(503).json({ error: 'Vészhelyzeti zár: a kommentelés ideiglenesen le van tiltva.' });
      return;
    }
    const videoId = String(req.params.id);
    const content = typeof req.body.content === 'string' ? req.body.content.trim() : '';
    const stickerId = typeof req.body.stickerId === 'string' ? req.body.stickerId.trim() : '';
    const parentCommentId =
      typeof req.body.parentCommentId === 'string' && req.body.parentCommentId.trim()
        ? req.body.parentCommentId.trim()
        : null;

    let stickerRow: { id: string; image_url: string; name: string } | undefined;
    if (stickerId) {
      stickerRow = db
        .prepare('SELECT id, image_url, name FROM stickers WHERE id = ? AND is_removed = 0')
        .get(stickerId) as { id: string; image_url: string; name: string } | undefined;
      if (!stickerRow) {
        res.status(404).json({ error: 'A kiválasztott matrica nem található.' });
        return;
      }
    }

    if ((!content && !stickerRow) || content.length > 400) {
      res.status(400).json({ error: 'A komment 1–400 karakter vagy egy kiválasztott matrica lehet.' });
      return;
    }

    const banned = findBannedWordsInText(content);
    if (banned.length > 0) {
      res.status(400).json({
        error: `A komment automatikusan szűrve lett, mert tiltott szót tartalmaz (${banned[0]}).`,
      });
      return;
    }

    const video = db.prepare('SELECT id, user_id FROM videos WHERE id = ? AND is_removed = 0').get(videoId) as
      | { id: string; user_id: string }
      | undefined;
    if (!video) {
      res.status(404).json({ error: 'A videó nem található.' });
      return;
    }

    if (isBlockedBetween(user.id, video.user_id)) {
      res.status(403).json({ error: 'Nem kommentelhetsz ennél a felhasználónál.' });
      return;
    }

    let parentAuthorId: string | null = null;
    if (parentCommentId) {
      const parent = db
        .prepare('SELECT id, user_id FROM comments WHERE id = ? AND video_id = ? AND is_deleted = 0')
        .get(parentCommentId, videoId) as { id: string; user_id: string } | undefined;
      if (!parent) {
        res.status(404).json({ error: 'A megválaszolni kívánt komment nem található.' });
        return;
      }
      parentAuthorId = parent.user_id;
    }

    const commentId = crypto.randomUUID();
    const now = new Date().toISOString();
    const finalContent = content || (stickerRow ? `[Matrica: ${stickerRow.name}]` : '');
    db.prepare(
      'INSERT INTO comments (id, video_id, user_id, parent_comment_id, content, sticker_id, sticker_url, is_deleted, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)'
    ).run(commentId, videoId, user.id, parentCommentId, finalContent, stickerRow?.id ?? '', stickerRow?.image_url ?? '', now);

    // Non-punitive AutoMod review flagging (flags suspicious items to human moderators instead of blind auto-ban)
    const autoCheck = evaluateAutoModText(finalContent);
    if (autoCheck.flagged) {
      db.prepare(
        "INSERT INTO reports (id, reporter_id, target_type, target_id, reason, details, category, priority, status, created_at) VALUES (?, ?, 'comment', ?, ?, ?, 'automod', 'high', 'open', ?)"
      ).run(
        crypto.randomUUID(),
        user.id,
        commentId,
        `AutoMod jelzés: ${autoCheck.matches[0]?.ruleName ?? 'Gyanús tartalom'}`,
        `Találatok: ${autoCheck.matches.map((m) => m.matchedText).join(', ')}`,
        now
      );
    }

    awardUserProgress(user.id, 1, 3, 'Komment írása');

    if (parentAuthorId) {
      createNotification(parentAuthorId, user.id, 'reply', videoId, `${user.username} válaszolt a kommentedre.`);
    }
    createNotification(video.user_id, user.id, 'comment', videoId, `${user.username} kommentelt a videódhoz.`);

    res.status(201).json({
      comment: {
        id: commentId,
        videoId,
        userId: user.id,
        authorUsername: user.username,
        authorAvatar: user.avatar_url,
        authorRole: user.role,
        authorBadges: getUserDisplayedBadges(user.id),
        parentCommentId,
        content: finalContent,
        stickerId: stickerRow?.id ?? '',
        stickerUrl: stickerRow?.image_url ?? '',
        likesCount: 0,
        isLikedByMe: false,
        videoReplies: [],
        createdAt: now,
      },
    });
  });

  app.delete('/api/comments/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const commentId = String(req.params.id);

    const row = db
      .prepare(
        `SELECT c.id, c.user_id AS comment_author_id, v.user_id AS video_owner_id
         FROM comments c JOIN videos v ON v.id = c.video_id
         WHERE c.id = ? AND c.is_deleted = 0`
      )
      .get(commentId) as { id: string; comment_author_id: string; video_owner_id: string } | undefined;

    if (!row) {
      res.status(404).json({ error: 'A komment nem található.' });
      return;
    }

    const isPersonal = row.comment_author_id === user.id || row.video_owner_id === user.id;
    const isPermittedStaff =
      isStaffRole(user.role) &&
      Boolean(req.adminElevated) &&
      (user.role === 'owner' || Boolean(req.permissions?.can_moderate_comments));

    if (!isPersonal && !isPermittedStaff) {
      res.status(403).json({ error: 'Csak a saját kommentedet vagy a saját videód alatti kommenteket törölheted.' });
      return;
    }

    db.prepare('UPDATE comments SET is_deleted = 1 WHERE id = ? OR parent_comment_id = ?').run(commentId, commentId);
    if (!isPersonal && isPermittedStaff) {
      logAdminAction(user, 'COMMENT_DELETED', 'comment', commentId, 'Komment moderálva');
    }
    res.json({ ok: true });
  });

  app.post('/api/comments/:id/like', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const commentId = String(req.params.id);

    const comment = db
      .prepare('SELECT id, user_id, video_id FROM comments WHERE id = ? AND is_deleted = 0')
      .get(commentId) as { id: string; user_id: string; video_id: string } | undefined;

    if (!comment) {
      res.status(404).json({ error: 'A komment nem található.' });
      return;
    }

    const existing = db
      .prepare('SELECT 1 FROM comment_likes WHERE user_id = ? AND comment_id = ?')
      .get(user.id, commentId);

    let liked = false;
    if (existing) {
      db.prepare('DELETE FROM comment_likes WHERE user_id = ? AND comment_id = ?').run(user.id, commentId);
    } else {
      db.prepare('INSERT INTO comment_likes (user_id, comment_id, created_at) VALUES (?, ?, ?)').run(
        user.id,
        commentId,
        new Date().toISOString()
      );
      liked = true;
      createNotification(
        comment.user_id,
        user.id,
        'comment_like',
        comment.video_id,
        `${user.username} kedvelte a kommentedet.`
      );
    }

    const countRow = db.prepare('SELECT COUNT(*) as c FROM comment_likes WHERE comment_id = ?').get(commentId) as {
      c: number;
    };
    res.json({ liked, likesCount: countRow.c });
  });

  // ==================== USERS, PROFILE, SOCIAL, SEARCH ====================
  app.get('/api/users/:username', optionalAuth, (req: AuthedRequest, res: Response) => {
    const viewerId = req.authUser?.id ?? '';
    const targetUsername = String(req.params.username);

    const userRow = db
      .prepare('SELECT * FROM users WHERE LOWER(username) = LOWER(?) AND is_banned = 0')
      .get(targetUsername) as Record<string, unknown> | undefined;

    if (!userRow) {
      res.status(404).json({ error: 'A felhasználó nem található.' });
      return;
    }

    const targetId = String(userRow.id);
    const followersCount = (
      db.prepare('SELECT COUNT(*) as c FROM follows WHERE following_id = ?').get(targetId) as { c: number }
    ).c;
    const followingCount = (
      db.prepare('SELECT COUNT(*) as c FROM follows WHERE follower_id = ?').get(targetId) as { c: number }
    ).c;
    const totalLikesReceived = (
      db
        .prepare(
          `SELECT COUNT(*) as c FROM video_likes vl
           JOIN videos v ON v.id = vl.video_id
           WHERE v.user_id = ? AND v.is_removed = 0`
        )
        .get(targetId) as { c: number }
    ).c;

    const badgesRows = db.prepare('SELECT badge_id FROM user_badges WHERE user_id = ?').all(targetId) as {
      badge_id: string;
    }[];

    const isFollowing = viewerId
      ? Boolean(db.prepare('SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?').get(viewerId, targetId))
      : false;
    const isBlocked = viewerId
      ? Boolean(db.prepare('SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?').get(viewerId, targetId))
      : false;
    const isMuted = viewerId
      ? Boolean(db.prepare('SELECT 1 FROM mutes WHERE muter_id = ? AND muted_id = ?').get(viewerId, targetId))
      : false;
    const friendshipRow = viewerId
      ? (db
          .prepare(
            'SELECT status FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)'
          )
          .get(viewerId, targetId, targetId, viewerId) as { status: string } | undefined)
      : undefined;

    const points = Number(userRow.hopoints ?? 10);
    const profileVisibility = String(userRow.profile_visibility ?? (Number(userRow.private_profile ?? 0) === 1 ? 'private' : 'public'));
    const isSelf = viewerId === targetId;
    const isStaffViewer = Boolean(req.authUser && isStaffRole(req.authUser.role));
    const isFriend = friendshipRow?.status === 'accepted';
    const isHiddenByPrivacy =
      !isSelf &&
      !isStaffViewer &&
      ((profileVisibility === 'private') || (profileVisibility === 'friends' && !isFriend));

    const favSnowflake = db
      .prepare(
        `SELECT sc.id, sc.name, sc.rarity, sc.color
         FROM user_snowflakes us JOIN snowflakes_catalog sc ON sc.id = us.snowflake_id
         WHERE us.user_id = ? AND us.is_favorite = 1 LIMIT 1`
      )
      .get(targetId) as { id: string; name: string; rarity: string; color: string } | undefined;

    let interests: string[] = [];
    try {
      interests = JSON.parse(String(userRow.interests_json || '[]'));
    } catch {
      interests = [];
    }

    res.json({
      profile: {
        id: targetId,
        username: String(userRow.username),
        bio: isHiddenByPrivacy ? 'Privát profil — az adatvédelmi beállítások alapján rejtve.' : String(userRow.bio ?? ''),
        avatarUrl: String(userRow.avatar_url ?? ''),
        coverUrl: isHiddenByPrivacy ? '' : String(userRow.cover_url ?? ''),
        role: normalizeRole(userRow.role),
        equippedFrame: String(userRow.equipped_frame ?? 'none'),
        profileBg: String(userRow.profile_bg ?? 'default'),
        videoFrame: String(userRow.video_frame ?? 'none'),
        snowProfileTheme: String(userRow.snow_profile_theme ?? 'classic'),
        warningsCount: Number(userRow.warnings_count ?? 0),
        hopoints: points,
        hocoins: Number(userRow.hocoins ?? 50),
        rank: getRankForPoints(points),
        badges: getUserDisplayedBadges(targetId),
        favoriteSnowflake: favSnowflake ?? null,
        interests: isHiddenByPrivacy ? [] : interests,
        isVerifiedCreator: Number(userRow.is_verified_creator ?? 0) === 1,
        isPremium:
          Number(userRow.is_premium ?? 0) === 1 &&
          (!userRow.premium_until || new Date(String(userRow.premium_until)).getTime() > Date.now()),
        premiumPlan:
          Number(userRow.is_premium ?? 0) === 1 &&
          (!userRow.premium_until || new Date(String(userRow.premium_until)).getTime() > Date.now())
            ? userRow.premium_plan
              ? String(userRow.premium_plan)
              : null
            : null,
        isOnline:
          Number(userRow.show_online_status ?? 1) === 1 &&
          (isUserSocketOnline(targetId) ||
            isUserOnline(
              userRow.last_seen_at ? String(userRow.last_seen_at) : null,
              Number(userRow.show_online_status ?? 1)
            )),
        privateProfile: Number(userRow.private_profile ?? 0) === 1,
        profileVisibility,
        isHiddenByPrivacy,
        createdAt: String(userRow.created_at),
        followersCount,
        followingCount,
        totalLikesReceived,
        isFollowing,
        isBlocked,
        isMuted,
        friendshipStatus: friendshipRow?.status ?? 'none',
      },
    });
  });

  app.patch(
    '/api/profile',
    requireAuth,
    profileUpload.fields([
      { name: 'avatar', maxCount: 1 },
      { name: 'cover', maxCount: 1 },
    ]),
    async (req: AuthedRequest, res: Response) => {
      const files = req.files as Record<string, Express.Multer.File[]> | undefined;
      let newAvatar: string | null = null;
      let newCover: string | null = null;
      try {
        newAvatar = files?.avatar?.[0] ? await uploadFile(files.avatar[0].buffer, 'avatars', files.avatar[0].originalname, files.avatar[0].mimetype) : null;
        newCover = files?.cover?.[0] ? await uploadFile(files.cover[0].buffer, 'covers', files.cover[0].originalname, files.cover[0].mimetype) : null;
        const user = req.authUser!;
        const nextUsername =
          typeof req.body.username === 'string' && req.body.username.trim() ? req.body.username.trim() : user.username;
        const nextBio = typeof req.body.bio === 'string' ? req.body.bio.trim().slice(0, 220) : user.bio;

        if (!/^[a-zA-Z0-9áéíóöőúüűÁÉÍÓÖŐÚÜŰ_.-]{3,24}$/.test(nextUsername)) {
          if (newAvatar) void deleteUpload(newAvatar);
          if (newCover) void deleteUpload(newCover);
          res.status(400).json({ error: 'Érvénytelen felhasználónév (3–24 karakter).' });
          return;
        }

        const banned = findBannedWordsInText(`${nextUsername} ${nextBio}`);
        if (banned.length > 0) {
          if (newAvatar) void deleteUpload(newAvatar);
          if (newCover) void deleteUpload(newCover);
          res.status(400).json({ error: 'A profiladatok tiltott kifejezést tartalmaznak.' });
          return;
        }

        if (nextUsername.toLowerCase() !== user.username.toLowerCase()) {
          const dup = db
            .prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND id != ?')
            .get(nextUsername, user.id);
          if (dup) {
            if (newAvatar) void deleteUpload(newAvatar);
            if (newCover) void deleteUpload(newCover);
            res.status(409).json({ error: 'Ez a felhasználónév már foglalt.' });
            return;
          }
        }

        const finalAvatar = newAvatar ?? user.avatar_url;
        const finalCover = newCover ?? user.cover_url;
        if (newAvatar && user.avatar_url) void deleteUpload(user.avatar_url);
        if (newCover && user.cover_url) void deleteUpload(user.cover_url);

        const snowProfileTheme =
          typeof req.body.snowProfileTheme === 'string' &&
          ['classic', 'frost_palace', 'aurora_night', 'candy_christmas'].includes(req.body.snowProfileTheme)
            ? req.body.snowProfileTheme
            : user.snow_profile_theme;

        db.prepare(
          'UPDATE users SET username = ?, bio = ?, avatar_url = ?, cover_url = ?, snow_profile_theme = ? WHERE id = ?'
        ).run(nextUsername, nextBio, finalAvatar, finalCover, snowProfileTheme, user.id);

        const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as Record<string, unknown>;
        res.json({ user: sanitizeUser(updated) });
      } catch (err) {
        if (newAvatar) void deleteUpload(newAvatar);
        if (newCover) void deleteUpload(newCover);
        res.status(500).json({ error: err instanceof Error ? err.message : 'Profilfrissítési hiba.' });
      }
    }
  );

  app.patch('/api/privacy', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const showOnlineStatus = req.body.showOnlineStatus === false ? 0 : 1;
    const allowDms = req.body.allowDms === false ? 0 : 1;
    const privateProfile = req.body.privateProfile === true ? 1 : 0;

    db.prepare('UPDATE users SET show_online_status = ?, allow_dms = ?, private_profile = ? WHERE id = ?').run(
      showOnlineStatus,
      allowDms,
      privateProfile,
      user.id
    );
    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as Record<string, unknown>;
    res.json({ user: sanitizeUser(updated) });
  });

  app.post('/api/users/:id/follow', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const targetId = String(req.params.id);

    if (targetId === user.id) {
      res.status(400).json({ error: 'Saját magadat nem követheted.' });
      return;
    }

    const target = db.prepare('SELECT id FROM users WHERE id = ? AND is_banned = 0').get(targetId);
    if (!target) {
      res.status(404).json({ error: 'A felhasználó nem található.' });
      return;
    }
    if (isBlockedBetween(user.id, targetId)) {
      res.status(403).json({ error: 'Letiltott felhasználó nem követhető.' });
      return;
    }

    const existing = db
      .prepare('SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?')
      .get(user.id, targetId);

    let following = false;
    if (existing) {
      db.prepare('DELETE FROM follows WHERE follower_id = ? AND following_id = ?').run(user.id, targetId);
    } else {
      db.prepare('INSERT INTO follows (follower_id, following_id, created_at) VALUES (?, ?, ?)').run(
        user.id,
        targetId,
        new Date().toISOString()
      );
      following = true;
      createNotification(targetId, user.id, 'follow', user.id, `${user.username} elkezdett követni téged.`);
    }

    const followersCount = (
      db.prepare('SELECT COUNT(*) as c FROM follows WHERE following_id = ?').get(targetId) as { c: number }
    ).c;

    res.json({ following, followersCount });
  });

  app.post('/api/users/:id/block', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const targetId = String(req.params.id);
    if (targetId === user.id) {
      res.status(400).json({ error: 'Saját magadat nem tilthatod le.' });
      return;
    }

    const existing = db
      .prepare('SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?')
      .get(user.id, targetId);

    let blocked = false;
    if (existing) {
      db.prepare('DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?').run(user.id, targetId);
    } else {
      db.prepare('INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)').run(
        user.id,
        targetId,
        new Date().toISOString()
      );
      db.prepare('DELETE FROM follows WHERE (follower_id = ? AND following_id = ?) OR (follower_id = ? AND following_id = ?)').run(
        user.id,
        targetId,
        targetId,
        user.id
      );
      blocked = true;
    }

    res.json({ blocked });
  });

  app.post('/api/users/:id/mute', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const targetId = String(req.params.id);
    if (targetId === user.id) {
      res.status(400).json({ error: 'Saját magadat nem némíthatod le.' });
      return;
    }

    const existing = db
      .prepare('SELECT 1 FROM mutes WHERE muter_id = ? AND muted_id = ?')
      .get(user.id, targetId);

    let muted = false;
    if (existing) {
      db.prepare('DELETE FROM mutes WHERE muter_id = ? AND muted_id = ?').run(user.id, targetId);
    } else {
      db.prepare('INSERT INTO mutes (muter_id, muted_id, created_at) VALUES (?, ?, ?)').run(
        user.id,
        targetId,
        new Date().toISOString()
      );
      muted = true;
    }

    res.json({ muted });
  });

  app.get('/api/search', optionalAuth, (req: AuthedRequest, res: Response) => {
    const viewerId = req.authUser?.id ?? '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';

    const users = q
      ? (
          db
            .prepare(
              `SELECT u.id, u.username, u.avatar_url, u.bio, u.equipped_frame,
                (SELECT COUNT(*) FROM follows f WHERE f.following_id = u.id) AS followers_count
               FROM users u
               WHERE u.is_banned = 0 AND (LOWER(u.username) LIKE ? OR LOWER(u.bio) LIKE ?)
               ${
                 viewerId
                   ? `AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = u.id) OR (b.blocker_id = u.id AND b.blocked_id = ?))`
                   : ''
               }
               ORDER BY followers_count DESC
               LIMIT 25`
            )
            .all(...(viewerId ? [`%${q}%`, `%${q}%`, viewerId, viewerId] : [`%${q}%`, `%${q}%`])) as Record<
            string,
            unknown
          >[]
        ).map((u) => ({
          id: String(u.id),
          username: String(u.username),
          avatarUrl: String(u.avatar_url ?? ''),
          equippedFrame: String(u.equipped_frame ?? 'none'),
          bio: String(u.bio ?? ''),
          followersCount: Number(u.followers_count ?? 0),
        }))
      : [];

    const videoConditions = ['v.is_removed = 0', 'u.is_banned = 0'];
    const videoParams: (string | number)[] = [viewerId, viewerId, viewerId];

    if (viewerId) {
      videoConditions.push(
        `NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = ? AND b.blocked_id = v.user_id) OR (b.blocker_id = v.user_id AND b.blocked_id = ?))`
      );
      videoParams.push(viewerId, viewerId);
    }

    if (q) {
      const cleanQ = q.replace(/^#/, '');
      videoConditions.push('(LOWER(v.description) LIKE ? OR LOWER(v.hashtags) LIKE ? OR LOWER(u.username) LIKE ?)');
      videoParams.push(`%${q}%`, `%${cleanQ}%`, `%${q}%`);
    }

    if (category && category !== 'Mind') {
      videoConditions.push('v.category = ?');
      videoParams.push(category);
    }

    const videoRows = db
      .prepare(
        `SELECT v.*, u.username AS author_username, u.avatar_url AS author_avatar, u.equipped_frame AS author_frame,
          u.role AS author_role, u.video_frame AS author_video_frame,
          (SELECT COUNT(*) FROM video_likes vl WHERE vl.video_id = v.id) AS likes_count,
          (SELECT COUNT(*) FROM comments c WHERE c.video_id = v.id AND c.is_deleted = 0) AS comments_count,
          EXISTS(SELECT 1 FROM video_likes vl_me WHERE vl_me.video_id = v.id AND vl_me.user_id = ?) AS is_liked_by_me,
          EXISTS(SELECT 1 FROM video_bookmarks vb_me WHERE vb_me.video_id = v.id AND vb_me.user_id = ?) AS is_bookmarked_by_me,
          EXISTS(SELECT 1 FROM follows f_me WHERE f_me.follower_id = ? AND f_me.following_id = v.user_id) AS is_following_author
         FROM videos v
         JOIN users u ON u.id = v.user_id
         WHERE ${videoConditions.join(' AND ')}
         ORDER BY (v.views_count + likes_count * 3) DESC, v.created_at DESC
         LIMIT 40`
      )
      .all(...videoParams) as Record<string, unknown>[];

    const allTagRows = db
      .prepare('SELECT hashtags FROM videos WHERE is_removed = 0 ORDER BY views_count DESC LIMIT 200')
      .all() as { hashtags: string }[];
    const tagCounts = new Map<string, number>();
    for (const row of allTagRows) {
      try {
        const list = JSON.parse(row.hashtags || '[]') as string[];
        for (const tag of list) {
          if (q && !tag.toLowerCase().includes(q.replace(/^#/, ''))) continue;
          tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
        }
      } catch {
        // ignore
      }
    }
    const hashtags = Array.from(tagCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 18)
      .map(([tag, count]) => ({ tag, count }));

    res.json({
      users,
      videos: videoRows.map(formatVideoRow),
      hashtags,
    });
  });

  // ==================== NOTIFICATIONS ====================
  app.get('/api/notifications', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const rows = db
      .prepare(
        `SELECT n.*, u.username AS actor_username, u.avatar_url AS actor_avatar
         FROM notifications n
         JOIN users u ON u.id = n.actor_id
         WHERE n.user_id = ?
         ORDER BY n.created_at DESC
         LIMIT 60`
      )
      .all(user.id) as Record<string, unknown>[];

    res.json({
      notifications: rows.map((r) => ({
        id: String(r.id),
        type: String(r.type),
        entityId: r.entity_id ? String(r.entity_id) : null,
        message: String(r.message),
        isRead: Number(r.is_read) === 1,
        actorId: String(r.actor_id),
        actorUsername: String(r.actor_username),
        actorAvatar: String(r.actor_avatar ?? ''),
        createdAt: String(r.created_at),
      })),
    });
  });

  app.post('/api/notifications/read', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const notificationId = typeof req.body.notificationId === 'string' ? req.body.notificationId : null;
    if (notificationId) {
      db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(notificationId, user.id);
    } else {
      db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(user.id);
    }
    res.json({ ok: true });
  });

  // ==================== MOUNT MODULAR ROUTERS ====================
  app.use('/api', createMessengerRouter(createNotification));
  app.use('/api', createCommunityRouter(createNotification));
  app.use('/api', createEconomyRouter(createNotification));
  app.use('/api', createLiveRouter());
  app.use('/api', createPortalRouter());
  app.use('/api', createOwnerRouter(createNotification));
  app.use('/api', createPaymentRouter(createNotification));
  app.use('/api', createWorldRouter(createNotification));
  app.use('/api', createRoomsAndCreatorRouter(createNotification));
  app.use('/api', createStudioRouter());
  app.use('/api', createGovernanceRouter());
  app.use('/api', createModerationRouter(createNotification));
  app.use('/api', createModeratorRouter(createNotification));
  app.use('/api', createStickerAndContestRouter(createNotification));

  // ==================== REPORTS ====================
  app.post('/api/reports', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const targetType = typeof req.body.targetType === 'string' ? req.body.targetType : '';
    const targetId = typeof req.body.targetId === 'string' ? req.body.targetId.trim() : '';
    const reason = typeof req.body.reason === 'string' ? req.body.reason.trim().slice(0, 120) : '';
    const details = typeof req.body.details === 'string' ? req.body.details.trim().slice(0, 500) : '';
    const category = typeof req.body.category === 'string' ? req.body.category.trim().slice(0, 40) : 'general';
    const priority = ['low', 'normal', 'high'].includes(String(req.body.priority)) ? String(req.body.priority) : 'normal';

    if (!['video', 'comment', 'user', 'message', 'voice_room', 'live_room', 'chain'].includes(targetType) || !targetId || !reason) {
      res.status(400).json({ error: 'Hiányzó vagy érvénytelen bejelentési adatok.' });
      return;
    }

    const reportId = crypto.randomUUID();
    db.prepare(
      'INSERT INTO reports (id, reporter_id, target_type, target_id, reason, details, category, priority, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(reportId, user.id, targetType, targetId, reason, details, category, priority, 'open', new Date().toISOString());

    res.status(201).json({ ok: true, reportId });
  });

  // ==================== ADMIN & MODERATION ROUTES (GRANULAR RBAC) ====================
  app.get('/api/admin/status', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const envPasscode = process.env.ADMIN_PASSCODE?.trim() ?? '';
    const storedHash = getSetting('admin_passcode_hash');
    const ownerPassHash = getSetting('owner_passcode_hash');
    const existingAdminCount = (
      db.prepare("SELECT COUNT(*) as c FROM users WHERE role IN ('owner', 'head_admin', 'admin', 'moderator', 'helper_moderator')").get() as { c: number }
    ).c;

    let setupMode: 'env_passcode' | 'claimed_passcode' | 'first_run_claim' = 'first_run_claim';
    if (envPasscode.length > 0) {
      setupMode = 'env_passcode';
    } else if (storedHash || ownerPassHash || existingAdminCount > 0) {
      setupMode = 'claimed_passcode';
    }

    res.json({
      role: user.role,
      isAdminRole: isStaffRole(user.role),
      adminElevated: Boolean(req.adminElevated),
      permissions: req.permissions,
      setupMode,
    });
  });

  app.post('/api/admin/claim', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const passcode = typeof req.body.passcode === 'string' ? req.body.passcode.trim() : '';
    const envPasscode = process.env.ADMIN_PASSCODE?.trim() ?? '';
    const storedHash = getSetting('admin_passcode_hash');
    const existingAdminCount = (
      db.prepare("SELECT COUNT(*) as c FROM users WHERE role IN ('owner', 'head_admin', 'admin')").get() as { c: number }
    ).c;

    if (envPasscode.length > 0 || storedHash || existingAdminCount > 0) {
      res.status(403).json({
        error: 'Az adminisztrátori hozzáférés már le van foglalva. Használd az admin belépési kódot.',
      });
      return;
    }

    if (passcode.length < 8 || passcode.length > 128) {
      res.status(400).json({ error: 'Az adminisztrátori belépőkódnak legalább 8 karakteresnek kell lennie.' });
      return;
    }

    const passcodeHash = await hashPassword(passcode);
    setSetting('admin_passcode_hash', passcodeHash);
    setSetting('admin_claimed_by', user.id);
    db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(user.id);
    syncUserRoleRow(user.id, 'admin', user.id);
    if (req.authTokenHash) {
      db.prepare('UPDATE sessions SET admin_elevated = 1 WHERE token_hash = ?').run(req.authTokenHash);
    }

    res.json({ ok: true, role: 'admin', adminElevated: true });
  });

  // ==================== KÖZÖS MODERÁTORI BELÉPŐKÓD (TULAJDONOS / MEGERŐSÍTETT ADMIN) ====================
  app.get('/api/admin/staff-code', requirePermission('can_manage_admins'), (_req: AuthedRequest, res: Response) => {
    res.json({ code: getSetting('admin_passcode_display') || null });
  });

  app.post('/api/admin/staff-code', requirePermission('can_manage_admins'), async (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const provided = typeof req.body.code === 'string' ? req.body.code.trim() : '';
    let code = provided;
    if (!code) {
      const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      code = Array.from({ length: 12 }, () => alphabet[crypto.randomInt(0, alphabet.length)]).join('');
    }
    if (code.length < 8 || code.length > 128) {
      res.status(400).json({ error: 'A belépőkódnak 8 és 128 karakter között kell lennie.' });
      return;
    }
    setSetting('admin_passcode_hash', await hashPassword(code));
    setSetting('admin_passcode_display', code);
    logAdminAction(actor, 'STAFF_CODE_SET', 'settings', null, 'Közös moderátori belépőkód beállítva');
    res.json({ ok: true, code });
  });

  app.post('/api/admin/elevate', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const passcode = typeof req.body.passcode === 'string' ? req.body.passcode.trim() : '';
    const lockKey = `admin_elevate:${user.id}`;
    const ipKey = `admin_ip:${getClientIp(req)}`;

    const userLock = checkLockout(lockKey);
    const ipLock = checkLockout(ipKey);
    if (userLock.locked || ipLock.locked) {
      const waitSec = Math.max(userLock.remainingSeconds, ipLock.remainingSeconds);
      res.status(429).json({
        error: `Túl sok sikertelen adminisztrátori belépés. Zárolva ${Math.ceil(waitSec / 60)} percre.`,
      });
      return;
    }

    const envPasscode = process.env.ADMIN_PASSCODE?.trim() ?? '';
    const envOwnerPass = process.env.OWNER_PASSCODE?.trim() ?? '';
    const storedAdminHash = getSetting('admin_passcode_hash');
    const storedOwnerHash = getSetting('owner_passcode_hash');

    let verified = false;
    if (user.role === 'owner') {
      if (envOwnerPass.length > 0 && safeEqualString(passcode, envOwnerPass)) {
        verified = true;
      } else if (storedOwnerHash && (await verifyPassword(passcode, storedOwnerHash))) {
        verified = true;
      } else if (envPasscode.length > 0 && safeEqualString(passcode, envPasscode)) {
        verified = true;
      } else if (storedAdminHash && (await verifyPassword(passcode, storedAdminHash))) {
        verified = true;
      }
    } else if (['head_admin', 'admin', 'moderator', 'helper_moderator'].includes(user.role)) {
      if (envPasscode.length > 0 && safeEqualString(passcode, envPasscode)) {
        verified = true;
      } else if (storedAdminHash && (await verifyPassword(passcode, storedAdminHash))) {
        verified = true;
      } else if (!storedAdminHash && envPasscode.length === 0 && storedOwnerHash) {
        verified = false;
      }
    } else if (envPasscode.length > 0 && safeEqualString(passcode, envPasscode)) {
      const adminCount = (
        db.prepare("SELECT COUNT(*) as c FROM users WHERE role IN ('owner', 'admin')").get() as { c: number }
      ).c;
      if (adminCount === 0) {
        db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(user.id);
        verified = true;
      } else {
        res.status(403).json({ error: 'Ez a fiók nem rendelkezik adminisztrátori jogosultsággal.' });
        return;
      }
    } else {
      recordFailedAttempt(lockKey, 3);
      res.status(403).json({ error: 'Csak jogosult tulajdonos, adminisztrátor vagy moderátor léphet be.' });
      return;
    }

    if (!verified) {
      const attempt = recordFailedAttempt(lockKey, 3);
      recordFailedAttempt(ipKey, 5);
      res.status(401).json({
        error: attempt.locked
          ? 'Hibás admin kód. A fiók belépése 15 percre zárolva lett.'
          : `Hibás belépőkód. Hátralévő kísérlet: ${attempt.remainingAttempts}.`,
      });
      return;
    }

    clearFailedAttempts(lockKey);
    clearFailedAttempts(ipKey);
    if (req.authTokenHash) {
      db.prepare('UPDATE sessions SET admin_elevated = 1 WHERE token_hash = ?').run(req.authTokenHash);
    }

    logAdminAction(user, 'STAFF_ELEVATED', 'session', user.id, `${user.role.toUpperCase()} munkamenet megerősítve`);
    res.json({ ok: true, adminElevated: true, permissions: req.permissions });
  });

  app.get('/api/admin/stats', requireStaff, (req: AuthedRequest, res: Response) => {
    const totalUsers = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
    const verifiedUsers = (db.prepare('SELECT COUNT(*) as c FROM users WHERE email_verified = 1').get() as { c: number }).c;
    const bannedUsers = (db.prepare('SELECT COUNT(*) as c FROM users WHERE is_banned = 1').get() as { c: number }).c;
    const totalVideos = (db.prepare('SELECT COUNT(*) as c FROM videos WHERE is_removed = 0').get() as { c: number }).c;
    const totalViews = (
      db.prepare('SELECT COALESCE(SUM(views_count), 0) as s FROM videos WHERE is_removed = 0').get() as { s: number }
    ).s;
    const totalLikes = (db.prepare('SELECT COUNT(*) as c FROM video_likes').get() as { c: number }).c;
    const totalComments = (db.prepare('SELECT COUNT(*) as c FROM comments WHERE is_deleted = 0').get() as { c: number }).c;
    const openReports = (db.prepare("SELECT COUNT(*) as c FROM reports WHERE status = 'open'").get() as { c: number }).c;
    const resolvedReports = (
      db.prepare("SELECT COUNT(*) as c FROM reports WHERE status != 'open'").get() as { c: number }
    ).c;
    const bannedWordsCount = (db.prepare('SELECT COUNT(*) as c FROM banned_words').get() as { c: number }).c;
    const openTickets = (db.prepare("SELECT COUNT(*) as c FROM support_tickets WHERE status = 'open'").get() as { c: number }).c;
    const warningsCount = (db.prepare('SELECT COUNT(*) as c FROM user_warnings').get() as { c: number }).c;
    const totalCoinsInCirculation = (
      db.prepare('SELECT COALESCE(SUM(hocoins), 0) as s FROM users WHERE is_banned = 0').get() as { s: number }
    ).s;

    res.json({
      permissions: req.permissions,
      stats: {
        totalUsers,
        verifiedUsers,
        bannedUsers,
        totalVideos,
        totalViews,
        totalLikes,
        totalComments,
        openReports,
        resolvedReports,
        bannedWordsCount,
        openTickets,
        warningsCount,
        totalCoinsInCirculation,
      },
    });
  });

  app.get('/api/admin/users', requireStaff, (req: AuthedRequest, res: Response) => {
    const perms = req.permissions;
    if (
      req.authUser!.role !== 'owner' &&
      !perms?.can_manage_users &&
      !perms?.can_manage_bans &&
      !perms?.can_grant_badges &&
      !perms?.can_manage_admins
    ) {
      res.status(403).json({ error: 'Nincs jogosultságod a felhasználók megtekintéséhez.' });
      return;
    }

    const rows = db
      .prepare(
        `SELECT u.*,
          (SELECT COUNT(*) FROM videos v WHERE v.user_id = u.id AND v.is_removed = 0) AS videos_count,
          (SELECT COUNT(*) FROM follows f WHERE f.following_id = u.id) AS followers_count
         FROM users u ORDER BY CASE u.role WHEN 'owner' THEN 0 WHEN 'head_admin' THEN 1 WHEN 'admin' THEN 2 WHEN 'moderator' THEN 3 WHEN 'helper_moderator' THEN 4 ELSE 5 END, u.created_at DESC LIMIT 250`
      )
      .all() as Record<string, unknown>[];

    res.json({
      users: rows.map((u) => ({
        ...sanitizeUser(u),
        banReason: String(u.ban_reason ?? ''),
        videosCount: Number(u.videos_count ?? 0),
        followersCount: Number(u.followers_count ?? 0),
      })),
    });
  });

  app.post('/api/admin/users/:id/warn', requirePermission('can_manage_users'), (req: AuthedRequest, res: Response) => {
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
    if (target.role === 'owner' && actor.role !== 'owner') {
      res.status(403).json({ error: 'A tulajdonos nem figyelmeztethető.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare('INSERT INTO user_warnings (id, user_id, issued_by, reason, severity, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      crypto.randomUUID(),
      targetId,
      actor.id,
      reason,
      severity,
      now
    );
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

  app.get('/api/admin/users/:id/warnings', requireStaff, (req: AuthedRequest, res: Response) => {
    const targetId = String(req.params.id);
    const rows = db
      .prepare(
        `SELECT w.*, u.username AS issuer_username
         FROM user_warnings w JOIN users u ON u.id = w.issued_by
         WHERE w.user_id = ? ORDER BY w.created_at DESC LIMIT 30`
      )
      .all(targetId) as Record<string, unknown>[];

    res.json({
      warnings: rows.map((w) => ({
        id: String(w.id),
        issuerUsername: String(w.issuer_username),
        reason: String(w.reason),
        severity: String(w.severity),
        createdAt: String(w.created_at),
      })),
    });
  });

  app.post('/api/admin/users/:id/ban', requirePermission('can_manage_bans'), (req: AuthedRequest, res: Response) => {
    const adminUser = req.authUser!;
    const targetId = String(req.params.id);
    const ban = Boolean(req.body.ban);
    const durationHours = req.body.durationHours ? Number(req.body.durationHours) : 0;
    const reason = typeof req.body.reason === 'string' ? req.body.reason.trim().slice(0, 200) : 'Szabályzatsértés';

    if (targetId === adminUser.id) {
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
    if (['head_admin', 'admin', 'moderator', 'helper_moderator'].includes(target.role) && adminUser.role !== 'owner') {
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
    if (ban) {
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId);
    }

    logAdminAction(
      adminUser,
      ban ? (banUntil ? 'USER_TEMP_BANNED' : 'USER_PERM_BANNED') : 'USER_UNBANNED',
      'user',
      targetId,
      ban ? `@${target.username}: ${reason}${banUntil ? ` (${durationHours} óra)` : ' (végleges)'}` : `@${target.username} feloldva`
    );
    res.json({ ok: true, banUntil });
  });

  app.post('/api/admin/users/:id/role', requirePermission('can_manage_admins'), (req: AuthedRequest, res: Response) => {
    const adminUser = req.authUser!;
    const targetId = String(req.params.id);
    const role = ['head_admin', 'admin', 'moderator', 'helper_moderator', 'editor', 'user'].includes(String(req.body.role))
      ? String(req.body.role)
      : 'user';

    const target = db.prepare('SELECT id, username, role FROM users WHERE id = ?').get(targetId) as
      | { id: string; username: string; role: string }
      | undefined;
    if (!target) {
      res.status(404).json({ error: 'A felhasználó nem található.' });
      return;
    }
    if (target.role === 'owner') {
      res.status(403).json({ error: 'A tulajdonos rangja nem módosítható.' });
      return;
    }
    if ((role === 'head_admin' || target.role === 'head_admin') && adminUser.role !== 'owner') {
      res.status(403).json({ error: 'Főadminisztrátori rangot kizárólag a tulajdonos adhat.' });
      return;
    }
    if (targetId === adminUser.id && adminUser.role !== 'owner') {
      res.status(400).json({ error: 'Saját jogosultságodat nem módosíthatod.' });
      return;
    }

    db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, targetId);
    syncUserRoleRow(targetId, role, adminUser.id);
    if (role === 'user') {
      db.prepare('DELETE FROM admin_permissions WHERE user_id = ?').run(targetId);
      db.prepare('UPDATE sessions SET admin_elevated = 0 WHERE user_id = ?').run(targetId);
    } else if (['head_admin', 'admin', 'moderator', 'helper_moderator'].includes(role)) {
      const defaults =
        role === 'head_admin'
          ? DEFAULT_HEAD_ADMIN_PERMISSIONS
          : role === 'admin'
            ? DEFAULT_ADMIN_PERMISSIONS
            : role === 'helper_moderator'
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
    } else if (role === 'editor') {
      db.prepare(
        `INSERT INTO user_editor_permissions (user_id, can_edit_blog, can_edit_announcements, can_edit_podcast, can_edit_academy, can_edit_map, can_edit_archive, updated_at)
                  VALUES (?, 1, 0, 1, 1, 0, 0, ?)
         ON CONFLICT(user_id) DO NOTHING`
      ).run(targetId, new Date().toISOString());
    }
    logAdminAction(adminUser, 'STAFF_ROLE_CHANGED', 'user', targetId, `@${target.username}: ${role}`);
    res.json({ ok: true });
  });

  app.post('/api/admin/users/:id/coins', requirePermission('can_manage_users'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const targetId = String(req.params.id);
    const coins = Number(req.body.coins ?? 0);
    const points = Number(req.body.points ?? 0);
    const reason =
      typeof req.body.reason === 'string' && req.body.reason.trim() ? req.body.reason.trim() : 'Adminisztrátori jóváírás';
    if (!Number.isFinite(coins) || !Number.isFinite(points)) {
      res.status(400).json({ error: 'Érvénytelen összeg.' });
      return;
    }
    const truncCoins = Math.trunc(coins);
    const truncPoints = Math.trunc(points);
    awardUserProgress(targetId, truncCoins, truncPoints, reason, truncCoins >= 0 ? 'admin_credit' : 'admin_debit');
    if (truncCoins !== 0) {
      createNotification(
        targetId,
        actor.id,
        'coin',
        null,
        truncCoins > 0
          ? `HóCoin jóváírás: +${truncCoins} HóCoin (${reason})`
          : `HóCoin módosítás: ${truncCoins} HóCoin (${reason})`
      );
    }
    logAdminAction(actor, 'USER_COINS_AWARDED', 'user', targetId, `${truncCoins} HóÉrme, ${truncPoints} HóPont (${reason})`);
    res.json({ ok: true });
  });

  app.get('/api/admin/videos', requireStaff, (_req: AuthedRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT v.*, u.username AS author_username, u.avatar_url AS author_avatar, u.equipped_frame AS author_frame,
          u.role AS author_role, u.video_frame AS author_video_frame,
          (SELECT COUNT(*) FROM video_likes vl WHERE vl.video_id = v.id) AS likes_count,
          (SELECT COUNT(*) FROM comments c WHERE c.video_id = v.id AND c.is_deleted = 0) AS comments_count,
          0 AS is_liked_by_me, 0 AS is_bookmarked_by_me, 0 AS is_following_author
         FROM videos v JOIN users u ON u.id = v.user_id
         WHERE v.is_removed = 0 ORDER BY v.created_at DESC LIMIT 200`
      )
      .all() as Record<string, unknown>[];
    res.json({ videos: rows.map(formatVideoRow) });
  });

  app.delete('/api/admin/videos/:id', requirePermission('can_delete_videos'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const videoId = String(req.params.id);
    const video = db.prepare('SELECT id, video_url, thumbnail_url FROM videos WHERE id = ?').get(videoId) as
      | { id: string; video_url: string; thumbnail_url: string }
      | undefined;
    if (!video) {
      res.status(404).json({ error: 'A videó nem található.' });
      return;
    }
    db.prepare('UPDATE videos SET is_removed = 1 WHERE id = ?').run(videoId);
    void deleteUpload(video.video_url);
    void deleteUpload(video.thumbnail_url);
    logAdminAction(actor, 'ADMIN_VIDEO_REMOVED', 'video', videoId, 'Videó törölve adminisztrátor által');
    res.json({ ok: true });
  });

  app.get('/api/admin/comments', requireStaff, (_req: AuthedRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT c.*, u.username AS author_username, v.description AS video_description
         FROM comments c JOIN users u ON u.id = c.user_id JOIN videos v ON v.id = c.video_id
         WHERE c.is_deleted = 0 ORDER BY c.created_at DESC LIMIT 200`
      )
      .all() as Record<string, unknown>[];

    res.json({
      comments: rows.map((r) => ({
        id: String(r.id),
        videoId: String(r.video_id),
        userId: String(r.user_id),
        authorUsername: String(r.author_username),
        content: String(r.content),
        videoDescription: String(r.video_description ?? ''),
        createdAt: String(r.created_at),
      })),
    });
  });

  app.delete('/api/admin/comments/:id', requirePermission('can_moderate_comments'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const commentId = String(req.params.id);
    db.prepare('UPDATE comments SET is_deleted = 1 WHERE id = ? OR parent_comment_id = ?').run(commentId, commentId);
    logAdminAction(actor, 'ADMIN_COMMENT_DELETED', 'comment', commentId, 'Komment törölve');
    res.json({ ok: true });
  });

  app.get('/api/admin/reports', requireStaff, (_req: AuthedRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT r.*, u.username AS reporter_username
         FROM reports r JOIN users u ON u.id = r.reporter_id
         ORDER BY CASE WHEN r.status = 'open' THEN 0 WHEN r.status = 'in_progress' THEN 1 ELSE 2 END, r.created_at DESC LIMIT 200`
      )
      .all() as Record<string, unknown>[];

    const enriched = rows.map((r) => {
      let targetPreview = '';
      const targetType = String(r.target_type);
      const targetId = String(r.target_id);
      if (targetType === 'video' || targetType === 'chain') {
        const v = db
          .prepare('SELECT description, u.username FROM videos v JOIN users u ON u.id = v.user_id WHERE v.id = ?')
          .get(targetId) as { description: string; username: string } | undefined;
        targetPreview = v ? `@${v.username}: ${v.description || '(leírás nélkül)'}` : 'Törölt videó/lánc';
      } else if (targetType === 'comment') {
        const c = db
          .prepare('SELECT content, u.username FROM comments c JOIN users u ON u.id = c.user_id WHERE c.id = ?')
          .get(targetId) as { content: string; username: string } | undefined;
        targetPreview = c ? `@${c.username}: "${c.content}"` : 'Törölt komment';
      } else if (targetType === 'user') {
        const usr = db.prepare('SELECT username FROM users WHERE id = ?').get(targetId) as
          | { username: string }
          | undefined;
        targetPreview = usr ? `@${usr.username}` : 'Ismeretlen felhasználó';
      } else if (targetType === 'message') {
        const msg = db
          .prepare('SELECT content, u.username FROM messages m JOIN users u ON u.id = m.sender_id WHERE m.id = ?')
          .get(targetId) as { content: string; username: string } | undefined;
        targetPreview = msg ? `@${msg.username} üzenete: "${msg.content.slice(0, 80)}"` : 'Üzenet';
      } else if (targetType === 'voice_room') {
        const vr = db.prepare('SELECT title FROM voice_rooms WHERE id = ?').get(targetId) as { title: string } | undefined;
        targetPreview = vr ? `Hangszoba: ${vr.title}` : 'Törölt hangszoba';
      } else if (targetType === 'live_room') {
        const lr = db.prepare('SELECT title FROM live_rooms WHERE id = ?').get(targetId) as { title: string } | undefined;
        targetPreview = lr ? `Élő szoba: ${lr.title}` : 'Lezárt élő szoba';
      }

      return {
        id: String(r.id),
        reporterUsername: String(r.reporter_username),
        targetType,
        targetId,
        targetPreview,
        reason: String(r.reason),
        details: String(r.details ?? ''),
        category: String(r.category ?? 'general'),
        priority: String(r.priority ?? 'normal'),
        modNote: String(r.mod_note ?? ''),
        status: String(r.status),
        createdAt: String(r.created_at),
      };
    });

    res.json({ reports: enriched });
  });

  app.post('/api/admin/reports/:id/resolve', requirePermission('can_manage_reports'), (req: AuthedRequest, res: Response) => {
    const adminUser = req.authUser!;
    const reportId = String(req.params.id);
    const action = typeof req.body.action === 'string' ? req.body.action : 'dismiss';
    const modNote = typeof req.body.modNote === 'string' ? req.body.modNote.trim().slice(0, 400) : '';

    const report = db.prepare('SELECT * FROM reports WHERE id = ?').get(reportId) as
      | { id: string; reporter_id: string; target_type: string; target_id: string }
      | undefined;
    if (!report) {
      res.status(404).json({ error: 'A bejelentés nem található.' });
      return;
    }

    if (action === 'remove_target') {
      if (report.target_type === 'video' || report.target_type === 'chain') {
        const video = db.prepare('SELECT video_url, thumbnail_url FROM videos WHERE id = ?').get(report.target_id) as
          | { video_url: string; thumbnail_url: string }
          | undefined;
        db.prepare('UPDATE videos SET is_removed = 1 WHERE id = ?').run(report.target_id);
        if (video) {
          void deleteUpload(video.video_url);
          void deleteUpload(video.thumbnail_url);
        }
      } else if (report.target_type === 'comment') {
        db.prepare('UPDATE comments SET is_deleted = 1 WHERE id = ? OR parent_comment_id = ?').run(
          report.target_id,
          report.target_id
        );
      } else if (report.target_type === 'voice_room') {
        db.prepare('UPDATE voice_rooms SET is_closed = 1 WHERE id = ?').run(report.target_id);
      } else if (report.target_type === 'live_room') {
        db.prepare('UPDATE live_rooms SET is_closed = 1 WHERE id = ?').run(report.target_id);
      } else if (report.target_type === 'message') {
        db.prepare('UPDATE messages SET is_deleted = 1 WHERE id = ?').run(report.target_id);
      } else if (report.target_type === 'user' && report.target_id !== adminUser.id) {
        const target = db.prepare('SELECT role FROM users WHERE id = ?').get(report.target_id) as
          | { role: string }
          | undefined;
        if (target && target.role !== 'owner') {
          db.prepare("UPDATE users SET is_banned = 1, ban_reason = 'Közösségi bejelentés alapján tiltva' WHERE id = ?").run(
            report.target_id
          );
          db.prepare('DELETE FROM sessions WHERE user_id = ?').run(report.target_id);
        }
      }
    }

    const nextStatus = action === 'in_progress' ? 'in_progress' : action === 'dismiss' ? 'dismissed' : 'resolved';
    db.prepare('UPDATE reports SET status = ?, mod_note = ?, resolved_by = ?, resolved_at = ? WHERE id = ?').run(
      nextStatus,
      modNote,
      adminUser.id,
      new Date().toISOString(),
      reportId
    );
    logAdminAction(adminUser, 'REPORT_RESOLVED', report.target_type, report.target_id, `Jelentés (${action}) -> ${nextStatus}`);
    if (nextStatus === 'resolved' || nextStatus === 'dismissed') {
      createNotification(
        report.reporter_id,
        adminUser.id,
        'system',
        reportId,
        'Köszönjük a jelentésedet! Moderátoraink kivizsgálták és lezárták az ügyet.'
      );
    }

    res.json({ ok: true, status: nextStatus });
  });

  app.get('/api/admin/banned-words', requireStaff, (_req: AuthedRequest, res: Response) => {
    const words = db.prepare('SELECT * FROM banned_words ORDER BY created_at DESC').all() as Record<string, unknown>[];
    res.json({
      words: words.map((w) => ({
        id: String(w.id),
        word: String(w.word),
        createdAt: String(w.created_at),
      })),
    });
  });

  app.post('/api/admin/banned-words', requirePermission('can_edit_moderation'), (req: AuthedRequest, res: Response) => {
    const adminUser = req.authUser!;
    const word = typeof req.body.word === 'string' ? req.body.word.trim().toLowerCase() : '';
    if (word.length < 2 || word.length > 50) {
      res.status(400).json({ error: 'A tiltott szó 2 és 50 karakter között lehet.' });
      return;
    }

    const id = crypto.randomUUID();
    try {
      db.prepare('INSERT INTO banned_words (id, word, added_by, created_at) VALUES (?, ?, ?, ?)').run(
        id,
        word,
        adminUser.id,
        new Date().toISOString()
      );
      logAdminAction(adminUser, 'BANNED_WORD_ADDED', 'banned_word', id, word);
      res.status(201).json({ word: { id, word, createdAt: new Date().toISOString() } });
    } catch {
      res.status(409).json({ error: 'Ez a szó már szerepel a tiltólistán.' });
    }
  });

  app.delete('/api/admin/banned-words/:id', requirePermission('can_edit_moderation'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id);
    db.prepare('DELETE FROM banned_words WHERE id = ?').run(id);
    logAdminAction(actor, 'BANNED_WORD_REMOVED', 'banned_word', id, 'Tiltott szó eltávolítva');
    res.json({ ok: true });
  });

  // Admin/Owner: Announcements (with optional image, scheduling, featured, edit), System Messages, Maintenance, Support Tickets
  app.post(
    '/api/admin/announcements',
    requirePermission('can_send_global_announcements'),
    announcementImageUpload.single('image'),
    async (req: AuthedRequest, res: Response) => {
            let imageUrl = '';
      try {
        imageUrl = req.file ? await uploadFile(req.file.buffer, 'community', req.file.originalname, req.file.mimetype) : '';
        const adminUser = req.authUser!;
        const title = typeof req.body.title === 'string' ? req.body.title.trim().slice(0, 120) : '';
        const body = typeof req.body.body === 'string' ? req.body.body.trim().slice(0, 4000) : '';
        const kind = typeof req.body.kind === 'string' ? req.body.kind.trim().slice(0, 32) : 'news';
        const isFeatured = req.body.isFeatured === true || req.body.isFeatured === 'true' || req.body.isFeatured === '1' ? 1 : 0;
        const startsAt = typeof req.body.startsAt === 'string' && req.body.startsAt.trim() ? req.body.startsAt.trim() : null;
        const expiresAt = typeof req.body.expiresAt === 'string' && req.body.expiresAt.trim() ? req.body.expiresAt.trim() : null;

        if (!title || !body) {
          if (imageUrl) void deleteUpload(imageUrl);
          res.status(400).json({ error: 'Add meg a közlemény címét és szövegét.' });
          return;
        }
        const id = crypto.randomUUID();
        const now = new Date().toISOString();
        db.prepare(
          'INSERT INTO announcements (id, author_id, title, body, kind, image_url, is_featured, starts_at, expires_at, updated_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        ).run(id, adminUser.id, title, body, kind, imageUrl, isFeatured, startsAt, expiresAt, now, now);

        broadcastAll('announcement:new', {
          id,
          title,
          body,
          kind,
          imageUrl,
          isFeatured: isFeatured === 1,
          authorUsername: adminUser.username,
          createdAt: now,
        });
        logAdminAction(adminUser, 'ANNOUNCEMENT_CREATED', 'announcement', id, title);
        res.status(201).json({ id, imageUrl });
      } catch (err) {
        if (imageUrl) void deleteUpload(imageUrl);
        res.status(500).json({ error: err instanceof Error ? err.message : 'Közlemény létrehozási hiba.' });
      }
    }
  );

  app.put(
    '/api/admin/announcements/:id',
    requirePermission('can_send_global_announcements'),
    announcementImageUpload.single('image'),
    async (req: AuthedRequest, res: Response) => {
            let newImageUrl: string | null = null;
      try {
        newImageUrl = req.file ? await uploadFile(req.file.buffer, 'community', req.file.originalname, req.file.mimetype) : null;
        const adminUser = req.authUser!;
        const id = String(req.params.id);
        const existing = db.prepare('SELECT * FROM announcements WHERE id = ?').get(id) as
          | Record<string, unknown>
          | undefined;
        if (!existing) {
          if (newImageUrl) void deleteUpload(newImageUrl);
          res.status(404).json({ error: 'A közlemény nem található.' });
          return;
        }
        const title = typeof req.body.title === 'string' && req.body.title.trim() ? req.body.title.trim().slice(0, 120) : String(existing.title);
        const body = typeof req.body.body === 'string' && req.body.body.trim() ? req.body.body.trim().slice(0, 4000) : String(existing.body);
        const kind = typeof req.body.kind === 'string' && req.body.kind.trim() ? req.body.kind.trim().slice(0, 32) : String(existing.kind);
        const isFeatured = req.body.isFeatured === true || req.body.isFeatured === 'true' || req.body.isFeatured === '1' ? 1 : 0;
        const startsAt = typeof req.body.startsAt === 'string' ? (req.body.startsAt.trim() || null) : existing.starts_at ? String(existing.starts_at) : null;
        const expiresAt = typeof req.body.expiresAt === 'string' ? (req.body.expiresAt.trim() || null) : existing.expires_at ? String(existing.expires_at) : null;

        const finalImage = newImageUrl ?? String(existing.image_url ?? '');
        if (newImageUrl && existing.image_url) {
          void deleteUpload(String(existing.image_url));
        }

        db.prepare(
          'UPDATE announcements SET title = ?, body = ?, kind = ?, image_url = ?, is_featured = ?, starts_at = ?, expires_at = ?, updated_at = ? WHERE id = ?'
        ).run(title, body, kind, finalImage, isFeatured, startsAt, expiresAt, new Date().toISOString(), id);

        logAdminAction(adminUser, 'ANNOUNCEMENT_UPDATED', 'announcement', id, title);
        res.json({ ok: true, imageUrl: finalImage });
      } catch (err) {
        if (newImageUrl) void deleteUpload(newImageUrl);
        res.status(500).json({ error: err instanceof Error ? err.message : 'Közlemény frissítési hiba.' });
      }
    }
  );

  app.get(
    '/api/admin/announcements',
    requirePermission('can_send_global_announcements'),
    (_req: AuthedRequest, res: Response) => {
      const rows = db
        .prepare(
          `SELECT a.id, a.title, a.body, a.kind, a.image_url, a.created_at, u.username AS author_username
           FROM announcements a LEFT JOIN users u ON u.id = a.author_id
           ORDER BY a.created_at DESC LIMIT 100`
        )
        .all();
      res.json(rows);
    }
  );

  app.delete('/api/admin/announcements/:id', requirePermission('can_send_global_announcements'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id);
    const existing = db.prepare('SELECT image_url FROM announcements WHERE id = ?').get(id) as
      | { image_url?: string }
      | undefined;
    if (existing?.image_url) void deleteUpload(existing.image_url);
    db.prepare('DELETE FROM announcements WHERE id = ?').run(id);
    logAdminAction(actor, 'ANNOUNCEMENT_DELETED', 'announcement', id, 'Közlemény törölve');
    broadcastAll('announcement:deleted', { id });
    broadcastAll('platform:updated', { ts: Date.now() });
    res.json({ ok: true });
  });

  app.post('/api/admin/system-messages', requirePermission('can_send_system_messages'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const title = typeof req.body.title === 'string' ? req.body.title.trim().slice(0, 120) : '';
    const body = typeof req.body.body === 'string' ? req.body.body.trim().slice(0, 1000) : '';
    const recipientUsername =
      typeof req.body.recipientUsername === 'string' ? req.body.recipientUsername.trim().replace(/^@/, '') : '';
    const isGlobal = !recipientUsername;

    if (!title || !body) {
      res.status(400).json({ error: 'Add meg a rendszerüzenet címét és szövegét.' });
      return;
    }

    let recipientId: string | null = null;
    if (!isGlobal) {
      const target = db
        .prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?)')
        .get(recipientUsername) as { id: string } | undefined;
      if (!target) {
        res.status(404).json({ error: `Nem található @${recipientUsername} felhasználó.` });
        return;
      }
      recipientId = target.id;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO system_messages (id, sender_id, recipient_id, title, body, is_global, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(id, actor.id, recipientId, title, body, isGlobal ? 1 : 0, now);

    if (recipientId) {
      createNotification(recipientId, actor.id, 'system', null, `${title}: ${body.slice(0, 80)}`);
    }

    logAdminAction(
      actor,
      'SYSTEM_MESSAGE_SENT',
      isGlobal ? 'global' : 'user',
      recipientId,
      `${title}${isGlobal ? ' (globális)' : ` (@${recipientUsername})`}`
    );
    res.status(201).json({ id });
  });

  app.post('/api/admin/maintenance', requirePermission('can_edit_settings'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const enabled = Boolean(req.body.enabled);
    const message = typeof req.body.message === 'string' ? req.body.message.trim().slice(0, 240) : '';
    const until = typeof req.body.until === 'string' ? req.body.until.trim().slice(0, 60) : '';
    setSetting('maintenance_mode', enabled ? '1' : '0');
    setSetting('maintenance_message', message);
    setSetting('maintenance_until', until);
    logAdminAction(actor, 'MAINTENANCE_TOGGLED', 'settings', null, `Karbantartási mód: ${enabled ? 'BE' : 'KI'}`);
    res.json({ ok: true, maintenanceMode: enabled, maintenanceMessage: message, maintenanceUntil: until });
  });

  app.get('/api/admin/support', requireStaff, (_req: AuthedRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT t.*, u.username AS user_username
         FROM support_tickets t JOIN users u ON u.id = t.user_id
         ORDER BY CASE WHEN t.status = 'open' THEN 0 ELSE 1 END, t.created_at DESC LIMIT 100`
      )
      .all() as Record<string, unknown>[];

    res.json({
      tickets: rows.map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        username: String(r.user_username),
        kind: String(r.kind),
        subject: String(r.subject),
        message: String(r.message),
        status: String(r.status),
        adminReply: String(r.admin_reply ?? ''),
        createdAt: String(r.created_at),
      })),
    });
  });

  app.post('/api/admin/support/:id/reply', requireStaff, (req: AuthedRequest, res: Response) => {
    const adminUser = req.authUser!;
    const ticketId = String(req.params.id);
    const reply = typeof req.body.reply === 'string' ? req.body.reply.trim().slice(0, 1500) : '';
    const status = req.body.status === 'open' ? 'open' : 'closed';

    const ticket = db.prepare('SELECT user_id, subject FROM support_tickets WHERE id = ?').get(ticketId) as
      | { user_id: string; subject: string }
      | undefined;
    if (!ticket) {
      res.status(404).json({ error: 'A támogatási jegy nem található.' });
      return;
    }

    db.prepare('UPDATE support_tickets SET admin_reply = ?, status = ?, updated_at = ? WHERE id = ?').run(
      reply,
      status,
      new Date().toISOString(),
      ticketId
    );
    createNotification(
      ticket.user_id,
      adminUser.id,
      'system',
      null,
      `Válasz érkezett a támogatási jegyedre (${ticket.subject}): ${reply.slice(0, 80)}`
    );
    logAdminAction(adminUser, 'SUPPORT_REPLIED', 'ticket', ticketId, `Válasz küldve (${status})`);
    res.json({ ok: true });
  });

  // Multer & API error handler
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(400).json({ error: 'A fájl mérete túl nagy.' });
        return;
      }
      res.status(400).json({ error: err.message });
      return;
    }
    if (err instanceof Error) {
      recordSystemError('express', err.message, err.stack || '');
      res.status(400).json({ error: err.message });
      return;
    }
    next(err);
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
          }
          if (filePath.endsWith('sw.js') || filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (/[\\/]assets[\\/]/.test(filePath)) {
            // A Vite hash-t tartalmazó fájlnevek miatt biztonságos az örökös cache.
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=86400');
          }
        },
      })
    );
    // Külön letöltő oldal saját címmel
    app.get(['/letoltes', '/letoltes/'], (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      const downloadFile = path.join(distDir, 'letoltes.html');
      if (fs.existsSync(downloadFile)) {
        res.sendFile(downloadFile);
      } else {
        res.redirect('/?welcome=1');
      }
    });

    // Egyedi letöltő oldal (havas téma) - redirect a .html verzióra
    app.get(['/letoltes-egyedi', '/letoltes-egyedi/'], (_req, res) => {
      res.redirect('/letoltes-egyedi.html');
    });

    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('App build not found.');
      }
    });
  }

  const server = http.createServer(app);
  initWebSocketServer(server);

  // Időzített közzététel ellenőrzés (perc alapon)
  setInterval(() => {
    try {
      const draft = getDraftConfig();
      if (draft.scheduledPublishAt) {
        const publishTime = new Date(draft.scheduledPublishAt).getTime();
        if (publishTime <= Date.now()) {
          publishDraft('rendszer', 'Időzített közzététel');
          console.log('[scheduled-publish] Időzített közzététel végrehajtva.');
        }
      }
    } catch (err) {
      console.error('[scheduled-publish] Hiba:', err);
    }
  }, 60_000);

  // Hiba kezelés a szerver összeomlásának megelőzésére
  process.on('uncaughtException', (err) => {
    console.error('Uncaught Exception:', err);
  });
  process.on('unhandledRejection', (reason) => {
    console.error('Unhandled Rejection:', reason);
  });

  server.listen(PORT, HOST, () => {
    console.log(`HóTikTok szerver (HTTP + WS) fut: http://${HOST}:${PORT}`);
  });

  // Külön tulajdonosi weboldal (saját port + saját webcím) - alapértelmezetten kikapcsolva, hogy ne okozzon port ütközést
  if (process.env.OWNER_SITE_ENABLED === '1') {
    const ownerPort = Number(process.env.OWNER_PORT) || PORT + 100;
    startOwnerSite({
      port: ownerPort,
      host: HOST,
      mainPort: PORT,
      distDir: path.resolve(process.cwd(), 'dist'),
    });
  }
}

startServer().catch((err) => {
  console.error('Szerverindítási hiba:', err);
  process.exit(1);
});
 

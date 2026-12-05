const SESSION_DAYS = 30;
const MAX_UPLOAD = 25 * 1024 * 1024;
const MAX_TITLE = 120;
const MAX_COMMENT = 500;
const MAX_MESSAGE = 2000;

const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...extra,
    },
  });

const bad = (message, status = 400) => json({ error: message }, status);

function readCookie(request, name) {
  const raw = request.headers.get('Cookie') || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i === -1) continue;
    if (part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

const sessionCookie = (token, maxAge) =>
  `sid=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const toB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const fromB64 = (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0));

async function hashPassword(password, saltB64) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: fromB64(saltB64), iterations: 100000, hash: 'SHA-256' },
    key,
    256,
  );
  return toB64(bits);
}

const newSalt = () => toB64(crypto.getRandomValues(new Uint8Array(16)));

let schemaReady = false;
async function ensureSchema(env) {
  if (schemaReady) return;
  const creates = [
    `CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL,
      username_lower TEXT NOT NULL UNIQUE,
      pass_hash TEXT NOT NULL,
      salt TEXT NOT NULL,
      avatar_hue INTEGER NOT NULL DEFAULT 199,
      is_owner INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS videos (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      media_key TEXT NOT NULL,
      media_type TEXT NOT NULL,
      created_at INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS likes (
      video_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (video_id, user_id)
    )`,
    `CREATE TABLE IF NOT EXISTS comments (
      id TEXT PRIMARY KEY,
      video_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      text TEXT NOT NULL,
      created_at INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      from_id TEXT NOT NULL,
      to_id TEXT NOT NULL,
      text TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      read_at INTEGER
    )`,
    `CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      type TEXT NOT NULL,
      video_id TEXT,
      text TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      seen INTEGER NOT NULL DEFAULT 0
    )`,
    `CREATE INDEX IF NOT EXISTS idx_videos_created ON videos (created_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_comments_video ON comments (video_id, created_at)`,
    `CREATE INDEX IF NOT EXISTS idx_messages_pair ON messages (from_id, to_id, created_at)`,
    `CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id, created_at DESC)`,
  ];
  await env.DB.batch(creates.map((sql) => env.DB.prepare(sql)));
  for (const migration of [
    'ALTER TABLE users ADD COLUMN is_owner INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE videos ADD COLUMN media_type TEXT',
  ]) {
    try {
      await env.DB.prepare(migration).run();
    } catch {}
  }
  schemaReady = true;
}

async function currentUser(request, env) {
  const token = readCookie(request, 'sid');
  if (!token) return null;
  const row = await env.DB.prepare(
    `SELECT u.id, u.username, u.avatar_hue, u.is_owner, s.expires_at
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token = ?`,
  )
    .bind(token)
    .first();
  if (!row) return null;
  if (row.expires_at < Date.now()) {
    await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(token).run();
    return null;
  }
  return { id: row.id, username: row.username, avatarHue: row.avatar_hue, isOwner: !!row.is_owner };
}

async function createSession(env, userId) {
  const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)')
    .bind(token, userId, Date.now() + SESSION_DAYS * 86400000)
    .run();
  return token;
}

async function badges(env, userId) {
  if (!userId) return { messages: 0, notifications: 0 };
  const msg = await env.DB.prepare('SELECT COUNT(*) AS n FROM messages WHERE to_id = ? AND read_at IS NULL')
    .bind(userId)
    .first();
  const note = await env.DB.prepare('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND seen = 0')
    .bind(userId)
    .first();
  return { messages: msg?.n ?? 0, notifications: note?.n ?? 0 };
}

const USERNAME_RE = /^[a-zA-Z0-9_.áéíóöőúüűÁÉÍÓÖŐÚÜŰ-]{3,20}$/;

async function handleApi(request, env, url) {
  await ensureSchema(env);
  const path = url.pathname;
  const method = request.method;
  const user = await currentUser(request, env);

  if (path === '/api/health') {
    return json({ ok: true, app: 'HóTikTok', hosting: 'cloudflare-sites', time: new Date().toISOString() });
  }

  if (path === '/api/me' && method === 'GET') {
    if (!user) return json({ user: null, badges: { messages: 0, notifications: 0 } });
    const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM videos WHERE user_id = ?')
      .bind(user.id)
      .first();
    return json({
      user: { ...user, videos: count?.n ?? 0 },
      badges: await badges(env, user.id),
    });
  }

  if (path === '/api/register' && method === 'POST') {
    const body = await request.json().catch(() => null);
    const username = String(body?.username ?? '').trim();
    const password = String(body?.password ?? '');
    if (!USERNAME_RE.test(username)) return bad('A felhasználónév 3–20 karakter lehet (betű, szám, _ . -).');
    if (password.length < 6) return bad('A jelszó legalább 6 karakter legyen.');
    const exists = await env.DB.prepare('SELECT id FROM users WHERE username_lower = ?')
      .bind(username.toLowerCase())
      .first();
    if (exists) return bad('Ez a felhasználónév már foglalt.', 409);

    const owners = await env.DB.prepare('SELECT COUNT(*) AS n FROM users WHERE is_owner = 1').first();
    const isOwner = (owners?.n ?? 0) === 0 ? 1 : 0;
    const id = crypto.randomUUID();
    const salt = await newSalt();
    const hue = 190 + Math.floor(Math.random() * 40);
    await env.DB.prepare(
      'INSERT INTO users (id, username, username_lower, pass_hash, salt, avatar_hue, is_owner, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    )
      .bind(id, username, username.toLowerCase(), await hashPassword(password, salt), salt, hue, isOwner, Date.now())
      .run();

    const token = await createSession(env, id);
    return json(
      { user: { id, username, avatarHue: hue, isOwner: !!isOwner, videos: 0 } },
      201,
      { 'set-cookie': sessionCookie(token, SESSION_DAYS * 86400) },
    );
  }

  if (path === '/api/login' && method === 'POST') {
    const body = await request.json().catch(() => null);
    const username = String(body?.username ?? '').trim().toLowerCase();
    const row = await env.DB.prepare('SELECT * FROM users WHERE username_lower = ?').bind(username).first();
    if (!row) return bad('Hibás felhasználónév vagy jelszó.', 401);
    if ((await hashPassword(String(body?.password ?? ''), row.salt)) !== row.pass_hash)
      return bad('Hibás felhasználónév vagy jelszó.', 401);
    const token = await createSession(env, row.id);
    return json(
      { user: { id: row.id, username: row.username, avatarHue: row.avatar_hue, isOwner: !!row.is_owner } },
      200,
      { 'set-cookie': sessionCookie(token, SESSION_DAYS * 86400) },
    );
  }

  if (path === '/api/logout' && method === 'POST') {
    const token = readCookie(request, 'sid');
    if (token) await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(token).run();
    return json({ ok: true }, 200, { 'set-cookie': sessionCookie('', 0) });
  }

  if (path === '/api/feed' && method === 'GET') {
    const { results } = await env.DB.prepare(
      `SELECT v.id, v.title, v.media_key, v.media_type, v.created_at,
              u.id AS user_id, u.username, u.avatar_hue,
              (SELECT COUNT(*) FROM likes l WHERE l.video_id = v.id) AS likes,
              (SELECT COUNT(*) FROM comments c WHERE c.video_id = v.id) AS comments,
              EXISTS(SELECT 1 FROM likes l2 WHERE l2.video_id = v.id AND l2.user_id = ?) AS liked
         FROM videos v JOIN users u ON u.id = v.user_id
        ORDER BY v.created_at DESC LIMIT 60`,
    )
      .bind(user?.id ?? '')
      .all();
    return json({ items: results ?? [] });
  }

  if (path === '/api/videos' && method === 'POST') {
    if (!user) return bad('Ehhez be kell jelentkezned.', 401);
    const form = await request.formData().catch(() => null);
    const file = form?.get('file');
    const title = String(form?.get('title') ?? '').trim().slice(0, MAX_TITLE) || 'Névtelen videó';
    if (!file || typeof file === 'string') return bad('Válassz ki egy videót vagy képet.');
    if (file.size > MAX_UPLOAD) return bad('A fájl legfeljebb 25 MB lehet.');
    const type = file.type || 'application/octet-stream';
    if (!type.startsWith('video/') && !type.startsWith('image/'))
      return bad('Csak videó vagy kép tölthető fel.');

    const key = `v/${user.id}/${crypto.randomUUID()}`;
    await env.FILES.put(key, file.stream(), {
      httpMetadata: { contentType: type, cacheControl: 'public, max-age=31536000' },
    });
    const id = crypto.randomUUID();
    await env.DB.prepare(
      'INSERT INTO videos (id, user_id, title, media_key, media_type, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    )
      .bind(id, user.id, title, key, type, Date.now())
      .run();
    return json({ ok: true, id }, 201);
  }

  const videoMatch = path.match(/^\/api\/videos\/([\w-]+)$/);
  if (videoMatch && method === 'DELETE') {
    if (!user) return bad('Ehhez be kell jelentkezned.', 401);
    const video = await env.DB.prepare('SELECT * FROM videos WHERE id = ?').bind(videoMatch[1]).first();
    if (!video) return bad('A videó nem található.', 404);
    if (video.user_id !== user.id && !user.isOwner) return bad('Nincs jogosultságod.', 403);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM likes WHERE video_id = ?').bind(video.id),
      env.DB.prepare('DELETE FROM comments WHERE video_id = ?').bind(video.id),
      env.DB.prepare('DELETE FROM notifications WHERE video_id = ?').bind(video.id),
      env.DB.prepare('DELETE FROM videos WHERE id = ?').bind(video.id),
    ]);
    if (video.media_key) await env.FILES.delete(video.media_key).catch(() => {});
    return json({ ok: true });
  }

  const likeMatch = path.match(/^\/api\/videos\/([\w-]+)\/like$/);
  if (likeMatch && method === 'POST') {
    if (!user) return bad('Ehhez be kell jelentkezned.', 401);
    const video = await env.DB.prepare('SELECT id, user_id, title FROM videos WHERE id = ?')
      .bind(likeMatch[1])
      .first();
    if (!video) return bad('A videó nem található.', 404);
    const liked = await env.DB.prepare('SELECT 1 AS x FROM likes WHERE video_id = ? AND user_id = ?')
      .bind(video.id, user.id)
      .first();
    if (liked) {
      await env.DB.prepare('DELETE FROM likes WHERE video_id = ? AND user_id = ?').bind(video.id, user.id).run();
    } else {
      await env.DB.prepare('INSERT INTO likes (video_id, user_id, created_at) VALUES (?, ?, ?)')
        .bind(video.id, user.id, Date.now())
        .run();
      if (video.user_id !== user.id) {
        await env.DB.prepare(
          'INSERT INTO notifications (id, user_id, actor_id, type, video_id, text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        )
          .bind(crypto.randomUUID(), video.user_id, user.id, 'like', video.id, 'kedvelte a videódat', Date.now())
          .run();
      }
    }
    const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM likes WHERE video_id = ?')
      .bind(video.id)
      .first();
    return json({ liked: !liked, likes: count?.n ?? 0 });
  }

  const commentsMatch = path.match(/^\/api\/videos\/([\w-]+)\/comments$/);
  if (commentsMatch) {
    const videoId = commentsMatch[1];
    if (method === 'GET') {
      const { results } = await env.DB.prepare(
        `SELECT c.id, c.text, c.created_at, u.username, u.avatar_hue
           FROM comments c JOIN users u ON u.id = c.user_id
          WHERE c.video_id = ? ORDER BY c.created_at ASC LIMIT 200`,
      )
        .bind(videoId)
        .all();
      return json({ items: results ?? [] });
    }
    if (method === 'POST') {
      if (!user) return bad('Ehhez be kell jelentkezned.', 401);
      const body = await request.json().catch(() => null);
      const text = String(body?.text ?? '').trim().slice(0, MAX_COMMENT);
      if (!text) return bad('Írj valamit a hozzászólásba.');
      const video = await env.DB.prepare('SELECT id, user_id FROM videos WHERE id = ?').bind(videoId).first();
      if (!video) return bad('A videó nem található.', 404);
      await env.DB.prepare(
        'INSERT INTO comments (id, video_id, user_id, text, created_at) VALUES (?, ?, ?, ?, ?)',
      )
        .bind(crypto.randomUUID(), videoId, user.id, text, Date.now())
        .run();
      if (video.user_id !== user.id) {
        await env.DB.prepare(
          'INSERT INTO notifications (id, user_id, actor_id, type, video_id, text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        )
          .bind(
            crypto.randomUUID(),
            video.user_id,
            user.id,
            'comment',
            videoId,
            `hozzászólt: „${text.slice(0, 80)}”`,
            Date.now(),
          )
          .run();
      }
      return json({ ok: true }, 201);
    }
  }

  if (path === '/api/notifications' && method === 'GET') {
    if (!user) return bad('Ehhez be kell jelentkezned.', 401);
    const { results } = await env.DB.prepare(
      `SELECT n.id, n.type, n.text, n.video_id, n.created_at, n.seen, u.username, u.avatar_hue
         FROM notifications n JOIN users u ON u.id = n.actor_id
        WHERE n.user_id = ? ORDER BY n.created_at DESC LIMIT 100`,
    )
      .bind(user.id)
      .all();
    return json({ items: results ?? [] });
  }

  if (path === '/api/notifications/read' && method === 'POST') {
    if (!user) return bad('Ehhez be kell jelentkezned.', 401);
    await env.DB.prepare('UPDATE notifications SET seen = 1 WHERE user_id = ?').bind(user.id).run();
    return json({ ok: true });
  }

  if (path === '/api/users' && method === 'GET') {
    if (!user) return bad('Ehhez be kell jelentkezned.', 401);
    const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
    const { results } = await env.DB.prepare(
      `SELECT id, username, avatar_hue FROM users
        WHERE id != ? AND (? = '' OR username_lower LIKE ?)
        ORDER BY username_lower LIMIT 30`,
    )
      .bind(user.id, q, `%${q}%`)
      .all();
    return json({ items: results ?? [] });
  }

  if (path === '/api/conversations' && method === 'GET') {
    if (!user) return bad('Ehhez be kell jelentkezned.', 401);
    const { results } = await env.DB.prepare(
      `SELECT m.from_id, m.to_id, m.text, m.created_at, m.read_at,
              uf.username AS from_name, uf.avatar_hue AS from_hue,
              ut.username AS to_name, ut.avatar_hue AS to_hue
         FROM messages m JOIN users uf ON uf.id = m.from_id JOIN users ut ON ut.id = m.to_id
        WHERE m.from_id = ? OR m.to_id = ?
        ORDER BY m.created_at DESC LIMIT 400`,
    )
      .bind(user.id, user.id)
      .all();

    const map = new Map();
    for (const row of results ?? []) {
      const otherId = row.from_id === user.id ? row.to_id : row.from_id;
      const otherName = row.from_id === user.id ? row.to_name : row.from_name;
      const otherHue = row.from_id === user.id ? row.to_hue : row.from_hue;
      let entry = map.get(otherId);
      if (!entry) {
        entry = { userId: otherId, username: otherName, avatarHue: otherHue, lastText: row.text, lastAt: row.created_at, unread: 0 };
        map.set(otherId, entry);
      }
      if (row.to_id === user.id && !row.read_at) entry.unread += 1;
    }
    return json({ items: [...map.values()].sort((a, b) => b.lastAt - a.lastAt) });
  }

  const threadMatch = path.match(/^\/api\/messages\/([\w-]+)$/);
  if (threadMatch) {
    if (!user) return bad('Ehhez be kell jelentkezned.', 401);
    const otherId = threadMatch[1];
    if (method === 'GET') {
      const { results } = await env.DB.prepare(
        `SELECT id, from_id, to_id, text, created_at FROM messages
          WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)
          ORDER BY created_at ASC LIMIT 300`,
      )
        .bind(user.id, otherId, otherId, user.id)
        .all();
      await env.DB.prepare('UPDATE messages SET read_at = ? WHERE from_id = ? AND to_id = ? AND read_at IS NULL')
        .bind(Date.now(), otherId, user.id)
        .run();
      return json({ items: results ?? [] });
    }
    if (method === 'POST') {
      const body = await request.json().catch(() => null);
      const text = String(body?.text ?? '').trim().slice(0, MAX_MESSAGE);
      if (!text) return bad('Írj valamit az üzenetbe.');
      const target = await env.DB.prepare('SELECT id FROM users WHERE id = ?').bind(otherId).first();
      if (!target) return bad('A felhasználó nem található.', 404);
      await env.DB.prepare(
        'INSERT INTO messages (id, from_id, to_id, text, created_at) VALUES (?, ?, ?, ?, ?)',
      )
        .bind(crypto.randomUUID(), user.id, otherId, text, Date.now())
        .run();
      return json({ ok: true }, 201);
    }
  }

  if (path === '/api/admin/stats' && method === 'GET') {
    if (!user?.isOwner) return bad('Nincs jogosultságod.', 403);
    const tables = ['users', 'videos', 'likes', 'comments', 'messages', 'notifications'];
    const stats = {};
    for (const table of tables) {
      const row = await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first();
      stats[table] = row?.n ?? 0;
    }
    return json({ stats });
  }

  if (path === '/api/admin/users' && method === 'GET') {
    if (!user?.isOwner) return bad('Nincs jogosultságod.', 403);
    const { results } = await env.DB.prepare(
      `SELECT u.id, u.username, u.avatar_hue, u.is_owner, u.created_at,
              (SELECT COUNT(*) FROM videos v WHERE v.user_id = u.id) AS videos
         FROM users u ORDER BY u.created_at ASC`,
    ).all();
    return json({ items: results ?? [] });
  }

  if (path === '/api/admin/grant' && method === 'POST') {
    if (!user?.isOwner) return bad('Nincs jogosultságod.', 403);
    const body = await request.json().catch(() => null);
    const target = await env.DB.prepare('SELECT id, username FROM users WHERE username_lower = ?')
      .bind(String(body?.username ?? '').trim().toLowerCase())
      .first();
    if (!target) return bad('A felhasználó nem található.', 404);
    await env.DB.prepare('UPDATE users SET is_owner = 1 WHERE id = ?').bind(target.id).run();
    return json({ ok: true, username: target.username });
  }

  if (path === '/api/account' && method === 'DELETE') {
    if (!user) return bad('Ehhez be kell jelentkezned.', 401);
    const videos = await env.DB.prepare('SELECT media_key FROM videos WHERE user_id = ?').bind(user.id).all();
    await env.DB.batch([
      env.DB.prepare('DELETE FROM likes WHERE user_id = ?').bind(user.id),
      env.DB.prepare('DELETE FROM comments WHERE user_id = ?').bind(user.id),
      env.DB.prepare('DELETE FROM messages WHERE from_id = ? OR to_id = ?').bind(user.id, user.id),
      env.DB.prepare('DELETE FROM notifications WHERE user_id = ? OR actor_id = ?').bind(user.id, user.id),
      env.DB.prepare('DELETE FROM videos WHERE user_id = ?').bind(user.id),
      env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(user.id),
      env.DB.prepare('DELETE FROM users WHERE id = ?').bind(user.id),
    ]);
    for (const row of videos?.results ?? []) {
      if (row.media_key) await env.FILES.delete(row.media_key).catch(() => {});
    }
    return json({ ok: true }, 200, { 'set-cookie': sessionCookie('', 0) });
  }

  const adminUserMatch = path.match(/^\/api\/admin\/users\/([\w-]+)$/);
  if (adminUserMatch && method === 'DELETE') {
    if (!user?.isOwner) return bad('Nincs jogosultságod.', 403);
    const target = adminUserMatch[1];
    if (target === user.id) return bad('A saját fiókod nem törölheted.', 400);
    const videos = await env.DB.prepare('SELECT media_key FROM videos WHERE user_id = ?').bind(target).all();
    await env.DB.batch([
      env.DB.prepare('DELETE FROM likes WHERE user_id = ?').bind(target),
      env.DB.prepare('DELETE FROM comments WHERE user_id = ?').bind(target),
      env.DB.prepare('DELETE FROM messages WHERE from_id = ? OR to_id = ?').bind(target, target),
      env.DB.prepare('DELETE FROM notifications WHERE user_id = ? OR actor_id = ?').bind(target, target),
      env.DB.prepare('DELETE FROM videos WHERE user_id = ?').bind(target),
      env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(target),
      env.DB.prepare('DELETE FROM users WHERE id = ?').bind(target),
    ]);
    for (const row of videos?.results ?? []) {
      if (row.media_key) await env.FILES.delete(row.media_key).catch(() => {});
    }
    return json({ ok: true });
  }

  return bad('Ismeretlen végpont.', 404);
}

async function handleMedia(request, env, path) {
  const key = decodeURIComponent(path.slice('/media/'.length));
  if (!key) return new Response('Not found', { status: 404 });
  const range = request.headers.get('Range');
  const object = await env.FILES.get(key, range ? { range: request.headers } : undefined);
  if (!object) return new Response('Not found', { status: 404 });

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('etag', object.httpEtag);
  headers.set('cache-control', 'public, max-age=31536000');
  headers.set('accept-ranges', 'bytes');

  if (object.range && range) {
    const offset = object.range.offset ?? 0;
    const length = object.range.length ?? object.size - offset;
    headers.set('content-range', `bytes ${offset}-${offset + length - 1}/${object.size}`);
    headers.set('content-length', String(length));
    return new Response(object.body, { status: 206, headers });
  }

  headers.set('content-length', String(object.size));
  return new Response(object.body, { status: 200, headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith('/api/')) return await handleApi(request, env, url);
      if (url.pathname.startsWith('/media/')) return await handleMedia(request, env, url.pathname);
      return await env.ASSETS.fetch(request);
    } catch (error) {
      return json({ error: 'Szerverhiba', detail: String(error?.message ?? error) }, 500);
    }
  },
};

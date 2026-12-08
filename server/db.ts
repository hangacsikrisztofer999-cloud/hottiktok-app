import Database from 'libsql';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

const connectionString = process.env.DATABASE_URL || process.env.LAYERBASE_URL || '';
const useLayerbase = !!connectionString;

// A DATA_DIR / UPLOADS_DIR környezeti változóval a hoszting szolgáltató állandó kötetére
// (persistent volume) is tehetők az adatok. Alapértelmezésben a projektkönyvtár marad.
const dataDir = path.resolve(process.cwd(), process.env.DATA_DIR || (fs.existsSync('/var/data') ? '/var/data' : 'data'));
export const backupsDir = path.join(dataDir, 'backups');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}
if (!fs.existsSync(backupsDir)) {
  fs.mkdirSync(backupsDir, { recursive: true });
}

export const uploadsRoot = path.resolve(process.cwd(), process.env.UPLOADS_DIR || (fs.existsSync('/var/data') ? '/var/data/uploads' : 'uploads'));
export const avatarsDir = path.join(uploadsRoot, 'avatars');
export const coversDir = path.join(uploadsRoot, 'covers');
export const videosDir = path.join(uploadsRoot, 'videos');
export const thumbnailsDir = path.join(uploadsRoot, 'thumbnails');
export const chatMediaDir = path.join(uploadsRoot, 'chat');
export const communityMediaDir = path.join(uploadsRoot, 'community');
export const podcastMediaDir = path.join(uploadsRoot, 'podcasts');
export const voiceRoomsDir = path.join(uploadsRoot, 'voice-rooms');
export const studioDir = path.join(uploadsRoot, 'studio');
export const stickersDir = path.join(uploadsRoot, 'stickers');

for (const dir of [
  uploadsRoot,
  avatarsDir,
  coversDir,
  videosDir,
  thumbnailsDir,
  chatMediaDir,
  communityMediaDir,
  podcastMediaDir,
  voiceRoomsDir,
  studioDir,
  stickersDir,
]) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

const dbPath = path.join(dataDir, 'hotiktok.db');
const stagedRestorePath = `${dbPath}.restored`;
if (fs.existsSync(stagedRestorePath)) {
  try {
    for (const suffix of ['-wal', '-shm']) {
      if (fs.existsSync(`${dbPath}${suffix}`)) {
        fs.unlinkSync(`${dbPath}${suffix}`);
      }
    }
    fs.renameSync(stagedRestorePath, dbPath);
  } catch (err) {
    console.error('Staged database restore failed on startup:', err);
  }
}
const tursoUrl = process.env.TURSO_DATABASE_URL;
const tursoToken = process.env.TURSO_AUTH_TOKEN;
const dbOptions: { syncUrl?: string; authToken?: string; syncPeriod?: number } = {};
if (tursoUrl && tursoToken) {
  dbOptions.syncUrl = tursoUrl;
  dbOptions.authToken = tursoToken;
  // Periodikus szinkron nincs: a szinkron blokkolja az eseményhurkot, ami 1-4
  // másodperces válaszidőket okozott. Egy gépen minden írás áthalad ezen a
  // szerveren és a helyi másolatra is azonnal alkalmazódik, ezért futás közben
  // nincs szükség szinkronra; indításkor egyszer szinkronizálunk a felhővel.
  dbOptions.syncPeriod = 0;
}
// If migrating from node:sqlite, remove old db file that lacks libsql metadata
if (tursoUrl && tursoToken) {
  const metaPath = `${dbPath}-info`;
  if (fs.existsSync(dbPath) && !fs.existsSync(metaPath)) {
    for (const suffix of ['', '-wal', '-shm', '-info']) {
      const p = `${dbPath}${suffix}`;
      if (fs.existsSync(p)) {
        try { fs.unlinkSync(p); } catch { /* ignore */ }
      }
    }
    console.log('Removed old non-libsql database file for fresh Turso sync');
  }
}
// Beágyazott replica (helyi másolat) használata: az olvasások helyiek és
// gyorsak, a szinkron pedig ritkán (120 mp-enként) fut. A közvetlen (remote-only)
// mód minden lekérdezést hálózaton keresztül, blokkolóan végez, ezért lassabb.
// TURSO_REMOTE_ONLY=1 esetén váltható a közvetlen kapcsolatra.
const useRemoteOnly = Boolean(tursoUrl && tursoToken) && process.env.TURSO_REMOTE_ONLY === '1';

function makeLayerbaseDb(connStr: string) {
  const { Pool } = require('pg');
  const deasync = require('deasync');
  const pool = new Pool({
    connectionString: connStr,
    ssl: connStr.includes('sslmode=require') ? { rejectUnauthorized: false } : undefined,
    max: 20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });
  function convertPlaceholders(sql: string) {
    // SQLite -> Postgres compatibility
    sql = sql.replace(/INSERT\s+OR\s+IGNORE\s+INTO/gi, 'INSERT INTO');
    // Add ON CONFLICT DO NOTHING for INSERT statements that lack it
    if (/INSERT\s+INTO/i.test(sql) && !/ON\s+CONFLICT/i.test(sql)) {
      const trimmed = sql.trim();
      sql = trimmed + ' ON CONFLICT DO NOTHING';
    }
    let n = 0; let out = ''; let sq = false; let dq = false;
    for (let i = 0; i < sql.length; i++) {
      const ch = sql[i];
      if (ch === "'" && !dq) { sq = !sq; out += ch; }
      else if (ch === '"' && !sq) { dq = !dq; out += ch; }
      else if (ch === '?' && !sq && !dq) { out += '$' + (++n); }
      else { out += ch; }
    }
    return out;
  }
  function q(sql: string, params: any[]) {
    let result: any = null; let error: any = null; let done = false;
    pool.query(sql, params).then(function(r: any) { result = r; done = true; }).catch(function(e: any) { error = e; done = true; });
    deasync.loopWhile(function() { return !done; });
    if (error) throw error;
    return result;
  }
  return {
    prepare: function(sql: string) {
      const pgSql = convertPlaceholders(sql);
      return {
        get: function() { const r = q(pgSql, Array.prototype.slice.call(arguments)); return r ? r.rows[0] : undefined; },
        all: function() { const r = q(pgSql, Array.prototype.slice.call(arguments)); return r ? r.rows : []; },
        run: function() { const r = q(pgSql, Array.prototype.slice.call(arguments)); return { changes: r ? (r.rowCount || 0) : 0 }; },
      };
    },
    exec: function(sql: string) {
      // Run as a single multi-statement query for speed (pg supports this)
      const cleaned = sql.replace(/PRAGMA[^;]*;?/gi, "").trim();
      if (!cleaned) return;
      try { q(cleaned, []); } catch (err: any) {
        const msg = err.message || "";
        if (!msg.includes("already exists") && !msg.includes("duplicate")) {
          if (!msg.includes("no such column") && !msg.includes("duplicate column")) {
            console.error("DB exec error:", msg.slice(0, 200));
          }
        }
      }
    },
    sync: function() {},
    transaction: function(fn: any) {
      const self = this;
      return function() {
        self.exec('BEGIN');
        try { const r = fn.apply(null, arguments); self.exec('COMMIT'); return r; }
        catch (e) { self.exec('ROLLBACK'); throw e; }
      };
    },
  };
}

function openDatabase(): { db: any; mode: 'local' | 'replica' | 'remote' } {
  if (useLayerbase) {
    try {
      const db = makeLayerbaseDb(connectionString);
      db.exec('SELECT 1');
      console.log('Using Layerbase database (remote).');
      return { db: db, mode: 'remote' };
    } catch (err) {
      console.error('Layerbase connection failed, falling back to local SQLite:', err);
    }
  }
  // Direct remote-only connection
  if (useRemoteOnly) {
    try {
      return {
        db: new Database(tursoUrl as string, { authToken: tursoToken as string } as Database.Options),
        mode: 'remote',
      };
    } catch (err) {
      console.error('Remote Turso connection failed, falling back to local SQLite:', err);
    }
  }

  // Embedded replica (local + Turso sync)
  if (tursoUrl && tursoToken) {
    try {
      return { db: new Database(dbPath, dbOptions), mode: 'replica' };
    } catch (err) {
      console.error('Turso sync/connection failed (blocked or suspended?), falling back to local-only SQLite:', err);
      console.warn('TIP: Remove TURSO_DATABASE_URL and TURSO_AUTH_TOKEN env vars to disable Turso entirely.');
      // Remove sync metadata so the local DB opens cleanly without sync
      const metaPath = `${dbPath}-info`;
      if (fs.existsSync(metaPath)) {
        try { fs.unlinkSync(metaPath); } catch { /* ignore */ }
      }
    }
  }

  // Local-only
  return { db: new Database(dbPath, {}), mode: 'local' as const };
}

const _opened = openDatabase();
export const db = _opened.db;
export const dbMode: 'local' | 'replica' | 'remote' = _opened.mode;

// Warm up the connection and keep it alive (prevents Neon cold starts)
if (useLayerbase) {
  const warmUp = () => { try { db.exec("SELECT 1"); } catch { /* ignore */ } };
  warmUp();
  setInterval(warmUp, 4 * 60 * 1000);
  console.log("Neon keep-alive started (every 4 min).");
}

try {
  db.exec('PRAGMA foreign_keys = ON;');
} catch (err) {
  console.error('PRAGMA foreign_keys error (non-fatal):', err);
}

// Initial sync on startup only when using the embedded replica (and Turso is available)
if (dbMode === 'replica') {
  try {
    db.sync();
    console.log('Initial Turso sync completed');
  } catch (err) {
    console.error('Initial Turso sync error (falling back to local DB):', err);
    console.warn('TIP: If Turso is blocked/suspended, remove TURSO_DATABASE_URL and TURSO_AUTH_TOKEN env vars to use local SQLite only.');
  }
} else {
  console.log('Running with local SQLite only (no Turso sync configured).');
}

db.exec(`
  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    bio TEXT NOT NULL DEFAULT '',
    avatar_url TEXT NOT NULL DEFAULT '',
    cover_url TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT 'user',
    email_verified INTEGER NOT NULL DEFAULT 0,
    verification_code TEXT,
    verification_expires_at TEXT,
    reset_code TEXT,
    reset_expires_at TEXT,
    terms_accepted_at TEXT NOT NULL,
    is_banned INTEGER NOT NULL DEFAULT 0,
    ban_reason TEXT NOT NULL DEFAULT '',
    hocoins INTEGER NOT NULL DEFAULT 50,
    hopoints INTEGER NOT NULL DEFAULT 10,
    equipped_frame TEXT NOT NULL DEFAULT 'none',
    show_online_status INTEGER NOT NULL DEFAULT 1,
    allow_dms INTEGER NOT NULL DEFAULT 1,
    private_profile INTEGER NOT NULL DEFAULT 0,
    last_seen_at TEXT,
    last_daily_claim TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    admin_elevated INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS login_attempts (
    key TEXT PRIMARY KEY,
    attempts INTEGER NOT NULL DEFAULT 0,
    locked_until TEXT,
    last_attempt_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS videos (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    video_url TEXT NOT NULL,
    thumbnail_url TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    hashtags TEXT NOT NULL DEFAULT '[]',
    category TEXT NOT NULL DEFAULT 'Egyéb',
    views_count INTEGER NOT NULL DEFAULT 0,
    reply_to_comment_id TEXT,
    reply_to_video_id TEXT,
    reply_to_comment_text TEXT,
    reply_to_username TEXT,
    is_removed INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS video_likes (
    user_id TEXT NOT NULL,
    video_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, video_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS video_bookmarks (
    user_id TEXT NOT NULL,
    video_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, video_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS comments (
    id TEXT PRIMARY KEY,
    video_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    parent_comment_id TEXT,
    content TEXT NOT NULL,
    is_deleted INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS comment_likes (
    user_id TEXT NOT NULL,
    comment_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, comment_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (comment_id) REFERENCES comments(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS follows (
    follower_id TEXT NOT NULL,
    following_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (follower_id, following_id),
    FOREIGN KEY (follower_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (following_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS friendships (
    id TEXT PRIMARY KEY,
    requester_id TEXT NOT NULL,
    addressee_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    UNIQUE(requester_id, addressee_id),
    FOREIGN KEY (requester_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (addressee_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS blocks (
    blocker_id TEXT NOT NULL,
    blocked_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (blocker_id, blocked_id),
    FOREIGN KEY (blocker_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (blocked_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS mutes (
    muter_id TEXT NOT NULL,
    muted_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (muter_id, muted_id),
    FOREIGN KEY (muter_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (muted_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    sender_id TEXT NOT NULL,
    receiver_id TEXT NOT NULL,
    content TEXT NOT NULL,
    media_url TEXT NOT NULL DEFAULT '',
    media_type TEXT NOT NULL DEFAULT '',
    reply_to_id TEXT,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (receiver_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS message_reactions (
    message_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    emoji TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (message_id, user_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS chat_groups (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    owner_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS chat_group_members (
    group_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'member',
    joined_at TEXT NOT NULL,
    PRIMARY KEY (group_id, user_id),
    FOREIGN KEY (group_id) REFERENCES chat_groups(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS group_messages (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL,
    sender_id TEXT NOT NULL,
    content TEXT NOT NULL,
    media_url TEXT NOT NULL DEFAULT '',
    media_type TEXT NOT NULL DEFAULT '',
    reply_to_id TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (group_id) REFERENCES chat_groups(id) ON DELETE CASCADE,
    FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    actor_id TEXT NOT NULL,
    type TEXT NOT NULL,
    entity_id TEXT,
    message TEXT NOT NULL,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS reports (
    id TEXT PRIMARY KEY,
    reporter_id TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT NOT NULL,
    reason TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'open',
    resolved_by TEXT,
    resolved_at TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS banned_words (
    id TEXT PRIMARY KEY,
    word TEXT UNIQUE NOT NULL,
    added_by TEXT,
    created_at TEXT NOT NULL
  );

  -- COMMUNITY EXPERIENCES (HóTér, HóKlubok, HóSztori, HóKérdés, HóPárbaj, HóEsemények, HóKarácsonyfa)
  CREATE TABLE IF NOT EXISTS wall_posts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    club_id TEXT,
    content TEXT NOT NULL,
    media_url TEXT NOT NULL DEFAULT '',
    media_type TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS wall_post_likes (
    user_id TEXT NOT NULL,
    post_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, post_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (post_id) REFERENCES wall_posts(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS clubs (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Közösség',
    owner_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS club_members (
    club_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    joined_at TEXT NOT NULL,
    PRIMARY KEY (club_id, user_id),
    FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS stories (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    text_content TEXT NOT NULL DEFAULT '',
    media_url TEXT NOT NULL DEFAULT '',
    media_type TEXT NOT NULL DEFAULT 'text',
    bg_theme TEXT NOT NULL DEFAULT 'winter',
    views_count INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS polls (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    question TEXT NOT NULL,
    options_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS poll_votes (
    poll_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    option_index INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (poll_id, user_id),
    FOREIGN KEY (poll_id) REFERENCES polls(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS duels (
    id TEXT PRIMARY KEY,
    creator_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    hashtag TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (creator_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS duel_entries (
    id TEXT PRIMARY KEY,
    duel_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    entry_text TEXT NOT NULL,
    votes_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (duel_id) REFERENCES duels(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS duel_votes (
    duel_id TEXT NOT NULL,
    entry_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    PRIMARY KEY (duel_id, user_id),
    FOREIGN KEY (duel_id) REFERENCES duels(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY,
    creator_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    event_date TEXT NOT NULL,
    location TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (creator_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS event_rsvps (
    event_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (event_id, user_id),
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS tree_ornaments (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    color TEXT NOT NULL,
    message TEXT NOT NULL DEFAULT '',
    pos_x REAL NOT NULL,
    pos_y REAL NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  -- ECONOMY, BADGES & TRANSACTIONS
  CREATE TABLE IF NOT EXISTS user_inventory (
    user_id TEXT NOT NULL,
    item_id TEXT NOT NULL,
    purchased_at TEXT NOT NULL,
    PRIMARY KEY (user_id, item_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS coin_transactions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    amount INTEGER NOT NULL,
    kind TEXT NOT NULL,
    description TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS user_badges (
    user_id TEXT NOT NULL,
    badge_id TEXT NOT NULL,
    earned_at TEXT NOT NULL,
    PRIMARY KEY (user_id, badge_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS daily_task_claims (
    user_id TEXT NOT NULL,
    task_key TEXT NOT NULL,
    claim_date TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, task_key, claim_date),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  -- PORTAL: BLOG, PODCAST, MAP, ACADEMY, LIVE, SUPPORT, ANNOUNCEMENTS
  CREATE TABLE IF NOT EXISTS blog_posts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Közösség',
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS podcasts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    audio_url TEXT NOT NULL,
    plays_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS community_places (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    city TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Téli helyszín',
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS academy_lessons (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    content TEXT NOT NULL,
    level TEXT NOT NULL DEFAULT 'Kezdő',
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS academy_progress (
    user_id TEXT NOT NULL,
    lesson_id TEXT NOT NULL,
    completed_at TEXT NOT NULL,
    PRIMARY KEY (user_id, lesson_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (lesson_id) REFERENCES academy_lessons(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS live_streams (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    scheduled_for TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'tervezett',
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS live_sessions (
    id TEXT PRIMARY KEY,
    host_id TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'live',
    started_at TEXT NOT NULL,
    ended_at TEXT,
    peak_viewers INTEGER NOT NULL DEFAULT 0,
    total_coins INTEGER NOT NULL DEFAULT 0,
    gift_count INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (host_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS live_gift_catalog (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    emoji TEXT NOT NULL DEFAULT '🎁',
    price INTEGER NOT NULL,
    tier TEXT NOT NULL DEFAULT 'basic',
    animation TEXT NOT NULL DEFAULT 'float',
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS live_gift_transactions (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    sender_id TEXT NOT NULL,
    host_id TEXT NOT NULL,
    gift_id TEXT NOT NULL,
    gift_name TEXT NOT NULL DEFAULT '',
    quantity INTEGER NOT NULL DEFAULT 1,
    unit_price INTEGER NOT NULL,
    total_coins INTEGER NOT NULL,
    idempotency_key TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS live_chat_messages (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS support_tickets (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'support',
    subject TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    admin_reply TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS announcements (
    id TEXT PRIMARY KEY,
    author_id TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'news',
    created_at TEXT NOT NULL,
    FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE
  );

  -- OWNER / ADMIN RBAC, AUDIT LOGS, CUSTOM BADGES, WARNINGS, SYSTEM MESSAGES
  CREATE TABLE IF NOT EXISTS admin_permissions (
    user_id TEXT PRIMARY KEY,
    can_manage_users INTEGER NOT NULL DEFAULT 0,
    can_delete_videos INTEGER NOT NULL DEFAULT 0,
    can_moderate_comments INTEGER NOT NULL DEFAULT 0,
    can_manage_bans INTEGER NOT NULL DEFAULT 0,
    can_manage_reports INTEGER NOT NULL DEFAULT 0,
    can_grant_badges INTEGER NOT NULL DEFAULT 0,
    can_send_system_messages INTEGER NOT NULL DEFAULT 0,
    can_send_global_announcements INTEGER NOT NULL DEFAULT 0,
    can_edit_moderation INTEGER NOT NULL DEFAULT 0,
    can_view_settings INTEGER NOT NULL DEFAULT 0,
    can_edit_settings INTEGER NOT NULL DEFAULT 0,
    can_manage_admins INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS custom_badges (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '#38BDF8',
    icon TEXT NOT NULL DEFAULT 'award',
    is_temporary INTEGER NOT NULL DEFAULT 0,
    expires_days INTEGER,
    is_rare INTEGER NOT NULL DEFAULT 0,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS user_custom_badges (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    badge_id TEXT NOT NULL,
    granted_by TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    expires_at TEXT,
    created_at TEXT NOT NULL,
    UNIQUE(user_id, badge_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS user_warnings (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    issued_by TEXT NOT NULL,
    reason TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'warning',
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS admin_logs (
    id TEXT PRIMARY KEY,
    actor_id TEXT NOT NULL,
    actor_username TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL DEFAULT '',
    target_id TEXT,
    details TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS system_messages (
    id TEXT PRIMARY KEY,
    sender_id TEXT NOT NULL,
    recipient_id TEXT,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    is_global INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  -- EXPANDED COMMUNITY FEATURES: Hócsata, VIP klub, Hófesztivál, Közös videók, Rajongói klubok
  CREATE TABLE IF NOT EXISTS snow_battle_players (
    user_id TEXT PRIMARY KEY,
    team TEXT NOT NULL,
    score INTEGER NOT NULL DEFAULT 0,
    throws_count INTEGER NOT NULL DEFAULT 0,
    last_throw_at TEXT,
    joined_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS vip_posts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS festival_checkins (
    user_id TEXT NOT NULL,
    activity_key TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, activity_key),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS collab_videos (
    id TEXT PRIMARY KEY,
    creator_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    video_id TEXT,
    status TEXT NOT NULL DEFAULT 'nyitott',
    created_at TEXT NOT NULL,
    FOREIGN KEY (creator_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS collab_participants (
    collab_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    role_note TEXT NOT NULL DEFAULT '',
    joined_at TEXT NOT NULL,
    PRIMARY KEY (collab_id, user_id),
    FOREIGN KEY (collab_id) REFERENCES collab_videos(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS fan_clubs (
    id TEXT PRIMARY KEY,
    creator_id TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (creator_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS fan_club_members (
    fan_club_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    joined_at TEXT NOT NULL,
    PRIMARY KEY (fan_club_id, user_id),
    FOREIGN KEY (fan_club_id) REFERENCES fan_clubs(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS fan_club_messages (
    id TEXT PRIMARY KEY,
    fan_club_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (fan_club_id) REFERENCES fan_clubs(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  -- ROLES, COIN WALLETS, HUF PACKAGES, PAYMENTS, REFUNDS, SHOP, LOGS & WEB PUSH
  CREATE TABLE IF NOT EXISTS user_roles (
    user_id TEXT PRIMARY KEY,
    role TEXT NOT NULL DEFAULT 'user',
    assigned_by TEXT,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS coin_wallets (
    user_id TEXT PRIMARY KEY,
    balance INTEGER NOT NULL DEFAULT 50,
    total_purchased INTEGER NOT NULL DEFAULT 0,
    total_spent INTEGER NOT NULL DEFAULT 0,
    total_gifted_sent INTEGER NOT NULL DEFAULT 0,
    total_gifted_received INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS coin_packages (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    coins_amount INTEGER NOT NULL,
    bonus_coins INTEGER NOT NULL DEFAULT 0,
    price_huf INTEGER NOT NULL,
    sale_price_huf INTEGER,
    badge_text TEXT NOT NULL DEFAULT '',
    is_active INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    package_id TEXT,
    provider TEXT NOT NULL DEFAULT 'stripe',
    provider_session_id TEXT UNIQUE,
    provider_tx_id TEXT UNIQUE,
    mode TEXT NOT NULL DEFAULT 'test',
    is_test INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'pending',
    currency TEXT NOT NULL DEFAULT 'HUF',
    amount_huf INTEGER NOT NULL,
    fee_huf INTEGER NOT NULL DEFAULT 0,
    net_huf INTEGER NOT NULL DEFAULT 0,
    coins_amount INTEGER NOT NULL,
    credited INTEGER NOT NULL DEFAULT 0,
    credited_at TEXT,
    payout_status TEXT NOT NULL DEFAULT 'test_only',
    failure_reason TEXT NOT NULL DEFAULT '',
    metadata_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS refunds (
    id TEXT PRIMARY KEY,
    payment_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    admin_id TEXT NOT NULL,
    amount_huf INTEGER NOT NULL,
    coins_reversed INTEGER NOT NULL DEFAULT 0,
    reason TEXT NOT NULL DEFAULT '',
    provider_refund_id TEXT NOT NULL DEFAULT '',
    is_test INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    FOREIGN KEY (payment_id) REFERENCES payments(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS virtual_items (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    price_coins INTEGER NOT NULL,
    image_url TEXT NOT NULL DEFAULT '',
    is_consumable INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS purchases (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    item_id TEXT NOT NULL,
    item_name TEXT NOT NULL,
    item_type TEXT NOT NULL,
    coins_spent INTEGER NOT NULL,
    target_video_id TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS login_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    identifier TEXT NOT NULL,
    ip_address TEXT NOT NULL,
    user_agent TEXT NOT NULL DEFAULT '',
    success INTEGER NOT NULL DEFAULT 0,
    failure_reason TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS notification_preferences (
    user_id TEXT PRIMARY KEY,
    followers INTEGER NOT NULL DEFAULT 1,
    messages INTEGER NOT NULL DEFAULT 1,
    comments INTEGER NOT NULL DEFAULT 1,
    gifts INTEGER NOT NULL DEFAULT 1,
    payments INTEGER NOT NULL DEFAULT 1,
    announcements INTEGER NOT NULL DEFAULT 1,
    push_enabled INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS push_subscriptions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    endpoint TEXT UNIQUE NOT NULL,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    user_agent TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS conversation_settings (
    user_id TEXT NOT NULL,
    partner_id TEXT NOT NULL,
    is_archived INTEGER NOT NULL DEFAULT 0,
    is_muted INTEGER NOT NULL DEFAULT 0,
    deleted_before_at TEXT,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (user_id, partner_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (partner_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS promo_codes (
    id TEXT PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    discount_percent INTEGER NOT NULL DEFAULT 0,
    bonus_coins INTEGER NOT NULL DEFAULT 0,
    max_uses INTEGER NOT NULL DEFAULT 0,
    used_count INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS promo_redemptions (
    id TEXT PRIMARY KEY,
    promo_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    payment_id TEXT,
    created_at TEXT NOT NULL,
    UNIQUE(promo_id, user_id),
    FOREIGN KEY (promo_id) REFERENCES promo_codes(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS subscription_plans (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    price_huf INTEGER NOT NULL,
    price_coins INTEGER NOT NULL DEFAULT 0,
    duration_days INTEGER NOT NULL DEFAULT 30,
    features_json TEXT NOT NULL DEFAULT '[]',
    is_active INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS user_subscriptions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    plan_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    started_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    payment_ref TEXT NOT NULL DEFAULT '',
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (plan_id) REFERENCES subscription_plans(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS ad_placements (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    cta_label TEXT NOT NULL DEFAULT 'Megnézem',
    cta_url TEXT NOT NULL DEFAULT '',
    placement TEXT NOT NULL DEFAULT 'portal',
    is_active INTEGER NOT NULL DEFAULT 1,
    impressions INTEGER NOT NULL DEFAULT 0,
    clicks INTEGER NOT NULL DEFAULT 0,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS system_errors (
    id TEXT PRIMARY KEY,
    source TEXT NOT NULL,
    message TEXT NOT NULL,
    stack TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS call_logs (
    id TEXT PRIMARY KEY,
    caller_id TEXT NOT NULL,
    callee_id TEXT NOT NULL,
    call_type TEXT NOT NULL DEFAULT 'audio',
    status TEXT NOT NULL,
    duration_sec INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (caller_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (callee_id) REFERENCES users(id) ON DELETE CASCADE
  );

  -- 21-MODULE COMMUNITY, VIRTUAL WORLD, WELLBEING, CREATOR SUPPORT & GOVERNANCE TABLES
  CREATE TABLE IF NOT EXISTS video_chain_saves (
    user_id TEXT NOT NULL,
    chain_root_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, chain_root_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS voice_rooms (
    id TEXT PRIMARY KEY,
    creator_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    is_private INTEGER NOT NULL DEFAULT 0,
    is_closed INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (creator_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS voice_room_members (
    room_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'member',
    is_muted INTEGER NOT NULL DEFAULT 0,
    is_banned INTEGER NOT NULL DEFAULT 0,
    joined_at TEXT NOT NULL,
    PRIMARY KEY (room_id, user_id),
    FOREIGN KEY (room_id) REFERENCES voice_rooms(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS voice_room_messages (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    audio_url TEXT NOT NULL,
    duration_sec REAL NOT NULL DEFAULT 0,
    caption TEXT NOT NULL DEFAULT '',
    is_deleted INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (room_id) REFERENCES voice_rooms(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS live_rooms (
    id TEXT PRIMARY KEY,
    host_id TEXT NOT NULL,
    title TEXT NOT NULL,
    topic TEXT NOT NULL DEFAULT '',
    is_private INTEGER NOT NULL DEFAULT 0,
    max_participants INTEGER NOT NULL DEFAULT 12,
    is_closed INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (host_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS live_room_participants (
    room_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'speaker',
    is_muted INTEGER NOT NULL DEFAULT 0,
    is_banned INTEGER NOT NULL DEFAULT 0,
    joined_at TEXT NOT NULL,
    PRIMARY KEY (room_id, user_id),
    FOREIGN KEY (room_id) REFERENCES live_rooms(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS virtual_rooms (
    user_id TEXT PRIMARY KEY,
    theme TEXT NOT NULL DEFAULT 'cabin',
    wall_color TEXT NOT NULL DEFAULT '#1E3A5F',
    floor_style TEXT NOT NULL DEFAULT 'wood',
    bg_style TEXT NOT NULL DEFAULT 'snowfall',
    items_json TEXT NOT NULL DEFAULT '[]',
    privacy TEXT NOT NULL DEFAULT 'friends',
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS virtual_room_visits (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    visitor_id TEXT NOT NULL,
    visited_at TEXT NOT NULL,
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (visitor_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS snow_worlds (
    user_id TEXT PRIMARY KEY,
    world_name TEXT NOT NULL DEFAULT 'Téli Falucskám',
    weather TEXT NOT NULL DEFAULT 'snowfall',
    time_of_day TEXT NOT NULL DEFAULT 'night',
    elements_json TEXT NOT NULL DEFAULT '[]',
    privacy TEXT NOT NULL DEFAULT 'friends',
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS snow_world_visits (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    visitor_id TEXT NOT NULL,
    visited_at TEXT NOT NULL,
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (visitor_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS virtual_pets (
    user_id TEXT PRIMARY KEY,
    species TEXT NOT NULL,
    name TEXT NOT NULL,
    hunger INTEGER NOT NULL DEFAULT 80,
    thirst INTEGER NOT NULL DEFAULT 80,
    hygiene INTEGER NOT NULL DEFAULT 80,
    energy INTEGER NOT NULL DEFAULT 85,
    mood INTEGER NOT NULL DEFAULT 85,
    xp INTEGER NOT NULL DEFAULT 0,
    level INTEGER NOT NULL DEFAULT 1,
    equipped_accessory TEXT NOT NULL DEFAULT 'none',
    unlocked_accessories_json TEXT NOT NULL DEFAULT '["none","scarf_blue"]',
    last_care_at TEXT NOT NULL,
    last_daily_care_date TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS snowflakes_catalog (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    rarity TEXT NOT NULL,
    icon TEXT NOT NULL,
    color TEXT NOT NULL,
    unlock_hint TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS user_snowflakes (
    user_id TEXT NOT NULL,
    snowflake_id TEXT NOT NULL,
    earned_at TEXT NOT NULL,
    is_favorite INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, snowflake_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (snowflake_id) REFERENCES snowflakes_catalog(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS secret_islands (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    biome TEXT NOT NULL,
    riddle TEXT NOT NULL,
    answer_hash TEXT NOT NULL,
    unlock_requirement_type TEXT NOT NULL,
    unlock_requirement_value INTEGER NOT NULL DEFAULT 0,
    reward_coins INTEGER NOT NULL DEFAULT 40,
    reward_snowflake_id TEXT,
    treasures_json TEXT NOT NULL DEFAULT '[]',
    sort_order INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS user_island_progress (
    user_id TEXT NOT NULL,
    island_id TEXT NOT NULL,
    unlocked_at TEXT NOT NULL,
    clues_found_json TEXT NOT NULL DEFAULT '[]',
    completed_at TEXT,
    coop_partner_id TEXT,
    PRIMARY KEY (user_id, island_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (island_id) REFERENCES secret_islands(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS quest_completions (
    user_id TEXT NOT NULL,
    quest_key TEXT NOT NULL,
    period_key TEXT NOT NULL,
    reward_coins INTEGER NOT NULL DEFAULT 0,
    reward_points INTEGER NOT NULL DEFAULT 0,
    completed_at TEXT NOT NULL,
    PRIMARY KEY (user_id, quest_key, period_key),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS mystery_rooms (
    id TEXT PRIMARY KEY,
    creator_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    theme TEXT NOT NULL DEFAULT 'frost_castle',
    difficulty TEXT NOT NULL DEFAULT 'közepes',
    is_official INTEGER NOT NULL DEFAULT 0,
    puzzles_json TEXT NOT NULL DEFAULT '[]',
    reward_coins INTEGER NOT NULL DEFAULT 50,
    reward_snowflake_id TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS mystery_sessions (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    coop_partner_id TEXT,
    solved_steps_json TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'active',
    started_at TEXT NOT NULL,
    completed_at TEXT,
    elapsed_sec INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (room_id) REFERENCES mystery_rooms(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS confidence_goals (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    topic_id TEXT NOT NULL,
    title TEXT NOT NULL,
    is_completed INTEGER NOT NULL DEFAULT 0,
    target_date TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS confidence_journal (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    topic_id TEXT NOT NULL,
    mood TEXT NOT NULL DEFAULT 'nyugodt',
    content TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS creator_support_settings (
    user_id TEXT PRIMARY KEY,
    support_enabled INTEGER NOT NULL DEFAULT 1,
    thank_you_message TEXT NOT NULL DEFAULT 'Köszönöm szépen a támogatásodat! ❄️',
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS creator_supports (
    id TEXT PRIMARY KEY,
    supporter_id TEXT NOT NULL,
    creator_id TEXT NOT NULL,
    amount_coins INTEGER NOT NULL DEFAULT 0,
    amount_huf INTEGER NOT NULL DEFAULT 0,
    fee_huf INTEGER NOT NULL DEFAULT 0,
    net_huf INTEGER NOT NULL DEFAULT 0,
    mode TEXT NOT NULL DEFAULT 'coins',
    status TEXT NOT NULL DEFAULT 'completed',
    message TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (supporter_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (creator_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS mod_tasks (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    assigned_to TEXT NOT NULL,
    assigned_by TEXT NOT NULL,
    priority TEXT NOT NULL DEFAULT 'normal',
    status TEXT NOT NULL DEFAULT 'open',
    due_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (assigned_to) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (assigned_by) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_videos_created ON videos(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_videos_user ON videos(user_id);
  CREATE INDEX IF NOT EXISTS idx_comments_video ON comments(video_id, created_at ASC);
  CREATE INDEX IF NOT EXISTS idx_messages_pair ON messages(sender_id, receiver_id, created_at ASC);
  CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_admin_logs_created ON admin_logs(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_payments_user ON payments(user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status, is_test, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_login_logs_created ON login_logs(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_purchases_user ON purchases(user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id, expires_at DESC);
  CREATE INDEX IF NOT EXISTS idx_voice_msgs_room ON voice_room_messages(room_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_creator_supports_creator ON creator_supports(creator_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_mod_tasks_assignee ON mod_tasks(assigned_to, status);

  -- DESIGN STUDIO, NO-CODE PAGE BUILDER, ICON STUDIO & APP MAP
  CREATE TABLE IF NOT EXISTS studio_pages (
    id TEXT PRIMARY KEY,
    slug TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    subtitle TEXT NOT NULL DEFAULT '',
    template_key TEXT NOT NULL DEFAULT 'blank',
    layout_mode TEXT NOT NULL DEFAULT 'stack',
    background_style TEXT NOT NULL DEFAULT 'winter_frost',
    icon_key TEXT NOT NULL DEFAULT 'nav_custom',
    is_visible_in_menu INTEGER NOT NULL DEFAULT 1,
    required_role TEXT NOT NULL DEFAULT 'all',
    blocks_draft_json TEXT NOT NULL DEFAULT '[]',
    blocks_published_json TEXT NOT NULL DEFAULT '[]',
    page_styles_draft_json TEXT NOT NULL DEFAULT '{}',
    page_styles_published_json TEXT NOT NULL DEFAULT '{}',
    is_published INTEGER NOT NULL DEFAULT 0,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS studio_elements (
    id TEXT PRIMARY KEY,
    page_key TEXT NOT NULL,
    region TEXT NOT NULL DEFAULT 'main',
    element_type TEXT NOT NULL,
    label TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_visible INTEGER NOT NULL DEFAULT 1,
    draft_config_json TEXT NOT NULL DEFAULT '{}',
    published_config_json TEXT,
    draft_styles_json TEXT NOT NULL DEFAULT '{}',
    published_styles_json TEXT,
    is_published INTEGER NOT NULL DEFAULT 0,
    updated_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS studio_icons (
    icon_key TEXT PRIMARY KEY,
    category TEXT NOT NULL,
    label TEXT NOT NULL,
    source_type TEXT NOT NULL DEFAULT 'builtin',
    svg_markup TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL DEFAULT '',
    draft_style_json TEXT NOT NULL DEFAULT '{}',
    published_style_json TEXT NOT NULL DEFAULT '{}',
    previous_backup_json TEXT NOT NULL DEFAULT '{}',
    is_published INTEGER NOT NULL DEFAULT 1,
    updated_by TEXT NOT NULL DEFAULT 'system',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS studio_menus (
    id TEXT PRIMARY KEY,
    location TEXT NOT NULL DEFAULT 'sidebar',
    label TEXT NOT NULL,
    icon_key TEXT NOT NULL DEFAULT 'nav_home',
    target_tab TEXT NOT NULL,
    badge_text TEXT NOT NULL DEFAULT '',
    required_role TEXT NOT NULL DEFAULT 'all',
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_visible INTEGER NOT NULL DEFAULT 1,
    is_custom INTEGER NOT NULL DEFAULT 0,
    is_published INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS studio_media (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'general',
    file_url TEXT NOT NULL,
    mime_type TEXT NOT NULL DEFAULT '',
    size_bytes INTEGER NOT NULL DEFAULT 0,
    uploaded_by TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS studio_versions (
    id TEXT PRIMARY KEY,
    version_type TEXT NOT NULL DEFAULT 'publish',
    note TEXT NOT NULL DEFAULT '',
    snapshot_json TEXT NOT NULL,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS app_features_registry (
    feature_key TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    location TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active',
    required_role TEXT NOT NULL DEFAULT 'all',
    target_tab TEXT NOT NULL DEFAULT '',
    icon_key TEXT NOT NULL DEFAULT 'nav_home',
    connected_keys_json TEXT NOT NULL DEFAULT '[]',
    is_builtin INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL
  );

  -- GOVERNANCE: TELEMETRY, SECURITY EVENTS & INCIDENTS, ABUSE ALERTS, CHANGELOG, LABS, BULK APPROVALS
  CREATE TABLE IF NOT EXISTS system_telemetry (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    route TEXT NOT NULL DEFAULT '',
    status_code INTEGER NOT NULL DEFAULT 200,
    duration_ms REAL NOT NULL DEFAULT 0,
    message TEXT NOT NULL DEFAULT '',
    user_id TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS security_events (
    id TEXT PRIMARY KEY,
    severity TEXT NOT NULL DEFAULT 'medium',
    event_type TEXT NOT NULL,
    ip_address TEXT NOT NULL DEFAULT '',
    user_id TEXT,
    identifier TEXT NOT NULL DEFAULT '',
    details TEXT NOT NULL DEFAULT '',
    resolved INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS security_incidents (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'medium',
    status TEXT NOT NULL DEFAULT 'open',
    summary TEXT NOT NULL DEFAULT '',
    owner_note TEXT NOT NULL DEFAULT '',
    resolved_by TEXT,
    resolved_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS abuse_alert_rules (
    id TEXT PRIMARY KEY,
    rule_key TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    threshold_count INTEGER NOT NULL DEFAULT 5,
    window_minutes INTEGER NOT NULL DEFAULT 10,
    severity TEXT NOT NULL DEFAULT 'high',
    is_enabled INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS abuse_alerts (
    id TEXT PRIMARY KEY,
    rule_key TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'high',
    user_id TEXT,
    username TEXT NOT NULL DEFAULT '',
    details TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'open',
    resolved_by TEXT,
    resolved_at TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS changelog_entries (
    id TEXT PRIMARY KEY,
    version TEXT NOT NULL DEFAULT 'v2.0',
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    visibility TEXT NOT NULL DEFAULT 'public',
    author_id TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS lab_flags (
    key TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    enabled INTEGER NOT NULL DEFAULT 0,
    rollout_percent INTEGER NOT NULL DEFAULT 100,
    updated_by TEXT NOT NULL DEFAULT 'system',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS bulk_action_approvals (
    id TEXT PRIMARY KEY,
    action_type TEXT NOT NULL,
    summary TEXT NOT NULL,
    payload_json TEXT NOT NULL DEFAULT '{}',
    requested_by TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    approved_by TEXT,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    resolved_at TEXT
  );

  -- STICKERS & EMOJI STUDIO
  CREATE TABLE IF NOT EXISTS sticker_packs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    is_official INTEGER NOT NULL DEFAULT 0,
    is_public INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS stickers (
    id TEXT PRIMARY KEY,
    pack_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    image_url TEXT NOT NULL,
    tags TEXT NOT NULL DEFAULT '',
    is_official INTEGER NOT NULL DEFAULT 0,
    is_removed INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (pack_id) REFERENCES sticker_packs(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS sticker_favorites (
    user_id TEXT NOT NULL,
    sticker_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, sticker_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (sticker_id) REFERENCES stickers(id) ON DELETE CASCADE
  );

  -- MODERATION: SHIFTS, AUTOMOD RULES, APPEALS
  CREATE TABLE IF NOT EXISTS mod_shifts (
    id TEXT PRIMARY KEY,
    moderator_id TEXT NOT NULL,
    shift_date TEXT NOT NULL,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (moderator_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS auto_mod_rules (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    rule_type TEXT NOT NULL,
    pattern TEXT NOT NULL DEFAULT '',
    action TEXT NOT NULL DEFAULT 'flag_review',
    severity TEXT NOT NULL DEFAULT 'medium',
    is_active INTEGER NOT NULL DEFAULT 1,
    hits_count INTEGER NOT NULL DEFAULT 0,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS appeals (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    sanction_type TEXT NOT NULL DEFAULT 'ban',
    sanction_ref_id TEXT,
    reason TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    mod_note TEXT NOT NULL DEFAULT '',
    reviewed_by TEXT,
    reviewed_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  -- WEEKLY CREATOR CONTESTS (#15)
  CREATE TABLE IF NOT EXISTS weekly_contests (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    theme TEXT NOT NULL,
    description TEXT NOT NULL,
    rules_text TEXT NOT NULL DEFAULT '',
    cover_url TEXT NOT NULL DEFAULT '',
    start_at TEXT NOT NULL,
    end_at TEXT NOT NULL,
    voting_end_at TEXT NOT NULL,
    max_entries_per_user INTEGER NOT NULL DEFAULT 1,
    reward_coins INTEGER NOT NULL DEFAULT 150,
    reward_badge_name TEXT NOT NULL DEFAULT 'Heti Alkotó Bajnok',
    status TEXT NOT NULL DEFAULT 'active',
    winner_entry_id TEXT,
    winner_user_id TEXT,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS contest_entries (
    id TEXT PRIMARY KEY,
    contest_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    video_id TEXT,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    media_url TEXT NOT NULL DEFAULT '',
    votes_count INTEGER NOT NULL DEFAULT 0,
    is_removed INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (contest_id) REFERENCES weekly_contests(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS contest_votes (
    contest_id TEXT NOT NULL,
    entry_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    ip_address TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    PRIMARY KEY (contest_id, user_id),
    FOREIGN KEY (contest_id) REFERENCES weekly_contests(id) ON DELETE CASCADE,
    FOREIGN KEY (entry_id) REFERENCES contest_entries(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  -- TRUST CENTER: TIMED DATA EXPORTS, REVERSIBLE DELETION & EDITOR PERMISSIONS
  CREATE TABLE IF NOT EXISTS data_export_tokens (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    downloaded_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS deletion_requests (
    id TEXT PRIMARY KEY,
    user_id TEXT UNIQUE NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    scheduled_for TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS user_editor_permissions (
    user_id TEXT PRIMARY KEY,
    can_edit_blog INTEGER NOT NULL DEFAULT 0,
    can_edit_announcements INTEGER NOT NULL DEFAULT 0,
    can_edit_podcast INTEGER NOT NULL DEFAULT 0,
    can_edit_academy INTEGER NOT NULL DEFAULT 0,
    can_edit_map INTEGER NOT NULL DEFAULT 0,
    can_edit_archive INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_telemetry_created ON system_telemetry(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_security_events_created ON security_events(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_appeals_user ON appeals(user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_stickers_pack ON stickers(pack_id, is_removed);
  CREATE INDEX IF NOT EXISTS idx_contest_entries_contest ON contest_entries(contest_id, votes_count DESC);
`);

// Safe incremental migrations for existing databases
const migrations = [
  "ALTER TABLE users ADD COLUMN cover_url TEXT NOT NULL DEFAULT ''",
  'ALTER TABLE users ADD COLUMN hocoins INTEGER NOT NULL DEFAULT 50',
  'ALTER TABLE users ADD COLUMN hopoints INTEGER NOT NULL DEFAULT 10',
  "ALTER TABLE users ADD COLUMN equipped_frame TEXT NOT NULL DEFAULT 'none'",
  "ALTER TABLE users ADD COLUMN profile_bg TEXT NOT NULL DEFAULT 'default'",
  "ALTER TABLE users ADD COLUMN video_frame TEXT NOT NULL DEFAULT 'none'",
  "ALTER TABLE users ADD COLUMN snow_profile_theme TEXT NOT NULL DEFAULT 'classic'",
  'ALTER TABLE users ADD COLUMN show_online_status INTEGER NOT NULL DEFAULT 1',
  'ALTER TABLE users ADD COLUMN allow_dms INTEGER NOT NULL DEFAULT 1',
  'ALTER TABLE users ADD COLUMN private_profile INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE users ADD COLUMN last_seen_at TEXT',
  'ALTER TABLE users ADD COLUMN last_daily_claim TEXT',
  'ALTER TABLE users ADD COLUMN ban_until TEXT',
  'ALTER TABLE users ADD COLUMN warnings_count INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE users ADD COLUMN last_daily_gift TEXT',
  'ALTER TABLE users ADD COLUMN is_verified_creator INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE users ADD COLUMN is_locked INTEGER NOT NULL DEFAULT 0',
  "ALTER TABLE users ADD COLUMN lock_reason TEXT NOT NULL DEFAULT ''",
  'ALTER TABLE users ADD COLUMN owner_totp_secret TEXT',
  'ALTER TABLE users ADD COLUMN owner_totp_enabled INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE users ADD COLUMN is_premium INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE users ADD COLUMN premium_until TEXT',
  'ALTER TABLE users ADD COLUMN premium_plan TEXT',
  'ALTER TABLE users ADD COLUMN live_restricted INTEGER NOT NULL DEFAULT 0',
  "ALTER TABLE users ADD COLUMN live_restriction_reason TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE sessions ADD COLUMN device_label TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE sessions ADD COLUMN ip_address TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE sessions ADD COLUMN user_agent TEXT NOT NULL DEFAULT ''",
  'ALTER TABLE sessions ADD COLUMN last_active_at TEXT',
  'ALTER TABLE sessions ADD COLUMN revoked INTEGER NOT NULL DEFAULT 0',
  "ALTER TABLE messages ADD COLUMN media_url TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE messages ADD COLUMN media_type TEXT NOT NULL DEFAULT ''",
  'ALTER TABLE messages ADD COLUMN reply_to_id TEXT',
  'ALTER TABLE messages ADD COLUMN delivered_at TEXT',
  'ALTER TABLE messages ADD COLUMN read_at TEXT',
  'ALTER TABLE messages ADD COLUMN edited_at TEXT',
  'ALTER TABLE messages ADD COLUMN is_deleted INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE messages ADD COLUMN forwarded_from_id TEXT',
  "ALTER TABLE messages ADD COLUMN attachment_name TEXT NOT NULL DEFAULT ''",
  'ALTER TABLE messages ADD COLUMN attachment_size INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE messages ADD COLUMN duration_sec REAL NOT NULL DEFAULT 0',
  'ALTER TABLE group_messages ADD COLUMN edited_at TEXT',
  'ALTER TABLE group_messages ADD COLUMN is_deleted INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE group_messages ADD COLUMN forwarded_from_id TEXT',
  "ALTER TABLE group_messages ADD COLUMN attachment_name TEXT NOT NULL DEFAULT ''",
  'ALTER TABLE group_messages ADD COLUMN attachment_size INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE group_messages ADD COLUMN duration_sec REAL NOT NULL DEFAULT 0',
  "ALTER TABLE chat_groups ADD COLUMN avatar_url TEXT NOT NULL DEFAULT ''",
  'ALTER TABLE videos ADD COLUMN featured_until TEXT',
  'ALTER TABLE videos ADD COLUMN parent_video_id TEXT',
  'ALTER TABLE videos ADD COLUMN chain_root_id TEXT',
  "ALTER TABLE users ADD COLUMN profile_visibility TEXT NOT NULL DEFAULT 'public'",
  "ALTER TABLE users ADD COLUMN videos_visibility TEXT NOT NULL DEFAULT 'public'",
  "ALTER TABLE users ADD COLUMN who_can_dm TEXT NOT NULL DEFAULT 'everyone'",
  "ALTER TABLE users ADD COLUMN who_can_friend TEXT NOT NULL DEFAULT 'everyone'",
  "ALTER TABLE users ADD COLUMN who_visits_room TEXT NOT NULL DEFAULT 'friends'",
  "ALTER TABLE users ADD COLUMN who_visits_world TEXT NOT NULL DEFAULT 'friends'",
  'ALTER TABLE users ADD COLUMN discoverable_in_friends INTEGER NOT NULL DEFAULT 1',
  "ALTER TABLE users ADD COLUMN interests_json TEXT NOT NULL DEFAULT '[]'",
  "ALTER TABLE users ADD COLUMN privacy_consents_json TEXT NOT NULL DEFAULT '{}'",
  "ALTER TABLE reports ADD COLUMN category TEXT NOT NULL DEFAULT 'general'",
  "ALTER TABLE reports ADD COLUMN priority TEXT NOT NULL DEFAULT 'normal'",
  "ALTER TABLE support_tickets ADD COLUMN priority TEXT NOT NULL DEFAULT 'normal'",
  "ALTER TABLE reports ADD COLUMN mod_note TEXT NOT NULL DEFAULT ''",
  'ALTER TABLE reports ADD COLUMN assigned_to TEXT',
  "ALTER TABLE announcements ADD COLUMN image_url TEXT NOT NULL DEFAULT ''",
  'ALTER TABLE announcements ADD COLUMN is_featured INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE announcements ADD COLUMN starts_at TEXT',
  'ALTER TABLE announcements ADD COLUMN expires_at TEXT',
  'ALTER TABLE announcements ADD COLUMN updated_at TEXT',
  'ALTER TABLE users ADD COLUMN totp_secret TEXT',
  'ALTER TABLE users ADD COLUMN totp_enabled INTEGER NOT NULL DEFAULT 0',
  "ALTER TABLE comments ADD COLUMN sticker_id TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE comments ADD COLUMN sticker_url TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE messages ADD COLUMN sticker_id TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE group_messages ADD COLUMN sticker_id TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE blog_posts ADD COLUMN summary TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE blog_posts ADD COLUMN cover_url TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE blog_posts ADD COLUMN status TEXT NOT NULL DEFAULT 'published'",
  'ALTER TABLE blog_posts ADD COLUMN updated_at TEXT',
  "ALTER TABLE podcasts ADD COLUMN cover_url TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE podcasts ADD COLUMN category TEXT NOT NULL DEFAULT 'Téli beszélgetés'",
  "ALTER TABLE podcasts ADD COLUMN duration_text TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE academy_lessons ADD COLUMN category TEXT NOT NULL DEFAULT 'Alkotói útmutató'",
  "ALTER TABLE academy_lessons ADD COLUMN status TEXT NOT NULL DEFAULT 'published'",
  "ALTER TABLE community_places ADD COLUMN zone TEXT NOT NULL DEFAULT 'Főterület'",
  "ALTER TABLE community_places ADD COLUMN icon TEXT NOT NULL DEFAULT 'sparkles'",
  'ALTER TABLE community_places ADD COLUMN is_featured INTEGER NOT NULL DEFAULT 0',
];
for (const sql of migrations) {
  try {
    db.exec(sql);
  } catch {
    // Column already exists
  }
}

// Backfill user_roles, coin_wallets, and notification_preferences for existing accounts without touching data
const nowInitIso = new Date().toISOString();
db.prepare(
  `INSERT INTO user_roles (user_id, role, updated_at) ON CONFLICT(user_id) DO NOTHING
   SELECT id, role, COALESCE(created_at, ?) FROM users`
).run(nowInitIso);
db.prepare(
  `INSERT INTO coin_wallets (user_id, balance, updated_at) ON CONFLICT(user_id) DO NOTHING
   SELECT id, hocoins, COALESCE(created_at, ?) FROM users`
).run(nowInitIso);
db.prepare(
  `INSERT INTO notification_preferences (user_id, updated_at) ON CONFLICT(user_id) DO NOTHING
   SELECT id, COALESCE(created_at, ?) FROM users`
).run(nowInitIso);

// Seed baseline banned words & default weather/platform settings
const bannedCountRow = db.prepare('SELECT COUNT(*) as count FROM banned_words').get() as { count: number };
if (bannedCountRow.count === 0) {
  const defaultWords = ['spamlink', 'scam', 'phishing', 'gyűlöletbeszéd', 'zaklatás', 'fenyegetés'];
  const insertWord = db.prepare('INSERT INTO banned_words (id, word, added_by, created_at) ON CONFLICT(id) DO NOTHING VALUES (?, ?, ?, ?)');
  const now = new Date().toISOString();
  for (const w of defaultWords) {
    insertWord.run(crypto.randomUUID(), w, 'system', now);
  }
}

// Seed starter HUF Coin Packages if table is empty
const pkgCountRow = db.prepare('SELECT COUNT(*) as count FROM coin_packages').get() as { count: number };
if (pkgCountRow.count === 0) {
  const starterPackages = [
    { id: 'pkg_100', name: '100 HóCoin', coins: 100, price: 390, badge: '', order: 1 },
    { id: 'pkg_250', name: '250 HóCoin', coins: 250, price: 790, badge: 'Népszerű', order: 2 },
    { id: 'pkg_500', name: '500 HóCoin', coins: 500, price: 1490, badge: '', order: 3 },
    { id: 'pkg_1000', name: '1 000 HóCoin', coins: 1000, price: 2490, badge: 'Legjobb ár-érték', order: 4 },
    { id: 'pkg_2500', name: '2 500 HóCoin', coins: 2500, price: 4990, badge: 'Prémium csomag', order: 5 },
  ];
  const insertPkg = db.prepare(
    `INSERT INTO coin_packages (id, name) ON CONFLICT(id) DO NOTHING, coins_amount, bonus_coins, price_huf, sale_price_huf, badge_text, is_active, sort_order, created_at, updated_at)
     VALUES (?, ?, ?, 0, ?, NULL, ?, 1, ?, ?, ?)`
  );
  for (const p of starterPackages) {
    insertPkg.run(p.id, p.name, p.coins, p.price, p.badge, p.order, nowInitIso, nowInitIso);
  }
}

// Seed virtual_items catalog if table is empty (preserving all existing item IDs!)
const virtualItemsCountRow = db.prepare('SELECT COUNT(*) as count FROM virtual_items').get() as { count: number };
if (virtualItemsCountRow.count === 0) {
  const starterItems = [
    { id: 'frame_silver_frost', type: 'frame', name: 'Ezüst Jégkristály Keret', description: 'Fényes ezüst-kék ünnepi profilkeret minden megjelenésedhez.', price: 40, consumable: 0, order: 1 },
    { id: 'frame_aurora', type: 'frame', name: 'Sarki Fény Keret', description: 'Jégkék és smaragd színű északi fény aura a profilképed köré.', price: 90, consumable: 0, order: 2 },
    { id: 'frame_gold_star', type: 'frame', name: 'Arany Csillagkeret', description: 'Ünnepi arany-ezüst ragyogás a kiemelt alkotóknak.', price: 150, consumable: 0, order: 3 },
    { id: 'frame_festive_pine', type: 'frame', name: 'Karácsonyi Fenyőkeret', description: 'Zöld fenyő és hókristály díszítésű téli keret.', price: 75, consumable: 0, order: 4 },
    { id: 'bg_arctic_aurora', type: 'profile_bg', name: 'Északi Fény Profilháttér', description: 'Animált sarkvidéki smaragd-kék fényjáték a profiloldaladon.', price: 85, consumable: 0, order: 5 },
    { id: 'bg_midnight_blizzard', type: 'profile_bg', name: 'Éjféli Hóvihar Háttér', description: 'Mély óceánkék és jeges kristályfény prémium profilháttér.', price: 110, consumable: 0, order: 6 },
    { id: 'bg_golden_hearth', type: 'profile_bg', name: 'Ünnepi Aranyfény Háttér', description: 'Meleg ünnepi ragyogás kék éjszakában a profilodon.', price: 130, consumable: 0, order: 7 },
    { id: 'vframe_ice_crystal', type: 'video_frame', name: 'Jégkristály Videókeret', description: 'Ragyogó kék-jég keret minden feltöltött videód köré.', price: 95, consumable: 0, order: 8 },
    { id: 'vframe_aurora_glow', type: 'video_frame', name: 'Aurora Videókeret', description: 'Különleges északi fény szegély a videólejátszóban.', price: 140, consumable: 0, order: 9 },
    { id: 'vip_pass', type: 'vip_pass', name: 'VIP Téli Klub Belépő', description: 'Azonnali belépés az exkluzív VIP Klubba és VIP Téli Tag jelvény.', price: 160, consumable: 0, order: 10 },
    { id: 'boost_video_24h', type: 'boost_video', name: 'Kiemelt Videó Boost (24 óra)', description: 'Emeld ki a legújabb vagy választott videódat a főoldal tetejére 24 órára!', price: 120, consumable: 1, order: 11 },
    { id: 'gift_gingerbread', type: 'gift', name: 'Mézeskalács Ajándék', description: 'Küldj édes ünnepi támogatást egy alkotónak!', price: 15, consumable: 1, order: 12 },
    { id: 'gift_snowglobe', type: 'gift', name: 'Varázslatos Hógömb', description: 'Különleges téli ajándék, amely HóCoint és HóPontot ad a fogadónak.', price: 35, consumable: 1, order: 13 },
    { id: 'gift_golden_bell', type: 'gift', name: 'Arany Karácsonyi Csengő', description: 'Prémium ünnepi ajándék kedvenc alkotóidnak.', price: 80, consumable: 1, order: 14 },
    { id: 'gift_snowstorm_burst', type: 'gift', name: 'Animált Hóvihar Tűzijáték', description: 'Látványos animált téli ajándék szikrázó hópehely-robbanással.', price: 120, consumable: 1, order: 15 },
    { id: 'gift_aurora_crown', type: 'gift', name: 'Animált Sarki Korona', description: 'A legkülönlegesebb animált ajándék a kedvenc alkotóidnak.', price: 200, consumable: 1, order: 16 },
  ];
  const insertItem = db.prepare(
    `INSERT INTO virtual_items (id, type) ON CONFLICT(id) DO NOTHING, name, description, price_coins, image_url, is_consumable, is_active, sort_order, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, '', ?, 1, ?, ?, ?)`
  );
  for (const it of starterItems) {
    insertItem.run(it.id, it.type, it.name, it.description, it.price, it.consumable, it.order, nowInitIso, nowInitIso);
  }
}

// Seed starter Subscription Plans if table is empty
const subPlansCountRow = db.prepare('SELECT COUNT(*) as count FROM subscription_plans').get() as { count: number };
if (subPlansCountRow.count === 0) {
  const starterPlans = [
    {
      id: 'plan_hopremium',
      name: 'HóPrémium Tagság',
      description: 'Kiemelt jelvény, hirdetésmentes élmény és elsőbbségi támogatás 30 napra.',
      priceHuf: 1490,
      priceCoins: 300,
      days: 30,
      features: JSON.stringify(['Hirdetésmentes böngészés', 'HóPrémium profiljelvény', 'Elsőbbségi támogatás']),
      order: 1,
    },
    {
      id: 'plan_hoalkoto_pro',
      name: 'HóAlkotó Pro',
      description: 'Minden prémium előny, HD hang- és videóhívások és exkluzív alkotói jelvény.',
      priceHuf: 2990,
      priceCoins: 550,
      days: 30,
      features: JSON.stringify(['Hirdetésmentes élmény', 'Alkotói Pro jelvény', 'HD hang- és videóhívások']),
      order: 2,
    },
  ];
  const insertPlan = db.prepare(
    `INSERT INTO subscription_plans (id, name) ON CONFLICT(id) DO NOTHING, description, price_huf, price_coins, duration_days, features_json, is_active, sort_order, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
  );
  for (const sp of starterPlans) {
    insertPlan.run(sp.id, sp.name, sp.description, sp.priceHuf, sp.priceCoins, sp.days, sp.features, sp.order, nowInitIso);
  }
}

// Seed starter Snowflakes Catalog if table is empty
const snowflakeCatalogCount = db.prepare('SELECT COUNT(*) as count FROM snowflakes_catalog').get() as { count: number };
if (snowflakeCatalogCount.count === 0) {
  const starterSnowflakes = [
    { id: 'sf_first_frost', name: 'Első Dér Kristály', description: 'Minden Téli Felfedező első jégkristálya.', rarity: 'közönséges', icon: 'snowflake', color: '#38BDF8', hint: 'Csatlakozz a HóVilághoz vagy lépj be a gyűjteménybe.' },
    { id: 'sf_pine_whisper', name: 'Fenyőág Suttogása', description: 'Téli erdei szellőből szőtt finom hópehely.', rarity: 'közönséges', icon: 'trees', color: '#34D399', hint: 'Rendezz be egy Saját HóVilágot.' },
    { id: 'sf_hearth_spark', name: 'Kandalló Szikra', description: 'Meleg téli otthonosság kristályba zárva.', rarity: 'közönséges', icon: 'home', color: '#F59E0B', hint: 'Mentsd el a Saját Virtuális Szobádat.' },
    { id: 'sf_friend_crystal', name: 'Barátság Kristály', description: 'Két jóbarát közös téli élményének szimbóluma.', rarity: 'ritka', icon: 'heart', color: '#FB7185', hint: 'Szerezz legalább egy barátot vagy látogass meg egy szobát.' },
    { id: 'sf_pet_guardian', name: 'Kisállat Gondozója', description: 'Hűséges digitális társad hálájából született.', rarity: 'ritka', icon: 'paw', color: '#60A5FA', hint: 'Fogadj örökbe és gondozz egy digitális kisállatot.' },
    { id: 'sf_chain_weaver', name: 'Videólánc Szövő', description: 'Közösségi videóláncok összekötője.', rarity: 'ritka', icon: 'film', color: '#818CF8', hint: 'Folytass egy videót vagy nyiss videóláncot.' },
    { id: 'sf_silver_echo', name: 'Ezüst Hanghópehely', description: 'A hangüzenet- és élő szobák tiszta visszhangja.', rarity: 'különleges', icon: 'mic', color: '#22D3EE', hint: 'Vegyél részt hangüzenet- vagy élő szobában.' },
    { id: 'sf_island_compass', name: 'Sarki Iránytű', description: 'Titkos téli szigetek felfedezőjének jár.', rarity: 'különleges', icon: 'compass', color: '#A78BFA', hint: 'Oldd fel az első Titkos Szigetet.' },
    { id: 'sf_mystery_key', name: 'Rejtélyfejtő Kulcs', description: 'Csak azok nyerik el, akik kijutnak egy Rejtélyszobából.', rarity: 'különleges', icon: 'key', color: '#FBBF24', hint: 'Teljesíts sikeresen egy Rejtélyszobát.' },
    { id: 'sf_aurora_crown', name: 'Sarki Fény Korona', description: 'Az északi égbolt legritkább kristálya.', rarity: 'legendás', icon: 'crown', color: '#C084FC', hint: 'Teljesítsd a Jégbarlang-sziget kincskeresését.' },
    { id: 'sf_eternal_star', name: 'Örök Sarkcsillag', description: 'Legendás alkotók és kitartó küldetésteljesítők jutalma.', rarity: 'legendás', icon: 'star', color: '#FDE047', hint: 'Gyűjts össze 5 küldetést vagy fejtsd meg a Sarki Könyvtár rejtélyét.' },
    { id: 'sf_christmas_miracle', name: 'Karácsonyi Csoda', description: 'Ünnepi csoda, amely beragyogja a téli világodat.', rarity: 'ünnepi', icon: 'gift', color: '#F43F5E', hint: 'Díszítsd a HóKarácsonyfát vagy fedezd fel a Csillagfény-szigetet.' },
  ];
  const insertSf = db.prepare(
    'INSERT INTO snowflakes_catalog (id, name) ON CONFLICT(id) DO NOTHING, description, rarity, icon, color, unlock_hint) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  for (const sf of starterSnowflakes) {
    insertSf.run(sf.id, sf.name, sf.description, sf.rarity, sf.icon, sf.color, sf.hint);
  }
}

// Seed Secret Islands if empty
const secretIslandsCount = db.prepare('SELECT COUNT(*) as count FROM secret_islands').get() as { count: number };
if (secretIslandsCount.count === 0) {
  const hashAns = (s: string) => crypto.createHash('sha256').update(s.trim().toLowerCase()).digest('hex');
  const starterIslands = [
    {
      id: 'island_whispering_pines',
      name: 'Suttogó Fenyők Szigete',
      description: 'Hófödte örökzöldek őrzik a téli szigetvilág kapuját. Nyomok rejlenek a régi fakereszt és a befagyott tó mellett.',
      biome: 'pine_forest',
      riddle: 'Mi az, ami télen hullik az égből, minden szeme egyedi, és a tenyeredben vízzé olvad? (1 szó)',
      answerHash: hashAns('hópehely'),
      reqType: 'always',
      reqVal: 0,
      coins: 35,
      sfId: 'sf_island_compass',
      treasures: JSON.stringify([
        { id: 't_pine_1', title: 'Fagyott Lampion', clue: 'A sziget északi kapujánál egy régi jelzőfény világít.', answerHash: hashAns('fenyő') },
        { id: 't_pine_2', title: 'Kristály Forrás', clue: 'A tó közepén csillogó réteg alól hallatszik a válasz.', answerHash: hashAns('jég') },
      ]),
      order: 1,
    },
    {
      id: 'island_crystal_cavern',
      name: 'Jégbarlang-sziget',
      description: 'Kék fénnyel izzó cseppkövek között ősi téli kristályok visszhangozzák a bátor utazók lépéseit.',
      biome: 'ice_cavern',
      riddle: 'Milyen szám következik a sorozatban: 2, 4, 8, 16, ...?',
      answerHash: hashAns('32'),
      reqType: 'hopoints',
      reqVal: 30,
      coins: 55,
      sfId: 'sf_aurora_crown',
      treasures: JSON.stringify([
        { id: 't_cav_1', title: 'Zafír Cseppkő', clue: 'Milyen színű a tiszta gleccserjég mélye?', answerHash: hashAns('kék') },
      ]),
      order: 2,
    },
    {
      id: 'island_aurora_observatory',
      name: 'Sarki Fény Kilátó',
      description: 'Magasan a felhők fölött táncol az északi fény. Innen látható az egész HóVilág.',
      biome: 'aurora_peak',
      riddle: 'Hogy hívják magyarul az északi égbolton táncoló színes fényjelenséget? (2 szó, pl. sarki fény)',
      answerHash: hashAns('sarki fény'),
      reqType: 'snowflakes',
      reqVal: 3,
      coins: 75,
      sfId: 'sf_eternal_star',
      treasures: JSON.stringify([
        { id: 't_aur_1', title: 'Csillagtérkép', clue: 'Melyik irányba mutat az iránytű tűje?', answerHash: hashAns('észak') },
      ]),
      order: 3,
    },
    {
      id: 'island_starlight_fest',
      name: 'Csillagfény Ünnepi Sziget',
      description: 'Titkos karácsonyi kikötő, ahol arany csengők és örök ünnepi fények várnak a baráti csapatokra.',
      biome: 'festive_harbor',
      riddle: 'Melyik hónapban ünnepeljük a karácsonyt?',
      answerHash: hashAns('december'),
      reqType: 'hopoints',
      reqVal: 80,
      coins: 100,
      sfId: 'sf_christmas_miracle',
      treasures: JSON.stringify([
        { id: 't_fest_1', title: 'Arany Csengő', clue: 'Mivel díszítjük közösen a fát a téren? (1 szó: dísz)', answerHash: hashAns('dísz') },
      ]),
      order: 4,
    },
  ];
  const insertIsland = db.prepare(
    `INSERT INTO secret_islands (id, name, description, biome, riddle, answer_hash, unlock_requirement_type, unlock_requirement_value, reward_coins, reward_snowflake_id, treasures_json, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const isl of starterIslands) {
    insertIsland.run(
      isl.id,
      isl.name,
      isl.description,
      isl.biome,
      isl.riddle,
      isl.answerHash,
      isl.reqType,
      isl.reqVal,
      isl.coins,
      isl.sfId,
      isl.treasures,
      isl.order
    );
  }
}

// Seed Official Mystery Rooms if empty
const mysteryCount = db.prepare('SELECT COUNT(*) as count FROM mystery_rooms').get() as { count: number };
if (mysteryCount.count === 0) {
  const starterRooms = [
    {
      id: 'mystery_frozen_clocktower',
      creator_id: 'system',
      title: 'A Befagyott Óratorony Rejtélye',
      description: 'A téli falu óratornya éjfél előtt 5 perccel megállt. Fejtsd meg a 3 szerkezeti zárat, hogy újra elinduljon az idő!',
      theme: 'clocktower',
      difficulty: 'könnyű',
      puzzles: JSON.stringify([
        { step: 1, title: 'Az Első Fogaskerék', prompt: 'Az óralapra vésve ez áll: "Hány órából áll egy teljes nap?"', hint: 'Egy nap 24 órás.', answer: '24' },
        { step: 2, title: 'A Jégkód', prompt: 'Caesar-titkosítás (+1 betű előre): ha A=B, B=C, mit jelent a "UFM" szó magyarul? (Tipp: a tél évszaka!)', hint: 'T -> U, É -> F, L -> M. A válasz: tél', answer: 'tél' },
        { step: 3, title: 'Az Éjféli Kulcs', prompt: 'Melyik szám van pontosan a 10 és a 12 között az óralapon?', hint: '10, __, 12', answer: '11' },
      ]),
      coins: 45,
      sfId: 'sf_mystery_key',
    },
    {
      id: 'mystery_polar_library',
      creator_id: 'system',
      title: 'A Sarki Könyvtár Titkos Széfje',
      description: 'Egy elfeledett téli krónika lapjai között három ősi feladvány őrzi a széf kombinációját.',
      theme: 'library',
      difficulty: 'közepes',
      puzzles: JSON.stringify([
        { step: 1, title: 'A Könyvkötő Számjegye', prompt: 'Három polcon sorakoznak a könyvek: az 1. polcon 5, a 2.-on 10, a 3.-on 15. Hány könyv van összesen?', hint: 'Add össze: 5 + 10 + 15.', answer: '30' },
        { step: 2, title: 'Az Üres Tintaüveg', prompt: 'Mi az: fehér mezőben fekete magvak, aki érti, olvassa? (1 szó)', hint: 'Amiből a könyv oldalai állnak, vagy maga a ____.', answer: 'könyv' },
        { step: 3, title: 'A Záró Felirat', prompt: 'Fordítsd meg a betűket: "ÓH" -> ?', hint: 'Olvasd visszafelé az ÓH betűit.', answer: 'hó' },
      ]),
      coins: 65,
      sfId: 'sf_eternal_star',
    },
    {
      id: 'mystery_aurora_train',
      creator_id: 'system',
      title: 'Az Északi Fény Expressz',
      description: 'A havas hegyeken átszáguldó téli vonat fülkéiben logikai kódok zárják el a mozdonyvezető kabinját.',
      theme: 'express',
      difficulty: 'nehéz',
      puzzles: JSON.stringify([
        { step: 1, title: 'A Jegypénztár', prompt: 'Ha egy vonat 18:15-kor indul és 2 óra 20 perc az út, mikor érkezik meg? (HH:MM formátumban)', hint: '18+2 = 20 óra, 15+20 = 35 perc.', answer: '20:35' },
        { step: 2, title: 'A Gőzsíp Titka', prompt: 'Melyik fémből és vízből születő fehér jelenség hajtja a régi gőzmozdonyt? (1 szó)', hint: 'Forró víz párája.', answer: 'gőz' },
        { step: 3, title: 'A Végállomás Kódja', prompt: 'Számold ki: (7 × 6) + 8 = ?', hint: '42 + 8', answer: '50' },
      ]),
      coins: 90,
      sfId: 'sf_mystery_key',
    },
  ];
  const insertRoom = db.prepare(
    `INSERT INTO mystery_rooms (id, creator_id, title, description, theme, difficulty, is_official, puzzles_json, reward_coins, reward_snowflake_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`
  );
  for (const r of starterRooms) {
    insertRoom.run(r.id, r.creator_id, r.title, r.description, r.theme, r.difficulty, r.puzzles, r.coins, r.sfId, nowInitIso);
  }
}

export const DEFAULT_MAINTENANCE_MESSAGE =
  'A HóTikTok jelenleg karbantartás alatt áll. Hamarosan visszatérünk! Köszönjük a türelmedet! ❤️';

const defaultSettings: Record<string, string> = {
  snow_intensity: '65',
  snowstorm_active: '0',
  aurora_enabled: '1',
  snow_login_anim: '1',
  christmas_theme_enabled: '1',
  registration_enabled: '1',
  coin_purchase_enabled: '1',
  coin_earning_enabled: '1',
  coin_earning_daily_gift: '1',
  coin_earning_tasks: '1',
  coin_earning_active_menu: 'both',
  coin_gifting_enabled: '1',
  shop_enabled: '1',
  payment_mode: 'test',
  payment_provider: 'stripe',
  auth_hero_title: 'Örülünk, hogy itt vagy!',
  auth_christmas_greeting: 'Boldog karácsonyt! 🎄',
  auth_subtitle: 'Csatlakozz a HóTikTok közösségéhez!',
  home_welcome_text: '',
  season: 'winter',
  snow_event_title: 'Téli Hófesztivál',
  snow_event_until: '',
  maintenance_mode: '0',
  maintenance_message: DEFAULT_MAINTENANCE_MESSAGE,
  maintenance_until: '',
  lock_uploads: '0',
  lock_comments: '0',
  lock_messages: '0',
  daily_gift_coins: '25',
  monthly_featured_user_id: '',
  app_name: 'HóTikTok',
  brand_subtitle: 'Téli közösségi videómegosztó',
  brand_color: '#38BDF8',
  min_app_version: '1.0.0',
  current_app_version: '2.0.0',
  feature_calls_enabled: '1',
  feature_voice_enabled: '1',
  feature_groups_enabled: '1',
  feature_ads_enabled: '1',
  feature_promos_enabled: '1',
  feature_subscriptions_enabled: '1',
  feature_premium_enabled: '1',
  creator_support_enabled: '1',
  feature_stickers_enabled: '1',
  feature_weekly_contest_enabled: '1',
  auto_pre_restore_backup: '1',
  studio_published_theme_json: '{}',
};
for (const [k, v] of Object.entries(defaultSettings)) {
  db.prepare('INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)').run(k, v);
}

// Seed Built-in App Features Registry (Teljes Alkalmazástérkép) - idempotent upsert for missing keys
const builtinFeatures: {
  key: string;
  name: string;
  category: string;
  location: string;
  description: string;
  required_role: string;
  target_tab: string;
  icon_key: string;
  connected: string[];
  order: number;
}[] = [
  { key: 'feed', name: 'Főoldal / Videófolyam', category: 'Alapfunkciók', location: 'Főoldal (/)', description: 'Teljes képernyős téli videófolyam kategóriákkal és videóláncokkal.', required_role: 'all', target_tab: 'home', icon_key: 'nav_home', connected: ['upload', 'search', 'weekly_contest'], order: 1 },
  { key: 'search', name: 'Keresés & Felfedezés', category: 'Alapfunkciók', location: 'Főmenü -> Keresés', description: 'Alkotók, videók, hashtagek és témák azonnali keresése.', required_role: 'all', target_tab: 'search', icon_key: 'nav_search', connected: ['feed', 'profile', 'friends_discovery'], order: 2 },
  { key: 'upload', name: 'Videó feltöltése', category: 'Alapfunkciók', location: 'Főmenü -> Feltöltés', description: 'Videók feltöltése, válaszvideók és videólánc-folytatások készítése.', required_role: 'user', target_tab: 'upload', icon_key: 'nav_upload', connected: ['feed', 'profile'], order: 3 },
  { key: 'profile', name: 'Saját Profil & Alkotói Analitika', category: 'Profil és Biztonság', location: 'Főmenü -> Profil', description: 'Profil, keretek, jelvények, videók, statisztikák és Stúdió gyorsikon (Tulajdonos).', required_role: 'user', target_tab: 'profile', icon_key: 'nav_profile', connected: ['trust_center', 'design_studio', 'app_map', 'shop'], order: 4 },
  { key: 'trust_center', name: 'Bizalmi és Biztonsági Központ', category: 'Profil és Biztonság', location: 'Profil -> Biztonság / Adatvédelem', description: 'Aktív eszközök, 2FA, GDPR export, fióktörlés, fellebbezés, tiltások.', required_role: 'user', target_tab: 'privacy', icon_key: 'sec_shield', connected: ['profile', 'appeals', 'auth_gateway'], order: 5 },
  { key: 'auth_gateway', name: 'Bejelentkezés & Regisztráció', category: 'Profil és Biztonság', location: 'Belépési kapu', description: 'Téli belépő felület, elfelejtett jelszó és kitiltott felhasználói fellebbezés.', required_role: 'all', target_tab: 'auth', icon_key: 'sec_login', connected: ['invite_pwa', 'appeals'], order: 6 },
  { key: 'invite_pwa', name: 'Nyilvános Meghívó & PWA Telepítő', category: 'Profil és Biztonság', location: '/meghivo és /letoltes', description: 'Bejelentkezés nélkül nyitható letöltő és meghívó oldal Android/iOS útmutatóval.', required_role: 'all', target_tab: 'invite', icon_key: 'other_download', connected: ['auth_gateway', 'feed'], order: 7 },
  { key: 'messages', name: 'HóMessenger', category: 'Kommunikáció', location: 'Főmenü -> Üzenetek', description: 'Valós idejű privát és csoportos csevegés, fájl/matricaküldés és WebRTC hívás.', required_role: 'user', target_tab: 'messages', icon_key: 'msg_chat', connected: ['sticker_studio', 'friends_discovery', 'voice_rooms'], order: 8 },
  { key: 'sticker_studio', name: 'Matricák és Hangulatjel Stúdió', category: 'Kommunikáció', location: 'Üzenetek / Profil -> Matrica Stúdió', description: 'Egyéni matrica feltöltés, automatikus háttéreltávolító és csomagkezelő.', required_role: 'user', target_tab: 'stickers', icon_key: 'msg_sticker', connected: ['messages', 'feed'], order: 9 },
  { key: 'notifications', name: 'Értesítések & Rendszerüzenetek', category: 'Kommunikáció', location: 'Főmenü -> Értesítések', description: 'Követések, kommentek, ajándékok, web-push és rendszerértesítések.', required_role: 'user', target_tab: 'notifications', icon_key: 'notif_bell', connected: ['messages', 'portal_announcements'], order: 10 },
  { key: 'friends_discovery', name: 'Barátságkereső & Barátlisták', category: 'Közösség és HóVilág', location: 'Főmenü -> Barátságkereső', description: 'Érdeklődési körök szerinti barátkeresés, kérelmek és közös ismerősök.', required_role: 'user', target_tab: 'friends', icon_key: 'friend_users', connected: ['messages', 'profile', 'virtual_world'], order: 11 },
  { key: 'community_hub', name: 'Közösségi Élmények (HóTér, Klubok, HóKarácsonyfa)', category: 'Közösség és HóVilág', location: 'Főmenü -> Közösség', description: 'Közösségi fal, klubok, szavazások, párbajok, események és Hócsata.', required_role: 'all', target_tab: 'community', icon_key: 'world_community', connected: ['virtual_world', 'weekly_contest', 'portal_hub'], order: 12 },
  { key: 'virtual_world', name: 'Téli Virtuális Világ (Szoba, HóVilág, Kisállat, Szigetek)', category: 'Közösség és HóVilág', location: 'Főmenü -> HóVilág Játékok', description: 'Virtuális szoba, hóvilág tér, kisállat nevelés, hópelyhek, szigetek és rejtélyszobák.', required_role: 'user', target_tab: 'world', icon_key: 'game_world', connected: ['community_hub', 'shop', 'quests'], order: 13 },
  { key: 'voice_rooms', name: 'Hangszobák & Élő Téli Szobák', category: 'Közösség és HóVilág', location: 'Főmenü -> Hang & Élő', description: 'Közösségi hangjegyzet szobák és élő közösségi szobák moderációval.', required_role: 'user', target_tab: 'rooms', icon_key: 'msg_voice', connected: ['messages', 'portal_live'], order: 14 },
  { key: 'weekly_contest', name: 'Heti Alkotói Verseny', category: 'Játékok és Jutalmak', location: 'Főmenü -> Heti Verseny', description: 'Tulajdonos által kiírt téli alkotói kihívások, nevezés és szavazás.', required_role: 'all', target_tab: 'contest', icon_key: 'game_trophy', connected: ['feed', 'owner_center', 'shop'], order: 15 },
  { key: 'quests', name: 'Küldetések & HóPontok', category: 'Játékok és Jutalmak', location: 'HóVilág / Profil -> Küldetések', description: 'Napi és heti közösségi küldetések HóCoin és rangpont jutalmakkal.', required_role: 'user', target_tab: 'world', icon_key: 'game_quest', connected: ['virtual_world', 'shop'], order: 16 },
  { key: 'shop', name: 'HóCoin Üzlet, Pénztárca & Előfizetések', category: 'Játékok és Jutalmak', location: 'Főmenü -> Üzlet', description: 'Profilkeretek, hátterek, ajándékok, promókódok és HóCoin csomagok.', required_role: 'user', target_tab: 'shop', icon_key: 'game_shop', connected: ['profile', 'virtual_world'], order: 17 },
  { key: 'portal_hub', name: 'HóVilág Portál (Főoldal)', category: 'HóVilág Portál', location: 'Főmenü -> HóVilág Portál', description: '11 önálló aloldalba vezető téli információs, médiás és támogatói központ.', required_role: 'all', target_tab: 'explore', icon_key: 'world_portal', connected: ['portal_announcements', 'portal_blog', 'portal_support', 'portal_wellbeing'], order: 18 },
  { key: 'portal_announcements', name: 'HóKözlemények', category: 'HóVilág Portál', location: 'HóVilág Portál -> 1. HóKözlemények', description: 'Hivatalos közlemények, eseményértesítők és platformfrissítések.', required_role: 'all', target_tab: 'explore:announcements', icon_key: 'portal_news', connected: ['portal_hub', 'owner_center'], order: 19 },
  { key: 'portal_cinema', name: 'HóMozi', category: 'HóVilág Portál', location: 'HóVilág Portál -> 2. HóMozi', description: 'Kiemelt és népszerű videók moziszerű téli válogatása.', required_role: 'all', target_tab: 'explore:cinema', icon_key: 'video_cinema', connected: ['portal_hub', 'feed'], order: 20 },
  { key: 'portal_blog', name: 'HóBlog', category: 'HóVilág Portál', location: 'HóVilág Portál -> 3. HóBlog', description: 'Szerkesztői magazin és képes cikkek (írói jog csak Tulajdonos/Szerkesztő).', required_role: 'all', target_tab: 'explore:blog', icon_key: 'portal_blog', connected: ['portal_hub', 'owner_center'], order: 21 },
  { key: 'portal_podcast', name: 'HóPodcast', category: 'HóVilág Portál', location: 'HóVilág Portál -> 4. HóPodcast', description: 'Téli hanganyagok, interjúk és közösségi podcast epizódok.', required_role: 'all', target_tab: 'explore:podcast', icon_key: 'portal_podcast', connected: ['portal_hub'], order: 22 },
  { key: 'portal_map', name: 'HóTérkép', category: 'HóVilág Portál', location: 'HóVilág Portál -> 5. HóTérkép', description: 'Virtuális HóTikTok találkozóhelyek és közösségi zónák térképe.', required_role: 'all', target_tab: 'explore:map', icon_key: 'world_map', connected: ['portal_hub', 'virtual_world'], order: 23 },
  { key: 'portal_academy', name: 'HóAkadémia', category: 'HóVilág Portál', location: 'HóVilág Portál -> 6. HóAkadémia', description: 'Alkotói, technikai és biztonsági tudásbázis leckékkel.', required_role: 'all', target_tab: 'explore:academy', icon_key: 'portal_academy', connected: ['portal_hub'], order: 24 },
  { key: 'portal_archive', name: 'HóArchívum', category: 'HóVilág Portál', location: 'HóVilág Portál -> 7. HóArchívum', description: 'Személyes emlékek és közösségi archívum.', required_role: 'user', target_tab: 'explore:archive', icon_key: 'portal_archive', connected: ['portal_hub', 'profile'], order: 25 },
  { key: 'portal_live', name: 'HóÉlő', category: 'HóVilág Portál', location: 'HóVilág Portál -> 8. HóÉlő', description: 'Valódi élő közvetítések, hang- és élő szobák ütemterve.', required_role: 'all', target_tab: 'explore:live', icon_key: 'video_live', connected: ['portal_hub', 'voice_rooms'], order: 26 },
  { key: 'portal_support', name: 'HóTámogatás', category: 'HóVilág Portál', location: 'HóVilág Portál -> 9. HóTámogatás', description: 'Privát támogatási jegyek és hibabejelentések nyomon követése.', required_role: 'user', target_tab: 'explore:support', icon_key: 'other_support', connected: ['portal_hub', 'admin_panel'], order: 27 },
  { key: 'portal_wellbeing', name: 'Lelki Támogatás & Önbizalom', category: 'HóVilág Portál', location: 'HóVilág Portál -> 10. Lelki támogatás', description: '10 privát önsegítő téma, napló és célkövetés (nem sürgősségi ellátás).', required_role: 'all', target_tab: 'explore:wellbeing', icon_key: 'other_heart', connected: ['portal_hub', 'trust_center'], order: 28 },
  { key: 'portal_rules', name: 'Közösségi Szabályzat', category: 'HóVilág Portál', location: 'HóVilág Portál -> 11. Szabályzat', description: 'Kereshető téli közösségi irányelvek és biztonsági szabályok.', required_role: 'all', target_tab: 'explore:rules', icon_key: 'sec_rules', connected: ['portal_hub', 'appeals'], order: 29 },
  { key: 'admin_panel', name: 'Moderátori & Adminisztrációs Központ', category: 'Moderáció', location: 'Főmenü -> Moderáció', description: 'Bejelentések, kommentmoderáció, műszakbeosztás, AutoMod és teljesítményriport.', required_role: 'moderator', target_tab: 'admin', icon_key: 'mod_shield', connected: ['appeals', 'owner_center'], order: 30 },
  { key: 'appeals', name: 'Fellebbezési Központ', category: 'Moderáció', location: 'Moderáció / Biztonsági Központ', description: 'Szankciók elleni fellebbezések benyújtása és bírálata.', required_role: 'user', target_tab: 'privacy', icon_key: 'mod_appeal', connected: ['admin_panel', 'trust_center', 'auth_gateway'], order: 31 },
  { key: 'owner_center', name: 'Tulajdonosi Vezérlőközpont (15 modul)', category: 'Tulajdonosi funkciók', location: 'Főmenü -> Tulajdonosi Központ', description: 'Rendszermonitor, mentés/visszaállítás, szerepkörök, biztonság, CMS, versenykezelés.', required_role: 'owner', target_tab: 'owner', icon_key: 'owner_crown', connected: ['app_map', 'design_studio', 'admin_panel'], order: 32 },
  { key: 'app_map', name: 'Teljes HóTikTok Alkalmazástérkép', category: 'Tulajdonosi funkciók', location: 'Tulajdonosi Központ / Profil -> Alkalmazástérkép', description: 'Összes oldal, állapot, jogosultság és kapcsolat interaktív tulajdonosi térképe.', required_role: 'owner', target_tab: 'app_map', icon_key: 'owner_map', connected: ['owner_center', 'design_studio'], order: 33 },
  { key: 'design_studio', name: 'HóTikTok Szerkesztő Stúdió', category: 'Tulajdonosi funkciók', location: 'Tulajdonosi Profil -> Stúdió Ikon', description: 'Teljes vizuális oldal-, ikon-, menü-, kártya- és dizájnszerkesztő (Draft -> Élő).', required_role: 'owner', target_tab: 'studio', icon_key: 'owner_studio', connected: ['profile', 'app_map', 'owner_center'], order: 34 },
];

const upsertFeatureStmt = db.prepare(
  `INSERT INTO app_features_registry (feature_key, name, category, location, description, status, required_role, target_tab, icon_key, connected_keys_json, is_builtin, sort_order, updated_at)
   VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, 1, ?, ?)
   ON CONFLICT(feature_key) DO NOTHING`
);
for (const f of builtinFeatures) {
  upsertFeatureStmt.run(
    f.key,
    f.name,
    f.category,
    f.location,
    f.description,
    f.required_role,
    f.target_tab,
    f.icon_key,
    JSON.stringify(f.connected),
    f.order,
    nowInitIso
  );
}

// Seed baseline abuse alert rules
const abuseRulesSeed = [
  { key: 'failed_logins', title: 'Sorozatos sikertelen belépés', threshold: 6, window: 15, severity: 'high' },
  { key: 'spam_comments', title: 'Gyors komment-áradat / spam', threshold: 10, window: 5, severity: 'medium' },
  { key: 'mass_dm', title: 'Tömeges privát üzenetküldés', threshold: 15, window: 5, severity: 'high' },
  { key: 'suspicious_signup', title: 'Gyanús tömeges regisztráció egy IP-ről', threshold: 4, window: 30, severity: 'high' },
  { key: 'report_spike', title: 'Hirtelen megugró felhasználói bejelentések', threshold: 5, window: 30, severity: 'high' },
];
for (const r of abuseRulesSeed) {
  db.prepare(
    `INSERT OR IGNORE INTO abuse_alert_rules (id, rule_key, title, threshold_count, window_minutes, severity, is_enabled, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
  ).run(crypto.randomUUID(), r.key, r.title, r.threshold, r.window, r.severity, nowInitIso);
}

// Seed baseline AutoMod rules
const autoModCount = (db.prepare('SELECT COUNT(*) as c FROM auto_mod_rules').get() as { c: number }).c;
if (autoModCount === 0) {
  const defaultAutoMod = [
    { name: 'Gyanús adathalász / rövidített linkek', rule_type: 'suspicious_link', pattern: '(bit\\.ly|tinyurl\\.com|t\\.me\\/\\+|free-nitro|crypto-airdrop)', action: 'flag_review', severity: 'high' },
    { name: 'Ismétlődő spam üzenetek', rule_type: 'duplicate', pattern: '', action: 'flag_review', severity: 'medium' },
    { name: 'Zaklató vagy fenyegető kifejezések', rule_type: 'harassment', pattern: '(megöllek|dögölj meg|öngyilkos)', action: 'flag_review', severity: 'high' },
    { name: 'Tömeges privát üzenetküldés', rule_type: 'mass_dm', pattern: '10', action: 'flag_review', severity: 'medium' },
  ];
  for (const am of defaultAutoMod) {
    db.prepare(
      `INSERT INTO auto_mod_rules (id, name, rule_type, pattern, action, severity, is_active, hits_count, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, 0, 'system', ?, ?)`
    ).run(crypto.randomUUID(), am.name, am.rule_type, am.pattern, am.action, am.severity, nowInitIso, nowInitIso);
  }
}

// Seed Official HóTikTok Sticker Pack if empty
const officialPackRow = db.prepare("SELECT id FROM sticker_packs WHERE id = 'pack_official_winter'").get();
if (!officialPackRow) {
  db.prepare(
    `INSERT INTO sticker_packs (id, user_id, title, description, is_official, is_public, created_at)
     VALUES ('pack_official_winter', 'system', 'HóTikTok Hivatalos Téli Csomag', 'Ünnepi és jeges matricák HóMessengerhez és kommentekhez.', 1, 1, ?)`
  ).run(nowInitIso);
  const officialStickers = [
    { id: 'stk_snowheart', name: 'Jégszív', url: '/stickers/ice-heart.svg', tags: 'szív,jég,szeretet' },
    { id: 'stk_snowflake', name: 'Kristály Hópehely', url: '/stickers/snowflake.svg', tags: 'hó,tél,kristály' },
    { id: 'stk_frosty_wave', name: 'Hóember Pacsi', url: '/stickers/snowman-wave.svg', tags: 'hóember,szia,üdv' },
    { id: 'stk_cocoa', name: 'Forró Kakaó', url: '/stickers/cocoa.svg', tags: 'kakaó,meleg,ünnep' },
    { id: 'stk_crown', name: 'Sarki Korona', url: '/stickers/crown.svg', tags: 'korona,király,ünnep' },
    { id: 'stk_gift', name: 'Ünnepi Ajándék', url: '/stickers/gift.svg', tags: 'ajándék,karácsony,meglepetés' },
  ];
  for (const st of officialStickers) {
    db.prepare(
      `INSERT OR IGNORE INTO stickers (id, pack_id, user_id, name, image_url, tags, is_official, is_removed, created_at)
       VALUES (?, 'pack_official_winter', 'system', ?, ?, ?, 1, 0, ?)`
    ).run(st.id, st.name, st.url, st.tags, nowInitIso);
  }
}

// Seed initial lab flags
const labFlagsSeed = [
  { key: 'experimental_snow_shaders', name: 'Kísérleti 3D hóeffektek', description: 'Többrétegű téli fényhatások a főoldalon és kártyákon.' },
  { key: 'compact_mobile_dock', name: 'Kompakt alsó mobil dokk', description: 'Egyszerűsített alsó sáv tesztelése kis képernyőkön.' },
];
for (const lf of labFlagsSeed) {
  db.prepare(
    `INSERT OR IGNORE INTO lab_flags (key, name, description, enabled, rollout_percent, updated_by, updated_at)
     VALUES (?, ?, ?, 0, 100, 'system', ?)`
  ).run(lf.key, lf.name, lf.description, nowInitIso);
}

// Seed initial public changelog entry if empty
const clCount = (db.prepare('SELECT COUNT(*) as c FROM changelog_entries').get() as { c: number }).c;
if (clCount === 0) {
  db.prepare(
    `INSERT INTO changelog_entries (id, version, title, body, visibility, author_id, created_at)
     VALUES (?, 'v2.0', 'HóTikTok Szerkesztő Stúdió, 3D Jeges Ikonok & Új HóVilág Portál',
      'Megérkezett a teljes vizuális Szerkesztő Stúdió, a HóTikTok Alkalmazástérkép, a Matrica Stúdió, a Heti Alkotói Verseny és a 11 aloldalas HóVilág Portál!',
      'public', 'system', ?)`
  ).run(crypto.randomUUID(), nowInitIso);
}

const _settingsCache = new Map<string, string | null>();
let _settingsCacheLoaded = false;
let _settingsCacheTs = 0;

function loadSettingsCache(): void {
  try {
    const rows = db.prepare('SELECT key, value FROM app_settings').all() as { key: string; value: string }[];
    _settingsCache.clear();
    for (const r of rows) _settingsCache.set(r.key, r.value);
    _settingsCacheLoaded = true;
    _settingsCacheTs = Date.now();
  } catch {
    // ignore - will retry
  }
}

export function getSetting(key: string): string | null {
  if (!_settingsCacheLoaded || (Date.now() - _settingsCacheTs) > 30000) {
    loadSettingsCache();
  }
  if (_settingsCache.has(key)) return _settingsCache.get(key) ?? null;
  return null;
}

export function setSetting(key: string, value: string): void {
  db.prepare('INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
  _settingsCache.set(key, value);
  _settingsCacheTs = Date.now();
}

export function getDbFilePath(): string {
  return dbPath;
}

export function createDatabaseBackup(tag = 'manual'): { filename: string; fullPath: string; sizeBytes: number; createdAt: string } {
  if (useRemoteOnly) {
    throw new Error('Közvetlen Turso kapcsolat esetén a helyi fájlos mentés nem elérhető.');
  }
  const safeTag = tag.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'manual';
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `hotiktok_${safeTag}_${ts}.db`;
  const fullPath = path.resolve(backupsDir, filename);
  if (!fullPath.startsWith(backupsDir + path.sep)) {
    throw new Error('Érvénytelen mentési útvonal.');
  }
  db.exec('PRAGMA wal_checkpoint(PASSIVE);');
  db.exec(`VACUUM INTO '${fullPath.replace(/'/g, "''")}'`);
  const stat = fs.statSync(fullPath);
  return {
    filename,
    fullPath,
    sizeBytes: stat.size,
    createdAt: new Date().toISOString(),
  };
}

export function getRankForPoints(points: number): { name: string; level: number; nextAt: number | null } {
  if (points >= 3000) return { name: 'Örök Jégcsászár', level: 8, nextAt: null };
  if (points >= 2000) return { name: 'Sarki Uralkodó', level: 7, nextAt: 3000 };
  if (points >= 1400) return { name: 'Északi Fény Mester', level: 6, nextAt: 2000 };
  if (points >= 1000) return { name: 'HóTikTok Legenda', level: 5, nextAt: 1400 };
  if (points >= 450) return { name: 'Sarki Csillag', level: 4, nextAt: 1000 };
  if (points >= 180) return { name: 'Téli Alkotó', level: 3, nextAt: 450 };
  if (points >= 60) return { name: 'Jégkristály Felfedező', level: 2, nextAt: 180 };
  return { name: 'Hópehely Újonc', level: 1, nextAt: 60 };
}

export function syncWalletRow(userId: string): void {
  const row = db.prepare('SELECT hocoins FROM users WHERE id = ?').get(userId) as { hocoins: number } | undefined;
  if (!row) return;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO coin_wallets (user_id, balance, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET balance = excluded.balance, updated_at = excluded.updated_at`
  ).run(userId, row.hocoins, now);
}

export function awardUserProgress(
  userId: string,
  coins: number,
  points: number,
  reason: string,
  txKindOverride?: string
): void {
  if (!userId) return;
  const now = new Date().toISOString();
  if (coins !== 0 || points !== 0) {
    db.prepare('UPDATE users SET hocoins = MAX(0, hocoins + ?), hopoints = MAX(0, hopoints + ?) WHERE id = ?').run(
      coins,
      points,
      userId
    );
    syncWalletRow(userId);
  }
  if (coins !== 0) {
    const kind = txKindOverride || (coins > 0 ? 'earn' : 'spend');
    db.prepare(
      'INSERT INTO coin_transactions (id, user_id, amount, kind, description, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(crypto.randomUUID(), userId, coins, kind, reason, now);
  }
}

export function grantBadgeIfNew(userId: string, badgeId: string): void {
  db.prepare('INSERT OR IGNORE INTO user_badges (user_id, badge_id, earned_at) VALUES (?, ?, ?)').run(
    userId,
    badgeId,
    new Date().toISOString()
  );
}

export function grantSnowflakeIfNew(userId: string, snowflakeId: string): boolean {
  if (!userId || !snowflakeId) return false;
  const exists = db.prepare('SELECT 1 FROM snowflakes_catalog WHERE id = ?').get(snowflakeId);
  if (!exists) return false;
  const res = db
    .prepare('INSERT OR IGNORE INTO user_snowflakes (user_id, snowflake_id, earned_at, is_favorite) VALUES (?, ?, ?, 0)')
    .run(userId, snowflakeId, new Date().toISOString());
  return Number(res.changes ?? 0) > 0;
}

export const BUILTIN_BADGE_INFO: Record<string, { name: string; description: string; color: string; icon: string }> = {
  welcome_winter: {
    name: 'Téli Üdvözlet',
    description: 'Csatlakoztál a HóTikTok közösségéhez.',
    color: '#38BDF8',
    icon: 'snowflake',
  },
  first_video: {
    name: 'Első HóFilm',
    description: 'Feltöltötted az első videódat.',
    color: '#60A5FA',
    icon: 'film',
  },
  tree_decorator: {
    name: 'Karácsonyfa Díszítő',
    description: 'Díszt helyeztél el a közös HóKarácsonyfán.',
    color: '#34D399',
    icon: 'pine',
  },
  daily_streak: {
    name: 'Szorgalmas Hópehely',
    description: 'Teljesítetted a napi jutalomgyűjtést.',
    color: '#A78BFA',
    icon: 'sparkles',
  },
  generous_santa: {
    name: 'Nagylelkű Mikulás',
    description: 'Virtuális ajándékot küldtél egy másik alkotónak.',
    color: '#FB7185',
    icon: 'gift',
  },
  collector: {
    name: 'Ünnepi Gyűjtő',
    description: 'Megszerezted az első profilkeretedet a HóCoin-üzletből.',
    color: '#FBBF24',
    icon: 'award',
  },
  rare_frost_legend: {
    name: 'Ritka Jéglegenda',
    description: 'Különleges téli ritka jelvény.',
    color: '#22D3EE',
    icon: 'gem',
  },
  vip_winter: {
    name: 'VIP Téli Tag',
    description: 'Kiemelt VIP klub tagság.',
    color: '#F59E0B',
    icon: 'star',
  },
};

export interface UserDisplayedBadge {
  id: string;
  name: string;
  description: string;
  color: string;
  icon: string;
  isRare?: boolean;
  isTemporary?: boolean;
  expiresAt?: string | null;
  note?: string;
  isCustom?: boolean;
}

export function getUserDisplayedBadges(userId: string): UserDisplayedBadge[] {
  const nowIso = new Date().toISOString();
  const builtInRows = db.prepare('SELECT badge_id FROM user_badges WHERE user_id = ?').all(userId) as {
    badge_id: string;
  }[];

  const customRows = db
    .prepare(
      `SELECT ucb.badge_id, ucb.note, ucb.expires_at, cb.name, cb.description, cb.color, cb.icon, cb.is_rare, cb.is_temporary
       FROM user_custom_badges ucb
       LEFT JOIN custom_badges cb ON cb.id = ucb.badge_id
       WHERE ucb.user_id = ? AND (ucb.expires_at IS NULL OR ucb.expires_at > ?)`
    )
    .all(userId, nowIso) as Record<string, unknown>[];

  const map = new Map<string, UserDisplayedBadge>();

  for (const b of builtInRows) {
    const info = BUILTIN_BADGE_INFO[b.badge_id];
    map.set(b.badge_id, {
      id: b.badge_id,
      name: info?.name ?? b.badge_id,
      description: info?.description ?? '',
      color: info?.color ?? '#38BDF8',
      icon: info?.icon ?? 'award',
      isCustom: false,
    });
  }

  for (const r of customRows) {
    const bid = String(r.badge_id);
    const builtin = BUILTIN_BADGE_INFO[bid];
    map.set(bid, {
      id: bid,
      name: r.name ? String(r.name) : builtin?.name ?? bid,
      description: r.description ? String(r.description) : builtin?.description ?? '',
      color: r.color ? String(r.color) : builtin?.color ?? '#38BDF8',
      icon: r.icon ? String(r.icon) : builtin?.icon ?? 'award',
      isRare: Number(r.is_rare ?? 0) === 1,
      isTemporary: Number(r.is_temporary ?? 0) === 1 || Boolean(r.expires_at),
      expiresAt: r.expires_at ? String(r.expires_at) : null,
      note: String(r.note ?? ''),
      isCustom: !builtin,
    });
  }

  return Array.from(map.values());
}


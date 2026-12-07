import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { db, uploadsRoot } from './db.ts';

export type UserRole =
  | 'owner'
  | 'head_admin'
  | 'admin'
  | 'moderator'
  | 'helper_moderator'
  | 'editor'
  | 'user';

export interface EditorPortalPermissions {
  can_edit_blog: boolean;
  can_edit_announcements: boolean;
  can_edit_podcast: boolean;
  can_edit_academy: boolean;
  can_edit_map: boolean;
  can_edit_archive: boolean;
}

export interface AdminPermissions {
  can_manage_users: boolean;
  can_delete_videos: boolean;
  can_moderate_comments: boolean;
  can_manage_bans: boolean;
  can_manage_reports: boolean;
  can_grant_badges: boolean;
  can_send_system_messages: boolean;
  can_send_global_announcements: boolean;
  can_edit_moderation: boolean;
  can_view_settings: boolean;
  can_edit_settings: boolean;
  can_manage_admins: boolean;
}

export type PermissionKey = keyof AdminPermissions;

export const PERMISSION_KEYS: PermissionKey[] = [
  'can_manage_users',
  'can_delete_videos',
  'can_moderate_comments',
  'can_manage_bans',
  'can_manage_reports',
  'can_grant_badges',
  'can_send_system_messages',
  'can_send_global_announcements',
  'can_edit_moderation',
  'can_view_settings',
  'can_edit_settings',
  'can_manage_admins',
];

export const ALL_TRUE_PERMISSIONS: AdminPermissions = {
  can_manage_users: true,
  can_delete_videos: true,
  can_moderate_comments: true,
  can_manage_bans: true,
  can_manage_reports: true,
  can_grant_badges: true,
  can_send_system_messages: true,
  can_send_global_announcements: true,
  can_edit_moderation: true,
  can_view_settings: true,
  can_edit_settings: true,
  can_manage_admins: true,
};

export const ALL_FALSE_PERMISSIONS: AdminPermissions = {
  can_manage_users: false,
  can_delete_videos: false,
  can_moderate_comments: false,
  can_manage_bans: false,
  can_manage_reports: false,
  can_grant_badges: false,
  can_send_system_messages: false,
  can_send_global_announcements: false,
  can_edit_moderation: false,
  can_view_settings: false,
  can_edit_settings: false,
  can_manage_admins: false,
};

export const DEFAULT_HEAD_ADMIN_PERMISSIONS: AdminPermissions = {
  can_manage_users: true,
  can_delete_videos: true,
  can_moderate_comments: true,
  can_manage_bans: true,
  can_manage_reports: true,
  can_grant_badges: true,
  can_send_system_messages: true,
  can_send_global_announcements: true,
  can_edit_moderation: true,
  can_view_settings: true,
  can_edit_settings: false,
  can_manage_admins: true,
};

export const DEFAULT_ADMIN_PERMISSIONS: AdminPermissions = {
  can_manage_users: true,
  can_delete_videos: true,
  can_moderate_comments: true,
  can_manage_bans: true,
  can_manage_reports: true,
  can_grant_badges: false,
  can_send_system_messages: true,
  can_send_global_announcements: false,
  can_edit_moderation: true,
  can_view_settings: true,
  can_edit_settings: false,
  can_manage_admins: true,
};

export const DEFAULT_MODERATOR_PERMISSIONS: AdminPermissions = {
  can_manage_users: true,
  can_delete_videos: true,
  can_moderate_comments: true,
  can_manage_bans: true,
  can_manage_reports: true,
  can_grant_badges: false,
  can_send_system_messages: true,
  can_send_global_announcements: true,
  can_edit_moderation: false,
  can_view_settings: false,
  can_edit_settings: false,
  can_manage_admins: false,
};

export const DEFAULT_HELPER_MODERATOR_PERMISSIONS: AdminPermissions = {
  can_manage_users: false,
  can_delete_videos: false,
  can_moderate_comments: true,
  can_manage_bans: false,
  can_manage_reports: true,
  can_grant_badges: false,
  can_send_system_messages: false,
  can_send_global_announcements: false,
  can_edit_moderation: false,
  can_view_settings: false,
  can_edit_settings: false,
  can_manage_admins: false,
};

export function normalizeRole(raw: unknown): UserRole {
  if (
    raw === 'owner' ||
    raw === 'head_admin' ||
    raw === 'admin' ||
    raw === 'moderator' ||
    raw === 'helper_moderator' ||
    raw === 'editor'
  ) {
    return raw;
  }
  return 'user';
}

export function isStaffRole(role: string): boolean {
  return (
    role === 'owner' ||
    role === 'head_admin' ||
    role === 'admin' ||
    role === 'moderator' ||
    role === 'helper_moderator'
  );
}

export function getEditorPortalPermissions(userId: string, roleRaw: string): EditorPortalPermissions {
  const role = normalizeRole(roleRaw);
  if (role === 'owner') {
    return {
      can_edit_blog: true,
      can_edit_announcements: true,
      can_edit_podcast: true,
      can_edit_academy: true,
      can_edit_map: true,
      can_edit_archive: true,
    };
  }
  const row = db.prepare('SELECT * FROM user_editor_permissions WHERE user_id = ?').get(userId) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    const isEd = role === 'editor';
    return {
      can_edit_blog: isEd,
      can_edit_announcements: false,
      can_edit_podcast: isEd,
      can_edit_academy: isEd,
      can_edit_map: false,
      can_edit_archive: false,
    };
  }
  return {
    can_edit_blog: Number(row.can_edit_blog) === 1,
    can_edit_announcements: Number(row.can_edit_announcements) === 1,
    can_edit_podcast: Number(row.can_edit_podcast) === 1,
    can_edit_academy: Number(row.can_edit_academy) === 1,
    can_edit_map: Number(row.can_edit_map) === 1,
    can_edit_archive: Number(row.can_edit_archive) === 1,
  };
}

export function getEffectivePermissions(userId: string, roleRaw: string): AdminPermissions {
  const role = normalizeRole(roleRaw);
  if (role === 'owner') return { ...ALL_TRUE_PERMISSIONS };
  if (role === 'user') return { ...ALL_FALSE_PERMISSIONS };

  const row = db.prepare('SELECT * FROM admin_permissions WHERE user_id = ?').get(userId) as
    | Record<string, unknown>
    | undefined;

  if (!row) {
    if (role === 'head_admin') return { ...DEFAULT_HEAD_ADMIN_PERMISSIONS };
    if (role === 'admin') return { ...DEFAULT_ADMIN_PERMISSIONS };
    if (role === 'helper_moderator') return { ...DEFAULT_HELPER_MODERATOR_PERMISSIONS };
    return { ...DEFAULT_MODERATOR_PERMISSIONS };
  }

  return {
    can_manage_users: Number(row.can_manage_users) === 1,
    can_delete_videos: Number(row.can_delete_videos) === 1,
    can_moderate_comments: Number(row.can_moderate_comments) === 1,
    can_manage_bans: Number(row.can_manage_bans) === 1,
    can_manage_reports: Number(row.can_manage_reports) === 1,
    can_grant_badges: Number(row.can_grant_badges) === 1,
    can_send_system_messages: Number(row.can_send_system_messages) === 1,
    can_send_global_announcements: Number(row.can_send_global_announcements) === 1,
    can_edit_moderation: Number(row.can_edit_moderation) === 1,
    can_view_settings: Number(row.can_view_settings) === 1,
    can_edit_settings: Number(row.can_edit_settings) === 1,
    can_manage_admins: Number(row.can_manage_admins) === 1,
  };
}

export function logAdminAction(
  actor: { id: string; username: string; role: string },
  action: string,
  targetType = '',
  targetId: string | null = null,
  details = ''
): void {
  try {
    db.prepare(
      'INSERT INTO admin_logs (id, actor_id, actor_username, actor_role, action, target_type, target_id, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      crypto.randomUUID(),
      actor.id,
      actor.username,
      actor.role,
      action.slice(0, 100),
      targetType.slice(0, 40),
      targetId,
      details.slice(0, 400),
      new Date().toISOString()
    );
  } catch {
    // Do not break business flow if audit logging fails unexpectedly
  }
}

export function syncUserRoleRow(userId: string, roleRaw: string, assignedBy: string | null = null): void {
  try {
    const role = normalizeRole(roleRaw);
    db.prepare(
      `INSERT INTO user_roles (user_id, role, assigned_by, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET role = excluded.role, assigned_by = COALESCE(excluded.assigned_by, user_roles.assigned_by), updated_at = excluded.updated_at`
    ).run(userId, role, assignedBy, new Date().toISOString());
  } catch {
    // Keep role sync resilient
  }
}

type LoginLogEntry = {
  userId?: string | null;
  identifier: string;
  ipAddress: string;
  userAgent?: string;
  success: boolean;
  failureReason?: string;
};

// A bejelentkezési napló írása nem lassíthatja a belépést: háttérben, kötegelve megy.
const loginLogQueue: LoginLogEntry[] = [];
let loginLogTimer: ReturnType<typeof setTimeout> | null = null;

function flushLoginLogs(): void {
  loginLogTimer = null;
  if (loginLogQueue.length === 0) return;
  const dropCount = Math.max(0, loginLogQueue.length - 5);
  if (dropCount > 0) loginLogQueue.splice(0, dropCount);
  const batch = loginLogQueue.splice(0, loginLogQueue.length);
  try {
    const stmt = db.prepare(
      `INSERT INTO login_logs (id, user_id, identifier, ip_address, user_agent, success, failure_reason, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const entry of batch) {
      stmt.run(
        crypto.randomUUID(),
        entry.userId ?? null,
        entry.identifier.slice(0, 120),
        entry.ipAddress.slice(0, 80),
        (entry.userAgent ?? '').slice(0, 240),
        entry.success ? 1 : 0,
        (entry.failureReason ?? '').slice(0, 160),
        new Date().toISOString()
      );
    }
  } catch {
    // Do not fail login flow on audit write issue
  }
}

export function recordLoginLog(entry: LoginLogEntry): void {
  loginLogQueue.push(entry);
  if (loginLogQueue.length > 50) loginLogQueue.splice(0, loginLogQueue.length - 50);
  if (loginLogTimer) return;
  loginLogTimer = setTimeout(flushLoginLogs, 60_000);
  if (typeof loginLogTimer === 'object' && 'unref' in loginLogTimer) {
    loginLogTimer.unref();
  }
}

export interface AuthUser {
  id: string;
  username: string;
  email: string;
  bio: string;
  avatar_url: string;
  cover_url: string;
  role: UserRole;
  email_verified: number;
  terms_accepted_at: string;
  is_banned: number;
  ban_reason: string;
  ban_until: string | null;
  warnings_count: number;
  hocoins: number;
  hopoints: number;
  equipped_frame: string;
  profile_bg: string;
  video_frame: string;
  snow_profile_theme: string;
  last_daily_gift: string | null;
  show_online_status: number;
  allow_dms: number;
  private_profile: number;
  is_verified_creator: number;
  is_locked: number;
  lock_reason: string;
  is_premium: number;
  premium_until: string | null;
  profile_visibility: string;
  videos_visibility: string;
  who_can_dm: string;
  who_can_friend: string;
  who_visits_room: string;
  who_visits_world: string;
  discoverable_in_friends: number;
  interests_json: string;
  privacy_consents_json: string;
  last_seen_at: string | null;
  created_at: string;
}

export interface AuthedRequest extends Request {
  authUser?: AuthUser;
  authTokenHash?: string;
  adminElevated?: boolean;
  permissions?: AdminPermissions;
}

export function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) return reject(err);
      resolve(`${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

export function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const parts = storedHash.split(':');
    if (parts.length !== 2) return resolve(false);
    const [salt, keyHex] = parts;
    const keyBuf = Buffer.from(keyHex, 'hex');
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) return reject(err);
      if (keyBuf.length !== derivedKey.length) return resolve(false);
      resolve(crypto.timingSafeEqual(keyBuf, derivedKey));
    });
  });
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function parseDeviceLabel(uaRaw: string): string {
  const ua = uaRaw.toLowerCase();
  let os = 'Asztali böngésző';
  if (ua.includes('iphone')) os = 'iPhone';
  else if (ua.includes('ipad')) os = 'iPad';
  else if (ua.includes('android')) os = 'Android';
  else if (ua.includes('windows')) os = 'Windows';
  else if (ua.includes('mac os') || ua.includes('macintosh')) os = 'macOS';
  else if (ua.includes('linux')) os = 'Linux';

  let browser = '';
  if (ua.includes('edg/')) browser = 'Edge';
  else if (ua.includes('chrome/')) browser = 'Chrome';
  else if (ua.includes('firefox/')) browser = 'Firefox';
  else if (ua.includes('safari/')) browser = 'Safari';
  return browser ? `${os} · ${browser}` : os;
}

export function createSession(
  userId: string,
  adminElevated = false,
  meta?: { ipAddress?: string; userAgent?: string }
): string {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const now = new Date();
  const expires = new Date(now.getTime() + 1000 * 60 * 60 * 24 * 14);
  const ua = (meta?.userAgent ?? '').slice(0, 240);
  const ip = (meta?.ipAddress ?? '').slice(0, 80);
  const deviceLabel = parseDeviceLabel(ua);
  db.prepare(
    `INSERT INTO sessions (token_hash, user_id, admin_elevated, device_label, ip_address, user_agent, last_active_at, revoked, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
  ).run(tokenHash, userId, adminElevated ? 1 : 0, deviceLabel, ip, ua, now.toISOString(), expires.toISOString(), now.toISOString());
  db.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').run(now.toISOString(), userId);
  return token;
}

export function generateNumericCode(): string {
  return String(crypto.randomInt(100000, 999999));
}

export function safeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// ==================== RFC 6238 TOTP (2FA for HóOwner Security) ====================
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function generateTotpSecret(): string {
  const bytes = crypto.randomBytes(20);
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(secret: string): Buffer {
  const cleaned = secret.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function computeTotpCode(secret: string, counterOffset = 0): string {
  const key = decodeBase32(secret);
  const counter = Math.floor(Date.now() / 1000 / 30) + counterOffset;
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binCode =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binCode % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(secret: string, inputCode: string): boolean {
  const normalized = inputCode.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(normalized)) return false;
  for (const offset of [-1, 0, 1]) {
    if (safeEqualString(normalized, computeTotpCode(secret, offset))) {
      return true;
    }
  }
  return false;
}

export function recordSystemError(source: string, message: string, stack = ''): void {
  try {
    db.prepare('INSERT INTO system_errors (id, source, message, stack, created_at) VALUES (?, ?, ?, ?, ?)').run(
      crypto.randomUUID(),
      source.slice(0, 80),
      message.slice(0, 500),
      stack.slice(0, 1200),
      new Date().toISOString()
    );
  } catch {
    // ignore logging failure
  }
}

type TelemetryEntry = {
  kind: 'request' | 'error' | 'db_error' | 'upload' | 'pwa';
  route?: string;
  statusCode?: number;
  durationMs?: number;
  message?: string;
  userId?: string | null;
};

// A telemetria gyűjtve, kötegelve íródik ki, így nem terheli a kérések útját.
const telemetryQueue: TelemetryEntry[] = [];
let telemetryTimer: ReturnType<typeof setTimeout> | null = null;

// Replica módban minden beszúrt sor külön hálózati körút, ezért egyszerre csak
// néhány sort írunk ki; a többlet diagnosztikai adat elvész, ez belefér.
const TELEMETRY_FLUSH_LIMIT = 5;

function flushTelemetry(): void {
  telemetryTimer = null;
  if (telemetryQueue.length === 0) return;
  const dropCount = Math.max(0, telemetryQueue.length - TELEMETRY_FLUSH_LIMIT);
  if (dropCount > 0) telemetryQueue.splice(0, dropCount);
  const batch = telemetryQueue.splice(0, telemetryQueue.length);
  try {
    const stmt = db.prepare(
      `INSERT INTO system_telemetry (id, kind, route, status_code, duration_ms, message, user_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertMany = db.transaction((rows: TelemetryEntry[]) => {
      for (const row of rows) {
        stmt.run(
          crypto.randomUUID(),
          row.kind,
          (row.route ?? '').slice(0, 160),
          Number(row.statusCode ?? 200),
          Number(row.durationMs ?? 0),
          (row.message ?? '').slice(0, 320),
          row.userId ?? null,
          new Date().toISOString()
        );
      }
    });
    insertMany(batch);
  } catch {
    // non-fatal telemetry write
  }
}

export function recordTelemetryEvent(entry: TelemetryEntry): void {
  telemetryQueue.push(entry);
  if (telemetryQueue.length > 400) telemetryQueue.splice(0, telemetryQueue.length - 400);
  if (telemetryTimer) return;
  telemetryTimer = setTimeout(flushTelemetry, 300_000);
  if (typeof telemetryTimer === 'object' && 'unref' in telemetryTimer) {
    telemetryTimer.unref();
  }
}

export function recordSecurityEvent(entry: {
  severity?: 'low' | 'medium' | 'high' | 'critical';
  eventType: string;
  ipAddress?: string;
  userId?: string | null;
  identifier?: string;
  details?: string;
}): void {
  try {
    db.prepare(
      `INSERT INTO security_events (id, severity, event_type, ip_address, user_id, identifier, details, resolved, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
    ).run(
      crypto.randomUUID(),
      entry.severity ?? 'medium',
      entry.eventType.slice(0, 80),
      (entry.ipAddress ?? '').slice(0, 80),
      entry.userId ?? null,
      (entry.identifier ?? '').slice(0, 120),
      (entry.details ?? '').slice(0, 400),
      new Date().toISOString()
    );
  } catch {
    // non-fatal security log
  }
}

export async function verifyOwnerStepUp(
  userId: string,
  passcodeOrPassword: string,
  totpCode = ''
): Promise<{ ok: boolean; error?: string }> {
  const row = db
    .prepare('SELECT password_hash, owner_totp_enabled, owner_totp_secret FROM users WHERE id = ?')
    .get(userId) as
    | { password_hash: string; owner_totp_enabled: number; owner_totp_secret: string | null }
    | undefined;
  if (!row) return { ok: false, error: 'A felhasználó nem található.' };

  const input = passcodeOrPassword.trim();
  if (!input) {
    return { ok: false, error: 'A kritikus művelethez add meg a tulajdonosi mesterkódot vagy fiókjelszavadat.' };
  }

  const envPasscode = process.env.OWNER_PASSCODE?.trim() ?? '';
  const storedHashRow = db.prepare("SELECT value FROM app_settings WHERE key = 'owner_passcode_hash'").get() as
    | { value: string }
    | undefined;

  let secretOk = false;
  if (envPasscode && safeEqualString(input, envPasscode)) secretOk = true;
  if (!secretOk && storedHashRow?.value && (await verifyPassword(input, storedHashRow.value))) secretOk = true;
  if (!secretOk && (await verifyPassword(input, row.password_hash))) secretOk = true;

  if (!secretOk) {
    return { ok: false, error: 'Hibás tulajdonosi mesterkód vagy jelszó.' };
  }

  if (Number(row.owner_totp_enabled ?? 0) === 1 && row.owner_totp_secret) {
    if (!verifyTotpCode(row.owner_totp_secret, totpCode)) {
      return { ok: false, error: 'Érvénytelen vagy hiányzó 6 jegyű 2FA kód.' };
    }
  }
  return { ok: true };
}

export function isSafeHttpOrUploadUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/uploads/') || trimmed.startsWith('/stickers/') || trimmed.startsWith('/')) {
    return !trimmed.startsWith('//');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeSvgMarkup(rawSvg: string): string {
  const trimmed = rawSvg.trim();
  if (!trimmed || !trimmed.toLowerCase().includes('<svg')) return '';
  // Strip script tags, foreignObject, event handlers, and javascript: URIs
  return trimmed
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?>[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(['"])[\s\S]*?\1/gi, '')
    .replace(/\son[a-z]+\s*=\s*[^\s>]+/gi, '')
    .replace(/javascript:/gi, '')
    .slice(0, 12000);
}

const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

export function checkLockout(key: string): { locked: boolean; remainingSeconds: number } {
  const row = db
    .prepare('SELECT attempts, locked_until, last_attempt_at FROM login_attempts WHERE key = ?')
    .get(key) as { attempts: number; locked_until: string | null; last_attempt_at: string } | undefined;
  if (!row || !row.locked_until) {
    return { locked: false, remainingSeconds: 0 };
  }
  const lockedUntilMs = new Date(row.locked_until).getTime();
  const nowMs = Date.now();
  if (lockedUntilMs > nowMs) {
    return { locked: true, remainingSeconds: Math.ceil((lockedUntilMs - nowMs) / 1000) };
  }
  db.prepare('DELETE FROM login_attempts WHERE key = ?').run(key);
  return { locked: false, remainingSeconds: 0 };
}

export function recordFailedAttempt(
  key: string,
  maxLimit = MAX_ATTEMPTS
): { locked: boolean; remainingAttempts: number; remainingSeconds: number } {
  const now = new Date();
  const row = db
    .prepare('SELECT attempts, last_attempt_at FROM login_attempts WHERE key = ?')
    .get(key) as { attempts: number; last_attempt_at: string } | undefined;

  let attempts = 1;
  if (row) {
    const lastMs = new Date(row.last_attempt_at).getTime();
    if (now.getTime() - lastMs < LOCKOUT_MS) {
      attempts = row.attempts + 1;
    }
  }

  let lockedUntil: string | null = null;
  if (attempts >= maxLimit) {
    lockedUntil = new Date(now.getTime() + LOCKOUT_MS).toISOString();
  }

  db.prepare(
    `INSERT INTO login_attempts (key, attempts, locked_until, last_attempt_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET attempts = excluded.attempts, locked_until = excluded.locked_until, last_attempt_at = excluded.last_attempt_at`
  ).run(key, attempts, lockedUntil, now.toISOString());

  return {
    locked: Boolean(lockedUntil),
    remainingAttempts: Math.max(0, maxLimit - attempts),
    remainingSeconds: lockedUntil ? Math.ceil(LOCKOUT_MS / 1000) : 0,
  };
}

export function clearFailedAttempts(key: string): void {
  db.prepare('DELETE FROM login_attempts WHERE key = ?').run(key);
}

export function findBannedWordsInText(text: string): string[] {
  if (!text) return [];
  const normalized = text.toLowerCase();
  const words = db.prepare('SELECT word FROM banned_words').all() as { word: string }[];
  const matched: string[] = [];
  for (const row of words) {
    const w = row.word.trim().toLowerCase();
    if (!w) continue;
    if (normalized.includes(w)) {
      matched.push(row.word);
    }
  }
  return matched;
}

export function safeUnlinkUpload(publicUrl: string): void {
  if (!publicUrl || !publicUrl.startsWith('/uploads/')) return;
  const relPath = publicUrl.replace(/^\/uploads\//, '');
  const resolved = path.resolve(uploadsRoot, relPath);
  if (!resolved.startsWith(uploadsRoot + path.sep)) return;
  try {
    if (fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
    }
  } catch {
    // Ignore file cleanup error
  }
}

export function isUserOnline(lastSeenAt: string | null | undefined, showOnlineStatus: number | boolean): boolean {
  if (!showOnlineStatus || !lastSeenAt) return false;
  const ms = new Date(lastSeenAt).getTime();
  return Number.isFinite(ms) && Date.now() - ms < 120_000;
}

export function verifySessionToken(
  token: string
): { user: AuthUser; tokenHash: string; adminElevated: boolean; permissions: AdminPermissions } | null {
  if (!token) return null;
  const tokenHash = hashToken(token);

  const cached = sessionCache.get(tokenHash);
  if (cached && cached.expires > Date.now()) {
    touchLastSeenThrottled(cached.value.user.id, tokenHash);
    return cached.value;
  }

  const row = db
    .prepare(
      `SELECT s.token_hash, s.admin_elevated, s.expires_at, s.revoked,
              u.id, u.username, u.email, u.bio, u.avatar_url, u.cover_url, u.role, u.email_verified,
              u.terms_accepted_at, u.is_banned, u.ban_reason, u.ban_until, u.warnings_count,
              u.hocoins, u.hopoints, u.equipped_frame, u.profile_bg, u.video_frame, u.snow_profile_theme,
              u.last_daily_gift, u.show_online_status, u.allow_dms, u.private_profile,
              u.is_verified_creator, u.is_locked, u.lock_reason, u.is_premium, u.premium_until,
              u.profile_visibility, u.videos_visibility, u.who_can_dm, u.who_can_friend,
              u.who_visits_room, u.who_visits_world, u.discoverable_in_friends, u.interests_json,
              u.privacy_consents_json,
              u.last_seen_at, u.created_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as
    | (AuthUser & { token_hash: string; admin_elevated: number; expires_at: string; revoked: number })
    | undefined;

  if (!row) return null;
  if (Number(row.revoked ?? 0) === 1 || new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }

  if (Number(row.is_locked ?? 0) === 1) {
    return null;
  }

  let isBanned = Number(row.is_banned ?? 0);
  let banUntil = row.ban_until ? String(row.ban_until) : null;
  let banReason = String(row.ban_reason ?? '');

  if (isBanned === 1) {
    if (banUntil && new Date(banUntil).getTime() <= Date.now()) {
      db.prepare('UPDATE users SET is_banned = 0, ban_until = NULL, ban_reason = ? WHERE id = ?').run('', row.id);
      isBanned = 0;
      banUntil = null;
      banReason = '';
    } else {
      return null;
    }
  }

  const nowIso = new Date().toISOString();
  touchLastSeenThrottled(row.id, tokenHash);

  const role = normalizeRole(row.role);
  const permissions = getEffectivePermissions(row.id, role);

  const result: SessionInfo = {
    user: {
      id: row.id,
      username: row.username,
      email: row.email,
      bio: row.bio,
      avatar_url: row.avatar_url,
      cover_url: row.cover_url ?? '',
      role,
      email_verified: row.email_verified,
      terms_accepted_at: row.terms_accepted_at,
      is_banned: isBanned,
      ban_reason: banReason,
      ban_until: banUntil,
      warnings_count: Number(row.warnings_count ?? 0),
      hocoins: Number(row.hocoins ?? 50),
      hopoints: Number(row.hopoints ?? 10),
      equipped_frame: String(row.equipped_frame ?? 'none'),
      profile_bg: String(row.profile_bg ?? 'default'),
      video_frame: String(row.video_frame ?? 'none'),
      snow_profile_theme: String(row.snow_profile_theme ?? 'classic'),
      last_daily_gift: row.last_daily_gift ? String(row.last_daily_gift) : null,
      show_online_status: Number(row.show_online_status ?? 1),
      allow_dms: Number(row.allow_dms ?? 1),
      private_profile: Number(row.private_profile ?? 0),
      is_verified_creator: Number(row.is_verified_creator ?? 0),
      is_locked: Number(row.is_locked ?? 0),
      lock_reason: String(row.lock_reason ?? ''),
      is_premium: Number(row.is_premium ?? 0),
      premium_until: row.premium_until ? String(row.premium_until) : null,
      profile_visibility: String(row.profile_visibility ?? 'public'),
      videos_visibility: String(row.videos_visibility ?? 'public'),
      who_can_dm: String(row.who_can_dm ?? 'everyone'),
      who_can_friend: String(row.who_can_friend ?? 'everyone'),
      who_visits_room: String(row.who_visits_room ?? 'friends'),
      who_visits_world: String(row.who_visits_world ?? 'friends'),
      discoverable_in_friends: Number(row.discoverable_in_friends ?? 1),
      interests_json: String(row.interests_json ?? '[]'),
      privacy_consents_json: String(row.privacy_consents_json ?? '{}'),
      last_seen_at: nowIso,
      created_at: row.created_at,
    },
    tokenHash,
    adminElevated: row.admin_elevated === 1,
    permissions,
  };

  if (sessionCache.size > 500) {
    const now = Date.now();
    for (const [key, entry] of sessionCache) {
      if (entry.expires <= now) sessionCache.delete(key);
    }
  }
  sessionCache.set(tokenHash, { value: result, expires: Date.now() + SESSION_CACHE_TTL_MS });

  return result;
}

function extractSessionFromRequest(
  req: Request
): { user: AuthUser; tokenHash: string; adminElevated: boolean; permissions: AdminPermissions } | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return verifySessionToken(token);
}

// Rövid élettartamú munkamenet-gyorsítótár. Minden hitelesített kérésnél a
// session + user + jogosultság lekérdezés és két írás futott le, ami a távoli
// Turso adatbázisnál több száz milliszekundumot adott kérésenként.
const SESSION_CACHE_TTL_MS = 30_000;
const LAST_SEEN_WRITE_INTERVAL_MS = 60_000;

type SessionInfo = {
  user: AuthUser;
  tokenHash: string;
  adminElevated: boolean;
  permissions: AdminPermissions;
};

const sessionCache = new Map<string, { value: SessionInfo; expires: number }>();
const lastSeenWriteAt = new Map<string, number>();

export function invalidateSessionCache(tokenHash: string): void {
  sessionCache.delete(tokenHash);
}

// A jelenlét-frissítéseket is elhalasztjuk: így a kérés útján nincs írás.
let pendingLastSeenTimer: ReturnType<typeof setTimeout> | null = null;
const pendingLastSeen = new Map<string, string>(); // userId -> tokenHash

function flushLastSeen(): void {
  pendingLastSeenTimer = null;
  if (pendingLastSeen.size === 0) return;
  const entries = [...pendingLastSeen.entries()];
  pendingLastSeen.clear();
  try {
    const nowIso = new Date().toISOString();
    const updateUser = db.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?');
    const updateSession = db.prepare('UPDATE sessions SET last_active_at = ? WHERE token_hash = ?');
    const runAll = db.transaction((rows: [string, string][]) => {
      for (const [userId, tokenHash] of rows) {
        updateUser.run(nowIso, userId);
        updateSession.run(nowIso, tokenHash);
      }
    });
    runAll(entries);
  } catch {
    // nem kritikus
  }
}

function touchLastSeenThrottled(userId: string, tokenHash: string): void {
  const lastWrite = lastSeenWriteAt.get(userId) ?? 0;
  if (Date.now() - lastWrite < LAST_SEEN_WRITE_INTERVAL_MS) return;
  lastSeenWriteAt.set(userId, Date.now());
  pendingLastSeen.set(userId, tokenHash);
  if (pendingLastSeenTimer) return;
  pendingLastSeenTimer = setTimeout(flushLastSeen, 60_000);
  if (typeof pendingLastSeenTimer === 'object' && 'unref' in pendingLastSeenTimer) {
    pendingLastSeenTimer.unref();
  }
}

export function optionalAuth(req: AuthedRequest, _res: Response, next: NextFunction): void {
  const extracted = extractSessionFromRequest(req);
  if (extracted) {
    req.authUser = extracted.user;
    req.authTokenHash = extracted.tokenHash;
    req.adminElevated = extracted.adminElevated;
    req.permissions = extracted.permissions;
  }
  next();
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const extracted = extractSessionFromRequest(req);
  if (!extracted) {
    res.status(401).json({ error: 'A művelethez bejelentkezés szükséges.' });
    return;
  }
  req.authUser = extracted.user;
  req.authTokenHash = extracted.tokenHash;
  req.adminElevated = extracted.adminElevated;
  req.permissions = extracted.permissions;
  next();
}

export function requireStaff(req: AuthedRequest, res: Response, next: NextFunction): void {
  const extracted = extractSessionFromRequest(req);
  if (!extracted) {
    res.status(401).json({ error: 'Hitelesítés szükséges.' });
    return;
  }
  if (!isStaffRole(extracted.user.role) || (extracted.user.role !== 'owner' && !extracted.adminElevated)) {
    res.status(403).json({ error: 'Ehhez a művelethez megerősített adminisztrátori vagy tulajdonosi belépés szükséges.' });
    return;
  }
  req.authUser = extracted.user;
  req.authTokenHash = extracted.tokenHash;
  req.adminElevated = extracted.adminElevated;
  req.permissions = extracted.permissions;
  next();
}

export function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  requireStaff(req, res, next);
}

export function requireOwner(req: AuthedRequest, res: Response, next: NextFunction): void {
  const extracted = extractSessionFromRequest(req);
  if (!extracted) {
    res.status(401).json({ error: 'Hitelesítés szükséges.' });
    return;
  }
  if (extracted.user.role !== 'owner') {
    res.status(403).json({ error: 'Kizárólag a HóTikTok Tulajdonosa hajthatja végre ezt a műveletet.' });
    return;
  }
  req.authUser = extracted.user;
  req.authTokenHash = extracted.tokenHash;
  req.adminElevated = extracted.adminElevated;
  req.permissions = extracted.permissions;
  next();
}

export function requirePermission(permission: PermissionKey) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    const extracted = extractSessionFromRequest(req);
    if (!extracted) {
      res.status(401).json({ error: 'Hitelesítés szükséges.' });
      return;
    }
    if (!isStaffRole(extracted.user.role) || (extracted.user.role !== 'owner' && !extracted.adminElevated)) {
      res.status(403).json({ error: 'Megerősített admin/tulajdonosi belépés szükséges.' });
      return;
    }
    if (extracted.user.role !== 'owner' && !extracted.permissions[permission]) {
      res.status(403).json({ error: 'Ehhez a művelethez nincs engedélyezve a szükséges jogosultságod.' });
      return;
    }
    req.authUser = extracted.user;
    req.authTokenHash = extracted.tokenHash;
    req.adminElevated = extracted.adminElevated;
    req.permissions = extracted.permissions;
    next();
  };
}

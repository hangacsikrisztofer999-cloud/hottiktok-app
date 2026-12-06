import crypto from 'node:crypto';
import { Router } from 'express';
import type { Response } from 'express';
import { db, getSetting, setSetting } from '../db.ts';
import { requireAuth, requirePermission, requireStaff } from '../security.ts';
import type { AuthedRequest } from '../security.ts';
import { broadcastLiveRoom, getLiveViewerCount } from '../ws.ts';
import { broadcastAll } from '../ws.ts';

interface LiveSessionRow {
  id: string;
  host_id: string;
  title: string;
  status: string;
  started_at: string;
  ended_at: string | null;
  peak_viewers: number;
  total_coins: number;
  gift_count: number;
}

interface GiftRow {
  id: string;
  name: string;
  emoji: string;
  price: number;
  tier: string;
  animation: string;
  sort_order: number;
  is_active: number;
}

const DEFAULT_GIFTS: GiftRow[] = [
  { id: 'snowflake', name: 'Hópehely', emoji: '❄️', price: 1, tier: 'basic', animation: 'fall', sort_order: 10, is_active: 1 },
  { id: 'snowball', name: 'Hógolyó', emoji: '⚪', price: 5, tier: 'basic', animation: 'throw', sort_order: 20, is_active: 1 },
  { id: 'cocoa', name: 'Forró kakaó', emoji: '☕', price: 10, tier: 'basic', animation: 'float', sort_order: 30, is_active: 1 },
  { id: 'star', name: 'Hócsillag', emoji: '⭐', price: 25, tier: 'basic', animation: 'sparkle', sort_order: 40, is_active: 1 },
  { id: 'giftbox', name: 'Ajándékcsomag', emoji: '🎁', price: 50, tier: 'basic', animation: 'bounce', sort_order: 50, is_active: 1 },
  { id: 'snowman', name: 'Hóember', emoji: '⛄', price: 100, tier: 'basic', animation: 'bounce', sort_order: 60, is_active: 1 },
  { id: 'tree', name: 'Karácsonyfa', emoji: '🎄', price: 250, tier: 'premium', animation: 'tree', sort_order: 70, is_active: 1 },
  { id: 'crown', name: 'Hókorona', emoji: '👑', price: 500, tier: 'premium', animation: 'crown', sort_order: 80, is_active: 1 },
  { id: 'aurora', name: 'Aurora', emoji: '🌌', price: 1000, tier: 'premium', animation: 'aurora', sort_order: 90, is_active: 1 },
  { id: 'castle', name: 'Jégvár', emoji: '🏰', price: 2500, tier: 'premium', animation: 'castle', sort_order: 100, is_active: 1 },
  { id: 'dragon', name: 'Hósárkány', emoji: '🐉', price: 5000, tier: 'legendary', animation: 'dragon', sort_order: 110, is_active: 1 },
  { id: 'universe', name: 'Hóuniverzum', emoji: '🌠', price: 10000, tier: 'legendary', animation: 'universe', sort_order: 120, is_active: 1 },
];

function ensureGiftCatalog(): void {
  const count = db.prepare('SELECT COUNT(*) AS c FROM live_gift_catalog').get() as { c: number } | undefined;
  if (Number(count?.c ?? 0) > 0) return;
  const insert = db.prepare(
    'INSERT OR IGNORE INTO live_gift_catalog (id, name, emoji, price, tier, animation, sort_order, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  );
  const runAll = db.transaction((rows: GiftRow[]) => {
    for (const g of rows) {
      insert.run(g.id, g.name, g.emoji, g.price, g.tier, g.animation, g.sort_order, g.is_active);
    }
  });
  runAll(DEFAULT_GIFTS);
}

function mapGift(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    name: String(row.name),
    emoji: String(row.emoji ?? '🎁'),
    price: Number(row.price ?? 0),
    tier: String(row.tier ?? 'basic'),
    animation: String(row.animation ?? 'float'),
    sortOrder: Number(row.sort_order ?? 0),
    isActive: Number(row.is_active ?? 1) === 1,
  };
}

function getSession(sessionId: string): LiveSessionRow | undefined {
  return db.prepare('SELECT * FROM live_sessions WHERE id = ?').get(sessionId) as LiveSessionRow | undefined;
}

function buildSummary(sessionId: string) {
  const session = getSession(sessionId);
  if (!session) return null;
  const host = db
    .prepare('SELECT id, username, avatar_url, hocoins FROM users WHERE id = ?')
    .get(session.host_id) as { id: string; username: string; avatar_url: string; hocoins: number } | undefined;

  const gifts = db
    .prepare(
      `SELECT gift_id, gift_name, SUM(quantity) AS qty, SUM(total_coins) AS coins
       FROM live_gift_transactions WHERE session_id = ?
       GROUP BY gift_id, gift_name ORDER BY coins DESC`
    )
    .all(sessionId) as { gift_id: string; gift_name: string; qty: number; coins: number }[];

  const topGifters = db
    .prepare(
      `SELECT t.sender_id, u.username, u.avatar_url, SUM(t.total_coins) AS coins, COUNT(*) AS cnt, SUM(t.quantity) AS qty
       FROM live_gift_transactions t LEFT JOIN users u ON u.id = t.sender_id
       WHERE t.session_id = ? GROUP BY t.sender_id ORDER BY coins DESC LIMIT 10`
    )
    .all(sessionId) as { sender_id: string; username: string | null; avatar_url: string | null; coins: number; cnt: number; qty: number }[];

  const giftedCoins = Number(session.total_coins ?? 0);
  return {
    sessionId: session.id,
    title: session.title,
    hostId: session.host_id,
    hostUsername: host?.username ?? 'Közvetítő',
    hostAvatar: host?.avatar_url ?? '',
    startedAt: session.started_at,
    endedAt: session.ended_at,
    durationSec: Math.max(
      0,
      Math.round(
        ((session.ended_at ? new Date(session.ended_at).getTime() : Date.now()) -
          new Date(session.started_at).getTime()) /
          1000
      )
    ),
    peakViewers: Number(session.peak_viewers ?? 0),
    currentViewers: getLiveViewerCount(session.id),
    giftedCoins,
    giftCount: Number(session.gift_count ?? 0),
    balance: Number(host?.hocoins ?? 0),
    gifts: gifts.map((g) => ({
      giftId: g.gift_id,
      name: g.gift_name,
      quantity: Number(g.qty ?? 0),
      coins: Number(g.coins ?? 0),
    })),
    topGifters: topGifters.map((g) => ({
      userId: g.sender_id,
      username: g.username ?? 'Felhasználó',
      avatarUrl: g.avatar_url ?? '',
      coins: Number(g.coins ?? 0),
      giftCount: Number(g.qty ?? 0),
    })),
  };
}

export function createLiveRouter() {
  const router = Router();
  ensureGiftCatalog();

  // ==================== NYILVÁNOS ====================
  router.get('/live/settings', (_req, res: Response) => {
    res.json({
      enabled: getSetting('feature_live_enabled') !== '0',
      giftsEnabled: getSetting('live_gifts_enabled') !== '0',
      minStartCoins: Number(getSetting('live_min_start_coins') ?? '0'),
    });
  });

  router.get('/live/gifts', (_req, res: Response) => {
    const rows = db
      .prepare('SELECT * FROM live_gift_catalog WHERE is_active = 1 ORDER BY sort_order ASC, price ASC')
      .all() as Record<string, unknown>[];
    res.json(rows.map(mapGift));
  });

  router.get('/live/sessions', (_req, res: Response) => {
    const rows = db
      .prepare(
        `SELECT s.*, u.username, u.avatar_url, u.is_premium
         FROM live_sessions s JOIN users u ON u.id = s.host_id
         WHERE s.status = 'live' ORDER BY s.started_at DESC LIMIT 50`
      )
      .all() as (LiveSessionRow & { username: string; avatar_url: string; is_premium: number })[];
    res.json(
      rows.map((s) => ({
        id: s.id,
        title: s.title,
        hostId: s.host_id,
        hostUsername: s.username,
        hostAvatar: s.avatar_url,
        hostPremium: Number(s.is_premium ?? 0) === 1,
        startedAt: s.started_at,
        viewers: getLiveViewerCount(s.id),
        peakViewers: Number(s.peak_viewers ?? 0),
        totalCoins: Number(s.total_coins ?? 0),
        giftCount: Number(s.gift_count ?? 0),
      }))
    );
  });

  router.get('/live/:id', (req, res: Response) => {
    const sessionId = String(req.params.id);
    const session = getSession(sessionId);
    if (!session) {
      res.status(404).json({ error: 'A közvetítés nem található.' });
      return;
    }
    const host = db
      .prepare('SELECT id, username, avatar_url, is_premium FROM users WHERE id = ?')
      .get(session.host_id) as { id: string; username: string; avatar_url: string; is_premium: number } | undefined;
    const chat = db
      .prepare(
        `SELECT m.id, m.user_id, m.message, m.created_at, u.username, u.avatar_url
         FROM live_chat_messages m LEFT JOIN users u ON u.id = m.user_id
         WHERE m.session_id = ? ORDER BY m.created_at DESC LIMIT 60`
      )
      .all(sessionId) as { id: string; user_id: string; message: string; created_at: string; username: string; avatar_url: string }[];
    const recentGifts = db
      .prepare(
        `SELECT t.id, t.gift_name, t.quantity, t.total_coins, t.created_at, u.username, u.avatar_url
         FROM live_gift_transactions t LEFT JOIN users u ON u.id = t.sender_id
         WHERE t.session_id = ? ORDER BY t.created_at DESC LIMIT 40`
      )
      .all(sessionId) as {
      id: string;
      gift_name: string;
      quantity: number;
      total_coins: number;
      created_at: string;
      username: string;
      avatar_url: string;
    }[];
    res.json({
      id: session.id,
      title: session.title,
      status: session.status,
      hostId: session.host_id,
      hostUsername: host?.username ?? 'Közvetítő',
      hostAvatar: host?.avatar_url ?? '',
      hostPremium: Number(host?.is_premium ?? 0) === 1,
      startedAt: session.started_at,
      endedAt: session.ended_at,
      viewers: getLiveViewerCount(session.id),
      peakViewers: Number(session.peak_viewers ?? 0),
      totalCoins: Number(session.total_coins ?? 0),
      giftCount: Number(session.gift_count ?? 0),
      chat: chat.reverse().map((c) => ({
        id: c.id,
        userId: c.user_id,
        username: c.username ?? 'Felhasználó',
        avatarUrl: c.avatar_url ?? '',
        message: c.message,
        createdAt: c.created_at,
      })),
      recentGifts: recentGifts.map((g) => ({
        id: g.id,
        giftName: g.gift_name,
        quantity: Number(g.quantity ?? 1),
        coins: Number(g.total_coins ?? 0),
        username: g.username ?? 'Felhasználó',
        avatarUrl: g.avatar_url ?? '',
        createdAt: g.created_at,
      })),
    });
  });

  // ==================== KÖZVETÍTÉS INDÍTÁSA / BEFEJEZÉSE ====================
  router.post('/live/start', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    if (getSetting('feature_live_enabled') === '0') {
      res.status(403).json({ error: 'A LIVE közvetítés jelenleg ki van kapcsolva.' });
      return;
    }
    const me = db
      .prepare('SELECT id, is_banned, is_locked, live_restricted, live_restriction_reason FROM users WHERE id = ?')
      .get(user.id) as
      | { id: string; is_banned: number; is_locked: number; live_restricted: number; live_restriction_reason: string }
      | undefined;
    if (!me) {
      res.status(404).json({ error: 'A fiók nem található.' });
      return;
    }
    if (me.is_banned === 1 || me.is_locked === 1) {
      res.status(403).json({ error: 'A fiókod jelenleg nem indíthat élő közvetítést.' });
      return;
    }
    if (Number(me.live_restricted ?? 0) === 1) {
      res.status(403).json({
        error: `A LIVE jogosultságod korlátozva van.${me.live_restriction_reason ? ` Indok: ${me.live_restriction_reason}` : ''}`,
      });
      return;
    }

    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 80) : '';
    const existing = db.prepare("SELECT id FROM live_sessions WHERE host_id = ? AND status = 'live'").get(user.id) as
      | { id: string }
      | undefined;
    if (existing) {
      res.json({ ok: true, alreadyLive: true, sessionId: existing.id });
      return;
    }
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO live_sessions (id, host_id, title, status, started_at, peak_viewers, total_coins, gift_count) VALUES (?, ?, ?, ?, ?, 0, 0, 0)'
    ).run(id, user.id, title || `${user.username} élő adása`, 'live', now);
    broadcastAll('live:list_changed', { sessionId: id });
    res.status(201).json({ ok: true, sessionId: id });
  });

  router.post('/live/:id/end', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const sessionId = String(req.params.id);
    const session = getSession(sessionId);
    if (!session) {
      res.status(404).json({ error: 'A közvetítés nem található.' });
      return;
    }
    const isAdmin = ['owner', 'head_admin', 'admin'].includes(user.role);
    if (session.host_id !== user.id && !isAdmin) {
      res.status(403).json({ error: 'Csak a közvetítő fejezheti be az adást.' });
      return;
    }
    if (session.status === 'live') {
      db.prepare("UPDATE live_sessions SET status = 'ended', ended_at = ? WHERE id = ?").run(
        new Date().toISOString(),
        sessionId
      );
      broadcastLiveRoom(sessionId, 'live:ended', { sessionId, hostId: session.host_id });
      broadcastAll('live:list_changed', { sessionId });
    }
    res.json({ ok: true, summary: buildSummary(sessionId) });
  });

  router.get('/live/:id/summary', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const sessionId = String(req.params.id);
    const session = getSession(sessionId);
    if (!session) {
      res.status(404).json({ error: 'A közvetítés nem található.' });
      return;
    }
    const isAdmin = ['owner', 'head_admin', 'admin', 'moderator'].includes(user.role);
    if (session.host_id !== user.id && !isAdmin) {
      res.status(403).json({ error: 'Nincs jogosultságod az összesítő megtekintéséhez.' });
      return;
    }
    res.json(buildSummary(sessionId));
  });

  // ==================== AJÁNDÉKKÜLDÉS ====================
  router.post('/live/:id/gift', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const sessionId = String(req.params.id);
    const giftId = typeof req.body?.giftId === 'string' ? req.body.giftId.trim() : '';
    const quantity = Math.min(99, Math.max(1, Math.floor(Number(req.body?.quantity) || 1)));
    const idempotencyKey =
      typeof req.body?.idempotencyKey === 'string' && req.body.idempotencyKey.length > 0
        ? req.body.idempotencyKey.slice(0, 80)
        : '';

    if (!giftId || !idempotencyKey) {
      res.status(400).json({ error: 'Hiányzó ajándék vagy tranzakció-azonosító.' });
      return;
    }
    if (getSetting('live_gifts_enabled') === '0') {
      res.status(403).json({ error: 'Az ajándékozás jelenleg szünetel.' });
      return;
    }
    const existingTx = db
      .prepare('SELECT * FROM live_gift_transactions WHERE idempotency_key = ?')
      .get(idempotencyKey) as { total_coins: number; gift_name: string } | undefined;
    if (existingTx) {
      const balance = db.prepare('SELECT hocoins FROM users WHERE id = ?').get(user.id) as { hocoins: number } | undefined;
      res.json({ ok: true, duplicate: true, balance: Number(balance?.hocoins ?? 0) });
      return;
    }

    const session = db.prepare("SELECT * FROM live_sessions WHERE id = ? AND status = 'live'").get(sessionId) as
      | LiveSessionRow
      | undefined;
    if (!session) {
      res.status(404).json({ error: 'A közvetítés már nem él.' });
      return;
    }
    if (session.host_id === user.id) {
      res.status(400).json({ error: 'A saját közvetítésedben nem küldhetsz ajándékot.' });
      return;
    }
    const gift = db.prepare('SELECT * FROM live_gift_catalog WHERE id = ? AND is_active = 1').get(giftId) as
      | GiftRow
      | undefined;
    if (!gift) {
      res.status(404).json({ error: 'Az ajándék nem található.' });
      return;
    }

    const totalCoins = Number(gift.price) * quantity;
    const now = new Date().toISOString();

    try {
      const result = db.transaction(() => {
        const deduct = db
          .prepare('UPDATE users SET hocoins = hocoins - ? WHERE id = ? AND hocoins >= ?')
          .run(totalCoins, user.id, totalCoins);
        if (Number(deduct.changes ?? 0) === 0) {
          return { ok: false as const, error: 'Nincs elég HóCoinod ehhez az ajándékhoz.' };
        }
        db.prepare('UPDATE users SET hocoins = hocoins + ? WHERE id = ?').run(totalCoins, session.host_id);
        const txId = crypto.randomUUID();
        db.prepare(
          `INSERT INTO live_gift_transactions
             (id, session_id, sender_id, host_id, gift_id, gift_name, quantity, unit_price, total_coins, idempotency_key, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          txId,
          sessionId,
          user.id,
          session.host_id,
          gift.id,
          gift.name,
          quantity,
          Number(gift.price),
          totalCoins,
          idempotencyKey,
          now
        );
        db.prepare(
          "INSERT INTO coin_transactions (id, user_id, amount, kind, description, created_at) VALUES (?, ?, ?, 'spend', ?, ?)"
        ).run(crypto.randomUUID(), user.id, -totalCoins, `LIVE ajándék: ${gift.name} ×${quantity}`, now);
        db.prepare(
          "INSERT INTO coin_transactions (id, user_id, amount, kind, description, created_at) VALUES (?, ?, ?, 'earn', ?, ?)"
        ).run(crypto.randomUUID(), session.host_id, totalCoins, `LIVE ajándék beérkezett: ${gift.name} ×${quantity}`, now);
        db.prepare(
          'UPDATE live_sessions SET total_coins = total_coins + ?, gift_count = gift_count + ? WHERE id = ?'
        ).run(totalCoins, quantity, sessionId);
        return { ok: true as const, txId };
      })();

      if (!result.ok) {
        res.status(400).json({ error: result.error });
        return;
      }

      const balanceRow = db.prepare('SELECT hocoins FROM users WHERE id = ?').get(user.id) as { hocoins: number };
      const hostRow = db.prepare('SELECT hocoins FROM users WHERE id = ?').get(session.host_id) as { hocoins: number };
      broadcastLiveRoom(sessionId, 'live:gift', {
        transactionId: result.txId,
        sessionId,
        giftId: gift.id,
        giftName: gift.name,
        emoji: gift.emoji,
        tier: gift.tier,
        animation: gift.animation,
        unitPrice: Number(gift.price),
        quantity,
        totalCoins,
        senderId: user.id,
        senderUsername: user.username,
        senderAvatar: user.avatar_url,
        hostCoins: Number(hostRow?.hocoins ?? 0),
        createdAt: now,
      });
      res.json({
        ok: true,
        transactionId: result.txId,
        giftName: gift.name,
        totalCoins,
        balance: Number(balanceRow?.hocoins ?? 0),
      });
      return;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Ismeretlen hiba.';
      if (message.includes('UNIQUE')) {
        const balance = db.prepare('SELECT hocoins FROM users WHERE id = ?').get(user.id) as { hocoins: number };
        res.json({ ok: true, duplicate: true, balance: Number(balance?.hocoins ?? 0) });
        return;
      }
      res.status(500).json({ error: 'Az ajándék küldése nem sikerült.' });
      return;
    }
  });

  // ==================== ADMIN ====================
  router.get('/admin/live/gifts', requireStaff, (_req: AuthedRequest, res: Response) => {
    const rows = db.prepare('SELECT * FROM live_gift_catalog ORDER BY sort_order ASC, price ASC').all() as Record<
      string,
      unknown
    >[];
    res.json(rows.map(mapGift));
  });

  router.post('/admin/live/gifts', requirePermission('can_manage_users'), (req: AuthedRequest, res: Response) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 40) : '';
    const price = Math.max(1, Math.floor(Number(req.body?.price) || 0));
    const emoji = typeof req.body?.emoji === 'string' ? req.body.emoji.slice(0, 8) : '🎁';
    const tier = ['basic', 'premium', 'legendary'].includes(String(req.body?.tier)) ? String(req.body.tier) : 'basic';
    const animation = typeof req.body?.animation === 'string' ? req.body.animation.slice(0, 20) : 'float';
    if (!name || !price) {
      res.status(400).json({ error: 'A név és az ár kötelező.' });
      return;
    }
    const id = crypto.randomUUID();
    const sortOrder = Number(req.body?.sortOrder) || 500;
    db.prepare(
      'INSERT INTO live_gift_catalog (id, name, emoji, price, tier, animation, sort_order, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, 1)'
    ).run(id, name, emoji, price, tier, animation, sortOrder);
    res.status(201).json({ ok: true, id });
  });

  router.put('/admin/live/gifts/:id', requirePermission('can_manage_users'), (req: AuthedRequest, res: Response) => {
    const id = String(req.params.id);
    const existing = db.prepare('SELECT * FROM live_gift_catalog WHERE id = ?').get(id) as GiftRow | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Az ajándék nem található.' });
      return;
    }
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 40) : existing.name;
    const price = req.body?.price != null ? Math.max(1, Math.floor(Number(req.body.price))) : existing.price;
    const emoji = typeof req.body?.emoji === 'string' ? req.body.emoji.slice(0, 8) : existing.emoji;
    const tier = ['basic', 'premium', 'legendary'].includes(String(req.body?.tier)) ? String(req.body.tier) : existing.tier;
    const animation =
      typeof req.body?.animation === 'string' ? req.body.animation.slice(0, 20) : existing.animation;
    const sortOrder = req.body?.sortOrder != null ? Number(req.body.sortOrder) : existing.sort_order;
    const isActive = req.body?.isActive != null ? (req.body.isActive ? 1 : 0) : existing.is_active;
    db.prepare(
      'UPDATE live_gift_catalog SET name = ?, price = ?, emoji = ?, tier = ?, animation = ?, sort_order = ?, is_active = ? WHERE id = ?'
    ).run(name, price, emoji, tier, animation, sortOrder, isActive, id);
    res.json({ ok: true });
  });

  router.delete('/admin/live/gifts/:id', requirePermission('can_manage_users'), (req: AuthedRequest, res: Response) => {
    const id = String(req.params.id);
    db.prepare('UPDATE live_gift_catalog SET is_active = 0 WHERE id = ?').run(id);
    res.json({ ok: true });
  });

  router.get('/admin/live/transactions', requireStaff, (req: AuthedRequest, res: Response) => {
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
    const rows = db
      .prepare(
        `SELECT t.*, su.username AS sender_username, hu.username AS host_username
         FROM live_gift_transactions t
         LEFT JOIN users su ON su.id = t.sender_id
         LEFT JOIN users hu ON hu.id = t.host_id
         ORDER BY t.created_at DESC LIMIT ?`
      )
      .all(limit) as Record<string, unknown>[];
    res.json(
      rows.map((r) => ({
        id: String(r.id),
        sessionId: String(r.session_id),
        giftName: String(r.gift_name),
        quantity: Number(r.quantity ?? 1),
        totalCoins: Number(r.total_coins ?? 0),
        senderUsername: String(r.sender_username ?? ''),
        hostUsername: String(r.host_username ?? ''),
        createdAt: String(r.created_at),
      }))
    );
  });

  router.get('/admin/live/sessions', requireStaff, (_req: AuthedRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT s.*, u.username FROM live_sessions s LEFT JOIN users u ON u.id = s.host_id
         ORDER BY s.started_at DESC LIMIT 100`
      )
      .all() as (LiveSessionRow & { username: string })[];
    res.json(
      rows.map((s) => ({
        id: s.id,
        title: s.title,
        hostUsername: s.username ?? '',
        status: s.status,
        startedAt: s.started_at,
        endedAt: s.ended_at,
        peakViewers: Number(s.peak_viewers ?? 0),
        totalCoins: Number(s.total_coins ?? 0),
        giftCount: Number(s.gift_count ?? 0),
      }))
    );
  });

  router.post('/admin/live/sessions/:id/stop', requireStaff, (req: AuthedRequest, res: Response) => {
    const sessionId = String(req.params.id);
    const session = getSession(sessionId);
    if (!session) {
      res.status(404).json({ error: 'A közvetítés nem található.' });
      return;
    }
    if (session.status === 'live') {
      db.prepare("UPDATE live_sessions SET status = 'ended', ended_at = ? WHERE id = ?").run(
        new Date().toISOString(),
        sessionId
      );
      broadcastLiveRoom(sessionId, 'live:ended', { sessionId, hostId: session.host_id, forced: true });
      broadcastAll('live:list_changed', { sessionId });
    }
    res.json({ ok: true });
  });

  router.put(
    '/admin/live/users/:userId/restriction',
    requirePermission('can_manage_users'),
    (req: AuthedRequest, res: Response) => {
      const userId = String(req.params.userId);
      const restricted = Boolean(req.body?.restricted);
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 200) : '';
      const user = db.prepare('SELECT id FROM users WHERE id = ?').get(userId);
      if (!user) {
        res.status(404).json({ error: 'A felhasználó nem található.' });
        return;
      }
      db.prepare('UPDATE users SET live_restricted = ?, live_restriction_reason = ? WHERE id = ?').run(
        restricted ? 1 : 0,
        restricted ? reason : '',
        userId
      );
      res.json({ ok: true });
    }
  );

  router.put('/admin/live/settings', requirePermission('can_manage_users'), (req: AuthedRequest, res: Response) => {
    if (req.body?.featureLiveEnabled != null) {
      setSetting('feature_live_enabled', req.body.featureLiveEnabled ? '1' : '0');
    }
    if (req.body?.giftsEnabled != null) {
      setSetting('live_gifts_enabled', req.body.giftsEnabled ? '1' : '0');
    }
    res.json({ ok: true });
  });

  return router;
}

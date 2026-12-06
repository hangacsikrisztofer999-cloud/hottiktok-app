import crypto from 'node:crypto';
import { Router } from 'express';
import type { Response } from 'express';
import {
  BUILTIN_BADGE_INFO,
  awardUserProgress,
  db,
  getRankForPoints,
  getSetting,
  getUserDisplayedBadges,
  grantBadgeIfNew,
  syncWalletRow,
} from '../db.ts';
import { requireAuth } from '../security.ts';
import type { AuthedRequest } from '../security.ts';

export const BADGE_CATALOG: Record<string, { name: string; description: string }> = Object.fromEntries(
  Object.entries(BUILTIN_BADGE_INFO).map(([k, v]) => [k, { name: v.name, description: v.description }])
);

function getActiveCatalogItems() {
  const rows = db
    .prepare('SELECT * FROM virtual_items WHERE is_active = 1 ORDER BY sort_order ASC, price_coins ASC')
    .all() as Record<string, unknown>[];
  return rows.map((r) => ({
    id: String(r.id),
    type: String(r.type),
    name: String(r.name),
    description: String(r.description),
    price: Number(r.price_coins),
    imageUrl: String(r.image_url ?? ''),
    isConsumable: Number(r.is_consumable ?? 0) === 1,
  }));
}

export function createEconomyRouter(
  createNotification: (userId: string, actorId: string, type: string, entityId: string | null, message: string) => void
) {
  const router = Router();

  router.get('/economy/overview', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const today = new Date().toISOString().slice(0, 10);

    const ownedRows = db.prepare('SELECT item_id FROM user_inventory WHERE user_id = ?').all(user.id) as {
      item_id: string;
    }[];
    const ownedIds = ownedRows.map((r) => r.item_id);

    const transactions = db
      .prepare('SELECT * FROM coin_transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 50')
      .all(user.id) as Record<string, unknown>[];

    const badgesRows = db.prepare('SELECT badge_id, earned_at FROM user_badges WHERE user_id = ?').all(user.id) as {
      badge_id: string;
      earned_at: string;
    }[];

    const claims = db
      .prepare('SELECT task_key FROM daily_task_claims WHERE user_id = ? AND claim_date = ?')
      .all(user.id, today) as { task_key: string }[];
    const claimedSet = new Set(claims.map((c) => c.task_key));

    const videosCount = (
      db.prepare('SELECT COUNT(*) as c FROM videos WHERE user_id = ? AND is_removed = 0').get(user.id) as { c: number }
    ).c;
    const totalViews = (
      db.prepare('SELECT COALESCE(SUM(views_count), 0) as s FROM videos WHERE user_id = ? AND is_removed = 0').get(user.id) as {
        s: number;
      }
    ).s;
    const likesGivenToday = (
      db
        .prepare('SELECT COUNT(*) as c FROM video_likes WHERE user_id = ? AND created_at >= ?')
        .get(user.id, `${today}T00:00:00`) as { c: number }
    ).c;
    const commentsCount = (
      db.prepare('SELECT COUNT(*) as c FROM comments WHERE user_id = ? AND is_deleted = 0').get(user.id) as { c: number }
    ).c;
    const ornamentsCount = (
      db.prepare('SELECT COUNT(*) as c FROM tree_ornaments WHERE user_id = ?').get(user.id) as { c: number }
    ).c;

    const myVideos = db
      .prepare(
        'SELECT id, description, featured_until FROM videos WHERE user_id = ? AND is_removed = 0 ORDER BY created_at DESC LIMIT 25'
      )
      .all(user.id) as { id: string; description: string; featured_until: string | null }[];

    const dailyTasks = [
      {
        key: 'daily_checkin',
        title: 'Napi téli belépés',
        rewardCoins: 15,
        rewardPoints: 10,
        completed: true,
        claimed: claimedSet.has('daily_checkin'),
      },
      {
        key: 'daily_like',
        title: 'Kedvelj legalább 1 videót ma',
        rewardCoins: 10,
        rewardPoints: 10,
        completed: likesGivenToday >= 1,
        claimed: claimedSet.has('daily_like'),
      },
      {
        key: 'daily_ornament',
        title: 'Díszítsd a közös HóKarácsonyfát',
        rewardCoins: 15,
        rewardPoints: 15,
        completed: ornamentsCount >= 1,
        claimed: claimedSet.has('daily_ornament'),
      },
    ];

    const dailyGiftCoins = Number(getSetting('daily_gift_coins') ?? '25');
    const dailyGiftClaimedToday = user.last_daily_gift === today;
    const displayedBadges = getUserDisplayedBadges(user.id);

    res.json({
      hocoins: user.hocoins,
      hopoints: user.hopoints,
      equippedFrame: user.equipped_frame,
      profileBg: user.profile_bg,
      videoFrame: user.video_frame,
      snowProfileTheme: user.snow_profile_theme,
      dailyGiftCoins,
      dailyGiftClaimedToday,
      shopEnabled: getSetting('shop_enabled') !== '0',
      coinPurchaseEnabled: getSetting('coin_purchase_enabled') !== '0',
      coinEarningEnabled: getSetting('coin_earning_enabled') !== '0',
      coinEarningDailyGift: getSetting('coin_earning_daily_gift') !== '0',
      coinEarningTasks: getSetting('coin_earning_tasks') !== '0',
      coinEarningActiveMenu: getSetting('coin_earning_active_menu') ?? 'both',
      coinGiftingEnabled: getSetting('coin_gifting_enabled') !== '0',
      rank: getRankForPoints(user.hopoints),
      catalog: getActiveCatalogItems(),
      ownedItemIds: ownedIds,
      myVideos: myVideos.map((v) => ({
        id: v.id,
        description: v.description || 'Videóm',
        featuredUntil: v.featured_until,
      })),
      dailyTasks,
      displayedBadges,
      badges: badgesRows.map((b) => ({
        id: b.badge_id,
        name: BADGE_CATALOG[b.badge_id]?.name ?? b.badge_id,
        description: BADGE_CATALOG[b.badge_id]?.description ?? '',
        earnedAt: b.earned_at,
      })),
      allBadges: Object.entries(BADGE_CATALOG).map(([id, info]) => ({
        id,
        ...info,
        earned: displayedBadges.some((b) => b.id === id),
      })),
      transactions: transactions.map((t) => ({
        id: String(t.id),
        amount: Number(t.amount),
        kind: String(t.kind),
        description: String(t.description),
        createdAt: String(t.created_at),
      })),
      stats: {
        videosCount,
        totalViews,
        commentsCount,
        ornamentsCount,
      },
    });
  });

  // Daily Gift Box
  router.post('/economy/daily-gift', requireAuth, (req: AuthedRequest, res: Response) => {
    if (
      getSetting('coin_earning_enabled') === '0' ||
      getSetting('coin_earning_daily_gift') === '0' ||
      getSetting('coin_earning_active_menu') === 'tasks'
    ) {
      res.status(403).json({ error: 'A napi ajándék beváltása jelenleg szünetel.' });
      return;
    }
    const user = req.authUser!;
    const today = new Date().toISOString().slice(0, 10);
    if (user.last_daily_gift === today) {
      res.status(409).json({ error: 'A mai napi ajándékdobozodat már kinyitottad!' });
      return;
    }

    const baseCoins = Math.max(5, Number(getSetting('daily_gift_coins') ?? '25'));
    const bonusPoints = 15;
    db.prepare('UPDATE users SET last_daily_gift = ? WHERE id = ?').run(today, user.id);
    awardUserProgress(user.id, baseCoins, bonusPoints, 'Napi téli ajándékdoboz');
    grantBadgeIfNew(user.id, 'daily_streak');

    res.json({
      ok: true,
      coinsAwarded: baseCoins,
      pointsAwarded: bonusPoints,
      message: `Kinyitottad a napi ajándékot: +${baseCoins} HóÉrme és +${bonusPoints} HóPont!`,
    });
  });

  router.post('/economy/daily-claim', requireAuth, (req: AuthedRequest, res: Response) => {
    if (
      getSetting('coin_earning_enabled') === '0' ||
      getSetting('coin_earning_tasks') === '0' ||
      getSetting('coin_earning_active_menu') === 'daily_gift'
    ) {
      res.status(403).json({ error: 'A napi feladatok beváltása jelenleg szünetel.' });
      return;
    }
    const user = req.authUser!;
    const taskKey = typeof req.body.taskKey === 'string' ? req.body.taskKey : 'daily_checkin';
    const today = new Date().toISOString().slice(0, 10);

    const already = db
      .prepare('SELECT 1 FROM daily_task_claims WHERE user_id = ? AND task_key = ? AND claim_date = ?')
      .get(user.id, taskKey, today);
    if (already) {
      res.status(409).json({ error: 'Ezt a napi jutalmat ma már begyűjtötted.' });
      return;
    }

    let coins = 15;
    let points = 10;
    let title = 'Napi téli belépés jutalom';

    if (taskKey === 'daily_like') {
      const likesToday = (
        db
          .prepare('SELECT COUNT(*) as c FROM video_likes WHERE user_id = ? AND created_at >= ?')
          .get(user.id, `${today}T00:00:00`) as { c: number }
      ).c;
      if (likesToday < 1) {
        res.status(400).json({ error: 'Előbb kedvelj legalább 1 videót a mai napon!' });
        return;
      }
      coins = 10;
      points = 10;
      title = 'Napi kedvelés jutalom';
    } else if (taskKey === 'daily_ornament') {
      const ornaments = (
        db.prepare('SELECT COUNT(*) as c FROM tree_ornaments WHERE user_id = ?').get(user.id) as { c: number }
      ).c;
      if (ornaments < 1) {
        res.status(400).json({ error: 'Előbb helyezz el egy díszt a HóKarácsonyfán!' });
        return;
      }
      coins = 15;
      points = 15;
      title = 'Karácsonyfa feladat jutalom';
    }

    db.prepare('INSERT INTO daily_task_claims (user_id, task_key, claim_date, created_at) VALUES (?, ?, ?, ?)').run(
      user.id,
      taskKey,
      today,
      new Date().toISOString()
    );
    awardUserProgress(user.id, coins, points, title);
    grantBadgeIfNew(user.id, 'daily_streak');

    res.json({ ok: true, coinsAwarded: coins, pointsAwarded: points });
  });

  router.post('/economy/buy', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    if (getSetting('shop_enabled') === '0') {
      res.status(403).json({ error: 'A HóCoin-üzlet jelenleg szünetel az adminisztrátori beállítások alapján.' });
      return;
    }

    const itemId = typeof req.body.itemId === 'string' ? req.body.itemId.trim() : '';
    const targetVideoId = typeof req.body.videoId === 'string' ? req.body.videoId.trim() : null;
    const item = db
      .prepare("SELECT * FROM virtual_items WHERE id = ? AND is_active = 1 AND type != 'gift'")
      .get(itemId) as Record<string, unknown> | undefined;

    if (!item) {
      res.status(404).json({ error: 'A kiválasztott tétel nem található vagy jelenleg nem elérhető.' });
      return;
    }

    const itemType = String(item.type);
    const itemName = String(item.name);
    const price = Number(item.price_coins);
    const isConsumable = Number(item.is_consumable ?? 0) === 1 || itemType === 'boost_video';

    if (!isConsumable) {
      const owned = db.prepare('SELECT 1 FROM user_inventory WHERE user_id = ? AND item_id = ?').get(user.id, itemId);
      if (owned) {
        res.status(409).json({ error: 'Ezt a tételt már megvásároltad.' });
        return;
      }
    }

    let resolvedVideoId: string | null = null;
    if (itemType === 'boost_video') {
      const videoRow = targetVideoId
        ? (db.prepare('SELECT id FROM videos WHERE id = ? AND user_id = ? AND is_removed = 0').get(targetVideoId, user.id) as
            | { id: string }
            | undefined)
        : (db
            .prepare('SELECT id FROM videos WHERE user_id = ? AND is_removed = 0 ORDER BY created_at DESC LIMIT 1')
            .get(user.id) as { id: string } | undefined);

      if (!videoRow) {
        res.status(400).json({ error: 'A videó kiemeléshez előbb tölts fel legalább egy saját videót!' });
        return;
      }
      resolvedVideoId = videoRow.id;
    }

    if (user.hocoins < price) {
      res.status(400).json({ error: `Nincs elég HóCoinod (szükséges: ${price} HóCoin).` });
      return;
    }

    const nowIso = new Date().toISOString();
    if (!isConsumable) {
      db.prepare('INSERT INTO user_inventory (user_id, item_id, purchased_at) VALUES (?, ?, ?)').run(user.id, itemId, nowIso);
    }

    if (itemType === 'boost_video' && resolvedVideoId) {
      const featuredUntil = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      db.prepare('UPDATE videos SET featured_until = ? WHERE id = ?').run(featuredUntil, resolvedVideoId);
    }

    awardUserProgress(user.id, -price, 20, `Üzleti vásárlás: ${itemName}`);
    db.prepare(
      `INSERT INTO coin_wallets (user_id, balance, total_spent, updated_at)
       VALUES (?, MAX(0, ?), ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         total_spent = coin_wallets.total_spent + excluded.total_spent,
         updated_at = excluded.updated_at`
    ).run(user.id, user.hocoins - price, price, nowIso);

    db.prepare(
      `INSERT INTO purchases (id, user_id, item_id, item_name, item_type, coins_spent, target_video_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(crypto.randomUUID(), user.id, itemId, itemName, itemType, price, resolvedVideoId, nowIso);

    grantBadgeIfNew(user.id, 'collector');

    if (itemType === 'frame') {
      db.prepare('UPDATE users SET equipped_frame = ? WHERE id = ?').run(itemId, user.id);
    } else if (itemType === 'profile_bg') {
      db.prepare('UPDATE users SET profile_bg = ? WHERE id = ?').run(itemId, user.id);
    } else if (itemType === 'video_frame') {
      db.prepare('UPDATE users SET video_frame = ? WHERE id = ?').run(itemId, user.id);
    } else if (itemType === 'vip_pass') {
      grantBadgeIfNew(user.id, 'vip_winter');
    }

    res.json({
      ok: true,
      itemId,
      type: itemType,
      videoId: resolvedVideoId,
      message:
        itemType === 'boost_video'
          ? 'A videód 24 órás kiemelést kapott a főoldalon!'
          : `Sikeresen megvásároltad: ${itemName}`,
    });
  });

  router.post('/economy/equip', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const frameId = typeof req.body.frameId === 'string' ? req.body.frameId : undefined;
    const profileBg = typeof req.body.profileBg === 'string' ? req.body.profileBg : undefined;
    const videoFrame = typeof req.body.videoFrame === 'string' ? req.body.videoFrame : undefined;
    const snowProfileTheme = typeof req.body.snowProfileTheme === 'string' ? req.body.snowProfileTheme : undefined;

    if (frameId !== undefined) {
      if (frameId !== 'none') {
        const owned = db.prepare('SELECT 1 FROM user_inventory WHERE user_id = ? AND item_id = ?').get(user.id, frameId);
        if (!owned) {
          res.status(403).json({ error: 'Előbb vásárold meg ezt a keretet a HóCoin-üzletben.' });
          return;
        }
      }
      db.prepare('UPDATE users SET equipped_frame = ? WHERE id = ?').run(frameId, user.id);
    }

    if (profileBg !== undefined) {
      if (profileBg !== 'default') {
        const owned = db.prepare('SELECT 1 FROM user_inventory WHERE user_id = ? AND item_id = ?').get(user.id, profileBg);
        if (!owned) {
          res.status(403).json({ error: 'Előbb vásárold meg ezt a profilhátteret a HóCoin-üzletben.' });
          return;
        }
      }
      db.prepare('UPDATE users SET profile_bg = ? WHERE id = ?').run(profileBg, user.id);
    }

    if (videoFrame !== undefined) {
      if (videoFrame !== 'none') {
        const owned = db.prepare('SELECT 1 FROM user_inventory WHERE user_id = ? AND item_id = ?').get(user.id, videoFrame);
        if (!owned) {
          res.status(403).json({ error: 'Előbb vásárold meg ezt a videókeretet a HóCoin-üzletben.' });
          return;
        }
      }
      db.prepare('UPDATE users SET video_frame = ? WHERE id = ?').run(videoFrame, user.id);
    }

    if (snowProfileTheme !== undefined && ['classic', 'frost_palace', 'aurora_night', 'candy_christmas'].includes(snowProfileTheme)) {
      db.prepare('UPDATE users SET snow_profile_theme = ? WHERE id = ?').run(snowProfileTheme, user.id);
    }

    res.json({ ok: true });
  });

  // Virtual gift item transfer
  router.post('/economy/gift', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    if (getSetting('coin_gifting_enabled') === '0') {
      res.status(403).json({ error: 'A HóCoin és ajándék küldése jelenleg ki van kapcsolva.' });
      return;
    }

    const recipientId = typeof req.body.recipientId === 'string' ? req.body.recipientId : '';
    const giftId = typeof req.body.giftId === 'string' ? req.body.giftId : '';

    const gift = db
      .prepare("SELECT * FROM virtual_items WHERE id = ? AND type = 'gift' AND is_active = 1")
      .get(giftId) as Record<string, unknown> | undefined;
    if (!gift) {
      res.status(404).json({ error: 'Az ajándék nem található.' });
      return;
    }
    if (!recipientId || recipientId === user.id) {
      res.status(400).json({ error: 'Érvénytelen ajándékozási címzett.' });
      return;
    }

    const recipient = db.prepare('SELECT id, username FROM users WHERE id = ? AND is_banned = 0').get(recipientId) as
      | { id: string; username: string }
      | undefined;
    if (!recipient) {
      res.status(404).json({ error: 'A címzett felhasználó nem található.' });
      return;
    }

    const price = Number(gift.price_coins);
    const giftName = String(gift.name);
    if (user.hocoins < price) {
      res.status(400).json({ error: `Nincs elég HóCoinod ehhez az ajándékhoz (${price} HóCoin).` });
      return;
    }

    const nowIso = new Date().toISOString();
    const creatorShare = Math.max(5, Math.round(price * 0.7));
    awardUserProgress(user.id, -price, 25, `Ajándék küldése (@${recipient.username}): ${giftName}`, 'gift_sent');
    awardUserProgress(recipient.id, creatorShare, 30, `Ajándék fogadása (@${user.username}): ${giftName}`, 'gift_received');

    db.prepare(
      `INSERT INTO purchases (id, user_id, item_id, item_name, item_type, coins_spent, target_video_id, created_at)
       VALUES (?, ?, ?, ?, 'gift', ?, NULL, ?)`
    ).run(crypto.randomUUID(), user.id, giftId, `${giftName} (@${recipient.username})`, price, nowIso);

    db.prepare(
      'UPDATE coin_wallets SET total_spent = total_spent + ?, total_gifted_sent = total_gifted_sent + ?, updated_at = ? WHERE user_id = ?'
    ).run(price, price, nowIso, user.id);
    db.prepare(
      'UPDATE coin_wallets SET total_gifted_received = total_gifted_received + ?, updated_at = ? WHERE user_id = ?'
    ).run(creatorShare, nowIso, recipient.id);

    grantBadgeIfNew(user.id, 'generous_santa');

    createNotification(
      recipient.id,
      user.id,
      'gift',
      user.id,
      `${user.username} küldött neked egy ajándékot: ${giftName} (+${creatorShare} HóCoin)!`
    );

    res.json({
      ok: true,
      giftId,
      giftName,
      isAnimated: giftId.includes('snowstorm') || giftId.includes('aurora'),
      message: `Elküldted: ${giftName} (@${recipient.username})`,
    });
  });

  // Direct P2P HóCoin Gifting
  router.post('/economy/gift-coins', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    if (getSetting('coin_gifting_enabled') === '0') {
      res.status(403).json({ error: 'A HóCoin-ajándékozás jelenleg ki van kapcsolva az adminisztrátor által.' });
      return;
    }

    const recipientUsername =
      typeof req.body.recipientUsername === 'string' ? req.body.recipientUsername.trim().replace(/^@/, '') : '';
    const amount = Math.trunc(Number(req.body.amount ?? 0));
    const note = typeof req.body.note === 'string' ? req.body.note.trim().slice(0, 80) : '';

    if (!recipientUsername || !Number.isFinite(amount) || amount < 5 || amount > 5000) {
      res.status(400).json({ error: 'Adj meg érvényes címzettet és 5–5 000 HóCoin közötti összeget.' });
      return;
    }

    const recipient = db
      .prepare('SELECT id, username FROM users WHERE LOWER(username) = LOWER(?) AND is_banned = 0')
      .get(recipientUsername) as { id: string; username: string } | undefined;

    if (!recipient) {
      res.status(404).json({ error: `Nem található @${recipientUsername} nevű felhasználó.` });
      return;
    }
    if (recipient.id === user.id) {
      res.status(400).json({ error: 'Saját magadnak nem ajándékozhatsz HóCoint.' });
      return;
    }

    const nowIso = new Date().toISOString();
    db.exec('BEGIN IMMEDIATE');
    try {
      const debit = db.prepare('UPDATE users SET hocoins = hocoins - ? WHERE id = ? AND hocoins >= ?').run(amount, user.id, amount);
      if (debit.changes === 0) {
        db.exec('ROLLBACK');
        res.status(400).json({ error: `Nincs elég HóCoinod (szükséges: ${amount} HóCoin).` });
        return;
      }

      db.prepare('UPDATE users SET hocoins = hocoins + ?, hopoints = hopoints + 15 WHERE id = ?').run(amount, recipient.id);
      db.prepare('UPDATE users SET hopoints = hopoints + 15 WHERE id = ?').run(user.id);

      syncWalletRow(user.id);
      syncWalletRow(recipient.id);

      db.prepare(
        'UPDATE coin_wallets SET total_gifted_sent = total_gifted_sent + ?, updated_at = ? WHERE user_id = ?'
      ).run(amount, nowIso, user.id);
      db.prepare(
        'UPDATE coin_wallets SET total_gifted_received = total_gifted_received + ?, updated_at = ? WHERE user_id = ?'
      ).run(amount, nowIso, recipient.id);

      db.prepare(
        'INSERT INTO coin_transactions (id, user_id, amount, kind, description, created_at) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(
        crypto.randomUUID(),
        user.id,
        -amount,
        'gift_sent',
        `HóCoin ajándék (@${recipient.username})${note ? `: ${note}` : ''}`,
        nowIso
      );
      db.prepare(
        'INSERT INTO coin_transactions (id, user_id, amount, kind, description, created_at) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(
        crypto.randomUUID(),
        recipient.id,
        amount,
        'gift_received',
        `HóCoin ajándék (@${user.username} küldte)${note ? `: ${note}` : ''}`,
        nowIso
      );

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Ajándékozási hiba.' });
      return;
    }

    grantBadgeIfNew(user.id, 'generous_santa');
    createNotification(
      recipient.id,
      user.id,
      'gift',
      user.id,
      `${user.username} ajándékozott neked ${amount} HóCoint!${note ? ` Üzenet: "${note}"` : ''}`
    );

    res.json({
      ok: true,
      amount,
      recipientUsername: recipient.username,
      message: `Sikeresen elküldtél ${amount} HóCoint @${recipient.username} részére!`,
    });
  });

  router.get('/leaderboard', (_req, res: Response) => {
    const rows = db
      .prepare(
        `SELECT id, username, avatar_url, role, equipped_frame, hopoints, hocoins
         FROM users WHERE is_banned = 0
         ORDER BY hopoints DESC, hocoins DESC LIMIT 25`
      )
      .all() as Record<string, unknown>[];

    res.json({
      leaders: rows.map((r, idx) => ({
        position: idx + 1,
        id: String(r.id),
        username: String(r.username),
        avatarUrl: String(r.avatar_url ?? ''),
        role: String(r.role ?? 'user'),
        equippedFrame: String(r.equipped_frame ?? 'none'),
        badges: getUserDisplayedBadges(String(r.id)),
        hopoints: Number(r.hopoints ?? 0),
        hocoins: Number(r.hocoins ?? 0),
        rank: getRankForPoints(Number(r.hopoints ?? 0)),
      })),
    });
  });

  return router;
}

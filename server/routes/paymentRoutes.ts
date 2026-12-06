import crypto from 'node:crypto';
import { Router } from 'express';
import type { Request, Response } from 'express';
import { db, getSetting, setSetting, syncWalletRow } from '../db.ts';
import { getVapidPublicKey, sendWebPushToUser } from '../push.ts';
import {
  logAdminAction,
  requireAuth,
  requirePermission,
  requireStaff,
  safeEqualString,
} from '../security.ts';
import type { AuthedRequest } from '../security.ts';

type RawBodyRequest = Request & { rawBody?: Buffer };

function getTestGatewaySecret(): string {
  const env = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (env) return env;
  let secret = getSetting('test_payment_hmac_secret') ?? '';
  if (!secret) {
    secret = crypto.randomBytes(32).toString('hex');
    setSetting('test_payment_hmac_secret', secret);
  }
  return secret;
}

function signTestCheckoutToken(paymentId: string, userId: string): string {
  const exp = Date.now() + 30 * 60 * 1000;
  const payload = `${paymentId}.${userId}.${exp}`;
  const sig = crypto.createHmac('sha256', getTestGatewaySecret()).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

function verifyTestCheckoutToken(token: string, expectedPaymentId: string, expectedUserId: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 4) return false;
  const [paymentId, userId, expStr, sig] = parts;
  if (paymentId !== expectedPaymentId || userId !== expectedUserId) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Date.now()) return false;
  const expectedSig = crypto
    .createHmac('sha256', getTestGatewaySecret())
    .update(`${paymentId}.${userId}.${expStr}`)
    .digest('hex');
  return safeEqualString(sig, expectedSig);
}

function verifyStripeSignature(rawBody: Buffer | undefined, sigHeader: string | undefined, secret: string): boolean {
  if (!rawBody || !sigHeader || !secret) return false;
  const parts = sigHeader.split(',').map((p) => p.trim());
  let timestamp = '';
  const signatures: string[] = [];
  for (const part of parts) {
    if (part.startsWith('t=')) timestamp = part.slice(2);
    else if (part.startsWith('v1=')) signatures.push(part.slice(3));
  }
  if (!timestamp || signatures.length === 0) return false;
  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum) || Math.abs(Date.now() / 1000 - tsNum) > 300) return false;

  const signedPayload = `${timestamp}.${rawBody.toString('utf8')}`;
  const expected = crypto.createHmac('sha256', secret).update(signedPayload).digest('hex');
  return signatures.some((sig) => safeEqualString(sig, expected));
}

function estimateProviderFeeHuf(amountHuf: number): number {
  if (amountHuf <= 0) return 0;
  return Math.round(amountHuf * 0.014) + 85;
}

function settleSuccessfulPaymentAtomic(
  paymentId: string,
  providerTxId: string,
  createNotification: (userId: string, actorId: string, type: string, entityId: string | null, message: string) => void
): { ok: true; alreadyProcessed: false; coinsCredited: number; newBalance: number } | { ok: false; alreadyProcessed: boolean; error: string } {
  const nowIso = new Date().toISOString();
  let paymentRow:
    | {
        id: string;
        user_id: string;
        amount_huf: number;
        coins_amount: number;
        is_test: number;
        credited: number;
      }
    | undefined;

  try {
    db.exec('BEGIN IMMEDIATE');
    paymentRow = db
      .prepare('SELECT id, user_id, amount_huf, coins_amount, is_test, credited FROM payments WHERE id = ?')
      .get(paymentId) as
      | {
          id: string;
          user_id: string;
          amount_huf: number;
          coins_amount: number;
          is_test: number;
          credited: number;
        }
      | undefined;

    if (!paymentRow) {
      db.exec('ROLLBACK');
      return { ok: false, alreadyProcessed: false, error: 'A fizetési tranzakció nem található.' };
    }

    const feeHuf = estimateProviderFeeHuf(paymentRow.amount_huf);
    const netHuf = Math.max(0, paymentRow.amount_huf - feeHuf);
    const nextPayoutStatus = paymentRow.is_test === 1 ? 'test_only' : 'pending_payout';

    const updateRes = db
      .prepare(
        `UPDATE payments
         SET status = 'succeeded',
             credited = 1,
             credited_at = ?,
             provider_tx_id = COALESCE(NULLIF(?, ''), provider_tx_id),
             fee_huf = ?,
             net_huf = ?,
             payout_status = ?,
             updated_at = ?
         WHERE id = ? AND credited = 0`
      )
      .run(nowIso, providerTxId, feeHuf, netHuf, nextPayoutStatus, nowIso, paymentId);

    if (updateRes.changes === 0) {
      db.exec('ROLLBACK');
      return {
        ok: false,
        alreadyProcessed: true,
        error: 'A fizetés már feldolgozva – a dupla jóváírás megakadályozva.',
      };
    }

    db.prepare('UPDATE users SET hocoins = hocoins + ? WHERE id = ?').run(paymentRow.coins_amount, paymentRow.user_id);

    const userRow = db.prepare('SELECT hocoins FROM users WHERE id = ?').get(paymentRow.user_id) as
      | { hocoins: number }
      | undefined;
    const newBalance = Number(userRow?.hocoins ?? paymentRow.coins_amount);

    db.prepare(
      `INSERT INTO coin_wallets (user_id, balance, total_purchased, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         balance = excluded.balance,
         total_purchased = coin_wallets.total_purchased + excluded.total_purchased,
         updated_at = excluded.updated_at`
    ).run(paymentRow.user_id, newBalance, paymentRow.coins_amount, nowIso);

    const label = paymentRow.is_test === 1 ? 'HóCoin teszt vásárlás' : 'HóCoin bankkártyás vásárlás';
    db.prepare(
      'INSERT INTO coin_transactions (id, user_id, amount, kind, description, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      crypto.randomUUID(),
      paymentRow.user_id,
      paymentRow.coins_amount,
      'purchase',
      `${label} (+${paymentRow.coins_amount} HóCoin, ${paymentRow.amount_huf} Ft)`,
      nowIso
    );

    db.exec('COMMIT');

    createNotification(
      paymentRow.user_id,
      paymentRow.user_id,
      'payment',
      paymentId,
      `Sikeres HóCoin vásárlás! +${paymentRow.coins_amount} HóCoin jóváírva az egyenlegeden.${
        paymentRow.is_test === 1 ? ' (TESZT ÜZEMMÓD)' : ''
      }`
    );

    return {
      ok: true,
      alreadyProcessed: false,
      coinsCredited: paymentRow.coins_amount,
      newBalance,
    };
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback failure
    }
    return {
      ok: false,
      alreadyProcessed: false,
      error: err instanceof Error ? err.message : 'Váratlan hiba a jóváírás során.',
    };
  }
}

function getPeriodCutoffIso(period: string): string | null {
  const now = Date.now();
  switch (period) {
    case 'day':
      return new Date(now - 24 * 60 * 60 * 1000).toISOString();
    case 'week':
      return new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString();
    case 'month':
      return new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString();
    case 'year':
      return new Date(now - 365 * 24 * 60 * 60 * 1000).toISOString();
    default:
      return null;
  }
}

function escapeCsvCell(val: unknown): string {
  const str = String(val ?? '');
  if (/[",\n\r;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function createPaymentRouter(
  createNotification: (userId: string, actorId: string, type: string, entityId: string | null, message: string) => void
) {
  const router = Router();

  // ==================== PUBLIC PAYMENT CONFIG & PACKAGES ====================
  router.get('/payments/config', (_req: Request, res: Response) => {
    const stripeConfigured = Boolean(process.env.STRIPE_SECRET_KEY?.trim());
    const simplePayConfigured = Boolean(
      process.env.SIMPLEPAY_MERCHANT?.trim() && process.env.SIMPLEPAY_SECRET_KEY?.trim()
    );
    const paymentMode = getSetting('payment_mode') === 'live' ? 'live' : 'test';
    const paymentProvider = getSetting('payment_provider') === 'simplepay' ? 'simplepay' : 'stripe';

    res.json({
      paymentMode,
      paymentProvider,
      stripeConfigured,
      simplePayConfigured,
      coinPurchaseEnabled: getSetting('coin_purchase_enabled') !== '0',
      coinGiftingEnabled: getSetting('coin_gifting_enabled') !== '0',
      shopEnabled: getSetting('shop_enabled') !== '0',
      currency: process.env.PAYMENT_CURRENCY?.trim() || 'HUF',
    });
  });

  router.get('/coin-packages', (_req: Request, res: Response) => {
    const rows = db
      .prepare('SELECT * FROM coin_packages WHERE is_active = 1 ORDER BY sort_order ASC, coins_amount ASC')
      .all() as Record<string, unknown>[];

    res.json({
      packages: rows.map((p) => {
        const priceHuf = Number(p.price_huf);
        const salePriceHuf = p.sale_price_huf !== null && p.sale_price_huf !== undefined ? Number(p.sale_price_huf) : null;
        return {
          id: String(p.id),
          name: String(p.name),
          coinsAmount: Number(p.coins_amount),
          bonusCoins: Number(p.bonus_coins ?? 0),
          priceHuf,
          salePriceHuf,
          effectivePriceHuf: salePriceHuf !== null && salePriceHuf > 0 ? salePriceHuf : priceHuf,
          badgeText: String(p.badge_text ?? ''),
          isActive: Number(p.is_active) === 1,
          sortOrder: Number(p.sort_order ?? 0),
        };
      }),
    });
  });

  // ==================== CHECKOUT & SERVER VERIFICATION ====================
  router.post('/payments/checkout', requireAuth, async (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    if (getSetting('coin_purchase_enabled') === '0') {
      res.status(403).json({ error: 'A HóCoin vásárlás jelenleg szünetel az adminisztrátori beállítások alapján.' });
      return;
    }

    const packageId = typeof req.body.packageId === 'string' ? req.body.packageId.trim() : '';
    const promoCodeRaw = typeof req.body.promoCode === 'string' ? req.body.promoCode.trim().toUpperCase() : '';
    const pkg = db
      .prepare('SELECT * FROM coin_packages WHERE id = ? AND is_active = 1')
      .get(packageId) as Record<string, unknown> | undefined;

    if (!pkg) {
      res.status(404).json({ error: 'A kiválasztott HóCoin csomag nem található vagy inaktív.' });
      return;
    }

    const priceHuf = Number(pkg.price_huf);
    const salePriceHuf = pkg.sale_price_huf !== null && pkg.sale_price_huf !== undefined ? Number(pkg.sale_price_huf) : null;
    let effectivePriceHuf = salePriceHuf !== null && salePriceHuf > 0 ? salePriceHuf : priceHuf;
    let coinsAmount = Number(pkg.coins_amount) + Number(pkg.bonus_coins ?? 0);

    if (promoCodeRaw && getSetting('feature_promos_enabled') !== '0') {
      const promo = db
        .prepare('SELECT * FROM promo_codes WHERE UPPER(code) = ? AND is_active = 1')
        .get(promoCodeRaw) as Record<string, unknown> | undefined;
      if (promo) {
        const notExpired = !promo.expires_at || new Date(String(promo.expires_at)).getTime() > Date.now();
        const underLimit = Number(promo.max_uses) === 0 || Number(promo.used_count) < Number(promo.max_uses);
        const alreadyUsed = db
          .prepare('SELECT 1 FROM promo_redemptions WHERE promo_id = ? AND user_id = ?')
          .get(String(promo.id), user.id);
        if (notExpired && underLimit && !alreadyUsed) {
          const disc = Math.min(80, Math.max(0, Number(promo.discount_percent ?? 0)));
          const bonus = Math.max(0, Number(promo.bonus_coins ?? 0));
          if (disc > 0) {
            effectivePriceHuf = Math.max(100, Math.round(effectivePriceHuf * (1 - disc / 100)));
          }
          coinsAmount += bonus;
          db.prepare('INSERT INTO promo_redemptions (id, promo_id, user_id, payment_id, created_at) VALUES (?, ?, ?, NULL, ?)').run(
            crypto.randomUUID(),
            String(promo.id),
            user.id,
            new Date().toISOString()
          );
          db.prepare('UPDATE promo_codes SET used_count = used_count + 1 WHERE id = ?').run(String(promo.id));
        }
      }
    }

    const paymentMode = getSetting('payment_mode') === 'live' ? 'live' : 'test';
    const paymentId = crypto.randomUUID();
    const nowIso = new Date().toISOString();

    if (paymentMode === 'live') {
      const stripeKey = process.env.STRIPE_SECRET_KEY?.trim() ?? '';
      if (!stripeKey) {
        res.status(503).json({
          error:
            'Az élő bankkártyás fizetéshez állítsd be a STRIPE_SECRET_KEY és STRIPE_WEBHOOK_SECRET kulcsokat, vagy válts Teszt Üzemmódra az Admin felületen.',
        });
        return;
      }

      const appUrl = (process.env.APP_URL?.trim() || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
      const params = new URLSearchParams();
      params.set('mode', 'payment');
      params.set('payment_method_types[0]', 'card');
      params.set('line_items[0][price_data][currency]', 'huf');
      params.set('line_items[0][price_data][unit_amount]', String(Math.round(effectivePriceHuf * 100)));
      params.set('line_items[0][price_data][product_data][name]', `HóTikTok – ${String(pkg.name)}`);
      params.set(
        'line_items[0][price_data][product_data][description]',
        `${coinsAmount} HóCoin digitális egyenleg feltöltés (@${user.username})`
      );
      params.set('line_items[0][quantity]', '1');
      params.set('client_reference_id', paymentId);
      params.set('customer_email', user.email);
      params.set('metadata[paymentId]', paymentId);
      params.set('metadata[userId]', user.id);
      params.set('metadata[packageId]', packageId);
      params.set('metadata[coinsAmount]', String(coinsAmount));
      params.set('success_url', `${appUrl}/?payment=success&paymentId=${paymentId}`);
      params.set('cancel_url', `${appUrl}/?payment=cancelled&paymentId=${paymentId}`);

      try {
        const stripeRes = await fetch('https://api.stripe.com/v1/checkout/sessions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${stripeKey}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: params.toString(),
        });
        const stripeJson = (await stripeRes.json()) as { id?: string; url?: string; error?: { message?: string } };
        if (!stripeRes.ok || !stripeJson.id || !stripeJson.url) {
          res.status(502).json({
            error: stripeJson.error?.message || 'Nem sikerült elindítani a Stripe fizetési munkamenetet.',
          });
          return;
        }

        db.prepare(
          `INSERT INTO payments (
            id, user_id, package_id, provider, provider_session_id, mode, is_test, status,
            currency, amount_huf, fee_huf, net_huf, coins_amount, credited, payout_status, metadata_json, created_at, updated_at
          ) VALUES (?, ?, ?, 'stripe', ?, 'live', 0, 'pending', 'HUF', ?, 0, ?, ?, 0, 'pending_payout', ?, ?, ?)`
        ).run(
          paymentId,
          user.id,
          packageId,
          stripeJson.id,
          effectivePriceHuf,
          effectivePriceHuf,
          coinsAmount,
          JSON.stringify({ packageName: pkg.name }),
          nowIso,
          nowIso
        );

        res.status(201).json({
          paymentId,
          mode: 'live',
          provider: 'stripe',
          checkoutUrl: stripeJson.url,
          amountHuf: effectivePriceHuf,
          coinsAmount,
          packageName: String(pkg.name),
        });
        return;
      } catch (err) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Stripe kapcsolati hiba.',
        });
        return;
      }
    }

    // Default TEST MODE (explicitly marked is_test = 1, server-signed token, zero real card data)
    const testSessionId = `test_sess_${paymentId}`;
    const testCheckoutToken = signTestCheckoutToken(paymentId, user.id);

    db.prepare(
      `INSERT INTO payments (
        id, user_id, package_id, provider, provider_session_id, mode, is_test, status,
        currency, amount_huf, fee_huf, net_huf, coins_amount, credited, payout_status, metadata_json, created_at, updated_at
      ) VALUES (?, ?, ?, 'test_gateway', ?, 'test', 1, 'pending', 'HUF', ?, 0, ?, ?, 0, 'test_only', ?, ?, ?)`
    ).run(
      paymentId,
      user.id,
      packageId,
      testSessionId,
      effectivePriceHuf,
      effectivePriceHuf,
      coinsAmount,
      JSON.stringify({ packageName: pkg.name, simulated: true }),
      nowIso,
      nowIso
    );

    res.status(201).json({
      paymentId,
      mode: 'test',
      provider: 'test_gateway',
      testCheckoutToken,
      amountHuf: effectivePriceHuf,
      coinsAmount,
      packageName: String(pkg.name),
    });
  });

  // Explicit server-signed callback for TEST MODE only
  router.post('/payments/test-callback', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const paymentId = typeof req.body.paymentId === 'string' ? req.body.paymentId.trim() : '';
    const token = typeof req.body.testCheckoutToken === 'string' ? req.body.testCheckoutToken.trim() : '';
    const outcome = req.body.outcome === 'succeeded' ? 'succeeded' : req.body.outcome === 'cancelled' ? 'cancelled' : 'failed';

    if (!paymentId || !verifyTestCheckoutToken(token, paymentId, user.id)) {
      res.status(403).json({ error: 'Érvénytelen vagy lejárt teszt fizetési aláírás.' });
      return;
    }

    const row = db.prepare('SELECT id, user_id, mode, is_test, status, amount_huf FROM payments WHERE id = ?').get(paymentId) as
      | { id: string; user_id: string; mode: string; is_test: number; status: string; amount_huf: number }
      | undefined;

    if (!row || row.user_id !== user.id) {
      res.status(404).json({ error: 'A fizetési folyamat nem található.' });
      return;
    }
    if (row.is_test !== 1 || row.mode !== 'test') {
      res.status(403).json({ error: 'Élő fizetés nem hagyható jóvá teszt végponton keresztül.' });
      return;
    }

    if (outcome === 'succeeded') {
      const txId = `test_tx_${crypto.randomUUID().slice(0, 12)}`;
      const settled = settleSuccessfulPaymentAtomic(paymentId, txId, createNotification);
      if (!settled.ok) {
        res.status(settled.alreadyProcessed ? 409 : 400).json({ error: settled.error });
        return;
      }
      res.json({
        ok: true,
        status: 'succeeded',
        coinsCredited: settled.coinsCredited,
        newBalance: settled.newBalance,
        message: `TESZT ÜZEMMÓD: +${settled.coinsCredited} HóCoin jóváírva!`,
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const failReason = outcome === 'cancelled' ? 'Felhasználó által megszakítva (teszt)' : 'Teszt kártya elutasítás (szimulált)';
    db.prepare(
      `UPDATE payments SET status = ?, failure_reason = ?, updated_at = ? WHERE id = ? AND credited = 0`
    ).run(outcome, failReason, nowIso, paymentId);

    createNotification(
      user.id,
      user.id,
      'payment',
      paymentId,
      outcome === 'cancelled'
        ? 'A HóCoin vásárlási folyamat megszakadt (TESZT ÜZEMMÓD).'
        : 'Sikertelen HóCoin fizetés – próbáld meg újra (TESZT ÜZEMMÓD).'
    );

    res.json({ ok: true, status: outcome, message: failReason });
  });

  // Real Stripe Webhook with HMAC-SHA256 verification on rawBody
  router.post('/payments/stripe/webhook', (req: RawBodyRequest, res: Response) => {
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim() ?? '';
    const sigHeader = typeof req.headers['stripe-signature'] === 'string' ? req.headers['stripe-signature'] : undefined;

    if (!webhookSecret) {
      res.status(503).json({ error: 'STRIPE_WEBHOOK_SECRET nincs konfigurálva.' });
      return;
    }
    if (!verifyStripeSignature(req.rawBody, sigHeader, webhookSecret)) {
      res.status(400).json({ error: 'Érvénytelen Stripe webhook aláírás.' });
      return;
    }

    const event = req.body as {
      type?: string;
      data?: {
        object?: {
          id?: string;
          payment_intent?: string;
          payment_status?: string;
          client_reference_id?: string;
          metadata?: { paymentId?: string };
        };
      };
    };

    const sessionObj = event.data?.object;
    if (!sessionObj) {
      res.json({ received: true });
      return;
    }

    const paymentIdFromMeta = sessionObj.metadata?.paymentId || sessionObj.client_reference_id || '';
    const paymentRow = (
      paymentIdFromMeta
        ? db.prepare('SELECT id, user_id, coins_amount FROM payments WHERE id = ?').get(paymentIdFromMeta)
        : sessionObj.id
          ? db.prepare('SELECT id, user_id, coins_amount FROM payments WHERE provider_session_id = ?').get(sessionObj.id)
          : undefined
    ) as { id: string; user_id: string; coins_amount: number } | undefined;

    if (!paymentRow) {
      res.json({ received: true });
      return;
    }

    if (event.type === 'checkout.session.completed' && sessionObj.payment_status === 'paid') {
      const txId = String(sessionObj.payment_intent || sessionObj.id || '');
      settleSuccessfulPaymentAtomic(paymentRow.id, txId, createNotification);
    } else if (event.type === 'checkout.session.async_payment_failed' || event.type === 'checkout.session.expired') {
      const nextStatus = event.type === 'checkout.session.expired' ? 'cancelled' : 'failed';
      db.prepare('UPDATE payments SET status = ?, failure_reason = ?, updated_at = ? WHERE id = ? AND credited = 0').run(
        nextStatus,
        event.type === 'checkout.session.expired' ? 'A fizetési ablak lejárt' : 'Sikertelen bankkártyás terhelés',
        new Date().toISOString(),
        paymentRow.id
      );
      createNotification(
        paymentRow.user_id,
        paymentRow.user_id,
        'payment',
        paymentRow.id,
        'Sikertelen bankkártyás HóCoin fizetés. Kérjük, ellenőrizd a kártyaadatokat vagy próbáld újra.'
      );
    }

    res.json({ received: true });
  });

  // User's own payments & shop purchases
  router.get('/payments/my', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const payments = db
      .prepare(
        `SELECT p.*, cp.name AS package_name
         FROM payments p
         LEFT JOIN coin_packages cp ON cp.id = p.package_id
         WHERE p.user_id = ?
         ORDER BY p.created_at DESC
         LIMIT 50`
      )
      .all(user.id) as Record<string, unknown>[];

    const purchases = db
      .prepare('SELECT * FROM purchases WHERE user_id = ? ORDER BY created_at DESC LIMIT 50')
      .all(user.id) as Record<string, unknown>[];

    res.json({
      payments: payments.map((p) => {
        let metaPkgName = '';
        try {
          metaPkgName = String((JSON.parse(String(p.metadata_json || '{}')) as { packageName?: string }).packageName ?? '');
        } catch {
          metaPkgName = '';
        }
        return {
          id: String(p.id),
          packageId: p.package_id ? String(p.package_id) : null,
          packageName: p.package_name ? String(p.package_name) : metaPkgName || `${Number(p.coins_amount)} HóCoin`,
          provider: String(p.provider),
          mode: String(p.mode),
          isTest: Number(p.is_test) === 1,
          status: String(p.status),
          currency: String(p.currency),
          amountHuf: Number(p.amount_huf),
          coinsAmount: Number(p.coins_amount),
          credited: Number(p.credited) === 1,
          failureReason: String(p.failure_reason ?? ''),
          createdAt: String(p.created_at),
        };
      }),
      purchases: purchases.map((pu) => ({
        id: String(pu.id),
        itemId: String(pu.item_id),
        itemName: String(pu.item_name),
        itemType: String(pu.item_type),
        coinsSpent: Number(pu.coins_spent),
        targetVideoId: pu.target_video_id ? String(pu.target_video_id) : null,
        createdAt: String(pu.created_at),
      })),
    });
  });

  // ==================== ADMIN: COIN PACKAGES CRUD ====================
  router.get('/admin/coin-packages', requireStaff, (_req: AuthedRequest, res: Response) => {
    const rows = db.prepare('SELECT * FROM coin_packages ORDER BY sort_order ASC, coins_amount ASC').all() as Record<
      string,
      unknown
    >[];
    res.json({
      packages: rows.map((p) => ({
        id: String(p.id),
        name: String(p.name),
        coinsAmount: Number(p.coins_amount),
        bonusCoins: Number(p.bonus_coins ?? 0),
        priceHuf: Number(p.price_huf),
        salePriceHuf: p.sale_price_huf !== null && p.sale_price_huf !== undefined ? Number(p.sale_price_huf) : null,
        badgeText: String(p.badge_text ?? ''),
        isActive: Number(p.is_active) === 1,
        sortOrder: Number(p.sort_order ?? 0),
      })),
    });
  });

  router.post('/admin/coin-packages', requirePermission('can_edit_settings'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const name = typeof req.body.name === 'string' ? req.body.name.trim().slice(0, 60) : '';
    const coinsAmount = Math.trunc(Number(req.body.coinsAmount ?? 0));
    const bonusCoins = Math.max(0, Math.trunc(Number(req.body.bonusCoins ?? 0)));
    const priceHuf = Math.trunc(Number(req.body.priceHuf ?? 0));
    const salePriceHuf =
      req.body.salePriceHuf !== null && req.body.salePriceHuf !== undefined && req.body.salePriceHuf !== ''
        ? Math.max(100, Math.trunc(Number(req.body.salePriceHuf)))
        : null;
    const badgeText = typeof req.body.badgeText === 'string' ? req.body.badgeText.trim().slice(0, 32) : '';
    const isActive = req.body.isActive !== false;
    const sortOrder = Math.trunc(Number(req.body.sortOrder ?? 10));

    if (!name || !Number.isFinite(coinsAmount) || coinsAmount < 10 || !Number.isFinite(priceHuf) || priceHuf < 100) {
      res.status(400).json({ error: 'Adj meg érvényes nevet, legalább 10 HóCoint és minimum 100 Ft árat.' });
      return;
    }

    const id = `pkg_${crypto.randomUUID().slice(0, 8)}`;
    const nowIso = new Date().toISOString();
    db.prepare(
      `INSERT INTO coin_packages (id, name, coins_amount, bonus_coins, price_huf, sale_price_huf, badge_text, is_active, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, name, coinsAmount, bonusCoins, priceHuf, salePriceHuf, badgeText, isActive ? 1 : 0, sortOrder, nowIso, nowIso);

    logAdminAction(actor, 'COIN_PACKAGE_CREATED', 'coin_package', id, `${name}: ${coinsAmount} HóCoin – ${priceHuf} Ft`);
    res.status(201).json({ ok: true, id });
  });

  router.put('/admin/coin-packages/:id', requirePermission('can_edit_settings'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id);
    const existing = db.prepare('SELECT * FROM coin_packages WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'A csomag nem található.' });
      return;
    }

    const name = typeof req.body.name === 'string' && req.body.name.trim() ? req.body.name.trim().slice(0, 60) : String(existing.name);
    const coinsAmount =
      req.body.coinsAmount !== undefined ? Math.max(10, Math.trunc(Number(req.body.coinsAmount))) : Number(existing.coins_amount);
    const bonusCoins =
      req.body.bonusCoins !== undefined ? Math.max(0, Math.trunc(Number(req.body.bonusCoins))) : Number(existing.bonus_coins ?? 0);
    const priceHuf =
      req.body.priceHuf !== undefined ? Math.max(100, Math.trunc(Number(req.body.priceHuf))) : Number(existing.price_huf);
    const salePriceHuf =
      req.body.salePriceHuf === null || req.body.salePriceHuf === ''
        ? null
        : req.body.salePriceHuf !== undefined
          ? Math.max(100, Math.trunc(Number(req.body.salePriceHuf)))
          : existing.sale_price_huf !== null
            ? Number(existing.sale_price_huf)
            : null;
    const badgeText =
      typeof req.body.badgeText === 'string' ? req.body.badgeText.trim().slice(0, 32) : String(existing.badge_text ?? '');
    const isActive = typeof req.body.isActive === 'boolean' ? (req.body.isActive ? 1 : 0) : Number(existing.is_active);
    const sortOrder =
      req.body.sortOrder !== undefined ? Math.trunc(Number(req.body.sortOrder)) : Number(existing.sort_order ?? 0);

    db.prepare(
      `UPDATE coin_packages
       SET name = ?, coins_amount = ?, bonus_coins = ?, price_huf = ?, sale_price_huf = ?, badge_text = ?, is_active = ?, sort_order = ?, updated_at = ?
       WHERE id = ?`
    ).run(name, coinsAmount, bonusCoins, priceHuf, salePriceHuf, badgeText, isActive, sortOrder, new Date().toISOString(), id);

    logAdminAction(actor, 'COIN_PACKAGE_UPDATED', 'coin_package', id, `${name}: ${coinsAmount} HóCoin – ${priceHuf} Ft`);
    res.json({ ok: true });
  });

  router.delete('/admin/coin-packages/:id', requirePermission('can_edit_settings'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id);
    db.prepare('DELETE FROM coin_packages WHERE id = ?').run(id);
    logAdminAction(actor, 'COIN_PACKAGE_DELETED', 'coin_package', id, 'HóCoin csomag törölve');
    res.json({ ok: true });
  });

  // ==================== ADMIN: VIRTUAL ITEMS SHOP CRUD ====================
  router.get('/admin/virtual-items', requireStaff, (_req: AuthedRequest, res: Response) => {
    const rows = db.prepare('SELECT * FROM virtual_items ORDER BY sort_order ASC, price_coins ASC').all() as Record<
      string,
      unknown
    >[];
    res.json({
      items: rows.map((r) => ({
        id: String(r.id),
        type: String(r.type),
        name: String(r.name),
        description: String(r.description),
        price: Number(r.price_coins),
        imageUrl: String(r.image_url ?? ''),
        isConsumable: Number(r.is_consumable ?? 0) === 1,
        isActive: Number(r.is_active ?? 1) === 1,
        sortOrder: Number(r.sort_order ?? 0),
      })),
    });
  });

  router.post('/admin/virtual-items', requirePermission('can_edit_settings'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const name = typeof req.body.name === 'string' ? req.body.name.trim().slice(0, 64) : '';
    const description = typeof req.body.description === 'string' ? req.body.description.trim().slice(0, 220) : '';
    const type = typeof req.body.type === 'string' && ['frame', 'profile_bg', 'video_frame', 'vip_pass', 'boost_video', 'gift'].includes(req.body.type)
      ? req.body.type
      : 'gift';
    const price = Math.max(1, Math.trunc(Number(req.body.price ?? 10)));
    const imageUrl = typeof req.body.imageUrl === 'string' ? req.body.imageUrl.trim().slice(0, 300) : '';
    const isConsumable = type === 'gift' || type === 'boost_video' || Boolean(req.body.isConsumable);
    const id = `item_${crypto.randomUUID().slice(0, 8)}`;
    const nowIso = new Date().toISOString();

    if (!name || !description) {
      res.status(400).json({ error: 'Add meg az üzleti tétel nevét és leírását.' });
      return;
    }

    db.prepare(
      `INSERT INTO virtual_items (id, type, name, description, price_coins, image_url, is_consumable, is_active, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, 50, ?, ?)`
    ).run(id, type, name, description, price, imageUrl, isConsumable ? 1 : 0, nowIso, nowIso);

    logAdminAction(actor, 'SHOP_ITEM_CREATED', 'virtual_item', id, `${name} (${price} HóCoin)`);
    res.status(201).json({ ok: true, id });
  });

  router.put('/admin/virtual-items/:id', requirePermission('can_edit_settings'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id);
    const existing = db.prepare('SELECT * FROM virtual_items WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'A tétel nem található.' });
      return;
    }

    const name = typeof req.body.name === 'string' && req.body.name.trim() ? req.body.name.trim().slice(0, 64) : String(existing.name);
    const description =
      typeof req.body.description === 'string' ? req.body.description.trim().slice(0, 220) : String(existing.description);
    const price = req.body.price !== undefined ? Math.max(1, Math.trunc(Number(req.body.price))) : Number(existing.price_coins);
    const imageUrl = typeof req.body.imageUrl === 'string' ? req.body.imageUrl.trim().slice(0, 300) : String(existing.image_url ?? '');
    const isActive = typeof req.body.isActive === 'boolean' ? (req.body.isActive ? 1 : 0) : Number(existing.is_active);

    db.prepare(
      `UPDATE virtual_items SET name = ?, description = ?, price_coins = ?, image_url = ?, is_active = ?, updated_at = ? WHERE id = ?`
    ).run(name, description, price, imageUrl, isActive, new Date().toISOString(), id);

    logAdminAction(actor, 'SHOP_ITEM_UPDATED', 'virtual_item', id, `${name} (${price} HóCoin, aktív=${isActive})`);
    res.json({ ok: true });
  });

  router.delete('/admin/virtual-items/:id', requirePermission('can_edit_settings'), (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const id = String(req.params.id);
    db.prepare('DELETE FROM virtual_items WHERE id = ?').run(id);
    logAdminAction(actor, 'SHOP_ITEM_DELETED', 'virtual_item', id, 'Üzleti tétel törölve');
    res.json({ ok: true });
  });

  // ==================== ADMIN: FINANCE & ANALYTICS ====================
  router.get('/admin/finance/summary', requireStaff, (req: AuthedRequest, res: Response) => {
    if (req.authUser!.role !== 'owner' && !req.permissions?.can_view_settings && !req.permissions?.can_manage_users) {
      res.status(403).json({ error: 'Nincs jogosultságod a pénzügyi statisztikák megtekintéséhez.' });
      return;
    }

    const period = typeof req.query.period === 'string' ? req.query.period : 'all';
    const includeTest = req.query.includeTest !== '0';
    const cutoff = getPeriodCutoffIso(period);

    const conditions: string[] = [];
    const params: (string | number)[] = [];
    if (cutoff) {
      conditions.push('p.created_at >= ?');
      params.push(cutoff);
    }
    if (!includeTest) {
      conditions.push('p.is_test = 0');
    }
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const rows = db
      .prepare(
        `SELECT p.*, u.username, u.email, cp.name AS package_name
         FROM payments p
         JOIN users u ON u.id = p.user_id
         LEFT JOIN coin_packages cp ON cp.id = p.package_id
         ${whereClause}
         ORDER BY p.created_at DESC
         LIMIT 200`
      )
      .all(...params) as Record<string, unknown>[];

    let liveGrossHuf = 0;
    let liveFeeHuf = 0;
    let liveNetHuf = 0;
    let testGrossHuf = 0;
    let succeededCount = 0;
    let failedCount = 0;
    let refundedCount = 0;
    let refundedHuf = 0;
    let coinsSold = 0;

    const packageCounts = new Map<string, { name: string; count: number; totalHuf: number }>();

    for (const r of rows) {
      const status = String(r.status);
      const isTest = Number(r.is_test) === 1;
      const amt = Number(r.amount_huf ?? 0);
      const fee = Number(r.fee_huf ?? 0);
      const net = Number(r.net_huf ?? Math.max(0, amt - fee));
      const pkgName = r.package_name ? String(r.package_name) : `${Number(r.coins_amount)} HóCoin`;

      if (status === 'succeeded') {
        succeededCount++;
        coinsSold += Number(r.coins_amount ?? 0);
        if (isTest) {
          testGrossHuf += amt;
        } else {
          liveGrossHuf += amt;
          liveFeeHuf += fee;
          liveNetHuf += net;
        }
        const cur = packageCounts.get(pkgName) ?? { name: pkgName, count: 0, totalHuf: 0 };
        cur.count += 1;
        cur.totalHuf += amt;
        packageCounts.set(pkgName, cur);
      } else if (status === 'failed') {
        failedCount++;
      } else if (status === 'refunded') {
        refundedCount++;
        refundedHuf += amt;
      }
    }

    const topPackages = Array.from(packageCounts.values()).sort((a, b) => b.count - a.count);
    const totalPurchasesCoins = (
      db.prepare('SELECT COALESCE(SUM(coins_spent), 0) as s FROM purchases').get() as { s: number }
    ).s;

    res.json({
      period,
      includeTest,
      kpis: {
        liveGrossHuf,
        liveFeeHuf,
        liveNetHuf,
        testGrossHuf,
        succeededCount,
        failedCount,
        refundedCount,
        refundedHuf,
        coinsSold,
        totalPurchasesCoins,
        popularPackage: topPackages[0]?.name ?? 'Még nincs eladás',
        stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY?.trim()),
      },
      payments: rows.map((p) => ({
        id: String(p.id),
        userId: String(p.user_id),
        username: String(p.username),
        packageName: p.package_name ? String(p.package_name) : `${Number(p.coins_amount)} HóCoin`,
        provider: String(p.provider),
        mode: String(p.mode),
        isTest: Number(p.is_test) === 1,
        status: String(p.status),
        amountHuf: Number(p.amount_huf),
        feeHuf: Number(p.fee_huf ?? 0),
        netHuf: Number(p.net_huf ?? 0),
        coinsAmount: Number(p.coins_amount),
        payoutStatus: String(p.payout_status ?? 'test_only'),
        failureReason: String(p.failure_reason ?? ''),
        createdAt: String(p.created_at),
      })),
    });
  });

  router.post('/admin/payments/:id/refund', requirePermission('can_edit_settings'), async (req: AuthedRequest, res: Response) => {
    const actor = req.authUser!;
    const paymentId = String(req.params.id);
    const reason = typeof req.body.reason === 'string' && req.body.reason.trim() ? req.body.reason.trim().slice(0, 180) : 'Adminisztrátori visszatérítés';

    const payment = db.prepare('SELECT * FROM payments WHERE id = ?').get(paymentId) as Record<string, unknown> | undefined;
    if (!payment) {
      res.status(404).json({ error: 'A tranzakció nem található.' });
      return;
    }
    if (String(payment.status) !== 'succeeded') {
      res.status(400).json({ error: 'Csak sikeres fizetés téríthető vissza.' });
      return;
    }

    const isTest = Number(payment.is_test) === 1;
    let providerRefundId = `test_ref_${crypto.randomUUID().slice(0, 10)}`;

    if (!isTest && String(payment.provider) === 'stripe') {
      const stripeKey = process.env.STRIPE_SECRET_KEY?.trim() ?? '';
      if (!stripeKey) {
        res.status(503).json({ error: 'Élő Stripe visszatérítéshez állítsd be a STRIPE_SECRET_KEY kulcsot.' });
        return;
      }
      const params = new URLSearchParams();
      if (payment.provider_tx_id) params.set('payment_intent', String(payment.provider_tx_id));
      params.set('reason', 'requested_by_customer');
      const refundRes = await fetch('https://api.stripe.com/v1/refunds', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${stripeKey}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      });
      const refundJson = (await refundRes.json()) as { id?: string; error?: { message?: string } };
      if (!refundRes.ok || !refundJson.id) {
        res.status(502).json({ error: refundJson.error?.message || 'Stripe visszatérítési hiba.' });
        return;
      }
      providerRefundId = refundJson.id;
    }

    const nowIso = new Date().toISOString();
    const userId = String(payment.user_id);
    const coinsToReverse = Number(payment.coins_amount ?? 0);
    const amountHuf = Number(payment.amount_huf ?? 0);

    const userRow = db.prepare('SELECT hocoins FROM users WHERE id = ?').get(userId) as { hocoins: number } | undefined;
    const reversedCoins = Math.min(coinsToReverse, Number(userRow?.hocoins ?? 0));

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare("UPDATE payments SET status = 'refunded', payout_status = 'refunded', updated_at = ? WHERE id = ?").run(
        nowIso,
        paymentId
      );
      db.prepare(
        `INSERT INTO refunds (id, payment_id, user_id, admin_id, amount_huf, coins_reversed, reason, provider_refund_id, is_test, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(crypto.randomUUID(), paymentId, userId, actor.id, amountHuf, reversedCoins, reason, providerRefundId, isTest ? 1 : 0, nowIso);

      if (reversedCoins > 0) {
        db.prepare('UPDATE users SET hocoins = MAX(0, hocoins - ?) WHERE id = ?').run(reversedCoins, userId);
        syncWalletRow(userId);
        db.prepare(
          'INSERT INTO coin_transactions (id, user_id, amount, kind, description, created_at) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(crypto.randomUUID(), userId, -reversedCoins, 'refund', `Visszatérítés (${amountHuf} Ft): ${reason}`, nowIso);
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Adatbázis hiba visszatérítéskor.' });
      return;
    }

    createNotification(
      userId,
      actor.id,
      'payment',
      paymentId,
      `Egy ${amountHuf} Ft értékű HóCoin vásárlásod visszatérítésre került (${reason}).`
    );
    logAdminAction(actor, 'PAYMENT_REFUNDED', 'payment', paymentId, `${amountHuf} Ft, -${reversedCoins} HóCoin (${reason})`);
    res.json({ ok: true, reversedCoins, providerRefundId });
  });

  router.get('/admin/finance/export', requireStaff, (req: AuthedRequest, res: Response) => {
    if (req.authUser!.role !== 'owner' && !req.permissions?.can_view_settings && !req.permissions?.can_manage_users) {
      res.status(403).json({ error: 'Nincs jogosultságod a CSV exporthoz.' });
      return;
    }
    const period = typeof req.query.period === 'string' ? req.query.period : 'all';
    const includeTest = req.query.includeTest !== '0';
    const cutoff = getPeriodCutoffIso(period);

    const conditions: string[] = [];
    const params: (string | number)[] = [];
    if (cutoff) {
      conditions.push('p.created_at >= ?');
      params.push(cutoff);
    }
    if (!includeTest) {
      conditions.push('p.is_test = 0');
    }
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const rows = db
      .prepare(
        `SELECT p.*, u.username, cp.name AS package_name
         FROM payments p
         JOIN users u ON u.id = p.user_id
         LEFT JOIN coin_packages cp ON cp.id = p.package_id
         ${whereClause}
         ORDER BY p.created_at DESC LIMIT 2000`
      )
      .all(...params) as Record<string, unknown>[];

    const header = [
      'ID',
      'Dátum',
      'Felhasználó',
      'Csomag',
      'Üzemmód',
      'Szolgáltató',
      'Státusz',
      'Összeg (HUF)',
      'Díj (HUF)',
      'Nettó (HUF)',
      'HóCoin',
      'Kifizetés státusz',
    ];
    const lines = [header.map(escapeCsvCell).join(';')];
    for (const r of rows) {
      lines.push(
        [
          r.id,
          r.created_at,
          r.username,
          r.package_name || `${r.coins_amount} HóCoin`,
          Number(r.is_test) === 1 ? 'TESZT' : 'ÉLŐ',
          r.provider,
          r.status,
          r.amount_huf,
          r.fee_huf,
          r.net_huf,
          r.coins_amount,
          r.payout_status,
        ]
          .map(escapeCsvCell)
          .join(';')
      );
    }

    const csv = '\uFEFF' + lines.join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="hotiktok-penzugyek-${period}.csv"`);
    res.send(csv);
  });

  // ==================== ADMIN: SECURITY LOGS & SUSPICIOUS ACTIVITY ====================
  router.get('/admin/security/logs', requireStaff, (req: AuthedRequest, res: Response) => {
    if (req.authUser!.role !== 'owner' && !req.permissions?.can_view_settings && !req.permissions?.can_manage_bans) {
      res.status(403).json({ error: 'Nincs jogosultságod a biztonsági naplókhoz.' });
      return;
    }

    const loginLogs = db
      .prepare('SELECT * FROM login_logs ORDER BY created_at DESC LIMIT 120')
      .all() as Record<string, unknown>[];

    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const bruteForceIps = db
      .prepare(
        `SELECT ip_address, COUNT(*) as fails
         FROM login_logs
         WHERE success = 0 AND created_at >= ?
         GROUP BY ip_address
         HAVING fails >= 3
         ORDER BY fails DESC LIMIT 15`
      )
      .all(dayAgo) as { ip_address: string; fails: number }[];

    const failedPaymentBursts = db
      .prepare(
        `SELECT p.user_id, u.username, COUNT(*) as fails
         FROM payments p JOIN users u ON u.id = p.user_id
         WHERE p.status = 'failed' AND p.created_at >= ?
         GROUP BY p.user_id
         HAVING fails >= 2
         ORDER BY fails DESC LIMIT 15`
      )
      .all(dayAgo) as { user_id: string; username: string; fails: number }[];

    const adminLogs = db
      .prepare('SELECT * FROM admin_logs ORDER BY created_at DESC LIMIT 80')
      .all() as Record<string, unknown>[];

    const alerts: { severity: 'high' | 'medium'; title: string; details: string }[] = [];
    for (const row of bruteForceIps) {
      alerts.push({
        severity: 'high',
        title: `Ismételt sikertelen belépések (${row.fails}x)`,
        details: `IP-cím: ${row.ip_address} az elmúlt 24 órában.`,
      });
    }
    for (const row of failedPaymentBursts) {
      alerts.push({
        severity: 'medium',
        title: `Gyanús fizetési próbálkozások (@${row.username})`,
        details: `${row.fails} sikertelen kártyás kísérlet az elmúlt 24 órában.`,
      });
    }

    res.json({
      alerts,
      loginLogs: loginLogs.map((l) => ({
        id: String(l.id),
        userId: l.user_id ? String(l.user_id) : null,
        identifier: String(l.identifier),
        ipAddress: String(l.ip_address),
        userAgent: String(l.user_agent ?? ''),
        success: Number(l.success) === 1,
        failureReason: String(l.failure_reason ?? ''),
        createdAt: String(l.created_at),
      })),
      adminLogs: adminLogs.map((r) => ({
        id: String(r.id),
        actorUsername: String(r.actor_username),
        actorRole: String(r.actor_role),
        action: String(r.action),
        details: String(r.details),
        createdAt: String(r.created_at),
      })),
    });
  });

  // ==================== NOTIFICATION PREFERENCES & WEB PUSH ====================
  router.get('/notifications/preferences', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    db.prepare('INSERT OR IGNORE INTO notification_preferences (user_id, updated_at) VALUES (?, ?)').run(
      user.id,
      new Date().toISOString()
    );
    const row = db.prepare('SELECT * FROM notification_preferences WHERE user_id = ?').get(user.id) as Record<
      string,
      unknown
    >;

    const subsCount = (
      db.prepare('SELECT COUNT(*) as c FROM push_subscriptions WHERE user_id = ?').get(user.id) as { c: number }
    ).c;

    res.json({
      preferences: {
        followers: Number(row.followers ?? 1) === 1,
        messages: Number(row.messages ?? 1) === 1,
        comments: Number(row.comments ?? 1) === 1,
        gifts: Number(row.gifts ?? 1) === 1,
        payments: Number(row.payments ?? 1) === 1,
        announcements: Number(row.announcements ?? 1) === 1,
        pushEnabled: Number(row.push_enabled ?? 1) === 1,
      },
      activePushSubscriptions: subsCount,
    });
  });

  router.put('/notifications/preferences', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const b = req.body as Record<string, unknown>;
    const followers = b.followers === false ? 0 : 1;
    const messages = b.messages === false ? 0 : 1;
    const comments = b.comments === false ? 0 : 1;
    const gifts = b.gifts === false ? 0 : 1;
    const payments = b.payments === false ? 0 : 1;
    const announcements = b.announcements === false ? 0 : 1;
    const pushEnabled = b.pushEnabled === false ? 0 : 1;

    db.prepare(
      `INSERT INTO notification_preferences (user_id, followers, messages, comments, gifts, payments, announcements, push_enabled, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         followers = excluded.followers,
         messages = excluded.messages,
         comments = excluded.comments,
         gifts = excluded.gifts,
         payments = excluded.payments,
         announcements = excluded.announcements,
         push_enabled = excluded.push_enabled,
         updated_at = excluded.updated_at`
    ).run(user.id, followers, messages, comments, gifts, payments, announcements, pushEnabled, new Date().toISOString());

    res.json({ ok: true });
  });

  router.get('/push/vapid-key', requireAuth, (_req: AuthedRequest, res: Response) => {
    res.json({ publicKey: getVapidPublicKey() });
  });

  router.post('/push/subscribe', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const sub = req.body.subscription as { endpoint?: string; keys?: { p256dh?: string; auth?: string } } | undefined;
    const endpoint = typeof sub?.endpoint === 'string' ? sub.endpoint.trim() : '';
    const p256dh = typeof sub?.keys?.p256dh === 'string' ? sub.keys.p256dh.trim() : '';
    const auth = typeof sub?.keys?.auth === 'string' ? sub.keys.auth.trim() : '';

    if (!endpoint || !p256dh || !auth) {
      res.status(400).json({ error: 'Hiányos push feliratkozási adatok.' });
      return;
    }

    const ua = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'].slice(0, 200) : '';
    db.prepare(
      `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, user_agent, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent`
    ).run(crypto.randomUUID(), user.id, endpoint, p256dh, auth, ua, new Date().toISOString());

    res.json({ ok: true });
  });

  router.delete('/push/unsubscribe', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : '';
    if (endpoint) {
      db.prepare('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?').run(user.id, endpoint);
    } else {
      db.prepare('DELETE FROM push_subscriptions WHERE user_id = ?').run(user.id);
    }
    res.json({ ok: true });
  });

  router.post(
    '/admin/push-broadcast',
    requirePermission('can_send_global_announcements'),
    (req: AuthedRequest, res: Response) => {
      const actor = req.authUser!;
      const title = typeof req.body.title === 'string' ? req.body.title.trim().slice(0, 80) : 'HóTikTok értesítés';
      const body = typeof req.body.body === 'string' ? req.body.body.trim().slice(0, 240) : '';
      if (!body) {
        res.status(400).json({ error: 'Add meg az értesítés szövegét.' });
        return;
      }

      const targets = db
        .prepare(
          `SELECT DISTINCT ps.user_id
           FROM push_subscriptions ps
           LEFT JOIN notification_preferences np ON np.user_id = ps.user_id
           WHERE COALESCE(np.push_enabled, 1) = 1 AND COALESCE(np.announcements, 1) = 1`
        )
        .all() as { user_id: string }[];

      for (const t of targets) {
        sendWebPushToUser(t.user_id, { title, body, url: '/', tag: 'hotiktok-broadcast' });
      }

      logAdminAction(actor, 'PUSH_BROADCAST_SENT', 'push', null, `${title} (${targets.length} feliratkozó)`);
      res.json({ ok: true, sentUsers: targets.length });
    }
  );

  // ==================== PROMO VALIDATION, SUBSCRIPTIONS & ADS ====================
  router.post('/promos/validate', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    if (getSetting('feature_promos_enabled') === '0') {
      res.status(403).json({ error: 'A promóciós kódok beváltása jelenleg szünetel.' });
      return;
    }
    const code = typeof req.body.code === 'string' ? req.body.code.trim().toUpperCase() : '';
    if (!code) {
      res.status(400).json({ error: 'Add meg a promóciós kódot.' });
      return;
    }
    const promo = db.prepare('SELECT * FROM promo_codes WHERE UPPER(code) = ? AND is_active = 1').get(code) as
      | Record<string, unknown>
      | undefined;
    if (!promo) {
      res.status(404).json({ error: 'Érvénytelen vagy inaktív promóciós kód.' });
      return;
    }
    if (promo.expires_at && new Date(String(promo.expires_at)).getTime() <= Date.now()) {
      res.status(400).json({ error: 'Ez a promóciós kód lejárt.' });
      return;
    }
    if (Number(promo.max_uses) > 0 && Number(promo.used_count) >= Number(promo.max_uses)) {
      res.status(400).json({ error: 'Ez a promóciós kód elérte a maximális felhasználási limitet.' });
      return;
    }
    const used = db
      .prepare('SELECT 1 FROM promo_redemptions WHERE promo_id = ? AND user_id = ?')
      .get(String(promo.id), user.id);
    if (used) {
      res.status(409).json({ error: 'Ezt a promóciós kódot már felhasználtad.' });
      return;
    }

    // If promo gives pure bonus coins without discount, allow direct instant claim!
    const discountPercent = Number(promo.discount_percent ?? 0);
    const bonusCoins = Number(promo.bonus_coins ?? 0);
    if (discountPercent === 0 && bonusCoins > 0 && req.body.claimDirect === true) {
      const nowIso = new Date().toISOString();
      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare('INSERT INTO promo_redemptions (id, promo_id, user_id, payment_id, created_at) VALUES (?, ?, ?, NULL, ?)').run(
          crypto.randomUUID(),
          String(promo.id),
          user.id,
          nowIso
        );
        db.prepare('UPDATE promo_codes SET used_count = used_count + 1 WHERE id = ?').run(String(promo.id));
        db.prepare('UPDATE users SET hocoins = hocoins + ? WHERE id = ?').run(bonusCoins, user.id);
        syncWalletRow(user.id);
        db.prepare('INSERT INTO coin_transactions (id, user_id, amount, kind, description, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
          crypto.randomUUID(),
          user.id,
          bonusCoins,
          'earn',
          `Promóciós kód (${code}) bónusz`,
          nowIso
        );
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        res.status(500).json({ error: err instanceof Error ? err.message : 'Beváltási hiba.' });
        return;
      }
      res.json({ ok: true, claimed: true, bonusCoins, discountPercent: 0, message: `Sikeres beváltás: +${bonusCoins} HóCoin!` });
      return;
    }

    res.json({
      ok: true,
      claimed: false,
      code: String(promo.code),
      discountPercent,
      bonusCoins,
    });
  });

  router.get('/subscriptions', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const plans = db.prepare('SELECT * FROM subscription_plans WHERE is_active = 1 ORDER BY sort_order ASC').all() as Record<
      string,
      unknown
    >[];
    const activeSub = db
      .prepare(
        `SELECT us.*, sp.name AS plan_name
         FROM user_subscriptions us JOIN subscription_plans sp ON sp.id = us.plan_id
         WHERE us.user_id = ? AND us.status = 'active' AND us.expires_at > ?
         ORDER BY us.expires_at DESC LIMIT 1`
      )
      .get(user.id, new Date().toISOString()) as Record<string, unknown> | undefined;

    res.json({
      enabled: getSetting('feature_subscriptions_enabled') !== '0' && getSetting('feature_premium_enabled') !== '0',
      plans: plans.map((p) => {
        let features: string[] = [];
        try {
          features = JSON.parse(String(p.features_json || '[]'));
        } catch {
          features = [];
        }
        return {
          id: String(p.id),
          name: String(p.name),
          description: String(p.description),
          priceHuf: Number(p.price_huf),
          priceCoins: Number(p.price_coins),
          durationDays: Number(p.duration_days),
          features,
        };
      }),
      activeSubscription: activeSub
        ? {
            id: String(activeSub.id),
            planId: String(activeSub.plan_id),
            planName: String(activeSub.plan_name),
            expiresAt: String(activeSub.expires_at),
          }
        : null,
    });
  });

  router.post('/subscriptions/subscribe', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    if (getSetting('feature_subscriptions_enabled') === '0' || getSetting('feature_premium_enabled') === '0') {
      res.status(403).json({ error: 'A HóPrémium előfizetések jelenleg szünetelnek.' });
      return;
    }
    const planId = typeof req.body.planId === 'string' ? req.body.planId.trim() : '';
    const plan = db.prepare('SELECT * FROM subscription_plans WHERE id = ? AND is_active = 1').get(planId) as
      | Record<string, unknown>
      | undefined;
    if (!plan) {
      res.status(404).json({ error: 'A kiválasztott előfizetési csomag nem található.' });
      return;
    }

    const priceCoins = Number(plan.price_coins ?? 0);
    if (priceCoins <= 0) {
      res.status(400).json({ error: 'Érvénytelen csomagár.' });
      return;
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + Number(plan.duration_days ?? 30) * 86400_000).toISOString();
    const nowIso = now.toISOString();

    db.exec('BEGIN IMMEDIATE');
    try {
      const upd = db
        .prepare('UPDATE users SET hocoins = hocoins - ?, is_premium = 1, premium_until = ?, premium_plan = ? WHERE id = ? AND hocoins >= ?')
        .run(priceCoins, expiresAt, planId, user.id, priceCoins);
      if (upd.changes === 0) {
        db.exec('ROLLBACK');
        res.status(400).json({ error: `Nincs elég HóCoinod ehhez a csomaghoz (${priceCoins} HóCoin szükséges).` });
        return;
      }
      syncWalletRow(user.id);
      db.prepare('INSERT INTO coin_transactions (id, user_id, amount, kind, description, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
        crypto.randomUUID(),
        user.id,
        -priceCoins,
        'spend',
        `Előfizetés aktiválva: ${String(plan.name)}`,
        nowIso
      );
      const subId = crypto.randomUUID();
      db.prepare(
        `INSERT INTO user_subscriptions (id, user_id, plan_id, status, started_at, expires_at, payment_ref)
         VALUES (?, ?, ?, 'active', ?, ?, ?)`
      ).run(subId, user.id, planId, nowIso, expiresAt, 'hocoins');
      db.exec('COMMIT');

      createNotification(user.id, user.id, 'payment', subId, `Aktív HóPrémium előfizetés: ${String(plan.name)}`);
      res.json({ ok: true, expiresAt, planName: String(plan.name) });
    } catch (err) {
      db.exec('ROLLBACK');
      res.status(500).json({ error: err instanceof Error ? err.message : 'Előfizetési hiba.' });
    }
  });

  router.get('/ads/active', (_req: Request, res: Response) => {
    if (getSetting('feature_ads_enabled') === '0') {
      res.json({ ads: [] });
      return;
    }
    const rows = db.prepare('SELECT * FROM ad_placements WHERE is_active = 1 ORDER BY created_at DESC LIMIT 6').all() as Record<
      string,
      unknown
    >[];
    for (const r of rows) {
      db.prepare('UPDATE ad_placements SET impressions = impressions + 1 WHERE id = ?').run(String(r.id));
    }
    res.json({
      ads: rows.map((a) => ({
        id: String(a.id),
        title: String(a.title),
        body: String(a.body),
        ctaLabel: String(a.cta_label),
        ctaUrl: String(a.cta_url),
        placement: String(a.placement),
      })),
    });
  });

  router.post('/ads/:id/click', (req: Request, res: Response) => {
    const id = String(req.params.id);
    db.prepare('UPDATE ad_placements SET clicks = clicks + 1 WHERE id = ?').run(id);
    res.json({ ok: true });
  });

  return router;
}

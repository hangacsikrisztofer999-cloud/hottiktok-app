import * as webpush from 'web-push';
import { db, getSetting, setSetting } from './db.ts';

let vapidConfigured = false;
let cachedPublicKey = '';

function ensureVapidKeys(): { publicKey: string; privateKey: string; subject: string } {
  const envPublic = process.env.VAPID_PUBLIC_KEY?.trim() ?? '';
  const envPrivate = process.env.VAPID_PRIVATE_KEY?.trim() ?? '';
  const envSubject = process.env.VAPID_SUBJECT?.trim() || 'mailto:support@hotiktok.hu';

  if (envPublic && envPrivate) {
    if (!vapidConfigured || cachedPublicKey !== envPublic) {
      webpush.setVapidDetails(envSubject, envPublic, envPrivate);
      vapidConfigured = true;
      cachedPublicKey = envPublic;
    }
    return { publicKey: envPublic, privateKey: envPrivate, subject: envSubject };
  }

  let storedPublic = getSetting('vapid_public_key') ?? '';
  let storedPrivate = getSetting('vapid_private_key') ?? '';

  if (!storedPublic || !storedPrivate) {
    const generated = webpush.generateVAPIDKeys();
    storedPublic = generated.publicKey;
    storedPrivate = generated.privateKey;
    setSetting('vapid_public_key', storedPublic);
    setSetting('vapid_private_key', storedPrivate);
  }

  if (!vapidConfigured || cachedPublicKey !== storedPublic) {
    webpush.setVapidDetails(envSubject, storedPublic, storedPrivate);
    vapidConfigured = true;
    cachedPublicKey = storedPublic;
  }

  return { publicKey: storedPublic, privateKey: storedPrivate, subject: envSubject };
}

export function getVapidPublicKey(): string {
  return ensureVapidKeys().publicKey;
}

export interface WebPushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

export function sendWebPushToUser(userId: string, payload: WebPushPayload): void {
  try {
    const subs = db
      .prepare('SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?')
      .all(userId) as { id: string; endpoint: string; p256dh: string; auth: string }[];

    if (subs.length === 0) return;

    ensureVapidKeys();
    const bodyJson = JSON.stringify({
      title: payload.title,
      body: payload.body,
      url: payload.url || '/',
      tag: payload.tag || 'hotiktok-notification',
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
    });

    for (const sub of subs) {
      void webpush
        .sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          bodyJson
        )
        .catch((err: { statusCode?: number }) => {
          if (err && (err.statusCode === 404 || err.statusCode === 410)) {
            try {
              db.prepare('DELETE FROM push_subscriptions WHERE id = ?').run(sub.id);
            } catch {
              // ignore cleanup failure
            }
          }
        });
    }
  } catch {
    // Do not block primary request flow on push errors
  }
}

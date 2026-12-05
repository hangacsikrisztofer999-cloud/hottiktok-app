const BASE = 'http://127.0.0.1:3000';
let token = '';
const results = [];

async function call(method, path, body) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text.slice(0, 200);
  }
  return { status: res.status, data };
}

const username = `audit_${Date.now().toString(36)}`;
const email = `${username}@example.com`;
const password = 'Titok12345!';

const reg = await call('POST', '/api/auth/register', {
  username,
  email,
  password,
  confirmPassword: password,
  termsAccepted: true,
});
console.log('REGISTER', reg.status, typeof reg.data === 'object' ? JSON.stringify(reg.data).slice(0, 160) : reg.data);
if (reg.status !== 201) process.exit(1);
token = reg.data.token;

const endpoints = [
  ['GET', '/api/auth/me'],
  ['GET', '/api/platform/state'],
  ['GET', '/api/videos?feed=for_you'],
  ['GET', '/api/videos?feed=following'],
  ['GET', '/api/notifications'],
  ['GET', '/api/notifications/preferences'],
  ['GET', '/api/economy/overview'],
  ['GET', '/api/coin-packages'],
  ['GET', '/api/leaderboard'],
  ['GET', '/api/friends'],
  ['GET', '/api/friends/interests'],
  ['GET', '/api/messenger/contacts'],
  ['GET', '/api/messages/conversations'],
  ['GET', '/api/groups'],
  ['GET', '/api/clubs'],
  ['GET', '/api/events'],
  ['GET', '/api/live-rooms'],
  ['GET', '/api/voice-rooms'],
  ['GET', '/api/community/festival'],
  ['GET', '/api/community/fanclubs'],
  ['GET', '/api/community/collabs'],
  ['GET', '/api/community/snowbattle'],
  ['GET', '/api/community/championship'],
  ['GET', '/api/community/creator-of-month'],
  ['GET', '/api/contests'],
  ['GET', '/api/duels'],
  ['GET', '/api/world/pet'],
  ['GET', '/api/world/quests'],
  ['GET', '/api/world/islands'],
  ['GET', '/api/world/mystery'],
  ['GET', '/api/world/snowworld'],
  ['GET', '/api/world/room/user/' + reg.data.user.id],
  ['GET', '/api/stickers'],
  ['GET', '/api/stickers/packs'],
  ['GET', '/api/studio/published'],
  ['GET', '/api/owner/studio/pages'],
  ['GET', '/api/owner/studio/elements'],
  ['GET', '/api/profile'],
  ['GET', '/api/privacy'],
  ['GET', '/api/academy'],
  ['GET', '/api/blog'],
  ['GET', '/api/changelog'],
  ['GET', '/api/archive'],
  ['GET', '/api/stories'],
  ['GET', '/api/podcasts'],
  ['GET', '/api/polls'],
  ['GET', '/api/places'],
  ['GET', '/api/tree/ornaments'],
  ['GET', '/api/wall'],
  ['GET', '/api/ads/active'],
  ['GET', '/api/subscriptions/subscribe'],
  ['GET', '/api/support'],
  ['GET', '/api/creator/analytics?period=7d'],
  ['GET', '/api/portal/permissions'],
  ['GET', '/api/calls/history'],
  ['GET', '/api/appeals/mine'],
  ['GET', '/api/auth/sessions'],
  ['GET', '/api/auth/2fa/status'],
  ['GET', '/api/auth/deletion-request'],
  ['GET', '/api/payments/config'],
  ['GET', '/api/payments/my'],
  ['GET', '/api/push/vapid-key'],
  ['GET', '/api/rtc/config'],
  ['GET', '/api/owner/status'],
  ['GET', '/api/admin/status'],
  ['GET', '/api/videos?userId=' + reg.data.user.id],
  ['GET', '/api/users/' + reg.data.user.id],
  ['GET', '/api/notifications'],
];

for (const [method, path] of endpoints) {
  const r = await call(method, path);
  results.push({ path, status: r.status, err: r.status >= 400 ? JSON.stringify(r.data).slice(0, 180) : '' });
}

console.log('\n=== STATUS ===');
for (const r of results) console.log(String(r.status).padEnd(4), r.path, r.err ? '→ ' + r.err : '');
console.log('\nServer errors (>=500):', results.filter((r) => r.status >= 500).length);

// cleanup
const del = await call('DELETE', '/api/auth/account', { password });
console.log('CLEANUP', del.status, JSON.stringify(del.data).slice(0, 120));

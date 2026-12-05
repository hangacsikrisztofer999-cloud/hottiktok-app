import crypto from 'node:crypto';
import { Router } from 'express';
import type { Response } from 'express';
import { awardUserProgress, db, grantSnowflakeIfNew } from '../db.ts';
import { findBannedWordsInText, requireAuth } from '../security.ts';
import type { AuthedRequest } from '../security.ts';

export const FRIEND_INTERESTS_CATALOG = [
  'Zene',
  'Tánc',
  'Sport',
  'Gaming',
  'Utazás',
  'Fotózás',
  'Tél és Havazás',
  'Film',
  'Rajzolás',
  'Könyvek',
  'Technológia',
  'Főzés',
];

const PET_ACCESSORIES = [
  { id: 'none', name: 'Nincs kiegészítő', unlockLevel: 1 },
  { id: 'scarf_blue', name: 'Jégkék Téli Sál', unlockLevel: 1 },
  { id: 'santa_hat', name: 'Ünnepi Mikulássapka', unlockLevel: 2 },
  { id: 'aurora_collar', name: 'Sarki Fény Nyakörv', unlockLevel: 3 },
  { id: 'ice_crown', name: 'Jégkristály Korona', unlockLevel: 4 },
  { id: 'golden_bell', name: 'Arany Csengő', unlockLevel: 5 },
];

const DAILY_MOTIVATION_MESSAGES = [
  'Minden apró lépés számít: ma is elég, ha egyetlen kedves dolgot teszel önmagadért.',
  'Az önbizalom nem azt jelenti, hogy sosem bizonytalanodsz el – hanem hogy akkor is tovább lépsz.',
  'Ha ma nehéz napod van, engedd meg magadnak a pihenést bűntudat nélkül.',
  'A valódi kapcsolatok akkor születnek, amikor őszintén felvállalod, ki vagy.',
  'Minden új közösség vagy iskola eleinte idegen, de idővel megtalálod benne a saját hangodat.',
  'A hibák nem a kudarc jelei, hanem a tanulás természetes lépcsőfokai.',
  'Büszke lehetsz mindarra, amin már túljutottál – erősebb vagy, mint gondolnád.',
];

const WELLBEING_TOPICS = [
  {
    id: 'onbizalom',
    title: 'Önbizalom növelése',
    subtitle: 'Belső tartás és önelfogadás építése a mindennapokban',
    reflectionPrompt: 'Írj le 3 dolgot, amiben az elmúlt héten kitartó vagy ügyes voltál!',
    exerciseTitle: '3 perces erősség-leltár',
    exerciseSteps: [
      'Nevezz meg egy nehéz helyzetet, amit korábban sikeresen megoldottál.',
      'Írd le, milyen tulajdonságod segített akkor (pl. türelem, humor, szorgalom).',
      'Mondd ki hangosan: „Képes vagyok tanulni és fejlődni akkor is, ha izgulok.”',
    ],
  },
  {
    id: 'magany',
    title: 'Magány leküzdése',
    subtitle: 'Kapcsolódás másokhoz kis, biztonságos lépésekben',
    reflectionPrompt: 'Kivel tudnál ma egy rövid, barátságos üzenetet váltani vagy közös témát találni?',
    exerciseTitle: 'Kis kapcsolódási híd',
    exerciseSteps: [
      'Válassz egy közös érdeklődési kört a Barátságkeresőben vagy egy HóKlubban.',
      'Írj egy őszinte, nyitott kérdést valakinek (pl. „Melyik téli zene a kedvenced?”).',
      'Emlékeztesd magad: sokan mások is ugyanúgy vágynak beszélgetésre.',
    ],
  },
  {
    id: 'beilleszkedes',
    title: 'Beilleszkedés új közösségbe',
    subtitle: 'Hogyan találj társakra új csapatban vagy közegben',
    reflectionPrompt: 'Milyen kérdéssel tudsz természetesen csatlakozni egy beszélgetéshez?',
    exerciseTitle: 'Figyelő és kérdező technika',
    exerciseSteps: [
      'Figyeld meg az emberek közös témáit az első napokban nyomás nélkül.',
      'Kérdezz nyitott kérdéseket („Hogyan kezdtél bele ebbe?”), az emberek szívesen mesélnek.',
      'Adj időt magadnak: a valódi bizalom fokozatosan alakul ki.',
    ],
  },
  {
    id: 'iskolavaltas',
    title: 'Iskolaváltás és új kezdetek',
    subtitle: 'Új környezet, új rutin és barátok megszokása',
    reflectionPrompt: 'Mi az az 1 pozitív lehetőség, amit az új környezet hozhat neked?',
    exerciseTitle: 'Biztonsági rutin térkép',
    exerciseSteps: [
      'Tervezd meg a reggeli indulást és a szünetek apró kapaszkodóit.',
      'Keress egy szimpatikus osztálytársat vagy szakkört az első két hétben.',
      'Jegyezd fel a nap végén, mi ment jobban ma, mint tegnap.',
    ],
  },
  {
    id: 'stressz',
    title: 'Stresszkezelés és vizsgadrukk',
    subtitle: 'Megnyugvás feszült helyzetek és teljesítménynyomás idején',
    reflectionPrompt: 'Mi okozza most a legnagyobb feszültséget, és min tudsz belőle azonnal könnyíteni?',
    exerciseTitle: '4-4-6 lassított légzés',
    exerciseSteps: [
      'Lélegezz be az orrodon lassan 4 másodpercig.',
      'Tartsd bent a levegőt nyugodtan 4 másodpercig.',
      'Fújd ki hosszan a szádon 6 másodpercig – ismételd meg 4 körön át.',
    ],
  },
  {
    id: 'kommunikacio',
    title: 'Kommunikáció és határok',
    subtitle: 'Asszertív, tiszteletteljes önkifejezés és nemet mondás',
    reflectionPrompt: 'Van olyan helyzet, ahol szeretnéd nyugodtabban képviselni a saját határaidat?',
    exerciseTitle: 'Én-üzenet gyakorlat',
    exerciseSteps: [
      'Fogalmazd meg így: „Amikor [helyzet] történik, én [érzés]-t érzek, és azt szeretném, ha [kérés].”',
      'Maradj nyugodt hangnemben, vádaskodás nélkül.',
      'Gyakorold le tükör előtt vagy a privát naplódban egy éles beszélgetés előtt.',
    ],
  },
  {
    id: 'szakitas',
    title: 'Szakítás és csalódás feldolgozása',
    subtitle: 'Elengedés, önszeretet és érzelmi gyógyulás',
    reflectionPrompt: 'Mit tanultál magadról ebből a kapcsolatból, és mire van most leginkább szükséged?',
    exerciseTitle: 'Érzelmi tehermentesítés',
    exerciseSteps: [
      'Engedd meg magadnak a szomorúságot – a gyász természetes része a lezárásnak.',
      'Írj le egy levelet a privát naplódba, amit nem küldesz el, csak kiírod magadból.',
      'Tervezz be egy kis feltöltő programot barátokkal vagy a kedvenc hobbidból.',
    ],
  },
  {
    id: 'motivacio',
    title: 'Motiváció és célkitűzés',
    subtitle: 'Lendület visszaszerzése halogatás és fásultság helyett',
    reflectionPrompt: 'Mi az az apró, 10 perces feladat, amivel ma lendületbe jöhetsz?',
    exerciseTitle: '10 perces mini-sprint',
    exerciseSteps: [
      'Bontsd a nagy célt egyetlen 10 perces, azonnal elkezdhető lépésre.',
      'Tedd félre a zavaró értesítéseket csak erre a 10 percre.',
      'Ünnepeld meg az elindulást, ne csak a végeredményt!',
    ],
  },
  {
    id: 'nehez_napok',
    title: 'Nehéz napok átvészelése',
    subtitle: 'Kapaszkodók, amikor minden túl soknak tűnik',
    reflectionPrompt: 'Mi az az egy apró dolog, ami ma egy kicsit komfortosabbá teheti az estédet?',
    exerciseTitle: '5-4-3-2-1 földelő gyakorlat',
    exerciseSteps: [
      'Nevezz meg 5 dolgot, amit látsz magad körül, és 4-et, amit megérinthetsz.',
      'Figyelj meg 3 hangot a térben, 2 illatot és 1 meleg italt vagy megnyugtató gondolatot.',
      'Ha a teher tartósan túl nagy, ne maradj egyedül – kérj szakmai vagy bizalmi segítséget!',
    ],
  },
];

function hashNormalizedAnswer(raw: string): string {
  return crypto.createHash('sha256').update(raw.trim().toLowerCase()).digest('hex');
}

function isBlockedBetween(userA: string, userB: string): boolean {
  return Boolean(
    db
      .prepare('SELECT 1 FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?) LIMIT 1')
      .get(userA, userB, userB, userA)
  );
}

function areFriends(userA: string, userB: string): boolean {
  if (userA === userB) return true;
  return Boolean(
    db
      .prepare(
        "SELECT 1 FROM friendships WHERE status = 'accepted' AND ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)) LIMIT 1"
      )
      .get(userA, userB, userB, userA)
  );
}

function parseJsonArray<T = string>(raw: unknown, fallback: T[] = []): T[] {
  try {
    const parsed = JSON.parse(String(raw || '[]'));
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function computeDecayedPet(row: Record<string, unknown>) {
  const lastCareMs = new Date(String(row.last_care_at)).getTime();
  const hoursElapsed = Math.max(0, (Date.now() - lastCareMs) / 3600_000);
  const decayFast = Math.min(55, Math.floor(hoursElapsed * 3));
  const decaySlow = Math.min(45, Math.floor(hoursElapsed * 2));

  return {
    userId: String(row.user_id),
    species: String(row.species),
    name: String(row.name),
    hunger: Math.max(10, Math.min(100, Number(row.hunger) - decayFast)),
    thirst: Math.max(10, Math.min(100, Number(row.thirst) - decayFast)),
    hygiene: Math.max(15, Math.min(100, Number(row.hygiene) - decaySlow)),
    energy: Math.max(15, Math.min(100, Number(row.energy) - decaySlow)),
    mood: Math.max(15, Math.min(100, Number(row.mood) - decaySlow)),
    xp: Number(row.xp ?? 0),
    level: Number(row.level ?? 1),
    equippedAccessory: String(row.equipped_accessory ?? 'none'),
    unlockedAccessories: parseJsonArray<string>(row.unlocked_accessories_json, ['none', 'scarf_blue']),
    lastCareAt: String(row.last_care_at),
    lastDailyCareDate: row.last_daily_care_date ? String(row.last_daily_care_date) : null,
    createdAt: String(row.created_at),
    accessoriesCatalog: PET_ACCESSORIES,
  };
}

function getIsoWeekKey(date = new Date()): string {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function buildQuestsForUser(userId: string) {
  const todayKey = new Date().toISOString().slice(0, 10);
  const weekKey = getIsoWeekKey();
  const eventKey = 'winter-2026';
  const todayStart = `${todayKey}T00:00:00.000Z`;
  const sevenDaysAgo = new Date(Date.now() - 7 * 86400_000).toISOString();

  const petCareToday = Number(
    (
      db
        .prepare('SELECT COUNT(*) as c FROM virtual_pets WHERE user_id = ? AND last_care_at >= ?')
        .get(userId, todayStart) as { c: number }
    ).c
  );
  const roomUpdatedToday = Number(
    (
      db
        .prepare('SELECT COUNT(*) as c FROM virtual_rooms WHERE user_id = ? AND updated_at >= ?')
        .get(userId, todayStart) as { c: number }
    ).c
  );
  const likesToday = Number(
    (
      db
        .prepare('SELECT COUNT(*) as c FROM video_likes WHERE user_id = ? AND created_at >= ?')
        .get(userId, todayStart) as { c: number }
    ).c
  );
  const commentsToday = Number(
    (
      db
        .prepare('SELECT COUNT(*) as c FROM comments WHERE user_id = ? AND is_deleted = 0 AND created_at >= ?')
        .get(userId, todayStart) as { c: number }
    ).c
  );
  const socialMsgsToday =
    Number(
      (
        db
          .prepare('SELECT COUNT(*) as c FROM messages WHERE sender_id = ? AND created_at >= ?')
          .get(userId, todayStart) as { c: number }
      ).c
    ) +
    Number(
      (
        db
          .prepare('SELECT COUNT(*) as c FROM wall_posts WHERE user_id = ? AND created_at >= ?')
          .get(userId, todayStart) as { c: number }
      ).c
    );
  const videosOrMysteryToday =
    Number(
      (
        db
          .prepare('SELECT COUNT(*) as c FROM videos WHERE user_id = ? AND is_removed = 0 AND created_at >= ?')
          .get(userId, todayStart) as { c: number }
      ).c
    ) +
    Number(
      (
        db
          .prepare("SELECT COUNT(*) as c FROM mystery_sessions WHERE user_id = ? AND status = 'completed' AND completed_at >= ?")
          .get(userId, todayStart) as { c: number }
      ).c
    );

  const ornamentsOrWorldCount =
    Number(
      (db.prepare('SELECT COUNT(*) as c FROM tree_ornaments WHERE user_id = ?').get(userId) as { c: number }).c
    ) +
    Number((db.prepare('SELECT COUNT(*) as c FROM snow_worlds WHERE user_id = ?').get(userId) as { c: number }).c);

  const weeklySocialCount =
    Number(
      (
        db
          .prepare('SELECT COUNT(*) as c FROM video_likes WHERE user_id = ? AND created_at >= ?')
          .get(userId, sevenDaysAgo) as { c: number }
      ).c
    ) +
    Number(
      (
        db
          .prepare('SELECT COUNT(*) as c FROM comments WHERE user_id = ? AND is_deleted = 0 AND created_at >= ?')
          .get(userId, sevenDaysAgo) as { c: number }
      ).c
    ) +
    Number(
      (
        db
          .prepare('SELECT COUNT(*) as c FROM follows WHERE follower_id = ? AND created_at >= ?')
          .get(userId, sevenDaysAgo) as { c: number }
      ).c
    );

  const islandsUnlockedCount = Number(
    (db.prepare('SELECT COUNT(*) as c FROM user_island_progress WHERE user_id = ?').get(userId) as { c: number }).c
  );
  const snowflakesCount = Number(
    (db.prepare('SELECT COUNT(*) as c FROM user_snowflakes WHERE user_id = ?').get(userId) as { c: number }).c
  );

  const claimedRows = db
    .prepare('SELECT quest_key, period_key FROM quest_completions WHERE user_id = ? AND period_key IN (?, ?, ?)')
    .all(userId, todayKey, weekKey, eventKey) as { quest_key: string; period_key: string }[];
  const claimedSet = new Set(claimedRows.map((r) => `${r.quest_key}:${r.period_key}`));

  return [
    {
      key: 'daily_likes_2',
      title: 'Téli lelkesedés',
      description: 'Kedvelj legalább 2 videót ma a HóTikTokon.',
      category: 'napi',
      difficulty: 'könnyű',
      periodKey: todayKey,
      progress: Math.min(2, likesToday),
      target: 2,
      rewardCoins: 15,
      rewardPoints: 10,
      claimed: claimedSet.has(`daily_likes_2:${todayKey}`),
    },
    {
      key: 'daily_world_or_pet',
      title: 'Gondos téli otthon',
      description: 'Gondozd a digitális kisállatodat vagy frissítsd a virtuális szobádat ma.',
      category: 'napi',
      difficulty: 'könnyű',
      periodKey: todayKey,
      progress: Math.min(1, petCareToday + roomUpdatedToday),
      target: 1,
      rewardCoins: 15,
      rewardPoints: 12,
      claimed: claimedSet.has(`daily_world_or_pet:${todayKey}`),
    },
    {
      key: 'daily_comment_1',
      title: 'Közösségi visszhang',
      description: 'Írj legalább 1 kedves kommentet egy videó alá ma.',
      category: 'napi',
      difficulty: 'közepes',
      periodKey: todayKey,
      progress: Math.min(1, commentsToday),
      target: 1,
      rewardCoins: 20,
      rewardPoints: 15,
      claimed: claimedSet.has(`daily_comment_1:${todayKey}`),
    },
    {
      key: 'daily_chat_or_wall',
      title: 'Baráti üzenet',
      description: 'Küldj egy üzenetet a HóMessengeren vagy írj a HóTérre ma.',
      category: 'napi',
      difficulty: 'közepes',
      periodKey: todayKey,
      progress: Math.min(1, socialMsgsToday),
      target: 1,
      rewardCoins: 20,
      rewardPoints: 15,
      claimed: claimedSet.has(`daily_chat_or_wall:${todayKey}`),
    },
    {
      key: 'daily_creator_or_mystery',
      title: 'Alkotó vagy Nyomozó',
      description: 'Tölts fel egy videót vagy teljesíts egy Rejtélyszobát ma.',
      category: 'napi',
      difficulty: 'nehéz',
      periodKey: todayKey,
      progress: Math.min(1, videosOrMysteryToday),
      target: 1,
      rewardCoins: 40,
      rewardPoints: 30,
      claimed: claimedSet.has(`daily_creator_or_mystery:${todayKey}`),
    },
    {
      key: 'weekly_festive_builder',
      title: 'Heti téli építész',
      description: 'Díszítsd a HóKarácsonyfát vagy hozd létre a Saját HóVilágodat.',
      category: 'heti',
      difficulty: 'közepes',
      periodKey: weekKey,
      progress: Math.min(1, ornamentsOrWorldCount),
      target: 1,
      rewardCoins: 45,
      rewardPoints: 35,
      claimed: claimedSet.has(`weekly_festive_builder:${weekKey}`),
    },
    {
      key: 'weekly_social_5',
      title: 'Aktív közösségi csillag',
      description: 'Gyűjts össze 5 aktivitást (kedvelés, komment, követés) az elmúlt 7 napban.',
      category: 'heti',
      difficulty: 'nehéz',
      periodKey: weekKey,
      progress: Math.min(5, weeklySocialCount),
      target: 5,
      rewardCoins: 65,
      rewardPoints: 50,
      claimed: claimedSet.has(`weekly_social_5:${weekKey}`),
    },
    {
      key: 'event_winter_explorer',
      title: 'Téli Sziget- és Hópehely-expedíció',
      description: 'Oldj fel 2 Titkos Szigetet vagy gyűjts össze legalább 5 egyedi Hópihét.',
      category: 'esemény',
      difficulty: 'nehéz',
      periodKey: eventKey,
      progress: Math.min(2, Math.max(islandsUnlockedCount, Math.floor(snowflakesCount / 2.5))),
      target: 2,
      rewardCoins: 100,
      rewardPoints: 80,
      claimed: claimedSet.has(`event_winter_explorer:${eventKey}`),
    },
  ];
}

export function createWorldRouter(
  createNotification: (userId: string, actorId: string, type: string, entityId: string | null, message: string) => void
) {
  const router = Router();

  // ==================== 1. BARÁTSÁGKERESŐ ====================
  router.get('/friends/discover', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const interestFilter = typeof req.query.interest === 'string' ? req.query.interest.trim() : '';
    const onlyMutual = req.query.onlyMutual === '1' || req.query.onlyMutual === 'true';

    const myInterests = parseJsonArray<string>(me.interests_json, []);
    const myInterestSet = new Set(myInterests.map((i) => i.toLowerCase()));

    const myAcceptedFriends = new Set(
      (
        db
          .prepare(
            "SELECT requester_id, addressee_id FROM friendships WHERE status = 'accepted' AND (requester_id = ? OR addressee_id = ?)"
          )
          .all(me.id, me.id) as { requester_id: string; addressee_id: string }[]
      ).map((r) => (r.requester_id === me.id ? r.addressee_id : r.requester_id))
    );

    const rows = db
      .prepare(
        `SELECT id, username, avatar_url, bio, equipped_frame, role, is_verified_creator, is_premium,
                interests_json, who_can_friend, profile_visibility, discoverable_in_friends, created_at
         FROM users
         WHERE id != ? AND is_banned = 0 AND is_locked = 0 AND discoverable_in_friends = 1
           AND NOT EXISTS (
             SELECT 1 FROM blocks b
             WHERE (b.blocker_id = ? AND b.blocked_id = users.id) OR (b.blocker_id = users.id AND b.blocked_id = ?)
           )
         ORDER BY created_at DESC LIMIT 120`
      )
      .all(me.id, me.id, me.id) as Record<string, unknown>[];

    const candidates = rows
      .map((u) => {
        const uid = String(u.id);
        const interests = parseJsonArray<string>(u.interests_json, []);
        const mutualInterests = interests.filter((tag) => myInterestSet.has(tag.toLowerCase()));

        const fRow = db
          .prepare(
            'SELECT id, requester_id, status FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)'
          )
          .get(me.id, uid, uid, me.id) as { id: string; requester_id: string; status: string } | undefined;

        let friendshipStatus: 'none' | 'accepted' | 'pending_outgoing' | 'pending_incoming' = 'none';
        if (fRow) {
          if (fRow.status === 'accepted') friendshipStatus = 'accepted';
          else friendshipStatus = fRow.requester_id === me.id ? 'pending_outgoing' : 'pending_incoming';
        }

        const otherFriends = (
          db
            .prepare(
              "SELECT requester_id, addressee_id FROM friendships WHERE status = 'accepted' AND (requester_id = ? OR addressee_id = ?)"
            )
            .all(uid, uid) as { requester_id: string; addressee_id: string }[]
        ).map((r) => (r.requester_id === uid ? r.addressee_id : r.requester_id));
        const mutualFriendsCount = otherFriends.filter((fid) => myAcceptedFriends.has(fid)).length;

        const whoCanFriend = String(u.who_can_friend || 'everyone');
        const canSendFriendRequest =
          whoCanFriend === 'everyone' || (whoCanFriend === 'mutual_friends' && mutualFriendsCount > 0);

        return {
          id: uid,
          username: String(u.username),
          avatarUrl: String(u.avatar_url ?? ''),
          bio: String(u.bio ?? ''),
          equippedFrame: String(u.equipped_frame ?? 'none'),
          role: String(u.role),
          isVerifiedCreator: Number(u.is_verified_creator ?? 0) === 1,
          isPremium: Number(u.is_premium ?? 0) === 1,
          interests,
          mutualInterests,
          mutualFriendsCount,
          friendshipId: fRow?.id ?? null,
          friendshipStatus,
          canSendFriendRequest,
        };
      })
      .filter((c) => {
        if (q) {
          const matchesText =
            c.username.toLowerCase().includes(q) ||
            c.bio.toLowerCase().includes(q) ||
            c.interests.some((i) => i.toLowerCase().includes(q));
          if (!matchesText) return false;
        }
        if (interestFilter && !c.interests.some((i) => i.toLowerCase() === interestFilter.toLowerCase())) {
          return false;
        }
        if (onlyMutual && c.mutualInterests.length === 0) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.mutualInterests.length - a.mutualInterests.length || b.mutualFriendsCount - a.mutualFriendsCount);

    res.json({
      myInterests,
      discoverableInFriends: me.discoverable_in_friends === 1,
      catalog: FRIEND_INTERESTS_CATALOG,
      candidates,
    });
  });

  router.put('/friends/interests', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const rawList = Array.isArray(req.body.interests) ? req.body.interests : [];
    const cleaned = Array.from(
      new Set(
        rawList
          .map((item: unknown) => String(item).trim().slice(0, 32))
          .filter((item: string) => item.length >= 2)
      )
    ).slice(0, 10);

    if (findBannedWordsInText(cleaned.join(' ')).length > 0) {
      res.status(400).json({ error: 'Az érdeklődési kör tiltott kifejezést tartalmaz.' });
      return;
    }

    const discoverable =
      typeof req.body.discoverableInFriends === 'boolean'
        ? req.body.discoverableInFriends
          ? 1
          : 0
        : me.discoverable_in_friends;

    db.prepare('UPDATE users SET interests_json = ?, discoverable_in_friends = ? WHERE id = ?').run(
      JSON.stringify(cleaned),
      discoverable,
      me.id
    );
    res.json({ ok: true, interests: cleaned, discoverableInFriends: discoverable === 1 });
  });

  router.delete('/friends/user/:targetId', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const targetId = String(req.params.targetId);
    db.prepare(
      'DELETE FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)'
    ).run(me.id, targetId, targetId, me.id);
    res.json({ ok: true });
  });

  // ==================== 5. SAJÁT VIRTUÁLIS SZOBA ====================
  router.get('/world/room', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    let row = db.prepare('SELECT * FROM virtual_rooms WHERE user_id = ?').get(me.id) as Record<string, unknown> | undefined;
    if (!row) {
      const now = new Date().toISOString();
      const defaultItems = JSON.stringify([
        { id: 'item_1', kind: 'fireplace', label: 'Meleg Kandalló', x: 18, y: 58, scale: 1 },
        { id: 'item_2', kind: 'tree', label: 'Mini Fenyő', x: 74, y: 52, scale: 1 },
        { id: 'item_3', kind: 'sofa', label: 'Téli Kanapé', x: 46, y: 66, scale: 1 },
      ]);
      db.prepare(
        "INSERT INTO virtual_rooms (user_id, theme, wall_color, floor_style, bg_style, items_json, privacy, updated_at) VALUES (?, 'cabin', '#1E3A5F', 'wood', 'snowfall', ?, 'friends', ?)"
      ).run(me.id, defaultItems, now);
      row = db.prepare('SELECT * FROM virtual_rooms WHERE user_id = ?').get(me.id) as Record<string, unknown>;
    }

    const visits = db
      .prepare(
        `SELECT v.id, v.visited_at, u.username, u.avatar_url
         FROM virtual_room_visits v JOIN users u ON u.id = v.visitor_id
         WHERE v.owner_id = ? ORDER BY v.visited_at DESC LIMIT 20`
      )
      .all(me.id) as Record<string, unknown>[];

    res.json({
      room: {
        userId: String(row.user_id),
        ownerUsername: me.username,
        theme: String(row.theme),
        wallColor: String(row.wall_color),
        floorStyle: String(row.floor_style),
        bgStyle: String(row.bg_style),
        items: parseJsonArray(row.items_json, []),
        privacy: String(row.privacy),
        updatedAt: String(row.updated_at),
      },
      visits: visits.map((v) => ({
        id: String(v.id),
        username: String(v.username),
        avatarUrl: String(v.avatar_url ?? ''),
        visitedAt: String(v.visited_at),
      })),
    });
  });

  router.put('/world/room', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const theme = ['cabin', 'ice_palace', 'aurora_loft', 'nordic'].includes(String(req.body.theme))
      ? String(req.body.theme)
      : 'cabin';
    const wallColor = /^#[0-9a-fA-F]{6}$/.test(String(req.body.wallColor || ''))
      ? String(req.body.wallColor)
      : '#1E3A5F';
    const floorStyle = ['wood', 'ice', 'carpet', 'stone'].includes(String(req.body.floorStyle))
      ? String(req.body.floorStyle)
      : 'wood';
    const bgStyle = ['snowfall', 'aurora', 'fireplace_glow', 'starlight'].includes(String(req.body.bgStyle))
      ? String(req.body.bgStyle)
      : 'snowfall';
    const privacy = ['public', 'friends', 'private'].includes(String(req.body.privacy))
      ? String(req.body.privacy)
      : 'friends';

    const rawItems = Array.isArray(req.body.items) ? req.body.items : [];
    const items = rawItems.slice(0, 24).map((it: Record<string, unknown>) => ({
      id: String(it.id || crypto.randomUUID()).slice(0, 40),
      kind: String(it.kind || 'decor').slice(0, 32),
      label: String(it.label || 'Dísz').slice(0, 40),
      x: Math.max(5, Math.min(92, Number(it.x ?? 50))),
      y: Math.max(15, Math.min(88, Number(it.y ?? 55))),
      scale: Math.max(0.7, Math.min(1.6, Number(it.scale ?? 1))),
    }));

    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO virtual_rooms (user_id, theme, wall_color, floor_style, bg_style, items_json, privacy, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         theme = excluded.theme, wall_color = excluded.wall_color, floor_style = excluded.floor_style,
         bg_style = excluded.bg_style, items_json = excluded.items_json, privacy = excluded.privacy, updated_at = excluded.updated_at`
    ).run(me.id, theme, wallColor, floorStyle, bgStyle, JSON.stringify(items), privacy, now);

    db.prepare('UPDATE users SET who_visits_room = ? WHERE id = ?').run(privacy, me.id);
    grantSnowflakeIfNew(me.id, 'sf_hearth_spark');
    res.json({ ok: true, updatedAt: now });
  });

  router.get('/world/room/user/:username', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const targetUsername = String(req.params.username).trim();
    const target = db
      .prepare('SELECT id, username, avatar_url, who_visits_room FROM users WHERE LOWER(username) = LOWER(?) AND is_banned = 0')
      .get(targetUsername) as { id: string; username: string; avatar_url: string; who_visits_room: string } | undefined;

    if (!target) {
      res.status(404).json({ error: 'A felhasználó nem található.' });
      return;
    }
    if (target.id !== me.id && isBlockedBetween(me.id, target.id)) {
      res.status(403).json({ error: 'Ez a virtuális szoba nem érhető el.' });
      return;
    }

    const room = db.prepare('SELECT * FROM virtual_rooms WHERE user_id = ?').get(target.id) as
      | Record<string, unknown>
      | undefined;
    const effectivePrivacy = String(room?.privacy ?? target.who_visits_room ?? 'friends');

    if (target.id !== me.id) {
      if (effectivePrivacy === 'private' || effectivePrivacy === 'nobody') {
        res.status(403).json({ error: 'Ez a szoba privát, csak a tulajdonosa léphet be.' });
        return;
      }
      if (effectivePrivacy === 'friends' && !areFriends(me.id, target.id)) {
        res.status(403).json({ error: 'Ezt a szobát csak a tulajdonos barátai látogathatják meg.' });
        return;
      }
      db.prepare('INSERT INTO virtual_room_visits (id, owner_id, visitor_id, visited_at) VALUES (?, ?, ?, ?)').run(
        crypto.randomUUID(),
        target.id,
        me.id,
        new Date().toISOString()
      );
      grantSnowflakeIfNew(me.id, 'sf_friend_crystal');
    }

    res.json({
      room: {
        userId: target.id,
        ownerUsername: target.username,
        ownerAvatar: target.avatar_url,
        theme: String(room?.theme ?? 'cabin'),
        wallColor: String(room?.wall_color ?? '#1E3A5F'),
        floorStyle: String(room?.floor_style ?? 'wood'),
        bgStyle: String(room?.bg_style ?? 'snowfall'),
        items: parseJsonArray(room?.items_json, []),
        privacy: effectivePrivacy,
        updatedAt: String(room?.updated_at ?? new Date().toISOString()),
      },
    });
  });

  // ==================== 6. SAJÁT HÓVILÁG ====================
  router.get('/world/snowworld', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    let row = db.prepare('SELECT * FROM snow_worlds WHERE user_id = ?').get(me.id) as Record<string, unknown> | undefined;
    if (!row) {
      const now = new Date().toISOString();
      const defaultElements = JSON.stringify([
        { id: 'sw_1', kind: 'cottage', label: 'Mézeskalács Házikó', x: 25, y: 58, note: 'Üdv a havas falumban!' },
        { id: 'sw_2', kind: 'pine', label: 'Havas Fenyőerdő', x: 64, y: 46, note: '' },
        { id: 'sw_3', kind: 'snowman', label: 'Vidám Hóember', x: 78, y: 70, note: 'Téli őrszem' },
      ]);
      db.prepare(
        "INSERT INTO snow_worlds (user_id, world_name, weather, time_of_day, elements_json, privacy, updated_at) VALUES (?, ?, 'snowfall', 'night', ?, 'friends', ?)"
      ).run(me.id, `${me.username} HóVilága`, defaultElements, now);
      row = db.prepare('SELECT * FROM snow_worlds WHERE user_id = ?').get(me.id) as Record<string, unknown>;
    }

    res.json({
      snowWorld: {
        userId: String(row.user_id),
        ownerUsername: me.username,
        worldName: String(row.world_name),
        weather: String(row.weather),
        timeOfDay: String(row.time_of_day),
        elements: parseJsonArray(row.elements_json, []),
        privacy: String(row.privacy),
        updatedAt: String(row.updated_at),
      },
    });
  });

  router.put('/world/snowworld', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const worldName =
      typeof req.body.worldName === 'string' && req.body.worldName.trim()
        ? req.body.worldName.trim().slice(0, 60)
        : `${me.username} HóVilága`;
    if (findBannedWordsInText(worldName).length > 0) {
      res.status(400).json({ error: 'A HóVilág neve tiltott kifejezést tartalmaz.' });
      return;
    }
    const weather = ['snowfall', 'blizzard', 'aurora', 'clear'].includes(String(req.body.weather))
      ? String(req.body.weather)
      : 'snowfall';
    const timeOfDay = ['day', 'sunset', 'night'].includes(String(req.body.timeOfDay))
      ? String(req.body.timeOfDay)
      : 'night';
    const privacy = ['public', 'friends', 'private'].includes(String(req.body.privacy))
      ? String(req.body.privacy)
      : 'friends';

    const rawElements = Array.isArray(req.body.elements) ? req.body.elements : [];
    const elements = rawElements.slice(0, 30).map((el: Record<string, unknown>) => ({
      id: String(el.id || crypto.randomUUID()).slice(0, 40),
      kind: String(el.kind || 'pine').slice(0, 32),
      label: String(el.label || 'Téli elem').slice(0, 40),
      x: Math.max(5, Math.min(92, Number(el.x ?? 50))),
      y: Math.max(18, Math.min(88, Number(el.y ?? 60))),
      note: String(el.note || '').slice(0, 80),
    }));

    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO snow_worlds (user_id, world_name, weather, time_of_day, elements_json, privacy, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         world_name = excluded.world_name, weather = excluded.weather, time_of_day = excluded.time_of_day,
         elements_json = excluded.elements_json, privacy = excluded.privacy, updated_at = excluded.updated_at`
    ).run(me.id, worldName, weather, timeOfDay, JSON.stringify(elements), privacy, now);

    db.prepare('UPDATE users SET who_visits_world = ? WHERE id = ?').run(privacy, me.id);
    grantSnowflakeIfNew(me.id, 'sf_pine_whisper');
    res.json({ ok: true, updatedAt: now });
  });

  router.get('/world/snowworld/user/:username', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const targetUsername = String(req.params.username).trim();
    const target = db
      .prepare('SELECT id, username, avatar_url, who_visits_world FROM users WHERE LOWER(username) = LOWER(?) AND is_banned = 0')
      .get(targetUsername) as { id: string; username: string; avatar_url: string; who_visits_world: string } | undefined;

    if (!target) {
      res.status(404).json({ error: 'A felhasználó nem található.' });
      return;
    }
    if (target.id !== me.id && isBlockedBetween(me.id, target.id)) {
      res.status(403).json({ error: 'Ez a HóVilág nem érhető el.' });
      return;
    }

    const world = db.prepare('SELECT * FROM snow_worlds WHERE user_id = ?').get(target.id) as
      | Record<string, unknown>
      | undefined;
    const effectivePrivacy = String(world?.privacy ?? target.who_visits_world ?? 'friends');

    if (target.id !== me.id) {
      if (effectivePrivacy === 'private' || effectivePrivacy === 'nobody') {
        res.status(403).json({ error: 'Ez a HóVilág privát.' });
        return;
      }
      if (effectivePrivacy === 'friends' && !areFriends(me.id, target.id)) {
        res.status(403).json({ error: 'Ezt a HóVilágot csak barátok látogathatják meg.' });
        return;
      }
      db.prepare('INSERT INTO snow_world_visits (id, owner_id, visitor_id, visited_at) VALUES (?, ?, ?, ?)').run(
        crypto.randomUUID(),
        target.id,
        me.id,
        new Date().toISOString()
      );
      grantSnowflakeIfNew(me.id, 'sf_friend_crystal');
    }

    res.json({
      snowWorld: {
        userId: target.id,
        ownerUsername: target.username,
        ownerAvatar: target.avatar_url,
        worldName: String(world?.world_name ?? `${target.username} HóVilága`),
        weather: String(world?.weather ?? 'snowfall'),
        timeOfDay: String(world?.time_of_day ?? 'night'),
        elements: parseJsonArray(world?.elements_json, []),
        privacy: effectivePrivacy,
        updatedAt: String(world?.updated_at ?? new Date().toISOString()),
      },
    });
  });

  // ==================== 7. DIGITÁLIS KISÁLLAT ====================
  router.get('/world/pet', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const row = db.prepare('SELECT * FROM virtual_pets WHERE user_id = ?').get(me.id) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      res.json({ pet: null, accessoriesCatalog: PET_ACCESSORIES });
      return;
    }
    res.json({ pet: computeDecayedPet(row), accessoriesCatalog: PET_ACCESSORIES });
  });

  router.post('/world/pet/adopt', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const species = ['arctic_fox', 'penguin', 'polar_bear', 'reindeer', 'snow_owl'].includes(String(req.body.species))
      ? String(req.body.species)
      : 'arctic_fox';
    const name = typeof req.body.name === 'string' ? req.body.name.trim().slice(0, 24) : '';
    if (name.length < 2) {
      res.status(400).json({ error: 'Adj legalább 2 karakteres nevet a téli kisállatodnak!' });
      return;
    }
    if (findBannedWordsInText(name).length > 0) {
      res.status(400).json({ error: 'A név tiltott kifejezést tartalmaz.' });
      return;
    }

    const existing = db.prepare('SELECT user_id FROM virtual_pets WHERE user_id = ?').get(me.id);
    if (existing) {
      db.prepare('UPDATE virtual_pets SET species = ?, name = ? WHERE user_id = ?').run(species, name, me.id);
    } else {
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO virtual_pets (
          user_id, species, name, hunger, thirst, hygiene, energy, mood, xp, level,
          equipped_accessory, unlocked_accessories_json, last_care_at, created_at
        ) VALUES (?, ?, ?, 85, 85, 85, 90, 90, 0, 1, 'scarf_blue', '["none","scarf_blue"]', ?, ?)`
      ).run(me.id, species, name, now, now);
    }
    grantSnowflakeIfNew(me.id, 'sf_pet_guardian');
    const row = db.prepare('SELECT * FROM virtual_pets WHERE user_id = ?').get(me.id) as Record<string, unknown>;
    res.status(201).json({ pet: computeDecayedPet(row) });
  });

  router.post('/world/pet/care', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const action = String(req.body.action || '');
    if (!['feed', 'drink', 'bathe', 'play', 'sleep', 'daily_bonus'].includes(action)) {
      res.status(400).json({ error: 'Érvénytelen gondozási művelet.' });
      return;
    }

    const row = db.prepare('SELECT * FROM virtual_pets WHERE user_id = ?').get(me.id) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Előbb fogadj örökbe egy téli kisállatot!' });
      return;
    }

    const current = computeDecayedPet(row);
    const todayStr = new Date().toISOString().slice(0, 10);

    if (action === 'daily_bonus') {
      if (current.lastDailyCareDate === todayStr) {
        res.status(400).json({ error: 'A mai napi kisállat-jutalmadat már begyűjtötted!' });
        return;
      }
    } else {
      const elapsedSec = (Date.now() - new Date(current.lastCareAt).getTime()) / 1000;
      if (elapsedSec < 5) {
        res.status(429).json({ error: `Várj még ${Math.ceil(5 - elapsedSec)} másodpercet a következő gondozásig.` });
        return;
      }
    }

    let { hunger, thirst, hygiene, energy, mood, xp, level } = current;
    let bonusCoins = 0;

    if (action === 'feed') {
      hunger = Math.min(100, hunger + 28);
      mood = Math.min(100, mood + 8);
      xp += 15;
    } else if (action === 'drink') {
      thirst = Math.min(100, thirst + 30);
      energy = Math.min(100, energy + 6);
      xp += 12;
    } else if (action === 'bathe') {
      hygiene = Math.min(100, hygiene + 35);
      mood = Math.min(100, mood + 10);
      xp += 15;
    } else if (action === 'play') {
      mood = Math.min(100, mood + 26);
      energy = Math.max(10, energy - 10);
      hunger = Math.max(10, hunger - 6);
      xp += 22;
    } else if (action === 'sleep') {
      energy = Math.min(100, energy + 35);
      mood = Math.min(100, mood + 10);
      xp += 12;
    } else if (action === 'daily_bonus') {
      mood = 100;
      xp += 35;
      bonusCoins = 10;
    }

    let nextLevel = level;
    while (xp >= nextLevel * 100) {
      xp -= nextLevel * 100;
      nextLevel += 1;
    }

    const unlocked = new Set(current.unlockedAccessories);
    for (const acc of PET_ACCESSORIES) {
      if (nextLevel >= acc.unlockLevel) unlocked.add(acc.id);
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE virtual_pets
       SET hunger = ?, thirst = ?, hygiene = ?, energy = ?, mood = ?, xp = ?, level = ?,
           unlocked_accessories_json = ?, last_care_at = ?, last_daily_care_date = ?
       WHERE user_id = ?`
    ).run(
      hunger,
      thirst,
      hygiene,
      energy,
      mood,
      xp,
      nextLevel,
      JSON.stringify(Array.from(unlocked)),
      now,
      action === 'daily_bonus' ? todayStr : current.lastDailyCareDate,
      me.id
    );

    if (bonusCoins > 0) {
      awardUserProgress(me.id, bonusCoins, 10, `${current.name} napi gondozási bónusz`);
    }
    grantSnowflakeIfNew(me.id, 'sf_pet_guardian');

    const updated = db.prepare('SELECT * FROM virtual_pets WHERE user_id = ?').get(me.id) as Record<string, unknown>;
    res.json({ ok: true, leveledUp: nextLevel > level, bonusCoins, pet: computeDecayedPet(updated) });
  });

  router.post('/world/pet/accessory', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const accessoryId = String(req.body.accessoryId || 'none');
    const row = db.prepare('SELECT * FROM virtual_pets WHERE user_id = ?').get(me.id) as
      | Record<string, unknown>
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Még nincs örökbefogadott kisállatod.' });
      return;
    }
    const unlocked = parseJsonArray<string>(row.unlocked_accessories_json, ['none']);
    if (!unlocked.includes(accessoryId)) {
      res.status(403).json({ error: 'Ez a kiegészítő még nem oldódott fel ezen a szinten.' });
      return;
    }
    db.prepare('UPDATE virtual_pets SET equipped_accessory = ? WHERE user_id = ?').run(accessoryId, me.id);
    const updated = db.prepare('SELECT * FROM virtual_pets WHERE user_id = ?').get(me.id) as Record<string, unknown>;
    res.json({ ok: true, pet: computeDecayedPet(updated) });
  });

  // ==================== 8. HÓPEHELYGYŰJTEMÉNY ====================
  router.get('/world/snowflakes', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    grantSnowflakeIfNew(me.id, 'sf_first_frost');

    const catalog = db.prepare('SELECT * FROM snowflakes_catalog ORDER BY rowid ASC').all() as Record<string, unknown>[];
    const ownedRows = db
      .prepare('SELECT snowflake_id, earned_at, is_favorite FROM user_snowflakes WHERE user_id = ?')
      .all(me.id) as { snowflake_id: string; earned_at: string; is_favorite: number }[];
    const ownedMap = new Map(ownedRows.map((o) => [o.snowflake_id, o]));

    const snowflakes = catalog.map((c) => {
      const owned = ownedMap.get(String(c.id));
      return {
        id: String(c.id),
        name: String(c.name),
        description: String(c.description),
        rarity: String(c.rarity),
        icon: String(c.icon),
        color: String(c.color),
        unlockHint: String(c.unlock_hint),
        earned: Boolean(owned),
        earnedAt: owned?.earned_at ?? null,
        isFavorite: Boolean(owned && owned.is_favorite === 1),
      };
    });

    const earnedCount = snowflakes.filter((s) => s.earned).length;
    res.json({
      snowflakes,
      earnedCount,
      totalCount: snowflakes.length,
      completionPercent: snowflakes.length > 0 ? Math.round((earnedCount / snowflakes.length) * 100) : 0,
    });
  });

  router.post('/world/snowflakes/:id/favorite', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const sfId = String(req.params.id);
    const row = db
      .prepare('SELECT is_favorite FROM user_snowflakes WHERE user_id = ? AND snowflake_id = ?')
      .get(me.id, sfId) as { is_favorite: number } | undefined;
    if (!row) {
      res.status(404).json({ error: 'Ezt a hópihét még nem szerezted meg.' });
      return;
    }
    const nextFav = row.is_favorite === 1 ? 0 : 1;
    if (nextFav === 1) {
      db.prepare('UPDATE user_snowflakes SET is_favorite = 0 WHERE user_id = ?').run(me.id);
    }
    db.prepare('UPDATE user_snowflakes SET is_favorite = ? WHERE user_id = ? AND snowflake_id = ?').run(nextFav, me.id, sfId);
    res.json({ ok: true, isFavorite: nextFav === 1 });
  });

  // ==================== 9. TITKOS SZIGETEK ====================
  router.get('/world/islands', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const sfCount = (
      db.prepare('SELECT COUNT(*) as c FROM user_snowflakes WHERE user_id = ?').get(me.id) as { c: number }
    ).c;

    const islands = db.prepare('SELECT * FROM secret_islands ORDER BY sort_order ASC').all() as Record<string, unknown>[];
    const progressRows = db
      .prepare(
        `SELECT p.*, u.username AS coop_username
         FROM user_island_progress p LEFT JOIN users u ON u.id = p.coop_partner_id
         WHERE p.user_id = ?`
      )
      .all(me.id) as Record<string, unknown>[];
    const progressMap = new Map(progressRows.map((p) => [String(p.island_id), p]));

    const formatted = islands.map((isl) => {
      const id = String(isl.id);
      const prog = progressMap.get(id);
      const reqType = String(isl.unlock_requirement_type);
      const reqVal = Number(isl.unlock_requirement_value ?? 0);
      const requirementMet =
        reqType === 'always' ||
        (reqType === 'hopoints' && me.hopoints >= reqVal) ||
        (reqType === 'snowflakes' && sfCount >= reqVal);

      const rawTreasures = parseJsonArray<Record<string, unknown>>(isl.treasures_json, []);
      const cluesFound = prog ? parseJsonArray<string>(prog.clues_found_json, []) : [];

      return {
        id,
        name: String(isl.name),
        description: String(isl.description),
        biome: String(isl.biome),
        riddle: String(isl.riddle),
        requirementType: reqType,
        requirementValue: reqVal,
        requirementMet,
        rewardCoins: Number(isl.reward_coins ?? 40),
        rewardSnowflakeId: isl.reward_snowflake_id ? String(isl.reward_snowflake_id) : null,
        unlocked: Boolean(prog),
        unlockedAt: prog ? String(prog.unlocked_at) : null,
        completed: Boolean(prog?.completed_at),
        coopPartnerUsername: prog?.coop_username ? String(prog.coop_username) : null,
        cluesFound,
        treasures: rawTreasures.map((t) => ({
          id: String(t.id),
          title: String(t.title),
          clue: String(t.clue),
          found: cluesFound.includes(String(t.id)),
        })),
      };
    });

    res.json({ islands: formatted });
  });

  router.post('/world/islands/:id/unlock', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const islandId = String(req.params.id);
    const answer = typeof req.body.answer === 'string' ? req.body.answer.trim() : '';
    const coopUsername = typeof req.body.coopPartnerUsername === 'string' ? req.body.coopPartnerUsername.trim() : '';

    const island = db.prepare('SELECT * FROM secret_islands WHERE id = ?').get(islandId) as
      | Record<string, unknown>
      | undefined;
    if (!island) {
      res.status(404).json({ error: 'A sziget nem található.' });
      return;
    }

    const sfCount = (
      db.prepare('SELECT COUNT(*) as c FROM user_snowflakes WHERE user_id = ?').get(me.id) as { c: number }
    ).c;
    const reqType = String(island.unlock_requirement_type);
    const reqVal = Number(island.unlock_requirement_value ?? 0);
    const met =
      reqType === 'always' ||
      (reqType === 'hopoints' && me.hopoints >= reqVal) ||
      (reqType === 'snowflakes' && sfCount >= reqVal);

    if (!met) {
      res.status(403).json({
        error:
          reqType === 'hopoints'
            ? `Legalább ${reqVal} HóPont szükséges ennek a szigetnek a megközelítéséhez.`
            : `Legalább ${reqVal} összegyűjtött Hópehely szükséges ehhez a szigethez.`,
      });
      return;
    }

    if (hashNormalizedAnswer(answer) !== String(island.answer_hash)) {
      res.status(400).json({ error: 'A sziget kapujának rejtvényválasza sajnos nem helyes. Próbáld újra!' });
      return;
    }

    let coopPartnerId: string | null = null;
    if (coopUsername) {
      const friend = db
        .prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND is_banned = 0')
        .get(coopUsername) as { id: string } | undefined;
      if (friend && friend.id !== me.id) {
        coopPartnerId = friend.id;
      }
    }

    const existing = db
      .prepare('SELECT island_id FROM user_island_progress WHERE user_id = ? AND island_id = ?')
      .get(me.id, islandId);
    if (!existing) {
      const now = new Date().toISOString();
      db.prepare(
        'INSERT INTO user_island_progress (user_id, island_id, unlocked_at, clues_found_json, coop_partner_id) VALUES (?, ?, ?, ?, ?)'
      ).run(me.id, islandId, now, '[]', coopPartnerId);
      const rewardCoins = Number(island.reward_coins ?? 35);
      awardUserProgress(me.id, rewardCoins, 25, `${String(island.name)} feloldása`);
      grantSnowflakeIfNew(me.id, 'sf_island_compass');
      if (coopPartnerId) {
        awardUserProgress(coopPartnerId, Math.round(rewardCoins / 2), 15, `Közös sziget-expedíció (@${me.username})`);
        createNotification(
          coopPartnerId,
          me.id,
          'system',
          islandId,
          `@${me.username} meghívott a(z) ${String(island.name)} közös felfedezésére!`
        );
      }
    }

    res.json({ ok: true, unlocked: true });
  });

  router.post('/world/islands/:id/solve-treasure', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const islandId = String(req.params.id);
    const treasureId = typeof req.body.treasureId === 'string' ? req.body.treasureId : '';
    const answer = typeof req.body.answer === 'string' ? req.body.answer.trim() : '';

    const island = db.prepare('SELECT * FROM secret_islands WHERE id = ?').get(islandId) as
      | Record<string, unknown>
      | undefined;
    const prog = db
      .prepare('SELECT * FROM user_island_progress WHERE user_id = ? AND island_id = ?')
      .get(me.id, islandId) as Record<string, unknown> | undefined;

    if (!island || !prog) {
      res.status(403).json({ error: 'Előbb oldd fel magát a Titkos Szigetet!' });
      return;
    }

    const treasures = parseJsonArray<Record<string, unknown>>(island.treasures_json, []);
    const targetTreasure = treasures.find((t) => String(t.id) === treasureId);
    if (!targetTreasure) {
      res.status(404).json({ error: 'A kincs nem található ezen a szigeten.' });
      return;
    }

    if (hashNormalizedAnswer(answer) !== String(targetTreasure.answerHash)) {
      res.status(400).json({ error: 'Ez a kincskód nem nyitja ki a ládát. Olvasd el figyelmesen a nyomot!' });
      return;
    }

    const foundSet = new Set(parseJsonArray<string>(prog.clues_found_json, []));
    const isNew = !foundSet.has(treasureId);
    foundSet.add(treasureId);
    const allCompleted = treasures.every((t) => foundSet.has(String(t.id)));
    const completedAt = prog.completed_at
      ? String(prog.completed_at)
      : allCompleted
        ? new Date().toISOString()
        : null;

    db.prepare(
      'UPDATE user_island_progress SET clues_found_json = ?, completed_at = ? WHERE user_id = ? AND island_id = ?'
    ).run(JSON.stringify(Array.from(foundSet)), completedAt, me.id, islandId);

    if (isNew) {
      awardUserProgress(me.id, 15, 15, `Titkos kincs: ${String(targetTreasure.title)}`);
    }
    if (allCompleted && !prog.completed_at && island.reward_snowflake_id) {
      grantSnowflakeIfNew(me.id, String(island.reward_snowflake_id));
    }

    res.json({ ok: true, allCompleted, cluesFound: Array.from(foundSet) });
  });

  // ==================== 10. NAPI KÜLDETÉSEK ====================
  router.get('/world/quests', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    res.json({ quests: buildQuestsForUser(me.id) });
  });

  router.post('/world/quests/:key/claim', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const key = String(req.params.key);
    const quests = buildQuestsForUser(me.id);
    const target = quests.find((q) => q.key === key);
    if (!target) {
      res.status(404).json({ error: 'A küldetés nem található.' });
      return;
    }
    if (target.claimed) {
      res.status(409).json({ error: 'Ezt a küldetésjutalmat már átvetted ebben az időszakban.' });
      return;
    }
    if (target.progress < target.target) {
      res.status(400).json({ error: 'A küldetés feltételei még nem teljesültek.' });
      return;
    }

    db.prepare(
      'INSERT INTO quest_completions (user_id, quest_key, period_key, reward_coins, reward_points, completed_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(me.id, target.key, target.periodKey, target.rewardCoins, target.rewardPoints, new Date().toISOString());

    awardUserProgress(me.id, target.rewardCoins, target.rewardPoints, `Küldetés teljesítve: ${target.title}`);
    const totalClaimed = (
      db.prepare('SELECT COUNT(*) as c FROM quest_completions WHERE user_id = ?').get(me.id) as { c: number }
    ).c;
    if (totalClaimed >= 5) {
      grantSnowflakeIfNew(me.id, 'sf_eternal_star');
    }

    res.json({ ok: true, rewardCoins: target.rewardCoins, rewardPoints: target.rewardPoints });
  });

  // ==================== 11. REJTÉLYSZOBA ====================
  router.get('/world/mystery', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const rooms = db
      .prepare(
        `SELECT r.*, COALESCE(u.username, 'HóTikTok') AS creator_username
         FROM mystery_rooms r LEFT JOIN users u ON u.id = r.creator_id
         ORDER BY r.is_official DESC, r.created_at DESC LIMIT 40`
      )
      .all() as Record<string, unknown>[];

    const sessions = db
      .prepare(
        `SELECT ms.*, mr.title AS room_title, u.username AS coop_username
         FROM mystery_sessions ms
         JOIN mystery_rooms mr ON mr.id = ms.room_id
         LEFT JOIN users u ON u.id = ms.coop_partner_id
         WHERE ms.user_id = ? OR ms.coop_partner_id = ?
         ORDER BY ms.started_at DESC LIMIT 20`
      )
      .all(me.id, me.id) as Record<string, unknown>[];

    res.json({
      rooms: rooms.map((r) => {
        const puzzles = parseJsonArray<Record<string, unknown>>(r.puzzles_json, []);
        return {
          id: String(r.id),
          creatorUsername: String(r.creator_username),
          title: String(r.title),
          description: String(r.description),
          theme: String(r.theme),
          difficulty: String(r.difficulty),
          isOfficial: Number(r.is_official ?? 0) === 1,
          rewardCoins: Number(r.reward_coins ?? 40),
          rewardSnowflakeId: r.reward_snowflake_id ? String(r.reward_snowflake_id) : null,
          puzzlesCount: puzzles.length,
          // NEVER leak puzzle.answer to client!
          puzzles: puzzles.map((p) => ({
            step: Number(p.step),
            title: String(p.title),
            prompt: String(p.prompt),
            hint: String(p.hint ?? ''),
          })),
          createdAt: String(r.created_at),
        };
      }),
      sessions: sessions.map((s) => ({
        id: String(s.id),
        roomId: String(s.room_id),
        roomTitle: String(s.room_title),
        coopPartnerUsername: s.coop_username ? String(s.coop_username) : null,
        solvedSteps: parseJsonArray<number>(s.solved_steps_json, []),
        status: String(s.status),
        startedAt: String(s.started_at),
        completedAt: s.completed_at ? String(s.completed_at) : null,
        elapsedSec: Number(s.elapsed_sec ?? 0),
      })),
    });
  });

  router.post('/world/mystery', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const title = typeof req.body.title === 'string' ? req.body.title.trim().slice(0, 80) : '';
    const description = typeof req.body.description === 'string' ? req.body.description.trim().slice(0, 300) : '';
    const difficulty = ['könnyű', 'közepes', 'nehéz'].includes(String(req.body.difficulty))
      ? String(req.body.difficulty)
      : 'közepes';
    const rawPuzzles: Array<Record<string, unknown>> = Array.isArray(req.body.puzzles)
      ? (req.body.puzzles as Array<Record<string, unknown>>)
      : [];

    if (title.length < 4 || description.length < 8 || rawPuzzles.length < 2 || rawPuzzles.length > 5) {
      res.status(400).json({ error: 'Adj meg címet, leírást és legalább 2 (max. 5) feladványt.' });
      return;
    }

    const sanitizedPuzzles = rawPuzzles.map((p, idx) => ({
      step: idx + 1,
      title: String(p?.title || `${idx + 1}. Zár`).trim().slice(0, 60),
      prompt: String(p?.prompt || '').trim().slice(0, 260),
      hint: String(p?.hint || '').trim().slice(0, 140),
      answer: String(p?.answer || '').trim().toLowerCase().slice(0, 60),
    }));

    if (sanitizedPuzzles.some((p) => p.prompt.length < 3 || p.answer.length < 1)) {
      res.status(400).json({ error: 'Minden feladványhoz szükséges kérdés és helyes válasz.' });
      return;
    }
    if (findBannedWordsInText(`${title} ${description} ${sanitizedPuzzles.map((p) => p.prompt).join(' ')}`).length > 0) {
      res.status(400).json({ error: 'A rejtélyszoba tiltott kifejezést tartalmaz.' });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO mystery_rooms (id, creator_id, title, description, theme, difficulty, is_official, puzzles_json, reward_coins, reward_snowflake_id, created_at)
       VALUES (?, ?, ?, ?, 'custom', ?, 0, ?, 30, NULL, ?)`
    ).run(id, me.id, title, description, difficulty, JSON.stringify(sanitizedPuzzles), now);

    awardUserProgress(me.id, 10, 15, `Saját Rejtélyszoba létrehozása: ${title}`);
    res.status(201).json({ id });
  });

  router.post('/world/mystery/:id/start', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const roomId = String(req.params.id);
    const coopUsername = typeof req.body.coopPartnerUsername === 'string' ? req.body.coopPartnerUsername.trim() : '';

    const room = db.prepare('SELECT id, title FROM mystery_rooms WHERE id = ?').get(roomId) as
      | { id: string; title: string }
      | undefined;
    if (!room) {
      res.status(404).json({ error: 'A rejtélyszoba nem található.' });
      return;
    }

    let coopPartnerId: string | null = null;
    if (coopUsername) {
      const friend = db
        .prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND is_banned = 0')
        .get(coopUsername) as { id: string } | undefined;
      if (friend && friend.id !== me.id) {
        coopPartnerId = friend.id;
        createNotification(
          friend.id,
          me.id,
          'system',
          roomId,
          `@${me.username} meghívott egy közös Rejtélyszoba kalandra: ${room.title}`
        );
      }
    }

    const sessionId = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      "INSERT INTO mystery_sessions (id, room_id, user_id, coop_partner_id, solved_steps_json, status, started_at) VALUES (?, ?, ?, ?, '[]', 'active', ?)"
    ).run(sessionId, roomId, me.id, coopPartnerId, now);

    res.status(201).json({
      session: {
        id: sessionId,
        roomId,
        roomTitle: room.title,
        coopPartnerUsername: coopUsername || null,
        solvedSteps: [],
        status: 'active',
        startedAt: now,
        completedAt: null,
        elapsedSec: 0,
      },
    });
  });

  router.post('/world/mystery/sessions/:sessionId/solve', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const sessionId = String(req.params.sessionId);
    const step = Number(req.body.step);
    const answer = typeof req.body.answer === 'string' ? req.body.answer.trim().toLowerCase() : '';

    const session = db.prepare('SELECT * FROM mystery_sessions WHERE id = ?').get(sessionId) as
      | Record<string, unknown>
      | undefined;
    if (!session || (String(session.user_id) !== me.id && String(session.coop_partner_id || '') !== me.id)) {
      res.status(404).json({ error: 'A rejtélyszoba munkamenet nem található.' });
      return;
    }
    if (String(session.status) === 'completed') {
      res.status(400).json({ error: 'Ez a rejtélyszoba munkamenet már befejeződött.' });
      return;
    }

    const room = db.prepare('SELECT * FROM mystery_rooms WHERE id = ?').get(String(session.room_id)) as
      | Record<string, unknown>
      | undefined;
    if (!room) {
      res.status(404).json({ error: 'A szoba nem található.' });
      return;
    }

    const puzzles = parseJsonArray<Record<string, unknown>>(room.puzzles_json, []);
    const puzzle = puzzles.find((p) => Number(p.step) === step);
    if (!puzzle) {
      res.status(400).json({ error: 'Érvénytelen feladványlépés.' });
      return;
    }

    const expected = String(puzzle.answer || '').trim().toLowerCase();
    if (!answer || answer !== expected) {
      res.status(400).json({ error: 'Hibás megfejtés! Nézd meg a nyomot, és próbáld újra.' });
      return;
    }

    const solvedSet = new Set(parseJsonArray<number>(session.solved_steps_json, []));
    solvedSet.add(step);
    const solvedArr = Array.from(solvedSet).sort((a, b) => a - b);
    const allSolved = puzzles.every((p) => solvedSet.has(Number(p.step)));

    const now = new Date();
    const elapsedSec = Math.max(1, Math.round((now.getTime() - new Date(String(session.started_at)).getTime()) / 1000));
    const status = allSolved ? 'completed' : 'active';
    const completedAt = allSolved ? now.toISOString() : null;

    db.prepare(
      'UPDATE mystery_sessions SET solved_steps_json = ?, status = ?, completed_at = ?, elapsed_sec = ? WHERE id = ?'
    ).run(JSON.stringify(solvedArr), status, completedAt, elapsedSec, sessionId);

    if (allSolved) {
      const rewardCoins = Number(room.reward_coins ?? 45);
      awardUserProgress(String(session.user_id), rewardCoins, 35, `Rejtélyszoba kijutás: ${String(room.title)}`);
      grantSnowflakeIfNew(String(session.user_id), 'sf_mystery_key');
      if (room.reward_snowflake_id) {
        grantSnowflakeIfNew(String(session.user_id), String(room.reward_snowflake_id));
      }
      if (session.coop_partner_id) {
        const partnerId = String(session.coop_partner_id);
        awardUserProgress(partnerId, rewardCoins, 35, `Közös Rejtélyszoba kijutás: ${String(room.title)}`);
        grantSnowflakeIfNew(partnerId, 'sf_mystery_key');
      }
    }

    res.json({ ok: true, solvedSteps: solvedArr, completed: allSolved, elapsedSec });
  });

  // ==================== 12. ÖNBIZALOM-PROGRAM & LELKI JÓLLÉT ====================
  router.get('/wellbeing/overview', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const dayIndex = Math.floor(Date.now() / 86400_000) % DAILY_MOTIVATION_MESSAGES.length;
    const goals = db
      .prepare('SELECT * FROM confidence_goals WHERE user_id = ? ORDER BY is_completed ASC, created_at DESC LIMIT 60')
      .all(me.id) as Record<string, unknown>[];
    const journal = db
      .prepare('SELECT * FROM confidence_journal WHERE user_id = ? ORDER BY created_at DESC LIMIT 80')
      .all(me.id) as Record<string, unknown>[];

    res.json({
      dailyMessage: DAILY_MOTIVATION_MESSAGES[dayIndex],
      topics: WELLBEING_TOPICS,
      goals: goals.map((g) => ({
        id: String(g.id),
        topicId: String(g.topic_id),
        title: String(g.title),
        isCompleted: Number(g.is_completed ?? 0) === 1,
        targetDate: g.target_date ? String(g.target_date) : null,
        createdAt: String(g.created_at),
      })),
      journal: journal.map((j) => ({
        id: String(j.id),
        topicId: String(j.topic_id),
        mood: String(j.mood),
        content: String(j.content),
        createdAt: String(j.created_at),
      })),
    });
  });

  router.post('/wellbeing/goals', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const topicId = typeof req.body.topicId === 'string' ? req.body.topicId.slice(0, 40) : 'onbizalom';
    const title = typeof req.body.title === 'string' ? req.body.title.trim().slice(0, 140) : '';
    const targetDate = typeof req.body.targetDate === 'string' && req.body.targetDate.trim() ? req.body.targetDate.trim() : null;
    if (title.length < 3) {
      res.status(400).json({ error: 'Add meg a személyes célodat (min. 3 karakter).' });
      return;
    }
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO confidence_goals (id, user_id, topic_id, title, is_completed, target_date, created_at) VALUES (?, ?, ?, ?, 0, ?, ?)'
    ).run(id, me.id, topicId, title, targetDate, now);
    res.status(201).json({ id });
  });

  router.patch('/wellbeing/goals/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const goalId = String(req.params.id);
    const isCompleted = req.body.isCompleted === true ? 1 : 0;
    const resUpd = db
      .prepare('UPDATE confidence_goals SET is_completed = ? WHERE id = ? AND user_id = ?')
      .run(isCompleted, goalId, me.id);
    if (Number(resUpd.changes ?? 0) === 0) {
      res.status(404).json({ error: 'A cél nem található.' });
      return;
    }
    res.json({ ok: true, isCompleted: isCompleted === 1 });
  });

  router.delete('/wellbeing/goals/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    db.prepare('DELETE FROM confidence_goals WHERE id = ? AND user_id = ?').run(String(req.params.id), me.id);
    res.json({ ok: true });
  });

  router.post('/wellbeing/journal', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    const topicId = typeof req.body.topicId === 'string' ? req.body.topicId.slice(0, 40) : 'onbizalom';
    const mood = typeof req.body.mood === 'string' ? req.body.mood.trim().slice(0, 32) : 'nyugodt';
    const content = typeof req.body.content === 'string' ? req.body.content.trim().slice(0, 2000) : '';
    if (content.length < 4) {
      res.status(400).json({ error: 'Írj legalább pár szót a privát naplóbejegyzésedbe.' });
      return;
    }
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare('INSERT INTO confidence_journal (id, user_id, topic_id, mood, content, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      id,
      me.id,
      topicId,
      mood,
      content,
      now
    );
    res.status(201).json({ id });
  });

  router.delete('/wellbeing/journal/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.authUser!;
    db.prepare('DELETE FROM confidence_journal WHERE id = ? AND user_id = ?').run(String(req.params.id), me.id);
    res.json({ ok: true });
  });

  return router;
}

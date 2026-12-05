import crypto from 'node:crypto';
import { Router } from 'express';
import type { Response } from 'express';
import multer from 'multer';
import { awardUserProgress, communityMediaDir, db, grantBadgeIfNew } from '../db.ts';
import { findBannedWordsInText, optionalAuth, requireAuth } from '../security.ts';
import type { AuthedRequest } from '../security.ts';

const communityUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, communityMediaDir),
    filename: (_req, file, cb) => {
      const ext = file.mimetype === 'image/png' ? '.png' : file.mimetype === 'image/webp' ? '.webp' : '.jpg';
      cb(null, `${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: 6 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.mimetype)) cb(null, true);
    else cb(new Error('Csak JPG, PNG, WEBP vagy GIF kép tölthető fel.'));
  },
});

export function createCommunityRouter(
  createNotification: (userId: string, actorId: string, type: string, entityId: string | null, message: string) => void
) {
  const router = Router();

  // ==================== HÓTÉR (KÖZÖSSÉGI FAL) ====================
  router.get('/wall', optionalAuth, (req: AuthedRequest, res: Response) => {
    const viewerId = req.authUser?.id ?? '';
    const clubId = typeof req.query.clubId === 'string' ? req.query.clubId.trim() : '';

    const sql = `
      SELECT p.*, u.username AS author_username, u.avatar_url AS author_avatar, u.equipped_frame AS author_frame,
        (SELECT COUNT(*) FROM wall_post_likes wpl WHERE wpl.post_id = p.id) AS likes_count,
        EXISTS(SELECT 1 FROM wall_post_likes wpl2 WHERE wpl2.post_id = p.id AND wpl2.user_id = ?) AS is_liked
      FROM wall_posts p
      JOIN users u ON u.id = p.user_id
      WHERE u.is_banned = 0 AND ${clubId ? 'p.club_id = ?' : 'p.club_id IS NULL'}
      ORDER BY p.created_at DESC LIMIT 80
    `;
    const rows = (clubId ? db.prepare(sql).all(viewerId, clubId) : db.prepare(sql).all(viewerId)) as Record<
      string,
      unknown
    >[];

    res.json({
      posts: rows.map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        authorUsername: String(r.author_username),
        authorAvatar: String(r.author_avatar ?? ''),
        authorFrame: String(r.author_frame ?? 'none'),
        clubId: r.club_id ? String(r.club_id) : null,
        content: String(r.content),
        mediaUrl: String(r.media_url ?? ''),
        likesCount: Number(r.likes_count ?? 0),
        isLiked: Number(r.is_liked ?? 0) === 1,
        createdAt: String(r.created_at),
      })),
    });
  });

  router.post('/wall', requireAuth, communityUpload.single('image'), (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const content = typeof req.body.content === 'string' ? req.body.content.trim().slice(0, 600) : '';
    const clubId = typeof req.body.clubId === 'string' && req.body.clubId.trim() ? req.body.clubId.trim() : null;
    const mediaUrl = req.file ? `/uploads/community/${req.file.filename}` : '';

    if (!content && !mediaUrl) {
      res.status(400).json({ error: 'Írj bejegyzést vagy válassz képet.' });
      return;
    }
    if (findBannedWordsInText(content).length > 0) {
      res.status(400).json({ error: 'A bejegyzés tiltott kifejezést tartalmaz.' });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO wall_posts (id, user_id, club_id, content, media_url, media_type, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(id, user.id, clubId, content, mediaUrl, mediaUrl ? 'image' : '', now);

    awardUserProgress(user.id, 5, 10, 'HóTér közösségi bejegyzés');
    res.status(201).json({
      post: {
        id,
        userId: user.id,
        authorUsername: user.username,
        authorAvatar: user.avatar_url,
        authorFrame: user.equipped_frame,
        clubId,
        content,
        mediaUrl,
        likesCount: 0,
        isLiked: false,
        createdAt: now,
      },
    });
  });

  router.post('/wall/:id/like', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const postId = String(req.params.id);
    const existing = db.prepare('SELECT 1 FROM wall_post_likes WHERE user_id = ? AND post_id = ?').get(user.id, postId);
    let liked = false;
    if (existing) {
      db.prepare('DELETE FROM wall_post_likes WHERE user_id = ? AND post_id = ?').run(user.id, postId);
    } else {
      db.prepare('INSERT INTO wall_post_likes (user_id, post_id, created_at) VALUES (?, ?, ?)').run(
        user.id,
        postId,
        new Date().toISOString()
      );
      liked = true;
    }
    const count = (db.prepare('SELECT COUNT(*) as c FROM wall_post_likes WHERE post_id = ?').get(postId) as { c: number })
      .c;
    res.json({ liked, likesCount: count });
  });

  // ==================== HÓKLUBOK ====================
  router.get('/clubs', optionalAuth, (req: AuthedRequest, res: Response) => {
    const viewerId = req.authUser?.id ?? '';
    const rows = db
      .prepare(
        `SELECT c.*, u.username AS owner_username,
          (SELECT COUNT(*) FROM club_members cm WHERE cm.club_id = c.id) AS members_count,
          EXISTS(SELECT 1 FROM club_members cm2 WHERE cm2.club_id = c.id AND cm2.user_id = ?) AS is_member
         FROM clubs c JOIN users u ON u.id = c.owner_id
         ORDER BY members_count DESC, c.created_at DESC LIMIT 60`
      )
      .all(viewerId) as Record<string, unknown>[];

    res.json({
      clubs: rows.map((r) => ({
        id: String(r.id),
        name: String(r.name),
        description: String(r.description),
        category: String(r.category),
        ownerUsername: String(r.owner_username),
        membersCount: Number(r.members_count ?? 0),
        isMember: Number(r.is_member ?? 0) === 1,
        createdAt: String(r.created_at),
      })),
    });
  });

  router.post('/clubs', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const name = typeof req.body.name === 'string' ? req.body.name.trim().slice(0, 60) : '';
    const description = typeof req.body.description === 'string' ? req.body.description.trim().slice(0, 240) : '';
    const category = typeof req.body.category === 'string' ? req.body.category.trim().slice(0, 40) : 'Közösség';

    if (name.length < 3) {
      res.status(400).json({ error: 'A klub neve legalább 3 karakter legyen.' });
      return;
    }
    if (findBannedWordsInText(`${name} ${description}`).length > 0) {
      res.status(400).json({ error: 'A klub adatai tiltott szót tartalmaznak.' });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare('INSERT INTO clubs (id, name, description, category, owner_id, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      id,
      name,
      description,
      category,
      user.id,
      now
    );
    db.prepare('INSERT INTO club_members (club_id, user_id, joined_at) VALUES (?, ?, ?)').run(id, user.id, now);
    awardUserProgress(user.id, 10, 20, 'HóKlub alapítása');
    res.status(201).json({ id, name, description, category });
  });

  router.post('/clubs/:id/join', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const clubId = String(req.params.id);
    const existing = db.prepare('SELECT 1 FROM club_members WHERE club_id = ? AND user_id = ?').get(clubId, user.id);
    let joined = false;
    if (existing) {
      db.prepare('DELETE FROM club_members WHERE club_id = ? AND user_id = ?').run(clubId, user.id);
    } else {
      db.prepare('INSERT INTO club_members (club_id, user_id, joined_at) VALUES (?, ?, ?)').run(
        clubId,
        user.id,
        new Date().toISOString()
      );
      joined = true;
    }
    const membersCount = (
      db.prepare('SELECT COUNT(*) as c FROM club_members WHERE club_id = ?').get(clubId) as { c: number }
    ).c;
    res.json({ joined, membersCount });
  });

  // ==================== HÓSZTORI (24 órás történetek) ====================
  router.get('/stories', (_req, res: Response) => {
    const now = new Date().toISOString();
    const rows = db
      .prepare(
        `SELECT s.*, u.username AS author_username, u.avatar_url AS author_avatar
         FROM stories s JOIN users u ON u.id = s.user_id
         WHERE s.expires_at > ? AND u.is_banned = 0
         ORDER BY s.created_at DESC LIMIT 40`
      )
      .all(now) as Record<string, unknown>[];

    res.json({
      stories: rows.map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        authorUsername: String(r.author_username),
        authorAvatar: String(r.author_avatar ?? ''),
        textContent: String(r.text_content ?? ''),
        mediaUrl: String(r.media_url ?? ''),
        bgTheme: String(r.bg_theme ?? 'winter'),
        viewsCount: Number(r.views_count ?? 0),
        expiresAt: String(r.expires_at),
        createdAt: String(r.created_at),
      })),
    });
  });

  router.post('/stories', requireAuth, communityUpload.single('image'), (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const textContent = typeof req.body.textContent === 'string' ? req.body.textContent.trim().slice(0, 220) : '';
    const bgTheme = typeof req.body.bgTheme === 'string' ? req.body.bgTheme : 'winter';
    const mediaUrl = req.file ? `/uploads/community/${req.file.filename}` : '';

    if (!textContent && !mediaUrl) {
      res.status(400).json({ error: 'Adj meg szöveget vagy tölts fel képet a sztorihoz.' });
      return;
    }
    if (findBannedWordsInText(textContent).length > 0) {
      res.status(400).json({ error: 'A sztori szövege tiltott kifejezést tartalmaz.' });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
    db.prepare(
      'INSERT INTO stories (id, user_id, text_content, media_url, media_type, bg_theme, views_count, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)'
    ).run(id, user.id, textContent, mediaUrl, mediaUrl ? 'image' : 'text', bgTheme, expiresAt, now.toISOString());

    awardUserProgress(user.id, 5, 8, 'HóSztori közzététele');
    res.status(201).json({ id });
  });

  router.post('/stories/:id/view', (req, res: Response) => {
    db.prepare('UPDATE stories SET views_count = views_count + 1 WHERE id = ?').run(String(req.params.id));
    res.json({ ok: true });
  });

  // ==================== HÓKÉRDÉS (SZAVAZÁSOK) ====================
  router.get('/polls', optionalAuth, (req: AuthedRequest, res: Response) => {
    const viewerId = req.authUser?.id ?? '';
    const polls = db
      .prepare(
        `SELECT p.*, u.username AS author_username
         FROM polls p JOIN users u ON u.id = p.user_id
         WHERE u.is_banned = 0 ORDER BY p.created_at DESC LIMIT 40`
      )
      .all() as Record<string, unknown>[];

    const result = polls.map((p) => {
      const pollId = String(p.id);
      const options: string[] = JSON.parse(String(p.options_json || '[]'));
      const votes = db.prepare('SELECT option_index, user_id FROM poll_votes WHERE poll_id = ?').all(pollId) as {
        option_index: number;
        user_id: string;
      }[];
      const counts = options.map((_, idx) => votes.filter((v) => v.option_index === idx).length);
      const myVote = viewerId ? votes.find((v) => v.user_id === viewerId)?.option_index ?? null : null;

      return {
        id: pollId,
        authorUsername: String(p.author_username),
        question: String(p.question),
        options: options.map((label, idx) => ({ label, votes: counts[idx] })),
        totalVotes: votes.length,
        myVote,
        createdAt: String(p.created_at),
      };
    });

    res.json({ polls: result });
  });

  router.post('/polls', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const question = typeof req.body.question === 'string' ? req.body.question.trim().slice(0, 180) : '';
    const options: string[] = Array.isArray(req.body.options)
      ? req.body.options.map((o: unknown) => String(o).trim().slice(0, 80)).filter(Boolean)
      : [];

    if (!question || options.length < 2 || options.length > 5) {
      res.status(400).json({ error: 'Adj meg kérdést és legalább 2 (max. 5) válaszlehetőséget.' });
      return;
    }
    if (findBannedWordsInText(`${question} ${options.join(' ')}`).length > 0) {
      res.status(400).json({ error: 'A szavazás tiltott kifejezést tartalmaz.' });
      return;
    }

    const id = crypto.randomUUID();
    db.prepare('INSERT INTO polls (id, user_id, question, options_json, created_at) VALUES (?, ?, ?, ?, ?)').run(
      id,
      user.id,
      question,
      JSON.stringify(options),
      new Date().toISOString()
    );
    awardUserProgress(user.id, 5, 10, 'HóKérdés szavazás létrehozása');
    res.status(201).json({ id });
  });

  router.post('/polls/:id/vote', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const pollId = String(req.params.id);
    const optionIndex = Number(req.body.optionIndex);
    if (!Number.isInteger(optionIndex) || optionIndex < 0) {
      res.status(400).json({ error: 'Érvénytelen szavazati opció.' });
      return;
    }

    db.prepare(
      `INSERT INTO poll_votes (poll_id, user_id, option_index, created_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(poll_id, user_id) DO UPDATE SET option_index = excluded.option_index`
    ).run(pollId, user.id, optionIndex, new Date().toISOString());

    res.json({ ok: true });
  });

  // ==================== HÓPÁRBAJ (KIHÍVÁSOK) ====================
  router.get('/duels', optionalAuth, (req: AuthedRequest, res: Response) => {
    const viewerId = req.authUser?.id ?? '';
    const duels = db
      .prepare(
        `SELECT d.*, u.username AS creator_username
         FROM duels d JOIN users u ON u.id = d.creator_id
         ORDER BY d.created_at DESC LIMIT 30`
      )
      .all() as Record<string, unknown>[];

    const formatted = duels.map((d) => {
      const duelId = String(d.id);
      const entries = db
        .prepare(
          `SELECT e.*, u.username AS author_username
           FROM duel_entries e JOIN users u ON u.id = e.user_id
           WHERE e.duel_id = ? ORDER BY e.votes_count DESC, e.created_at ASC`
        )
        .all(duelId) as Record<string, unknown>[];
      const myVote = viewerId
        ? (db.prepare('SELECT entry_id FROM duel_votes WHERE duel_id = ? AND user_id = ?').get(duelId, viewerId) as
            | { entry_id: string }
            | undefined)?.entry_id ?? null
        : null;

      return {
        id: duelId,
        creatorUsername: String(d.creator_username),
        title: String(d.title),
        description: String(d.description),
        hashtag: String(d.hashtag),
        myVoteEntryId: myVote,
        entries: entries.map((e) => ({
          id: String(e.id),
          authorUsername: String(e.author_username),
          entryText: String(e.entry_text),
          votesCount: Number(e.votes_count ?? 0),
        })),
        createdAt: String(d.created_at),
      };
    });

    res.json({ duels: formatted });
  });

  router.post('/duels', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const title = typeof req.body.title === 'string' ? req.body.title.trim().slice(0, 80) : '';
    const description = typeof req.body.description === 'string' ? req.body.description.trim().slice(0, 240) : '';
    const hashtag = typeof req.body.hashtag === 'string' ? req.body.hashtag.trim().replace(/^#+/, '').slice(0, 30) : 'hópárbaj';

    if (title.length < 3) {
      res.status(400).json({ error: 'A kihívás címe legalább 3 karakter legyen.' });
      return;
    }
    if (findBannedWordsInText(`${title} ${description}`).length > 0) {
      res.status(400).json({ error: 'A kihívás tiltott kifejezést tartalmaz.' });
      return;
    }

    const id = crypto.randomUUID();
    db.prepare('INSERT INTO duels (id, creator_id, title, description, hashtag, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      id,
      user.id,
      title,
      description,
      hashtag || 'hópárbaj',
      new Date().toISOString()
    );
    awardUserProgress(user.id, 10, 15, 'HóPárbaj kihívás indítása');
    res.status(201).json({ id });
  });

  router.post('/duels/:id/entries', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const duelId = String(req.params.id);
    const entryText = typeof req.body.entryText === 'string' ? req.body.entryText.trim().slice(0, 200) : '';
    if (!entryText) {
      res.status(400).json({ error: 'Add meg a nevezésed leírását.' });
      return;
    }
    if (findBannedWordsInText(entryText).length > 0) {
      res.status(400).json({ error: 'A nevezés tiltott kifejezést tartalmaz.' });
      return;
    }
    const id = crypto.randomUUID();
    db.prepare('INSERT INTO duel_entries (id, duel_id, user_id, entry_text, votes_count, created_at) VALUES (?, ?, ?, ?, 0, ?)').run(
      id,
      duelId,
      user.id,
      entryText,
      new Date().toISOString()
    );
    awardUserProgress(user.id, 5, 10, 'HóPárbaj nevezés');
    res.status(201).json({ id });
  });

  router.post('/duels/:id/vote', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const duelId = String(req.params.id);
    const entryId = typeof req.body.entryId === 'string' ? req.body.entryId : '';
    if (!entryId) {
      res.status(400).json({ error: 'Válassz egy nevezést.' });
      return;
    }

    const prev = db.prepare('SELECT entry_id FROM duel_votes WHERE duel_id = ? AND user_id = ?').get(duelId, user.id) as
      | { entry_id: string }
      | undefined;

    if (prev) {
      db.prepare('UPDATE duel_entries SET votes_count = MAX(0, votes_count - 1) WHERE id = ?').run(prev.entry_id);
      db.prepare('UPDATE duel_votes SET entry_id = ? WHERE duel_id = ? AND user_id = ?').run(entryId, duelId, user.id);
    } else {
      db.prepare('INSERT INTO duel_votes (duel_id, entry_id, user_id) VALUES (?, ?, ?)').run(duelId, entryId, user.id);
    }
    db.prepare('UPDATE duel_entries SET votes_count = votes_count + 1 WHERE id = ?').run(entryId);
    res.json({ ok: true });
  });

  // ==================== HÓESEMÉNYEK ÉS HÓNAPTÁR ====================
  router.get('/events', optionalAuth, (req: AuthedRequest, res: Response) => {
    const viewerId = req.authUser?.id ?? '';
    const rows = db
      .prepare(
        `SELECT e.*, u.username AS creator_username,
          (SELECT COUNT(*) FROM event_rsvps er WHERE er.event_id = e.id) AS rsvp_count,
          EXISTS(SELECT 1 FROM event_rsvps er2 WHERE er2.event_id = e.id AND er2.user_id = ?) AS is_going
         FROM events e JOIN users u ON u.id = e.creator_id
         ORDER BY e.event_date ASC LIMIT 60`
      )
      .all(viewerId) as Record<string, unknown>[];

    res.json({
      events: rows.map((r) => ({
        id: String(r.id),
        creatorUsername: String(r.creator_username),
        title: String(r.title),
        description: String(r.description),
        eventDate: String(r.event_date),
        location: String(r.location),
        rsvpCount: Number(r.rsvp_count ?? 0),
        isGoing: Number(r.is_going ?? 0) === 1,
        createdAt: String(r.created_at),
      })),
    });
  });

  router.post('/events', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const title = typeof req.body.title === 'string' ? req.body.title.trim().slice(0, 100) : '';
    const description = typeof req.body.description === 'string' ? req.body.description.trim().slice(0, 300) : '';
    const eventDate = typeof req.body.eventDate === 'string' ? req.body.eventDate.trim() : '';
    const location = typeof req.body.location === 'string' ? req.body.location.trim().slice(0, 120) : '';

    if (!title || !eventDate || !location) {
      res.status(400).json({ error: 'Add meg az esemény címét, dátumát és helyszínét.' });
      return;
    }
    if (findBannedWordsInText(`${title} ${description} ${location}`).length > 0) {
      res.status(400).json({ error: 'Az esemény tiltott kifejezést tartalmaz.' });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO events (id, creator_id, title, description, event_date, location, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(id, user.id, title, description, eventDate, location, now);
    db.prepare('INSERT INTO event_rsvps (event_id, user_id, created_at) VALUES (?, ?, ?)').run(id, user.id, now);
    awardUserProgress(user.id, 10, 15, 'HóEsemény létrehozása');
    res.status(201).json({ id });
  });

  router.post('/events/:id/rsvp', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const eventId = String(req.params.id);
    const existing = db.prepare('SELECT 1 FROM event_rsvps WHERE event_id = ? AND user_id = ?').get(eventId, user.id);
    let going = false;
    if (existing) {
      db.prepare('DELETE FROM event_rsvps WHERE event_id = ? AND user_id = ?').run(eventId, user.id);
    } else {
      db.prepare('INSERT INTO event_rsvps (event_id, user_id, created_at) VALUES (?, ?, ?)').run(
        eventId,
        user.id,
        new Date().toISOString()
      );
      going = true;
    }
    const rsvpCount = (
      db.prepare('SELECT COUNT(*) as c FROM event_rsvps WHERE event_id = ?').get(eventId) as { c: number }
    ).c;
    res.json({ going, rsvpCount });
  });

  // ==================== HÓBARÁT (BARÁTOK) ====================
  router.get('/friends', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const rows = db
      .prepare(
        `SELECT f.id, f.requester_id, f.addressee_id, f.status, f.created_at,
          u.id AS other_id, u.username AS other_username, u.avatar_url AS other_avatar, u.equipped_frame AS other_frame
         FROM friendships f
         JOIN users u ON u.id = (CASE WHEN f.requester_id = ? THEN f.addressee_id ELSE f.requester_id END)
         WHERE (f.requester_id = ? OR f.addressee_id = ?) AND u.is_banned = 0
         ORDER BY f.created_at DESC`
      )
      .all(user.id, user.id, user.id) as Record<string, unknown>[];

    res.json({
      friendships: rows.map((r) => ({
        id: String(r.id),
        status: String(r.status),
        direction: String(r.requester_id) === user.id ? 'outgoing' : 'incoming',
        friendId: String(r.other_id),
        friendUsername: String(r.other_username),
        friendAvatar: String(r.other_avatar ?? ''),
        friendFrame: String(r.other_frame ?? 'none'),
        createdAt: String(r.created_at),
      })),
    });
  });

  router.post('/friends/request/:targetId', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const targetId = String(req.params.targetId);
    if (targetId === user.id) {
      res.status(400).json({ error: 'Saját magadnak nem küldhetsz barátkérelmet.' });
      return;
    }

    const blocked = db
      .prepare('SELECT 1 FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?) LIMIT 1')
      .get(user.id, targetId, targetId, user.id);
    if (blocked) {
      res.status(403).json({ error: 'Letiltott felhasználónak nem küldhetsz barátkérelmet.' });
      return;
    }

    const targetUser = db
      .prepare('SELECT id, who_can_friend, is_banned FROM users WHERE id = ?')
      .get(targetId) as { id: string; who_can_friend: string; is_banned: number } | undefined;
    if (!targetUser || targetUser.is_banned === 1) {
      res.status(404).json({ error: 'A felhasználó nem található.' });
      return;
    }

    if (targetUser.who_can_friend === 'nobody') {
      res.status(403).json({ error: 'Ez a felhasználó az adatvédelmi beállításai alapján nem fogad barátkérelmeket.' });
      return;
    }
    if (targetUser.who_can_friend === 'mutual_friends') {
      const myFriends = new Set(
        (
          db
            .prepare("SELECT requester_id, addressee_id FROM friendships WHERE status = 'accepted' AND (requester_id = ? OR addressee_id = ?)")
            .all(user.id, user.id) as { requester_id: string; addressee_id: string }[]
        ).map((r) => (r.requester_id === user.id ? r.addressee_id : r.requester_id))
      );
      const targetFriends = (
        db
          .prepare("SELECT requester_id, addressee_id FROM friendships WHERE status = 'accepted' AND (requester_id = ? OR addressee_id = ?)")
          .all(targetId, targetId) as { requester_id: string; addressee_id: string }[]
      ).map((r) => (r.requester_id === targetId ? r.addressee_id : r.requester_id));
      if (!targetFriends.some((fid) => myFriends.has(fid))) {
        res.status(403).json({ error: 'Ez a felhasználó csak közös barátoktól fogad barátkérelmet.' });
        return;
      }
    }

    const existing = db
      .prepare(
        'SELECT id, status FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)'
      )
      .get(user.id, targetId, targetId, user.id) as { id: string; status: string } | undefined;

    if (existing) {
      res.status(409).json({ error: 'Már létezik baráti kapcsolat vagy függőben lévő kérelem.' });
      return;
    }

    const id = crypto.randomUUID();
    db.prepare('INSERT INTO friendships (id, requester_id, addressee_id, status, created_at) VALUES (?, ?, ?, ?, ?)').run(
      id,
      user.id,
      targetId,
      'pending',
      new Date().toISOString()
    );
    createNotification(targetId, user.id, 'follow', user.id, `${user.username} HóBarát jelölést küldött neked!`);
    res.status(201).json({ id, status: 'pending' });
  });

  router.post('/friends/:id/respond', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const reqId = String(req.params.id);
    const accept = Boolean(req.body.accept);

    const row = db.prepare('SELECT * FROM friendships WHERE id = ?').get(reqId) as
      | { id: string; requester_id: string; addressee_id: string; status: string }
      | undefined;

    if (!row) {
      res.status(404).json({ error: 'A barátkérelem nem található.' });
      return;
    }

    if (!accept) {
      if (row.requester_id === user.id || row.addressee_id === user.id) {
        db.prepare('DELETE FROM friendships WHERE id = ?').run(reqId);
      }
      res.json({ ok: true, status: 'removed' });
      return;
    }

    if (row.addressee_id !== user.id) {
      res.status(403).json({ error: 'Csak a címzett fogadhatja el a barátkérelmet.' });
      return;
    }

    db.prepare("UPDATE friendships SET status = 'accepted' WHERE id = ?").run(reqId);
    awardUserProgress(user.id, 5, 10, 'Új HóBarát kapcsolat');
    awardUserProgress(row.requester_id, 5, 10, 'Új HóBarát kapcsolat');
    createNotification(row.requester_id, user.id, 'follow', user.id, `${user.username} elfogadta a HóBarát jelölésed!`);
    res.json({ ok: true, status: 'accepted' });
  });

  // ==================== HÓKARÁCSONYFA (KÖZÖS DÍSZÍTÉS) ====================
  router.get('/tree/ornaments', (_req, res: Response) => {
    const rows = db
      .prepare(
        `SELECT t.*, u.username AS author_username
         FROM tree_ornaments t JOIN users u ON u.id = t.user_id
         WHERE u.is_banned = 0 ORDER BY t.created_at DESC LIMIT 120`
      )
      .all() as Record<string, unknown>[];

    res.json({
      ornaments: rows.map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        authorUsername: String(r.author_username),
        kind: String(r.kind),
        color: String(r.color),
        message: String(r.message ?? ''),
        posX: Number(r.pos_x),
        posY: Number(r.pos_y),
        createdAt: String(r.created_at),
      })),
    });
  });

  router.post('/tree/ornaments', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const kind = typeof req.body.kind === 'string' ? req.body.kind.slice(0, 24) : 'gömb';
    const color = typeof req.body.color === 'string' ? req.body.color.slice(0, 24) : '#38BDF8';
    const message = typeof req.body.message === 'string' ? req.body.message.trim().slice(0, 120) : '';
    const posX = Math.max(18, Math.min(82, Number(req.body.posX ?? 50)));
    const posY = Math.max(16, Math.min(84, Number(req.body.posY ?? 55)));

    if (findBannedWordsInText(message).length > 0) {
      res.status(400).json({ error: 'A dísz üzenete tiltott kifejezést tartalmaz.' });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO tree_ornaments (id, user_id, kind, color, message, pos_x, pos_y, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, user.id, kind, color, message, posX, posY, now);

    awardUserProgress(user.id, 10, 15, 'HóKarácsonyfa díszítése');
    grantBadgeIfNew(user.id, 'tree_decorator');

    res.status(201).json({
      ornament: {
        id,
        userId: user.id,
        authorUsername: user.username,
        kind,
        color,
        message,
        posX,
        posY,
        createdAt: now,
      },
    });
  });

  router.delete('/tree/ornaments/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const id = String(req.params.id);
    const row = db.prepare('SELECT user_id FROM tree_ornaments WHERE id = ?').get(id) as { user_id: string } | undefined;
    if (!row) {
      res.status(404).json({ error: 'A dísz nem található.' });
      return;
    }
    if (row.user_id !== user.id && !(['owner', 'admin', 'moderator'].includes(user.role) && req.adminElevated)) {
      res.status(403).json({ error: 'Csak a saját díszedet veheted le.' });
      return;
    }
    db.prepare('DELETE FROM tree_ornaments WHERE id = ?').run(id);
    res.json({ ok: true });
  });

  // ==================== HÓCSATA (TÉLI HÓGOLYÓ-CSAPATJÁTÉK) ====================
  router.get('/community/snowbattle', optionalAuth, (req: AuthedRequest, res: Response) => {
    const viewerId = req.authUser?.id ?? '';
    const teamRows = db
      .prepare('SELECT team, COALESCE(SUM(score), 0) AS total_score, COUNT(*) AS members FROM snow_battle_players GROUP BY team')
      .all() as { team: string; total_score: number; members: number }[];

    const teamsMap = new Map(teamRows.map((t) => [t.team, t]));
    const frost = teamsMap.get('Jegesek') ?? { total_score: 0, members: 0 };
    const snow = teamsMap.get('Hópihék') ?? { total_score: 0, members: 0 };

    const topPlayers = db
      .prepare(
        `SELECT s.*, u.username, u.avatar_url, u.role
         FROM snow_battle_players s JOIN users u ON u.id = s.user_id
         WHERE u.is_banned = 0 ORDER BY s.score DESC LIMIT 15`
      )
      .all() as Record<string, unknown>[];

    const me = viewerId
      ? (db.prepare('SELECT * FROM snow_battle_players WHERE user_id = ?').get(viewerId) as Record<string, unknown> | undefined)
      : undefined;

    res.json({
      teams: [
        { name: 'Jegesek', totalScore: Number(frost.total_score), members: Number(frost.members) },
        { name: 'Hópihék', totalScore: Number(snow.total_score), members: Number(snow.members) },
      ],
      topPlayers: topPlayers.map((p) => ({
        userId: String(p.user_id),
        username: String(p.username),
        avatarUrl: String(p.avatar_url ?? ''),
        role: String(p.role),
        team: String(p.team),
        score: Number(p.score),
        throwsCount: Number(p.throws_count),
      })),
      myPlayer: me
        ? {
            team: String(me.team),
            score: Number(me.score),
            throwsCount: Number(me.throws_count),
          }
        : null,
    });
  });

  router.post('/community/snowbattle/join', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const team = req.body.team === 'Hópihék' ? 'Hópihék' : 'Jegesek';
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO snow_battle_players (user_id, team, score, throws_count, joined_at) VALUES (?, ?, 0, 0, ?)
       ON CONFLICT(user_id) DO UPDATE SET team = excluded.team`
    ).run(user.id, team, now);
    res.json({ ok: true, team });
  });

  router.post('/community/snowbattle/throw', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const player = db.prepare('SELECT * FROM snow_battle_players WHERE user_id = ?').get(user.id) as
      | { team: string; score: number; throws_count: number; last_throw_at: string | null }
      | undefined;

    if (!player) {
      res.status(400).json({ error: 'Előbb válassz csapatot (Jegesek vagy Hópihék)!' });
      return;
    }

    if (player.last_throw_at && Date.now() - new Date(player.last_throw_at).getTime() < 5000) {
      res.status(429).json({ error: 'Tölts új hógolyót! Várj 5 másodpercet a következő dobásig.' });
      return;
    }

    const power = crypto.randomInt(8, 26);
    const now = new Date().toISOString();
    db.prepare(
      'UPDATE snow_battle_players SET score = score + ?, throws_count = throws_count + 1, last_throw_at = ? WHERE user_id = ?'
    ).run(power, now, user.id);

    awardUserProgress(user.id, 2, 4, `Hócsata hógolyó-dobás (${player.team})`);
    res.json({ ok: true, pointsScored: power, newScore: player.score + power });
  });

  // ==================== HETI BAJNOKSÁG ====================
  router.get('/community/championship', (_req, res: Response) => {
    const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const rows = db
      .prepare(
        `SELECT u.id, u.username, u.avatar_url, u.role, u.equipped_frame, u.hopoints,
          (SELECT COUNT(*) FROM videos v WHERE v.user_id = u.id AND v.is_removed = 0 AND v.created_at >= ?) AS weekly_videos,
          (SELECT COUNT(*) FROM video_likes vl JOIN videos v ON v.id = vl.video_id WHERE v.user_id = u.id AND vl.created_at >= ?) AS weekly_likes,
          (SELECT COUNT(*) FROM comments c WHERE c.user_id = u.id AND c.is_deleted = 0 AND c.created_at >= ?) AS weekly_comments,
          COALESCE((SELECT score FROM snow_battle_players s WHERE s.user_id = u.id), 0) AS battle_score
         FROM users u
         WHERE u.is_banned = 0
         ORDER BY (weekly_videos * 25 + weekly_likes * 6 + weekly_comments * 3 + battle_score) DESC, u.hopoints DESC
         LIMIT 20`
      )
      .all(weekAgo, weekAgo, weekAgo) as Record<string, unknown>[];

    res.json({
      weekStartedAt: weekAgo,
      standings: rows.map((r, idx) => {
        const weeklyVideos = Number(r.weekly_videos ?? 0);
        const weeklyLikes = Number(r.weekly_likes ?? 0);
        const weeklyComments = Number(r.weekly_comments ?? 0);
        const battleScore = Number(r.battle_score ?? 0);
        const championshipScore = weeklyVideos * 25 + weeklyLikes * 6 + weeklyComments * 3 + battleScore;
        return {
          position: idx + 1,
          userId: String(r.id),
          username: String(r.username),
          avatarUrl: String(r.avatar_url ?? ''),
          role: String(r.role),
          equippedFrame: String(r.equipped_frame ?? 'none'),
          weeklyVideos,
          weeklyLikes,
          weeklyComments,
          battleScore,
          championshipScore,
        };
      }),
    });
  });

  // ==================== HÓNAP VIDEÓSA ====================
  router.get('/community/creator-of-month', (_req, res: Response) => {
    const featuredIdRow = db.prepare("SELECT value FROM app_settings WHERE key = 'monthly_featured_user_id'").get() as
      | { value: string }
      | undefined;
    const featuredId = featuredIdRow?.value?.trim() ?? '';
    const monthAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

    let winner = featuredId
      ? (db
          .prepare(
            `SELECT u.id, u.username, u.avatar_url, u.bio, u.role, u.equipped_frame, u.hopoints,
              (SELECT COUNT(*) FROM videos v WHERE v.user_id = u.id AND v.is_removed = 0) AS videos_count,
              (SELECT COALESCE(SUM(v.views_count), 0) FROM videos v WHERE v.user_id = u.id AND v.is_removed = 0) AS total_views,
              (SELECT COUNT(*) FROM video_likes vl JOIN videos v ON v.id = vl.video_id WHERE v.user_id = u.id) AS total_likes,
              (SELECT COUNT(*) FROM follows f WHERE f.following_id = u.id) AS followers_count
             FROM users u WHERE u.id = ? AND u.is_banned = 0`
          )
          .get(featuredId) as Record<string, unknown> | undefined)
      : undefined;

    if (!winner) {
      winner = db
        .prepare(
          `SELECT u.id, u.username, u.avatar_url, u.bio, u.role, u.equipped_frame, u.hopoints,
            (SELECT COUNT(*) FROM videos v WHERE v.user_id = u.id AND v.is_removed = 0 AND v.created_at >= ?) AS videos_count,
            (SELECT COALESCE(SUM(v.views_count), 0) FROM videos v WHERE v.user_id = u.id AND v.is_removed = 0) AS total_views,
            (SELECT COUNT(*) FROM video_likes vl JOIN videos v ON v.id = vl.video_id WHERE v.user_id = u.id) AS total_likes,
            (SELECT COUNT(*) FROM follows f WHERE f.following_id = u.id) AS followers_count
           FROM users u WHERE u.is_banned = 0
           ORDER BY (total_likes * 5 + total_views + videos_count * 20) DESC, u.hopoints DESC LIMIT 1`
        )
        .get(monthAgo) as Record<string, unknown> | undefined;
    }

    const topVideos = winner
      ? (db
          .prepare(
            `SELECT id, description, thumbnail_url, video_url, views_count, created_at
             FROM videos WHERE user_id = ? AND is_removed = 0 ORDER BY views_count DESC LIMIT 4`
          )
          .all(String(winner.id)) as Record<string, unknown>[])
      : [];

    res.json({
      creator: winner
        ? {
            id: String(winner.id),
            username: String(winner.username),
            avatarUrl: String(winner.avatar_url ?? ''),
            bio: String(winner.bio ?? ''),
            role: String(winner.role),
            equippedFrame: String(winner.equipped_frame ?? 'none'),
            hopoints: Number(winner.hopoints ?? 0),
            videosCount: Number(winner.videos_count ?? 0),
            totalViews: Number(winner.total_views ?? 0),
            totalLikes: Number(winner.total_likes ?? 0),
            followersCount: Number(winner.followers_count ?? 0),
            isOwnerPicked: Boolean(featuredId),
          }
        : null,
      topVideos: topVideos.map((v) => ({
        id: String(v.id),
        description: String(v.description ?? ''),
        thumbnailUrl: String(v.thumbnail_url ?? ''),
        videoUrl: String(v.video_url),
        viewsCount: Number(v.views_count ?? 0),
        createdAt: String(v.created_at),
      })),
    });
  });

  // ==================== VIP KLUB ====================
  function hasVipAccess(user: { id: string; role: string; hopoints: number }): boolean {
    if (user.role === 'owner' || user.role === 'admin') return true;
    if (user.hopoints >= 180) return true; // Level 3+
    const pass = db.prepare("SELECT 1 FROM user_inventory WHERE user_id = ? AND item_id = 'vip_pass'").get(user.id);
    if (pass) return true;
    const vipBadge = db.prepare("SELECT 1 FROM user_badges WHERE user_id = ? AND badge_id = 'vip_winter'").get(user.id);
    if (vipBadge) return true;
    const customVip = db
      .prepare("SELECT 1 FROM user_custom_badges WHERE user_id = ? AND badge_id = 'vip_winter'")
      .get(user.id);
    return Boolean(customVip);
  }

  router.get('/community/vip', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const allowed = hasVipAccess(user);
    if (!allowed) {
      res.json({
        hasAccess: false,
        requirementText: 'A VIP klubhoz 3. szint (180 HóPont), VIP Téli Tag jelvény vagy a HóCoin-üzletben kapható VIP Belépő szükséges.',
        posts: [],
      });
      return;
    }

    const rows = db
      .prepare(
        `SELECT vp.*, u.username, u.avatar_url, u.role, u.equipped_frame
         FROM vip_posts vp JOIN users u ON u.id = vp.user_id
         WHERE u.is_banned = 0 ORDER BY vp.created_at DESC LIMIT 60`
      )
      .all() as Record<string, unknown>[];

    res.json({
      hasAccess: true,
      posts: rows.map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        username: String(r.username),
        avatarUrl: String(r.avatar_url ?? ''),
        role: String(r.role),
        equippedFrame: String(r.equipped_frame ?? 'none'),
        content: String(r.content),
        createdAt: String(r.created_at),
      })),
    });
  });

  router.post('/community/vip', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    if (!hasVipAccess(user)) {
      res.status(403).json({ error: 'VIP tagság szükséges a VIP klubba való íráshoz.' });
      return;
    }
    const content = typeof req.body.content === 'string' ? req.body.content.trim().slice(0, 500) : '';
    if (!content) {
      res.status(400).json({ error: 'Írj egy VIP bejegyzést.' });
      return;
    }
    if (findBannedWordsInText(content).length > 0) {
      res.status(400).json({ error: 'A bejegyzés tiltott kifejezést tartalmaz.' });
      return;
    }
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare('INSERT INTO vip_posts (id, user_id, content, created_at) VALUES (?, ?, ?, ?)').run(id, user.id, content, now);
    awardUserProgress(user.id, 5, 10, 'VIP klub bejegyzés');
    res.status(201).json({ id });
  });

  // ==================== KIHÍVÁSGENERÁTOR ====================
  router.get('/community/challenge-generator', (_req, res: Response) => {
    const ideas = [
      {
        category: 'Téli Kreatív',
        title: '15 másodperces hóesés átváltozás',
        prompt: 'Vegyél fel egy klippet bent meleg pulcsiban, majd egy vágással ugorj át a havas szabadba téli sapkában!',
        hashtag: 'hóátváltozás',
        rewardHint: '25 HóPont + 15 HóCoin feltöltéskor',
      },
      {
        category: 'Ünnepi Konyha',
        title: 'Forró csoki vagy mézeskalács kihívás',
        prompt: 'Mutasd meg 30 másodpercben a kedvenc téli italod vagy süteményed elkészítését gyorsított vágással!',
        hashtag: 'télirecept',
        rewardHint: 'Kiemelési esély a Heti bajnokságban',
      },
      {
        category: 'Közösségi Duett',
        title: 'Reagálj egy másik alkotó téli videójára',
        prompt: 'Válassz egy kommentet vagy videót a főoldalon, és készíts rá kreatív videóválaszt!',
        hashtag: 'hóválasz',
        rewardHint: 'Extra közösségi aktivitás',
      },
      {
        category: 'Téli Sport & Séta',
        title: 'Aranyóra a fagyos városban vagy erdőben',
        prompt: 'Rögzíts 3 hangulatos téli snittet zenei aláfestéssel a környékedről.',
        hashtag: 'télitáj',
        rewardHint: 'HóTérkép ajánláshoz is felhasználható',
      },
      {
        category: 'Zene & Tánc',
        title: 'Téli táncmozdulat sálban',
        prompt: 'Találj ki egy rövid, 10 másodperces táncot vagy kézmozdulatot egy ünnepi dallamra.',
        hashtag: 'hótánc',
        rewardHint: 'Ideális közös projekthez',
      },
      {
        category: 'Játékos',
        title: 'Hógolyó célbadobás trükkfelvétel',
        prompt: 'Próbálj eltalálni egy ártalmatlan céltárgyat (pl. hóember orra vagy vödör) minél látványosabb szögből!',
        hashtag: 'hócsata',
        rewardHint: 'Csatlakozz a Hócsata csapathoz is!',
      },
    ];
    res.json({ ideas });
  });

  // ==================== HÓFESZTIVÁL ====================
  const FESTIVAL_ACTIVITIES = [
    {
      key: 'fest_tree',
      title: 'Karácsonyfa Fénygyújtás',
      description: 'Látogasd meg a HóKarácsonyfát és ünnepelj a közösséggel.',
      coins: 15,
      points: 20,
    },
    {
      key: 'fest_lantern',
      title: 'Jéglámpás Felvonulás',
      description: 'Gyújts virtuális lámpást a téli fesztivál főterén.',
      coins: 15,
      points: 20,
    },
    {
      key: 'fest_concert',
      title: 'Északi Fény Koncert',
      description: 'Vegyél részt az ünnepi zenei esten és szerezz fesztiválpontokat.',
      coins: 20,
      points: 25,
    },
    {
      key: 'fest_ice_sculpture',
      title: 'Jégszobrász Műhely',
      description: 'Jelentkezz be a jégszobrász sátorba az extra téli ajándékért.',
      coins: 20,
      points: 30,
    },
  ];

  router.get('/community/festival', optionalAuth, (req: AuthedRequest, res: Response) => {
    const viewerId = req.authUser?.id ?? '';
    const titleRow = db.prepare("SELECT value FROM app_settings WHERE key = 'snow_event_title'").get() as
      | { value: string }
      | undefined;
    const untilRow = db.prepare("SELECT value FROM app_settings WHERE key = 'snow_event_until'").get() as
      | { value: string }
      | undefined;

    const myCheckins = viewerId
      ? (db.prepare('SELECT activity_key FROM festival_checkins WHERE user_id = ?').all(viewerId) as {
          activity_key: string;
        }[]).map((c) => c.activity_key)
      : [];

    const activities = FESTIVAL_ACTIVITIES.map((a) => {
      const totalParticipants = (
        db.prepare('SELECT COUNT(*) as c FROM festival_checkins WHERE activity_key = ?').get(a.key) as { c: number }
      ).c;
      return {
        ...a,
        totalParticipants,
        checkedIn: myCheckins.includes(a.key),
      };
    });

    res.json({
      eventTitle: titleRow?.value || 'Téli Hófesztivál',
      eventUntil: untilRow?.value || '',
      activities,
    });
  });

  router.post('/community/festival/checkin', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const activityKey = typeof req.body.activityKey === 'string' ? req.body.activityKey : '';
    const act = FESTIVAL_ACTIVITIES.find((a) => a.key === activityKey);
    if (!act) {
      res.status(404).json({ error: 'A fesztiválprogram nem található.' });
      return;
    }

    const exists = db
      .prepare('SELECT 1 FROM festival_checkins WHERE user_id = ? AND activity_key = ?')
      .get(user.id, activityKey);
    if (exists) {
      res.status(409).json({ error: 'Ezen a fesztiválprogramon már részt vettél!' });
      return;
    }

    db.prepare('INSERT INTO festival_checkins (user_id, activity_key, created_at) VALUES (?, ?, ?)').run(
      user.id,
      activityKey,
      new Date().toISOString()
    );
    awardUserProgress(user.id, act.coins, act.points, `Hófesztivál: ${act.title}`);
    res.json({ ok: true, coinsAwarded: act.coins, pointsAwarded: act.points });
  });

  // ==================== KÖZÖS VIDEÓK (KOLLABORÁCIÓK) ====================
  router.get('/community/collabs', optionalAuth, (req: AuthedRequest, res: Response) => {
    const viewerId = req.authUser?.id ?? '';
    const rows = db
      .prepare(
        `SELECT cv.*, u.username AS creator_username, u.avatar_url AS creator_avatar,
          (SELECT COUNT(*) FROM collab_participants cp WHERE cp.collab_id = cv.id) AS participants_count,
          EXISTS(SELECT 1 FROM collab_participants cp2 WHERE cp2.collab_id = cv.id AND cp2.user_id = ?) AS is_joined
         FROM collab_videos cv JOIN users u ON u.id = cv.creator_id
         WHERE u.is_banned = 0 ORDER BY cv.created_at DESC LIMIT 40`
      )
      .all(viewerId) as Record<string, unknown>[];

    const collabs = rows.map((r) => {
      const collabId = String(r.id);
      const participants = db
        .prepare(
          `SELECT u.id, u.username, u.avatar_url, cp.role_note
           FROM collab_participants cp JOIN users u ON u.id = cp.user_id
           WHERE cp.collab_id = ? ORDER BY cp.joined_at ASC`
        )
        .all(collabId) as Record<string, unknown>[];

      return {
        id: collabId,
        creatorId: String(r.creator_id),
        creatorUsername: String(r.creator_username),
        creatorAvatar: String(r.creator_avatar ?? ''),
        title: String(r.title),
        description: String(r.description),
        status: String(r.status),
        participantsCount: Number(r.participants_count ?? 1),
        isJoined: Number(r.is_joined ?? 0) === 1,
        participants: participants.map((p) => ({
          id: String(p.id),
          username: String(p.username),
          avatarUrl: String(p.avatar_url ?? ''),
          roleNote: String(p.role_note ?? ''),
        })),
        createdAt: String(r.created_at),
      };
    });

    res.json({ collabs });
  });

  router.post('/community/collabs', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const title = typeof req.body.title === 'string' ? req.body.title.trim().slice(0, 90) : '';
    const description = typeof req.body.description === 'string' ? req.body.description.trim().slice(0, 280) : '';
    if (title.length < 3 || description.length < 8) {
      res.status(400).json({ error: 'Adj meg címet és leírást a közös videóprojektnek.' });
      return;
    }
    if (findBannedWordsInText(`${title} ${description}`).length > 0) {
      res.status(400).json({ error: 'A projekt adatai tiltott kifejezést tartalmaznak.' });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare('INSERT INTO collab_videos (id, creator_id, title, description, status, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      id,
      user.id,
      title,
      description,
      'nyitott',
      now
    );
    db.prepare('INSERT INTO collab_participants (collab_id, user_id, role_note, joined_at) VALUES (?, ?, ?, ?)').run(
      id,
      user.id,
      'Projektvezető',
      now
    );
    awardUserProgress(user.id, 10, 15, 'Közös videóprojekt indítása');
    res.status(201).json({ id });
  });

  router.post('/community/collabs/:id/join', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const collabId = String(req.params.id);
    const roleNote = typeof req.body.roleNote === 'string' ? req.body.roleNote.trim().slice(0, 60) : 'Alkotótárs';
    const existing = db
      .prepare('SELECT 1 FROM collab_participants WHERE collab_id = ? AND user_id = ?')
      .get(collabId, user.id);

    let joined = false;
    if (existing) {
      db.prepare('DELETE FROM collab_participants WHERE collab_id = ? AND user_id = ?').run(collabId, user.id);
    } else {
      db.prepare('INSERT INTO collab_participants (collab_id, user_id, role_note, joined_at) VALUES (?, ?, ?, ?)').run(
        collabId,
        user.id,
        roleNote || 'Alkotótárs',
        new Date().toISOString()
      );
      joined = true;
      awardUserProgress(user.id, 5, 10, 'Csatlakozás közös videóprojekthez');
    }
    res.json({ ok: true, joined });
  });

  // ==================== RAJONGÓI KLUBOK ====================
  router.get('/community/fanclubs', optionalAuth, (req: AuthedRequest, res: Response) => {
    const viewerId = req.authUser?.id ?? '';
    const rows = db
      .prepare(
        `SELECT fc.*, u.username AS creator_username, u.avatar_url AS creator_avatar,
          (SELECT COUNT(*) FROM fan_club_members fcm WHERE fcm.fan_club_id = fc.id) AS members_count,
          EXISTS(SELECT 1 FROM fan_club_members fcm2 WHERE fcm2.fan_club_id = fc.id AND fcm2.user_id = ?) AS is_member
         FROM fan_clubs fc JOIN users u ON u.id = fc.creator_id
         WHERE u.is_banned = 0 ORDER BY members_count DESC, fc.created_at DESC LIMIT 40`
      )
      .all(viewerId) as Record<string, unknown>[];

    res.json({
      fanClubs: rows.map((r) => ({
        id: String(r.id),
        creatorId: String(r.creator_id),
        creatorUsername: String(r.creator_username),
        creatorAvatar: String(r.creator_avatar ?? ''),
        name: String(r.name),
        description: String(r.description),
        membersCount: Number(r.members_count ?? 1),
        isMember: Number(r.is_member ?? 0) === 1,
        createdAt: String(r.created_at),
      })),
    });
  });

  router.post('/community/fanclubs', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const name = typeof req.body.name === 'string' ? req.body.name.trim().slice(0, 70) : '';
    const description = typeof req.body.description === 'string' ? req.body.description.trim().slice(0, 220) : '';
    if (name.length < 3) {
      res.status(400).json({ error: 'A rajongói klub neve legalább 3 karakter legyen.' });
      return;
    }
    if (findBannedWordsInText(`${name} ${description}`).length > 0) {
      res.status(400).json({ error: 'A klub adatai tiltott kifejezést tartalmaznak.' });
      return;
    }

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare('INSERT INTO fan_clubs (id, creator_id, name, description, created_at) VALUES (?, ?, ?, ?, ?)').run(
      id,
      user.id,
      name,
      description,
      now
    );
    db.prepare('INSERT INTO fan_club_members (fan_club_id, user_id, joined_at) VALUES (?, ?, ?)').run(id, user.id, now);
    awardUserProgress(user.id, 10, 15, 'Rajongói klub alapítása');
    res.status(201).json({ id });
  });

  router.post('/community/fanclubs/:id/join', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const id = String(req.params.id);
    const exists = db.prepare('SELECT 1 FROM fan_club_members WHERE fan_club_id = ? AND user_id = ?').get(id, user.id);
    let joined = false;
    if (exists) {
      db.prepare('DELETE FROM fan_club_members WHERE fan_club_id = ? AND user_id = ?').run(id, user.id);
    } else {
      db.prepare('INSERT INTO fan_club_members (fan_club_id, user_id, joined_at) VALUES (?, ?, ?)').run(
        id,
        user.id,
        new Date().toISOString()
      );
      joined = true;
    }
    res.json({ ok: true, joined });
  });

  router.get('/community/fanclubs/:id/messages', optionalAuth, (req: AuthedRequest, res: Response) => {
    const clubId = String(req.params.id);
    const rows = db
      .prepare(
        `SELECT m.*, u.username, u.avatar_url, u.role
         FROM fan_club_messages m JOIN users u ON u.id = m.user_id
         WHERE m.fan_club_id = ? AND u.is_banned = 0 ORDER BY m.created_at DESC LIMIT 40`
      )
      .all(clubId) as Record<string, unknown>[];

    res.json({
      messages: rows.map((r) => ({
        id: String(r.id),
        userId: String(r.user_id),
        username: String(r.username),
        avatarUrl: String(r.avatar_url ?? ''),
        role: String(r.role),
        message: String(r.message),
        createdAt: String(r.created_at),
      })),
    });
  });

  router.post('/community/fanclubs/:id/messages', requireAuth, (req: AuthedRequest, res: Response) => {
    const user = req.authUser!;
    const clubId = String(req.params.id);
    const message = typeof req.body.message === 'string' ? req.body.message.trim().slice(0, 300) : '';
    if (!message) {
      res.status(400).json({ error: 'Írj egy üzenetet a rajongói klub falára.' });
      return;
    }
    if (findBannedWordsInText(message).length > 0) {
      res.status(400).json({ error: 'Az üzenet tiltott kifejezést tartalmaz.' });
      return;
    }
    const id = crypto.randomUUID();
    db.prepare('INSERT INTO fan_club_messages (id, fan_club_id, user_id, message, created_at) VALUES (?, ?, ?, ?, ?)').run(
      id,
      clubId,
      user.id,
      message,
      new Date().toISOString()
    );
    awardUserProgress(user.id, 2, 5, 'Rajongói klub üzenet');
    res.status(201).json({ id });
  });

  return router;
}

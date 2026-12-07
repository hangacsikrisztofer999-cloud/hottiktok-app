import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { db } from '../db.ts';
import {
  requireAuth,
  requireOwner,
  isStaffRole,
  logAdminAction,
  optionalAuth,
  type AuthedRequest,
} from '../security.ts';
import { Router } from 'express';

if (process.env.NODE_ENV !== 'production') {
  console.log('[contestRoutes] route module loaded (dev check)');
}

export function createContestRouter() {
  const router = Router();

  function requireOwnerOrStaff(req: Request, res: Response, next: NextFunction) {
    const auth = (req as AuthedRequest).authUser;
    if (!auth || (auth.role !== 'owner' && !isStaffRole(auth.role))) {
      return res.status(403).json({ error: 'Tulajdonosi vagy moderátori jogosultság szükséges.' });
    }
    next();
  }

  router.get('/contests', optionalAuth, (req: Request, res: Response) => {
    const auth = (req as AuthedRequest).authUser;
    const contests = db.prepare('SELECT * FROM contests WHERE status != ? ORDER BY start_time ASC').all() as Array<Record<string, unknown>>;
    const enrolled = db.prepare('SELECT * FROM contest_enrollments WHERE contest_id IN (SELECT id FROM contests) AND user_id = ?').all(auth?.id ?? 'anonymous') as Array<Record<string, unknown>>;
    const result: Array<Record<string, unknown>> = [];
    for (const c of contests) {
      const already = enrolled.some((e) => String(e.contest_id) === String(c.id));
      result.push({ ...c, enrolled: already });
    }
    res.json(result);
  });

  router.post('/contests/enroll', requireAuth, (req: Request, res: Response) => {
    const auth = (req as AuthedRequest).authUser;
    const body = (req as unknown as { body: { contestId: string } }).body;
    const contestId = body?.contestId as string | undefined;
    if (!contestId) return res.status(400).json({ error: 'Hiányzó versenyazonosító.' });
    const contest = db.prepare('SELECT * FROM contests WHERE id = ?').get(contestId);
    if (!contest) return res.status(404).json({ error: 'Verseny nem található.' });
    if (auth?.id) {
      const enrolled = db.prepare('SELECT * FROM contest_enrollments WHERE contest_id = ? AND user_id = ?').get(contestId, auth.id);
      if (enrolled) return res.status(409).json({ error: 'Már jelentkezett ehhez a versenyhez.' });
    }
    db.prepare('INSERT INTO contest_enrollments (id, contest_id, user_id, enrolled_at) VALUES (?, ?, ?, ?)').run(
      crypto.randomUUID(),
      contestId,
      auth?.id as string,
      new Date().toISOString(),
    );
    logAdminAction(auth as { id: string; username: string; role: string }, 'CONTEST_ENROLL', 'contest', contestId, `Felhasználó: ${auth?.username}`);
    res.json({ ok: true, message: 'Sikeres jelentkezés.' });
  });

  router.post('/contests/create', requireOwner, (req: Request, res: Response) => {
    const auth = (req as AuthedRequest).authUser;
    const body = (req as unknown as { body: Record<string, unknown> }).body;
    const title = body?.title as string | undefined;
    const description = body?.description as string | undefined;
    const category = body?.category as string | undefined;
    const enrollmentStart = body?.enrollment_start as string | undefined;
    const enrollmentDeadline = body?.enrollment_deadline as string | undefined;
    const contestStart = body?.start as string | undefined;
    const contestEnd = body?.end as string | undefined;
    const maxParticipants = (body?.max_participants as number | undefined) ?? undefined;
    const participationConditions = body?.participation_conditions as string | undefined;
    const rules = body?.rules as string | undefined;
    const winnerSelectionMode = body?.winner_selection_mode as string | undefined;
    const rewards = (body?.rewards as Array<Record<string, unknown>> | undefined) ?? [];
    const coverUrl = body?.cover_url as string | undefined;

    if (!title || !description || !category || !enrollmentStart || !enrollmentDeadline || !contestStart || !contestEnd) {
      return res.status(400).json({ error: 'A verseny minden kötelező mezője kitöltendő.' });
    }

    const contestId = crypto.randomUUID();
    const coverPath = coverUrl ?? '';
    db.prepare('INSERT INTO contests (id, title, description, category, cover_url, enrollment_start, enrollment_deadline, start_time, end_time, max_participants, participation_conditions, rules, winner_selection_mode, status, created_by, created_by_username, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
      contestId,
      title,
      description,
      category,
      coverPath,
      enrollmentStart,
      enrollmentDeadline,
      contestStart,
      contestEnd,
      maxParticipants,
      participationConditions,
      rules,
      winnerSelectionMode,
      'draft',
      auth?.id as string,
      auth?.username,
      new Date().toISOString(),
    );

    for (const reward of rewards) {
      db.prepare('INSERT INTO contest_rewards (id, contest_id, place, title, description, hocoins, image_url, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
        crypto.randomUUID(),
        contestId,
        reward.place as string | undefined,
        reward.title as string | undefined,
        reward.description as string | undefined,
        reward.hocoins as number | undefined,
        reward.image_url as string | undefined,
        new Date().toISOString(),
      );
    }

    logAdminAction(auth as { id: string; username: string; role: string }, 'CONTEST_CREATE', 'contest', contestId, `Verseny létrehozva: ${title}`);
    res.json({ ok: true, contestId, coverPath });
  });

  router.post('/contests/:contestId/toggle', requireOwnerOrStaff, (req: Request, res: Response) => {
    const auth = (req as AuthedRequest).authUser;
    const contestId = (req as unknown as { params: { contestId: string } }).params?.contestId as string | undefined;
    if (!contestId) return res.status(400).json({ error: 'Hiányzó versenyazonosító.' });
    const contest = db.prepare('SELECT * FROM contests WHERE id = ?').get(contestId) as unknown as { status: string } | undefined;
    if (!contest) return res.status(404).json({ error: 'Verseny nem található.' });
    const status = contest.status as string;
    let newStatus: string;
    if (status === 'draft') newStatus = 'scheduled';
    else if (status === 'scheduled') newStatus = 'live';
    else if (status === 'live') newStatus = 'paused';
    else if (status === 'paused') newStatus = 'live';
    else if (status === 'enrollment_closed') newStatus = 'live';
    else if (status === 'closed') newStatus = 'archived';
    else newStatus = status;
    db.prepare('UPDATE contests SET status = ? WHERE id = ?').run(newStatus, contestId);
    logAdminAction(auth as { id: string; username: string; role: string }, 'CONTEST_TOGGLE', 'contest', contestId, `Állapot: ${status} -> ${newStatus}`);
    res.json({ ok: true, newStatus });
  });

  router.post('/contests/:contestId/enrollment-close', requireOwner, (req: Request, res: Response) => {
    const auth = (req as AuthedRequest).authUser;
    const contestId = (req as unknown as { params: { contestId: string } }).params?.contestId as string | undefined;
    if (!contestId) return res.status(400).json({ error: 'Hiányzó versenyazonosító.' });
    db.prepare('UPDATE contests SET status = ? WHERE id = ? AND status IN (?, ?)').run('enrollment_closed', contestId, 'draft', 'live');
    logAdminAction(auth as { id: string; username: string; role: string }, 'CONTEST_ENROLLMENT_CLOSE', 'contest', contestId, 'Jelentkezés lezárult.');
    res.json({ ok: true });
  });

  router.post('/contests/:contestId/result-publish', requireOwner, (req: Request, res: Response) => {
    const auth = (req as AuthedRequest).authUser;
    const contestId = (req as unknown as { params: { contestId: string } }).params?.contestId as string | undefined;
    if (!contestId) return res.status(400).json({ error: 'Hiányzó versenyazonosító.' });
    const body = (req as unknown as { body: { winners: Array<{ userId: string; place: number; note?: string }> } }).body;
    const winners = (body?.winners as Array<{ userId: string; place: number; note?: string } | undefined> | undefined) ?? [];
    if (!winners || winners.length === 0) return res.status(400).json({ error: 'Legalább egy nyertes közzétételi adatot kell megadni.' });
    const contest = db.prepare('SELECT * FROM contests WHERE id = ?').get(contestId) as unknown as { id: string; title: string; start_time: string; end_time: string; winner_selection_mode: string; created_by: string; created_by_username: string } | undefined;
    if (!contest) return res.status(404).json({ error: 'Verseny nem található.' });
    for (const winner of winners) {
      const w = winner as { userId: string; place: number; note?: string };
      db.prepare('INSERT INTO contest_winners (id, contest_id, user_id, place, note, awarded_at, created_by, created_by_username) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
        crypto.randomUUID(),
        contestId,
        w.userId,
        w.place,
        w.note as string | undefined,
        new Date().toISOString(),
        auth?.id as string,
        auth?.username,
      );
    }
    db.prepare('UPDATE contests SET status = ? WHERE id = ? AND status != ?').run('closed', contestId, 'archived');
    logAdminAction(auth as { id: string; username: string; role: string }, 'CONTEST_RESULT_PUBLISH', 'contest', contestId, `Közlés: ${winners.length} nyertes`);
    res.json({ ok: true });
  });

  router.post('/contests/:contestId/revoke', requireOwner, (req: Request, res: Response) => {
    const auth = (req as AuthedRequest).authUser;
    const contestId = (req as unknown as { params: { contestId: string } }).params?.contestId as string | undefined;
    if (!contestId) return res.status(400).json({ error: 'Hiányzó versenyazonosító.' });
    db.prepare('DELETE FROM contest_rewards WHERE contest_id = ?').run(contestId);
    db.prepare('DELETE FROM contest_winners WHERE contest_id = ?').run(contestId);
    db.prepare('DELETE FROM contest_enrollments WHERE contest_id = ?').run(contestId);
    db.prepare('DELETE FROM contests WHERE id = ?').run(contestId);
    logAdminAction(auth as { id: string; username: string; role: string }, 'CONTEST_REVOKE', 'contest', contestId, 'Verseny törölve.');
    res.json({ ok: true });
  });

  router.get('/contests/:contestId/enrollments', requireOwnerOrStaff, (req: Request, res: Response) => {
    const auth = (req as AuthedRequest).authUser;
    const contestId = (req as unknown as { params: { contestId: string } }).params?.contestId as string | undefined;
    if (!contestId) return res.status(400).json({ error: 'Hiányzó versenyazonosító.' });
    const search = ((req as unknown as { query: { q?: string } }).query?.q as string | undefined) ?? '';
    const query = `SELECT ce.*, u.username, u.avatar_url FROM contest_enrollments ce JOIN users u ON u.id = ce.user_id WHERE ce.contest_id = ? AND (u.username LIKE ? OR u.id LIKE ?) ORDER BY ce.enrolled_at DESC`;
    const rows = db.prepare(query).all(contestId, `%${search}%`, `%${search}%`);
    res.json(rows);
  });

  router.post('/contests/:contestId/enrollment-revoke', requireOwner, (req: Request, res: Response) => {
    const auth = (req as AuthedRequest).authUser;
    const contestId = (req as unknown as { params: { contestId: string } }).params?.contestId as string | undefined;
    if (!contestId) return res.status(400).json({ error: 'Hiányzó versenyazonosító.' });
    const body = (req as unknown as { body: { enrollmentId: string; reason?: string } }).body;
    const enrollmentId = body?.enrollmentId as string | undefined;
    const reason = body?.reason as string | undefined;
    if (!enrollmentId) return res.status(400).json({ error: 'Hiányzó jelentkezésazonosító.' });
    const enrollment = db.prepare('SELECT * FROM contest_enrollments WHERE id = ? AND contest_id = ?').get(enrollmentId, contestId);
    if (!enrollment) return res.status(404).json({ error: 'Jelentkezés nem található.' });
    if (reason) {
      db.prepare('UPDATE contest_enrollments SET revoked_at = ?, revoke_reason = ? WHERE id = ?').run(new Date().toISOString(), reason, enrollmentId);
    } else {
      db.prepare('DELETE FROM contest_enrollments WHERE id = ?').run(enrollmentId);
    }
    logAdminAction(auth as { id: string; username: string; role: string }, 'CONTEST_ENROLLMENT_REVOKE', 'contest', contestId, `Jelentkezés eltávolítva: ${enrollmentId}${reason ? ` (${reason})` : ''}`);
    res.json({ ok: true });
  });

  router.post('/contests/:contestId/distribute-rewards', requireOwner, (req: Request, res: Response) => {
    const auth = (req as AuthedRequest).authUser;
    const contestId = (req as unknown as { params: { contestId: string } }).params?.contestId as string | undefined;
    if (!contestId) return res.status(400).json({ error: 'Hiányzó versenyazonosító.' });
    const body = (req as unknown as { body: { winners: Array<{ userId: string; place: number; hocoins?: number; gift?: string; giftDescription?: string }> } }).body;
    const winners = (body?.winners as Array<{ userId: string; place: number; hocoins?: number; gift?: string; giftDescription?: string }> | undefined) ?? [];
    const contest = db.prepare('SELECT * FROM contests WHERE id = ?').get(contestId);
    if (!contest) return res.status(404).json({ error: 'Verseny nem található.' });

    const owner = auth?.id as string;

    for (const winner of winners) {
      const existingWinner = db.prepare('SELECT * FROM contest_winners WHERE contest_id = ? AND user_id = ? AND place = ?').get(contestId, owner, winner.place);
      if (!existingWinner) {
        return res.status(400).json({ error: `A(z) ${winner.place}. helyezett nyertes jelölés hiányzik. Először közzétegye az eredményt.` });
      }
      const rewardRows = db.prepare('SELECT * FROM contest_rewards WHERE contest_id = ? AND place = ?').get(contestId, winner.place);
      if (rewardRows && (rewardRows as { hocoins?: number }).hocoins) {
        const hocoinsAmount = (rewardRows as { hocoins?: number }).hocoins as number;
        db.prepare('INSERT INTO user_wallet (user_id, hocoins, updated_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET hocoins = hocoins + ?, updated_at = ?').run(
          owner,
          hocoinsAmount,
          new Date().toISOString(),
          hocoinsAmount,
          new Date().toISOString(),
        );
        db.prepare('INSERT INTO transaction_log (id, user_id, amount, type, reference_type, reference_id, description, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
          crypto.randomUUID(),
          owner,
          hocoinsAmount,
          'credit',
          'contest_reward',
          contestId,
          `Konkurens verseny elnöködéséért kapott jutalom: ${winner.place}. helyezett`,
          owner,
          new Date().toISOString(),
        );
      }
    }

    res.json({ ok: true });
  });

  router.get('/contests/:contestId/status', optionalAuth, (req: Request, res: Response) => {
    const contestId = (req as unknown as { params: { contestId: string } }).params?.contestId as string | undefined;
    if (!contestId) return res.status(400).json({ error: 'Hiányzó versenyazonosító.' });
    const contest = db.prepare('SELECT * FROM contests WHERE id = ?').get(contestId);
    if (!contest) return res.status(404).json({ error: 'Verseny nem található.' });
    res.json({ ok: true, contest });
  });

  router.get('/contests/pending', requireOwner, (req: Request, res: Response) => {
    const rows = db.prepare('SELECT * FROM contests WHERE status IN (?, ?, ?, ?) ORDER BY created_at DESC').all('draft', 'scheduled', 'paused', 'enrollment_closed');
    res.json({ ok: true, rows });
  });

  router.get('/contests/scheduled', requireOwner, (req: Request, res: Response) => {
    const rows = db.prepare('SELECT * FROM contests WHERE status = ? ORDER BY start_time ASC').all('scheduled');
    res.json({ ok: true, rows });
  });

  router.get('/contests/live', requireOwner, (req: Request, res: Response) => {
    const rows = db.prepare('SELECT * FROM contests WHERE status = ? ORDER BY start_time ASC').all('live');
    res.json({ ok: true, rows });
  });

  router.get('/contests/closed', requireOwner, (req: Request, res: Response) => {
    const rows = db.prepare('SELECT * FROM contests WHERE status = ? ORDER BY end_time DESC').all('closed');
    res.json({ ok: true, rows });
  });

  router.get('/contests/previous-winners', requireOwner, (req: Request, res: Response) => {
    const rows = db.prepare('SELECT cw.*, u.username, u.avatar_url, c.title FROM contest_winners cw JOIN users u ON u.id = cw.user_id JOIN contests c ON c.id = cw.contest_id ORDER BY cw.created_at DESC').all();
    res.json({ ok: true, rows });
  });

  router.get('/contests/all', requireOwner, (req: Request, res: Response) => {
    const rows = db.prepare('SELECT * FROM contests ORDER BY created_at DESC').all();
    res.json({ ok: true, rows });
  });

  return router;
}

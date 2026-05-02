import { Router, type IRouter } from 'express';
import { createOrUpdateUser, recordGameEnd, getTopPlayers } from '../lib/sqlite';

const router: IRouter = Router();

/* GET /leaderboard — top 10 */
router.get('/leaderboard', (_req, res) => {
  const players = getTopPlayers(10);
  res.json({ players });
});

/* POST /user/create — register or update user with country */
router.post('/user/create', (req, res) => {
  const { username, country, avatar } = req.body ?? {};
  if (!username?.trim()) {
    res.status(400).json({ error: 'username is required' });
    return;
  }
  const userId = createOrUpdateUser(
    username.trim(),
    (country ?? '').trim(),
    (avatar  ?? 'auto').trim(),
  );
  res.json({ ok: true, userId });
});

/* POST /game/result — record result, trigger leaderboard update */
router.post('/game/result', (req, res) => {
  const { winnerName, players } = req.body ?? {};
  if (!winnerName || !Array.isArray(players) || players.length === 0) {
    res.status(400).json({ error: 'winnerName and players[] are required' });
    return;
  }
  recordGameEnd(winnerName, players);
  res.json({ ok: true, leaderboard: getTopPlayers(10) });
});

export default router;

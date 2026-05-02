import { Router, type IRouter } from 'express';
import { getTopPlayers } from '../lib/sqlite';

const router: IRouter = Router();

router.get('/leaderboard', (_req, res) => {
  const players = getTopPlayers(10);
  res.json({ players });
});

export default router;

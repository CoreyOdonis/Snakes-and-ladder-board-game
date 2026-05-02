import { Router, type IRouter } from 'express';
import { getSession } from '../lib/sqlite.js';
import { getUnlockedMaps, MAPS } from '../game/maps.js';

const router: IRouter = Router();

/* GET /maps
   Optional auth: Authorization: Bearer <token>
   Returns { unlocked: MapConfig[], locked: MapConfig[] } */
router.get('/maps', (req, res) => {
  let userXP = 0;

  const auth = (req.headers['authorization'] ?? '') as string;
  if (auth.startsWith('Bearer ')) {
    const token = auth.slice(7).trim();
    const user  = getSession(token);
    if (user) userXP = user.xp ?? 0;
  }

  res.json(getUnlockedMaps(userXP));
});

/* GET /maps/all — unauthenticated full list (client uses for display) */
router.get('/maps/all', (_req, res) => {
  res.json({ maps: MAPS });
});

export default router;

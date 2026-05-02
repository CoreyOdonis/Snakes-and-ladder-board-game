import { Router, type IRouter } from 'express';
import { getSession } from '../lib/sqlite.js';
import { getCityAvatars } from '../game/avatars.js';

const router: IRouter = Router();

/* GET /avatars
   Optional auth: Authorization: Bearer <token>
   Returns { owned: CityAvatar[], locked: CityAvatar[] } */
router.get('/avatars', (req, res) => {
  let userXP = 0;

  const auth = (req.headers['authorization'] ?? '') as string;
  if (auth.startsWith('Bearer ')) {
    const token = auth.slice(7).trim();
    const user  = getSession(token);
    if (user) userXP = user.xp ?? 0;
  }

  res.json(getCityAvatars(userXP));
});

export default router;

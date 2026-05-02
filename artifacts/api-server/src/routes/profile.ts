import { Router, type IRouter } from 'express';
import { getUserById, updateUserProfile, getSession } from '../lib/sqlite';

const router: IRouter = Router();

function extractToken(req: any): string | null {
  const auth = req.headers['authorization'] ?? '';
  return auth.startsWith('Bearer ') ? auth.slice(7).trim() : null;
}

/* GET /profile/:id — public profile lookup */
router.get('/profile/:id', (req, res) => {
  const id = parseInt(req.params['id'] ?? '');
  if (isNaN(id) || id < 1) {
    res.status(400).json({ error: 'Invalid id' });
    return;
  }
  const user = getUserById(id);
  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  res.json({ user });
});

/* POST /profile — update own profile (auth required) */
router.post('/profile', (req, res) => {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const session = getSession(token);
  if (!session) {
    res.status(401).json({ error: 'Invalid or expired session' });
    return;
  }
  const { country, avatar } = req.body ?? {};
  updateUserProfile(session.userId, {
    country: (country ?? '').trim(),
    avatar:  (avatar  ?? '').trim(),
  });
  const user = getUserById(session.userId);
  res.json({ user });
});

export default router;

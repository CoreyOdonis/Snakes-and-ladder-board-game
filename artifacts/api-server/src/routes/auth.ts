import { Router, type IRouter } from 'express';
import {
  createOrUpdateUser,
  createSession,
  getSession,
  deleteSession,
} from '../lib/sqlite';

const router: IRouter = Router();

/* ── helpers ── */
function extractToken(req: any): string | null {
  const auth = req.headers['authorization'] ?? '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  return null;
}

/* POST /auth/login
   Body: { username, country?, avatar? }
   Creates / retrieves user, issues session token. */
router.post('/auth/login', (req, res) => {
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
  if (!userId) {
    res.status(500).json({ error: 'Failed to create user' });
    return;
  }
  const { token, user } = createSession(userId);
  res.json({ token, user });
});

/* POST /auth/logout
   Header: Authorization: Bearer <token> */
router.post('/auth/logout', (req, res) => {
  const token = extractToken(req);
  if (token) deleteSession(token);
  res.json({ ok: true });
});

/* GET /auth/me
   Header: Authorization: Bearer <token> */
router.get('/auth/me', (req, res) => {
  const token = extractToken(req);
  if (!token) { res.status(401).json({ error: 'No token' }); return; }
  const user = getSession(token);
  if (!user)  { res.status(401).json({ error: 'Invalid or expired session' }); return; }
  res.json({ user });
});

export default router;

import Database from 'better-sqlite3';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR   = path.resolve(__dirname, '../data');
const DB_PATH    = path.join(DATA_DIR, 'leaderboard.db');

mkdirSync(DATA_DIR, { recursive: true });

export const db = new Database(DB_PATH);

/* ──────────────────────────────────────────────
   SCHEMA
────────────────────────────────────────────── */
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    username    TEXT    NOT NULL UNIQUE COLLATE NOCASE,
    avatar      TEXT    NOT NULL DEFAULT 'auto',
    country     TEXT    NOT NULL DEFAULT '',
    xp          INTEGER NOT NULL DEFAULT 0,
    wins        INTEGER NOT NULL DEFAULT 0,
    gamesPlayed INTEGER NOT NULL DEFAULT 0,
    createdAt   TEXT    NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS leaderboard (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    userId    INTEGER NOT NULL UNIQUE REFERENCES users(id),
    username  TEXT    NOT NULL,
    avatar    TEXT    NOT NULL DEFAULT 'auto',
    country   TEXT    NOT NULL DEFAULT '',
    wins      INTEGER NOT NULL DEFAULT 0,
    xp        INTEGER NOT NULL DEFAULT 0,
    rankScore INTEGER NOT NULL DEFAULT 0,
    updatedAt TEXT    NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token     TEXT    PRIMARY KEY,
    userId    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    createdAt TEXT    NOT NULL DEFAULT (datetime('now')),
    expiresAt TEXT    NOT NULL
  );
`);

/* ──────────────────────────────────────────────
   TYPES
────────────────────────────────────────────── */
export interface LeaderboardEntry {
  rank:        number;
  userId:      number;
  username:    string;
  avatar:      string;
  country:     string;
  wins:        number;
  xp:          number;
  rankScore:   number;
  gamesPlayed: number;
  winRate:     number;
}

/* ──────────────────────────────────────────────
   PREPARED STATEMENTS
────────────────────────────────────────────── */
const stmtUpsertUser = db.prepare<[string, string, string]>(`
  INSERT INTO users (username, avatar, country)
  VALUES (?, ?, ?)
  ON CONFLICT(username) DO UPDATE SET
    avatar  = CASE WHEN excluded.avatar  <> 'auto' THEN excluded.avatar  ELSE avatar  END,
    country = CASE WHEN excluded.country <> ''      THEN excluded.country ELSE country END
  RETURNING id, username, avatar, country, xp, wins, gamesPlayed
`);

const stmtAddWin = db.prepare<[string, string, string]>(`
  INSERT INTO users (username, avatar, country, wins, gamesPlayed, xp)
  VALUES (?, ?, ?, 1, 1, 50)
  ON CONFLICT(username) DO UPDATE SET
    wins        = wins + 1,
    gamesPlayed = gamesPlayed + 1,
    xp          = xp + 50,
    avatar      = CASE WHEN excluded.avatar  <> 'auto' THEN excluded.avatar  ELSE avatar  END,
    country     = CASE WHEN excluded.country <> ''      THEN excluded.country ELSE country END
  RETURNING id
`);

const stmtAddGame = db.prepare<[string, string, string]>(`
  INSERT INTO users (username, avatar, country, gamesPlayed, xp)
  VALUES (?, ?, ?, 1, 10)
  ON CONFLICT(username) DO UPDATE SET
    gamesPlayed = gamesPlayed + 1,
    xp          = xp + 10,
    avatar      = CASE WHEN excluded.avatar  <> 'auto' THEN excluded.avatar  ELSE avatar  END,
    country     = CASE WHEN excluded.country <> ''      THEN excluded.country ELSE country END
  RETURNING id
`);

const stmtGetUser = db.prepare<[number]>(`
  SELECT id, username, avatar, country, xp, wins, gamesPlayed FROM users WHERE id = ?
`);

const stmtGetUserByName = db.prepare<[string]>(`
  SELECT id, username, avatar, country, xp, wins, gamesPlayed FROM users WHERE username = ? COLLATE NOCASE
`);

const stmtUpdateProfile = db.prepare<[string, string, number]>(`
  UPDATE users SET country = ?, avatar = ? WHERE id = ?
`);

const stmtCountLb = db.prepare<[]>(`SELECT COUNT(*) as cnt FROM leaderboard`);

const stmtLowestLb = db.prepare<[]>(`
  SELECT id, userId, rankScore FROM leaderboard ORDER BY rankScore ASC LIMIT 1
`);

const stmtInLb = db.prepare<[number]>(`
  SELECT id FROM leaderboard WHERE userId = ?
`);

const stmtInsertLb = db.prepare<[number, string, string, string, number, number, number]>(`
  INSERT INTO leaderboard (userId, username, avatar, country, wins, xp, rankScore)
  VALUES (?, ?, ?, ?, ?, ?, ?)
`);

const stmtUpdateLb = db.prepare<[string, string, number, number, number, number]>(`
  UPDATE leaderboard
  SET username = ?, avatar = ?, country = ?, wins = ?, xp = ?, rankScore = ?, updatedAt = datetime('now')
  WHERE userId = ?
`);

const stmtDeleteLb = db.prepare<[number]>(`DELETE FROM leaderboard WHERE id = ?`);

const stmtAddBonusXp = db.prepare<[number, number]>(`
  UPDATE users SET xp = xp + ? WHERE id = ?
`);

const stmtTopLb = db.prepare<[number]>(`
  SELECT lb.userId, lb.username, lb.avatar, lb.country, lb.wins, lb.xp, lb.rankScore,
         u.gamesPlayed
  FROM   leaderboard lb
  JOIN   users u ON u.id = lb.userId
  ORDER  BY lb.rankScore DESC, lb.wins DESC, lb.xp DESC
  LIMIT  ?
`);

/* ──────────────────────────────────────────────
   RANK SCORE FORMULA
────────────────────────────────────────────── */
function calcRankScore(wins: number, xp: number): number {
  return wins * 100 + xp;
}

/* ──────────────────────────────────────────────
   updateLeaderboard(userId)
   Conditional top-10 insert/update per the spec.
────────────────────────────────────────────── */
function updateLeaderboard(userId: number): void {
  const user = stmtGetUser.get(userId) as {
    id: number; username: string; avatar: string; country: string;
    xp: number; wins: number; gamesPlayed: number;
  } | undefined;
  if (!user) return;

  const rankScore  = calcRankScore(user.wins, user.xp);
  const inLb       = stmtInLb.get(user.id) as { id: number } | undefined;
  const lbCount    = (stmtCountLb.get() as { cnt: number }).cnt;

  if (inLb) {
    // CASE B — already in leaderboard, always update
    stmtUpdateLb.run(
      user.username, user.avatar, user.country,
      user.wins, user.xp, rankScore,
      user.id,
    );
  } else if (lbCount < 10) {
    // CASE A — fewer than 10 entries, always insert
    stmtInsertLb.run(
      user.id, user.username, user.avatar, user.country,
      user.wins, user.xp, rankScore,
    );
  } else {
    // CASE C — compare with lowest, displace if better
    const lowest = stmtLowestLb.get() as { id: number; userId: number; rankScore: number } | undefined;
    if (lowest && rankScore > lowest.rankScore) {
      stmtDeleteLb.run(lowest.id);
      stmtInsertLb.run(
        user.id, user.username, user.avatar, user.country,
        user.wins, user.xp, rankScore,
      );
    }
  }
}

/* ──────────────────────────────────────────────
   PUBLIC API
────────────────────────────────────────────── */

/**
 * Upsert a user record (called during join / registration).
 * Returns the user id.
 */
export function createOrUpdateUser(
  username: string,
  country:  string,
  avatar:   string = 'auto',
): number {
  const row = stmtUpsertUser.get(username, avatar, country) as { id: number } | undefined;
  if (row) return row.id;
  const existing = stmtGetUserByName.get(username) as { id: number } | undefined;
  return existing?.id ?? 0;
}

/**
 * Record the end of a game.
 * winnerName / allPlayers carry the country info collected at join-time.
 */
export function recordGameEnd(
  winnerName:  string,
  allPlayers:  { name: string; country: string; avatar?: string; bonusXp?: number }[],
): void {
  const tx = db.transaction(() => {
    for (const p of allPlayers) {
      const av = p.avatar ?? 'auto';
      let userId: number;
      if (p.name === winnerName) {
        const row = stmtAddWin.get(p.name, av, p.country) as { id: number } | undefined;
        userId = row?.id ?? (stmtGetUserByName.get(p.name) as any)?.id ?? 0;
      } else {
        const row = stmtAddGame.get(p.name, av, p.country) as { id: number } | undefined;
        userId = row?.id ?? (stmtGetUserByName.get(p.name) as any)?.id ?? 0;
      }
      if (userId) {
        if (p.bonusXp && p.bonusXp > 0) stmtAddBonusXp.run(p.bonusXp, userId);
        updateLeaderboard(userId);
      }
    }
  });
  tx();
}

/* ──────────────────────────────────────────────
   SESSION STATEMENTS
────────────────────────────────────────────── */
const SESSION_TTL_DAYS = 90;

const stmtInsertSession = db.prepare<[string, number, string]>(`
  INSERT INTO sessions (token, userId, expiresAt) VALUES (?, ?, ?)
`);

const stmtGetSession = db.prepare<[string, string]>(`
  SELECT s.userId, u.username, u.avatar, u.country, u.xp, u.wins, u.gamesPlayed
  FROM   sessions s JOIN users u ON u.id = s.userId
  WHERE  s.token = ? AND s.expiresAt > ?
`);

const stmtDeleteSession = db.prepare<[string]>(`
  DELETE FROM sessions WHERE token = ?
`);

export interface SessionUser {
  userId:      number;
  username:    string;
  avatar:      string;
  country:     string;
  xp:          number;
  wins:        number;
  gamesPlayed: number;
}

export function createSession(userId: number): { token: string; user: SessionUser } {
  const token    = randomUUID();
  const expiry   = new Date();
  expiry.setDate(expiry.getDate() + SESSION_TTL_DAYS);
  const expiresAt = expiry.toISOString();
  stmtInsertSession.run(token, userId, expiresAt);

  const user = stmtGetUser.get(userId) as {
    id: number; username: string; avatar: string; country: string;
    xp: number; wins: number; gamesPlayed: number;
  };

  return {
    token,
    user: {
      userId:      user.id,
      username:    user.username,
      avatar:      user.avatar,
      country:     user.country,
      xp:          user.xp,
      wins:        user.wins,
      gamesPlayed: user.gamesPlayed,
    },
  };
}

export function getSession(token: string): SessionUser | null {
  const now = new Date().toISOString();
  const row = stmtGetSession.get(token, now) as {
    userId: number; username: string; avatar: string; country: string;
    xp: number; wins: number; gamesPlayed: number;
  } | undefined;
  if (!row) return null;
  return { ...row };
}

export function deleteSession(token: string): void {
  stmtDeleteSession.run(token);
}

/** Update a user's mutable profile fields (country + avatar color). */
export function updateUserProfile(
  userId: number,
  data:   { country?: string; avatar?: string },
): void {
  const user = stmtGetUser.get(userId) as {
    id: number; country: string; avatar: string;
  } | undefined;
  if (!user) return;
  const country = data.country?.trim() ? data.country.trim() : user.country;
  const avatar  = data.avatar?.trim()  ? data.avatar.trim()  : user.avatar;
  stmtUpdateProfile.run(country, avatar, userId);
  updateLeaderboard(userId);
}

/** Fetch a user by primary key. */
export function getUserById(id: number): {
  id: number; username: string; avatar: string; country: string;
  xp: number; wins: number; gamesPlayed: number; createdAt: string;
} | null {
  return (stmtGetUser.get(id) as any) ?? null;
}

/** Returns the current top N leaderboard entries. */
export function getTopPlayers(limit = 10): LeaderboardEntry[] {
  const rows = stmtTopLb.all(limit) as {
    userId: number; username: string; avatar: string; country: string;
    wins: number; xp: number; rankScore: number; gamesPlayed: number;
  }[];

  return rows.map((r, i) => ({
    rank:        i + 1,
    userId:      r.userId,
    username:    r.username,
    avatar:      r.avatar,
    country:     r.country,
    wins:        r.wins,
    xp:          r.xp,
    rankScore:   r.rankScore,
    gamesPlayed: r.gamesPlayed,
    winRate:     r.gamesPlayed > 0 ? Math.round((r.wins / r.gamesPlayed) * 100) : 0,
  }));
}

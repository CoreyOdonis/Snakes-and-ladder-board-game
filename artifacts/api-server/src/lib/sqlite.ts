import Database from 'better-sqlite3';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync } from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR   = path.resolve(__dirname, '../data');
const DB_PATH    = path.join(DATA_DIR, 'leaderboard.db');

mkdirSync(DATA_DIR, { recursive: true });

export const db = new Database(DB_PATH);

db.exec(`
  CREATE TABLE IF NOT EXISTS players (
    username    TEXT PRIMARY KEY COLLATE NOCASE,
    wins        INTEGER NOT NULL DEFAULT 0,
    gamesPlayed INTEGER NOT NULL DEFAULT 0
  )
`);

export interface LeaderboardEntry {
  rank:        number;
  username:    string;
  wins:        number;
  gamesPlayed: number;
  winRate:     number;
}

const stmtUpsertWin = db.prepare<[string]>(`
  INSERT INTO players (username, wins, gamesPlayed)
  VALUES (?, 1, 1)
  ON CONFLICT(username) DO UPDATE SET
    wins        = wins + 1,
    gamesPlayed = gamesPlayed + 1
`);

const stmtUpsertGame = db.prepare<[string]>(`
  INSERT INTO players (username, gamesPlayed)
  VALUES (?, 1)
  ON CONFLICT(username) DO UPDATE SET
    gamesPlayed = gamesPlayed + 1
`);

const stmtTop = db.prepare<[number]>(`
  SELECT username, wins, gamesPlayed
  FROM   players
  ORDER BY wins DESC, gamesPlayed ASC
  LIMIT ?
`);

export function recordGameEnd(
  winnerName:      string,
  allPlayerNames:  string[],
): void {
  const tx = db.transaction(() => {
    stmtUpsertWin.run(winnerName);
    for (const name of allPlayerNames) {
      if (name !== winnerName) stmtUpsertGame.run(name);
    }
  });
  tx();
}

export function getTopPlayers(limit = 10): LeaderboardEntry[] {
  const rows = stmtTop.all(limit) as {
    username: string; wins: number; gamesPlayed: number;
  }[];
  return rows.map((r, i) => ({
    rank:        i + 1,
    username:    r.username,
    wins:        r.wins,
    gamesPlayed: r.gamesPlayed,
    winRate:     r.gamesPlayed > 0 ? Math.round((r.wins / r.gamesPlayed) * 100) : 0,
  }));
}

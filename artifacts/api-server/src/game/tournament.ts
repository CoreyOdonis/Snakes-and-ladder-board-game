import { COLORS, generateLayout } from './logic';
import { rooms } from './logic';
import type { RoomState, Layout } from './logic';

export type MatchStatus = 'pending' | 'active' | 'done';

export interface TPlayer {
  id:    string;   // socket id at join time
  name:  string;
  color: string;
}

export interface TMatch {
  matchId:    string;
  roundIdx:   number;
  matchIdx:   number;
  p1:         TPlayer | null;
  p2:         TPlayer | null;
  winnerId:   string | null;
  winnerName: string | null;
  roomId:     string | null;
  status:     MatchStatus;
}

export interface TRound {
  roundIdx: number;
  label:    string;
  matches:  TMatch[];
}

export interface TournamentState {
  id:         string;
  hostId:     string;
  players:    TPlayer[];
  size:       4 | 8;
  rounds:     TRound[];
  status:     'lobby' | 'active' | 'done';
  champion:   TPlayer | null;
  layout:     Layout | null;   // shared board layout across all match rooms
}

export const tournaments = new Map<string, TournamentState>();

/** maps a game roomId → { tournamentId, matchId } */
export const matchRooms  = new Map<string, { tournamentId: string; matchId: string }>();

function roundLabel(totalRounds: number, roundIdx: number): string {
  const fromEnd = totalRounds - 1 - roundIdx;
  if (fromEnd === 0) return 'Final';
  if (fromEnd === 1) return 'Semi-Final';
  if (fromEnd === 2) return 'Quarter-Final';
  return `Round ${roundIdx + 1}`;
}

export function createTournament(
  tournamentId: string,
  hostId:       string,
  hostName:     string,
  size:         4 | 8,
): TournamentState {
  const existing = tournaments.get(tournamentId);
  if (existing) return existing;
  const state: TournamentState = {
    id: tournamentId, hostId, size,
    players:  [{ id: hostId, name: hostName, color: COLORS[0] }],
    rounds:   [],
    status:   'lobby',
    champion: null,
    layout:   null,
  };
  tournaments.set(tournamentId, state);
  return state;
}

export function joinTournament(
  state:      TournamentState,
  playerId:   string,
  playerName: string,
): { ok: boolean; error?: string } {
  if (state.status !== 'lobby') return { ok: false, error: 'Tournament already started.' };
  if (state.players.find(p => p.id === playerId)) return { ok: true };
  if (state.players.length >= state.size)
    return { ok: false, error: `Tournament is full (${state.size} players max).` };
  state.players.push({
    id: playerId, name: playerName,
    color: COLORS[state.players.length % COLORS.length],
  });
  return { ok: true };
}

export function startTournament(
  state:       TournamentState,
  requesterId: string,
): { ok: boolean; error?: string } {
  if (state.hostId !== requesterId) return { ok: false, error: 'Only the host can start.' };
  if (state.status !== 'lobby')     return { ok: false, error: 'Tournament already started.' };
  if (state.players.length < 4)     return { ok: false, error: 'Need at least 4 players to start.' };

  // Generate one shared board layout used across every match room
  state.layout = generateLayout();

  const totalRounds = Math.log2(state.size);
  const seeded = [...state.players].sort(() => Math.random() - 0.5);
  while (seeded.length < state.size) seeded.push(null as any);

  const rounds: TRound[] = [];

  // Round 0 — pair every player
  const r0: TMatch[] = [];
  for (let i = 0; i < state.size / 2; i++) {
    r0.push({
      matchId: `R0M${i}`, roundIdx: 0, matchIdx: i,
      p1: seeded[i * 2] ?? null, p2: seeded[i * 2 + 1] ?? null,
      winnerId: null, winnerName: null, roomId: null, status: 'pending',
    });
  }
  rounds.push({ roundIdx: 0, label: roundLabel(totalRounds, 0), matches: r0 });

  // Later rounds — TBD placeholder slots
  for (let r = 1; r < totalRounds; r++) {
    const cnt = state.size / Math.pow(2, r + 1);
    rounds.push({
      roundIdx: r, label: roundLabel(totalRounds, r),
      matches: Array.from({ length: cnt }, (_, i) => ({
        matchId: `R${r}M${i}`, roundIdx: r, matchIdx: i,
        p1: null, p2: null, winnerId: null, winnerName: null, roomId: null,
        status: 'pending' as MatchStatus,
      })),
    });
  }

  state.rounds = rounds;
  state.status = 'active';
  return { ok: true };
}

export function activateMatch(state: TournamentState, match: TMatch): string | null {
  if (!match.p1 || !match.p2) return null;
  const roomId  = `T-${state.id}-${match.matchId}`;
  const layout  = state.layout ?? generateLayout();   // shared layout; fallback just in case
  const room: RoomState = {
    roomId,
    players: [
      { id: match.p1.id, name: match.p1.name, color: match.p1.color, position: 1, won: false, ladderCount: 0, snakeCount: 0 },
      { id: match.p2.id, name: match.p2.name, color: match.p2.color, position: 1, won: false, ladderCount: 0, snakeCount: 0 },
    ],
    currentIdx: 0, started: true, gameOver: false,
    hostId:    match.p1.id,
    lastEvent: `${match.p1.name} vs ${match.p2.name} — match begins!`,
    layout,
  };
  rooms.set(roomId, room);
  match.roomId = roomId;
  match.status = 'active';
  matchRooms.set(roomId, { tournamentId: state.id, matchId: match.matchId });
  return roomId;
}

export function recordMatchResult(
  state:      TournamentState,
  matchId:    string,
  winnerId:   string,
  winnerName: string,
): { nextMatch: TMatch | null; isDone: boolean } {
  let match: TMatch | undefined;
  for (const round of state.rounds) {
    const found = round.matches.find(m => m.matchId === matchId);
    if (found) { match = found; break; }
  }
  if (!match) return { nextMatch: null, isDone: false };

  match.winnerId   = winnerId;
  match.winnerName = winnerName;
  match.status     = 'done';

  const winner = match.p1?.id === winnerId ? match.p1 : match.p2;
  if (!winner) return { nextMatch: null, isDone: false };

  const nextRoundIdx = match.roundIdx + 1;

  // Place winner into the next-round bracket slot
  if (nextRoundIdx < state.rounds.length) {
    const nextMatchIdx = Math.floor(match.matchIdx / 2);
    const nm           = state.rounds[nextRoundIdx]?.matches[nextMatchIdx];
    if (nm) {
      if (match.matchIdx % 2 === 0) nm.p1 = winner;
      else                          nm.p2 = winner;
    }
  }

  // 1. Any remaining pending matches with both players in the current round?
  const curRound    = state.rounds[match.roundIdx];
  const nextInRound = curRound.matches.find(m => m.status === 'pending' && m.p1 && m.p2);
  if (nextInRound) return { nextMatch: nextInRound, isDone: false };

  // 2. Was this the final?
  if (nextRoundIdx >= state.rounds.length) {
    state.status   = 'done';
    state.champion = winner;
    return { nextMatch: null, isDone: true };
  }

  // 3. Is the promoted next-round match ready?
  const nextRound = state.rounds[nextRoundIdx];
  const readyNext = nextRound?.matches.find(m => m.p1 && m.p2 && m.status === 'pending');
  if (readyNext) return { nextMatch: readyNext, isDone: false };

  return { nextMatch: null, isDone: false };
}

export function countTotalMatches(state: TournamentState): number {
  return state.rounds.reduce((s, r) => s + r.matches.length, 0);
}

export function getMatchNumber(state: TournamentState, matchId: string): number {
  let n = 0;
  for (const round of state.rounds) {
    for (const m of round.matches) {
      n++;
      if (m.matchId === matchId) return n;
    }
  }
  return n;
}

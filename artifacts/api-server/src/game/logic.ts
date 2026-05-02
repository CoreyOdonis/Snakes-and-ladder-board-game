export const COLORS = ['#e74c3c', '#3498db', '#2ecc71', '#9b59b6'];

export interface Layout {
  snakes:  Record<number, number>;
  ladders: Record<number, number>;
}

function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function hasCycle(snakes: Record<number, number>, ladders: Record<number, number>): boolean {
  const allStarts = [
    ...Object.keys(snakes).map(Number),
    ...Object.keys(ladders).map(Number),
  ];
  for (const start of allStarts) {
    const visited = new Set<number>();
    let pos = start;
    for (let step = 0; step < 60; step++) {
      if (visited.has(pos)) return true;
      visited.add(pos);
      if (ladders[pos])     pos = ladders[pos];
      else if (snakes[pos]) pos = snakes[pos];
      else break;
    }
  }
  return false;
}

/** Column (0=left … 9=right) of a board cell, accounting for row boustrophedon order */
function cellCol(n: number): number {
  const row = Math.floor((n - 1) / 10);
  const col  = (n - 1) % 10;
  return row % 2 === 0 ? col : 9 - col;
}

/** Fisher-Yates shuffle (in-place, returns array) */
function shuffle<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * All cell numbers in [lo..hi] whose board column falls in [colLo..colHi],
 * returned in a freshly shuffled order so the caller can iterate exhaustively.
 */
function zoneCandidates(lo: number, hi: number, colLo: number, colHi: number): number[] {
  const out: number[] = [];
  for (let n = lo; n <= hi; n++) {
    const c = cellCol(n);
    if (c >= colLo && c <= colHi) out.push(n);
  }
  return shuffle(out);
}

import { getMapById, generateLayoutForMap as _generateLayoutForMap } from './maps.js';

export function generateLayout(): Layout {
  // Well-distributed fallback (3 / 3 / 3 across left / mid / right)
  const FALLBACK: Layout = {
    ladders: { 4: 56, 9: 31, 20: 42, 28: 76, 51: 67 },
    snakes:  { 17: 4, 39: 14, 79: 60,   // left zone
               23: 8, 44: 22, 66: 45,   // middle zone
               48: 26, 63: 41, 87: 70 }, // right zone
  };

  // 9 snake slots – [headLo, headHi, colLo, colHi]
  // Zone balance:  3 left (col 0–2) · 3 middle (col 3–6) · 3 right (col 7–9)
  // Height balance: 2 early (≤30) · 5 mid (31–70) · 2 late (71–99)
  const SNAKE_SLOTS: [number, number, number, number][] = [
    [15, 30,  0, 2],  // left   – early
    [33, 60,  0, 2],  // left   – mid
    [70, 92,  0, 2],  // left   – late
    [15, 30,  3, 6],  // middle – early
    [36, 58,  3, 6],  // middle – mid-low
    [54, 72,  3, 6],  // middle – mid-high
    [34, 57,  7, 9],  // right  – mid-low
    [55, 72,  7, 9],  // right  – mid-high
    [80, 99,  7, 9],  // right  – late
  ];
  // Minimum spatial gap: row distance ≥ 1 (different board rows = at least 10 apart)
  const MIN_ROW_GAP = 1;

  for (let attempt = 0; attempt < 400; attempt++) {
    const snakes:  Record<number, number> = {};
    const ladders: Record<number, number> = {};
    const used = new Set<number>([1, 100]);
    const snakeHeads: number[] = [];

    // ── 5 ladders (random sampling, generous tries) ────────────
    const ladderRanges = [[2, 50], [2, 50], [2, 50], [2, 50], [51, 75]];
    let ok = true;
    for (const [lo, hi] of ladderRanges) {
      let placed = false;
      for (let t = 0; t < 400; t++) {
        const bottom = randInt(lo, hi);
        const maxTop = Math.min(99, bottom + 55);
        if (maxTop - bottom < 10) continue;
        const top = randInt(bottom + 10, maxTop);
        if (!used.has(bottom) && !used.has(top)) {
          used.add(bottom); used.add(top);
          ladders[bottom] = top;
          placed = true; break;
        }
      }
      if (!placed) { ok = false; break; }
    }
    if (!ok) continue;

    // ── 9 snakes – exhaustive candidate iteration per slot ─────
    for (const [hLo, hHi, colLo, colHi] of SNAKE_SLOTS) {
      // Pre-compute every valid head cell for this slot (shuffled)
      const heads = zoneCandidates(hLo, hHi, colLo, colHi);
      let placed = false;

      for (const head of heads) {
        if (used.has(head)) continue;

        // Check minimum row distance from every existing snake head
        const headRow = Math.floor((head - 1) / 10);
        const tooClose = snakeHeads.some(h => {
          const hr = Math.floor((h - 1) / 10);
          return Math.abs(headRow - hr) < MIN_ROW_GAP;
        });
        if (tooClose) continue;

        // Collect all valid tail positions and pick one randomly
        const minTail = Math.max(2, head - 55);
        if (head - minTail < 10) continue;
        const tailPool: number[] = [];
        for (let t = minTail; t <= head - 10; t++) {
          if (!used.has(t)) tailPool.push(t);
        }
        if (tailPool.length === 0) continue;

        const tail = tailPool[Math.floor(Math.random() * tailPool.length)];
        used.add(head); used.add(tail);
        snakes[head] = tail;
        snakeHeads.push(head);
        placed = true; break;
      }

      if (!placed) { ok = false; break; }
    }
    if (!ok) continue;

    if (hasCycle(snakes, ladders)) continue;
    return { snakes, ladders };
  }

  return FALLBACK;
}

export interface Player {
  id:          string;
  name:        string;
  color:       string;
  country:     string;
  position:    number;
  won:         boolean;
  ladderCount: number;
  snakeCount:  number;
}

export interface RoomState {
  roomId: string;
  players: Player[];
  currentIdx: number;
  started: boolean;
  gameOver: boolean;
  hostId: string;
  lastEvent: string;
  layout: Layout;
  mapId: string;
}

export interface RollResult {
  d1: number;
  d2: number;
  total: number;
  rolledTo: number;
  finalPosition: number;
  ladder?: number;
  snake?: number;
  won: boolean;
  playerId: string;
  playerName: string;
  message: string;
  xpGained: number;
}

export const rooms = new Map<string, RoomState>();

export function getOrCreateRoom(
  roomId:   string,
  hostId:   string,
  hostName: string,
  country:  string = '',
  mapId:    string = 'lagos',
): RoomState {
  const existing = rooms.get(roomId);
  if (existing) return existing;

  const room: RoomState = {
    roomId,
    players: [{ id: hostId, name: hostName, color: COLORS[0], country, position: 1, won: false, ladderCount: 0, snakeCount: 0 }],
    currentIdx: 0,
    started: false,
    gameOver: false,
    hostId,
    lastEvent: `${hostName} created room ${roomId}.`,
    layout: { snakes: {}, ladders: {} },
    mapId: mapId.toLowerCase(),
  };
  rooms.set(roomId, room);
  return room;
}

export function joinRoom(
  room:       RoomState,
  playerId:   string,
  playerName: string,
  country:    string = '',
): { ok: boolean; error?: string } {
  if (room.players.find(p => p.id === playerId)) return { ok: true };
  if (room.started) return { ok: false, error: 'Game already started.' };
  if (room.players.length >= 4) return { ok: false, error: 'Room is full (max 4 players).' };

  room.players.push({
    id:          playerId,
    name:        playerName,
    color:       COLORS[room.players.length],
    country,
    position:    1,
    won:         false,
    ladderCount: 0,
    snakeCount:  0,
  });
  room.lastEvent = `${playerName} joined.`;
  return { ok: true };
}

export function startGame(
  room: RoomState,
  requesterId: string,
): { ok: boolean; error?: string } {
  if (room.hostId !== requesterId) return { ok: false, error: 'Only the host can start.' };
  if (room.players.length < 1) return { ok: false, error: 'No players in room.' };
  if (room.started) return { ok: false, error: 'Game already started.' };

  room.started = true;
  room.currentIdx = 0;
  const mapCfg = getMapById(room.mapId || 'lagos');
  room.layout  = room.mapId === 'lagos' ? generateLayout() : _generateLayoutForMap(mapCfg);
  room.lastEvent = 'Game started! ' + room.players[0].name + ' goes first.';
  return { ok: true };
}

export function rollDice(
  room: RoomState,
  playerId: string,
): { ok: boolean; error?: string; result?: RollResult } {
  if (!room.started) return { ok: false, error: 'Game not started yet.' };
  if (room.gameOver) return { ok: false, error: 'Game is over.' };

  const player = room.players[room.currentIdx];
  if (player.id !== playerId) return { ok: false, error: "It's not your turn." };

  const d1 = Math.floor(Math.random() * 6) + 1;
  const d2 = Math.floor(Math.random() * 6) + 1;
  const total = d1 + d2;
  const rolledTo = player.position + total;

  const result: RollResult = {
    d1, d2, total,
    rolledTo,
    finalPosition: player.position,
    won: false,
    playerId: player.id,
    playerName: player.name,
    message: '',
    xpGained: 0,
  };

  if (rolledTo > 100) {
    result.finalPosition = player.position;
    result.rolledTo = player.position;
    result.message = `${player.name} rolled ${d1}+${d2}=${total} — can't move past 100!`;
    advanceTurn(room);
    room.lastEvent = result.message;
    return { ok: true, result };
  }

  player.position = rolledTo;
  result.finalPosition = rolledTo;

  const { ladders, snakes } = room.layout;
  if (ladders[rolledTo]) {
    const dest = ladders[rolledTo];
    player.position = dest;
    result.ladder = dest;
    result.finalPosition = dest;
    result.xpGained = 5;
    player.ladderCount++;
    result.message = `${player.name} rolled ${d1}+${d2}=${total}, landed on ${rolledTo} — climbed ladder to ${dest}!`;
  } else if (snakes[rolledTo]) {
    const dest = snakes[rolledTo];
    player.position = dest;
    result.snake = dest;
    result.finalPosition = dest;
    result.xpGained = 2;
    player.snakeCount++;
    result.message = `${player.name} rolled ${d1}+${d2}=${total}, landed on ${rolledTo} — bitten by snake, slid to ${dest}!`;
  } else {
    result.message = `${player.name} rolled ${d1}+${d2}=${total}, moved to ${rolledTo}.`;
  }

  room.lastEvent = result.message;

  if (player.position === 100) {
    player.won = true;
    result.won = true;
    result.message += ` 🎉 ${player.name} wins!`;
    room.lastEvent = result.message;
  }

  const remaining = room.players.filter(p => !p.won);
  if (remaining.length <= 1) {
    room.gameOver = true;
  } else {
    advanceTurn(room);
  }

  return { ok: true, result };
}

function advanceTurn(room: RoomState) {
  do {
    room.currentIdx = (room.currentIdx + 1) % room.players.length;
  } while (room.players[room.currentIdx].won);
}

export function removePlayer(room: RoomState, playerId: string): void {
  const idx = room.players.findIndex(p => p.id === playerId);
  if (idx === -1) return;

  const name = room.players[idx].name;
  room.players.splice(idx, 1);
  room.lastEvent = `${name} left.`;

  if (room.players.length === 0) {
    rooms.delete(room.roomId);
    return;
  }

  if (room.hostId === playerId) {
    room.hostId = room.players[0].id;
  }

  if (room.currentIdx >= room.players.length) {
    room.currentIdx = 0;
  }
}

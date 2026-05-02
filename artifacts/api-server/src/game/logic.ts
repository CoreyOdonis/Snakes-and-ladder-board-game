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

export function generateLayout(): Layout {
  const FALLBACK: Layout = {
    ladders: { 2: 38, 7: 14, 8: 31, 15: 26, 28: 84 },
    snakes:  { 16: 6, 46: 25, 48: 30, 49: 11, 62: 19, 64: 60, 74: 53, 89: 68, 99: 80 },
  };

  for (let attempt = 0; attempt < 5000; attempt++) {
    const snakes:  Record<number, number> = {};
    const ladders: Record<number, number> = {};
    const used = new Set<number>([1, 100]);

    // ── 5 ladders ──────────────────────────────────────────────
    // 4 bottoms in 2–50, 1 bottom in 51–75 (for variety)
    const ladderRanges = [[2, 50], [2, 50], [2, 50], [2, 50], [51, 75]];
    let ok = true;
    for (const [lo, hi] of ladderRanges) {
      let placed = false;
      for (let t = 0; t < 300; t++) {
        const bottom = randInt(lo, hi);
        const maxTop = Math.min(99, bottom + 55);
        if (maxTop - bottom < 10) continue;
        const top = randInt(bottom + 10, maxTop);
        if (!used.has(bottom) && !used.has(top)) {
          used.add(bottom); used.add(top);
          ladders[bottom] = top;
          placed = true;
          break;
        }
      }
      if (!placed) { ok = false; break; }
    }
    if (!ok) continue;

    // ── 9 snakes ───────────────────────────────────────────────
    // 7 heads in 30–80, 2 heads in 81–99 (late-game peril)
    const snakeHeadRanges = [
      [30, 80], [30, 80], [30, 80], [30, 80],
      [30, 80], [30, 80], [30, 80],
      [81, 99], [81, 99],
    ];
    for (const [lo, hi] of snakeHeadRanges) {
      let placed = false;
      for (let t = 0; t < 300; t++) {
        const head = randInt(lo, hi);
        const minTail = Math.max(2, head - 55);
        if (head - minTail < 10) continue;
        const tail = randInt(minTail, head - 10);
        if (!used.has(head) && !used.has(tail)) {
          used.add(head); used.add(tail);
          snakes[head] = tail;
          placed = true;
          break;
        }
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
  id: string;
  name: string;
  color: string;
  position: number;
  won: boolean;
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
}

export const rooms = new Map<string, RoomState>();

export function getOrCreateRoom(roomId: string, hostId: string, hostName: string): RoomState {
  const existing = rooms.get(roomId);
  if (existing) return existing;

  const room: RoomState = {
    roomId,
    players: [{ id: hostId, name: hostName, color: COLORS[0], position: 1, won: false }],
    currentIdx: 0,
    started: false,
    gameOver: false,
    hostId,
    lastEvent: `${hostName} created room ${roomId}.`,
    layout: { snakes: {}, ladders: {} },
  };
  rooms.set(roomId, room);
  return room;
}

export function joinRoom(
  room: RoomState,
  playerId: string,
  playerName: string,
): { ok: boolean; error?: string } {
  if (room.players.find(p => p.id === playerId)) return { ok: true };
  if (room.started) return { ok: false, error: 'Game already started.' };
  if (room.players.length >= 4) return { ok: false, error: 'Room is full (max 4 players).' };

  room.players.push({
    id: playerId,
    name: playerName,
    color: COLORS[room.players.length],
    position: 1,
    won: false,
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
  room.layout = generateLayout();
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
    result.message = `${player.name} rolled ${d1}+${d2}=${total}, landed on ${rolledTo} — climbed ladder to ${dest}!`;
  } else if (snakes[rolledTo]) {
    const dest = snakes[rolledTo];
    player.position = dest;
    result.snake = dest;
    result.finalPosition = dest;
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

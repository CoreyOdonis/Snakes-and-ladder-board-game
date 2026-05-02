import type { Layout } from './logic.js';

export interface MapConfig {
  id:          string;
  name:        string;
  emoji:       string;
  description: string;
  flavor:      string;
  unlockXP:    number;
  snakeCount:  number;
  ladderCount: number;
  snakeMinLen: number;
  snakeMaxLen: number;
  ladderMinLen: number;
  ladderMaxLen: number;
}

export const MAPS: MapConfig[] = [
  {
    id:          'lagos',
    name:        'Lagos',
    emoji:       '🇳🇬',
    description: 'The Hustler\'s Board',
    flavor:      'Balanced snakes & ladders for all players.',
    unlockXP:    0,
    snakeCount:  9,
    ladderCount: 5,
    snakeMinLen:  10,
    snakeMaxLen:  55,
    ladderMinLen: 10,
    ladderMaxLen: 55,
  },
  {
    id:          'nairobi',
    name:        'Nairobi',
    emoji:       '🇰🇪',
    description: 'The Safari Gauntlet',
    flavor:      'More snakes, longer drops. Survive if you can.',
    unlockXP:    200,
    snakeCount:  11,
    ladderCount: 4,
    snakeMinLen:  15,
    snakeMaxLen:  65,
    ladderMinLen: 8,
    ladderMaxLen: 38,
  },
  {
    id:          'accra',
    name:        'Accra',
    emoji:       '🇬🇭',
    description: 'The Gold Coast Ride',
    flavor:      'Ladder heaven — climb fast, fall rarely.',
    unlockXP:    400,
    snakeCount:  6,
    ladderCount: 8,
    snakeMinLen:  10,
    snakeMaxLen:  40,
    ladderMinLen: 15,
    ladderMaxLen: 65,
  },
];

export function getMapById(id: string): MapConfig {
  return MAPS.find(m => m.id === (id ?? '').toLowerCase()) ?? MAPS[0];
}

export function getUnlockedMaps(userXP: number): { unlocked: MapConfig[]; locked: MapConfig[] } {
  return {
    unlocked: MAPS.filter(m => userXP >= m.unlockXP),
    locked:   MAPS.filter(m => userXP <  m.unlockXP),
  };
}

/* ─────────────────────────────────────────────
   Flexible layout generator used for all maps.
   Lagos uses the zone-balanced variant in
   logic.ts — the others use this simpler path.
───────────────────────────────────────────── */
function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function hasCycleLocal(
  snakes:  Record<number, number>,
  ladders: Record<number, number>,
): boolean {
  for (const start of [...Object.keys(snakes), ...Object.keys(ladders)].map(Number)) {
    const seen = new Set<number>();
    let pos = start;
    for (let i = 0; i < 60; i++) {
      if (seen.has(pos)) return true;
      seen.add(pos);
      if (ladders[pos])     pos = ladders[pos];
      else if (snakes[pos]) pos = snakes[pos];
      else break;
    }
  }
  return false;
}

export function generateLayoutForMap(cfg: MapConfig): Layout {
  const FALLBACK: Layout = {
    ladders: { 4: 56, 9: 31, 20: 42, 28: 76, 51: 67 },
    snakes:  { 17: 4, 39: 14, 79: 60, 23: 8, 44: 22, 66: 45, 48: 26, 63: 41, 87: 70 },
  };

  for (let attempt = 0; attempt < 600; attempt++) {
    const snakes:  Record<number, number> = {};
    const ladders: Record<number, number> = {};
    const used = new Set<number>([1, 100]);
    let ok = true;

    for (let i = 0; i < cfg.ladderCount; i++) {
      let placed = false;
      for (let t = 0; t < 400; t++) {
        const bottom = randInt(2, Math.min(80, 99 - cfg.ladderMinLen));
        const maxTop = Math.min(99, bottom + cfg.ladderMaxLen);
        if (maxTop - bottom < cfg.ladderMinLen) continue;
        const top = randInt(bottom + cfg.ladderMinLen, maxTop);
        if (!used.has(bottom) && !used.has(top)) {
          used.add(bottom); used.add(top);
          ladders[bottom] = top;
          placed = true; break;
        }
      }
      if (!placed) { ok = false; break; }
    }
    if (!ok) continue;

    for (let i = 0; i < cfg.snakeCount; i++) {
      let placed = false;
      for (let t = 0; t < 400; t++) {
        const head = randInt(cfg.snakeMinLen + 2, 99);
        const minTail = Math.max(2, head - cfg.snakeMaxLen);
        const maxTail = head - cfg.snakeMinLen;
        if (maxTail < minTail) continue;
        const tail = randInt(minTail, maxTail);
        if (!used.has(head) && !used.has(tail)) {
          used.add(head); used.add(tail);
          snakes[head] = tail;
          placed = true; break;
        }
      }
      if (!placed) { ok = false; break; }
    }
    if (!ok) continue;

    if (!hasCycleLocal(snakes, ladders)) return { snakes, ladders };
  }

  return FALLBACK;
}

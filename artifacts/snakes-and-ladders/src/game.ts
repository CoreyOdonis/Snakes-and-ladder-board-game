// @ts-nocheck
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { AfterimagePass } from 'three/examples/jsm/postprocessing/AfterimagePass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { io } from 'socket.io-client';

/* ══════════════════════════════════════════════════════════════
   GAME DATA
══════════════════════════════════════════════════════════════ */
let LADDERS: Record<number,number> = {};
let SNAKES:  Record<number,number> = {};
const DICE_FACE = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

const AFRICAN_CITIES = [
  'Lagos', 'Nairobi', 'Accra', 'Cairo', 'Dakar',
  'Johannesburg', 'Addis Ababa', 'Kigali', 'Abidjan', 'Luanda',
  'Kampala', 'Dar es Salaam', 'Casablanca', 'Tunis', 'Harare',
];

/* ══════════════════════════════════════════════════════════════
   BOARD CONSTANTS
══════════════════════════════════════════════════════════════ */
const BOARD_SIZE      = 10;
const BOARD_THICKNESS = 0.24;
const BOARD_TOP       = BOARD_THICKNESS / 2;
const TOKEN_HEIGHT    = BOARD_TOP + 0.05;

/* ══════════════════════════════════════════════════════════════
   SNAKE SPECIES  [bodyHex, patternHex, eyeHex, tubeRadius]
══════════════════════════════════════════════════════════════ */
/* African-inspired tribal palette: [bodyHex, patternHex, eyeHex, tubeRadius] */
const SNAKE_SPECS = [
  [0xc04010, 0x500c00, 0xffd700, 0.062], // Maasai crimson
  [0xd49010, 0x4a2c00, 0xff4400, 0.070], // Kente gold
  [0x1a3898, 0x080e30, 0xffd700, 0.066], // Indigo Adinkra
  [0x2a7818, 0x0c2e06, 0xffcc00, 0.074], // Savanna green
  [0x101010, 0x060402, 0xff8800, 0.068], // Ebony black
  [0xb85818, 0x401806, 0xffee00, 0.064], // Copper Ashanti
  [0xc04820, 0x501808, 0xf0e000, 0.066], // Burnt-orange Zulu
  [0x601850, 0x220c20, 0xff6060, 0.063], // Deep ndigo purple
  [0x186848, 0x082818, 0xffee00, 0.060], // Kalahari teal
  [0x884010, 0x301206, 0xffe000, 0.072], // Earth terracotta
  [0x285870, 0x0a1e28, 0xffcc00, 0.068], // Blue Nile slate
];

/* ══════════════════════════════════════════════════════════════
   GAME STATE
══════════════════════════════════════════════════════════════ */
const displayPos: Record<string,number>  = {};
let animPlayers:   any[]    = [];
let pendingState:  any      = null;
let animating               = false;
let myRoomId:       string   = '';
let boardBuilt               = false;
let myMoveCount:    number   = 0;
let gameCity:       string   = '';
let pendingAutoJoin: boolean = false;
let selectedMapId:   string  = 'lagos';

interface ClientMap {
  id: string; name: string; emoji: string;
  description: string; flavor: string;
  unlockXP: number; locked: boolean;
}
let availableMaps: ClientMap[] = [
  { id: 'lagos', name: 'Lagos', emoji: '🇳🇬', description: 'The Hustler\'s Board',
    flavor: 'Balanced snakes & ladders for all players.', unlockXP: 0, locked: false },
];
let socket:        any      = null;
let stopConfetti:  (() => void) | null = null;
let audioCtx:      AudioContext | null = null;

/* ── Tournament state ── */
let tournamentState:      any        = null;
let myTournamentName:     string     = '';
let currentTournamentId:  string     = '';
let inTournamentMatch:    boolean    = false;
let tournamentSize:       4 | 8      = 4;

/* ── Player identity ── */
let myCountry:    string = '';

/* ── Session / profile ── */
let sessionToken: string | null = null;
let loggedInUser: {
  userId: number; username: string; avatar: string;
  country: string; xp: number; wins: number; gamesPlayed: number;
} | null = null;

const SESSION_KEY   = 'sal_session_token';
const VISITED_KEY   = 'sal_visited';
const SWATCH_COLORS = ['#c0392b','#d35400','#f39c12','#27ae60','#16a085','#2980b9','#8e44ad','#2c3e50'];
const AVATAR_COLORS = SWATCH_COLORS;

/* ── Avatar catalog (African-inspired, 4 XP tiers) ── */
const AVATARS = [
  // Tier 0 — always unlocked
  { emoji: '🦁', label: 'Lion',      xpReq: 0   },
  { emoji: '🐘', label: 'Elephant',  xpReq: 0   },
  { emoji: '🦅', label: 'Eagle',     xpReq: 0   },
  { emoji: '🦒', label: 'Giraffe',   xpReq: 0   },
  // Tier 1 — 50 XP
  { emoji: '🐆', label: 'Leopard',   xpReq: 50  },
  { emoji: '🦓', label: 'Zebra',     xpReq: 50  },
  { emoji: '🦜', label: 'Parrot',    xpReq: 50  },
  { emoji: '🐊', label: 'Croc',      xpReq: 50  },
  // Tier 2 — 150 XP
  { emoji: '🦏', label: 'Rhino',     xpReq: 150 },
  { emoji: '🦋', label: 'Butterfly', xpReq: 150 },
  { emoji: '🌍', label: 'Africa',    xpReq: 150 },
  { emoji: '🐉', label: 'Dragon',    xpReq: 150 },
  // Tier 3 — 300 XP (rare)
  { emoji: '🌟', label: 'Star',      xpReq: 300 },
  { emoji: '👑', label: 'Crown',     xpReq: 300 },
  { emoji: '⚡', label: 'Storm',     xpReq: 300 },
  { emoji: '🔥', label: 'Fire',      xpReq: 500 },
];

interface CityAvatarDef {
  id: string; city: string; name: string;
  emoji: string; color: string; description: string; unlockXP: number;
}
const CITY_AVATARS: CityAvatarDef[] = [
  { id: 'lagos_hustler',    city: 'lagos',   name: 'Lagos Hustler',
    emoji: '🦁', color: '#e07820',
    description: 'The street-smart lion of Lagos. Fearless and unstoppable.',
    unlockXP: 0 },
  { id: 'nairobi_explorer', city: 'nairobi', name: 'Nairobi Explorer',
    emoji: '🐘', color: '#4a7048',
    description: 'Wise elephant of the Savanna. Patient, powerful, enduring.',
    unlockXP: 200 },
  { id: 'accra_trader',     city: 'accra',   name: 'Accra Gold Trader',
    emoji: '🦅', color: '#d4980a',
    description: 'The golden eagle of the Gold Coast. Swift and sovereign.',
    unlockXP: 400 },
];

let selectedAvatarEmoji = AVATARS[0].emoji;
let selectedAvatarColor = SWATCH_COLORS[5];

/* Parse stored avatar string ("🦁|#2980b9", "#hex", or "auto") */
function parseAvatar(stored: string, username = ''): { emoji: string; color: string } {
  if (stored && stored.includes('|')) {
    const [e, c] = stored.split('|', 2);
    return { emoji: e || '🦁', color: c || SWATCH_COLORS[5] };
  }
  if (stored && stored.startsWith('#')) return { emoji: '🦁', color: stored };
  const fallback = username
    ? SWATCH_COLORS[(username.charCodeAt(0) || 0) % SWATCH_COLORS.length]
    : SWATCH_COLORS[5];
  return { emoji: '🦁', color: fallback };
}

function encodeAvatar(emoji: string, color: string): string {
  return `${emoji}|${color}`;
}

/* Apply avatar to any circle element */
function applyAvatarToEl(el: HTMLElement, stored: string, username = ''): void {
  const { emoji, color } = parseAvatar(stored, username);
  el.textContent = emoji;
  el.style.background = color;
  el.classList.add('av-emoji');
}

function resolveAvatarColor(username: string, storedAvatar = 'auto'): string {
  return parseAvatar(storedAvatar, username).color;
}
function avatarColor(name: string): string { return resolveAvatarColor(name); }

/* ══════════════════════════════════════════════════════════════
   THREE.JS STATE
══════════════════════════════════════════════════════════════ */
let scene:    THREE.Scene;
let camera:   THREE.PerspectiveCamera;
let renderer: THREE.WebGLRenderer;
const playerTokens: Record<string, THREE.Group> = {};

// Post-processing
let composer:       any = null;
let afterimagePass: any = null;

// Camera shake
const CAMERA_BASE = new THREE.Vector3(0, 16, 11.5);
let shakeAmp   = 0;

// Dust particles
let dustPoints: THREE.Points | null = null;
let dustVel:    Float32Array | null = null;

/* ══════════════════════════════════════════════════════════════
   COORDINATE MAPPING
══════════════════════════════════════════════════════════════ */
function cellToGrid(n: number) {
  const idx = n - 1;
  const row = Math.floor(idx / 10);
  const col = row % 2 === 0 ? idx % 10 : 9 - (idx % 10);
  return { col, row };
}

function cellToPos(n: number): THREE.Vector3 {
  const { col, row } = cellToGrid(n);
  return new THREE.Vector3((col + 0.5) - 5, TOKEN_HEIGHT, 4.5 - row);
}

/* ══════════════════════════════════════════════════════════════
   PROCEDURAL TEXTURES
══════════════════════════════════════════════════════════════ */
function hexToRgb(hex: number) {
  return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255] as const;
}

function makeWoodCanvas(dark: number, mid: number, light: number, sz = 512): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = sz;
  const ctx = c.getContext('2d')!;
  const [mr, mg, mb] = hexToRgb(mid);
  ctx.fillStyle = `rgb(${mr},${mg},${mb})`;
  ctx.fillRect(0, 0, sz, sz);
  for (let i = 0; i < 70; i++) {
    const x  = Math.random() * sz * 1.3 - sz * 0.15;
    const a1 = (Math.random() - 0.5) * sz * 0.45;
    const a2 = (Math.random() - 0.5) * sz * 0.25;
    const [dr, dg, db] = hexToRgb(dark);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + a1, sz / 3, x - a1 * 0.6, sz * 2 / 3, x + a2, sz);
    ctx.strokeStyle = `rgba(${dr},${dg},${db},${0.07 + Math.random() * 0.20})`;
    ctx.lineWidth = Math.random() * 2.8 + 0.4;
    ctx.stroke();
  }
  for (let i = 0; i < 18; i++) {
    const x = Math.random() * sz;
    const [lr, lg, lb] = hexToRgb(light);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + (Math.random() - 0.5) * 40, sz);
    ctx.strokeStyle = `rgba(${lr},${lg},${lb},${0.04 + Math.random() * 0.07})`;
    ctx.lineWidth = Math.random() * 1.8 + 0.3;
    ctx.stroke();
  }
  return c;
}

function makeWoodTex(dark: number, mid: number, light: number, sz = 512, rU = 2, rV = 2): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(makeWoodCanvas(dark, mid, light, sz));
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rU, rV);
  return tex;
}

function makeBoardTexture(): THREE.CanvasTexture {
  const SZ = 1024, CS = SZ / 10;
  const c = document.createElement('canvas');
  c.width = c.height = SZ;
  const ctx = c.getContext('2d')!;
  // African warm palette — alternating per row [primary, secondary]
  const ROW_COLORS = [
    ['#b83c14','#d05020'], // terracotta red
    ['#c49010','#dca820'], // harvest gold
    ['#7a1810','#962018'], // deep crimson
    ['#6a5810','#887020'], // olive khaki
    ['#165040','#207858'], // forest green
    ['#b83c18','#cc5028'], // burnt orange
    ['#1a2878','#243090'], // Adinkra indigo
    ['#8c4810','#aa6018'], // copper bronze
    ['#186028','#208034'], // savanna green
    ['#b07010','#c88820'], // ochre gold
  ];
  const LS = new Set(Object.keys(LADDERS).map(Number));
  const LE = new Set(Object.values(LADDERS));
  const SH = new Set(Object.keys(SNAKES).map(Number));
  const ST = new Set(Object.values(SNAKES));
  // ── Correct Y mapping ──────────────────────────────────────
  // Three.js CanvasTexture has flipY=true: canvas Y=0 (top) → UV Y=1 → BACK of board.
  // cellToPos puts row-0 (cells 1-10) at z=+4.5 (FRONT).
  // So we must draw row-0 at the canvas BOTTOM: ty = (9 - row) * CS.

  ctx.textBaseline = 'top';
  for (let n = 1; n <= 100; n++) {
    const { col, row } = cellToGrid(n);
    const tx = col * CS;
    const ty = (9 - row) * CS;   // ← FLIPPED: row 0 → canvas bottom → board front

    // Base cell color
    let bg = ROW_COLORS[row][col % 2 === 0 ? 0 : 1];
    let isSpecial = false;
    if      (n === 1)       { bg = '#1a6e28'; isSpecial = true; } // START  – vivid savanna green
    else if (n === 100)     { bg = '#c8980a'; isSpecial = true; } // GOAL   – kente gold (brighter)
    else if (LS.has(n))     { bg = '#a07808'; isSpecial = true; } // ladder base – gold
    else if (LE.has(n))     { bg = '#7a5c06'; isSpecial = true; } // ladder top  – dark gold
    else if (SH.has(n))     { bg = '#880808'; isSpecial = true; } // snake head  – deep red
    else if (ST.has(n))     { bg = '#b03414'; isSpecial = true; } // snake tail  – burnt

    ctx.fillStyle = bg;
    ctx.fillRect(tx, ty, CS, CS);

    // ── Kente-inspired geometric overlay ──────────────────────
    const tc = CS * 0.20;

    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.moveTo(tx,ty); ctx.lineTo(tx+tc,ty); ctx.lineTo(tx,ty+tc); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(tx+CS,ty+CS); ctx.lineTo(tx+CS-tc,ty+CS); ctx.lineTo(tx+CS,ty+CS-tc); ctx.closePath(); ctx.fill();

    ctx.fillStyle = 'rgba(255,220,80,0.12)';
    ctx.beginPath(); ctx.moveTo(tx+CS,ty); ctx.lineTo(tx+CS-tc,ty); ctx.lineTo(tx+CS,ty+tc); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(tx,ty+CS); ctx.lineTo(tx+tc,ty+CS); ctx.lineTo(tx,ty+CS-tc); ctx.closePath(); ctx.fill();

    // Center diamond accent
    const cxD = tx + CS/2, cyD = ty + CS/2, dd = CS * 0.14;
    ctx.fillStyle = isSpecial ? 'rgba(255,255,255,0.22)' : 'rgba(255,220,80,0.13)';
    ctx.beginPath();
    ctx.moveTo(cxD, cyD - dd); ctx.lineTo(cxD + dd, cyD);
    ctx.lineTo(cxD, cyD + dd); ctx.lineTo(cxD - dd, cyD);
    ctx.closePath(); ctx.fill();

    // ── Special tile decorations ───────────────────────────────
    if (n === 1) {
      // Radiating arcs — "start" pulse
      ctx.strokeStyle = 'rgba(100,255,140,0.35)';
      ctx.lineWidth = 1.5;
      for (const r of [CS * 0.22, CS * 0.34]) {
        ctx.beginPath(); ctx.arc(cxD, cyD, r, 0, Math.PI * 2); ctx.stroke();
      }
    } else if (n === 100) {
      // 8-point star burst — "goal" glory
      ctx.fillStyle = 'rgba(255,230,60,0.40)';
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
        const r2 = i % 2 === 0 ? CS * 0.36 : CS * 0.20;
        i === 0 ? ctx.moveTo(cxD + Math.cos(a)*r2, cyD + Math.sin(a)*r2)
                : ctx.lineTo(cxD + Math.cos(a)*r2, cyD + Math.sin(a)*r2);
      }
      ctx.closePath(); ctx.fill();
    }

    // Double border
    ctx.strokeStyle = n === 1 || n === 100
      ? 'rgba(255,230,60,0.70)' : 'rgba(10,4,2,0.55)';
    ctx.lineWidth = n === 1 || n === 100 ? 3 : 2;
    ctx.strokeRect(tx + 1, ty + 1, CS - 2, CS - 2);
    ctx.strokeStyle = 'rgba(255,200,60,0.22)';
    ctx.lineWidth = 1;
    ctx.strokeRect(tx + 3.5, ty + 3.5, CS - 7, CS - 7);

    // Cell number
    ctx.fillStyle = n === 1 || n === 100
      ? 'rgba(255,255,200,1.0)' : 'rgba(255,240,190,0.95)';
    ctx.font = `bold ${Math.round(CS * 0.21)}px Georgia, 'Times New Roman', serif`;
    ctx.textAlign = 'right';
    ctx.fillText(String(n), tx + CS - 5, ty + 5);

    // "START" / "GOAL" sub-labels
    if (n === 1 || n === 100) {
      ctx.fillStyle = n === 1 ? 'rgba(160,255,180,0.92)' : 'rgba(255,230,80,0.92)';
      ctx.font = `bold ${Math.round(CS * 0.155)}px Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.fillText(n === 1 ? 'START' : 'GOAL', cxD, ty + CS * 0.54);
      ctx.textAlign = 'right'; // reset
    }
  }
  return new THREE.CanvasTexture(c);
}

/* Tribal snake texture — bold Kente/Ankara-inspired diamond chevrons */
function makeSnakeTex(bodyHex: number, patHex: number): THREE.CanvasTexture {
  const SZ = 256;
  const c = document.createElement('canvas');
  c.width = c.height = SZ;
  const ctx = c.getContext('2d')!;
  const [br, bg2, bb] = hexToRgb(bodyHex);
  const [pr, pg, pb] = hexToRgb(patHex);

  // Base fill
  ctx.fillStyle = `rgb(${br},${bg2},${bb})`;
  ctx.fillRect(0, 0, SZ, SZ);

  // Bold horizontal stripe bands (every 3rd stripe = pattern color)
  const BH = 20;
  for (let y = 0; y < SZ; y += BH) {
    const band = Math.floor(y / BH) % 3;
    if (band === 0) {
      ctx.fillStyle = `rgba(${pr},${pg},${pb},0.88)`;
      ctx.fillRect(0, y, SZ, BH * 0.42);
    }
  }

  // Diamond chevron grid
  const DW = 22, DH = 18;
  for (let ry = -1; ry < SZ / DH + 2; ry++) {
    for (let rx = -1; rx < SZ / DW + 2; rx++) {
      const xOff = ry % 2 === 0 ? 0 : DW / 2;
      const cx2 = rx * DW + xOff, cy2 = ry * DH;
      ctx.beginPath();
      ctx.moveTo(cx2, cy2 - DH * 0.5);
      ctx.lineTo(cx2 + DW * 0.5, cy2);
      ctx.lineTo(cx2, cy2 + DH * 0.5);
      ctx.lineTo(cx2 - DW * 0.5, cy2);
      ctx.closePath();
      ctx.strokeStyle = `rgba(${pr},${pg},${pb},0.60)`;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }

  // Gold beadwork accent dots (African beadwork aesthetic)
  const DS = 32;
  for (let dy = DS / 2; dy < SZ; dy += DS) {
    for (let dx = DS / 2; dx < SZ; dx += DS) {
      ctx.beginPath();
      ctx.arc(dx, dy, 2.8, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,220,80,0.75)';
      ctx.fill();
    }
  }

  // Thin highlight stripe
  for (let y = 0; y < SZ; y += BH) {
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.fillRect(0, y + BH * 0.45, SZ, BH * 0.12);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 1);
  return tex;
}

/* Procedural surface-imperfection roughness map with micro-scratches */
function makeScratchTex(sz = 512): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = sz;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#888'; // mid gray = neutral roughness
  ctx.fillRect(0, 0, sz, sz);
  // Fine scratches
  for (let i = 0; i < 55; i++) {
    const x0 = Math.random() * sz, y0 = Math.random() * sz;
    const len = Math.random() * 90 + 10;
    const ang = Math.random() * Math.PI * 2;
    const bright = Math.random() > 0.5;
    const a = 0.04 + Math.random() * 0.12;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0 + Math.cos(ang) * len, y0 + Math.sin(ang) * len);
    ctx.strokeStyle = bright ? `rgba(220,220,220,${a})` : `rgba(40,40,40,${a})`;
    ctx.lineWidth = Math.random() * 1.2 + 0.2;
    ctx.stroke();
  }
  // Smudges / worn patches
  for (let i = 0; i < 14; i++) {
    const x = Math.random() * sz, y = Math.random() * sz;
    const r = Math.random() * 35 + 8;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const dark = Math.random() > 0.5;
    g.addColorStop(0, dark ? 'rgba(50,50,50,0.07)' : 'rgba(200,200,200,0.07)');
    g.addColorStop(1, 'rgba(128,128,128,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  return new THREE.CanvasTexture(c);
}

/* ══════════════════════════════════════════════════════════════
   SCENE INIT
══════════════════════════════════════════════════════════════ */
function initScene() {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const W = canvas.clientWidth  || window.innerWidth;
  const H = canvas.clientHeight || window.innerHeight;

  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(W, H, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.60;

  camera = new THREE.PerspectiveCamera(40, W / H, 0.1, 100);
  camera.position.copy(CAMERA_BASE);
  camera.lookAt(0, 0, -0.5);

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0c0704); // deep warm African earth

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmrem.dispose();

  setupLights();
  createTable();
  createBoard();
  createSnakes();
  createLadders();
  createDustParticles();

  /* ── Post-processing pipeline ───────────────────────────── */
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));

  // Subtle bloom: only blows out the brightest specular hot-spots
  const bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.08, 0.20, 0.92);
  composer.addPass(bloom);

  // Depth of field — camera at (0,16,11.5), board centre ≈ 20 world-units away
  const bokeh = new BokehPass(scene, camera, { focus: 20.0, aperture: 0.000019, maxblur: 0.007 });
  composer.addPass(bokeh);

  // After-image (motion blur during dice roll); damp=0 = no smear at rest
  afterimagePass = new AfterimagePass(0.0);
  composer.addPass(afterimagePass);

  // Final sRGB output pass
  composer.addPass(new OutputPass());

  /* ── Render loop ────────────────────────────────────────── */
  (function loop() {
    requestAnimationFrame(loop);

    // Camera shake (decays exponentially)
    if (shakeAmp > 0.0003) {
      const t = performance.now() * 0.013;
      camera.position.x = CAMERA_BASE.x + Math.sin(t * 13.7) * shakeAmp;
      camera.position.y = CAMERA_BASE.y + Math.sin(t *  9.1) * shakeAmp * 0.35;
      camera.position.z = CAMERA_BASE.z + Math.cos(t * 11.3) * shakeAmp;
      shakeAmp *= 0.86;
    } else {
      camera.position.copy(CAMERA_BASE);
      shakeAmp = 0;
    }

    // Animate dust particles
    if (dustPoints && dustVel) {
      const pos = dustPoints.geometry.attributes.position.array as Float32Array;
      const N3  = pos.length;
      for (let i = 0; i < N3; i += 3) {
        pos[i]   += dustVel[i];
        pos[i+1] += dustVel[i+1];
        pos[i+2] += dustVel[i+2];
        dustVel[i]   += (Math.random() - 0.5) * 0.00018;
        dustVel[i+1] += (Math.random() - 0.5) * 0.00007;
        dustVel[i+2] += (Math.random() - 0.5) * 0.00018;
        dustVel[i]   = Math.max(-0.003, Math.min(0.003, dustVel[i]));
        dustVel[i+1] = Math.max(-0.0012, Math.min(0.0012, dustVel[i+1]));
        dustVel[i+2] = Math.max(-0.003, Math.min(0.003, dustVel[i+2]));
        if (pos[i]   >  9) pos[i]   = -9;
        if (pos[i]   < -9) pos[i]   =  9;
        if (pos[i+1] > 13) pos[i+1] =  0.4;
        if (pos[i+1] <  0.4) pos[i+1] = 13;
        if (pos[i+2] >  9) pos[i+2] = -9;
        if (pos[i+2] < -9) pos[i+2] =  9;
      }
      dustPoints.geometry.attributes.position.needsUpdate = true;
    }

    composer.render();
  })();

  window.addEventListener('resize', () => {
    const cW = canvas.clientWidth, cH = canvas.clientHeight;
    camera.aspect = cW / cH;
    camera.updateProjectionMatrix();
    renderer.setSize(cW, cH, false);
    composer.setSize(cW, cH);
  });
}

/* ══════════════════════════════════════════════════════════════
   DUST PARTICLES  (suspended in light beam above board)
══════════════════════════════════════════════════════════════ */
function createDustParticles() {
  const N = 320;
  const pos = new Float32Array(N * 3);
  const vel = new Float32Array(N * 3);

  // Key light comes from (8, 20, 14); scatter particles in a cone below it
  for (let i = 0; i < N; i++) {
    const r   = Math.random();
    const px  = (Math.random() - 0.5) * 16;
    const py  = 0.3 + Math.pow(Math.random(), 0.7) * 13; // denser near board
    const pz  = (Math.random() - 0.5) * 16;
    pos[i*3]   = px;
    pos[i*3+1] = py;
    pos[i*3+2] = pz;
    vel[i*3]   = (Math.random() - 0.5) * 0.0018;
    vel[i*3+1] = (Math.random() - 0.5) * 0.0007;
    vel[i*3+2] = (Math.random() - 0.5) * 0.0018;
  }

  dustVel = vel;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));

  const mat = new THREE.PointsMaterial({
    size: 0.038,
    color: 0xffe4a0,
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  });

  dustPoints = new THREE.Points(geo, mat);
  scene.add(dustPoints);
}

/* ══════════════════════════════════════════════════════════════
   CAMERA SHAKE
══════════════════════════════════════════════════════════════ */
function triggerCameraShake(amplitude = 0.07) {
  shakeAmp = Math.max(shakeAmp, amplitude);
}

/* ══════════════════════════════════════════════════════════════
   LIGHTING
══════════════════════════════════════════════════════════════ */
function setupLights() {
  scene.add(new THREE.HemisphereLight(0xfff0d8, 0x503020, 0.10));

  const key = new THREE.DirectionalLight(0xfff4e0, 0.65);
  key.position.set(8, 20, 14);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = key.shadow.camera.bottom = -9;
  key.shadow.camera.right = key.shadow.camera.top = 9;
  key.shadow.camera.far = 45;
  key.shadow.bias = -0.001;
  scene.add(key);

  const fill = new THREE.PointLight(0xff5c14, 0.30, 28, 2);
  fill.position.set(-8, 9, -4);
  scene.add(fill);

  const rim = new THREE.PointLight(0x3060c0, 0.18, 22, 2);
  rim.position.set(7, 6, -10);
  scene.add(rim);

  const upl = new THREE.PointLight(0xffd070, 0.10, 12, 2);
  upl.position.set(0, -2, 0);
  scene.add(upl);

  // Volumetric-style gobo spots to suggest beam shafts
  const spotA = new THREE.SpotLight(0xffecc0, 0.35, 30, Math.PI / 9, 0.55, 2);
  spotA.position.set(6, 18, 10);
  spotA.target.position.set(0, 0, 0);
  scene.add(spotA); scene.add(spotA.target);

  const spotB = new THREE.SpotLight(0xc0d8ff, 0.16, 22, Math.PI / 10, 0.6, 2);
  spotB.position.set(-6, 14, -8);
  spotB.target.position.set(0, 0, 0);
  scene.add(spotB); scene.add(spotB.target);
}

/* ══════════════════════════════════════════════════════════════
   TABLE
══════════════════════════════════════════════════════════════ */
function createTable() {
  const tex = makeWoodTex(0x180800, 0x341206, 0x58200c, 512, 5, 5); // African mahogany table
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.88, metalness: 0, envMapIntensity: 0.35 });
  const tbl = new THREE.Mesh(new THREE.PlaneGeometry(50, 50), mat);
  tbl.rotation.x = -Math.PI / 2;
  tbl.position.y = -BOARD_THICKNESS / 2 - 0.004;
  tbl.receiveShadow = true;
  scene.add(tbl);
}

/* ══════════════════════════════════════════════════════════════
   BOARD
══════════════════════════════════════════════════════════════ */
function createBoard() {
  const sideTex = makeWoodTex(0x3a0c06, 0x6a2010, 0x8a3a1c, 256, 3, 1); // African ebony board sides
  const sideMat = new THREE.MeshStandardMaterial({ map: sideTex, roughness: 0.75, metalness: 0.0, envMapIntensity: 0.15 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(BOARD_SIZE, BOARD_THICKNESS, BOARD_SIZE), sideMat);
  body.castShadow = true;
  body.receiveShadow = true;
  scene.add(body);

  // Playing surface with micro-scratch roughness map for realism
  const surfTex    = makeBoardTexture();
  const scratchTex = makeScratchTex(512);
  const surfMat = new THREE.MeshStandardMaterial({
    map: surfTex,
    roughness: 0.72,
    metalness: 0.0,
    envMapIntensity: 0.10,
    roughnessMap: scratchTex,
  });
  const surf = new THREE.Mesh(new THREE.PlaneGeometry(BOARD_SIZE, BOARD_SIZE), surfMat);
  surf.rotation.x = -Math.PI / 2;
  surf.position.y = BOARD_TOP + 0.003;
  surf.receiveShadow = true;
  scene.add(surf);

  // Gold border frame
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xd4a020, roughness: 0.35, metalness: 0.82, envMapIntensity: 0.5 });
  const BW = 0.14, BH = BOARD_THICKNESS * 0.55;
  [
    { p: [0, 0, 5 + BW / 2],    s: [BOARD_SIZE + BW * 2, BH, BW] },
    { p: [0, 0, -(5 + BW / 2)], s: [BOARD_SIZE + BW * 2, BH, BW] },
    { p: [5 + BW / 2, 0, 0],    s: [BW, BH, BOARD_SIZE] },
    { p: [-(5 + BW / 2), 0, 0], s: [BW, BH, BOARD_SIZE] },
  ].forEach(({ p, s }) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(...(s as [number,number,number])), goldMat);
    m.position.set(p[0], p[1] + BOARD_TOP * 0.3, p[2]);
    m.castShadow = true;
    scene.add(m);
  });

  const ornMat = new THREE.MeshStandardMaterial({ color: 0xc89018, roughness: 0.40, metalness: 0.88, envMapIntensity: 0.5 });
  for (const [sx, sz] of [[-1,-1],[-1,1],[1,-1],[1,1]] as [number,number][]) {
    const orn = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10), ornMat);
    orn.position.set(sx * (5 + BW / 2), BOARD_TOP + 0.06, sz * (5 + BW / 2));
    scene.add(orn);
  }
}

/* ══════════════════════════════════════════════════════════════
   SNAKES
══════════════════════════════════════════════════════════════ */
function createSnakes() {
  Object.entries(SNAKES).forEach(([h, t], i) => makeSnake(+h, +t, i));
}

function makeSnake(headCell: number, tailCell: number, idx: number) {
  const [bodyHex, patHex, eyeHex, tubeR] = SNAKE_SPECS[idx % SNAKE_SPECS.length] as [number,number,number,number];

  const hP = cellToPos(headCell).clone();
  const tP = cellToPos(tailCell).clone();
  hP.y = BOARD_TOP + tubeR * 1.3;
  tP.y = BOARD_TOP + tubeR * 0.35;

  const dx = tP.x - hP.x, dz = tP.z - hP.z;
  const len = Math.sqrt(dx * dx + dz * dz);
  const pX = -dz / len, pZ = dx / len; // perpendicular unit vector

  // Board boundary clamp — keep body inside board with a margin = tube radius
  const MARGIN = tubeR + 0.18;
  const clampX = (v: number) => Math.max(-5 + MARGIN, Math.min(5 - MARGIN, v));
  const clampZ = (v: number) => Math.max(-5 + MARGIN, Math.min(5 - MARGIN, v));

  // 1–3 S-bends chosen randomly; longer snakes get more bends
  const bends = len > 5 ? 2 + Math.floor(Math.random() * 2)
              : len > 2.5 ? 1 + Math.floor(Math.random() * 2)
              : 1;

  // Max lateral amplitude — scales with available space, capped to prevent board exit
  const maxAmp = Math.min(1.6, 0.35 + len * 0.18 + Math.random() * 0.55);

  // Build waypoints: head → (bends × 2 interior CPs) → tail
  const pts: THREE.Vector3[] = [hP];
  const steps = bends * 2;
  for (let i = 0; i < steps; i++) {
    const t      = (i + 1) / (steps + 1);
    const side   = i % 2 === 0 ? 1 : -1;
    // Taper amplitude toward the tail so it narrows gracefully
    const taper  = 1 - t * 0.35;
    const amp    = maxAmp * taper * (0.65 + Math.random() * 0.55);
    const rawX   = hP.x + dx * t + pX * amp * side;
    const rawZ   = hP.z + dz * t + pZ * amp * side;
    // Vary height slightly for a 3-D coiling feel
    const fy     = 0.55 + (1 - t) * 0.5 + Math.random() * 0.25;
    pts.push(new THREE.Vector3(clampX(rawX), BOARD_TOP + tubeR * fy, clampZ(rawZ)));
  }
  pts.push(tP);

  const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.5);
  const tubeSegments = 40 + bends * 20;
  const tubeGeo = new THREE.TubeGeometry(curve, tubeSegments, tubeR, 12, false);
  const snakeTex = makeSnakeTex(bodyHex, patHex);
  const bodyMat = new THREE.MeshStandardMaterial({
    map: snakeTex, color: new THREE.Color(bodyHex),
    roughness: 0.52, metalness: 0.10, envMapIntensity: 0.6,
  });
  const tube = new THREE.Mesh(tubeGeo, bodyMat);
  tube.castShadow = true;
  tube.receiveShadow = true;
  scene.add(tube);

  const headMat = new THREE.MeshStandardMaterial({
    map: snakeTex, color: bodyHex, roughness: 0.44, metalness: 0.12, envMapIntensity: 0.8,
  });
  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(tubeR * 1.55, 14, 10), headMat);
  // Direction the head faces: away from the first interior control point
  const headDir = new THREE.Vector3(
    hP.x - pts[1].x, 0, hP.z - pts[1].z
  ).normalize();
  headMesh.position.copy(hP).addScaledVector(headDir, tubeR * 0.5);
  headMesh.scale.set(1.0, 0.68, 1.45);
  headMesh.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 0, -1), headDir.clone().setY(0).normalize());
  headMesh.castShadow = true;
  scene.add(headMesh);

  const sideV = new THREE.Vector3(-headDir.z, 0, headDir.x).normalize();
  for (const side of [-1, 1]) {
    const eBase = headMesh.position.clone()
      .addScaledVector(headDir, tubeR * 0.55)
      .addScaledVector(sideV, tubeR * 0.9 * side)
      .add(new THREE.Vector3(0, tubeR * 0.38, 0));

    const sock = new THREE.Mesh(
      new THREE.SphereGeometry(tubeR * 0.46, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0x060606, roughness: 0.25, metalness: 0.1 })
    );
    sock.position.copy(eBase);
    scene.add(sock);

    const iris = new THREE.Mesh(new THREE.SphereGeometry(tubeR * 0.38, 8, 8),
      new THREE.MeshStandardMaterial({ color: eyeHex, roughness: 0.15, metalness: 0.1, envMapIntensity: 0.4 }));
    iris.position.copy(eBase).addScaledVector(headDir, tubeR * 0.08);
    scene.add(iris);

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(tubeR * 0.16, 6, 6),
      new THREE.MeshStandardMaterial({ color: 0x010101, roughness: 0.2 }));
    pupil.position.copy(eBase).addScaledVector(headDir, tubeR * 0.14);
    pupil.scale.y = 0.2;
    scene.add(pupil);

    const spec = new THREE.Mesh(new THREE.SphereGeometry(tubeR * 0.10, 6, 6),
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.8, roughness: 0 }));
    spec.position.copy(eBase).addScaledVector(headDir, tubeR * 0.18).add(new THREE.Vector3(0, tubeR * 0.14, 0));
    scene.add(spec);
  }

  const tongueMat = new THREE.MeshStandardMaterial({ color: 0xcc1010, roughness: 0.5 });
  const tongueBase = headMesh.position.clone().addScaledVector(headDir, tubeR * 1.6);
  const tongueMid  = tongueBase.clone().addScaledVector(headDir, tubeR * 0.9);
  for (const side of [-1, 1]) {
    const tip = tongueMid.clone()
      .addScaledVector(headDir, tubeR * 0.7)
      .addScaledVector(sideV, tubeR * 0.45 * side);
    scene.add(new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.LineCurve3(tongueBase.clone(), tip), 4, tubeR * 0.055, 4, false),
      tongueMat));
  }

  // Direction the tail cone points: away from the last interior control point
  const tailDir = new THREE.Vector3(
    tP.x - pts[pts.length - 2].x, 0, tP.z - pts[pts.length - 2].z
  ).normalize();
  const tailCone = new THREE.Mesh(
    new THREE.ConeGeometry(tubeR * 0.7, tubeR * 2.2, 8),
    new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.6, metalness: 0.05 })
  );
  tailCone.position.copy(tP).addScaledVector(tailDir, tubeR * 1.1);
  tailCone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tailDir);
  tailCone.castShadow = true;
  scene.add(tailCone);
}

/* ══════════════════════════════════════════════════════════════
   LADDERS
══════════════════════════════════════════════════════════════ */
function createLadders() {
  Object.entries(LADDERS).forEach(([f, t]) => makeLadder(+f, +t));
}

function makeLadder(fromCell: number, toCell: number) {
  const fP = cellToPos(fromCell).clone();
  const tP = cellToPos(toCell).clone();
  fP.y = tP.y = BOARD_TOP + 0.04;

  const dx = tP.x - fP.x, dz = tP.z - fP.z;
  const len = Math.sqrt(dx * dx + dz * dz);
  const pX = -dz / len, pZ = dx / len;

  const RAIL_SEP = 0.19, RAIL_R = 0.026, RUNG_R = 0.019, ARC_H = 0.07;

  const railTex = makeWoodTex(0x2a0e00, 0x6a2e10, 0x9a4e20, 256, 1, 6);
  const railMat = new THREE.MeshStandardMaterial({ map: railTex, roughness: 0.72, metalness: 0, envMapIntensity: 0.35 });
  const rungMat = new THREE.MeshStandardMaterial({ color: 0x8a4818, roughness: 0.78, metalness: 0.02 });
  const boltMat = new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.55, metalness: 0.80, envMapIntensity: 0.4 });
  const hlMat   = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.3, roughness: 0 });

  for (const side of [-1, 1]) {
    const o  = RAIL_SEP * side;
    const r0 = new THREE.Vector3(fP.x + pX * o, fP.y, fP.z + pZ * o);
    const r1 = new THREE.Vector3(tP.x + pX * o, tP.y, tP.z + pZ * o);
    const rM = r0.clone().lerp(r1, 0.5); rM.y += ARC_H;
    const rail = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(r0, rM, r1), 24, RAIL_R, 8, false), railMat);
    rail.castShadow = rail.receiveShadow = true;
    scene.add(rail);
    for (const ep of [r0, r1]) {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(RAIL_R * 1.3, 7, 7), railMat);
      cap.position.copy(ep); scene.add(cap);
    }
  }

  const rungCount = Math.max(3, Math.floor(len * 1.9));
  for (let i = 1; i < rungCount; i++) {
    const t = i / rungCount;
    const arcY = fP.y + Math.sin(Math.PI * t) * ARC_H;
    const cx = fP.x + dx * t, cz = fP.z + dz * t;
    const r0 = new THREE.Vector3(cx + pX * RAIL_SEP, arcY, cz + pZ * RAIL_SEP);
    const r1 = new THREE.Vector3(cx - pX * RAIL_SEP, arcY, cz - pZ * RAIL_SEP);
    scene.add(cylBetween(r0, r1, RUNG_R, rungMat));
    for (const bp of [r0, r1]) {
      const bolt = new THREE.Mesh(new THREE.SphereGeometry(RAIL_R * 1.55, 7, 7), boltMat);
      bolt.position.copy(bp); scene.add(bolt);
      const hl = new THREE.Mesh(new THREE.SphereGeometry(RAIL_R * 0.5, 5, 5), hlMat);
      hl.position.copy(bp).add(new THREE.Vector3(0, RAIL_R * 1.3, 0)); scene.add(hl);
    }
  }
}

function cylBetween(a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), mat);
  mesh.position.copy(mid);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  mesh.castShadow = true;
  return mesh;
}

/* ══════════════════════════════════════════════════════════════
   PLAYER TOKENS  — flat disc (Mancala / Warri game-piece style)
══════════════════════════════════════════════════════════════ */
function makeToken(colorHex: number): THREE.Group {
  const group = new THREE.Group();
  const col   = new THREE.Color(colorHex);

  // Wide flat base disc
  const baseMat = new THREE.MeshPhysicalMaterial({
    color: col, roughness: 0.22, metalness: 0.50,
    clearcoat: 0.9, clearcoatRoughness: 0.04,
    envMapIntensity: 0.8,
  });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.23, 0.09, 24), baseMat);
  base.position.y = 0.045; base.castShadow = true; group.add(base);

  // Raised decorative rim ring (darker tone)
  const rimColor = col.clone().multiplyScalar(0.55);
  const rimMat = new THREE.MeshStandardMaterial({ color: rimColor, roughness: 0.28, metalness: 0.65 });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.022, 8, 28), rimMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.092; rim.castShadow = true; group.add(rim);

  // Top face — slightly lighter, high gloss
  const topColor = col.clone().multiplyScalar(1.25);
  const topMat = new THREE.MeshPhysicalMaterial({
    color: topColor, roughness: 0.08, metalness: 0.35,
    clearcoat: 1.0, clearcoatRoughness: 0.02,
    envMapIntensity: 1.1,
  });
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.012, 24), topMat);
  top.position.y = 0.096; group.add(top);

  // Centre emboss dot
  const dotMat = new THREE.MeshStandardMaterial({ color: rimColor, roughness: 0.18, metalness: 0.7 });
  const dot = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.008, 16), dotMat);
  dot.position.y = 0.104; group.add(dot);

  // Specular highlight
  const hl = new THREE.Mesh(
    new THREE.SphereGeometry(0.036, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.55, roughness: 0 })
  );
  hl.position.set(0.055, 0.108, 0.055); group.add(hl);
  return group;
}

function ensureToken(player: any) {
  if (playerTokens[player.id]) return;
  if (!scene) return;
  const colorHex = parseInt(player.color.replace('#', ''), 16);
  const token = makeToken(colorHex);
  token.position.copy(cellToPos(player.position));
  token.position.y = TOKEN_HEIGHT;
  scene.add(token);
  playerTokens[player.id] = token;
}

/* ══════════════════════════════════════════════════════════════
   TOKEN ANIMATION
══════════════════════════════════════════════════════════════ */
function sleep(ms: number) { return new Promise(r => setTimeout(r, ms)); }

function moveTokenTo(playerId: string, targetCell: number, durMs = 120): Promise<void> {
  return new Promise(resolve => {
    const token = playerTokens[playerId];
    if (!token) { resolve(); return; }
    const target = cellToPos(targetCell);
    const start  = token.position.clone();
    const t0     = performance.now();
    function tick() {
      const t = Math.min(1, (performance.now() - t0) / durMs);
      const e = t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
      token.position.x = start.x + (target.x - start.x) * e;
      token.position.z = start.z + (target.z - start.z) * e;
      token.position.y = TOKEN_HEIGHT + Math.sin(Math.PI * t) * 0.4;
      if (t < 1) requestAnimationFrame(tick);
      else { token.position.copy(target); token.position.y = TOKEN_HEIGHT; resolve(); }
    }
    requestAnimationFrame(tick);
  });
}

async function animateMove(result: any) {
  animating = true;
  const fromPos  = displayPos[result.playerId] ?? 1;
  const rolledTo = result.rolledTo;
  const finalPos = result.finalPosition;

  let cur = fromPos;
  while (cur !== rolledTo) {
    cur += cur < rolledTo ? 1 : -1;
    displayPos[result.playerId] = cur;
    await moveTokenTo(result.playerId, cur, 105);
  }

  if (result.snake) {
    await sleep(400);
    playSnakeSound();
    let sc = rolledTo;
    while (sc > finalPos) { sc--; displayPos[result.playerId] = sc; await moveTokenTo(result.playerId, sc, 115); }
  } else if (result.ladder) {
    await sleep(300);
    playLadderSound();
    let lc = rolledTo;
    while (lc < finalPos) { lc++; displayPos[result.playerId] = lc; await moveTokenTo(result.playerId, lc, 65); }
  }

  displayPos[result.playerId] = finalPos;
  const tk = playerTokens[result.playerId];
  if (tk) { const fp = cellToPos(finalPos); tk.position.copy(fp); tk.position.y = TOKEN_HEIGHT; }

  if (result.won) {
    const winner = animPlayers.find((p: any) => p.id === result.playerId);
    await sleep(500);
    playWinSound();
    if (winner) showWinScreen(winner);
  }

  animating = false;
  if (pendingState) {
    const ps = pendingState; pendingState = null;
    ps.players.forEach((p: any) => { displayPos[p.id] = p.position; });
    animPlayers = ps.players;
    syncTokens(ps.players);
    renderGame(ps);
  }
}

function syncTokens(players: any[]) {
  if (!scene) return;
  players.forEach(p => {
    ensureToken(p);
    const pos = cellToPos(displayPos[p.id] ?? p.position);
    playerTokens[p.id].position.copy(pos);
    playerTokens[p.id].position.y = TOKEN_HEIGHT;
  });
}

/* ══════════════════════════════════════════════════════════════
   AUDIO  — enhanced with room tone, wood creaks, physical dice
══════════════════════════════════════════════════════════════ */
function getAudio(): AudioContext {
  if (!audioCtx) audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
  return audioCtx;
}

/* Pink-noise room tone + sporadic wood creaks */
function startAmbientAudio() {
  try {
    const ctx = getAudio();

    // Pink noise room tone at -44 dB  (Voss-McCartney algorithm)
    const SR  = ctx.sampleRate;
    const len = SR * 5;
    const buf = ctx.createBuffer(1, len, SR);
    const d   = buf.getChannelData(0);
    let b0=0,b1=0,b2=0,b3=0,b4=0,b5=0,b6=0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886*b0 + w*0.0555179; b1 = 0.99332*b1 + w*0.0750759;
      b2 = 0.96900*b2 + w*0.1538520; b3 = 0.86650*b3 + w*0.3104856;
      b4 = 0.55000*b4 + w*0.5329522; b5 = -0.7616*b5 - w*0.0168980;
      d[i] = (b0+b1+b2+b3+b4+b5+b6+w*0.5362) * 0.11;
      b6 = w * 0.115926;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    const g = ctx.createGain(); g.gain.value = 0.005;
    src.connect(g); g.connect(ctx.destination);
    src.start();

    scheduleWoodCreak();
  } catch (_) {}
}

function scheduleWoodCreak() {
  setTimeout(() => { playWoodCreak(); scheduleWoodCreak(); }, 9000 + Math.random() * 13000);
}

function playWoodCreak() {
  try {
    const ctx = getAudio();
    const SR  = ctx.sampleRate;
    const dur = 0.28 + Math.random() * 0.22;
    const buf = ctx.createBuffer(1, Math.floor(SR * dur), SR);
    const d   = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++)
      d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (SR * (0.04 + Math.random() * 0.06)));
    const src = ctx.createBufferSource();
    src.buffer = buf;
    // Low-pass + resonance → creaky wood character
    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass'; lpf.frequency.value = 140 + Math.random() * 100; lpf.Q.value = 4 + Math.random() * 5;
    const g = ctx.createGain(); g.gain.value = 0.08 + Math.random() * 0.07;
    src.connect(lpf); lpf.connect(g); g.connect(ctx.destination);
    src.start();
  } catch (_) {}
}

/* Physical dice roll — multiple impact transients with decay */
function playDiceSound() {
  try {
    const ctx = getAudio();
    const SR  = ctx.sampleRate;
    const impacts = 5 + Math.floor(Math.random() * 5);
    let delay = 0;
    for (let i = 0; i < impacts; i++) {
      delay += 0.028 + Math.random() * 0.05;
      const t   = ctx.currentTime + delay;
      const dur = 0.032 + Math.random() * 0.02;
      const smp = Math.floor(SR * dur);
      const buf = ctx.createBuffer(1, smp, SR);
      const d   = buf.getChannelData(0);
      for (let j = 0; j < smp; j++)
        d[j] = (Math.random() * 2 - 1) * Math.pow(1 - j / smp, 2.8);
      const src = ctx.createBufferSource(); src.buffer = buf;
      const lpf = ctx.createBiquadFilter();
      lpf.type = 'bandpass'; lpf.frequency.value = 500 + Math.random() * 900; lpf.Q.value = 2 + Math.random() * 3;
      const g = ctx.createGain(); g.gain.value = 0.22 * (1 - i * 0.06);
      src.connect(lpf); lpf.connect(g); g.connect(ctx.destination);
      src.start(t);
    }
    // Final thud — dice settles
    const tFinal = ctx.currentTime + delay + 0.07;
    const sBuf = ctx.createBuffer(1, Math.floor(SR * 0.07), SR);
    const sd   = sBuf.getChannelData(0);
    for (let j = 0; j < sd.length; j++)
      sd[j] = (Math.random() * 2 - 1) * Math.pow(1 - j / sd.length, 1.6);
    const fsrc = ctx.createBufferSource(); fsrc.buffer = sBuf;
    const flpf = ctx.createBiquadFilter();
    flpf.type = 'lowpass'; flpf.frequency.value = 260; flpf.Q.value = 6;
    const fg = ctx.createGain(); fg.gain.value = 0.32;
    fsrc.connect(flpf); flpf.connect(fg); fg.connect(ctx.destination);
    fsrc.start(tFinal);
  } catch (_) {}
}

function playLadderSound() {
  try {
    const ctx = getAudio();
    [261, 329, 392, 523, 659].forEach((freq, i) => {
      const t = ctx.currentTime + i * 0.1;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.connect(g); g.connect(ctx.destination);
      o.type = 'sine'; o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.25, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      o.start(t); o.stop(t + 0.3);
    });
  } catch (_) {}
}

function playSnakeSound() {
  try {
    const ctx = getAudio();
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.connect(g); g.connect(ctx.destination);
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(520, ctx.currentTime);
    o.frequency.exponentialRampToValueAtTime(80, ctx.currentTime + 0.55);
    g.gain.setValueAtTime(0.25, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    o.start(ctx.currentTime); o.stop(ctx.currentTime + 0.65);
  } catch (_) {}
}

function playWinSound() {
  try {
    const ctx = getAudio();
    ([[523,0],[659,0.15],[784,0.3],[1047,0.5],[1319,0.65]] as [number,number][]).forEach(([freq, dt]) => {
      const t = ctx.currentTime + dt;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.connect(g); g.connect(ctx.destination);
      o.type = 'sine'; o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.3, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      o.start(t); o.stop(t + 0.55);
    });
  } catch (_) {}
}

/* ══════════════════════════════════════════════════════════════
   XP HELPERS
══════════════════════════════════════════════════════════════ */

function showXpFloat(amount: number, label: string): void {
  const layer = document.getElementById('xp-float-layer') ?? document.body;
  const el    = document.createElement('div');
  el.className   = 'xp-float';
  el.textContent = `+${amount} XP`;
  el.title       = label;
  /* Scatter floats across the board area */
  el.style.left = `${38 + Math.random() * 24}%`;
  el.style.top  = `${28 + Math.random() * 30}%`;
  layer.appendChild(el);
  setTimeout(() => el.remove(), 2100);
}

function updateHudXpBar(): void {
  const hud = document.getElementById('xp-hud') as HTMLElement | null;
  if (!hud) return;
  if (!loggedInUser) { hud.classList.add('hidden'); return; }
  hud.classList.remove('hidden');
  const level   = Math.floor(loggedInUser.xp / 100);
  const xpInLvl = loggedInUser.xp % 100;
  (document.getElementById('xp-hud-level') as HTMLElement).textContent = `Lvl ${level}`;
  (document.getElementById('xp-hud-bar')   as HTMLElement).style.width = `${xpInLvl}%`;
  (document.getElementById('xp-hud-text')  as HTMLElement).textContent = `${xpInLvl}/100`;
}

/* ══════════════════════════════════════════════════════════════
   SOCKET
══════════════════════════════════════════════════════════════ */
function getSocket() {
  if (socket) return socket;
  socket = io({ path: '/api/socket.io' });

  socket.on('room_state', (state: any) => {
    if (!state.started) { showWaiting(state); return; }

    if (!boardBuilt) {
      // Set city from map, reset move counter
      const _mapEntry = availableMaps.find(m => m.id === state.mapId);
      gameCity    = _mapEntry?.name
        || (state.mapId ? state.mapId.charAt(0).toUpperCase() + state.mapId.slice(1) : 'Lagos');
      myMoveCount = 0;
      // Apply server-generated layout before building the board
      if (state.layout) {
        SNAKES  = state.layout.snakes;
        LADDERS = state.layout.ladders;
      }
      showGame();
      boardBuilt = true;
      requestAnimationFrame(() => {
        if (!renderer) initScene();
        state.players.forEach((p: any) => {
          displayPos[p.id] = p.position;
          ensureToken(p);
        });
        syncTokens(state.players);
        renderGame(state);
        // Start ambient audio after first user gesture (game start)
        startAmbientAudio();
      });
      return;
    }

    animPlayers = state.players;
    if (animating) {
      pendingState = state;
    } else {
      state.players.forEach((p: any) => { displayPos[p.id] = p.position; });
      syncTokens(state.players);
      renderGame(state);
    }
  });

  socket.on('roll_result', async (result: any) => {
    // Trigger motion blur on dice roll start
    if (afterimagePass) afterimagePass.uniforms['damp'].value = 0.80;
    animateDice(result.d1, result.d2);
    showRollLog(result);
    playDiceSound();
    // Let blur run during the dice animation period
    await sleep(280);
    // Camera shake on dice "impact"
    triggerCameraShake(0.06);
    await sleep(60);
    // Fade motion blur back out
    if (afterimagePass) afterimagePass.uniforms['damp'].value = 0.0;
    await animateMove(result);
    /* Track moves + floating XP — only for the player who rolled */
    if (socket && result.playerId === socket.id) {
      myMoveCount++;
      if ((result.xpGained ?? 0) > 0) {
        showXpFloat(result.xpGained, result.ladder ? '⬆️ Ladder!' : '🐍 Survived!');
      }
    }
  });

  socket.on('leaderboard_update', (entries: any[]) => {
    renderLeaderboard(entries);
  });

  socket.on('error', (msg: string) => showError(msg));
  socket.on('connect_error', () => showError('Connection failed.'));

  /* ── Tournament events ── */
  socket.on('tournament_state', (state: any) => {
    tournamentState = state;
    currentTournamentId = state.id;
    if (state.status === 'lobby') {
      showTournamentLobby(state);
    } else if (!inTournamentMatch) {
      showBracketScreen(state);
    } else {
      // Already in a match — silently refresh bracket data for when we return
      renderBracket(state);
    }
  });

  socket.on('tournament_match_start', (info: any) => {
    inTournamentMatch = true;
    clearGameForNewMatch();
    // Auto-join the pre-created game room
    socket.emit('join_room', { roomId: info.roomId, playerName: myTournamentName, country: myCountry });
    updateTournamentBadge(info);
  });

  socket.on('tournament_match_end', () => {
    inTournamentMatch = false;
    // Let the win screen linger briefly, then transition to bracket
    setTimeout(() => {
      document.getElementById('win-screen')!.classList.add('hidden');
      stopConfetti?.(); stopConfetti = null;
      // Reset trophy/title in case tournament_complete fires next
      document.querySelector('.win-trophy')!.textContent = '🏆';
      (document.querySelector('.win-title') as HTMLElement).textContent = 'Winner!';
      if (tournamentState) showBracketScreen(tournamentState);
    }, 2400);
  });

  socket.on('tournament_complete', ({ champion }: any) => {
    inTournamentMatch = false;
    setTimeout(() => showTournamentComplete(champion), 2800);
  });

  socket.on('xp_awarded', async ({ baseXp, bonusXp, totalXp, isWinner }:
    { baseXp: number; bonusXp: number; totalXp: number; isWinner: boolean }) => {
    /* Big XP float — show total earned */
    showXpFloat(totalXp, isWinner ? '🏆 Winner!' : '🎮 Played');
    /* Re-fetch profile so the HUD + badge refresh with real persisted XP */
    if (sessionToken) {
      try {
        const res = await fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${sessionToken}` },
        });
        if (res.ok) {
          const { user } = await res.json();
          loggedInUser = user;
          updateProfileUI();
          updateHudXpBar();
        }
      } catch { /* silent */ }
    }
    void baseXp; void bonusXp; /* suppress unused-var lint */
  });

  return socket;
}

/* ══════════════════════════════════════════════════════════════
   LEADERBOARD
══════════════════════════════════════════════════════════════ */
const RANK_MEDAL = ['🥇', '🥈', '🥉'];

function renderLeaderboard(entries: any[]) {
  const rowsEl  = document.getElementById('lb-rows')!;
  const emptyEl = document.getElementById('lb-empty')!;
  rowsEl.innerHTML = '';

  if (!entries || entries.length === 0) {
    emptyEl.classList.remove('hidden');
    return;
  }
  emptyEl.classList.add('hidden');

  entries.forEach((e: any) => {
    const row = document.createElement('div');
    row.className = `lb-row${e.rank === 1 ? ' rank-1-row' : ''}`;

    const rankSpan = document.createElement('span');
    rankSpan.className = `lb-rank${e.rank <= 3 ? ` rank-${e.rank}` : ''}`;
    rankSpan.textContent = e.rank <= 3 ? RANK_MEDAL[e.rank - 1] : String(e.rank);

    // Name with avatar
    const nameWrap = document.createElement('span');
    nameWrap.className = 'lb-name-wrap';
    const avatarEl = document.createElement('span');
    avatarEl.className = 'lb-avatar';
    applyAvatarToEl(avatarEl, e.avatar || 'auto', e.username);
    const nameEl = document.createElement('span');
    nameEl.className = 'lb-name';
    nameEl.textContent = e.username;
    nameEl.title = e.username;
    nameWrap.append(avatarEl, nameEl);

    // Country (short display)
    const countrySpan = document.createElement('span');
    countrySpan.className = 'lb-country';
    countrySpan.textContent = e.country || '—';
    countrySpan.title = e.country || '';

    const winsSpan = document.createElement('span');
    winsSpan.className = 'lb-num';
    winsSpan.textContent = String(e.wins);

    const xpSpan = document.createElement('span');
    xpSpan.className = 'lb-xp';
    xpSpan.textContent = String(e.xp ?? 0);

    const rateSpan = document.createElement('span');
    rateSpan.className = 'lb-winrate';
    rateSpan.textContent = `${e.winRate}%`;

    row.append(rankSpan, nameWrap, countrySpan, winsSpan, xpSpan, rateSpan);
    rowsEl.appendChild(row);
  });
}

function toggleLeaderboard() {
  const panel = document.getElementById('leaderboard-panel')!;
  const isHidden = panel.classList.contains('hidden');
  panel.classList.toggle('hidden', !isHidden);
  // If opening, refresh from server
  if (isHidden) fetchLeaderboard();
}

function fetchLeaderboard() {
  fetch('/api/leaderboard')
    .then(r => r.json())
    .then(d => { if (d.players) renderLeaderboard(d.players); })
    .catch(() => {});
}

/* ══════════════════════════════════════════════════════════════
   UI HELPERS
══════════════════════════════════════════════════════════════ */
function showScreen(name: string) {
  ['join','waiting','game','tournament-lobby','bracket'].forEach(s =>
    document.getElementById(`screen-${s}`)!.classList.toggle('hidden', s !== name));
}

function showError(msg: string) {
  const el = document.getElementById('join-error');
  if (el) { el.textContent = msg; setTimeout(() => { if (el) el.textContent = ''; }, 4000); }
}

function showWaiting(state: any) {
  showScreen('waiting');
  document.getElementById('display-room-code')!.textContent = state.roomId;
  const list = document.getElementById('waiting-player-list')!;
  list.innerHTML = '';
  state.players.forEach((p: any) => {
    const li = document.createElement('li');
    const dot = document.createElement('div');
    dot.className = 'waiting-dot'; dot.style.background = p.color;
    li.appendChild(dot);
    li.appendChild(document.createTextNode(p.name + (p.id === state.hostId ? ' 👑' : '')));
    list.appendChild(li);
  });
  document.getElementById('btn-start')!.classList.toggle('hidden', socket?.id !== state.hostId);
}

function showGame() { showScreen('game'); }

function renderGame(state: any) {
  const current  = state.players[state.currentIdx];
  const isMyTurn = current?.id === socket?.id;
  const dot      = document.getElementById('turn-dot')!;
  dot.style.background  = current?.color || '#ccc';
  dot.style.boxShadow   = `0 0 10px ${current?.color || '#ccc'}`;
  document.getElementById('turn-label')!.textContent = state.gameOver
    ? '🎉 Game Over!'
    : isMyTurn ? '⚡ Your turn!' : `${current?.name}'s turn`;
  (document.getElementById('roll-btn') as HTMLButtonElement).disabled =
    !isMyTurn || state.gameOver || animating;

  const panel = document.getElementById('player-panel')!;
  panel.innerHTML = '';
  state.players.forEach((p: any, i: number) => {
    const card = document.createElement('div');
    card.className = 'player-card';
    if (i === state.currentIdx) card.classList.add('active-card');
    if (p.won)                  card.classList.add('won-card');

    const isSelf = p.id === socket?.id;
    const avatarDot = document.createElement('div');
    avatarDot.className = 'card-avatar';
    if (isSelf && loggedInUser?.avatar) {
      applyAvatarToEl(avatarDot, loggedInUser.avatar, loggedInUser.username);
    } else {
      avatarDot.style.background = p.color;
      avatarDot.textContent = (p.name[0] || '?').toUpperCase();
    }

    const label = document.createElement('span');
    label.textContent = p.won
      ? `${p.name} 🏆`
      : `${p.name}${isSelf ? ' (you)' : ''}: sq ${p.position}`;
    card.appendChild(avatarDot); card.appendChild(label);
    panel.appendChild(card);
  });
}

function animateDice(d1: number, d2: number) {
  const e1 = document.getElementById('die1')!, e2 = document.getElementById('die2')!;
  let t = 0;
  const iv = setInterval(() => {
    e1.textContent = DICE_FACE[Math.ceil(Math.random() * 6)];
    e2.textContent = DICE_FACE[Math.ceil(Math.random() * 6)];
    t += 50;
    if (t >= 300) { clearInterval(iv); e1.textContent = DICE_FACE[d1]; e2.textContent = DICE_FACE[d2]; }
  }, 50);
  e1.classList.add('rolling'); e2.classList.add('rolling');
  setTimeout(() => { e1.classList.remove('rolling'); e2.classList.remove('rolling'); }, 350);
}

function showRollLog(result: any) {
  const log = document.getElementById('roll-result')!;
  const span = document.createElement('span');
  span.textContent = result.message;
  if (result.ladder) span.className = 'log-ladder';
  else if (result.snake) span.className = 'log-snake';
  else if (result.won)   span.className = 'log-win';
  log.innerHTML = ''; log.appendChild(span);
}

/* ── Share helpers ─────────────────────────────── */
function buildShareText(playerName: string, isWinner: boolean): string {
  const city  = gameCity || 'African';
  const moves = myMoveCount;
  const link  = `${location.origin}${location.pathname}?room=${myRoomId}`;
  if (isWinner) {
    return `I survived the ${city} 🐍 and conquered the board in ${moves} moves! Think you can beat me?\n👉 ${link}`;
  }
  return `I played ${moves} moves on the ${city} 🪜 board! Can you beat the winner?\n👉 ${link}`;
}

function generateShareImage(playerName: string, isWinner: boolean): void {
  const W = 630, H = 280;
  const c   = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d')!;

  /* Background */
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0,   '#2a0e04');
  bg.addColorStop(0.5, '#4a1a08');
  bg.addColorStop(1,   '#2a0e04');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  /* Border */
  ctx.strokeStyle = '#d4980a'; ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, W - 8, H - 8);

  /* Kente corner marks */
  const corner = (x: number, y: number, sx: number, sy: number) => {
    ctx.beginPath();
    ctx.moveTo(x, y + sy * 26); ctx.lineTo(x, y); ctx.lineTo(x + sx * 26, y);
    ctx.strokeStyle = '#e8a010'; ctx.lineWidth = 3; ctx.stroke();
  };
  corner(14, 14,  1,  1); corner(W - 14, 14, -1,  1);
  corner(14, H - 14, 1, -1); corner(W - 14, H - 14, -1, -1);

  /* Header */
  ctx.fillStyle = '#e8a010'; ctx.font = 'bold 13px sans-serif';
  ctx.fillText('SNAKES & LADDERS', 26, 36);
  ctx.fillStyle = 'rgba(232,160,16,0.55)'; ctx.font = '12px sans-serif';
  ctx.fillText(`${gameCity || 'African'} Board`, 26, 54);

  /* Headline */
  ctx.fillStyle = '#f5d890'; ctx.font = 'bold 30px Georgia, serif';
  ctx.fillText(isWinner ? `${playerName} wins!` : `${playerName} played!`, 26, 105);

  /* Sub */
  ctx.fillStyle = 'rgba(220,180,100,0.80)'; ctx.font = '18px sans-serif';
  ctx.fillText(isWinner ? `Conquered in ${myMoveCount} moves` : `Survived ${myMoveCount} moves`, 26, 138);

  /* CTA */
  ctx.fillStyle = 'rgba(220,180,100,0.55)'; ctx.font = '15px sans-serif';
  ctx.fillText(isWinner ? 'Think you can beat me?' : 'Can you win where I fell short?', 26, 168);

  /* Link */
  const link = `${location.origin}${location.pathname}?room=${myRoomId}`;
  ctx.fillStyle = '#c8b060'; ctx.font = '13px monospace';
  ctx.fillText(link, 26, 202);

  /* Divider */
  ctx.strokeStyle = 'rgba(212,152,10,0.35)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(26, 214); ctx.lineTo(W - 26, 214); ctx.stroke();

  /* Kente stripe */
  const stripes = ['#c0392b','#d35400','#f39c12','#27ae60','#2980b9','#8e44ad'];
  const sw = Math.floor((W - 52) / stripes.length);
  stripes.forEach((col, i) => { ctx.fillStyle = col; ctx.fillRect(26 + i * sw, 222, sw - 1, 8); });

  /* Footer */
  ctx.fillStyle = 'rgba(200,160,60,0.40)'; ctx.font = '11px sans-serif';
  ctx.fillText('Play now at ' + location.hostname, 26, 258);

  /* Download */
  c.toBlob(blob => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a   = Object.assign(document.createElement('a'), {
      href:     url,
      download: `snakes-ladders-${(gameCity || 'african').toLowerCase().replace(/\s+/g, '-')}.png`,
    });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  });
}

function showWinScreen(player: any) {
  const ws = document.getElementById('win-screen')!;
  ws.classList.remove('hidden');
  // Restore defaults (tournament_complete may have changed these)
  document.querySelector('.win-trophy')!.textContent = '🏆';
  (document.querySelector('.win-title') as HTMLElement).textContent = 'Winner!';
  const wn = document.getElementById('win-name')!;
  wn.textContent = player.name; wn.style.color = player.color;
  const subEl  = document.querySelector('.win-sub')  as HTMLElement;
  const btnEl  = document.getElementById('btn-play-again') as HTMLButtonElement;
  if (inTournamentMatch) {
    subEl.textContent = 'Advancing to the next round…';
    btnEl.textContent = 'View Bracket →';
  } else {
    subEl.textContent = 'Reached square 100!';
    btnEl.textContent = 'Play Again';
  }
  stopConfetti = launchConfetti(document.getElementById('confetti-canvas') as HTMLCanvasElement);

  /* ── Share section ── */
  const isMeWinner = !!(socket && player.id === socket.id);
  const shareText  = buildShareText(player.name, isMeWinner);
  document.getElementById('win-share-text')!.textContent = shareText;

  const copyBtn = document.getElementById('btn-share-copy')!;
  const imgBtn  = document.getElementById('btn-share-image')!;
  const toast   = document.getElementById('share-copy-toast')!;

  copyBtn.onclick = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
    } catch {
      /* Fallback: execCommand */
      const ta = Object.assign(document.createElement('textarea'),
        { value: shareText, style: 'position:fixed;opacity:0' });
      document.body.appendChild(ta); ta.select();
      document.execCommand('copy'); document.body.removeChild(ta);
    }
    toast.classList.remove('hidden');
    setTimeout(() => toast.classList.add('hidden'), 2500);
  };

  imgBtn.onclick = () => generateShareImage(player.name, isMeWinner);
}

function launchConfetti(canvas: HTMLCanvasElement): () => void {
  canvas.width = canvas.offsetWidth || window.innerWidth;
  canvas.height = canvas.offsetHeight || window.innerHeight;
  const ctx = canvas.getContext('2d')!;
  const COLS = ['#ff4081','#ffd740','#69f0ae','#40c4ff','#ea80fc','#ff6e40','#fff'];
  const pts = Array.from({ length: 180 }, () => ({
    x: Math.random() * canvas.width, y: Math.random() * canvas.height - canvas.height,
    w: Math.random() * 10 + 5, h: Math.random() * 5 + 3,
    color: COLS[Math.floor(Math.random() * COLS.length)],
    sx: Math.random() * 4 - 2, sy: Math.random() * 4 + 2,
    ang: Math.random() * 360, spin: Math.random() * 8 - 4,
    wb: Math.random() * Math.PI * 2, wbs: Math.random() * 0.1 + 0.02,
  }));
  let rafId: number;
  function tick() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    pts.forEach(p => {
      p.y += p.sy; p.x += p.sx + Math.sin(p.wb) * 1.2;
      p.ang += p.spin; p.wb += p.wbs;
      if (p.y > canvas.height) { p.y = -12; p.x = Math.random() * canvas.width; }
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.ang * Math.PI / 180);
      ctx.fillStyle = p.color; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    });
    rafId = requestAnimationFrame(tick);
  }
  tick();
  return () => cancelAnimationFrame(rafId);
}

/* ══════════════════════════════════════════════════════════════
   MAP PICKER
══════════════════════════════════════════════════════════════ */
async function fetchAndRenderMaps(): Promise<void> {
  try {
    const headers: Record<string, string> = {};
    if (sessionToken) headers['Authorization'] = `Bearer ${sessionToken}`;
    const res = await fetch('/api/maps', { headers });
    if (!res.ok) return;
    const { unlocked, locked } = await res.json();
    availableMaps = [
      ...(unlocked as any[]).map((m: any) => ({ ...m, locked: false })),
      ...(locked   as any[]).map((m: any) => ({ ...m, locked: true  })),
    ];
    /* Keep selected map valid — fall back to Lagos if now locked */
    if (!availableMaps.find(m => m.id === selectedMapId && !m.locked)) {
      selectedMapId = 'lagos';
    }
  } catch { /* keep defaults */ }
  renderMapPicker();
}

function renderMapPicker(): void {
  const picker = document.getElementById('map-picker');
  if (!picker) return;
  picker.innerHTML = '';
  availableMaps.forEach(map => {
    const card = document.createElement('div');
    card.className = 'map-card'
      + (map.locked           ? ' locked'   : '')
      + (map.id === selectedMapId ? ' selected' : '');

    const top = document.createElement('div');
    top.className = 'map-card-top';

    const em = document.createElement('span');
    em.className = 'map-card-emoji'; em.textContent = map.emoji;

    const nameEl = document.createElement('div');
    nameEl.className = 'map-card-name'; nameEl.textContent = map.name;

    const descEl = document.createElement('div');
    descEl.className = 'map-card-desc'; descEl.textContent = map.description;

    top.append(em, nameEl);
    card.append(top, descEl);

    if (map.locked) {
      const lockEl = document.createElement('div');
      lockEl.className = 'map-card-lock';
      lockEl.textContent = `🔒 ${map.unlockXP} XP`;
      card.appendChild(lockEl);
    }

    if (!map.locked) {
      card.addEventListener('click', () => {
        selectedMapId = map.id;
        renderMapPicker();
      });
    }

    picker.appendChild(card);
  });
}

/* ══════════════════════════════════════════════════════════════
   GAME ACTIONS
══════════════════════════════════════════════════════════════ */
function joinRoom() {
  const name    = (document.getElementById('input-name')    as HTMLInputElement).value.trim();
  const room    = (document.getElementById('input-room')    as HTMLInputElement).value.trim().toUpperCase();
  const country = (document.getElementById('input-country') as HTMLSelectElement).value;
  if (!name) { showError('Please enter your name.'); return; }
  if (!room)  { showError('Please enter a room code.'); return; }
  const chosenMap = availableMaps.find(m => m.id === selectedMapId);
  if (chosenMap?.locked) { showError('That map is locked. Earn more XP to unlock it.'); return; }
  myCountry = country;
  myRoomId  = room;
  getSocket().emit('join_room', { roomId: room, playerName: name, country, mapId: selectedMapId });
}

function startGame()  { getSocket().emit('start_game'); }

function emitRoll() {
  (document.getElementById('roll-btn') as HTMLButtonElement).disabled = true;
  getSocket().emit('roll_dice');
}

function leaveGame() {
  stopConfetti?.();
  stopConfetti = null;
  document.getElementById('win-screen')!.classList.add('hidden');
  socket?.disconnect(); socket = null;
  boardBuilt = false;
  if (scene) Object.keys(playerTokens).forEach(id => { scene.remove(playerTokens[id]); delete playerTokens[id]; });
  Object.keys(displayPos).forEach(k => delete displayPos[k]);
  // Reset tournament state
  tournamentState     = null;
  inTournamentMatch   = false;
  currentTournamentId = '';
  myTournamentName    = '';
  showScreen('join');
  setTimeout(() => location.reload(), 80);
}

/* ══════════════════════════════════════════════════════════════
   TOURNAMENT UI
══════════════════════════════════════════════════════════════ */

/** Remove all tokens from scene; reset per-game state for a fresh match */
function clearGameForNewMatch() {
  if (scene) Object.keys(playerTokens).forEach(id => { scene.remove(playerTokens[id]); delete playerTokens[id]; });
  Object.keys(displayPos).forEach(k => delete displayPos[k]);
  animPlayers  = [];
  pendingState = null;
  animating    = false;
  boardBuilt   = false;
  myMoveCount  = 0;
  gameCity     = '';          // will be repopulated from room_state.mapId
  document.getElementById('win-screen')!.classList.add('hidden');
  stopConfetti?.(); stopConfetti = null;
}

function updateTournamentBadge(info: any) {
  const badge = document.getElementById('tournament-match-badge')!;
  badge.classList.remove('hidden');
  badge.textContent = `🏆 ${info.roundLabel} · Match ${info.matchNum}/${info.totalMatches}  vs  ${info.opponentName}`;
}

function showTournamentLobby(state: any) {
  showScreen('tournament-lobby');
  currentTournamentId = state.id;
  document.getElementById('display-t-code')!.textContent = state.id;
  document.getElementById('t-progress')!.textContent = `${state.players.length} / ${state.size} players joined`;

  const list = document.getElementById('t-player-list')!;
  list.innerHTML = '';
  state.players.forEach((p: any) => {
    const li  = document.createElement('li');
    const dot = document.createElement('div');
    dot.className = 'waiting-dot'; dot.style.background = p.color;
    li.appendChild(dot);
    li.appendChild(document.createTextNode(
      p.name
      + (p.id === socket?.id  ? ' (you)' : '')
      + (p.id === state.hostId ? ' 👑'   : '')
    ));
    list.appendChild(li);
  });

  const canStart = socket?.id === state.hostId && state.players.length >= 4;
  document.getElementById('btn-start-tournament')!.classList.toggle('hidden', !canStart);
  document.getElementById('t-lobby-hint')!.textContent =
    state.players.length >= state.size
      ? 'All players joined! Host can start.'
      : `Waiting for ${state.size - state.players.length} more player(s)…`;
}

function showBracketScreen(state: any) {
  showScreen('bracket');
  document.getElementById('t-bracket-title')!.textContent = `🏆 Tournament · ${state.id}`;
  renderBracket(state);
  updateBracketStatus(state);
}

function updateBracketStatus(state: any) {
  const el = document.getElementById('t-bracket-status')!;
  if (state.status === 'done') {
    el.textContent = `👑 Champion: ${state.champion?.name}`;
    el.className   = 't-bracket-status champion';
    return;
  }
  let active: any = null;
  for (const r of state.rounds) {
    active = r.matches.find((m: any) => m.status === 'active');
    if (active) break;
  }
  if (active) {
    const iam = active.p1?.id === socket?.id || active.p2?.id === socket?.id;
    el.textContent = iam
      ? '⚡ Your match is starting…'
      : `⚔ ${active.p1?.name || 'TBD'} vs ${active.p2?.name || 'TBD'} — in progress`;
    el.className = 't-bracket-status ' + (iam ? 'my-turn' : 'active');
  } else {
    el.textContent = 'Preparing next match…';
    el.className   = 't-bracket-status';
  }
}

function renderBracket(state: any) {
  const container = document.getElementById('bracket-container')!;
  container.innerHTML = '';
  if (!state.rounds?.length) return;

  state.rounds.forEach((round: any, rIdx: number) => {
    const col = document.createElement('div');
    col.className = 'bracket-col';

    const lbl = document.createElement('div');
    lbl.className = 'bracket-round-label';
    lbl.textContent = round.label;
    col.appendChild(lbl);

    const matchesEl = document.createElement('div');
    matchesEl.className = 'bracket-matches';

    round.matches.forEach((match: any) => {
      const card = document.createElement('div');
      card.className = 'match-card';
      if (match.status === 'active') card.classList.add('match-active');
      if (match.status === 'done')   card.classList.add('match-done');

      const makeRow = (p: any, isWinner: boolean) => {
        const row = document.createElement('div');
        row.className = 'match-player-row';
        if (!p) {
          row.classList.add('match-tbd');
          row.innerHTML = '<span>TBD</span>';
        } else {
          if (isWinner)                         row.classList.add('match-winner');
          if (match.winnerId && !isWinner)       row.classList.add('match-loser');
          if (p.id === socket?.id)               row.classList.add('match-me');
          const dot  = document.createElement('div');
          dot.className = 'match-dot'; dot.style.background = p.color;
          const name = document.createElement('span');
          name.textContent = p.name + (p.id === socket?.id ? ' ★' : '');
          row.appendChild(dot); row.appendChild(name);
          if (isWinner) {
            const ck = document.createElement('span');
            ck.className = 'match-check'; ck.textContent = '✓';
            row.appendChild(ck);
          }
        }
        return row;
      };

      card.appendChild(makeRow(match.p1, match.winnerId === match.p1?.id));
      const vs = document.createElement('div');
      vs.className = 'match-vs';
      vs.textContent = match.status === 'done' ? '—' : 'vs';
      card.appendChild(vs);
      card.appendChild(makeRow(match.p2, match.winnerId === match.p2?.id));

      matchesEl.appendChild(card);
    });

    col.appendChild(matchesEl);
    container.appendChild(col);

    if (rIdx < state.rounds.length - 1) {
      const arrow = document.createElement('div');
      arrow.className = 'bracket-arrow'; arrow.textContent = '›';
      container.appendChild(arrow);
    }
  });
}

function showTournamentComplete(champion: any) {
  const ws = document.getElementById('win-screen')!;
  ws.classList.remove('hidden');
  document.querySelector('.win-trophy')!.textContent = '👑';
  (document.querySelector('.win-title') as HTMLElement).textContent = 'Champion!';
  const wn = document.getElementById('win-name')!;
  wn.textContent = champion?.name || '???';
  wn.style.color = champion?.color || '#ffd700';
  (document.querySelector('.win-sub') as HTMLElement).textContent = 'Tournament Winner!';
  (document.getElementById('btn-play-again') as HTMLButtonElement).textContent = '← Main Menu';
  stopConfetti = launchConfetti(document.getElementById('confetti-canvas') as HTMLCanvasElement);
  playWinSound();
}

function setMode(mode: 'quick' | 'tournament') {
  document.getElementById('section-quick')!.classList.toggle('hidden', mode !== 'quick');
  document.getElementById('section-tournament')!.classList.toggle('hidden', mode !== 'tournament');
  document.getElementById('btn-mode-quick')!.classList.toggle('active', mode === 'quick');
  document.getElementById('btn-mode-tournament')!.classList.toggle('active', mode === 'tournament');
}

function setTournamentSize(sz: 4 | 8) {
  tournamentSize = sz;
  document.getElementById('btn-size-4')!.classList.toggle('active', sz === 4);
  document.getElementById('btn-size-8')!.classList.toggle('active', sz === 8);
}

function joinOrCreateTournament() {
  const name    = ((document.getElementById('input-name')    as HTMLInputElement).value  || '').trim();
  const code    = ((document.getElementById('input-t-code') as HTMLInputElement).value   || '').trim().toUpperCase();
  const country = ((document.getElementById('input-country') as HTMLSelectElement).value || '').trim();
  if (!name) { showError('Enter your name first.'); return; }
  myTournamentName = name;
  myCountry        = country;
  const s = getSocket();
  if (code) {
    s.emit('join_tournament', { tournamentId: code, playerName: name, country });
  } else {
    s.emit('create_tournament', { playerName: name, size: tournamentSize, country });
  }
}

function copyTournamentLink() {
  const code = currentTournamentId;
  if (!code) return;
  const url = `${location.origin}${location.pathname}?tournament=${code}`;
  navigator.clipboard.writeText(url).then(() => {
    const t = document.getElementById('t-copy-toast')!;
    t.classList.remove('hidden');
    setTimeout(() => t.classList.add('hidden'), 2500);
  }).catch(() => prompt('Copy this link:', url));
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

function inviteFriendsFromLobby(): void {
  const roomInput = document.getElementById('input-room') as HTMLInputElement;
  if (!roomInput.value.trim()) {
    roomInput.value = generateRoomCode();
  }
  const code = roomInput.value.trim();
  const url  = `${location.origin}${location.pathname}?room=${code}`;
  navigator.clipboard.writeText(url)
    .catch(() => prompt('Copy this invite link:', url));
  const t = document.getElementById('invite-lobby-toast')!;
  t.classList.remove('hidden');
  setTimeout(() => t.classList.add('hidden'), 2500);
}

function copyRoomLink() {
  const code = myRoomId || document.getElementById('display-room-code')?.textContent;
  const url  = `${location.origin}${location.pathname}?room=${code}`;
  navigator.clipboard.writeText(url).then(() => {
    const t = document.getElementById('copy-toast')!;
    t.classList.remove('hidden');
    setTimeout(() => t.classList.add('hidden'), 2500);
  }).catch(() => prompt('Copy this link:', url));
}

/* ══════════════════════════════════════════════════════════════
   WIRE UP  &  URL PARAM
══════════════════════════════════════════════════════════════ */
/* ── Regular game ── */
document.getElementById('btn-join')!.addEventListener('click', joinRoom);
document.getElementById('btn-start')!.addEventListener('click', startGame);
document.getElementById('btn-copy-link')!.addEventListener('click', copyRoomLink);
document.getElementById('btn-invite-lobby')!.addEventListener('click', inviteFriendsFromLobby);
document.getElementById('roll-btn')!.addEventListener('click', emitRoll);
document.getElementById('btn-leave')!.addEventListener('click', leaveGame);
document.getElementById('btn-play-again')!.addEventListener('click', () => {
  if (inTournamentMatch) {
    // During tournament match: "View Bracket" → just shows bracket view
    // (tournament_match_end event handles the transition; this is a fallback)
    inTournamentMatch = false;
    if (tournamentState) showBracketScreen(tournamentState);
  } else {
    leaveGame();
  }
});
document.getElementById('btn-leaderboard')!.addEventListener('click', toggleLeaderboard);
document.getElementById('btn-lb-close')!.addEventListener('click', () => {
  document.getElementById('leaderboard-panel')!.classList.add('hidden');
});

/* ── Tournament ── */
document.getElementById('btn-mode-quick')!.addEventListener('click',      () => setMode('quick'));
document.getElementById('btn-mode-tournament')!.addEventListener('click', () => setMode('tournament'));
document.getElementById('btn-size-4')!.addEventListener('click', () => setTournamentSize(4));
document.getElementById('btn-size-8')!.addEventListener('click', () => setTournamentSize(8));
document.getElementById('btn-join-tournament')!.addEventListener('click', joinOrCreateTournament);
document.getElementById('btn-start-tournament')!.addEventListener('click', () => {
  getSocket().emit('start_tournament');
});
document.getElementById('btn-copy-t-link')!.addEventListener('click', copyTournamentLink);

document.addEventListener('keydown', e => {
  const joinVisible = !document.getElementById('screen-join')!.classList.contains('hidden');
  if (e.key === 'Enter' && joinVisible) {
    const mode = document.getElementById('section-tournament')!.classList.contains('hidden')
      ? 'quick' : 'tournament';
    if (mode === 'quick') joinRoom(); else joinOrCreateTournament();
  }
});

/* ── Profile / session buttons ── */
document.getElementById('btn-save-profile')!.addEventListener('click', saveProfile);
document.getElementById('btn-logout')!.addEventListener('click', logout);
document.getElementById('profile-avatar')!.addEventListener('click', openProfilePanel);
document.getElementById('btn-pp-close')!.addEventListener('click', () => {
  document.getElementById('profile-panel')!.classList.add('hidden');
});
document.getElementById('btn-modal-create')!.addEventListener('click', createProfileFromModal);
document.getElementById('btn-modal-skip')!.addEventListener('click', () => {
  localStorage.setItem(VISITED_KEY, '1');
  closeOnboardingModal();
});

(function () {
  const params = new URLSearchParams(location.search);
  const room   = params.get('room');
  const tourn  = params.get('tournament');
  if (tourn) {
    setMode('tournament');
    const el = document.getElementById('input-t-code') as HTMLInputElement;
    if (el) el.value = tourn.toUpperCase();
    (document.getElementById('input-name') as HTMLInputElement)?.focus();
  }
  if (room) {
    const code   = room.toUpperCase();
    const roomEl = document.getElementById('input-room') as HTMLInputElement;
    if (roomEl) roomEl.value = code;

    /* Show invite banner */
    const banner = document.getElementById('invite-banner') as HTMLElement;
    if (banner) {
      banner.textContent = `📨 You've been invited! Room ${code} is ready — enter your name and join.`;
      banner.classList.remove('hidden');
    }

    /* Mark for auto-join once session resolves (logged-in users) */
    pendingAutoJoin = true;

    (document.getElementById('input-name') as HTMLInputElement)?.focus();
  }
})();

/* ── Fetch available maps on load ── */
fetchAndRenderMaps();

/* ══════════════════════════════════════════════════════════════
   SESSION / IDENTITY
══════════════════════════════════════════════════════════════ */

function updateProfileUI(): void {
  const profileBar   = document.getElementById('profile-bar')!;
  const guestNudge   = document.getElementById('guest-nudge')!;
  const nameInput    = document.getElementById('input-name')    as HTMLInputElement;
  const countryInput = document.getElementById('input-country') as HTMLSelectElement;

  if (loggedInUser) {
    profileBar.classList.remove('hidden');
    guestNudge.classList.add('hidden');

    const { emoji, color } = parseAvatar(loggedInUser.avatar, loggedInUser.username);
    selectedAvatarEmoji = emoji;
    selectedAvatarColor = color;
    const avatarEl = document.getElementById('profile-avatar') as HTMLElement;
    applyAvatarToEl(avatarEl, loggedInUser.avatar, loggedInUser.username);
    avatarEl.style.cursor = 'pointer';
    avatarEl.title        = 'View profile';

    document.getElementById('profile-username')!.textContent = loggedInUser.username;
    document.getElementById('profile-stats')!.textContent =
      `⭐ ${loggedInUser.xp} XP · 🏆 ${loggedInUser.wins} wins`;

    /* Level badge in profile bar */
    const level    = Math.floor(loggedInUser.xp / 100);
    const lvlBadge = document.getElementById('profile-level-badge') as HTMLElement | null;
    if (lvlBadge) {
      lvlBadge.textContent = `Lvl ${level}`;
      lvlBadge.classList.remove('hidden');
    }
    updateHudXpBar();

    nameInput.value    = loggedInUser.username;
    nameInput.readOnly = true;
    nameInput.classList.add('input-locked');

    if (loggedInUser.country) {
      countryInput.value = loggedInUser.country;
      myCountry = loggedInUser.country;
    }

    /* Auto-join if user arrived via an invite link */
    if (pendingAutoJoin) {
      pendingAutoJoin = false;
      setTimeout(() => joinRoom(), 900);
    }
  } else {
    profileBar.classList.add('hidden');
    guestNudge.classList.remove('hidden');
    nameInput.readOnly = false;
    nameInput.classList.remove('input-locked');
  }
  /* Refresh map picker based on updated XP */
  fetchAndRenderMaps();
}

async function saveProfile(): Promise<void> {
  const name    = (document.getElementById('input-name')    as HTMLInputElement).value.trim();
  const country = (document.getElementById('input-country') as HTMLSelectElement).value;
  if (!name) { showError('Enter your name to create a profile.'); return; }

  const btn = document.getElementById('btn-save-profile') as HTMLButtonElement;
  btn.disabled    = true;
  btn.textContent = 'Saving…';

  try {
    const res = await fetch('/api/auth/login', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ username: name, country, avatar: encodeAvatar(selectedAvatarEmoji, selectedAvatarColor) }),
    });
    if (!res.ok) throw new Error('Server error');
    const { token, user } = await res.json();
    sessionToken = token;
    loggedInUser = user;
    myCountry    = user.country ?? '';
    localStorage.setItem(SESSION_KEY, token);
    updateProfileUI();
  } catch {
    showError('Could not save profile. Try again.');
  } finally {
    btn.disabled    = false;
    btn.textContent = 'Create Profile';
  }
}

async function logout(): Promise<void> {
  if (sessionToken) {
    fetch('/api/auth/logout', {
      method:  'POST',
      headers: { Authorization: `Bearer ${sessionToken}` },
    }).catch(() => {});
  }
  sessionToken = null;
  loggedInUser = null;
  myCountry    = '';
  localStorage.removeItem(SESSION_KEY);
  const nameInput = document.getElementById('input-name') as HTMLInputElement;
  nameInput.value    = '';
  nameInput.readOnly = false;
  nameInput.classList.remove('input-locked');
  (document.getElementById('input-country') as HTMLSelectElement).value = '';
  updateProfileUI();
}

async function restoreSession(): Promise<void> {
  const token = localStorage.getItem(SESSION_KEY);
  if (!token) {
    updateProfileUI();
    if (!localStorage.getItem(VISITED_KEY)) setTimeout(showOnboardingModal, 700);
    return;
  }
  try {
    const res = await fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      const { user } = await res.json();
      sessionToken = token;
      loggedInUser = user;
    } else {
      localStorage.removeItem(SESSION_KEY);
    }
  } catch { /* network failure — treat as guest */ }
  updateProfileUI();
}

restoreSession();

/* ══════════════════════════════════════════════════════════════
   AVATAR GRID RENDERER
══════════════════════════════════════════════════════════════ */

function renderAvatarGrid(
  container: HTMLElement,
  currentEmoji: string,
  userXp: number,
  onPick: (emoji: string) => void,
): void {
  container.innerHTML = '';
  AVATARS.forEach(av => {
    const locked = av.xpReq > userXp;
    const card   = document.createElement('button');
    card.className = 'avatar-card' + (av.emoji === currentEmoji ? ' av-selected' : '');
    card.disabled  = locked;
    card.title     = locked ? `🔒 Unlocks at ${av.xpReq} XP` : av.label;

    const em = document.createElement('span');
    em.className   = 'avatar-card-emoji';
    em.textContent = locked ? '🔒' : av.emoji;

    const lbl = document.createElement('span');
    lbl.className   = 'avatar-card-label';
    lbl.textContent = locked ? `${av.xpReq} XP` : av.label;

    card.append(em, lbl);
    if (!locked) {
      card.addEventListener('click', () => {
        container.querySelectorAll('.avatar-card').forEach(c => c.classList.remove('av-selected'));
        card.classList.add('av-selected');
        onPick(av.emoji);
      });
    }
    container.appendChild(card);
  });
}

/* ══════════════════════════════════════════════════════════════
   CITY AVATAR SECTION RENDERER
══════════════════════════════════════════════════════════════ */

function renderCityAvatarSection(
  container: HTMLElement,
  userXp:    number,
  avatarEl:  HTMLElement,
  onSelect:  () => void,
): void {
  container.innerHTML = '';
  CITY_AVATARS.forEach(av => {
    const owned    = userXp >= av.unlockXP;
    const encoded  = encodeAvatar(av.emoji, av.color);
    const isActive = selectedAvatarEmoji === av.emoji && selectedAvatarColor === av.color;

    const card = document.createElement('div');
    card.className = 'city-av-card'
      + (!owned   ? ' locked'       : '')
      + (isActive ? ' city-av-active' : '');
    card.title = owned ? av.name : `🔒 Unlocks at ${av.unlockXP} XP`;
    if (owned) card.style.setProperty('--cav-color', av.color);

    const emojiEl = document.createElement('div');
    emojiEl.className   = 'city-av-emoji';
    emojiEl.textContent = owned ? av.emoji : '🔒';

    const nameEl = document.createElement('div');
    nameEl.className   = 'city-av-name';
    nameEl.textContent = av.name;

    const descEl = document.createElement('div');
    descEl.className   = 'city-av-desc';
    descEl.textContent = av.description;

    card.append(emojiEl, nameEl, descEl);

    if (!owned) {
      const lockEl = document.createElement('div');
      lockEl.className   = 'city-av-lock';
      lockEl.textContent = `🔒 ${av.unlockXP} XP`;
      card.appendChild(lockEl);
    } else {
      card.addEventListener('click', () => {
        selectedAvatarEmoji = av.emoji;
        selectedAvatarColor = av.color;
        applyAvatarToEl(avatarEl, encoded, loggedInUser?.username ?? '');
        const pb = document.getElementById('profile-avatar') as HTMLElement | null;
        if (pb) applyAvatarToEl(pb, encoded, loggedInUser?.username ?? '');
        persistAvatar(encoded);
        onSelect();
      });
    }

    container.appendChild(card);
  });
}

/* ══════════════════════════════════════════════════════════════
   COLOR PICKER HELPER
══════════════════════════════════════════════════════════════ */

function renderColorSwatches(
  container: HTMLElement,
  current:   string,
  onPick:    (color: string) => void,
): void {
  container.innerHTML = '';
  SWATCH_COLORS.forEach(color => {
    const sw = document.createElement('button');
    sw.className = 'color-swatch' + (color === current ? ' selected' : '');
    sw.style.background = color;
    sw.title = color;
    sw.addEventListener('click', () => {
      container.querySelectorAll('.color-swatch').forEach(s => s.classList.remove('selected'));
      sw.classList.add('selected');
      onPick(color);
    });
    container.appendChild(sw);
  });
}

/* ══════════════════════════════════════════════════════════════
   PROFILE PANEL
══════════════════════════════════════════════════════════════ */

function openProfilePanel(): void {
  if (!loggedInUser) return;
  renderProfilePanel();
  document.getElementById('profile-panel')!.classList.remove('hidden');
}

function renderProfilePanel(): void {
  const u = loggedInUser!;
  const { emoji, color } = parseAvatar(u.avatar, u.username);
  selectedAvatarEmoji = emoji;
  selectedAvatarColor = color;

  const avatarEl   = document.getElementById('pp-avatar-large') as HTMLElement;
  const citySection = document.getElementById('pp-city-av-section') as HTMLElement;
  const grid       = document.getElementById('pp-avatar-grid')!;
  const picker     = document.getElementById('pp-color-picker')!;

  applyAvatarToEl(avatarEl, u.avatar, u.username);

  document.getElementById('pp-username')!.textContent = u.username;
  document.getElementById('pp-country')!.textContent  = u.country || '🌍 No country set';

  const level   = Math.floor(u.xp / 100) + 1;
  const xpInLvl = u.xp % 100;
  document.getElementById('pp-level')!.textContent   = `Level ${level}`;
  document.getElementById('pp-xp-text')!.textContent = `${xpInLvl} / 100 XP`;
  (document.getElementById('pp-xp-bar') as HTMLElement).style.width = `${xpInLvl}%`;

  const winRate = u.gamesPlayed > 0 ? Math.round((u.wins / u.gamesPlayed) * 100) : 0;
  document.getElementById('pp-wins')!.textContent    = String(u.wins);
  document.getElementById('pp-games')!.textContent   = String(u.gamesPlayed);
  document.getElementById('pp-winrate')!.textContent = `${winRate}%`;
  document.getElementById('pp-xp-stat')!.textContent = String(u.xp);

  /* Re-render all picker sections (city avatars + emoji grid + color swatches) */
  const refreshPickers = () => {
    renderCityAvatarSection(citySection, u.xp, avatarEl, refreshPickers);

    renderAvatarGrid(grid, selectedAvatarEmoji, u.xp, (newEmoji) => {
      selectedAvatarEmoji = newEmoji;
      const encoded = encodeAvatar(newEmoji, selectedAvatarColor);
      applyAvatarToEl(avatarEl, encoded, u.username);
      const pb = document.getElementById('profile-avatar') as HTMLElement;
      if (pb) applyAvatarToEl(pb, encoded, u.username);
      persistAvatar(encoded);
      renderCityAvatarSection(citySection, u.xp, avatarEl, refreshPickers);
    });

    renderColorSwatches(picker, selectedAvatarColor, (newColor) => {
      selectedAvatarColor = newColor;
      const encoded = encodeAvatar(selectedAvatarEmoji, newColor);
      applyAvatarToEl(avatarEl, encoded, u.username);
      const pb = document.getElementById('profile-avatar') as HTMLElement;
      if (pb) applyAvatarToEl(pb, encoded, u.username);
      persistAvatar(encoded);
      renderCityAvatarSection(citySection, u.xp, avatarEl, refreshPickers);
    });
  };

  refreshPickers();
}

async function persistAvatar(encoded: string): Promise<void> {
  if (!sessionToken || !loggedInUser) return;
  try {
    const res = await fetch('/api/profile', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}` },
      body:    JSON.stringify({ avatar: encoded }),
    });
    if (res.ok) {
      const { user } = await res.json();
      if (loggedInUser) loggedInUser.avatar = user?.avatar ?? encoded;
    }
  } catch { /* silent */ }
}

/* ══════════════════════════════════════════════════════════════
   ONBOARDING MODAL
══════════════════════════════════════════════════════════════ */

function showOnboardingModal(): void {
  localStorage.setItem(VISITED_KEY, '1');
  const modal  = document.getElementById('modal-onboard')!;
  const circle = document.getElementById('modal-avatar-circle') as HTMLElement;
  applyAvatarToEl(circle, encodeAvatar(selectedAvatarEmoji, selectedAvatarColor));
  modal.classList.remove('hidden');

  const nameInput = document.getElementById('modal-username') as HTMLInputElement;
  nameInput.value = '';

  /* Avatar grid — guests start at 0 XP so only tier-0 unlocked */
  const grid = document.getElementById('modal-avatar-grid')!;
  renderAvatarGrid(grid, selectedAvatarEmoji, 0, (newEmoji) => {
    selectedAvatarEmoji = newEmoji;
    applyAvatarToEl(circle, encodeAvatar(newEmoji, selectedAvatarColor));
  });

  /* Color picker */
  const colorRow = document.getElementById('modal-color-row')!;
  renderColorSwatches(colorRow, selectedAvatarColor, (newColor) => {
    selectedAvatarColor = newColor;
    applyAvatarToEl(circle, encodeAvatar(selectedAvatarEmoji, newColor));
  });
}

function closeOnboardingModal(): void {
  document.getElementById('modal-onboard')!.classList.add('hidden');
}

async function createProfileFromModal(): Promise<void> {
  const nameInput = document.getElementById('modal-username') as HTMLInputElement;
  const name      = nameInput.value.trim();
  const errorEl   = document.getElementById('modal-error') as HTMLElement;

  if (!name) {
    errorEl.textContent = 'Please enter a username.';
    setTimeout(() => { errorEl.textContent = ''; }, 3000);
    return;
  }

  const btn       = document.getElementById('btn-modal-create') as HTMLButtonElement;
  btn.disabled    = true;
  btn.textContent = 'Creating…';
  errorEl.textContent = '';

  try {
    const res = await fetch('/api/auth/login', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ username: name, avatar: encodeAvatar(selectedAvatarEmoji, selectedAvatarColor) }),
    });
    if (!res.ok) throw new Error('server error');
    const { token, user } = await res.json();
    sessionToken = token;
    loggedInUser = user;
    myCountry    = user.country ?? '';
    localStorage.setItem(SESSION_KEY, token);
    closeOnboardingModal();
    updateProfileUI();
  } catch {
    errorEl.textContent = 'Could not create profile. Try again.';
    setTimeout(() => { errorEl.textContent = ''; }, 4000);
  } finally {
    btn.disabled    = false;
    btn.textContent = 'Create Profile';
  }
}

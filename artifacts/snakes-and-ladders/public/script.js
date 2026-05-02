import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/* ══════════════════════════════════════════════════════════════
   GAME DATA
══════════════════════════════════════════════════════════════ */
const LADDERS = {
   2: 38,   7: 14,   8: 31,  15: 26,
  21: 42,  28: 84,  36: 44,  51: 67,
  71: 91,  78: 98,  87: 94,
};
const SNAKES = {
  16:  6,  46: 25,  48: 30,  49: 11,
  62: 19,  64: 60,  74: 53,  89: 68,
  92: 88,  95: 75,  99: 80,
};
const DICE_FACE = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

/* ══════════════════════════════════════════════════════════════
   BOARD CONSTANTS
══════════════════════════════════════════════════════════════ */
const BOARD_SIZE      = 10;   // world units
const BOARD_THICKNESS = 0.24;
const BOARD_TOP       = BOARD_THICKNESS / 2;
const TOKEN_HEIGHT    = BOARD_TOP + 0.05;

/* ══════════════════════════════════════════════════════════════
   SNAKE SPECIES  [bodyHex, patternHex, eyeHex, tubeRadius]
══════════════════════════════════════════════════════════════ */
const SNAKE_SPECS = [
  [0x2d6b1a, 0x0e2e08, 0xf0e020, 0.062], // Emerald tree boa
  [0x8b1515, 0x3d0606, 0xf5c000, 0.070], // Red viper
  [0x1c2d50, 0x080e1e, 0xff8800, 0.066], // King cobra
  [0x60480a, 0x282004, 0xe8c000, 0.074], // Burmese python
  [0x181818, 0x060606, 0xff5500, 0.068], // Black mamba
  [0x8a4018, 0x3a1608, 0xffc000, 0.064], // Copperhead
  [0x505820, 0x20240c, 0xf0e000, 0.066], // Timber rattler
  [0x6a1830, 0x2c0a14, 0xff3030, 0.063], // Coral snake
  [0x3a5810, 0x182408, 0xe8e000, 0.060], // Vine snake
  [0x604820, 0x28180a, 0xf0c000, 0.072], // Reticulated python
  [0x2a5a38, 0x0e2416, 0xffee00, 0.068], // Green anaconda
];

/* ══════════════════════════════════════════════════════════════
   GAME STATE
══════════════════════════════════════════════════════════════ */
const displayPos  = {};
let animPlayers   = [];
let pendingState  = null;
let animating     = false;
let myRoomId      = null;
let boardBuilt    = false;
let socket        = null;
let stopConfetti  = null;
let audioCtx      = null;

/* ══════════════════════════════════════════════════════════════
   THREE.JS STATE
══════════════════════════════════════════════════════════════ */
let scene, camera, renderer;
const playerTokens = {};   // playerId → THREE.Group

/* ══════════════════════════════════════════════════════════════
   COORDINATE MAPPING
══════════════════════════════════════════════════════════════ */
function cellToGrid(n) {
  const idx = n - 1;
  const row = Math.floor(idx / 10);
  const col = row % 2 === 0 ? idx % 10 : 9 - (idx % 10);
  return { col, row };
}

// row=0 → front (+Z=4.5), row=9 → back (Z=-4.5)
function cellToPos(n) {
  const { col, row } = cellToGrid(n);
  return new THREE.Vector3((col + 0.5) - 5, TOKEN_HEIGHT, 4.5 - row);
}

/* ══════════════════════════════════════════════════════════════
   PROCEDURAL TEXTURES
══════════════════════════════════════════════════════════════ */
function px(hex) {   // extract r,g,b from int
  return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
}

function makeWoodCanvas(dark, mid, light, sz = 512) {
  const c = document.createElement('canvas');
  c.width = c.height = sz;
  const ctx = c.getContext('2d');
  const [mr, mg, mb] = px(mid);
  ctx.fillStyle = `rgb(${mr},${mg},${mb})`;
  ctx.fillRect(0, 0, sz, sz);

  // long grain lines
  for (let i = 0; i < 70; i++) {
    const x  = Math.random() * sz * 1.3 - sz * 0.15;
    const w  = Math.random() * 2.8 + 0.4;
    const a1 = (Math.random() - 0.5) * sz * 0.45;
    const a2 = (Math.random() - 0.5) * sz * 0.25;
    const [dr, dg, db] = px(dark);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + a1, sz / 3, x - a1 * 0.6, sz * 2 / 3, x + a2, sz);
    ctx.strokeStyle = `rgba(${dr},${dg},${db},${0.07 + Math.random() * 0.2})`;
    ctx.lineWidth = w;
    ctx.stroke();
  }
  // lighter highlights
  for (let i = 0; i < 18; i++) {
    const x = Math.random() * sz;
    const [lr, lg, lb] = px(light);
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + (Math.random() - 0.5) * 40, sz);
    ctx.strokeStyle = `rgba(${lr},${lg},${lb},${0.04 + Math.random() * 0.07})`;
    ctx.lineWidth = Math.random() * 1.8 + 0.3;
    ctx.stroke();
  }
  return c;
}

function makeWoodTex(dark, mid, light, sz = 512, repeatU = 2, repeatV = 2) {
  const tex = new THREE.CanvasTexture(makeWoodCanvas(dark, mid, light, sz));
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatU, repeatV);
  return tex;
}

function makeBoardTexture() {
  const SZ = 1024, CS = SZ / 10;
  const c = document.createElement('canvas');
  c.width = c.height = SZ;
  const ctx = c.getContext('2d');

  const ROW_COLORS = [
    ['#fef6e4','#f0e0bc'], ['#e8f5e2','#cce8c0'], ['#e4eff8','#bcd5ee'],
    ['#efe8f8','#d8c8f0'], ['#fce8f0','#f0c8d8'], ['#fef8e0','#f0e4a8'],
    ['#e4f8f8','#b4e4ee'], ['#eef8e4','#cceeb0'], ['#fdf0e8','#f0ccb4'],
    ['#fffce0','#f8ee88'],
  ];
  const LS = new Set(Object.keys(LADDERS).map(Number));
  const LE = new Set(Object.values(LADDERS));
  const SH = new Set(Object.keys(SNAKES).map(Number));
  const ST = new Set(Object.values(SNAKES));

  ctx.textBaseline = 'top';
  for (let n = 1; n <= 100; n++) {
    const { col, row } = cellToGrid(n);
    const tx = col * CS, ty = row * CS;

    let bg = ROW_COLORS[row][col % 2 === 0 ? 0 : 1];
    if (LS.has(n))      bg = '#aaeea0';
    else if (LE.has(n)) bg = '#84d880';
    else if (SH.has(n)) bg = '#ffb0a0';
    else if (ST.has(n)) bg = '#ffdd90';

    ctx.fillStyle = bg;
    ctx.fillRect(tx + 1, ty + 1, CS - 2, CS - 2);

    // subtle cross-hatch grain
    ctx.fillStyle = 'rgba(0,0,0,0.016)';
    for (let gy = ty + 1; gy < ty + CS - 1; gy += 8)
      ctx.fillRect(tx + 1, gy, CS - 2, 1);

    // border
    ctx.strokeStyle = 'rgba(48,20,4,0.3)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(tx + 0.75, ty + 0.75, CS - 1.5, CS - 1.5);

    // cell number
    ctx.fillStyle = 'rgba(36,14,4,0.72)';
    ctx.font = `bold ${Math.round(CS * 0.2)}px sans-serif`;
    ctx.textAlign = 'right';
    ctx.fillText(String(n), tx + CS - 4, ty + 4);
  }

  const tex = new THREE.CanvasTexture(c);
  // default flipY=true is correct for PlaneGeometry rotated -π/2 around X
  return tex;
}

function makeSnakeTex(bodyHex, patHex) {
  const SZ = 256;
  const c = document.createElement('canvas');
  c.width = c.height = SZ;
  const ctx = c.getContext('2d');

  const [br, bg, bb] = px(bodyHex);
  const [pr, pg, pb] = px(patHex);

  ctx.fillStyle = `rgb(${br},${bg},${bb})`;
  ctx.fillRect(0, 0, SZ, SZ);

  // Diamond scale pattern
  const SW = 18, SH2 = 12;
  for (let row = -1; row < SZ / SH2 + 2; row++) {
    for (let col = -1; col < SZ / SW + 2; col++) {
      const xOff = (row % 2 === 0 ? 0 : SW / 2);
      const cx = col * SW + xOff, cy = row * SH2;
      ctx.beginPath();
      ctx.moveTo(cx, cy - SH2 * 0.52);
      ctx.lineTo(cx + SW * 0.52, cy);
      ctx.lineTo(cx, cy + SH2 * 0.52);
      ctx.lineTo(cx - SW * 0.52, cy);
      ctx.closePath();
      ctx.fillStyle = `rgba(${pr},${pg},${pb},0.5)`;
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.15)';
      ctx.lineWidth = 0.5;
      ctx.stroke();

      // highlight sheen on each scale
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.beginPath();
      ctx.ellipse(cx, cy - SH2 * 0.15, SW * 0.3, SH2 * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 1);
  return tex;
}

/* ══════════════════════════════════════════════════════════════
   SCENE INIT
══════════════════════════════════════════════════════════════ */
function initScene() {
  const canvas = document.getElementById('game-canvas');

  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.physicallyCorrectLights = true;

  camera = new THREE.PerspectiveCamera(40, canvas.clientWidth / canvas.clientHeight, 0.1, 100);
  camera.position.set(0, 16, 11.5);
  camera.lookAt(0, 0, -0.5);

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x080408);
  scene.fog = new THREE.FogExp2(0x080408, 0.032);

  // PBR environment for reflections
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(0.06)).texture;
  scene.environment = envTex;
  pmrem.dispose();

  setupLights();
  createTable();
  createBoard();
  createSnakes();
  createLadders();

  // Render loop
  (function loop() {
    requestAnimationFrame(loop);
    renderer.render(scene, camera);
  })();

  window.addEventListener('resize', () => {
    const W = canvas.clientWidth, H = canvas.clientHeight;
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    renderer.setSize(W, H, false);
  });
}

/* ══════════════════════════════════════════════════════════════
   LIGHTING
══════════════════════════════════════════════════════════════ */
function setupLights() {
  // Sky-ground hemisphere
  scene.add(new THREE.HemisphereLight(0xfff0d8, 0x503020, 0.65));

  // Key light — warm sunlight/lamp from upper right
  const key = new THREE.DirectionalLight(0xfff4e0, 4.0);
  key.position.set(8, 20, 14);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = key.shadow.camera.bottom = -9;
  key.shadow.camera.right = key.shadow.camera.top = 9;
  key.shadow.camera.far = 45;
  key.shadow.bias = -0.001;
  scene.add(key);

  // Warm fill (fireplace / left side)
  const fill = new THREE.PointLight(0xff5c14, 2.2, 28, 2);
  fill.position.set(-8, 9, -4);
  scene.add(fill);

  // Cool blue rim (opposite corner for depth)
  const rim = new THREE.PointLight(0x3060c0, 1.4, 22, 2);
  rim.position.set(7, 6, -10);
  scene.add(rim);

  // Under-board uplight (subtle)
  const upl = new THREE.PointLight(0xffd070, 0.8, 12, 2);
  upl.position.set(0, -2, 0);
  scene.add(upl);
}

/* ══════════════════════════════════════════════════════════════
   TABLE SURFACE
══════════════════════════════════════════════════════════════ */
function createTable() {
  const tex = makeWoodTex(0x140600, 0x2e1004, 0x4a1e0a, 512, 5, 5);
  const mat = new THREE.MeshStandardMaterial({
    map: tex, roughness: 0.88, metalness: 0.0, envMapIntensity: 0.35,
  });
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
  // Side / bottom body — dark mahogany
  const sideTex = makeWoodTex(0x2a0800, 0x5a1a0c, 0x7a2e14, 256, 3, 1);
  const sideMat = new THREE.MeshStandardMaterial({
    map: sideTex, roughness: 0.55, metalness: 0.06, envMapIntensity: 0.7,
  });
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(BOARD_SIZE, BOARD_THICKNESS, BOARD_SIZE), sideMat);
  body.castShadow = true;
  body.receiveShadow = true;
  scene.add(body);

  // Playing surface — canvas texture
  const surfTex = makeBoardTexture();
  const surfMat = new THREE.MeshStandardMaterial({
    map: surfTex, roughness: 0.42, metalness: 0.02, envMapIntensity: 0.3,
  });
  const surf = new THREE.Mesh(new THREE.PlaneGeometry(BOARD_SIZE, BOARD_SIZE), surfMat);
  surf.rotation.x = -Math.PI / 2;
  surf.position.y = BOARD_TOP + 0.003;
  surf.receiveShadow = true;
  scene.add(surf);

  // Gold border frame
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xd4a020, roughness: 0.25, metalness: 0.80, envMapIntensity: 1.2,
  });
  const BW = 0.14, BH = BOARD_THICKNESS * 0.55;
  [
    { p: [0, 0, 5 + BW / 2],         s: [BOARD_SIZE + BW * 2, BH, BW] },
    { p: [0, 0, -(5 + BW / 2)],      s: [BOARD_SIZE + BW * 2, BH, BW] },
    { p: [5 + BW / 2, 0, 0],         s: [BW, BH, BOARD_SIZE] },
    { p: [-(5 + BW / 2), 0, 0],      s: [BW, BH, BOARD_SIZE] },
  ].forEach(({ p, s }) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(...s), goldMat);
    m.position.set(p[0], p[1] + BOARD_TOP * 0.3, p[2]);
    m.castShadow = true;
    scene.add(m);
  });

  // Corner ornament spheres
  const ornMat = new THREE.MeshStandardMaterial({
    color: 0xffd060, roughness: 0.15, metalness: 0.9, envMapIntensity: 1.5,
  });
  for (const [sx, sz] of [[-1,-1],[-1,1],[1,-1],[1,1]]) {
    const orn = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 10), ornMat);
    orn.position.set(sx * (5 + BW / 2), BOARD_TOP + 0.06, sz * (5 + BW / 2));
    scene.add(orn);
  }
}

/* ══════════════════════════════════════════════════════════════
   SNAKES  (TubeGeometry along CatmullRomCurve3)
══════════════════════════════════════════════════════════════ */
function createSnakes() {
  Object.entries(SNAKES).forEach(([h, t], i) => makeSnake(+h, +t, i));
}

function makeSnake(headCell, tailCell, idx) {
  const [bodyHex, patHex, eyeHex, tubeR] = SNAKE_SPECS[idx % SNAKE_SPECS.length];

  const hP = cellToPos(headCell).clone();
  const tP = cellToPos(tailCell).clone();
  hP.y = BOARD_TOP + tubeR * 1.3;   // head raised
  tP.y = BOARD_TOP + tubeR * 0.35;  // tail rests flat

  const dx = tP.x - hP.x, dz = tP.z - hP.z;
  const len = Math.sqrt(dx * dx + dz * dz);
  const pX = -dz / len, pZ = dx / len;
  const amp = Math.min(2.4, Math.max(0.9, len * 0.28));

  const mid = new THREE.Vector3(hP.x + dx * 0.5, BOARD_TOP + tubeR * 0.85, hP.z + dz * 0.5);
  const cp = (tx, tz, side, fy) =>
    new THREE.Vector3(hP.x + dx * tx + pX * amp * side, BOARD_TOP + tubeR * fy, hP.z + dz * tz + pZ * amp * side);

  const curve = new THREE.CatmullRomCurve3([
    hP,
    cp(0.15, 0.15,  1, 1.1),
    cp(0.38, 0.38,  1, 0.9),
    mid,
    cp(0.62, 0.62, -1, 0.8),
    cp(0.85, 0.85, -1, 0.6),
    tP,
  ]);

  // Body tube
  const tubeGeo = new THREE.TubeGeometry(curve, 80, tubeR, 12, false);
  const snakeTex = makeSnakeTex(bodyHex, patHex);
  const bodyMat = new THREE.MeshStandardMaterial({
    map: snakeTex,
    color: new THREE.Color(bodyHex),
    roughness: 0.52,
    metalness: 0.10,
    envMapIntensity: 0.6,
  });
  const tube = new THREE.Mesh(tubeGeo, bodyMat);
  tube.castShadow = true;
  tube.receiveShadow = true;
  scene.add(tube);

  // Head sphere (enlarged, slightly elongated)
  const headGeo = new THREE.SphereGeometry(tubeR * 1.55, 14, 10);
  const headMat = new THREE.MeshStandardMaterial({
    color: bodyHex, roughness: 0.44, metalness: 0.12, envMapIntensity: 0.8,
    map: snakeTex,
  });
  const headMesh = new THREE.Mesh(headGeo, headMat);
  headMesh.position.copy(hP);
  // Head direction: from body toward head tip
  const headDir = new THREE.Vector3(hP.x - (hP.x + dx * 0.15 + pX * amp),
                                     0,
                                     hP.z - (hP.z + dz * 0.15 + pZ * amp)).normalize();
  headMesh.position.addScaledVector(headDir, tubeR * 0.5);
  headMesh.scale.set(1.0, 0.68, 1.45);   // flatten vertically, elongate forward
  const qh = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 0, -1), headDir.clone().setY(0).normalize());
  headMesh.quaternion.copy(qh);
  headMesh.castShadow = true;
  scene.add(headMesh);

  // Eyes
  const sideV = new THREE.Vector3(-headDir.z, 0, headDir.x).normalize();
  for (const side of [-1, 1]) {
    const eBase = headMesh.position.clone()
      .addScaledVector(headDir, tubeR * 0.55)
      .addScaledVector(sideV, tubeR * 0.9 * side)
      .add(new THREE.Vector3(0, tubeR * 0.38, 0));

    // Eye socket
    scene.add(Object.assign(new THREE.Mesh(
      new THREE.SphereGeometry(tubeR * 0.46, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0x060606, roughness: 0.25, metalness: 0.1 })
    ), { position: eBase.clone() }));

    // Iris — amber/species colour
    const irisGid = `iris_${Math.random()}`;
    const irisMat = new THREE.MeshStandardMaterial({
      color: eyeHex, roughness: 0.15, metalness: 0.1, envMapIntensity: 2.0,
    });
    const iris = new THREE.Mesh(new THREE.SphereGeometry(tubeR * 0.38, 8, 8), irisMat);
    iris.position.copy(eBase).addScaledVector(headDir, tubeR * 0.08);
    scene.add(iris);

    // Vertical slit pupil
    const pupil = new THREE.Mesh(
      new THREE.SphereGeometry(tubeR * 0.16, 6, 6),
      new THREE.MeshStandardMaterial({ color: 0x010101, roughness: 0.2 })
    );
    pupil.position.copy(eBase).addScaledVector(headDir, tubeR * 0.14);
    pupil.scale.y = 0.2;   // flatten to vertical slit
    scene.add(pupil);

    // Specular highlight
    const spec = new THREE.Mesh(
      new THREE.SphereGeometry(tubeR * 0.10, 6, 6),
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.8, roughness: 0 })
    );
    spec.position.copy(eBase)
      .addScaledVector(headDir, tubeR * 0.18)
      .add(new THREE.Vector3(0, tubeR * 0.14, 0));
    scene.add(spec);
  }

  // Forked tongue
  const tongueBase = headMesh.position.clone().addScaledVector(headDir, tubeR * 1.6);
  const tongueMid  = tongueBase.clone().addScaledVector(headDir, tubeR * 0.9);
  const tongueMat  = new THREE.MeshStandardMaterial({ color: 0xcc1010, roughness: 0.5 });
  for (const side of [-1, 1]) {
    const tip = tongueMid.clone()
      .addScaledVector(headDir, tubeR * 0.7)
      .addScaledVector(sideV, tubeR * 0.45 * side);
    const tCurve = new THREE.LineCurve3(tongueBase.clone().setY(tongueBase.y), tip);
    const tGeo = new THREE.TubeGeometry(tCurve, 4, tubeR * 0.055, 4, false);
    scene.add(new THREE.Mesh(tGeo, tongueMat));
  }

  // Tail tip — tapered cone
  const tailDir = new THREE.Vector3(tP.x - (hP.x + dx * 0.85 - pX * amp),
                                     0,
                                     tP.z - (hP.z + dz * 0.85 - pZ * amp)).normalize();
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
   LADDERS  (TubeGeometry rails + CylinderGeometry rungs)
══════════════════════════════════════════════════════════════ */
function createLadders() {
  Object.entries(LADDERS).forEach(([f, t]) => makeLadder(+f, +t));
}

function makeLadder(fromCell, toCell) {
  const fP = cellToPos(fromCell).clone();
  const tP = cellToPos(toCell).clone();
  fP.y = tP.y = BOARD_TOP + 0.04;

  const dx = tP.x - fP.x, dz = tP.z - fP.z;
  const len = Math.sqrt(dx * dx + dz * dz);
  const pX = -dz / len, pZ = dx / len;

  const RAIL_SEP = 0.19, RAIL_R = 0.026, RUNG_R = 0.019;
  const ARC_H   = 0.07;

  const railTex = makeWoodTex(0x2a0e00, 0x6a2e10, 0x9a4e20, 256, 1, 6);
  const railMat = new THREE.MeshStandardMaterial({
    map: railTex, roughness: 0.72, metalness: 0.0, envMapIntensity: 0.35,
  });
  const rungMat = new THREE.MeshStandardMaterial({
    color: 0x8a4818, roughness: 0.78, metalness: 0.02,
  });
  const boltMat = new THREE.MeshStandardMaterial({
    color: 0x808080, roughness: 0.3, metalness: 0.92, envMapIntensity: 1.2,
  });

  // Two rails
  for (const side of [-1, 1]) {
    const o = RAIL_SEP * side;
    const r0 = new THREE.Vector3(fP.x + pX * o, fP.y, fP.z + pZ * o);
    const r1 = new THREE.Vector3(tP.x + pX * o, tP.y, tP.z + pZ * o);
    const rM = r0.clone().lerp(r1, 0.5);
    rM.y += ARC_H;
    const railCurve = new THREE.QuadraticBezierCurve3(r0, rM, r1);
    const rail = new THREE.Mesh(new THREE.TubeGeometry(railCurve, 24, RAIL_R, 8, false), railMat);
    rail.castShadow = rail.receiveShadow = true;
    scene.add(rail);

    // Rail end caps
    for (const ep of [r0, r1]) {
      const cap = new THREE.Mesh(new THREE.SphereGeometry(RAIL_R * 1.3, 7, 7), railMat);
      cap.position.copy(ep);
      scene.add(cap);
    }
  }

  // Rungs
  const rungCount = Math.max(3, Math.floor(len * 1.9));
  for (let i = 1; i < rungCount; i++) {
    const t = i / rungCount;
    const arcY = fP.y + Math.sin(Math.PI * t) * ARC_H;
    const cx = fP.x + dx * t, cz = fP.z + dz * t;
    const r0 = new THREE.Vector3(cx + pX * RAIL_SEP, arcY, cz + pZ * RAIL_SEP);
    const r1 = new THREE.Vector3(cx - pX * RAIL_SEP, arcY, cz - pZ * RAIL_SEP);

    // Rung cylinder
    scene.add(cylBetween(r0, r1, RUNG_R, rungMat));

    // Metal bolts at each end
    for (const bp of [r0, r1]) {
      const bolt = new THREE.Mesh(new THREE.SphereGeometry(RAIL_R * 1.55, 7, 7), boltMat);
      bolt.position.copy(bp);
      scene.add(bolt);

      // Bolt highlight dot
      const hl = new THREE.Mesh(
        new THREE.SphereGeometry(RAIL_R * 0.5, 5, 5),
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0, metalness: 0,
          emissive: 0xffffff, emissiveIntensity: 0.3 })
      );
      hl.position.copy(bp).add(new THREE.Vector3(0, RAIL_R * 1.3, 0));
      scene.add(hl);
    }
  }
}

function cylBetween(a, b, r, mat) {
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
   PLAYER TOKENS  (glass pawn)
══════════════════════════════════════════════════════════════ */
function makeToken(colorHex) {
  const group = new THREE.Group();
  const col = new THREE.Color(colorHex);
  const mat = new THREE.MeshPhysicalMaterial({
    color: col,
    roughness: 0.06,
    metalness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    transmission: 0.32,
    ior: 1.56,
    thickness: 0.35,
    envMapIntensity: 2.5,
  });

  // Base disc
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.21, 0.07, 18), mat);
  base.position.y = 0.035;
  base.castShadow = true;
  group.add(base);

  // Waist taper
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.14, 0.16, 18), mat);
  neck.position.y = 0.15;
  neck.castShadow = true;
  group.add(neck);

  // Head sphere
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 18, 18), mat);
  head.position.y = 0.315;
  head.castShadow = true;
  group.add(head);

  // Specular highlight
  const hl = new THREE.Mesh(
    new THREE.SphereGeometry(0.042, 8, 8),
    new THREE.MeshStandardMaterial({
      color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.6, roughness: 0,
    })
  );
  hl.position.set(0.055, 0.375, 0.08);
  group.add(hl);

  return group;
}

function ensureToken(player) {
  if (playerTokens[player.id]) return;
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
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function moveTokenTo(playerId, targetCell, durMs = 120) {
  return new Promise(resolve => {
    const token = playerTokens[playerId];
    if (!token) { resolve(); return; }
    const target = cellToPos(targetCell);
    const start  = token.position.clone();
    const t0     = performance.now();

    function tick() {
      const t = Math.min(1, (performance.now() - t0) / durMs);
      const e = t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;   // smooth-step
      token.position.x = start.x + (target.x - start.x) * e;
      token.position.z = start.z + (target.z - start.z) * e;
      token.position.y = TOKEN_HEIGHT + Math.sin(Math.PI * t) * 0.4;
      if (t < 1) requestAnimationFrame(tick);
      else { token.position.copy(target); token.position.y = TOKEN_HEIGHT; resolve(); }
    }
    requestAnimationFrame(tick);
  });
}

async function animateMove(result) {
  animating = true;

  const fromPos  = displayPos[result.playerId] ?? 1;
  const rolledTo = result.rolledTo;
  const finalPos = result.finalPosition;

  // Step by step hop across cells
  let cur = fromPos;
  while (cur !== rolledTo) {
    cur += cur < rolledTo ? 1 : -1;
    displayPos[result.playerId] = cur;
    await moveTokenTo(result.playerId, cur, 105);
  }

  // Snake bite — slide down
  if (result.snake) {
    await sleep(400);
    playSnakeSound();
    let sc = rolledTo;
    while (sc > finalPos) {
      sc--;
      displayPos[result.playerId] = sc;
      await moveTokenTo(result.playerId, sc, 115);
    }
  } else if (result.ladder) {
    await sleep(300);
    playLadderSound();
    let lc = rolledTo;
    while (lc < finalPos) {
      lc++;
      displayPos[result.playerId] = lc;
      await moveTokenTo(result.playerId, lc, 65);
    }
  }

  displayPos[result.playerId] = finalPos;
  const tk = playerTokens[result.playerId];
  if (tk) { const fp = cellToPos(finalPos); tk.position.copy(fp); tk.position.y = TOKEN_HEIGHT; }

  if (result.won) {
    const winner = animPlayers.find(p => p.id === result.playerId);
    await sleep(500);
    playWinSound();
    if (winner) showWinScreen(winner);
  }

  animating = false;

  if (pendingState) {
    const ps = pendingState; pendingState = null;
    ps.players.forEach(p => { displayPos[p.id] = p.position; });
    animPlayers = ps.players;
    syncTokens(ps.players);
    renderGame(ps);
  }
}

function syncTokens(players) {
  players.forEach(p => {
    ensureToken(p);
    const pos = cellToPos(displayPos[p.id] ?? p.position);
    playerTokens[p.id].position.copy(pos);
    playerTokens[p.id].position.y = TOKEN_HEIGHT;
  });
}

/* ══════════════════════════════════════════════════════════════
   AUDIO
══════════════════════════════════════════════════════════════ */
function getAudio() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  return audioCtx;
}

function playDiceSound() {
  try {
    const ctx = getAudio();
    for (let i = 0; i < 6; i++) {
      const t = ctx.currentTime + i * 0.055;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.connect(g); g.connect(ctx.destination);
      o.type = 'square';
      o.frequency.setValueAtTime(80 + Math.random() * 160, t);
      g.gain.setValueAtTime(0.12, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      o.start(t); o.stop(t + 0.06);
    }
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
    [[523,0],[659,0.15],[784,0.3],[1047,0.5],[1319,0.65]].forEach(([freq, dt]) => {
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
   SOCKET
══════════════════════════════════════════════════════════════ */
function getSocket() {
  if (socket) return socket;
  if (typeof io === 'undefined') { showError('Cannot connect to server.'); return null; }

  socket = io({ path: '/api/socket.io' });

  socket.on('room_state', (state) => {
    if (!state.started) { showWaiting(state); return; }

    if (!boardBuilt) {
      showGame();
      boardBuilt = true;
      if (!renderer) initScene();
      state.players.forEach(p => {
        displayPos[p.id] = p.position;
        ensureToken(p);
      });
    }

    animPlayers = state.players;

    if (animating) {
      pendingState = state;
    } else {
      state.players.forEach(p => { displayPos[p.id] = p.position; });
      syncTokens(state.players);
      renderGame(state);
    }
  });

  socket.on('roll_result', async (result) => {
    animateDice(result.d1, result.d2);
    showRollLog(result);
    playDiceSound();
    await sleep(320);
    await animateMove(result);
  });

  socket.on('error', msg => showError(msg));
  socket.on('connect_error', () => showError('Connection failed. Is the server running?'));

  return socket;
}

/* ══════════════════════════════════════════════════════════════
   UI HELPERS
══════════════════════════════════════════════════════════════ */
function showScreen(name) {
  ['join', 'waiting', 'game'].forEach(s =>
    document.getElementById(`screen-${s}`).classList.toggle('hidden', s !== name));
}

function showError(msg) {
  const el = document.getElementById('join-error');
  if (el) { el.textContent = msg; setTimeout(() => { if (el) el.textContent = ''; }, 4000); }
}

function showWaiting(state) {
  showScreen('waiting');
  document.getElementById('display-room-code').textContent = state.roomId;
  const list = document.getElementById('waiting-player-list');
  list.innerHTML = '';
  state.players.forEach(p => {
    const li = document.createElement('li');
    const dot = document.createElement('div');
    dot.className = 'waiting-dot'; dot.style.background = p.color;
    li.appendChild(dot);
    li.appendChild(document.createTextNode(p.name + (p.id === state.hostId ? ' 👑' : '')));
    list.appendChild(li);
  });
  document.getElementById('btn-start').classList.toggle('hidden', socket?.id !== state.hostId);
}

function showGame() { showScreen('game'); }

function renderGame(state) {
  const current  = state.players[state.currentIdx];
  const isMyTurn = current?.id === socket?.id;

  document.getElementById('turn-dot').style.cssText =
    `background:${current?.color||'#ccc'};box-shadow:0 0 10px ${current?.color||'#ccc'}`;
  document.getElementById('turn-label').textContent = state.gameOver
    ? '🎉 Game Over!' : isMyTurn ? '⚡ Your turn!' : `${current?.name}'s turn`;

  document.getElementById('roll-btn').disabled = !isMyTurn || state.gameOver || animating;

  const panel = document.getElementById('player-panel');
  panel.innerHTML = '';
  state.players.forEach((p, i) => {
    const card = document.createElement('div');
    card.className = 'player-card';
    if (i === state.currentIdx) card.classList.add('active-card');
    if (p.won)                  card.classList.add('won-card');
    const dot = document.createElement('div');
    dot.className = 'card-dot'; dot.style.background = p.color;
    const label = document.createElement('span');
    label.textContent = p.won
      ? `${p.name} 🏆`
      : `${p.name}${p.id === socket?.id ? ' (you)' : ''}: sq ${p.position}`;
    card.appendChild(dot); card.appendChild(label);
    panel.appendChild(card);
  });
}

function animateDice(d1, d2) {
  const e1 = document.getElementById('die1'), e2 = document.getElementById('die2');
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

function showRollLog(result) {
  const log = document.getElementById('roll-result');
  const span = document.createElement('span');
  span.textContent = result.message;
  if (result.ladder) span.className = 'log-ladder';
  else if (result.snake) span.className = 'log-snake';
  else if (result.won)   span.className = 'log-win';
  log.innerHTML = ''; log.appendChild(span);
}

function showWinScreen(player) {
  const ws = document.getElementById('win-screen');
  ws.classList.remove('hidden');
  document.getElementById('win-name').textContent = player.name;
  document.getElementById('win-name').style.color = player.color;
  stopConfetti = launchConfetti(document.getElementById('confetti-canvas'));
}

function launchConfetti(canvas) {
  canvas.width = canvas.offsetWidth || window.innerWidth;
  canvas.height = canvas.offsetHeight || window.innerHeight;
  const ctx = canvas.getContext('2d');
  const COLS = ['#ff4081','#ffd740','#69f0ae','#40c4ff','#ea80fc','#ff6e40','#fff'];
  const pts = Array.from({ length: 180 }, () => ({
    x: Math.random() * canvas.width, y: Math.random() * canvas.height - canvas.height,
    w: Math.random() * 10 + 5, h: Math.random() * 5 + 3,
    color: COLS[Math.floor(Math.random() * COLS.length)],
    sx: Math.random() * 4 - 2, sy: Math.random() * 4 + 2,
    ang: Math.random() * 360, spin: Math.random() * 8 - 4,
    wb: Math.random() * Math.PI * 2, wbs: Math.random() * 0.1 + 0.02,
  }));
  let rafId;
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
   GAME ACTIONS  (exposed to HTML onclick)
══════════════════════════════════════════════════════════════ */
function joinRoom() {
  const name = document.getElementById('input-name').value.trim();
  const room = document.getElementById('input-room').value.trim().toUpperCase();
  if (!name) { showError('Please enter your name.'); return; }
  if (!room)  { showError('Please enter a room code.'); return; }
  const s = getSocket();
  if (!s) return;
  myRoomId = room;
  s.emit('join_room', { roomId: room, playerName: name });
}

function startGame() { getSocket()?.emit('start_game'); }

function emitRoll() {
  document.getElementById('roll-btn').disabled = true;
  getSocket()?.emit('roll_dice');
}

function leaveGame() {
  stopConfetti?.();
  stopConfetti = null;
  document.getElementById('win-screen').classList.add('hidden');
  socket?.disconnect();
  boardBuilt = false;
  Object.keys(playerTokens).forEach(id => { scene?.remove(playerTokens[id]); delete playerTokens[id]; });
  Object.keys(displayPos).forEach(k => delete displayPos[k]);
  showScreen('join');
  setTimeout(() => location.reload(), 80);
}

function copyRoomLink() {
  const code = myRoomId || document.getElementById('display-room-code')?.textContent;
  const url  = `${location.origin}${location.pathname}?room=${code}`;
  navigator.clipboard.writeText(url)
    .then(() => {
      const t = document.getElementById('copy-toast');
      t.classList.remove('hidden');
      setTimeout(() => t.classList.add('hidden'), 2500);
    })
    .catch(() => prompt('Copy this link:', url));
}

// Expose to HTML onclick (modules don't add to global scope automatically)
Object.assign(window, { joinRoom, startGame, emitRoll, leaveGame, copyRoomLink });

/* ══════════════════════════════════════════════════════════════
   WIRE UP BUTTONS  &  URL PARAM
══════════════════════════════════════════════════════════════ */
document.getElementById('btn-join').addEventListener('click', joinRoom);
document.getElementById('btn-start').addEventListener('click', startGame);
document.getElementById('btn-copy-link').addEventListener('click', copyRoomLink);
document.getElementById('roll-btn').addEventListener('click', emitRoll);
document.getElementById('btn-leave').addEventListener('click', leaveGame);
document.getElementById('btn-play-again').addEventListener('click', leaveGame);

document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !document.getElementById('screen-join').classList.contains('hidden'))
    joinRoom();
});

// Auto-fill room code from URL ?room=XXX
(function () {
  const room = new URLSearchParams(location.search).get('room');
  if (room) {
    const el = document.getElementById('input-room');
    if (el) el.value = room.toUpperCase();
    document.getElementById('input-name')?.focus();
  }
})();

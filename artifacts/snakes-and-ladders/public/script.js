/* ── Board data ── */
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

const SLOT_POSITIONS = {
  1: [[50, 50]],
  2: [[28, 50], [72, 50]],
  3: [[28, 30], [72, 30], [50, 70]],
  4: [[27, 27], [73, 27], [27, 73], [73, 73]],
};
const TOKEN_SIZE = { 1: 52, 2: 38, 3: 34, 4: 30 };

/* ── State ── */
const cellMap   = {};
const displayPos = {};    // visual position of each player token
let animPlayers  = [];    // players array at time of last room_state
let pendingState = null;  // room_state received during animation
let animating    = false;

let myRoomId = null;
let boardBuilt = false;
let socket = null;
let stopConfetti = null;
let audioCtx = null;

/* ── Audio ── */
function getAudio() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  return audioCtx;
}

function playDiceSound() {
  try {
    const ctx = getAudio();
    for (let i = 0; i < 6; i++) {
      const t = ctx.currentTime + i * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain); gain.connect(ctx.destination);
      osc.type = 'square';
      osc.frequency.setValueAtTime(80 + Math.random() * 160, t);
      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      osc.start(t); osc.stop(t + 0.06);
    }
  } catch (_) {}
}

function playLadderSound() {
  try {
    const ctx = getAudio();
    [261, 329, 392, 523, 659].forEach((freq, i) => {
      const t = ctx.currentTime + i * 0.1;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain); gain.connect(ctx.destination);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.25, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.start(t); osc.stop(t + 0.3);
    });
  } catch (_) {}
}

function playSnakeSound() {
  try {
    const ctx = getAudio();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain); gain.connect(ctx.destination);
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(520, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(80, ctx.currentTime + 0.55);
    gain.gain.setValueAtTime(0.25, ctx.currentTime);
    gain.gain.setValueAtTime(0.25, ctx.currentTime + 0.3);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    osc.start(ctx.currentTime); osc.stop(ctx.currentTime + 0.65);
  } catch (_) {}
}

function playWinSound() {
  try {
    const ctx = getAudio();
    [[523,0],[659,0.15],[784,0.3],[1047,0.5],[1319,0.65]].forEach(([freq, dt]) => {
      const t = ctx.currentTime + dt;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain); gain.connect(ctx.destination);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.3, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
      osc.start(t); osc.stop(t + 0.55);
    });
  } catch (_) {}
}

/* ── Socket ── */
function getSocket() {
  if (socket) return socket;
  if (typeof io === 'undefined') { showError('Cannot connect to server. Please refresh.'); return null; }

  socket = io({ path: '/api/socket.io' });

  socket.on('connect', () => {});

  socket.on('room_state', (state) => {
    if (!state.started) {
      showWaiting(state);
      return;
    }

    if (!boardBuilt) {
      showGame();
      buildBoard();
      boardBuilt = true;
      state.players.forEach(p => { displayPos[p.id] = p.position; });
      requestAnimationFrame(() => requestAnimationFrame(drawOverlay));
      window.addEventListener('resize', drawOverlay);
    }

    animPlayers = state.players;

    if (animating) {
      pendingState = state;
    } else {
      state.players.forEach(p => { displayPos[p.id] = p.position; });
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

  socket.on('error', (msg) => { showError(msg); });
  socket.on('connect_error', () => { showError('Connection failed. Is the server running?'); });

  return socket;
}

/* ── Animation helpers ── */
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function animateMove(result) {
  animating = true;

  const fromPos    = displayPos[result.playerId] ?? 1;
  const rolledTo   = result.rolledTo;
  const finalPos   = result.finalPosition;

  /* Step through cells from fromPos → rolledTo */
  if (rolledTo !== fromPos) {
    let cur = fromPos;
    while (cur !== rolledTo) {
      cur = cur < rolledTo ? cur + 1 : cur - 1;
      displayPos[result.playerId] = cur;
      renderTokensFromDisplay(animPlayers, result.playerId, 'token-move');
      await sleep(95);
    }
  }

  /* Snake or ladder animation */
  if (result.snake) {
    await sleep(450);
    playSnakeSound();
    let sc = rolledTo;
    while (sc > finalPos) {
      sc--;
      displayPos[result.playerId] = sc;
      renderTokensFromDisplay(animPlayers, result.playerId, 'token-snake');
      await sleep(110);
    }
  } else if (result.ladder) {
    await sleep(350);
    playLadderSound();
    let lc = rolledTo;
    while (lc < finalPos) {
      lc++;
      displayPos[result.playerId] = lc;
      renderTokensFromDisplay(animPlayers, result.playerId, 'token-ladder');
      await sleep(65);
    }
  }

  displayPos[result.playerId] = finalPos;
  renderTokensFromDisplay(animPlayers, result.playerId, result.snake ? 'token-snake' : result.ladder ? 'token-ladder' : 'token-move');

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
    renderGame(ps);
  }
}

/* ── Join / leave ── */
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

function startGame()  { getSocket()?.emit('start_game'); }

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
  Object.keys(cellMap).forEach(k => delete cellMap[k]);
  Object.keys(displayPos).forEach(k => delete displayPos[k]);
  window.removeEventListener('resize', drawOverlay);
  document.getElementById('board').innerHTML = '';
  document.getElementById('roll-result').innerHTML = '';
  document.getElementById('die1').textContent = '?';
  document.getElementById('die2').textContent = '?';
  showScreen('join');
  setTimeout(() => location.reload(), 80);
}

/* ── Screen helpers ── */
function showScreen(name) {
  ['join','waiting','game'].forEach(s =>
    document.getElementById(`screen-${s}`).classList.toggle('hidden', s !== name)
  );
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
    li.appendChild(document.createTextNode(p.name + (p.id === state.hostId ? ' 👑 (host)' : '')));
    list.appendChild(li);
  });

  const startBtn = document.getElementById('btn-start');
  startBtn.classList.toggle('hidden', !(socket && socket.id === state.hostId));
}

function copyRoomLink() {
  const code = myRoomId || document.getElementById('display-room-code').textContent;
  const url  = `${location.origin}${location.pathname}?room=${code}`;
  navigator.clipboard.writeText(url)
    .then(() => {
      const t = document.getElementById('copy-toast');
      t.classList.remove('hidden');
      setTimeout(() => t.classList.add('hidden'), 2500);
    })
    .catch(() => prompt('Copy this link to invite friends:', url));
}

function showGame() { showScreen('game'); }

/* ── Game rendering ── */
function renderGame(state) {
  const current    = state.players[state.currentIdx];
  const isMyTurn   = current?.id === socket?.id;

  document.getElementById('turn-dot').style.background = current?.color || '#ccc';
  document.getElementById('turn-dot').style.boxShadow  = `0 0 10px ${current?.color || '#ccc'}`;
  document.getElementById('turn-label').textContent = state.gameOver
    ? '🎉 Game Over!'
    : isMyTurn ? '⚡ Your turn!' : `${current?.name}'s turn`;

  document.getElementById('roll-btn').disabled = !isMyTurn || state.gameOver || animating;

  const panel = document.getElementById('player-panel');
  panel.innerHTML = '';
  state.players.forEach((p, i) => {
    const card = document.createElement('div');
    card.className = 'player-card';
    if (i === state.currentIdx) card.classList.add('active-card');
    if (p.won)              card.classList.add('won-card');
    if (p.id === socket?.id) card.classList.add('me-card');

    const dot = document.createElement('div');
    dot.className = 'card-dot'; dot.style.background = p.color;

    const label = document.createElement('span');
    label.textContent = p.won
      ? `${p.name} 🏆`
      : `${p.name}${p.id === socket?.id ? ' (you)' : ''}: sq ${p.position}`;

    card.appendChild(dot); card.appendChild(label);
    panel.appendChild(card);
  });

  renderTokensFromDisplay(state.players);
}

/* ── Board ── */
function buildBoard() {
  const board = document.getElementById('board');
  board.innerHTML = '';

  for (let rowFromBottom = 9; rowFromBottom >= 0; rowFromBottom--) {
    const rowNum   = rowFromBottom + 1;
    const rowStart = rowFromBottom * 10 + 1;
    const numbers  = Array.from({ length: 10 }, (_, c) => rowStart + c);
    if (rowFromBottom % 2 === 1) numbers.reverse();

    numbers.forEach((num, colIdx) => {
      const cell = document.createElement('div');
      cell.className = `cell row-${rowNum} ${colIdx % 2 === 0 ? 'col-a' : 'col-b'}`;
      if (LADDERS[num])                              cell.classList.add('ladder-start');
      if (Object.values(LADDERS).includes(num))      cell.classList.add('ladder-end');
      if (SNAKES[num])                               cell.classList.add('snake-head');
      if (Object.values(SNAKES).includes(num))       cell.classList.add('snake-tail');

      const label = document.createElement('span');
      label.className = 'cell-number';
      label.textContent = num;
      cell.appendChild(label);
      cellMap[num] = cell;
      board.appendChild(cell);
    });
  }
}

/* ── Token rendering ── */
function lighten(hex) {
  const r = parseInt(hex.slice(1,3),16), g = parseInt(hex.slice(3,5),16), b = parseInt(hex.slice(5,7),16);
  return `rgb(${Math.min(255,r+90)},${Math.min(255,g+90)},${Math.min(255,b+90)})`;
}

function renderTokensFromDisplay(players, movingId = null, animClass = null) {
  document.querySelectorAll('.player-token').forEach(t => t.remove());

  const posMap = {};
  players.forEach(p => {
    const pos = displayPos[p.id] ?? p.position;
    (posMap[pos] = posMap[pos] || []).push(p);
  });

  Object.entries(posMap).forEach(([pos, occupants]) => {
    const n     = Math.min(occupants.length, 4);
    const slots = SLOT_POSITIONS[n] || SLOT_POSITIONS[4];
    const size  = TOKEN_SIZE[n]     || TOKEN_SIZE[4];

    occupants.forEach((player, si) => {
      const cell = cellMap[Number(pos)];
      if (!cell) return;
      const [sx, sy] = slots[si] || slots[0];
      const tx = sx - 50, ty = sy - 50;

      const token = document.createElement('div');
      token.className = 'player-token';
      if (player.id === movingId && animClass) token.classList.add(animClass);
      token.style.cssText = `
        width:${size}%;height:${size}%;
        left:${sx}%;top:${sy}%;
        --tx:${tx}%;--ty:${ty}%;
        transform:translate(${tx}%,${ty}%);
        background:radial-gradient(circle at 32% 32%,${lighten(player.color)},${player.color} 70%);
      `;
      cell.appendChild(token);
    });
  });
}

/* ── Dice display ── */
function animateDice(d1, d2) {
  const e1 = document.getElementById('die1'), e2 = document.getElementById('die2');
  let t = 0;
  const interval = setInterval(() => {
    e1.textContent = DICE_FACE[Math.ceil(Math.random()*6)];
    e2.textContent = DICE_FACE[Math.ceil(Math.random()*6)];
    t += 50;
    if (t >= 300) {
      clearInterval(interval);
      e1.textContent = DICE_FACE[d1];
      e2.textContent = DICE_FACE[d2];
    }
  }, 50);
  e1.classList.add('rolling'); e2.classList.add('rolling');
  setTimeout(() => { e1.classList.remove('rolling'); e2.classList.remove('rolling'); }, 350);
}

function showRollLog(result) {
  const log = document.getElementById('roll-result');
  const span = document.createElement('span');
  span.textContent = result.message;
  if (result.ladder)     span.className = 'log-ladder';
  else if (result.snake) span.className = 'log-snake';
  else if (result.won)   span.className = 'log-win';
  log.innerHTML = '';
  log.appendChild(span);
}

/* ── Win screen ── */
function showWinScreen(player) {
  const ws = document.getElementById('win-screen');
  ws.classList.remove('hidden');
  document.getElementById('win-name').textContent = player.name;
  document.getElementById('win-name').style.color = player.color;
  stopConfetti = launchConfetti(document.getElementById('confetti-canvas'));
}

function launchConfetti(canvas) {
  canvas.width  = canvas.offsetWidth  || window.innerWidth;
  canvas.height = canvas.offsetHeight || window.innerHeight;
  const ctx = canvas.getContext('2d');
  const COLORS = ['#ff4081','#ffd740','#69f0ae','#40c4ff','#ea80fc','#ff6e40','#ffffff','#ffeb3b'];

  const particles = Array.from({ length: 180 }, () => ({
    x:        Math.random() * canvas.width,
    y:        Math.random() * canvas.height - canvas.height,
    w:        Math.random() * 10 + 5,
    h:        Math.random() * 5  + 3,
    color:    COLORS[Math.floor(Math.random() * COLORS.length)],
    speedX:   Math.random() * 4 - 2,
    speedY:   Math.random() * 4 + 2,
    angle:    Math.random() * 360,
    spin:     Math.random() * 8 - 4,
    wobble:   Math.random() * Math.PI * 2,
    wobbleS:  Math.random() * 0.1 + 0.02,
  }));

  let rafId;
  function tick() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    particles.forEach(p => {
      p.y += p.speedY;
      p.x += p.speedX + Math.sin(p.wobble) * 1.2;
      p.angle    += p.spin;
      p.wobble   += p.wobbleS;
      if (p.y > canvas.height) {
        p.y = -12; p.x = Math.random() * canvas.width;
      }
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle * Math.PI / 180);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    });
    rafId = requestAnimationFrame(tick);
  }
  tick();
  return () => cancelAnimationFrame(rafId);
}

/* ── SVG overlay ── */
function cellCenter(num) {
  const board = document.getElementById('board');
  const br = board.getBoundingClientRect();
  const cr = cellMap[num].getBoundingClientRect();
  return { x: cr.left - br.left + cr.width / 2, y: cr.top - br.top + cr.height / 2 };
}

function svgEl(tag, attrs) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
  return el;
}

function drawLadder(svg, from, to) {
  const dx = to.x - from.x, dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  const ux = dx / len, uy = dy / len;
  const W = Math.max(5, Math.min(9, len * 0.045));
  const px = -uy * W, py = ux * W;

  const defs = svgEl('defs', {});
  const gid  = `lg${Math.random().toString(36).slice(2,6)}`;
  const grad = svgEl('linearGradient', { id: gid, x1:'0%', y1:'0%', x2:'100%', y2:'0%' });
  grad.appendChild(svgEl('stop', { offset:'0%',   'stop-color':'#c8860a' }));
  grad.appendChild(svgEl('stop', { offset:'50%',  'stop-color':'#e8a820' }));
  grad.appendChild(svgEl('stop', { offset:'100%', 'stop-color':'#c8860a' }));
  defs.appendChild(grad); svg.appendChild(defs);

  const shadow = { stroke:'rgba(0,0,0,0.2)', 'stroke-width': String(W*2.8+2), 'stroke-linecap':'round' };
  svg.appendChild(svgEl('line',{x1:from.x+px+1,y1:from.y+py+1,x2:to.x+px+1,y2:to.y+py+1,...shadow}));
  svg.appendChild(svgEl('line',{x1:from.x-px+1,y1:from.y-py+1,x2:to.x-px+1,y2:to.y-py+1,...shadow}));

  const rail = { stroke:`url(#${gid})`, 'stroke-width': String(W*2), 'stroke-linecap':'round' };
  svg.appendChild(svgEl('line',{x1:from.x+px,y1:from.y+py,x2:to.x+px,y2:to.y+py,...rail}));
  svg.appendChild(svgEl('line',{x1:from.x-px,y1:from.y-py,x2:to.x-px,y2:to.y-py,...rail}));

  const rungs = Math.max(3, Math.floor(len / 18));
  for (let i = 1; i < rungs; i++) {
    const t = i / rungs;
    const cx = from.x + dx * t, cy = from.y + dy * t;
    svg.appendChild(svgEl('line', {
      x1: cx + px * 1.15, y1: cy + py * 1.15,
      x2: cx - px * 1.15, y2: cy - py * 1.15,
      stroke: '#b07010', 'stroke-width': String(W * 1.2), 'stroke-linecap': 'round',
    }));
    svg.appendChild(svgEl('line', {
      x1: cx + px * 1.05, y1: cy + py * 1.05,
      x2: cx - px * 1.05, y2: cy - py * 1.05,
      stroke: '#f0c040', 'stroke-width': String(W * 0.5), 'stroke-linecap': 'round', opacity: '0.5',
    }));
  }

  const R = W * 0.9;
  [[from.x, from.y], [to.x, to.y]].forEach(([cx, cy]) => {
    svg.appendChild(svgEl('circle', { cx, cy, r: String(R + 2), fill: '#7a3a00' }));
    svg.appendChild(svgEl('circle', { cx, cy, r: String(R),     fill: '#e8a820' }));
    svg.appendChild(svgEl('circle', { cx, cy, r: String(R * 0.45), fill: '#fff8e0', opacity: '0.5' }));
  });
}

function drawSnake(svg, from, to) {
  const dx = to.x - from.x, dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  const ux = dx / len, uy = dy / len, px = -uy, py = ux;
  const amp = Math.min(28, len * 0.26);

  const mid1x = from.x + dx * 0.25 + px * amp, mid1y = from.y + dy * 0.25 + py * amp;
  const mid2x = from.x + dx * 0.5  - px * amp, mid2y = from.y + dy * 0.5  - py * amp;
  const mid3x = from.x + dx * 0.75 + px * amp * 0.6, mid3y = from.y + dy * 0.75 + py * amp * 0.6;

  const d = `M ${from.x} ${from.y} C ${mid1x} ${mid1y}, ${mid2x} ${mid2y}, ${mid3x} ${mid3y} S ${to.x} ${to.y}, ${to.x} ${to.y}`;

  const W = Math.max(4, Math.min(8, len * 0.04));

  /* Shadow */
  svg.appendChild(svgEl('path',{ d, stroke:'rgba(0,0,0,0.25)', 'stroke-width':String(W*2.5+2), fill:'none', 'stroke-linecap':'round', transform:'translate(1,2)' }));
  /* Body dark outline */
  svg.appendChild(svgEl('path',{ d, stroke:'#1a6b30', 'stroke-width':String(W*2.2), fill:'none', 'stroke-linecap':'round' }));
  /* Body bright */
  svg.appendChild(svgEl('path',{ d, stroke:'#3dbb60', 'stroke-width':String(W*1.6), fill:'none', 'stroke-linecap':'round' }));
  /* Scale pattern */
  svg.appendChild(svgEl('path',{ d, stroke:'#a8ffc0', 'stroke-width':String(W*0.5), fill:'none', 'stroke-linecap':'round', 'stroke-dasharray':`${W*1.8} ${W*3}`, opacity:'0.7' }));

  /* Tail dot */
  svg.appendChild(svgEl('circle',{ cx:to.x, cy:to.y, r:String(W*0.9), fill:'#2e9950', stroke:'#1a6b30', 'stroke-width':'1' }));

  /* Head */
  const HS = W * 1.4;
  svg.appendChild(svgEl('ellipse',{ cx:from.x, cy:from.y, rx:String(HS*1.3), ry:String(HS*0.95), fill:'#e74c3c', stroke:'#8b1a0a', 'stroke-width':'1.5' }));
  /* Eye whites */
  const ex1 = from.x + px * HS * 0.55 + ux * HS * 0.3;
  const ey1 = from.y + py * HS * 0.55 + uy * HS * 0.3;
  const ex2 = from.x - px * HS * 0.55 + ux * HS * 0.3;
  const ey2 = from.y - py * HS * 0.55 + uy * HS * 0.3;
  svg.appendChild(svgEl('circle',{ cx:ex1, cy:ey1, r:String(HS*0.42), fill:'#fff' }));
  svg.appendChild(svgEl('circle',{ cx:ex2, cy:ey2, r:String(HS*0.42), fill:'#fff' }));
  /* Pupils */
  svg.appendChild(svgEl('circle',{ cx:ex1+ux*HS*0.1, cy:ey1+uy*HS*0.1, r:String(HS*0.22), fill:'#1a0000' }));
  svg.appendChild(svgEl('circle',{ cx:ex2+ux*HS*0.1, cy:ey2+uy*HS*0.1, r:String(HS*0.22), fill:'#1a0000' }));
  /* Tongue */
  const tbx = from.x - ux * HS * 1.1, tby = from.y - uy * HS * 1.1;
  svg.appendChild(svgEl('path',{
    d:`M ${from.x - ux*HS*0.6} ${from.y - uy*HS*0.6} L ${tbx} ${tby} L ${tbx-ux*HS*0.4+px*HS*0.3} ${tby-uy*HS*0.4+py*HS*0.3} M ${tbx} ${tby} L ${tbx-ux*HS*0.4-px*HS*0.3} ${tby-uy*HS*0.4-py*HS*0.3}`,
    stroke:'#e74c3c','stroke-width':'1.5',fill:'none','stroke-linecap':'round',
  }));
}

function drawOverlay() {
  const board = document.getElementById('board');
  if (!board || !Object.keys(cellMap).length) return;
  const br = board.getBoundingClientRect();
  const old = document.getElementById('overlay-svg');
  if (old) old.remove();
  const svg = svgEl('svg',{ id:'overlay-svg', width:br.width, height:br.height,
    style:'position:absolute;top:0;left:0;pointer-events:none;z-index:3;' });
  board.appendChild(svg);
  Object.entries(LADDERS).forEach(([s,e]) => drawLadder(svg, cellCenter(+s), cellCenter(+e)));
  Object.entries(SNAKES ).forEach(([h,t]) => drawSnake (svg, cellCenter(+h), cellCenter(+t)));
}

/* ── Keyboard & URL param ── */
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !document.getElementById('screen-join').classList.contains('hidden')) joinRoom();
});

(function () {
  const room = new URLSearchParams(location.search).get('room');
  if (room) {
    const el = document.getElementById('input-room');
    if (el) el.value = room.toUpperCase();
    document.getElementById('input-name')?.focus();
  }
})();

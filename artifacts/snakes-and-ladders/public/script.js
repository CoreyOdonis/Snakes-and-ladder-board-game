/* ── Game data (client-side for rendering) ── */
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

const SLOT_POSITIONS = {
  1: [[50, 50]],
  2: [[30, 50], [70, 50]],
  3: [[30, 30], [70, 30], [50, 70]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
};
const TOKEN_SIZE = { 1: 50, 2: 36, 3: 33, 4: 30 };

/* ── State ── */
const cellMap = {};
let mySocketId = null;
let myRoomId = null;
let latestState = null;
let boardBuilt = false;
let socket = null;

/* ── Lazy socket init ── */
function getSocket() {
  if (socket) return socket;

  if (typeof io === 'undefined') {
    showError('Could not connect to server. Please refresh the page.');
    return null;
  }

  socket = io({ path: '/api/socket.io' });

  socket.on('connect', () => { mySocketId = socket.id; });

  socket.on('room_state', (state) => {
    latestState = state;
    if (!state.started) {
      showWaiting(state);
    } else {
      if (!boardBuilt) {
        showGame();
        buildBoard();
        boardBuilt = true;
        requestAnimationFrame(() => requestAnimationFrame(drawOverlay));
        window.addEventListener('resize', drawOverlay);
      }
      renderGame(state);
    }
  });

  socket.on('roll_result', (result) => {
    animateDice(result.d1, result.d2);
    showRollLog(result);
  });

  socket.on('error', (msg) => { showError(msg); });

  socket.on('connect_error', () => {
    showError('Connection failed. Is the server running?');
  });

  return socket;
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

function startGame() {
  getSocket()?.emit('start_game');
}

function emitRoll() {
  document.getElementById('roll-btn').disabled = true;
  getSocket()?.emit('roll_dice');
}

function leaveGame() {
  socket?.disconnect();
  boardBuilt = false;
  latestState = null;
  Object.keys(cellMap).forEach(k => delete cellMap[k]);
  window.removeEventListener('resize', drawOverlay);
  document.getElementById('board').innerHTML = '';
  document.getElementById('roll-result').innerHTML = '';
  document.getElementById('die1').textContent = '?';
  document.getElementById('die2').textContent = '?';
  showScreen('join');
  setTimeout(() => location.reload(), 100);
}

/* ── Screen helpers ── */
function showScreen(name) {
  ['join', 'waiting', 'game'].forEach(s => {
    document.getElementById(`screen-${s}`).classList.toggle('hidden', s !== name);
  });
}

function showError(msg) {
  const el = document.getElementById('join-error');
  if (el) el.textContent = msg;
  setTimeout(() => { if (el) el.textContent = ''; }, 4000);
}

function showWaiting(state) {
  showScreen('waiting');
  document.getElementById('display-room-code').textContent = state.roomId;

  const list = document.getElementById('waiting-player-list');
  list.innerHTML = '';
  state.players.forEach(p => {
    const li = document.createElement('li');
    const dot = document.createElement('div');
    dot.className = 'waiting-dot';
    dot.style.background = p.color;
    li.appendChild(dot);
    li.appendChild(document.createTextNode(p.name + (p.id === state.hostId ? ' (host)' : '')));
    list.appendChild(li);
  });

  const startBtn = document.getElementById('btn-start');
  if (socket && socket.id === state.hostId) {
    startBtn.classList.remove('hidden');
  } else {
    startBtn.classList.add('hidden');
  }
}

function copyRoomLink() {
  const code = myRoomId || document.getElementById('display-room-code').textContent;
  const url = `${location.origin}${location.pathname}?room=${code}`;
  navigator.clipboard.writeText(url).then(() => {
    const toast = document.getElementById('copy-toast');
    toast.classList.remove('hidden');
    setTimeout(() => toast.classList.add('hidden'), 2500);
  }).catch(() => {
    prompt('Copy this link to invite friends:', url);
  });
}

function showGame() {
  showScreen('game');
}

/* ── Game rendering ── */
function renderGame(state) {
  const current = state.players[state.currentIdx];
  const isMyTurn = current?.id === socket.id;

  // Turn banner
  document.getElementById('turn-dot').style.background = current?.color || '#ccc';
  document.getElementById('turn-label').textContent = state.gameOver
    ? 'Game over!'
    : isMyTurn ? 'Your turn!' : `${current?.name}'s turn`;

  // Roll button
  const btn = document.getElementById('roll-btn');
  btn.disabled = !isMyTurn || state.gameOver;

  // Player panel
  const panel = document.getElementById('player-panel');
  panel.innerHTML = '';
  state.players.forEach((p, i) => {
    const card = document.createElement('div');
    card.className = 'player-card';
    if (i === state.currentIdx) card.classList.add('active-card');
    if (p.won) card.classList.add('won-card');
    if (p.id === socket.id) card.classList.add('me-card');

    const dot = document.createElement('div');
    dot.className = 'card-dot';
    dot.style.background = p.color;

    const label = document.createElement('span');
    label.textContent = p.won
      ? `${p.name} 🏆`
      : `${p.name}${p.id === socket.id ? ' (you)' : ''}: sq ${p.position}`;

    card.appendChild(dot);
    card.appendChild(label);
    panel.appendChild(card);
  });

  // Tokens
  renderAllTokens(state.players);
}

/* ── Board ── */
function buildBoard() {
  const board = document.getElementById('board');
  board.innerHTML = '';
  for (let rowFromBottom = 9; rowFromBottom >= 0; rowFromBottom--) {
    const rowStart = rowFromBottom * 10 + 1;
    const numbers = Array.from({ length: 10 }, (_, c) => rowStart + c);
    if (rowFromBottom % 2 === 1) numbers.reverse();
    numbers.forEach(num => {
      const cell = document.createElement('div');
      cell.className = 'cell';
      if (LADDERS[num]) cell.classList.add('ladder-start');
      if (Object.values(LADDERS).includes(num)) cell.classList.add('ladder-end');
      if (SNAKES[num]) cell.classList.add('snake-head');
      if (Object.values(SNAKES).includes(num)) cell.classList.add('snake-tail');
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
  const r = parseInt(hex.slice(1,3),16);
  const g = parseInt(hex.slice(3,5),16);
  const b = parseInt(hex.slice(5,7),16);
  return `rgb(${Math.min(255,r+80)},${Math.min(255,g+80)},${Math.min(255,b+80)})`;
}

function renderAllTokens(players, animMap = {}) {
  document.querySelectorAll('.player-token').forEach(t => t.remove());
  const byCell = {};
  players.forEach(p => { (byCell[p.position] = byCell[p.position] || []).push(p); });

  Object.entries(byCell).forEach(([pos, occupants]) => {
    const n = occupants.length;
    const slots = SLOT_POSITIONS[n] || SLOT_POSITIONS[4];
    const size = TOKEN_SIZE[n] || TOKEN_SIZE[4];
    occupants.forEach((player, si) => {
      const cell = cellMap[Number(pos)];
      if (!cell) return;
      const [sx, sy] = slots[si];
      const tx = sx - 50, ty = sy - 50;
      const token = document.createElement('div');
      token.className = 'player-token';
      const anim = animMap[player.id];
      if (anim) token.classList.add(anim);
      token.style.cssText = `
        width:${size}%;height:${size}%;
        left:${sx}%;top:${sy}%;
        --tx:${tx}%;--ty:${ty}%;
        transform:translate(${tx}%,${ty}%);
        background:radial-gradient(circle at 35% 35%,${lighten(player.color)},${player.color});
      `;
      cell.appendChild(token);
    });
  });
}

/* ── Dice animation ── */
function animateDice(d1, d2) {
  const e1 = document.getElementById('die1');
  const e2 = document.getElementById('die2');
  e1.classList.add('rolling');
  e2.classList.add('rolling');
  setTimeout(() => {
    e1.textContent = d1;
    e2.textContent = d2;
    e1.classList.remove('rolling');
    e2.classList.remove('rolling');
  }, 300);
}

function showRollLog(result) {
  const log = document.getElementById('roll-result');
  log.innerHTML = '';

  const line1 = document.createElement('span');
  line1.textContent = result.message;
  if (result.ladder) line1.classList.add('log-ladder');
  else if (result.snake) line1.classList.add('log-snake');
  else if (result.won) line1.classList.add('log-win');
  log.appendChild(line1);
}

/* ── SVG overlay ── */
function cellCenter(num) {
  const board = document.getElementById('board');
  const br = board.getBoundingClientRect();
  const cr = cellMap[num].getBoundingClientRect();
  return { x: cr.left - br.left + cr.width/2, y: cr.top - br.top + cr.height/2 };
}

function svgEl(tag, attrs) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
  return el;
}

function drawLadder(svg, from, to) {
  const dx = to.x - from.x, dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  const ux = dx/len, uy = dy/len;
  const px = -uy*5, py = ux*5;
  const rail = { stroke:'#7a4f1e','stroke-width':'3.5','stroke-linecap':'round' };
  svg.appendChild(svgEl('line',{x1:from.x+px,y1:from.y+py,x2:to.x+px,y2:to.y+py,...rail}));
  svg.appendChild(svgEl('line',{x1:from.x-px,y1:from.y-py,x2:to.x-px,y2:to.y-py,...rail}));
  const rungs = Math.max(3,Math.floor(len/22));
  for (let i=1;i<rungs;i++) {
    const t=i/rungs, cx=from.x+dx*t, cy=from.y+dy*t;
    svg.appendChild(svgEl('line',{x1:cx+px*1.3,y1:cy+py*1.3,x2:cx-px*1.3,y2:cy-py*1.3,stroke:'#a0641e','stroke-width':'2.5','stroke-linecap':'round'}));
  }
  svg.appendChild(svgEl('circle',{cx:from.x,cy:from.y,r:'4',fill:'#27ae60',stroke:'#1e8449','stroke-width':'1.5'}));
  svg.appendChild(svgEl('circle',{cx:to.x,  cy:to.y,  r:'4',fill:'#27ae60',stroke:'#1e8449','stroke-width':'1.5'}));
}

function drawSnake(svg, from, to) {
  const dx=to.x-from.x, dy=to.y-from.y;
  const len=Math.hypot(dx,dy);
  const ux=dx/len, uy=dy/len, px=-uy, py=ux;
  const amp=Math.min(24,len*0.22);
  const cp1x=from.x+dx*0.3+px*amp, cp1y=from.y+dy*0.3+py*amp;
  const cp2x=from.x+dx*0.7-px*amp, cp2y=from.y+dy*0.7-py*amp;
  const d=`M ${from.x} ${from.y} C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${to.x} ${to.y}`;
  svg.appendChild(svgEl('path',{d,stroke:'#27ae60','stroke-width':'6',fill:'none','stroke-linecap':'round',opacity:'0.9'}));
  svg.appendChild(svgEl('path',{d,stroke:'#1a7a40','stroke-width':'2',fill:'none','stroke-linecap':'round','stroke-dasharray':'6 8',opacity:'0.7'}));
  svg.appendChild(svgEl('circle',{cx:from.x,cy:from.y,r:'9',fill:'#e74c3c',stroke:'#922b21','stroke-width':'2'}));
  const ex=py*3.5,ey=-px*3.5,fx=ux*-4,fy=uy*-4;
  svg.appendChild(svgEl('circle',{cx:from.x+ex+fx,cy:from.y+ey+fy,r:'2',fill:'#1a1a1a'}));
  svg.appendChild(svgEl('circle',{cx:from.x-ex+fx,cy:from.y-ey+fy,r:'2',fill:'#1a1a1a'}));
  const tbx=from.x-ux*9,tby=from.y-uy*9;
  svg.appendChild(svgEl('path',{d:`M ${tbx} ${tby} L ${tbx-ux*7+px*4} ${tby-uy*7+py*4} M ${tbx} ${tby} L ${tbx-ux*7-px*4} ${tby-uy*7-py*4}`,stroke:'#e74c3c','stroke-width':'2',fill:'none','stroke-linecap':'round'}));
  svg.appendChild(svgEl('circle',{cx:to.x,cy:to.y,r:'4',fill:'#27ae60',stroke:'#1a7a40','stroke-width':'1.5'}));
}

function drawOverlay() {
  const board = document.getElementById('board');
  if (!board || !Object.keys(cellMap).length) return;
  const br = board.getBoundingClientRect();
  const old = document.getElementById('overlay-svg');
  if (old) old.remove();
  const svg = svgEl('svg',{id:'overlay-svg',width:br.width,height:br.height,style:'position:absolute;top:0;left:0;pointer-events:none;z-index:3;'});
  board.appendChild(svg);
  Object.entries(LADDERS).forEach(([s,e]) => drawLadder(svg,cellCenter(+s),cellCenter(+e)));
  Object.entries(SNAKES).forEach( ([h,t]) => drawSnake( svg,cellCenter(+h),cellCenter(+t)));
}

/* ── Enter key support ── */
document.addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    if (!document.getElementById('screen-join').classList.contains('hidden')) joinRoom();
  }
});

/* ── Auto-fill room code from URL param ── */
(function () {
  const params = new URLSearchParams(location.search);
  const room = params.get('room');
  if (room) {
    const el = document.getElementById('input-room');
    if (el) el.value = room.toUpperCase();
    document.getElementById('input-name')?.focus();
  }
})();

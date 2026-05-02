const COLORS = ['#e74c3c', '#3498db', '#2ecc71', '#9b59b6'];
const NAMES  = ['Player 1', 'Player 2', 'Player 3', 'Player 4'];

const ladders = {
   2: 38,   7: 14,   8: 31,  15: 26,
  21: 42,  28: 84,  36: 44,  51: 67,
  71: 91,  78: 98,  87: 94
};

const snakes = {
  16:  6,  46: 25,  48: 30,  49: 11,
  62: 19,  64: 60,  74: 53,  89: 68,
  92: 88,  95: 75,  99: 80
};

const cellMap = {};
let players = [];
let currentIdx = 0;
let gameOver = false;
let numPlayers = 2;

document.querySelectorAll('.count-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.count-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    numPlayers = Number(btn.dataset.count);
  });
});

function startGame() {
  players = Array.from({ length: numPlayers }, (_, i) => ({
    id: i, name: NAMES[i], color: COLORS[i], position: 1, won: false
  }));
  currentIdx = 0;
  gameOver = false;

  document.getElementById('setup').classList.add('hidden');
  document.getElementById('game').classList.remove('hidden');

  generateBoard();
  renderPlayerPanel();
  renderTurnBanner();
  renderAllTokens();
  requestAnimationFrame(() => requestAnimationFrame(drawOverlay));
  window.addEventListener('resize', drawOverlay);
}

function resetGame() {
  document.getElementById('board').innerHTML = '';
  Object.keys(cellMap).forEach(k => delete cellMap[k]);
  const svg = document.getElementById('overlay-svg');
  if (svg) svg.remove();
  window.removeEventListener('resize', drawOverlay);

  document.getElementById('game').classList.add('hidden');
  document.getElementById('setup').classList.remove('hidden');
  document.getElementById('roll-result').innerHTML = '';
  document.getElementById('die1').textContent = '?';
  document.getElementById('die2').textContent = '?';
  document.getElementById('roll-btn').disabled = false;
}

function generateBoard() {
  const board = document.getElementById('board');
  board.innerHTML = '';

  for (let rowFromBottom = 9; rowFromBottom >= 0; rowFromBottom--) {
    const rowStart = rowFromBottom * 10 + 1;
    const numbers = Array.from({ length: 10 }, (_, col) => rowStart + col);
    if (rowFromBottom % 2 === 1) numbers.reverse();

    numbers.forEach(num => {
      const cell = document.createElement('div');
      cell.classList.add('cell');
      if (ladders[num]) cell.classList.add('ladder-start');
      if (Object.values(ladders).includes(num)) cell.classList.add('ladder-end');
      if (snakes[num]) cell.classList.add('snake-head');
      if (Object.values(snakes).includes(num)) cell.classList.add('snake-tail');

      const label = document.createElement('span');
      label.classList.add('cell-number');
      label.textContent = num;
      cell.appendChild(label);

      cellMap[num] = cell;
      board.appendChild(cell);
    });
  }
}

/* ── Token layout helpers ── */

const SLOT_POSITIONS = {
  1: [[50, 50]],
  2: [[30, 50], [70, 50]],
  3: [[30, 30], [70, 30], [50, 70]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]]
};
const TOKEN_SIZE = { 1: 52, 2: 38, 3: 35, 4: 32 };

function renderAllTokens() {
  document.querySelectorAll('.player-token').forEach(t => t.remove());

  const byCell = {};
  players.forEach(p => {
    if (!byCell[p.position]) byCell[p.position] = [];
    byCell[p.position].push(p);
  });

  Object.entries(byCell).forEach(([pos, occupants]) => {
    const n = occupants.length;
    const slots = SLOT_POSITIONS[n];
    const size  = TOKEN_SIZE[n];

    occupants.forEach((player, slotIdx) => {
      placeToken(player, Number(pos), slots[slotIdx], size);
    });
  });
}

function placeToken(player, position, slot, size, animClass = '') {
  const cell = cellMap[position];
  if (!cell) return;

  const [sx, sy] = slot;
  const tx = sx - 50;
  const ty = sy - 50;

  const token = document.createElement('div');
  token.classList.add('player-token');
  if (animClass) token.classList.add(animClass);

  token.style.cssText = `
    width: ${size}%;
    height: ${size}%;
    left: ${sx}%;
    top:  ${sy}%;
    --tx: ${tx}%;
    --ty: ${ty}%;
    transform: translate(${tx}%, ${ty}%);
    background: radial-gradient(circle at 35% 35%, ${lighten(player.color)}, ${player.color});
  `;

  cell.appendChild(token);
  return token;
}

function lighten(hex) {
  const r = parseInt(hex.slice(1,3),16);
  const g = parseInt(hex.slice(3,5),16);
  const b = parseInt(hex.slice(5,7),16);
  const mix = (c) => Math.min(255, c + 80);
  return `rgb(${mix(r)},${mix(g)},${mix(b)})`;
}

/* ── UI helpers ── */

function renderTurnBanner() {
  const p = players[currentIdx];
  document.getElementById('turn-dot').style.background = p.color;
  document.getElementById('turn-label').textContent = gameOver
    ? 'Game over!'
    : `${p.name}'s turn`;
  document.getElementById('roll-btn').disabled = gameOver;
}

function renderPlayerPanel() {
  const panel = document.getElementById('player-panel');
  panel.innerHTML = '';
  players.forEach((p, i) => {
    const card = document.createElement('div');
    card.classList.add('player-card');
    if (i === currentIdx) card.classList.add('active-card');
    if (p.won) card.classList.add('won-card');
    card.id = `card-${p.id}`;

    const dot = document.createElement('div');
    dot.classList.add('card-dot');
    dot.style.background = p.color;

    const label = document.createElement('span');
    label.textContent = p.won ? `${p.name} 🏆` : `${p.name}: sq ${p.position}`;

    card.appendChild(dot);
    card.appendChild(label);
    panel.appendChild(card);
  });
}

function appendLog(text, cls = '') {
  const log = document.getElementById('roll-result');
  const span = document.createElement('span');
  span.textContent = text;
  if (cls) span.classList.add(cls);
  log.appendChild(span);
}

/* ── Dice & movement ── */

function rollDice() {
  if (gameOver) return;

  const btn    = document.getElementById('roll-btn');
  const die1El = document.getElementById('die1');
  const die2El = document.getElementById('die2');
  const log    = document.getElementById('roll-result');

  btn.disabled = true;
  die1El.classList.add('rolling');
  die2El.classList.add('rolling');
  log.innerHTML = '';

  setTimeout(() => {
    const d1    = Math.floor(Math.random() * 6) + 1;
    const d2    = Math.floor(Math.random() * 6) + 1;
    const total = d1 + d2;

    die1El.textContent = d1;
    die2El.textContent = d2;
    die1El.classList.remove('rolling');
    die2El.classList.remove('rolling');

    const player  = players[currentIdx];
    const rolled  = player.position + total;

    appendLog(`${player.name} rolled ${d1} + ${d2} = ${total}.`);

    if (rolled > 100) {
      appendLog(` Can't move — would go past 100!`);
      advanceTurn();
      return;
    }

    player.position = rolled;
    renderAllTokens();

    if (ladders[rolled]) {
      const dest = ladders[rolled];
      setTimeout(() => {
        player.position = dest;
        renderAllTokens();
        appendLog(` Climbed ladder to ${dest}!`, 'log-ladder');
        checkWin(player, d1, d2, total);
      }, 700);
    } else if (snakes[rolled]) {
      const dest = snakes[rolled];
      setTimeout(() => {
        player.position = dest;
        renderAllTokens();
        appendLog(` Snake! Dropped to ${dest}.`, 'log-snake');
        advanceTurn();
      }, 700);
    } else {
      checkWin(player, d1, d2, total);
    }
  }, 300);
}

function checkWin(player, d1, d2, total) {
  if (player.position === 100) {
    player.won = true;
    gameOver = players.every(p => p.won) ||
               players.filter(p => !p.won).length === 0;
    appendLog(` ${player.name} wins! 🎉`, 'log-win');
    renderPlayerPanel();
    renderTurnBanner();

    const remaining = players.filter(p => !p.won);
    if (remaining.length <= 1) {
      gameOver = true;
      renderTurnBanner();
    } else {
      advanceTurn(true);
    }
  } else {
    advanceTurn();
  }
}

function advanceTurn(skipRender = false) {
  if (gameOver) return;
  do {
    currentIdx = (currentIdx + 1) % players.length;
  } while (players[currentIdx].won);

  if (!skipRender) renderPlayerPanel();
  renderTurnBanner();
}

/* ── SVG overlay (snakes & ladders drawn on board) ── */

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
  const px = -uy * 5, py = ux * 5;
  const rail = { stroke: '#7a4f1e', 'stroke-width': '3.5', 'stroke-linecap': 'round' };

  svg.appendChild(svgEl('line', { x1: from.x + px, y1: from.y + py, x2: to.x + px, y2: to.y + py, ...rail }));
  svg.appendChild(svgEl('line', { x1: from.x - px, y1: from.y - py, x2: to.x - px, y2: to.y - py, ...rail }));

  const rungs = Math.max(3, Math.floor(len / 22));
  for (let i = 1; i < rungs; i++) {
    const t = i / rungs;
    const cx = from.x + dx * t, cy = from.y + dy * t;
    svg.appendChild(svgEl('line', {
      x1: cx + px * 1.3, y1: cy + py * 1.3, x2: cx - px * 1.3, y2: cy - py * 1.3,
      stroke: '#a0641e', 'stroke-width': '2.5', 'stroke-linecap': 'round'
    }));
  }

  svg.appendChild(svgEl('circle', { cx: from.x, cy: from.y, r: '4', fill: '#27ae60', stroke: '#1e8449', 'stroke-width': '1.5' }));
  svg.appendChild(svgEl('circle', { cx: to.x,   cy: to.y,   r: '4', fill: '#27ae60', stroke: '#1e8449', 'stroke-width': '1.5' }));
}

function drawSnake(svg, from, to) {
  const dx = to.x - from.x, dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  const ux = dx / len, uy = dy / len;
  const px = -uy, py = ux;
  const amp = Math.min(24, len * 0.22);

  const cp1x = from.x + dx * 0.3 + px * amp, cp1y = from.y + dy * 0.3 + py * amp;
  const cp2x = from.x + dx * 0.7 - px * amp, cp2y = from.y + dy * 0.7 - py * amp;
  const d = `M ${from.x} ${from.y} C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${to.x} ${to.y}`;

  svg.appendChild(svgEl('path', { d, stroke: '#27ae60', 'stroke-width': '6', fill: 'none', 'stroke-linecap': 'round', opacity: '0.9' }));
  svg.appendChild(svgEl('path', { d, stroke: '#1a7a40', 'stroke-width': '2', fill: 'none', 'stroke-linecap': 'round', 'stroke-dasharray': '6 8', opacity: '0.7' }));
  svg.appendChild(svgEl('circle', { cx: from.x, cy: from.y, r: '9', fill: '#e74c3c', stroke: '#922b21', 'stroke-width': '2' }));

  const ex = py * 3.5, ey = -px * 3.5;
  const fx = ux * -4,  fy = uy * -4;
  svg.appendChild(svgEl('circle', { cx: from.x + ex + fx, cy: from.y + ey + fy, r: '2', fill: '#1a1a1a' }));
  svg.appendChild(svgEl('circle', { cx: from.x - ex + fx, cy: from.y - ey + fy, r: '2', fill: '#1a1a1a' }));

  const tbx = from.x - ux * 9, tby = from.y - uy * 9;
  svg.appendChild(svgEl('path', {
    d: `M ${tbx} ${tby} L ${tbx - ux*7 + px*4} ${tby - uy*7 + py*4} M ${tbx} ${tby} L ${tbx - ux*7 - px*4} ${tby - uy*7 - py*4}`,
    stroke: '#e74c3c', 'stroke-width': '2', fill: 'none', 'stroke-linecap': 'round'
  }));
  svg.appendChild(svgEl('circle', { cx: to.x, cy: to.y, r: '4', fill: '#27ae60', stroke: '#1a7a40', 'stroke-width': '1.5' }));
}

function drawOverlay() {
  const board = document.getElementById('board');
  if (!board) return;
  const br = board.getBoundingClientRect();
  const existing = document.getElementById('overlay-svg');
  if (existing) existing.remove();

  const svg = svgEl('svg', { id: 'overlay-svg', width: br.width, height: br.height,
    style: 'position:absolute;top:0;left:0;pointer-events:none;z-index:3;' });
  board.appendChild(svg);

  Object.entries(ladders).forEach(([s, e]) => drawLadder(svg, cellCenter(+s), cellCenter(+e)));
  Object.entries(snakes).forEach(([h, t])  => drawSnake(svg,  cellCenter(+h), cellCenter(+t)));
}

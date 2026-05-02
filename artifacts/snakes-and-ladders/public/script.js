const cellMap = {};
let playerPosition = 1;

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

function generateBoard() {
  const board = document.getElementById('board');

  for (let rowFromBottom = 9; rowFromBottom >= 0; rowFromBottom--) {
    const rowStart = rowFromBottom * 10 + 1;
    const numbers = Array.from({ length: 10 }, (_, col) => rowStart + col);

    const isRightToLeft = rowFromBottom % 2 === 1;
    if (isRightToLeft) numbers.reverse();

    numbers.forEach(num => {
      const cell = document.createElement('div');
      cell.classList.add('cell');

      const label = document.createElement('span');
      label.classList.add('cell-number');
      label.textContent = num;
      cell.appendChild(label);

      cellMap[num] = cell;
      board.appendChild(cell);
    });
  }
}

function cellCenter(num) {
  const board = document.getElementById('board');
  const br = board.getBoundingClientRect();
  const cr = cellMap[num].getBoundingClientRect();
  return {
    x: cr.left - br.left + cr.width  / 2,
    y: cr.top  - br.top  + cr.height / 2,
  };
}

function svgEl(tag, attrs) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
  return el;
}

function drawLadder(svg, from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const railOffset = 5;
  const px =  -uy * railOffset;
  const py =   ux * railOffset;

  const railStyle = { stroke: '#7a4f1e', 'stroke-width': '3.5', 'stroke-linecap': 'round' };

  svg.appendChild(svgEl('line', { x1: from.x + px, y1: from.y + py, x2: to.x + px, y2: to.y + py, ...railStyle }));
  svg.appendChild(svgEl('line', { x1: from.x - px, y1: from.y - py, x2: to.x - px, y2: to.y - py, ...railStyle }));

  const numRungs = Math.max(3, Math.floor(len / 22));
  for (let i = 1; i < numRungs; i++) {
    const t = i / numRungs;
    const cx = from.x + dx * t;
    const cy = from.y + dy * t;
    svg.appendChild(svgEl('line', {
      x1: cx + px * 1.3, y1: cy + py * 1.3,
      x2: cx - px * 1.3, y2: cy - py * 1.3,
      stroke: '#a0641e', 'stroke-width': '2.5', 'stroke-linecap': 'round'
    }));
  }

  svg.appendChild(svgEl('circle', { cx: from.x, cy: from.y, r: '4', fill: '#27ae60', stroke: '#1e8449', 'stroke-width': '1.5' }));
  svg.appendChild(svgEl('circle', { cx: to.x,   cy: to.y,   r: '4', fill: '#27ae60', stroke: '#1e8449', 'stroke-width': '1.5' }));
}

function drawSnake(svg, from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  const ux  = dx / len;
  const uy  = dy / len;
  const px  = -uy;
  const py  =  ux;
  const amp = Math.min(24, len * 0.22);

  const cp1x = from.x + dx * 0.3 + px * amp;
  const cp1y = from.y + dy * 0.3 + py * amp;
  const cp2x = from.x + dx * 0.7 - px * amp;
  const cp2y = from.y + dy * 0.7 - py * amp;

  svg.appendChild(svgEl('path', {
    d: `M ${from.x} ${from.y} C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${to.x} ${to.y}`,
    stroke: '#27ae60', 'stroke-width': '6', fill: 'none',
    'stroke-linecap': 'round', opacity: '0.9'
  }));

  svg.appendChild(svgEl('path', {
    d: `M ${from.x} ${from.y} C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${to.x} ${to.y}`,
    stroke: '#1a7a40', 'stroke-width': '2', fill: 'none',
    'stroke-linecap': 'round', 'stroke-dasharray': '6 8', opacity: '0.7'
  }));

  svg.appendChild(svgEl('circle', {
    cx: from.x, cy: from.y, r: '9',
    fill: '#e74c3c', stroke: '#922b21', 'stroke-width': '2'
  }));

  const eyeOffX =  py * 3.5;
  const eyeOffY = -px * 3.5;
  const eyeFwdX =  ux * -4;
  const eyeFwdY =  uy * -4;
  svg.appendChild(svgEl('circle', { cx: from.x + eyeOffX + eyeFwdX, cy: from.y + eyeOffY + eyeFwdY, r: '2', fill: '#1a1a1a' }));
  svg.appendChild(svgEl('circle', { cx: from.x - eyeOffX + eyeFwdX, cy: from.y - eyeOffY + eyeFwdY, r: '2', fill: '#1a1a1a' }));

  const tongueBaseX = from.x - ux * 9;
  const tongueBaseY = from.y - uy * 9;
  const tongueLen   = 7;
  const tongueSprd  = 4;
  svg.appendChild(svgEl('path', {
    d: `M ${tongueBaseX} ${tongueBaseY}
        L ${tongueBaseX - ux * tongueLen + px * tongueSprd} ${tongueBaseY - uy * tongueLen + py * tongueSprd}
        M ${tongueBaseX} ${tongueBaseY}
        L ${tongueBaseX - ux * tongueLen - px * tongueSprd} ${tongueBaseY - uy * tongueLen - py * tongueSprd}`,
    stroke: '#e74c3c', 'stroke-width': '2', fill: 'none', 'stroke-linecap': 'round'
  }));

  svg.appendChild(svgEl('circle', { cx: to.x, cy: to.y, r: '4', fill: '#27ae60', stroke: '#1a7a40', 'stroke-width': '1.5' }));
}

function drawOverlay() {
  const board = document.getElementById('board');
  const br    = board.getBoundingClientRect();

  const existing = document.getElementById('overlay-svg');
  if (existing) existing.remove();

  const svg = svgEl('svg', {
    id: 'overlay-svg',
    width:  br.width,
    height: br.height,
    style: 'position:absolute;top:0;left:0;pointer-events:none;z-index:3;'
  });
  board.style.position = 'relative';
  board.appendChild(svg);

  Object.entries(ladders).forEach(([start, end]) => {
    drawLadder(svg, cellCenter(Number(start)), cellCenter(Number(end)));
  });

  Object.entries(snakes).forEach(([head, tail]) => {
    drawSnake(svg, cellCenter(Number(head)), cellCenter(Number(tail)));
  });
}

function placeToken(position, animClass = '') {
  const cell = cellMap[position];
  if (!cell) return;
  const token = document.createElement('div');
  token.classList.add('player-token');
  if (animClass) token.classList.add(animClass);
  cell.appendChild(token);
}

function removeToken(position) {
  const token = cellMap[position]?.querySelector('.player-token');
  if (token) token.remove();
}

function movePlayer(position) {
  removeToken(playerPosition);
  playerPosition = position;
  placeToken(playerPosition);
}

function appendLog(el, text, extraClass = '') {
  const line = document.createElement('span');
  line.textContent = text;
  if (extraClass) line.classList.add(extraClass);
  el.appendChild(line);
}

function rollDice() {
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

    const rolled = playerPosition + total;

    if (rolled > 100) {
      appendLog(log, `Rolled ${d1} + ${d2} = ${total}. Can't move — would go past 100!`);
      btn.disabled = false;
      return;
    }

    removeToken(playerPosition);
    playerPosition = rolled;
    appendLog(log, `Rolled ${d1} + ${d2} = ${total}. Moved to ${rolled}.`);

    if (ladders[rolled]) {
      const dest = ladders[rolled];
      placeToken(rolled, 'token-ladder');
      setTimeout(() => {
        removeToken(rolled);
        playerPosition = dest;
        placeToken(dest, 'token-bounce');
        appendLog(log, `Climbed a ladder from ${rolled} to ${dest}!`);
        btn.disabled = dest === 100;
      }, 700);

    } else if (snakes[rolled]) {
      const dest = snakes[rolled];
      placeToken(rolled, 'token-snake');
      setTimeout(() => {
        removeToken(rolled);
        playerPosition = dest;
        placeToken(dest, 'token-drop');
        appendLog(log, `Bitten by snake from ${rolled} to ${dest}!`, 'snake-log');
        btn.disabled = false;
      }, 700);

    } else {
      if (rolled === 100) {
        placeToken(rolled, 'token-bounce');
        log.innerHTML = '';
        appendLog(log, `Rolled ${d1} + ${d2} = ${total}. You reached 100 — you win!`);
        btn.disabled = true;
      } else {
        placeToken(rolled);
        btn.disabled = false;
      }
    }
  }, 300);
}

generateBoard();
movePlayer(1);
requestAnimationFrame(() => requestAnimationFrame(drawOverlay));
window.addEventListener('resize', drawOverlay);

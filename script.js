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

  Object.entries(ladders).forEach(([start, end]) => {
    cellMap[start]?.classList.add('ladder-start');
    cellMap[end]?.classList.add('ladder-end');
  });

  Object.entries(snakes).forEach(([head, tail]) => {
    cellMap[head]?.classList.add('snake-head');
    cellMap[tail]?.classList.add('snake-tail');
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

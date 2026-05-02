const cellMap = {};
let playerPosition = 1;

function generateBoard() {
  const board = document.getElementById('board');

  for (let rowFromBottom = 9; rowFromBottom >= 0; rowFromBottom--) {
    const rowStart = rowFromBottom * 10 + 1;
    const numbers = Array.from({ length: 10 }, (_, col) => rowStart + col);

    const isRightToLeft = rowFromBottom % 2 === 1;
    if (isRightToLeft) {
      numbers.reverse();
    }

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

function movePlayer(position) {
  const previous = cellMap[playerPosition];
  if (previous) {
    const token = previous.querySelector('.player-token');
    if (token) token.remove();
  }

  playerPosition = position;

  const next = cellMap[playerPosition];
  if (next) {
    const token = document.createElement('div');
    token.classList.add('player-token');
    next.appendChild(token);
  }
}

function rollDice() {
  const btn = document.getElementById('roll-btn');
  const die1El = document.getElementById('die1');
  const die2El = document.getElementById('die2');
  const result = document.getElementById('roll-result');

  btn.disabled = true;
  die1El.classList.add('rolling');
  die2El.classList.add('rolling');
  result.textContent = '';

  setTimeout(() => {
    const d1 = Math.floor(Math.random() * 6) + 1;
    const d2 = Math.floor(Math.random() * 6) + 1;
    const total = d1 + d2;

    die1El.textContent = d1;
    die2El.textContent = d2;
    die1El.classList.remove('rolling');
    die2El.classList.remove('rolling');

    const newPosition = playerPosition + total;
    if (newPosition > 100) {
      result.textContent = `Rolled ${d1} + ${d2} = ${total}. Can't move — would go past 100!`;
    } else {
      movePlayer(newPosition);
      result.textContent = newPosition === 100
        ? `Rolled ${d1} + ${d2} = ${total}. You reached 100 — you win!`
        : `Rolled ${d1} + ${d2} = ${total}. Moved to ${newPosition}.`;
    }

    btn.disabled = newPosition === 100;
  }, 300);
}

generateBoard();
movePlayer(1);

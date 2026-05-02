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

generateBoard();
movePlayer(1);

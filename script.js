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
      cell.textContent = num;
      board.appendChild(cell);
    });
  }
}

generateBoard();

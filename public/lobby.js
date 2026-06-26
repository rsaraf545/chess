(function () {
  const socket    = io();
  const nameWhite = document.getElementById('name-white');
  const nameBlack = document.getElementById('name-black');
  const startBtn  = document.getElementById('start-btn');
  const swapBtn   = document.getElementById('swap-btn');
  const timeBtns  = document.querySelectorAll('.time-btn');
  const joinModal = document.getElementById('join-modal');
  const joinBtns  = document.getElementById('join-modal-btns');

  let selectedTime = 10;

  // ── Time control ─────────────────────────────────────────
  timeBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      timeBtns.forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      selectedTime = parseInt(btn.dataset.mins, 10);
    });
  });

  // ── Enable Start only when both names filled ──────────────
  function checkReady() {
    startBtn.disabled = !(nameWhite.value.trim() && nameBlack.value.trim());
  }
  nameWhite.addEventListener('input', checkReady);
  nameBlack.addEventListener('input', checkReady);

  // ── Swap colours ─────────────────────────────────────────
  swapBtn.addEventListener('click', () => {
    const tmp = nameWhite.value;
    nameWhite.value = nameBlack.value;
    nameBlack.value = tmp;
    checkReady();
  });

  // ── Start game ────────────────────────────────────────────
  startBtn.addEventListener('click', () => {
    const white = nameWhite.value.trim();
    const black = nameBlack.value.trim();
    if (!white || !black) return;
    startBtn.disabled = true;
    socket.emit('start-game', { white, black, timeControl: selectedTime });
  });

  // ── "Who are you?" picker ─────────────────────────────────
  // Called when this tab receives game-started but the player
  // hasn't typed their name (they're the second player joining).
  function showJoinPicker(white, black, gameId, timeControl) {
    while (joinBtns.firstChild) joinBtns.removeChild(joinBtns.firstChild);

    const makeBtn = (icon, name) => {
      const btn = document.createElement('button');
      btn.className = 'start-btn';
      btn.style.fontSize = '16px';
      btn.style.width = '100%';
      btn.textContent = icon + ' ' + name;
      btn.addEventListener('click', () => {
        sessionStorage.setItem('myName', name);
        window.location.href = '/game.html';
      });
      joinBtns.appendChild(btn);
    };

    makeBtn('♔', white);
    makeBtn('♚', black);

    // "Start a new game instead" link
    const newGameLink = document.createElement('button');
    newGameLink.style.cssText = 'background:none;border:none;color:var(--text-dim);font-size:13px;cursor:pointer;margin-top:8px;text-decoration:underline;';
    newGameLink.textContent = 'Start a new game instead';
    newGameLink.addEventListener('click', () => {
      joinModal.style.display = 'none';
    });
    joinBtns.appendChild(newGameLink);

    joinModal.style.display = 'flex';
  }

  // ── Handle game-started (fired on ALL connected lobby tabs) ──
  socket.on('game-started', ({ white, black, timeControl, gameId }) => {
    sessionStorage.setItem('gameId',      gameId);
    sessionStorage.setItem('whitePlayer', white);
    sessionStorage.setItem('blackPlayer', black);
    sessionStorage.setItem('timeControl', String(timeControl));

    const myName = nameWhite.value.trim() || nameBlack.value.trim();

    if (myName) {
      // I typed my name — I know who I am, go straight to game
      sessionStorage.setItem('myName', myName);
      window.location.href = '/game.html';
    } else {
      // Someone else started — ask me who I am
      showJoinPicker(white, black, gameId, timeControl);
    }
  });

  // ── Check for a game already in progress when page loads ──
  // Covers the case where Devansh opens the URL AFTER Ritwik
  // has already started a game.
  fetch('/api/current-game')
    .then(r => r.json())
    .then(game => {
      if (!game) return; // no active game, show normal lobby
      // A game is already running — show join picker immediately
      sessionStorage.setItem('gameId',      game.gameId);
      sessionStorage.setItem('whitePlayer', game.white);
      sessionStorage.setItem('blackPlayer', game.black);
      sessionStorage.setItem('timeControl', String(game.timeControl));
      showJoinPicker(game.white, game.black, game.gameId, game.timeControl);
    })
    .catch(() => {}); // network error — just show normal lobby
})();

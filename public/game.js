/* ====================================================================
   game.js — Local Chess Client
   ==================================================================== */

// ── Session state ────────────────────────────────────────────
const gameId    = sessionStorage.getItem('gameId');
const myName    = sessionStorage.getItem('myName');
let myColor     = null;
let bothReady   = false;
let currentFen  = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

let selectedSquare = null;
let legalTargets   = [];
let lastMove       = null;
let pendingPromo   = null;
let timersPaused   = false;

// ── Piece unicode map ────────────────────────────────────────
const PIECES = {
  w: { k:'♔', q:'♕', r:'♖', b:'♗', n:'♘', p:'♙' },
  b: { k:'♚', q:'♛', r:'♜', b:'♝', n:'♞', p:'♟' }
};

const PIECE_VALUE = { q:9, r:5, b:3, n:3, p:1, k:0 };

// ── DOM refs ─────────────────────────────────────────────────
const boardEl          = document.getElementById('board');
const waitingOverlay   = document.getElementById('waiting-overlay');
const nameTop          = document.getElementById('name-top');
const nameBottom       = document.getElementById('name-bottom');
const clockTop         = document.getElementById('clock-top');
const clockBottom      = document.getElementById('clock-bottom');
const barTop           = document.getElementById('bar-top');
const barBottom        = document.getElementById('bar-bottom');
const capturedTop      = document.getElementById('captured-top');
const capturedBottom   = document.getElementById('captured-bottom');
const moveListEl       = document.getElementById('move-list');
const statusLine       = document.getElementById('status-line');
const resignBtn        = document.getElementById('resign-btn');
const sidebarEl        = document.getElementById('sidebar');
const sidebarToggle    = document.getElementById('sidebar-toggle');
const gameoverOverlay  = document.getElementById('gameover-overlay');
const gameoverTitle    = document.getElementById('gameover-title');
const gameoverReason   = document.getElementById('gameover-reason');
const rematchBtn       = document.getElementById('rematch-btn');
const lobbyBtn         = document.getElementById('lobby-btn');
const promotionOverlay = document.getElementById('promotion-overlay');
const promotionPieces  = document.getElementById('promotion-pieces');
const reconnectBanner  = document.getElementById('reconnect-banner');

// ── DOM helper ───────────────────────────────────────────────
function clearEl(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
}

// ── Board rendering ──────────────────────────────────────────
function renderBoard(fen) {
  const chess     = new Chess(fen);
  const boardData = chess.board();
  clearEl(boardEl);

  const rowOrder = myColor === 'black'
    ? [7,6,5,4,3,2,1,0]
    : [0,1,2,3,4,5,6,7];

  const colOrder = myColor === 'black'
    ? [7,6,5,4,3,2,1,0]
    : [0,1,2,3,4,5,6,7];

  for (const ri of rowOrder) {
    for (const ci of colOrder) {
      const rank   = 8 - ri;
      const file   = String.fromCharCode(97 + ci);
      const square = file + rank;
      const piece  = boardData[ri][ci];

      const sqEl = document.createElement('div');
      sqEl.className = 'square ' + ((ci + ri) % 2 === 0 ? 'light' : 'dark');
      sqEl.dataset.square = square;
      if (piece) sqEl.classList.add('has-piece');

      if (piece) {
        const p = document.createElement('span');
        p.className = 'piece ' + (piece.color === 'w' ? 'wp' : 'bp');
        p.textContent = PIECES[piece.color][piece.type];
        sqEl.appendChild(p);
      }

      const isLeftEdge   = ci === (myColor === 'black' ? 7 : 0);
      const isBottomEdge = ri === (myColor === 'black' ? 0 : 7);

      if (isLeftEdge) {
        const rLabel = document.createElement('span');
        rLabel.className = 'coord-rank';
        rLabel.textContent = String(rank);
        sqEl.appendChild(rLabel);
      }
      if (isBottomEdge) {
        const fLabel = document.createElement('span');
        fLabel.className = 'coord-file';
        fLabel.textContent = file;
        sqEl.appendChild(fLabel);
      }

      sqEl.addEventListener('click', handleSquareClick);
      boardEl.appendChild(sqEl);
    }
  }

  if (lastMove) {
    highlightSquare(lastMove.from, 'lastfr');
    highlightSquare(lastMove.to,   'lastto');
  }

  const chess2 = new Chess(fen);
  if (chess2.in_check()) {
    const turn = chess2.turn();
    chess2.board().forEach((row, ri2) => row.forEach((sq, ci2) => {
      if (sq && sq.type === 'k' && sq.color === turn) {
        const sqName = String.fromCharCode(97 + ci2) + (8 - ri2);
        highlightSquare(sqName, 'check');
      }
    }));
  }
}

function getSquareEl(square) {
  return boardEl.querySelector('[data-square="' + square + '"]');
}

function highlightSquare(square, cls) {
  const el = getSquareEl(square);
  if (el) el.classList.add(cls);
}

function clearHighlights() {
  boardEl.querySelectorAll('.sel,.lastfr,.lastto,.check').forEach(el =>
    el.classList.remove('sel','lastfr','lastto','check')
  );
}

function clearMoveDots() {
  boardEl.querySelectorAll('.move-dot').forEach(d => d.parentNode.removeChild(d));
}

function setupPlayerBars(whitePlayer, blackPlayer) {
  if (myColor === 'white') {
    nameBottom.textContent = whitePlayer;
    nameTop.textContent    = blackPlayer;
  } else {
    nameBottom.textContent = blackPlayer;
    nameTop.textContent    = whitePlayer;
  }
}

// ── Move handling ────────────────────────────────────────────
function handleSquareClick(e) {
  if (!bothReady || !myColor) return;
  const chess     = new Chess(currentFen);
  const turnColor = chess.turn() === 'w' ? 'white' : 'black';
  const sq        = e.currentTarget.dataset.square;

  if (selectedSquare) {
    if (legalTargets.includes(sq)) {
      const piece = chess.get(selectedSquare);
      const isPromo = piece && piece.type === 'p' &&
        ((piece.color === 'w' && sq[1] === '8') ||
         (piece.color === 'b' && sq[1] === '1'));
      if (isPromo) {
        showPromotionModal(selectedSquare, sq, piece.color);
      } else {
        sendMove(selectedSquare, sq, null);
      }
      clearSelection();
    } else {
      clearSelection();
      if (turnColor === myColor) trySelect(sq, chess);
    }
  } else {
    if (turnColor === myColor) trySelect(sq, chess);
  }
}

function trySelect(sq, chess) {
  const piece = chess.get(sq);
  if (!piece) return;
  if ((piece.color === 'w') !== (myColor === 'white')) return;
  const moves = chess.moves({ square: sq, verbose: true });
  if (!moves.length) return;
  selectedSquare = sq;
  legalTargets   = moves.map(m => m.to);
  highlightSquare(sq, 'sel');
  legalTargets.forEach(target => {
    const el = getSquareEl(target);
    if (!el) return;
    const dot = document.createElement('div');
    dot.className = 'move-dot';
    el.appendChild(dot);
  });
}

function clearSelection() {
  clearHighlights();
  clearMoveDots();
  selectedSquare = null;
  legalTargets   = [];
}

function sendMove(from, to, promotion) {
  if (!gameId) return;
  socket.emit('move', { from, to, promotion, gameId });
}

// ── Move list sidebar ────────────────────────────────────────
function updateMoveList(history) {
  clearEl(moveListEl);
  for (let i = 0; i < history.length; i += 2) {
    const moveNum   = Math.floor(i / 2) + 1;
    const whiteMove = history[i];
    const blackMove = history[i + 1];

    const pair = document.createElement('div');
    pair.className = 'move-pair';

    const numEl = document.createElement('span');
    numEl.className = 'move-num';
    numEl.textContent = moveNum + '.';
    pair.appendChild(numEl);

    const wEl = document.createElement('span');
    wEl.className = 'move-san' + (i === history.length - 1 ? ' latest' : '');
    wEl.textContent = whiteMove;
    pair.appendChild(wEl);

    if (blackMove) {
      const bEl = document.createElement('span');
      bEl.className = 'move-san' + (i + 1 === history.length - 1 ? ' latest' : '');
      bEl.textContent = blackMove;
      pair.appendChild(bEl);
    }

    moveListEl.appendChild(pair);
  }
  moveListEl.scrollTop = moveListEl.scrollHeight;
}

// ── Timers ───────────────────────────────────────────────────
function formatTime(secs) {
  const m = Math.floor(secs / 60).toString().padStart(2, '0');
  const s = (secs % 60).toString().padStart(2, '0');
  return m + ':' + s;
}

function updateTimerDisplay(white, black) {
  const myTime  = myColor === 'white' ? white : black;
  const oppTime = myColor === 'white' ? black  : white;
  clockBottom.textContent = formatTime(myTime);
  clockTop.textContent    = formatTime(oppTime);
  clockBottom.classList.toggle('low',   myTime  < 30);
  clockBottom.classList.toggle('pulse', myTime  < 30);
  clockTop.classList.toggle('low',      oppTime < 30);
  clockTop.classList.toggle('pulse',    oppTime < 30);
}

function setActiveTurn(fen) {
  const chess = new Chess(fen);
  const activeSide = chess.turn() === 'w' ? 'white' : 'black';
  barBottom.classList.toggle('active-turn', activeSide === myColor);
  barTop.classList.toggle('active-turn',    activeSide !== myColor);
}

// ── Pawn promotion ───────────────────────────────────────────
function showPromotionModal(from, to, pieceColor) {
  pendingPromo = { from, to };
  timersPaused = true;
  clearEl(promotionPieces);
  const types  = ['q','r','b','n'];
  const labels = { q:'Queen', r:'Rook', b:'Bishop', n:'Knight' };
  types.forEach(type => {
    const btn = document.createElement('button');
    btn.className = 'promo-btn';
    btn.textContent = PIECES[pieceColor][type];
    btn.title = labels[type];
    btn.addEventListener('click', () => {
      promotionOverlay.classList.add('hidden');
      timersPaused = false;
      sendMove(pendingPromo.from, pendingPromo.to, type);
      pendingPromo = null;
    });
    promotionPieces.appendChild(btn);
  });
  promotionOverlay.classList.remove('hidden');
}

// ── Captured pieces ──────────────────────────────────────────
function renderCaptured(capturedByWhite, capturedByBlack) {
  const myCaptures  = myColor === 'white' ? capturedByWhite : capturedByBlack;
  const oppCaptures = myColor === 'white' ? capturedByBlack : capturedByWhite;
  const myCapColor  = myColor === 'white' ? 'b' : 'w';
  const oppCapColor = myColor === 'white' ? 'w' : 'b';

  clearEl(capturedBottom);
  myCaptures.forEach(t => {
    const sp = document.createElement('span');
    sp.textContent = PIECES[myCapColor][t];
    capturedBottom.appendChild(sp);
  });

  clearEl(capturedTop);
  oppCaptures.forEach(t => {
    const sp = document.createElement('span');
    sp.textContent = PIECES[oppCapColor][t];
    capturedTop.appendChild(sp);
  });

  const myScore  = myCaptures.reduce( (s, t) => s + PIECE_VALUE[t], 0);
  const oppScore = oppCaptures.reduce((s, t) => s + PIECE_VALUE[t], 0);
  const diff = myScore - oppScore;

  if (diff > 0) {
    const adv = document.createElement('span');
    adv.className = 'material-adv';
    adv.textContent = '+' + diff;
    capturedBottom.appendChild(adv);
  } else if (diff < 0) {
    const adv = document.createElement('span');
    adv.className = 'material-adv';
    adv.textContent = '+' + Math.abs(diff);
    capturedTop.appendChild(adv);
  }
}

// ── Game over ────────────────────────────────────────────────
function showGameOver(result, reason) {
  let title, desc;
  if (result === 'draw') {
    title = 'Draw';
    const reasonMap = { stalemate: 'Stalemate', draw: 'Draw by rule (50-move / repetition)' };
    desc = reasonMap[reason] || 'Draw';
  } else {
    const wp = sessionStorage.getItem('whitePlayer') || 'White';
    const bp = sessionStorage.getItem('blackPlayer') || 'Black';
    const winnerName = result === 'white' ? wp : bp;
    title = winnerName + ' wins!';
    const reasonMap = { checkmate: 'Checkmate', resignation: 'Resignation', timeout: 'Time ran out' };
    desc = reasonMap[reason] || reason;
  }
  gameoverTitle.textContent  = title;
  gameoverReason.textContent = desc;
  gameoverOverlay.classList.remove('hidden');
  resignBtn.style.display = 'none';
}

// ── Resign ───────────────────────────────────────────────────
function setupResignButton() {
  resignBtn.addEventListener('click', () => {
    if (!myColor || !gameId) return;
    if (!confirm('Resign this game?')) return;
    socket.emit('resign', { color: myColor, gameId });
  });
}

// ── Rematch / back-to-lobby ──────────────────────────────────
function setupGameoverButtons() {
  rematchBtn.addEventListener('click', () => {
    socket.emit('rematch', { gameId });
  });
  lobbyBtn.addEventListener('click', () => {
    window.location.href = '/';
  });
}

// ── Mobile sidebar toggle ────────────────────────────────────
function setupSidebarToggle() {
  sidebarToggle.addEventListener('click', () => {
    sidebarEl.classList.toggle('open');
  });
}

// ── Socket setup ─────────────────────────────────────────────
const socket = io();

socket.on('connect', () => {
  const gId  = sessionStorage.getItem('gameId');
  const name = sessionStorage.getItem('myName');
  if (!gId || !name) return;
  socket.emit('rejoin-game', { name, gameId: gId });
});

socket.on('player-joined', ({ color }) => {
  myColor = color;
  sessionStorage.setItem('myColor', color);
  const white = sessionStorage.getItem('whitePlayer') || '';
  const black = sessionStorage.getItem('blackPlayer') || '';
  const tc    = parseInt(sessionStorage.getItem('timeControl'), 10) || 10;
  setupPlayerBars(white, black);
  updateTimerDisplay(tc * 60, tc * 60);
  renderBoard(currentFen);
  setupResignButton();
  setupGameoverButtons();
  setupSidebarToggle();
});

socket.on('both-ready', () => {
  bothReady = true;
  waitingOverlay.classList.add('hidden');
  resignBtn.style.display = 'block';
  statusLine.textContent = 'Game in progress';
  setActiveTurn(currentFen);
});

socket.on('move-update', ({ fen, move, history, captured }) => {
  currentFen = fen;
  lastMove   = { from: move.from, to: move.to };
  clearSelection();
  renderBoard(fen);
  setActiveTurn(fen);
  updateMoveList(history);
  renderCaptured(captured.capturedByWhite, captured.capturedByBlack);
  const chess = new Chess(fen);
  if (chess.in_check()) {
    const side = chess.turn() === 'w' ? 'White' : 'Black';
    statusLine.textContent = side + ' is in check';
  } else {
    const mover = move.color === 'w' ? 'White' : 'Black';
    statusLine.textContent = mover + ' played ' + move.san;
  }
});

socket.on('timer-tick', ({ white, black }) => {
  if (!timersPaused) updateTimerDisplay(white, black);
});

socket.on('game-over', ({ result, reason }) => {
  bothReady = false;
  showGameOver(result, reason);
});

socket.on('game-started', ({ white, black, timeControl, gameId: newGameId }) => {
  sessionStorage.setItem('gameId',      newGameId);
  sessionStorage.setItem('whitePlayer', white);
  sessionStorage.setItem('blackPlayer', black);
  sessionStorage.setItem('timeControl', String(timeControl));
  window.location.href = '/game.html';
});

socket.on('game-state-restore', ({ fen, history, timers, captured, status }) => {
  currentFen = fen;
  bothReady  = status === 'active';
  waitingOverlay.classList.toggle('hidden', status === 'active');
  resignBtn.style.display = status === 'active' ? 'block' : 'none';
  renderBoard(fen);
  setActiveTurn(fen);
  updateMoveList(history);
  updateTimerDisplay(timers.white, timers.black);
  renderCaptured(captured.capturedByWhite, captured.capturedByBlack);
  statusLine.textContent = 'Game resumed';
});

socket.on('opponent-disconnected', ({ remaining }) => {
  reconnectBanner.textContent = 'Opponent disconnected — waiting ' + remaining + 's to reconnect…';
  reconnectBanner.classList.add('visible');
});

socket.on('reconnect-countdown', ({ remaining }) => {
  reconnectBanner.textContent = 'Opponent disconnected — waiting ' + remaining + 's…';
  if (remaining <= 0) reconnectBanner.classList.remove('visible');
});

socket.on('opponent-reconnected', () => {
  reconnectBanner.classList.remove('visible');
  statusLine.textContent = 'Opponent reconnected';
});

const express    = require('express');
const http       = require('http');
const { Server } = require('socket.io');
const Chess      = require('chess.js').Chess;
const { v4: uuidv4 } = require('uuid');
const fs         = require('fs');
const path       = require('path');
const qrcode     = require('qrcode-terminal');
const os         = require('os');

const app    = express();
const server = http.createServer(app);
const io     = new Server(server);
const PORT   = process.env.PORT || 4000;

const DATA_FILE = path.join(__dirname, 'data', 'games.json');
const TMP_FILE  = path.join(__dirname, 'data', 'games.tmp.json');

// games[gameId] = {
//   white, black, timeControl,
//   chess: Chess instance,
//   timers: {white: secs, black: secs},
//   timerInterval: id | null,
//   status: 'waiting' | 'active' | 'over',
//   connectedPlayers: {white: socketId|null, black: socketId|null},
//   readyCount: number,
//   startTime: ms | null,
//   reconnectTimers: {white: id|null, black: id|null}
// }
const games = {};

function getLocalIP() {
  for (const ifaces of Object.values(os.networkInterfaces())) {
    for (const iface of ifaces) {
      if (iface.family === 'IPv4' && !iface.internal) return iface.address;
    }
  }
  return 'localhost';
}

function saveGame(record) {
  let data = { games: [] };
  try { data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); }
  catch (_) { /* missing or corrupt — start fresh */ }
  data.games.push(record);
  fs.writeFileSync(TMP_FILE, JSON.stringify(data, null, 2));
  fs.renameSync(TMP_FILE, DATA_FILE);
}

function computeCaptured(chess) {
  const start = { p: 8, r: 2, n: 2, b: 2, q: 1, k: 1 };
  const rem   = { w: {}, b: {} };
  chess.board().forEach(row => row.forEach(sq => {
    if (sq) rem[sq.color][sq.type] = (rem[sq.color][sq.type] || 0) + 1;
  }));
  const capturedByWhite = [];
  const capturedByBlack = [];
  for (const t of ['q','r','b','n','p']) {
    const missing_b = start[t] - (rem['b'][t] || 0);
    const missing_w = start[t] - (rem['w'][t] || 0);
    for (let i = 0; i < missing_b; i++) capturedByWhite.push(t);
    for (let i = 0; i < missing_w; i++) capturedByBlack.push(t);
  }
  return { capturedByWhite, capturedByBlack };
}

function endGame(gameId, result, reason) {
  const g = games[gameId];
  if (!g || g.status === 'over') return;
  g.status = 'over';
  if (g.timerInterval) { clearInterval(g.timerInterval); g.timerInterval = null; }
  for (const col of ['white','black']) {
    if (g.reconnectTimers[col]) { clearInterval(g.reconnectTimers[col]); g.reconnectTimers[col] = null; }
  }
  const duration = g.startTime ? Math.floor((Date.now() - g.startTime) / 1000) : 0;
  saveGame({
    id: gameId,
    date: new Date().toISOString(),
    white: g.white,
    black: g.black,
    result,
    reason,
    moves: g.chess.history(),
    timeControl: g.timeControl,
    duration
  });
  io.to(gameId).emit('game-over', { result, reason, gameId });
  setTimeout(() => { delete games[gameId]; }, 5 * 60 * 1000);
}

function startTimer(gameId) {
  const g = games[gameId];
  if (!g || g.timerInterval) return;
  g.startTime = g.startTime || Date.now();
  g.timerInterval = setInterval(() => {
    const game = games[gameId];
    if (!game || game.status !== 'active') return;
    const turn = game.chess.turn() === 'w' ? 'white' : 'black';
    game.timers[turn] -= 1;
    if (game.timers[turn] <= 0) {
      game.timers[turn] = 0;
      io.to(gameId).emit('timer-tick', { white: game.timers.white, black: game.timers.black, gameId });
      endGame(gameId, turn === 'white' ? 'black' : 'white', 'timeout');
      return;
    }
    io.to(gameId).emit('timer-tick', { white: game.timers.white, black: game.timers.black, gameId });
  }, 1000);
}

function makeGame(white, black, timeControl) {
  return {
    white, black, timeControl,
    chess: new Chess(),
    timers: { white: timeControl * 60, black: timeControl * 60 },
    timerInterval: null,
    status: 'waiting',
    connectedPlayers: { white: null, black: null },
    readyCount: 0,
    startTime: null,
    reconnectTimers: { white: null, black: null }
  };
}

app.use(express.static(path.join(__dirname, 'public')));

// Serve chess.js to browser (works offline — no CDN needed)
app.get('/chess.js', (_req, res) =>
  res.sendFile(path.join(__dirname, 'node_modules', 'chess.js', 'chess.js'))
);

app.get('/api/games', (_req, res) => {
  try { res.json(JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'))); }
  catch (_) { res.json({ games: [] }); }
});

// Returns the first game that is waiting for players or active (so a late joiner can find it)
app.get('/api/current-game', (_req, res) => {
  const entry = Object.entries(games).find(([, g]) => g.status === 'waiting' || g.status === 'active');
  if (entry) {
    const [gameId, g] = entry;
    res.json({ white: g.white, black: g.black, timeControl: g.timeControl, gameId });
  } else {
    res.json(null);
  }
});

io.on('connection', (socket) => {

  socket.on('start-game', ({ white, black, timeControl }) => {
    const gameId = uuidv4();
    games[gameId] = makeGame(white, black, Number(timeControl));
    io.emit('game-started', { white, black, timeControl, gameId });
  });

  socket.on('join-game', ({ name, gameId }) => {
    const g = games[gameId];
    if (!g) return;
    const color = g.white === name ? 'white' : g.black === name ? 'black' : null;
    if (!color) return;
    if (g.reconnectTimers[color]) {
      clearInterval(g.reconnectTimers[color]);
      g.reconnectTimers[color] = null;
    }
    g.connectedPlayers[color] = socket.id;
    socket.join(gameId);
    socket.emit('player-joined', { color, name });
    g.readyCount++;
    if (g.readyCount === 2 && g.status === 'waiting') {
      g.status = 'active';
      io.to(gameId).emit('both-ready', {});
      startTimer(gameId);
    }
  });

  socket.on('rejoin-game', ({ name, gameId }) => {
    const g = games[gameId];
    if (!g || g.status === 'over') return;
    const color = g.white === name ? 'white' : g.black === name ? 'black' : null;
    if (!color) return;
    if (g.reconnectTimers[color]) {
      clearInterval(g.reconnectTimers[color]);
      g.reconnectTimers[color] = null;
    }
    const wasAlreadyCounted = g.connectedPlayers[color] !== null;
    g.connectedPlayers[color] = socket.id;
    socket.join(gameId);
    socket.emit('player-joined', { color, name });
    if (g.status === 'waiting') {
      // Fresh join — count player, trigger both-ready when 2nd arrives
      if (!wasAlreadyCounted) g.readyCount++;
      if (g.readyCount === 2) {
        g.status = 'active';
        io.to(gameId).emit('both-ready', {});
        startTimer(gameId);
      }
    } else if (g.status === 'active') {
      // Mid-game reconnect — restore full state
      const captured = computeCaptured(g.chess);
      socket.emit('game-state-restore', {
        fen: g.chess.fen(),
        history: g.chess.history(),
        timers: g.timers,
        captured,
        status: g.status,
        gameId
      });
      if (!g.timerInterval) startTimer(gameId);
      socket.to(gameId).emit('opponent-reconnected', { color });
    }
  });

  socket.on('move', ({ from, to, promotion, gameId }) => {
    const g = games[gameId];
    if (!g || g.status !== 'active') return;
    const turn = g.chess.turn() === 'w' ? 'white' : 'black';
    if (g.connectedPlayers[turn] !== socket.id) return;
    const moveObj = { from, to };
    if (promotion) moveObj.promotion = promotion;
    const result = g.chess.move(moveObj);
    if (!result) return;
    const captured = computeCaptured(g.chess);
    io.to(gameId).emit('move-update', {
      fen: g.chess.fen(),
      move: result,
      history: g.chess.history(),
      captured,
      gameId
    });
    if (g.chess.in_checkmate())      endGame(gameId, turn, 'checkmate');
    else if (g.chess.in_stalemate()) endGame(gameId, 'draw', 'stalemate');
    else if (g.chess.in_draw())      endGame(gameId, 'draw', 'draw');
  });

  socket.on('resign', ({ color, gameId }) => {
    const g = games[gameId];
    if (!g || g.status !== 'active') return;
    if (g.connectedPlayers[color] !== socket.id) return;
    endGame(gameId, color === 'white' ? 'black' : 'white', 'resignation');
  });

  socket.on('rematch', ({ gameId }) => {
    const g = games[gameId];
    if (!g) return;
    const newGameId = uuidv4();
    games[newGameId] = makeGame(g.black, g.white, g.timeControl); // colors swapped
    io.to(gameId).emit('game-started', {
      white: g.black,
      black: g.white,
      timeControl: g.timeControl,
      gameId: newGameId
    });
  });

  socket.on('disconnect', () => {
    for (const [gameId, g] of Object.entries(games)) {
      if (g.status !== 'active') continue;
      let dc = null;
      if (g.connectedPlayers.white === socket.id) dc = 'white';
      else if (g.connectedPlayers.black === socket.id) dc = 'black';
      if (!dc) continue;
      g.connectedPlayers[dc] = null;
      if (g.timerInterval) { clearInterval(g.timerInterval); g.timerInterval = null; }
      let remaining = 60;
      io.to(gameId).emit('opponent-disconnected', { color: dc, remaining });
      g.reconnectTimers[dc] = setInterval(() => {
        remaining--;
        io.to(gameId).emit('reconnect-countdown', { color: dc, remaining });
        if (remaining <= 0) {
          clearInterval(g.reconnectTimers[dc]);
          g.reconnectTimers[dc] = null;
          if (!games[gameId] || games[gameId].connectedPlayers[dc]) return;
          endGame(gameId, dc === 'white' ? 'black' : 'white', 'timeout');
        }
      }, 1000);
      break;
    }
  });
});

server.listen(PORT, () => {
  const ip  = getLocalIP();
  const url = `http://${ip}:${PORT}`;
  console.log('\n♟  Chess server running on port ' + PORT);
  console.log('   Local:   http://localhost:' + PORT);
  console.log('   Network: ' + url);
  console.log('\n   Scan to connect from phone:\n');
  qrcode.generate(url, { small: true });
});

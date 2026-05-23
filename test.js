// Integration test — requires server running on port 3000
// Usage: node server.js &  &&  node test.js
const { io } = require('socket.io-client');

let passed = 0;
let failed = 0;

function assert(condition, msg) {
  if (condition) { console.log('  ✓', msg); passed++; }
  else { console.error('  ✗ FAIL:', msg); failed++; }
}

const c1 = io('http://localhost:3000', { forceNew: true });
const c2 = io('http://localhost:3000', { forceNew: true });
let gameId;

c1.on('connect', () => {
  c1.emit('start-game', { white: 'Alice', black: 'Bob', timeControl: 10 });
});

c1.on('game-started', (data) => {
  assert(data.white === 'Alice', 'white name is Alice');
  assert(data.black === 'Bob', 'black name is Bob');
  assert(typeof data.gameId === 'string' && data.gameId.length > 0, 'gameId is non-empty string');
  gameId = data.gameId;
  c1.emit('join-game', { name: 'Alice', gameId });
  c2.emit('join-game', { name: 'Bob', gameId });
});

c1.on('player-joined', (data) => {
  assert(data.color === 'white', 'Alice assigned white (name-based, not arrival-order)');
});

c2.on('player-joined', (data) => {
  assert(data.color === 'black', 'Bob assigned black');
});

let bothReadyFired = 0;
c1.on('both-ready', () => { bothReadyFired++; });
c2.on('both-ready', () => { bothReadyFired++; });

let moveUpdateFired = false;
c1.on('move-update', (data) => {
  moveUpdateFired = true;
  assert(data.fen.includes('4P3'), 'e4 pawn visible in FEN after e2-e4');
  assert(Array.isArray(data.history), 'history is an array');
  assert(data.captured !== undefined, 'captured payload present');
});

setTimeout(() => {
  assert(bothReadyFired === 2, 'both-ready fired on both clients');
  // Wrong-turn move (Bob tries to move when it is Alice's turn) — should be ignored
  c2.emit('move', { from: 'd7', to: 'd5', gameId });
  // Correct-turn valid move (Alice plays e4)
  c1.emit('move', { from: 'e2', to: 'e4', gameId });

  setTimeout(() => {
    assert(moveUpdateFired, 'move-update received after valid move');
    c1.disconnect();
    c2.disconnect();
    console.log('\n' + passed + ' passed, ' + failed + ' failed');
    process.exit(failed > 0 ? 1 : 0);
  }, 600);
}, 700);

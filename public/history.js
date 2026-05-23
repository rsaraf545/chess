(function () {
  const PAGE_SIZE = 10;
  let allGames     = [];
  let filtered     = [];
  let page         = 0;
  let activeFilter = 'all';
  let searchTerm   = '';

  const gameListEl = document.getElementById('game-list');
  const paginEl    = document.getElementById('pagination');
  const searchBox  = document.getElementById('search-box');
  const filterBtns = document.querySelectorAll('.filter-chip');

  function clearEl(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
  }

  fetch('/api/games')
    .then(r => r.json())
    .then(data => {
      allGames = (data.games || []).slice().reverse();
      applyFilters();
    })
    .catch(() => {
      const p = document.createElement('p');
      p.className = 'no-games';
      p.textContent = 'Could not load history.';
      clearEl(gameListEl);
      gameListEl.appendChild(p);
    });

  filterBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      filterBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      activeFilter = btn.dataset.filter;
      page = 0;
      applyFilters();
    });
  });

  searchBox.addEventListener('input', () => {
    searchTerm = searchBox.value.trim().toLowerCase();
    page = 0;
    applyFilters();
  });

  function applyFilters() {
    filtered = allGames.filter(g => {
      if (activeFilter === 'white'       && g.result !== 'white')       return false;
      if (activeFilter === 'black'       && g.result !== 'black')       return false;
      if (activeFilter === 'draw'        && g.result !== 'draw')        return false;
      if (activeFilter === 'resignation' && g.reason !== 'resignation') return false;
      if (searchTerm) {
        const names = (g.white + ' ' + g.black).toLowerCase();
        if (!names.includes(searchTerm)) return false;
      }
      return true;
    });
    renderPage();
    renderPagination();
  }

  function renderPage() {
    clearEl(gameListEl);
    if (filtered.length === 0) {
      const p = document.createElement('p');
      p.className = 'no-games';
      p.textContent = 'No games found.';
      gameListEl.appendChild(p);
      return;
    }
    const slice = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
    slice.forEach(g => gameListEl.appendChild(buildCard(g)));
  }

  function buildCard(g) {
    const card = document.createElement('div');
    card.className = 'game-card';
    card.addEventListener('click', () => card.classList.toggle('expanded'));

    const header = document.createElement('div');
    header.className = 'game-card-header';

    const players = document.createElement('div');
    players.className = 'game-players';
    players.appendChild(document.createTextNode('♔ '));
    players.appendChild(document.createTextNode(g.white));
    players.appendChild(document.createTextNode(' vs ♚ '));
    players.appendChild(document.createTextNode(g.black));

    header.appendChild(players);
    header.appendChild(buildBadge(g));

    const meta = document.createElement('div');
    meta.className = 'game-meta';
    const d = new Date(g.date);
    const dateStr = d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const durStr  = Math.floor(g.duration / 60) + 'm ' + (g.duration % 60) + 's';
    meta.textContent = dateStr + ' · ' + g.timeControl + ' min · ' + g.moves.length + ' moves · ' + durStr;

    card.appendChild(header);
    card.appendChild(meta);
    card.appendChild(buildMoveChips(g.moves, false));
    card.appendChild(buildMoveChips(g.moves, true));
    return card;
  }

  function buildBadge(g) {
    const badge = document.createElement('span');
    badge.className = 'result-badge';
    if (g.result === 'draw') {
      badge.textContent = 'Draw';
      badge.classList.add('draw');
    } else if (g.reason === 'resignation') {
      const winner = g.result === 'white' ? g.white : g.black;
      badge.textContent = winner + ' won (resigned)';
      badge.classList.add('resigned');
    } else if (g.result === 'white') {
      badge.textContent = g.white + ' won';
      badge.classList.add('white-win');
    } else {
      badge.textContent = g.black + ' won';
      badge.classList.add('black-win');
    }
    return badge;
  }

  function buildMoveChips(moves, full) {
    const wrap = document.createElement('div');
    wrap.className = full ? 'full-moves' : 'move-preview';
    const display = full ? moves : moves.slice(0, 8);
    for (let i = 0; i < display.length; i += 2) {
      const chip = document.createElement('span');
      chip.className = 'move-chip';
      const n    = Math.floor(i / 2) + 1;
      const pair = n + '. ' + display[i] + (display[i + 1] ? ' ' + display[i + 1] : '');
      chip.textContent = pair;
      wrap.appendChild(chip);
    }
    if (!full && moves.length > 8) {
      const more = document.createElement('span');
      more.className = 'move-chip';
      more.textContent = '… ' + (moves.length - 8) + ' more';
      wrap.appendChild(more);
    }
    return wrap;
  }

  function renderPagination() {
    clearEl(paginEl);
    const totalPages = Math.ceil(filtered.length / PAGE_SIZE);
    if (totalPages <= 1) return;
    for (let i = 0; i < totalPages; i++) {
      const btn = document.createElement('button');
      btn.textContent = String(i + 1);
      if (i === page) { btn.style.background = 'var(--accent)'; btn.style.color = '#111'; }
      btn.addEventListener('click', () => { page = i; renderPage(); renderPagination(); });
      paginEl.appendChild(btn);
    }
  }
})();

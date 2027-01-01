const socket = io();

const DUCKS = ['🦆', '🐥', '🐤', '🦢', '🐧', '🐦', '🦩', '🦤'];

let state = null;
let myId = null;
let selectedDuck = DUCKS[0];
let miniScore = 0;
let miniInterval = null;
let quizStart = 0;

const $ = (sel) => document.querySelector(sel);
const screens = {
  lobby: $('#screen-lobby'),
  room: $('#screen-room'),
  game: $('#screen-game'),
  end: $('#screen-end')
};

function show(screen) {
  Object.values(screens).forEach(s => s.classList.remove('active'));
  screens[screen].classList.add('active');
}

// ===== LOBBY =====
const duckPicker = $('#duck-picker');
DUCKS.forEach(d => {
  const el = document.createElement('div');
  el.className = 'duck-option' + (d === selectedDuck ? ' selected' : '');
  el.textContent = d;
  el.onclick = () => {
    selectedDuck = d;
    document.querySelectorAll('.duck-option').forEach(o => o.classList.remove('selected'));
    el.classList.add('selected');
  };
  duckPicker.appendChild(el);
});

$('#btn-create').onclick = () => {
  const name = $('#name-input').value.trim() || 'Ente';
  socket.emit('create', { name, duck: selectedDuck });
};

$('#btn-join').onclick = () => {
  const name = $('#name-input').value.trim() || 'Ente';
  const code = $('#code-input').value.trim().toUpperCase();
  if (!code) return alert('Code eingeben, Bro.');
  socket.emit('join', { code, name, duck: selectedDuck });
};

$('#btn-copy').onclick = () => {
  const code = $('#room-code').textContent;
  navigator.clipboard.writeText(code).then(() => {
    $('#btn-copy').textContent = 'Kopiert!';
    setTimeout(() => $('#btn-copy').textContent = 'Code kopieren', 1500);
  });
};

$('#btn-start').onclick = () => socket.emit('start');
$('#btn-again').onclick = () => location.reload();

// ===== SOCKET =====
socket.on('connect', () => { myId = socket.id; });
socket.on('err', (msg) => alert(msg));

socket.on('state', (s) => {
  state = s;
  render();
});

socket.on('dice', ({ name, n, ev }) => {
  // Schüttel-Animation
  const content = $('#overlay-content');
  content.innerHTML = `
    <div class="dice-result" id="dice-anim" style="font-size:4rem;animation:shake 0.6s ease">🎲</div>
    <div style="font-weight:800;font-size:1.1rem;margin-top:8px">${name} würfelt...</div>
  `;
  $('#overlay').classList.remove('hidden');

  setTimeout(() => {
    content.innerHTML = `
      <div class="dice-result">${n}</div>
      <div style="font-weight:800;font-size:1.2rem">${name} würfelt ${n}</div>
      ${ev ? `<div class="event-text">${ev.text}</div>` : ''}
    `;
  }, 700);

  setTimeout(() => $('#overlay').classList.add('hidden'), ev ? 3200 : 2000);
});

socket.on('question', (q) => showQuestion(q));
socket.on('reveal', (data) => showReveal(data));

socket.on('miniRes', (rank) => {
  // Sieger-Anzeige nach Minispiel
  if (!rank || !rank.length) return;
  const winner = rank[0];
  const p = state?.players.find(pl => pl.id === winner.id);
  const content = $('#overlay-content');
  content.innerHTML = `
    <div style="font-size:2.5rem;margin-bottom:8px">🏆</div>
    <div style="font-size:1.4rem;font-weight:800">${p ? p.duck + ' ' + p.name : 'Jemand'} gewinnt das Minispiel!</div>
    <div style="color:var(--accent);font-size:1.2rem;margin-top:8px">+${Math.max(10, 50)} Punkte</div>
  `;
  $('#overlay').classList.remove('hidden');
  setTimeout(() => $('#overlay').classList.add('hidden'), 2800);
});

socket.on('winner', ({ name, text }) => {
  show('end');
  $('#winner-name').textContent = name;
  $('#winner-text').textContent = text;
});

socket.on('prog', ({ id, v }) => updateProg(id, v));

// ===== RENDER =====
function render() {
  if (!state) return;

  if (state.phase === 'lobby') {
    show('room');
    $('#room-code').textContent = state.code;
    renderPlayers();
    const isHost = state.host === myId;
    $('#btn-start').style.display = isHost && state.players.length >= 2 ? 'block' : 'none';
    $('#waiting-text').textContent = isHost
      ? (state.players.length < 2 ? 'Warte auf mindestens einen weiteren Spieler…' : 'Bereit? Dann starte das Spiel.')
      : 'Warte bis der Host startet…';
    return;
  }

  if (state.phase === 'end') {
    show('end');
    return;
  }

  show('game');
  $('#round-num').textContent = state.round + 1;
  $('#phase-label').textContent = {
    board: 'Brett', moving: 'Würfeln…', mini: 'Minispiel', miniEnd: 'Ergebnisse',
    estimate: 'Schätzfrage', estimateEnd: 'Auflösung',
    multiple: 'Quiz', multipleEnd: 'Auflösung'
  }[state.phase] || state.phase;

  renderScores();
  renderBoard();
  renderTurn();

  if (state.phase === 'mini') startMini(state.game);
  else {
    $('#mini-area').classList.add('hidden');
    if (miniInterval) clearInterval(miniInterval);
  }

  if (!['estimate', 'multiple'].includes(state.phase)) {
    $('#quiz-area').classList.add('hidden');
  }
}

function renderPlayers() {
  const list = $('#players-list');
  list.innerHTML = '';
  state.players.forEach(p => {
    const el = document.createElement('div');
    el.className = 'player-card';
    el.innerHTML = `<div class="duck">${p.duck}</div><div class="name">${p.name}</div>${p.id === state.host ? '<span class="host-badge">HOST</span>' : ''}`;
    list.appendChild(el);
  });
}

function renderScores() {
  const board = $('#score-board');
  board.innerHTML = '';
  [...state.players].sort((a, b) => b.score - a.score).forEach(p => {
    const el = document.createElement('div');
    el.className = 'score-pill';
    el.innerHTML = `${p.duck} ${p.score}`;
    board.appendChild(el);
  });
}

function renderBoard() {
  const board = $('#board');
  board.innerHTML = '';
  for (let i = 0; i < 30; i++) {
    const field = document.createElement('div');
    field.className = 'field';
    const type = fieldType(i);
    if (type !== 'leer') field.classList.add(type);
    field.textContent = i + 1;
    const onField = state.players.filter(p => p.pos === i);
    if (onField.length) {
      const holders = document.createElement('div');
      holders.className = 'players-on';
      onField.forEach(p => {
        const d = document.createElement('span');
        d.textContent = p.duck;
        holders.appendChild(d);
      });
      field.appendChild(holders);
    }
    board.appendChild(field);
  }
}

function fieldType(i) {
  if (i === 29) return 'goal';
  if (i % 5 === 2) return 'bonus';
  if (i % 5 === 4) return 'malus';
  if (i % 7 === 3) return 'jump';
  if (i % 9 === 6) return 'klau';
  return 'leer';
}

function renderTurn() {
  const current = state.players[state.turn];
  if (!current) return;
  $('#current-player').textContent = current.name;
  const isMyTurn = current.id === myId && state.phase === 'board';
  $('#btn-roll').style.display = isMyTurn ? 'block' : 'none';
}

$('#btn-roll').onclick = () => {
  socket.emit('roll');
  $('#btn-roll').style.display = 'none';
};

// ===== MINI GAMES =====
function startMini(game) {
  $('#mini-area').classList.remove('hidden');
  $('#mini-container').innerHTML = '';
  $('#mini-progress').innerHTML = '';
  miniScore = 0;

  const titles = {
    mash: '🦆 MASH! So schnell du kannst tippen',
    rennen: '🎯 Timing – Triff die grüne Zone!',
    fangen: '🎯 Fange die fliegenden Eier',
    reaktion: '⚡ Reaktionstest',
    sequenz: '🧠 Merk dir die Sequenz'
  };
  $('#mini-title').textContent = titles[game] || 'Minispiel';

  state.players.forEach(p => {
    const row = document.createElement('div');
    row.className = 'prog-bar';
    row.id = `prog-${p.id}`;
    row.innerHTML = `<span>${p.duck}</span><div class="bar"><div class="fill" style="width:0%"></div></div><span class="val">0</span>`;
    $('#mini-progress').appendChild(row);
  });

  if (game === 'mash') playMash();
  else if (game === 'rennen') playTiming(); // replaced hold
  else if (game === 'reaktion') playReaktion();
  else if (game === 'fangen') playFangen();
  else if (game === 'sequenz') playSequenz();
  else playMash();
}

function updateProg(id, v) {
  const row = $(`#prog-${id}`);
  if (!row) return;
  const pct = Math.min(100, (v / 120) * 100);
  row.querySelector('.fill').style.width = pct + '%';
  row.querySelector('.val').textContent = Math.round(v);
}

function sendProg() { socket.emit('prog', miniScore); }
function finishMini() {
  socket.emit('mini', miniScore);
  $('#mini-title').textContent = 'Warte auf die anderen…';
}

function playMash() {
  const container = $('#mini-container');
  container.innerHTML = `<button class="mash-btn" id="mash-btn">🦆</button><div class="mash-count" id="mash-count">0</div>`;
  $('#mash-btn').onclick = () => {
    miniScore++;
    $('#mash-count').textContent = miniScore;
    sendProg();
  };
  setTimeout(finishMini, 14000);
}

// Neues Timing-Spiel statt Halten
function playTiming() {
  const container = $('#mini-container');
  container.innerHTML = `
    <div style="margin-bottom:12px;font-size:0.95rem">Tippe, wenn der Balken in der grünen Zone ist!</div>
    <div id="timing-track" style="position:relative;height:28px;background:#0f172a;border-radius:14px;width:100%;max-width:300px;margin:0 auto;overflow:hidden">
      <div style="position:absolute;left:55%;width:18%;height:100%;background:rgba(74,222,128,0.45);border-radius:14px"></div>
      <div id="timing-bar" style="position:absolute;left:0;top:0;width:8px;height:100%;background:#fbbf24;border-radius:4px"></div>
    </div>
    <button class="btn primary" id="timing-btn" style="margin-top:20px">JETZT!</button>
    <div class="mash-count" id="timing-score">0</div>
  `;

  let pos = 0;
  let dir = 1;
  let stopped = false;

  miniInterval = setInterval(() => {
    if (stopped) return;
    pos += dir * 2.2;
    if (pos >= 100) { pos = 100; dir = -1; }
    if (pos <= 0) { pos = 0; dir = 1; }
    $('#timing-bar').style.left = pos + '%';
  }, 16);

  $('#timing-btn').onclick = () => {
    if (stopped) return;
    stopped = true;
    clearInterval(miniInterval);
    // Score based on how close to green zone (55-73)
    const center = 64;
    const dist = Math.abs(pos - center);
    miniScore = Math.max(0, 120 - dist * 3.5);
    $('#timing-score').textContent = Math.round(miniScore);
    sendProg();
    setTimeout(finishMini, 800);
  };

  setTimeout(() => {
    if (!stopped) {
      clearInterval(miniInterval);
      finishMini();
    }
  }, 14000);
}

function playReaktion() {
  const container = $('#mini-container');
  container.innerHTML = `<div style="font-size:1.2rem;margin-bottom:20px">Warte auf das Signal…</div>
    <button class="mash-btn" id="react-btn" style="opacity:0.3">⏳</button>`;
  const btn = $('#react-btn');
  let ready = false;
  let startTime = 0;
  const delay = 2000 + Math.random() * 6000;
  setTimeout(() => {
    ready = true;
    startTime = Date.now();
    btn.style.opacity = '1';
    btn.textContent = 'JETZT!';
    btn.style.background = 'linear-gradient(135deg, #4ade80, #22c55e)';
  }, delay);
  btn.onclick = () => {
    if (!ready) { miniScore = 0; btn.textContent = 'ZU FRÜH!'; finishMini(); return; }
    const t = Date.now() - startTime;
    miniScore = Math.max(0, 200 - t / 4);
    finishMini();
  };
  setTimeout(finishMini, 14000);
}

function playFangen() {
  const container = $('#mini-container');
  container.innerHTML = `<div id="catch-area" style="position:relative;height:220px;width:100%;background:#0f172a;border-radius:16px;overflow:hidden"></div>
    <div class="mash-count" id="catch-count">0</div>`;
  const area = $('#catch-area');
  const count = $('#catch-count');
  const spawn = () => {
    if (!$('#mini-area') || $('#mini-area').classList.contains('hidden')) return;
    const egg = document.createElement('div');
    egg.textContent = '🥚';
    egg.style.cssText = `position:absolute;font-size:28px;cursor:pointer;left:${Math.random()*80}%;top:${Math.random()*70}%`;
    egg.onclick = () => {
      miniScore += 8;
      count.textContent = Math.round(miniScore);
      egg.remove();
      sendProg();
    };
    area.appendChild(egg);
    setTimeout(() => egg.remove(), 1800);
  };
  const spawner = setInterval(spawn, 700);
  setTimeout(() => { clearInterval(spawner); finishMini(); }, 14000);
}

function playSequenz() {
  const container = $('#mini-container');
  const sequence = [];
  for (let i = 0; i < 5; i++) sequence.push(Math.floor(Math.random() * 4));
  const colors = ['#fbbf24', '#38bdf8', '#4ade80', '#f87171'];
  let step = 0;
  let showing = true;
  container.innerHTML = `<div id="seq-msg" style="margin-bottom:16px">Merke dir die Reihenfolge…</div>
    <div id="seq-btns" style="display:grid;grid-template-columns:1fr 1fr;gap:12px;max-width:220px;margin:0 auto"></div>`;
  const btns = $('#seq-btns');
  for (let i = 0; i < 4; i++) {
    const b = document.createElement('button');
    b.className = 'mash-btn';
    b.style.cssText = `width:90px;height:90px;font-size:1.5rem;background:${colors[i]}`;
    b.dataset.i = i;
    b.onclick = () => {
      if (showing) return;
      if (+b.dataset.i === sequence[step]) {
        step++;
        if (step >= sequence.length) { miniScore = 120; finishMini(); }
      } else { miniScore = step * 15; finishMini(); }
    };
    btns.appendChild(b);
  }
  let idx = 0;
  const showNext = () => {
    if (idx >= sequence.length) { showing = false; $('#seq-msg').textContent = 'Jetzt du!'; return; }
    const target = btns.children[sequence[idx]];
    target.style.transform = 'scale(1.15)';
    target.style.boxShadow = '0 0 20px white';
    setTimeout(() => {
      target.style.transform = '';
      target.style.boxShadow = '';
      idx++;
      setTimeout(showNext, 350);
    }, 500);
  };
  setTimeout(showNext, 800);
  setTimeout(finishMini, 14000);
}

// ===== QUESTIONS & REVEAL =====
function showQuestion(q) {
  $('#quiz-area').classList.remove('hidden');
  const question = $('#quiz-question');
  const answers = $('#quiz-answers');
  answers.innerHTML = '';
  quizStart = Date.now();
  question.textContent = q.q;

  if (q.type === 'estimate') {
    answers.innerHTML = `
      <input type="number" class="estimate-input" id="est-input" placeholder="?" inputmode="decimal" />
      <div style="color:var(--muted);margin-bottom:12px">${q.unit}</div>
      <button class="btn primary" id="est-submit">Abschicken</button>
    `;
    $('#est-submit').onclick = () => {
      const v = parseFloat($('#est-input').value) || 0;
      socket.emit('answer', { v });
      $('#quiz-area').classList.add('hidden');
    };
  } else {
    q.a.forEach((text, i) => {
      const btn = document.createElement('button');
      btn.className = 'quiz-btn';
      btn.textContent = text;
      btn.onclick = () => {
        const left = Math.max(0, q.t - (Date.now() - quizStart) / 1000);
        socket.emit('answer', { a: i, left });
        document.querySelectorAll('.quiz-btn').forEach(b => b.classList.remove('selected'));
        btn.classList.add('selected');
        setTimeout(() => $('#quiz-area').classList.add('hidden'), 400);
      };
      answers.appendChild(btn);
    });
  }

  let left = q.t;
  $('#quiz-timer').textContent = left + 's';
  const tInt = setInterval(() => {
    left--;
    $('#quiz-timer').textContent = left + 's';
    if (left <= 0) clearInterval(tInt);
  }, 1000);
}

function showReveal(data) {
  const content = $('#overlay-content');
  $('#overlay').classList.remove('hidden');

  if (data.type === 'estimate') {
    let html = `
      <div style="font-size:0.9rem;color:var(--muted);margin-bottom:8px">Richtige Antwort</div>
      <div style="font-size:2.2rem;font-weight:900;color:var(--accent);margin-bottom:16px">${data.correct} ${data.unit}</div>
      <div style="font-weight:700;margin-bottom:12px">Ranking (nächste dran):</div>
    `;
    data.ranking.forEach((r, i) => {
      html += `<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #334155">
        <span>${i + 1}. ${r.duck} ${r.name}</span>
        <span style="color:var(--muted)">${r.value} (${r.diff.toFixed(1)} daneben)</span>
      </div>`;
    });
    content.innerHTML = html;
  } else if (data.type === 'multiple') {
    let html = `
      <div style="font-size:0.9rem;color:var(--muted);margin-bottom:8px">Richtige Antwort</div>
      <div style="font-size:1.3rem;font-weight:800;color:var(--success);margin-bottom:20px">${data.correctText}</div>
      <div style="font-weight:700;margin-bottom:12px">Abstimmung:</div>
    `;
    data.votes.forEach(v => {
      html += `<div style="margin-bottom:12px;padding:10px;border-radius:10px;background:${v.correct ? 'rgba(74,222,128,0.15)' : '#0f172a'}">
        <div style="font-weight:700;margin-bottom:4px">${v.correct ? '✅ ' : ''}${v.text}</div>
        <div style="font-size:0.9rem;color:var(--muted)">
          ${v.voters.length ? v.voters.map(p => p.duck + ' ' + p.name).join(', ') : 'Niemand'}
        </div>
      </div>`;
    });
    content.innerHTML = html;
  }

  setTimeout(() => $('#overlay').classList.add('hidden'), data.type === 'estimate' ? 5500 : 6500);
}

// CSS für Schüttel-Animation (wird dynamisch hinzugefügt)
const style = document.createElement('style');
style.textContent = `
  @keyframes shake {
    0%, 100% { transform: rotate(0deg); }
    20% { transform: rotate(-15deg) scale(1.1); }
    40% { transform: rotate(15deg) scale(1.1); }
    60% { transform: rotate(-10deg); }
    80% { transform: rotate(10deg); }
  }
`;
document.head.appendChild(style);

show('lobby');

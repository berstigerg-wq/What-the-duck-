const socket = io();

const DUCKS = ['🦆', '🐥', '🐤', '🦢', '🐧', '🐦', '🦩', '🦤'];

let state = null;
let myId = null;
let selectedDuck = DUCKS[0];
let miniScore = 0;
let miniInterval = null;
let quizStart = 0;
let myLetters = [];

const LETTER_VALUES = {
  A:1,B:3,C:3,D:2,E:1,F:4,G:2,H:4,I:1,J:8,K:5,L:1,M:3,
  N:1,O:1,P:3,Q:10,R:1,S:1,T:1,U:1,V:4,W:4,X:8,Y:4,Z:10,
  Ä:6,Ö:8,Ü:6,ß:3
};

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
  if (!rank || !rank.length) return;
  const winner = rank[0];
  const p = state?.players.find(pl => pl.id === winner.id);
  const content = $('#overlay-content');
  content.innerHTML = `
    <div style="font-size:2.5rem;margin-bottom:8px">🏆</div>
    <div style="font-size:1.4rem;font-weight:800">${p ? p.duck + ' ' + p.name : 'Jemand'} gewinnt das Minispiel!</div>
    <div style="color:var(--accent);font-size:1.2rem;margin-top:8px">Höchste Punktzahl</div>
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

// ===== NEW BOARD =====
function renderBoard() {
  const board = $('#board');
  board.innerHTML = '';
  board.className = 'board-path';

  // Path coordinates for 30 fields (relative % positions on a curved pond path)
  const positions = [
    {x:8,y:88},{x:18,y:82},{x:28,y:76},{x:38,y:70},{x:48,y:64},
    {x:58,y:58},{x:68,y:52},{x:76,y:46},{x:82,y:38},{x:86,y:28},
    {x:84,y:18},{x:74,y:12},{x:62,y:10},{x:50,y:14},{x:38,y:20},
    {x:28,y:28},{x:20,y:38},{x:16,y:50},{x:18,y:62},{x:24,y:72},
    {x:34,y:80},{x:46,y:86},{x:58,y:88},{x:70,y:84},{x:80,y:74},
    {x:86,y:62},{x:88,y:48},{x:84,y:34},{x:74,y:24},{x:62,y:18}
  ];

  for (let i = 0; i < 30; i++) {
    const field = document.createElement('div');
    field.className = 'path-field';
    field.style.left = positions[i].x + '%';
    field.style.top = positions[i].y + '%';

    const type = fieldType(i);
    if (type !== 'leer') field.classList.add(type);
    if (i === 0) field.classList.add('start');
    if (i === 29) field.classList.add('goal');

    field.innerHTML = `<span class="field-num">${i + 1}</span>`;

    const onField = state.players.filter(p => p.pos === i);
    if (onField.length) {
      const holders = document.createElement('div');
      holders.className = 'players-on-path';
      onField.forEach(p => {
        const d = document.createElement('span');
        d.textContent = p.duck;
        d.style.fontSize = '1.4rem';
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
    fangen: '🎯 Fange die fliegenden Eier',
    reaktion: '⚡ Reaktionstest',
    sequenz: '🧠 Merk dir die Sequenz',
    scrabble: '📝 Scrabble-light – Bestes Wort bilden!',
    ausreden: '🤡 Schlechte Ausreden',
    fakten: '🦆 Fakt oder Bullshit?'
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
  else if (game === 'fangen') playFangen();
  else if (game === 'reaktion') playReaktion();
  else if (game === 'sequenz') playSequenz();
  else if (game === 'scrabble') playScrabble();
  else if (game === 'ausreden') playAusreden();
  else if (game === 'fakten') playFakten();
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

function playFangen() {
  const container = $('#mini-container');
  container.innerHTML = `<div id="catch-area" style="position:relative;height:220px;width:100%;background:#0f172a;border-radius:16px;overflow:hidden"></div>
    <div class="mash-count" id="catch-count">0</div>`;
  const area = $('#catch-area'), count = $('#catch-count');
  const spawn = () => {
    if (!$('#mini-area') || $('#mini-area').classList.contains('hidden')) return;
    const egg = document.createElement('div');
    egg.textContent = '🥚';
    egg.style.cssText = `position:absolute;font-size:28px;cursor:pointer;left:${Math.random()*80}%;top:${Math.random()*70}%`;
    egg.onclick = () => { miniScore += 8; count.textContent = Math.round(miniScore); egg.remove(); sendProg(); };
    area.appendChild(egg);
    setTimeout(() => egg.remove(), 1800);
  };
  const spawner = setInterval(spawn, 700);
  setTimeout(() => { clearInterval(spawner); finishMini(); }, 14000);
}

function playReaktion() {
  const container = $('#mini-container');
  container.innerHTML = `<div style="font-size:1.2rem;margin-bottom:20px">Warte auf das Signal…</div>
    <button class="mash-btn" id="react-btn" style="opacity:0.3">⏳</button>`;
  const btn = $('#react-btn');
  let ready = false, startTime = 0;
  const delay = 2000 + Math.random() * 6000;
  setTimeout(() => {
    ready = true; startTime = Date.now();
    btn.style.opacity = '1'; btn.textContent = 'JETZT!';
    btn.style.background = 'linear-gradient(135deg, #4ade80, #22c55e)';
  }, delay);
  btn.onclick = () => {
    if (!ready) { miniScore = 0; btn.textContent = 'ZU FRÜH!'; finishMini(); return; }
    miniScore = Math.max(0, 200 - (Date.now() - startTime) / 4);
    finishMini();
  };
  setTimeout(finishMini, 14000);
}

function playSequenz() {
  const container = $('#mini-container');
  const sequence = [];
  for (let i = 0; i < 5; i++) sequence.push(Math.floor(Math.random() * 4));
  const colors = ['#fbbf24', '#38bdf8', '#4ade80', '#f87171'];
  let step = 0, showing = true;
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
    target.style.transform = 'scale(1.15)'; target.style.boxShadow = '0 0 20px white';
    setTimeout(() => { target.style.transform = ''; target.style.boxShadow = ''; idx++; setTimeout(showNext, 350); }, 500);
  };
  setTimeout(showNext, 800);
  setTimeout(finishMini, 14000);
}

function playScrabble() {
  const letters = 'EEEEEEENNNNNRRRRRTTTTTDDAAAASSIIIIHHHGGLLOOMMBBCCFFKKPPWWVJYXQZÄÖÜß';
  myLetters = [];
  for (let i = 0; i < 7; i++) {
    myLetters.push(letters[Math.floor(Math.random() * letters.length)]);
  }

  const container = $('#mini-container');
  container.innerHTML = `
    <div style="margin-bottom:10px;font-size:0.95rem">Bilde das beste Wort aus diesen Buchstaben:</div>
    <div id="letter-rack" style="display:flex;gap:6px;justify-content:center;flex-wrap:wrap;margin-bottom:16px"></div>
    <input type="text" id="word-input" placeholder="Dein Wort..." maxlength="7" 
      style="width:100%;max-width:260px;padding:12px;font-size:1.2rem;text-align:center;border-radius:12px;border:2px solid var(--accent);background:#0f172a;color:white;font-weight:700;text-transform:uppercase" />
    <button class="btn primary" id="word-submit" style="margin-top:12px">Abschicken</button>
    <div class="mash-count" id="word-score" style="margin-top:10px">0</div>
  `;

  const rack = $('#letter-rack');
  myLetters.forEach(l => {
    const tile = document.createElement('div');
    tile.textContent = l;
    tile.style.cssText = 'width:36px;height:42px;background:#fbbf24;color:#1e293b;font-weight:900;font-size:1.2rem;display:flex;align-items:center;justify-content:center;border-radius:6px;box-shadow:0 2px 4px rgba(0,0,0,0.3)';
    rack.appendChild(tile);
  });

  const scoreWord = (word) => {
    word = word.toUpperCase().replace(/[^A-ZÄÖÜß]/g, '');
    const available = [...myLetters];
    for (const c of word) {
      const idx = available.indexOf(c);
      if (idx === -1) return 0;
      available.splice(idx, 1);
    }
    let score = 0;
    for (const c of word) score += LETTER_VALUES[c] || 1;
    if (word.length >= 5) score += 10;
    if (word.length >= 6) score += 15;
    if (word.length === 7) score += 25;
    return score;
  };

  $('#word-submit').onclick = () => {
    const word = $('#word-input').value.trim();
    miniScore = scoreWord(word);
    $('#word-score').textContent = miniScore + ' Punkte';
    sendProg();
    finishMini();
  };

  setTimeout(() => {
    if (miniScore === 0) {
      const word = $('#word-input').value.trim();
      miniScore = scoreWord(word);
    }
    finishMini();
  }, 22000);
}

function playAusreden() {
  const situations = [
    'Du wurdest mit einer Gummiente im Bett erwischt.',
    'Du hast versehentlich den Teich deines Nachbarn leergetrunken.',
    'Du hast auf der Hochzeit deines Freundes „Quak“ gesagt statt „Ja“.',
    'Du hast die ganze Nacht mit einer Ente telefoniert.',
    'Du bist nackt im Parkteich geschwommen und wurdest gefilmt.'
  ];
  const situation = situations[Math.floor(Math.random() * situations.length)];

  const container = $('#mini-container');
  container.innerHTML = `
    <div style="margin-bottom:12px;font-size:1rem;font-weight:700">Situation:</div>
    <div style="background:#0f172a;padding:14px;border-radius:12px;margin-bottom:16px;font-size:1.05rem">${situation}</div>
    <div style="margin-bottom:8px;font-size:0.9rem;color:var(--muted)">Deine schlechteste Ausrede:</div>
    <textarea id="excuse-input" placeholder="Tipp hier deine Ausrede..." style="width:100%;max-width:320px;height:80px;padding:12px;border-radius:12px;border:2px solid var(--accent);background:#0f172a;color:white;font-family:inherit;font-size:1rem;resize:none"></textarea>
    <button class="btn primary" id="excuse-submit" style="margin-top:12px">Abschicken</button>
  `;

  $('#excuse-submit').onclick = () => {
    const text = $('#excuse-input').value.trim();
    miniScore = Math.min(150, text.length * 2);
    sendProg();
    finishMini();
  };

  setTimeout(() => {
    if (miniScore === 0) {
      const text = $('#excuse-input').value.trim();
      miniScore = Math.min(150, text.length * 2);
    }
    finishMini();
  }, 20000);
}

function playFakten() {
  const statements = [
    { text: 'Der Penis einer argentinischen Ruderente ist länger als ihr Körper.', isFact: true },
    { text: 'Enten können unter Wasser nicht atmen.', isFact: true },
    { text: 'Eine Ente hat mehr Knochen als ein Mensch.', isFact: false },
    { text: 'Stockenten können bis zu 30 Jahre alt werden.', isFact: false },
    { text: 'Enten haben keine Zähne, aber sie haben Zungen mit kleinen Zähnchen.', isFact: true },
    { text: 'Alle Enten sind monogam.', isFact: false },
    { text: 'Enten können fliegen, während sie schlafen.', isFact: false },
    { text: 'Die Gummiente wurde 1928 patentiert.', isFact: true }
  ];
  const stmt = statements[Math.floor(Math.random() * statements.length)];

  const container = $('#mini-container');
  container.innerHTML = `
    <div style="margin-bottom:16px;font-size:1.1rem;font-weight:700;text-align:center">${stmt.text}</div>
    <div style="display:flex;gap:12px;justify-content:center">
      <button class="btn primary" id="btn-fact" style="flex:1;max-width:140px">FAKT</button>
      <button class="btn secondary" id="btn-bull" style="flex:1;max-width:140px">BULLSHIT</button>
    </div>
  `;

  let answered = false;
  const answer = (isFact) => {
    if (answered) return;
    answered = true;
    miniScore = (isFact === stmt.isFact) ? 100 : 20;
    sendProg();
    finishMini();
  };

  $('#btn-fact').onclick = () => answer(true);
  $('#btn-bull').onclick = () => answer(false);

  setTimeout(() => {
    if (!answered) {
      miniScore = 10;
      finishMini();
    }
  }, 12000);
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

// CSS shake + new board styles
const style = document.createElement('style');
style.textContent = `
  @keyframes shake {
    0%, 100% { transform: rotate(0deg); }
    20% { transform: rotate(-15deg) scale(1.1); }
    40% { transform: rotate(15deg) scale(1.1); }
    60% { transform: rotate(-10deg); }
    80% { transform: rotate(10deg); }
  }

  .board-path {
    position: relative;
    width: 100%;
    height: 420px;
    background: linear-gradient(180deg, #0c4a6e 0%, #164e63 40%, #1e3a2f 100%);
    border-radius: 20px;
    overflow: hidden;
    box-shadow: inset 0 0 40px rgba(0,0,0,0.4);
  }

  .board-path::before {
    content: '';
    position: absolute;
    inset: 0;
    background:
      radial-gradient(ellipse at 20% 30%, rgba(56,189,248,0.15) 0%, transparent 50%),
      radial-gradient(ellipse at 70% 60%, rgba(74,222,128,0.1) 0%, transparent 40%);
    pointer-events: none;
  }

  .path-field {
    position: absolute;
    width: 36px;
    height: 36px;
    margin-left: -18px;
    margin-top: -18px;
    background: #f8fafc;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 0.7rem;
    font-weight: 800;
    color: #1e293b;
    box-shadow: 0 2px 6px rgba(0,0,0,0.3);
    border: 2px solid #e2e8f0;
    z-index: 2;
  }

  .path-field.start {
    background: #4ade80;
    border-color: #22c55e;
    width: 42px;
    height: 42px;
    margin-left: -21px;
    margin-top: -21px;
  }

  .path-field.goal {
    background: linear-gradient(135deg, #fbbf24, #f59e0b);
    border-color: #d97706;
    width: 44px;
    height: 44px;
    margin-left: -22px;
    margin-top: -22px;
    font-size: 0.8rem;
  }

  .path-field.bonus { background: #bbf7d0; border-color: #4ade80; }
  .path-field.malus { background: #fecaca; border-color: #f87171; }
  .path-field.jump { background: #bae6fd; border-color: #38bdf8; }
  .path-field.klau { background: #fde68a; border-color: #fbbf24; }

  .field-num {
    pointer-events: none;
  }

  .players-on-path {
    position: absolute;
    bottom: -8px;
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    gap: 2px;
    z-index: 3;
  }
`;
document.head.appendChild(style);

show('lobby');

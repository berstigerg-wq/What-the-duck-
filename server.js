// DUCK PARTY – Server (Updated with new minis)
// Ablauf: Würfeln nacheinander → Minispiel gleichzeitig → Schätzfrage → Multiple Choice → nächste Runde

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const srv = http.createServer(app);
const io = new Server(srv, { cors: { origin: "*" } });

app.use(express.static(__dirname + '/public'));

const ROUNDS = 6;
const PATH = 30;
const MINIS = ['mash', 'fangen', 'reaktion', 'sequenz', 'scrabble', 'ausreden', 'fakten'];

const fieldType = (i) => {
  if (i === 29) return 'goal';
  if (i % 5 === 2) return 'bonus';
  if (i % 5 === 4) return 'malus';
  if (i % 7 === 3) return 'jump';
  if (i % 9 === 6) return 'klau';
  return 'leer';
};

const EVENTS = {
  bonus: [
    'Ein Erpel schenkt dir ein goldenes Ei und fragt nichts. Verdächtig, aber +25 Eier.',
    'Du findest Eier im Nest eines anderen. Eigentum ist Diebstahl: +25 Eier.'
  ],
  malus: [
    'Du zahlst die Runde. Alle trinken, du hast recht: −15 Eier.',
    'Ein Anwalt für Entenrecht schickt dir eine Rechnung: −15 Eier.'
  ],
  jump: [
    'Ein Känguru schubst dich zwei Felder vor. Frag nicht.',
    'Rutschpartie im Schaum: zwei Felder vor, Würde zurück.'
  ],
  klau: [
    'Du klaust einem Mitspieler Eier, während er schläft. Entenhausen nennt es Unternehmertum: +15 / −15'
  ]
};

const MC = [
  ['Warum haben Erpel einen Korkenzieher-Penis?', 'Evolutionäres Wettrüsten: Die Enten bauen Sackgassen ein', 'Aerodynamik', 'Zum Flaschenöffnen', 'Ist ein Internetgerücht'],
  ['Was ist der Unterschied zwischen einer Ente und einem Kapitalisten?', 'Die Ente taucht ab, wenn es ernst wird', 'Keiner, beide watscheln', 'Die Ente zahlt Steuern', 'Der Kapitalist legt Eier'],
  ['Was nennt man ein Date, bei dem beide nur quaken?', 'Kommunikationsproblem mit Happy End', 'Speed-Dating', 'Tinder', 'Ehe'],
  ['Gummiente + Badewanne + Single ist?', 'Ein Samstagabend', 'Ein Wellnessprogramm', 'Ein Bundesverdienstkreuz', 'Entenhausen'],
  ['Wer zahlt die Runde, wenn alle sagen "ich zahl die nächste"?', 'Niemand', 'Der Letzte', 'Der Wirt', 'Der Erpel'],
  ['Warum watscheln Enten?', 'Kurze Beine, breiter Körper, null Würde', 'Wegen der Schwerkraft', 'Wegen Bier', 'Mode'],
  ['Was bleibt vom Kapitalismus, wenn der Schaum sich setzt?', 'Pfand', 'Eine Rechnung', 'Ein Praktikum', 'Eine Ente'],
  ['Warum sind Kneipenwitze oft schmutzig?', 'Über saubere lacht keiner', 'Wegen der Gläser', 'Tradition', 'Wegen der Enten'],
  ['Was sagt eine Ente nach dem dritten Bier?', 'Quak, ich liebe euch alle', 'Hicks', 'Nichts, sie schwimmt', 'Ich muss los'],
  ['Wie nennt man eine Ente im Homeoffice?', 'Stockente', 'Pechvogel', 'Praktikant', 'Brathähnchen'],
  ['Was ist ein Entenmarsch bei der Hochzeit?', 'Alle watscheln hinterher, keiner weiß wohin', 'Ein Tanz', 'Ein Gesetz', 'Ein Hauptgericht'],
  ['Warum sind Enten beim Flirten im Vorteil?', 'Sie haben nichts zu verlieren außer Federn', 'Wegen der Flügel', 'Sie sind klein', 'Sie sind es nicht'],
  ['Was macht eine Ente, wenn sie einen schlechten Witz hört?', 'Sie quakt höflich und schwimmt weg', 'Sie legt ein Ei vor Schreck', 'Sie ruft den Tierschutz', 'Sie lacht trotzdem'],
  ['Warum gehen Enten nie in die Disco?', 'Weil sie schon den ganzen Tag watscheln', 'Wegen der lauten Musik', 'Sie haben keine Schuhe', 'Die Garderobe ist zu teuer']
];

const EST = [
  ['Wie lang ist der Penis einer argentinischen Ruderente (Rekord)?', 42.5, 'cm'],
  ['Wie viele Tage brütet eine Stockente?', 28, 'Tage'],
  ['Wie schnell fliegt eine Stockente maximal (ca.)?', 90, 'km/h'],
  ['Wie viel Liter Bier trinkt ein Deutscher im Jahr (ca.)?', 90, 'Liter'],
  ['In welchem Jahr wurde die Gummiente patentiert?', 1928, 'Jahr'],
  ['Wie viele Eier hat ein Stockenten-Gelege (ca.)?', 10, 'Eier'],
  ['Wie viele Federn hat eine durchschnittliche Stockente ungefähr?', 12000, 'Federn'],
  ['Wie alt kann eine Stockente in freier Wildbahn werden (ca.)?', 10, 'Jahre']
];

const KLING = [
  'hat gewonnen. Der Kapitalismus ist stolz, du solltest es nicht sein.',
  'siegt. Nicht weil du gut bist, sondern weil die anderen noch schlechter waren. Das ist das Prinzip der Demokratie.',
  'ist Sieger. Du darfst jetzt die Runde zahlen, und den Erpel, der so komisch guckt, nach Hause bringen.',
  'gewinnt. Nach dem Sieg bleibt die Frage: Was macht eine Ente jetzt mit so viel Eiern?'
];

const rooms = {};
const makeCode = () => Math.random().toString(36).slice(2, 6).toUpperCase();
const shuffle = (a) => a.map(x => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);

const publicState = (r) => ({
  code: r.code,
  phase: r.phase,
  round: r.round,
  turn: r.turn,
  host: r.host,
  game: r.game,
  players: r.players.map(p => ({
    id: p.id,
    name: p.name,
    duck: p.duck,
    pos: p.pos,
    score: p.score
  }))
});

const push = (r) => io.to(r.code).emit('state', publicState(r));
const getPlayer = (r, id) => r.players.find(p => p.id === id);
const allAnswered = (r) => r.players.every(p => r.res[p.id] !== undefined);

function nextTurn(r) {
  r.turn++;
  if (r.turn >= r.players.length) {
    return startMini(r);
  }
  r.phase = 'board';
  push(r);
}

function startMini(r) {
  r.phase = 'mini';
  r.game = MINIS[Math.floor(Math.random() * MINIS.length)];
  r.res = {};
  push(r);
  setTimeout(() => endMini(r, r.round), 16000);
}

function endMini(r, rd) {
  if (r.phase !== 'mini' || r.round !== rd) return;
  r.phase = 'miniEnd';
  const rank = Object.entries(r.res).sort((a, b) => b[1] - a[1]);
  rank.forEach(([id], i) => {
    const p = getPlayer(r, id);
    if (p) p.score += Math.max(10, 50 - i * 8);
  });
  io.to(r.code).emit('miniRes', rank.map(([id, s]) => ({ id, s })));
  push(r);
  setTimeout(() => startEstimate(r), 3500);
}

// === NEU: Erst Schätzfrage ===
function startEstimate(r) {
  r.phase = 'estimate';
  r.res = {};
  const q = EST[Math.floor(Math.random() * EST.length)];
  r.ans = q[1];
  r.unit = q[2];
  r.questionText = q[0];
  io.to(r.code).emit('question', { type: 'estimate', q: q[0], unit: q[2], t: 18 });
  push(r);
  setTimeout(() => endEstimate(r, r.round), 18500);
}

function endEstimate(r, rd) {
  if (r.phase !== 'estimate' || r.round !== rd) return;
  r.phase = 'estimateEnd';

  const ranked = Object.entries(r.res)
    .map(([id, data]) => ({
      id,
      name: getPlayer(r, id)?.name || '?',
      duck: getPlayer(r, id)?.duck || '🦆',
      value: data.v,
      diff: Math.abs(data.v - r.ans)
    }))
    .sort((a, b) => a.diff - b.diff);

  ranked.forEach((entry, i) => {
    const p = getPlayer(r, entry.id);
    if (p) p.score += Math.max(10, 50 - i * 12);
  });

  io.to(r.code).emit('reveal', {
    type: 'estimate',
    correct: r.ans,
    unit: r.unit,
    question: r.questionText,
    ranking: ranked
  });

  push(r);
  setTimeout(() => startMultiple(r), 6000);
}

// === Dann Multiple Choice ===
function startMultiple(r) {
  r.phase = 'multiple';
  r.res = {};
  const [t, ...a] = MC[Math.floor(Math.random() * MC.length)];
  const answers = shuffle(a);
  r.ans = answers.indexOf(a[0]);
  r.correctText = a[0];
  r.questionText = t;
  r.allAnswers = answers;

  io.to(r.code).emit('question', {
    type: 'multiple',
    q: t,
    a: answers,
    t: 14
  });
  push(r);
  setTimeout(() => endMultiple(r, r.round), 14500);
}

function endMultiple(r, rd) {
  if (r.phase !== 'multiple' || r.round !== rd) return;
  r.phase = 'multipleEnd';

  const votes = r.allAnswers.map((text, idx) => ({
    text,
    correct: idx === r.ans,
    voters: []
  }));

  Object.entries(r.res).forEach(([id, data]) => {
    const p = getPlayer(r, id);
    if (p && data.a !== undefined && votes[data.a]) {
      votes[data.a].voters.push({ name: p.name, duck: p.duck });
      if (data.a === r.ans) {
        p.score += Math.round(30 + (data.left || 0) * 3);
      } else {
        p.score = Math.max(0, p.score - 10);
      }
    }
  });

  io.to(r.code).emit('reveal', {
    type: 'multiple',
    correctIndex: r.ans,
    correctText: r.correctText,
    question: r.questionText,
    votes
  });

  push(r);
  r.round++;

  setTimeout(() => {
    if (r.round >= ROUNDS || r.players.some(p => p.pos >= PATH - 1)) {
      r.phase = 'end';
      push(r);
      const w = [...r.players].sort((a, b) => b.score - a.score)[0];
      return io.to(r.code).emit('winner', {
        name: w.name,
        text: KLING[Math.floor(Math.random() * KLING.length)]
      });
    }
    r.phase = 'board';
    r.turn = 0;
    push(r);
  }, 7000);
}

io.on('connection', (s) => {
  let r = null;

  const join = (c, name, duck) => {
    const x = rooms[c];
    if (!x || x.phase !== 'lobby' || x.players.length >= 8) {
      return s.emit('err', 'Raum nicht verfügbar');
    }
    r = x;
    s.join(c);
    r.players.push({
      id: s.id,
      name: (name || 'Ente').slice(0, 14),
      duck,
      pos: 0,
      score: 0
    });
    push(r);
  };

  s.on('create', ({ name, duck }) => {
    const c = makeCode();
    rooms[c] = {
      code: c,
      phase: 'lobby',
      round: 0,
      turn: 0,
      host: s.id,
      players: [],
      res: {}
    };
    join(c, name, duck);
  });

  s.on('join', ({ code: c, name, duck }) => {
    join((c || '').toUpperCase(), name, duck);
  });

  s.on('duck', (d) => {
    const p = r && getPlayer(r, s.id);
    if (p) {
      p.duck = d;
      push(r);
    }
  });

  s.on('start', () => {
    if (r && r.host === s.id && r.players.length >= 2 && r.phase === 'lobby') {
      r.phase = 'board';
      push(r);
    }
  });

  s.on('roll', () => {
    if (!r || r.phase !== 'board' || r.players[r.turn].id !== s.id) return;
    r.phase = 'moving';
    const p = r.players[r.turn];
    const n = 1 + Math.floor(Math.random() * 6);
    p.pos = Math.min(PATH - 1, p.pos + n);
    const t = fieldType(p.pos);
    let ev = null;

    if (t === 'bonus') {
      p.score += 25;
      ev = EVENTS.bonus;
    } else if (t === 'malus') {
      p.score = Math.max(0, p.score - 15);
      ev = EVENTS.malus;
    } else if (t === 'jump') {
      p.pos = Math.min(PATH - 1, p.pos + 2);
      ev = EVENTS.jump;
    } else if (t === 'klau') {
      const others = r.players.filter(x => x !== p);
      if (others.length) {
        const v = others[Math.floor(Math.random() * others.length)];
        const g = Math.min(15, v.score);
        v.score -= g;
        p.score += g;
        ev = EVENTS.klau;
      }
    }

    io.to(r.code).emit('dice', {
      id: p.id,
      name: p.name,
      n,
      ev: ev && { t, text: ev[Math.floor(Math.random() * ev.length)] }
    });
    push(r);

    setTimeout(() => nextTurn(r), 1400 + n * 280 + (ev ? 2200 : 0));
  });

  s.on('prog', (v) => {
    if (r && r.phase === 'mini') {
      s.to(r.code).emit('prog', { id: s.id, v });
    }
  });

  s.on('mini', (v) => {
    if (!r || r.phase !== 'mini' || r.res[s.id] !== undefined) return;
    r.res[s.id] = Math.max(0, Math.min(200, +v || 0));
    if (allAnswered(r)) endMini(r, r.round);
  });

  s.on('answer', (a) => {
    if (!r || (r.phase !== 'estimate' && r.phase !== 'multiple') || r.res[s.id]) return;
    if (r.phase === 'estimate') {
      r.res[s.id] = { v: +a.v || 0 };
    } else {
      r.res[s.id] = { a: a.a, left: Math.max(0, Math.min(14, +a.left || 0)) };
    }
    if (allAnswered(r)) {
      if (r.phase === 'estimate') endEstimate(r, r.round);
      else endMultiple(r, r.round);
    }
  });

  s.on('disconnect', () => {
    if (!r) return;
    const i = r.players.findIndex(p => p.id === s.id);
    if (i < 0) return;
    r.players.splice(i, 1);
    if (!r.players.length) {
      delete rooms[r.code];
      return;
    }
    if (r.host === s.id) r.host = r.players[0].id;
    if (i < r.turn) r.turn--;
    r.turn = Math.min(r.turn, r.players.length - 1);
    push(r);
  });
});

const PORT = process.env.PORT || 3000;
srv.listen(PORT, () => {
  console.log(`Duck Party läuft auf Port ${PORT}`);
});

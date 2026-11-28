import { makeLineup, faceSVG, rng } from './faces.js';
import { connect } from './net.js';
import qrcode from 'qrcode-generator';

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const Q = new URLSearchParams(location.search);
const DEBUG = Q.get('debug') === '1';
const COLS = ['#c0392b', '#1f7a4d', '#c98a12', '#2f5fa7', '#8e44ad', '#d35400', '#16808a', '#7a5230'];
const GLIMPSE = 6000, FIRST_CLUE = 25000, CLUE_WIN = 20000, REVEAL = 9000, CLUE_GAP = 4000;
const BANNED = ['left', 'right', 'top', 'bottom', 'middle', 'center', 'centre', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'last', 'row', 'column', 'corner', 'number', 'one', 'two', 'three', 'four', 'five', 'six', 'upper', 'lower'];

let net = null, me = null, isHost = false, S = null, code = null, deadline = 0, secret = null, sel = null;
let clueErr = '', lastClueLocal = 0, view = 'home', myPerm = null, permRound = -1, toastT = 0, lastHostSeen = 0, practice = null;
const logs = [];
const log = (dir, who, d) => { if (!DEBUG) return; logs.unshift(`${new Date().toISOString().slice(11, 19)} ${dir} ${String(who).slice(0, 6)} ${JSON.stringify(d).slice(0, 140)}`); logs.length = 60; const el = $('#dbg pre'); if (el) el.textContent = logs.join('\n'); };

export function checkClue(t) {
  const c = t.trim().replace(/\s+/g, ' ');
  if (!c) return 'Type a clue first.';
  if (c.length > 32) return 'Keep it under 32 characters.';
  if (c.split(' ').length > 3) return 'Max 3 words per clue.';
  if (/\d/.test(c)) return 'No numbers allowed.';
  const bad = c.toLowerCase().split(/[^a-z]+/).find(w => BANNED.includes(w));
  if (bad) return `"${bad}" is a position word. Describe the face instead.`;
  return null;
}
function toast(m) { const el = $('#toast'); el.textContent = m; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 3200); }
function shuffle(a, r = Math.random) { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const nameOf = id => S?.players[id]?.name || 'Someone';

/* ---------------- HOST ---------------- */
const H = {
  init() { S = { host: me, phase: 'lobby', players: {}, order: [], round: 0, rounds: 0, perPlayer: 1, witness: null, faces: [], clues: [], picks: {}, reveal: null, lastClue: 0, ver: 0 }; },
  push(target) {
    S.ver++;
    const out = { t: 'state', s: S, remain: Math.max(0, deadline - Date.now()) };
    if (target) net.send(out, target); else net.send(out);
    render();
  },
  join(id, name) {
    name = String(name || 'Player').slice(0, 16).trim() || 'Player';
    if (!S.players[id]) {
      if (Object.keys(S.players).length >= 8) return;
      const used = Object.values(S.players).map(p => p.col);
      S.players[id] = { name, score: 0, col: COLS.find(c => !used.includes(c)) || COLS[0] };
      if (S.phase !== 'lobby' && S.phase !== 'end') S.order.push(id);
    } else S.players[id].name = name;
    H.push();
    if (S.witness === id && secret && S.phase !== 'reveal') net.send({ t: 'secret', thief: secret.thief, round: S.round }, id);
  },
  leave(id) {
    if (!S.players[id]) return;
    delete S.players[id]; S.order = S.order.filter(x => x !== id); delete S.picks[id];
    if (S.phase !== 'lobby' && S.phase !== 'end') {
      if (Object.keys(S.players).length < 2) { S.phase = 'end'; toast('Not enough players left.'); }
      else if (S.witness === id && (S.phase === 'glimpse' || S.phase === 'clues')) { toast('The witness left. Next round!'); S.rounds = Math.max(S.round + 1, S.rounds - 1); return H.nextRound(); }
      else if (S.phase === 'clues' && S.clues.length && S.order.filter(x => x !== S.witness).every(x => S.picks[x])) return H.doReveal();
    }
    H.push();
  },
  start() {
    const ids = Object.keys(S.players);
    if (ids.length < 2) return toast('Need at least 2 players. Share the invite link!');
    ids.forEach(i => S.players[i].score = 0);
    S.order = shuffle(ids); S.round = -1; S.rounds = S.order.length * S.perPlayer;
    H.nextRound();
  },
  nextRound() {
    S.round++;
    if (S.round >= S.rounds || S.order.length < 2) { S.phase = 'end'; S.reveal = null; deadline = 0; return H.push(); }
    S.witness = S.order[S.round % S.order.length];
    const seed = (Math.random() * 2 ** 31) | 0;
    const lineup = makeLineup(seed);
    const perm = shuffle([0, 1, 2, 3, 4, 5]);
    S.faces = perm.map(i => lineup[i]);
    secret = { thief: perm.indexOf(0), round: S.round };
    S.clues = []; S.picks = {}; S.reveal = null; S.phase = 'glimpse'; S.lastClue = 0;
    deadline = Date.now() + GLIMPSE;
    if (S.witness === me) onSecret({ thief: secret.thief, round: S.round });
    else net.send({ t: 'secret', thief: secret.thief, round: S.round }, S.witness);
    H.push();
  },
  clue(id, text, round) {
    if (S.phase !== 'clues' || id !== S.witness || round !== S.round || S.clues.length >= 3) return;
    if (checkClue(String(text))) return;
    if (Date.now() - S.lastClue < CLUE_GAP - 300) return;
    S.clues.push(String(text).trim().replace(/\s+/g, ' ')); S.lastClue = Date.now();
    deadline = Date.now() + CLUE_WIN;
    H.push();
  },
  pick(id, face, round) {
    if (S.phase !== 'clues' || id === S.witness || round !== S.round || !S.players[id] || S.picks[id] || !S.clues.length) return;
    if (!(face >= 0 && face < 6)) return;
    S.picks[id] = { n: S.clues.length, f: face };
    // hide choices from everyone until reveal
    const detectives = S.order.filter(x => x !== S.witness && S.players[x]);
    if (detectives.every(x => S.picks[x])) return H.doReveal();
    H.push();
  },
  doReveal() {
    const gains = {}; let right = 0;
    for (const [id, p] of Object.entries(S.picks)) { if (p.f === secret.thief) { gains[id] = 4 - p.n; right++; } else gains[id] = 0; }
    if (S.players[S.witness]) gains[S.witness] = right;
    for (const [id, g] of Object.entries(gains)) if (S.players[id]) S.players[id].score += g;
    S.reveal = { thief: secret.thief, choices: Object.fromEntries(Object.entries(S.picks).map(([k, v]) => [k, v.f])), gains };
    S.phase = 'reveal'; deadline = Date.now() + REVEAL; H.push();
  },
  tick() {
    if (!S || !deadline || Date.now() < deadline) return;
    if (S.phase === 'glimpse') { S.phase = 'clues'; deadline = Date.now() + FIRST_CLUE; H.push(); }
    else if (S.phase === 'clues') {
      if (S.clues.length >= 3) H.doReveal();
      else { S.clues.push('— silence —'); S.lastClue = Date.now(); deadline = Date.now() + CLUE_WIN; H.push(); }
    } else if (S.phase === 'reveal') H.nextRound();
  },
  again() { S.phase = 'lobby'; S.reveal = null; S.round = 0; Object.values(S.players).forEach(p => p.score = 0); deadline = 0; H.push(); },
};
// Host strips pick choices before sending
const _push = H.push;
H.push = target => {
  const real = S.picks;
  S.picks = Object.fromEntries(Object.entries(real).map(([k, v]) => [k, S.phase === 'reveal' ? v : { n: v.n, f: -1 }]));
  const pub = JSON.parse(JSON.stringify(S)); S.picks = real;
  const keep = S; S = pub; S.ver = keep.ver; _push.call(H, target); keep.ver = S.ver; S = keep;
};

function act(msg) { // route my own action
  if (isHost) handle(msg, me); else net.send(msg, S?.host);
}
function handle(d, from) {
  if (!d || typeof d !== 'object') return;
  if (isHost) {
    if (d.t === 'join') H.join(from, d.name);
    else if (d.t === 'clue') H.clue(from, d.text, d.round);
    else if (d.t === 'pick') H.pick(from, d.face, d.round);
    return;
  }
  if (d.t === 'state') {
    if (S && S.host && S.host !== from && net.peers().includes(S.host)) return; // ignore rival hosts
    if (!d.s || d.s.host !== from) return;
    if (S && S.host === from && d.s.ver < S.ver && d.s.ver > 2) return;
    S = d.s; lastHostSeen = Date.now(); deadline = Date.now() + (d.remain || 0);
    if (S.phase === 'reveal' && secret) secret = null;
    if (view === 'connecting' || view === 'home' || view === 'hostgone') view = 'room';
    render();
  } else if (d.t === 'secret' && from === S?.host) onSecret(d);
}
function onSecret(d) { secret = { thief: d.thief, round: d.round }; render(); }

/* ---------------- CONNECT ---------------- */
async function enterRoom(c, host) {
  code = c; isHost = host; view = 'connecting'; render();
  try { sessionStorage.setItem('lineup-host-' + c, host ? '1' : ''); } catch { }
  const u = new URL(location.href); u.searchParams.set('room', c); history.replaceState(null, '', u);
  net = await connect(c, log); me = net.id;
  net.on('msg', handle);
  net.on('join', pid => { if (isHost) H.push(pid); else if (!S) sendJoin(); });
  net.on('leave', pid => { if (isHost) H.leave(pid); else if (S && pid === S.host) { view = 'hostgone'; render(); } });
  net.on('err', e => { log('err', '-', e.code); if (e.code === 'peer-connect-failed') toast('A player could not connect directly. Try switching Wi-Fi ↔ mobile data.'); if (e.code === 'room-full') toast('This room is full (8 players).'); });
  if (isHost) { H.init(); H.join(me, myName()); view = 'room'; setInterval(() => { H.tick(); }, 200); setInterval(() => net.peers().length && H.push(), 3000); }
  else { sendJoin(); setInterval(() => { if (!S || !S.players[me]) sendJoin(); }, 2500); }
  render();
}
const myName = () => { try { return localStorage.getItem('lineup-name') || ''; } catch { return ''; } };
function sendJoin() { net && net.send({ t: 'join', name: myName() || 'Player' }); }
document.addEventListener('visibilitychange', () => { if (!document.hidden && net && !isHost) sendJoin(); });

/* ---------------- PRACTICE (solo) ---------------- */
function startPractice() {
  const seed = (Math.random() * 2 ** 31) | 0, lineup = makeLineup(seed), perm = shuffle([0, 1, 2, 3, 4, 5]);
  practice = { faces: perm.map(i => lineup[i]), thief: perm.indexOf(0), phase: 'glimpse', streak: practice?.streak || 0, best: practice?.best || 0, picked: -1 };
  view = 'practice'; deadline = Date.now() + 4000; render();
  setTimeout(() => { if (practice && practice.phase === 'glimpse') { practice.phase = 'pick'; deadline = 0; render(); } }, 4000);
}

/* ---------------- RENDER ---------------- */
function faceCard(f, i, o = {}) {
  const cls = ['card', o.sel ? 'sel' : '', o.thief ? 'thief' : '', o.dim ? 'dim' : '', o.wrong ? 'wrong' : ''].join(' ');
  const who = (o.who || []).map(id => `<i style="background:${esc(S.players[id]?.col)}" title="${esc(nameOf(id))}">${esc(nameOf(id)[0])}</i>`).join('');
  return `<button class="${cls}" data-face="${i}" ${o.disabled ? 'disabled' : ''} aria-label="Suspect">${faceSVG(f)}${o.thief ? '<b class="stamp">Thief</b>' : ''}<span class="who">${who}</span></button>`;
}
function lineupHTML(faces, perm, opts) { return `<div class="wall"><div class="grid">${perm.map(i => faceCard(faces[i], i, opts(i))).join('')}</div></div>`; }
function playersHTML() {
  const ids = Object.keys(S.players).sort((a, b) => S.players[b].score - S.players[a].score);
  return `<ul class="players">${ids.map(id => {
    const p = S.players[id], g = S.reveal?.gains?.[id];
    const st = S.phase === 'clues' ? (id === S.witness ? 'witness' : S.picks[id] ? 'locked in' : 'thinking…') : id === S.host ? 'host' : '';
    return `<li><i style="background:${esc(p.col)}">${esc(p.name[0])}</i><span class="nm">${esc(p.name)}${id === me ? ' (you)' : ''}<small>${esc(st)}</small></span><b>${p.score}${g ? `<em>+${g}</em>` : ''}</b></li>`;
  }).join('')}</ul>`;
}
function timerHTML(total) { return `<div class="timer" data-total="${total}"><div class="bar"></div><span class="secs"></span></div>`; }

function render() {
  const app = $('#app');
  const inp = $('#clue'); const keep = inp ? { v: inp.value, f: document.activeElement === inp } : null;
  app.innerHTML = screens[view] ? screens[view]() : '';
  const ni = $('#clue'); if (ni && keep) { ni.value = keep.v; if (keep.f) ni.focus(); }
  const dbg = $('#dbg'); dbg.hidden = !DEBUG; if (DEBUG) dbg.querySelector('pre').textContent = logs.join('\n');
}

const screens = {
  home() {
    const lu = makeLineup(20261128).slice(0, 3);
    return `<section class="hero band">
  <div class="hero-txt">
    <h1>Someone stole the Onam payasam.</h1>
    <p class="lead">One witness saw the thief for six seconds. Everyone else must pick that face out of a lineup of look-alikes, using only the witness's three-word clues.</p>
    <label class="fld"><span>Your name</span><input id="name" maxlength="16" autocomplete="nickname" placeholder="e.g. Ammu" value="${esc(myName())}"></label>
    <div class="row"><button class="btn gold" id="create">Create a room</button><button class="btn ghost" id="solo">Practise solo</button></div>
    <div class="row join"><input id="code" maxlength="6" placeholder="Room code" autocapitalize="characters" aria-label="Room code"><button class="btn green" id="join">Join</button></div>
  </div>
  <div class="hero-pic" aria-hidden="true"><div class="wall mini"><div class="grid g3">${lu.map(f => `<div class="card">${faceSVG(f)}</div>`).join('')}</div></div><div class="tape">Police lineup · Sadya hall, Ernakulam</div></div>
</section>
<section class="band how"><h2>How to play</h2><ol class="steps">
  <li><h3>Glimpse</h3><p>Each round one player is the <b>Witness</b>. Only they see the thief's face, for 6 seconds.</p></li>
  <li><h3>Describe</h3><p>Everyone sees 6 similar faces, shuffled differently on each screen. The Witness sends up to 3 clues of <b>3 words max</b>. No numbers or positions like “left”.</p></li>
  <li><h3>Identify</h3><p>Detectives lock in one pick. After clue 1 = <b>3 pts</b>, clue 2 = <b>2</b>, clue 3 = <b>1</b>. The Witness gets <b>1 pt</b> per detective who's right.</p></li>
</ol><p class="fine">2–8 players on any phone or laptop, anywhere. Everyone takes one turn as Witness; the highest score wins. Faces are computer-generated people who don't exist.</p></section>`;
  },
  connecting() {
    return `<section class="band center"><div class="spin"></div><h2>Connecting to room ${esc(code)}…</h2><p>Finding the other players over the internet. This usually takes 3–10 seconds.</p><p class="fine">Stuck? Make sure the host still has the game open, then check the code. School or office Wi-Fi sometimes blocks direct connections, so try mobile data.</p><button class="btn ghost" id="home">Back</button></section>`;
  },
  hostgone() { return `<section class="band center"><h2>The host left the game.</h2><p>The room lives in the host's browser, so the game can't continue without them.</p><button class="btn gold" id="newroom">Start a new room</button></section>`; },
  practice() {
    const P = practice;
    if (P.phase === 'glimpse') return `<section class="band center"><p class="kicker">Practise · memorise this face</p>${timerHTML(4000)}<div class="solo">${faceSVG(P.faces[P.thief])}</div></section>`;
    const perm = [0, 1, 2, 3, 4, 5];
    const done = P.picked >= 0;
    return `<section class="band"><div class="bar-top"><p class="kicker">Practise · which one was it?</p><span class="pill">Streak ${P.streak} · best ${P.best}</span></div>
      ${lineupHTML(P.faces, perm, i => ({ thief: done && i === P.thief, wrong: done && i === P.picked && i !== P.thief, dim: done && i !== P.thief && i !== P.picked, disabled: done }))}
      <div class="row center">${done ? `<p class="result">${P.picked === P.thief ? 'Correct! Sharp eyes.' : 'Not quite. The gold-stamped face was the thief.'}</p><button class="btn gold" id="again-solo">Next face</button>` : ''}<button class="btn ghost" id="home">Home</button></div></section>`;
  },
  room() {
    if (!S) return screens.connecting();
    const ph = S.phase;
    if (ph === 'lobby') return lobby();
    if (ph === 'end') return endScreen();
    if (permRound !== S.round + ':' + S.witness) { permRound = S.round + ':' + S.witness; myPerm = shuffle([0, 1, 2, 3, 4, 5]); sel = null; clueErr = ''; }
    const iAmW = S.witness === me;
    const sec = secret && secret.round === S.round ? secret : null;
    const head = `<div class="bar-top"><p class="kicker">Round ${S.round + 1} of ${S.rounds} · ${iAmW ? 'You are the <b>Witness</b>' : `Witness: <b>${esc(nameOf(S.witness))}</b>`}</p>${ph !== 'reveal' ? timerHTML(ph === 'glimpse' ? GLIMPSE : S.clues.length ? CLUE_WIN : FIRST_CLUE) : ''}</div>`;
    let main = '';
    if (ph === 'glimpse') {
      main = iAmW && sec ? `<div class="glimpse"><p class="big">Memorise this face!</p><div class="solo">${faceSVG(S.faces[sec.thief])}</div></div>`
        : iAmW ? `<div class="glimpse"><p class="big">Loading the thief's face…</p></div>`
          : `<div class="glimpse"><div class="solo veil">${faceSVG(S.faces[0])}</div><p class="big">${esc(nameOf(S.witness))} is peeking at the thief…</p><p>Get ready to read their clues.</p></div>`;
    } else {
      const rv = S.reveal;
      const myPick = S.picks[me];
      main = lineupHTML(S.faces, myPerm, i => {
        const who = rv ? Object.entries(rv.choices).filter(([, f]) => f === i).map(([id]) => id) : [];
        return { sel: !rv && sel === i, thief: rv && i === rv.thief, wrong: rv && who.length && i !== rv.thief, who, disabled: rv || iAmW || myPick || !S.clues.length };
      });
    }
    const clues = `<div class="clues"><h3>Witness's clues</h3>${S.clues.length ? `<ol>${S.clues.map((c, i) => `<li><span>${i + 1}</span>${esc(c)}</li>`).join('')}</ol>` : `<p class="fine">${ph === 'glimpse' ? 'Clues appear after the glimpse.' : 'Waiting for the first clue…'}</p>`}</div>`;
    let ctrl = '';
    if (ph === 'clues' && iAmW) {
      ctrl = S.clues.length < 3 ? `<form id="clueform" class="clueform"><label for="clue">Clue ${S.clues.length + 1} of 3 · max 3 words</label><div class="row"><input id="clue" maxlength="32" autocomplete="off" placeholder="e.g. thick eyebrows, glasses"><button class="btn gold">Send</button></div><p id="clueerr" class="err" role="alert">${esc(clueErr)}</p></form>`
        : `<p class="note">All clues sent. Waiting for the detectives…</p>`;
    } else if (ph === 'clues') {
      ctrl = S.picks[me] ? `<p class="note">Locked in after clue ${S.picks[me].n}. Fingers crossed!</p>`
        : !S.clues.length ? `<p class="note">Wait for clue 1, then tap a face.</p>`
          : sel != null ? `<button class="btn gold wide" id="lock">Lock in this suspect (${4 - S.clues.length} pts)</button>` : `<p class="note">Tap the face you think is the thief. Picking now is worth <b>${4 - S.clues.length} pts</b>.</p>`;
    } else if (ph === 'reveal') {
      const r = S.reveal, right = Object.entries(r.choices).filter(([, f]) => f === r.thief).length;
      const mine = r.gains[me];
      ctrl = `<p class="result">${right ? `${right} detective${right > 1 ? 's' : ''} caught the thief!` : 'The thief got away with the payasam!'}${mine != null ? ` You scored <b>+${mine}</b>.` : ''}</p><p class="fine">Next round starting…</p>`;
    }
    return `<section class="band game">${head}<div class="stage"><div class="main">${main}</div><aside>${clues}${ctrl}${playersHTML()}</aside></div></section>`;
  },
};
function lobby() {
  const link = inviteLink(), n = Object.keys(S.players).length;
  const qr = qrcode(0, 'M'); qr.addData(link); qr.make();
  return `<section class="band lobby"><div class="lob-l"><p class="kicker">Room code</p><p class="code">${esc(code)}</p>
  <p>Send this link to friends on any device. They can join from anywhere.</p>
  <div class="row"><input readonly id="link" value="${esc(link)}" aria-label="Invite link"><button class="btn green" id="copy">Copy link</button></div>
  <div class="row"><div class="qr" aria-label="QR code for invite link">${qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true })}</div><button class="btn ghost" id="home">Leave room</button></div></div>
  <div class="lob-r"><h3>Players (${n}/8)</h3>${playersHTML()}
  ${isHost ? `<label class="fld"><span>Turns as Witness each</span><select id="per"><option value="1" ${S.perPlayer === 1 ? 'selected' : ''}>1 (quick)</option><option value="2" ${S.perPlayer === 2 ? 'selected' : ''}>2 (longer)</option></select></label>
  <button class="btn gold wide" id="start" ${n < 2 ? 'disabled' : ''}>${n < 2 ? 'Waiting for a 2nd player…' : `Start game with ${n} players`}</button>` : `<p class="note">Waiting for ${esc(nameOf(S.host))} to start the game…</p>`}</div></section>`;
}
function endScreen() {
  const ids = Object.keys(S.players).sort((a, b) => S.players[b].score - S.players[a].score);
  const top = ids[0];
  return `<section class="band center end"><p class="kicker">Case closed</p><h2>${top ? `${esc(nameOf(top))} is the sharpest detective in Kerala!` : 'Game over'}</h2>
  <ol class="podium">${ids.map((id, i) => `<li class="p${i}"><i style="background:${esc(S.players[id].col)}">${esc(nameOf(id)[0])}</i><span>${esc(nameOf(id))}</span><b>${S.players[id].score} pts</b></li>`).join('')}</ol>
  ${isHost ? '<button class="btn gold" id="again">Play again</button>' : '<p class="note">The host can start another game.</p>'}</section>`;
}
const inviteLink = () => { const u = new URL(location.origin + location.pathname); u.searchParams.set('room', code); if (Q.get('net') === 'local') u.searchParams.set('net', 'local'); return u.toString(); };

/* ---------------- EVENTS ---------------- */
document.addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  const id = t.id;
  const saveName = () => { const v = ($('#name')?.value || '').trim().slice(0, 16); if (!v) { toast('Enter your name first.'); $('#name')?.focus(); return false; } try { localStorage.setItem('lineup-name', v); } catch { } return true; };
  if (id === 'create') { if (!saveName()) return; const c = Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join(''); enterRoom(c, true); }
  else if (id === 'join') { if (!saveName()) return; const c = ($('#code').value || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); if (c.length < 4) return toast('Enter the room code from the host.'); enterRoom(c, false); }
  else if (id === 'solo') startPractice();
  else if (id === 'again-solo') startPractice();
  else if (id === 'home' || id === 'newroom') { location.href = location.pathname + (Q.get('net') === 'local' ? '?net=local' : ''); }
  else if (id === 'copy') { const l = inviteLink(); (navigator.clipboard?.writeText(l) || Promise.reject()).then(() => toast('Invite link copied!'), () => { $('#link').select(); toast('Select and copy the link.'); }); }
  else if (id === 'start') { if (isHost) { S.perPlayer = +($('#per')?.value || 1); H.start(); } }
  else if (id === 'again') { if (isHost) H.again(); }
  else if (id === 'lock') { if (sel != null) { act({ t: 'pick', face: sel, round: S.round }); } }
  else if (t.dataset.face != null) {
    const i = +t.dataset.face;
    if (view === 'practice') { if (practice.phase === 'pick' && practice.picked < 0) { practice.picked = i; if (i === practice.thief) { practice.streak++; practice.best = Math.max(practice.best, practice.streak); } else practice.streak = 0; render(); } return; }
    if (S?.phase === 'clues' && S.witness !== me && !S.picks[me] && S.clues.length) { sel = i; render(); }
  }
});
document.addEventListener('submit', e => {
  if (e.target.id !== 'clueform') return; e.preventDefault();
  const inp = $('#clue'), v = inp.value, err = checkClue(v);
  if (err) { clueErr = err; $('#clueerr').textContent = err; return; }
  if (Date.now() - lastClueLocal < CLUE_GAP) { clueErr = 'Give detectives a few seconds before the next clue.'; $('#clueerr').textContent = clueErr; return; }
  lastClueLocal = Date.now(); clueErr = ''; inp.value = ''; act({ t: 'clue', text: v, round: S.round });
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'code') $('#join').click(); if (e.key === 'Enter' && e.target.id === 'name') $('#create').click(); });

/* ---------------- TIMER LOOP ---------------- */
function frame() {
  const el = $('.timer');
  if (el && deadline) {
    const total = +el.dataset.total, left = Math.max(0, deadline - Date.now());
    el.querySelector('.bar').style.width = Math.min(100, (left / total) * 100) + '%';
    el.querySelector('.secs').textContent = Math.ceil(left / 1000) + 's';
    el.classList.toggle('low', left < 5000);
  }
  if (!isHost && S && view === 'room' && Date.now() - lastHostSeen > 12000 && S.host) { const b = $('#stale'); if (!b) toast('Waiting for the host… (connection is slow)'); lastHostSeen = Date.now(); }
  requestAnimationFrame(frame);
}

/* ---------------- BOOT ---------------- */
{
  const rc = (Q.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  let wasHost = false; try { wasHost = sessionStorage.getItem('lineup-host-' + rc) === '1'; } catch { }
  if (rc && myName()) enterRoom(rc, wasHost);
  else { render(); if (rc) { const c = $('#code'); if (c) c.value = rc; $('#name')?.focus(); } }
  requestAnimationFrame(frame);
  window.__lineup = { get S() { return S; }, get me() { return me; }, get secret() { return secret; }, get isHost() { return isHost; }, checkClue };
}

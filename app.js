{
const $ = id => document.getElementById(id);
const FCOL = ['var(--f0)','var(--f1)','var(--f2)','var(--f3)','var(--f4)'];
const FHEX = ['#c9cfe8','#6b7dff','#4fc1c6','#f7b733','#e8452c'];
let holdUntil = 0;
const status = (s, hold = 2500) => { $('status').textContent = s; holdUntil = performance.now() + hold; };

/* ---------- Dizionario ---------- */
let nWords = 0;
const DICT_URL = 'https://cdn.jsdelivr.net/gh/hermitdave/FrequencyWords@master/content/2018/it/it_50k.txt';
async function loadDict() {
  status('Carico il dizionario…', 60000);
  const txt = await (await fetch(DICT_URL)).text();
  const ok = /^[a-zàèéìíòóù]+$/, keep = new Set(['a','e','è','i','o']);
  const cnt = new Map();
  for (const line of txt.split('\n')) {
    const [w, c] = line.trim().split(' ');
    if (!w || !ok.test(w) || (w.length < 2 && !keep.has(w))) continue;
    cnt.set(w, (cnt.get(w) || 0) + +c);
  }
  // Se esiste la forma accentata (perché, più, città), quella senza accento confluisce lì.
  const plain = w => w.replace(/[àèéìíòóù]/g, ch => Decoder.base(ch));
  for (const [w, c] of [...cnt]) {
    if (w.length > 2 && /[àèéìíòóù]$/.test(w) && cnt.has(plain(w))) { cnt.set(w, c + cnt.get(plain(w))); cnt.delete(plain(w)); }
  }
  const top = [...cnt].sort((x, y) => y[1] - x[1]).slice(0, 30000);
  nWords = Decoder.load(top.map(([w, c]) => w + ':' + Math.round(Math.log10(c) * 10)).join(' '));
  status(`Dizionario pronto: ${nWords.toLocaleString('it')} parole.`);
}
const GEO_R = Decoder.P.sR, GEO_L = Decoder.P.sL;

/* ---------- Tastiera visiva ---------- */
const ROWS = ['qwertyuiop','asdfghjkl','zxcvbnm'];
$('kb').innerHTML = ROWS.map(r => '<div>' + [...r].map(c => {
  const f = Decoder.fingerOf(c); return `<span data-k="${c}" style="background:${FCOL[f.finger]}">${c}</span>`;
}).join('') + '</div>').join('');
function flash(hand, finger) {
  document.querySelectorAll('#kb span').forEach(s => {
    const f = Decoder.fingerOf(s.dataset.k);
    if (f.hand === hand && f.finger === finger) { s.classList.add('hit'); setTimeout(() => s.classList.remove('hit'), 180); }
  });
}

/* ---------- Testo e candidati ---------- */
let words = [], taps = [], lastAlt = null;
function render() {
  $('txt').textContent = words.join('');
  const c = taps.length ? Decoder.decode(taps, 6) : [];
  $('cur').textContent = c[0] ? c[0].w : (taps.length ? '…' : '');
  $('trail').innerHTML = taps.map(t => `<i style="background:${FCOL[t.finger]}" title="${t.hand}${t.finger}"></i>`).join('');
  const box = $('cands'); box.innerHTML = '';
  if (c.length) c.forEach(x => box.appendChild(chip(x.w, () => commit(x.w))));
  else if (lastAlt && lastAlt.length > 1) {
    const l = document.createElement('span'); l.className = 'lbl'; l.textContent = 'Correggi:'; box.appendChild(l);
    lastAlt.slice(1).forEach(w => box.appendChild(chip(w, () => replaceLast(w))));
  }
  return c;
}
function chip(w, fn) { const b = document.createElement('button'); b.textContent = w; b.onclick = fn; return b; }
function commit(w) {
  const c = Decoder.decode(taps, 6);
  if (!w) w = c[0] && c[0].w;
  if (!w) return;
  words.push(w + ' ');
  lastAlt = [w, ...c.map(x => x.w).filter(x => x !== w)].slice(0, 5);
  taps = []; render();
}
function replaceLast(w) {
  if (!words.length) return;
  const old = words.pop().trim();
  words.push(w + ' ');
  lastAlt = [w, ...lastAlt.filter(x => x !== w && x !== old), old].slice(0, 5);
  render();
}
function space() { if (taps.length) commit(); else render(); }
function back() { if (taps.length) taps.pop(); else { words.pop(); lastAlt = null; } render(); }
function addTap(o) { taps.push(o); flash(o.hand, o.finger); lastAlt = null; render(); }
$('bSpace').onclick = space; $('bBack').onclick = back;
$('bDot').onclick = () => { if (taps.length) commit(); if (words.length) words[words.length-1] = words[words.length-1].trimEnd() + '. '; render(); };
$('bClear').onclick = () => { words = []; taps = []; lastAlt = null; render(); };
$('bCopy').onclick = async () => {
  try { await navigator.clipboard.writeText(words.join('').trim()); status('Testo copiato.'); }
  catch (e) { status('Copia non riuscita: seleziona il testo a mano.'); }
};

/* ---------- Simulazione con la tastiera del telefono ---------- */
function simKey(ch) {
  ch = ch.toLowerCase();
  if (ch === ' ') { space(); return; }
  const f = Decoder.fingerOf(ch);
  if (!f) return;
  addTap({ hand: f.hand, finger: f.finger, reach: null, lat: null });
}
$('sim').addEventListener('input', e => {
  const v = e.target.value; e.target.value = '';
  for (const ch of v) simKey(ch);
});
$('sim').addEventListener('keydown', e => { if (e.key === 'Backspace' && !e.target.value) { back(); e.preventDefault(); } });

/* ---------- Impostazioni ---------- */
let sens = 1;
$('sens').oninput = e => { sens = +e.target.value; };
$('geo').oninput = e => { const g = +e.target.value; Decoder.P.sR = g ? GEO_R / g : 1e3; Decoder.P.sL = g ? GEO_L / g : 1e3; render(); };
$('mirror').onchange = e => $('stage').classList.toggle('mirror', e.target.checked);
$('showSig').onchange = e => $('bars').classList.toggle('on', e.target.checked);
$('facing').onchange = e => { $('mirror').checked = e.target.value === 'user'; $('mirror').onchange({ target: $('mirror') }); if (stream) startCamera(); };
['L','R'].forEach(h => { $('bar' + h).insertAdjacentHTML('beforeend', '<i></i><i></i><i></i><i></i><i></i>'); });

/* ---------- Rilevamento dei tap ---------- */
const TIP = [4, 8, 12, 16, 20], MCP = [2, 5, 9, 13, 17];
const BASE_ON = 0.13;           // scatto minimo in 70 ms (frazioni della mano), modulato da sensibilità e rumore
const hands = { L: mkHand('L'), R: mkHand('R') };
function mkHand(id) { return { id, seen: 0, c: null, bl: null, home: null, hist: [], state: 'idle', t0: 0, peak: [0,0,0,0,0], noise: 0.01, tIdle: 0, lastD: [0,0,0,0,0] }; }
const sub = (a, b) => [a[0]-b[0], a[1]-b[1]];
const dot = (a, b) => a[0]*b[0] + a[1]*b[1];
const len = a => Math.hypot(a[0], a[1]);
const unit = a => { const l = len(a) || 1; return [a[0]/l, a[1]/l]; };

let aspect = 4/3;
function geomOf(lm) {
  const P = lm.map(p => [p.x * aspect, p.y]);
  const scale = len(sub(P[9], P[0])) || 1e-3;
  const fv = TIP.map((t, f) => { const d = sub(P[t], P[MCP[f]]); return [d[0]/scale, d[1]/scale]; });
  const thumbSide = unit(sub(P[5], P[17]));
  const fwd = unit(sub(P[9], P[0]));
  const c = [(P[0][0]+P[9][0])/2, (P[0][1]+P[9][1])/2];
  return { P, scale, fv, thumbSide, fwd, c };
}

// Assegna sinistra/destra: il pollice di ogni mano guarda verso l'altra mano.
function assign(list) {
  if (list.length === 2) {
    const [a, b] = list;
    const sa = dot(sub(b.g.c, a.g.c), a.g.thumbSide), sb = dot(sub(a.g.c, b.g.c), b.g.thumbSide);
    if (sa > 0 && sb > 0) return { L: a, R: b };   // entrambi i pollici verso il centro: a è sinistra
    if (sa < 0 && sb < 0) return { L: b, R: a };
  }
  // Una mano sola o caso ambiguo: vicinanza all'ultima posizione nota, poi etichetta MediaPipe.
  const out = {};
  for (const h of list) {
    let best = null, bd = 1e9;
    for (const id of ['L','R']) { const H = hands[id]; if (H.c && !out[id]) { const d = len(sub(H.c, h.g.c)); if (d < bd) { bd = d; best = id; } } }
    if (!best || bd > 0.25) { best = h.label === 'Left' ? ($('mirror').checked ? 'L' : 'R') : ($('mirror').checked ? 'R' : 'L'); if (out[best]) best = best === 'L' ? 'R' : 'L'; }
    out[best] = h;
  }
  return out;
}

function stepHand(H, g, t) {
  H.c = g.c; H.seen = t;
  H.hist.push({ t, fv: g.fv }); while (H.hist.length && t - H.hist[0].t > 700) H.hist.shift();
  if (!H.bl) { H.bl = g.fv.map(v => v.slice()); return; }
  // Riferimento: posa di ~70 ms fa (a riposo) oppure posa congelata all'inizio del tap.
  const ref = H.state === 'idle' ? (H.hist.find(h => t - h.t <= 70 && h.t >= H.tIdle) || H.hist[H.hist.length - 1]).fv : H.ref;
  const delta = g.fv.map((v, f) => sub(v, ref[f]));
  const fing = [1,2,3,4].map(f => delta[f]);
  const med = [0,1].map(k => { const s = fing.map(d => d[k]).sort((a,b)=>a-b); return (s[1]+s[2])/2; });
  const dd = delta.map(d => len(sub(d, med)));   // spostamento del dito rispetto alle altre dita
  H.lastD = dd;
  const on = onThr(H);
  if (H.state === 'idle') {
    const a = 0.06;   // linea di base lenta: serve solo per riga e colonna
    H.bl = H.bl.map((b, f) => [b[0] + a*(g.fv[f][0]-b[0]), b[1] + a*(g.fv[f][1]-b[1])]);
    const mx = Math.max(...dd);
    if (mx > on) { H.state = 'active'; H.t0 = H.t0Tap = t; H.peak = dd.slice(); H.ref = ref; H.geo = g; }
    else H.noise += 0.03 * (Math.min(mx, 0.06) - H.noise);
  } else if (H.state === 'active') {
    H.peak = H.peak.map((p, f) => Math.max(p, dd[f]));
    let lead = 0; for (let f = 1; f < 5; f++) if (H.peak[f] > H.peak[lead]) lead = f;
    if (dd[lead] < 0.6 * H.peak[lead] || t - H.t0 > 280) { emit(H, lead); H.state = 'refr'; H.t0 = t; }
  } else if (Math.max(...dd) < 0.5 * on || t - H.t0 > 350) { H.state = 'idle'; H.tIdle = t; }
}
const onThr = H => Math.max(BASE_ON, H.noise * 5) / sens;

function emit(H, finger) {
  tapFx.push({ id: H.id, finger, t: performance.now() });
  if (finger === 0) { space(); return; }
  // Posa prima del tap: risali dall'inizio dello scatto finché il polpastrello si muove veloce.
  let k = H.hist.findIndex(h => h.t >= H.t0Tap); if (k < 0) k = H.hist.length - 1;
  while (k > 0 && H.t0Tap - H.hist[k - 1].t < 160 && len(sub(H.hist[k].fv[finger], H.hist[k - 1].fv[finger])) > 0.05) k--;
  const pre = H.hist[Math.max(0, k - 1)].fv;
  const home = H.home || H.bl;
  const d = sub(pre[finger], home[finger]);
  // reach: verso la punta delle dita (riga alta). lat: verso il pollice (colonna esterna dell'indice).
  addTap({ hand: H.id, finger, reach: dot(d, H.geo.fwd), lat: dot(d, H.geo.thumbSide) });
}

/* ---------- Calibrazione ---------- */
let cal = null;
$('bCal').onclick = () => {
  if (!stream) { status('Avvia prima la fotocamera.'); return; }
  cal = { t0: performance.now(), L: [], R: [] };
  status('Calibrazione: mani a riposo, ferme per 2 secondi…', 3000);
};
function calStep(id, g, t) {
  if (!cal) return;
  cal[id].push(g.fv);
  if (t - cal.t0 > 2000) {
    for (const h of ['L','R']) {
      const s = cal[h]; if (s.length < 10) continue;
      const H = hands[h];
      H.home = [0,1,2,3,4].map(f => [s.reduce((a, v) => a + v[f][0], 0)/s.length, s.reduce((a, v) => a + v[f][1], 0)/s.length]);
      H.bl = H.home.map(v => v.slice());
      const dev = s.map(v => Math.max(...[1,2,3,4].map(f => len(sub(v[f], H.home[f])))));
      H.noise = Math.min(0.03, dev.reduce((a, b) => a + b, 0) / dev.length);
    }
    const ok = cal.L.length >= 10 && cal.R.length >= 10;
    status(ok ? 'Calibrato. Batti le dita sul tavolo.' : 'Calibrazione parziale: servono entrambe le mani inquadrate.');
    cal = null;
  }
}

/* ---------- Disegno ---------- */
const cv = $('overlay'), ctx = cv.getContext('2d');
const tapFx = [];
const BONES = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
function draw(list, map) {
  const W = cv.width, Hh = cv.height;
  ctx.clearRect(0, 0, W, Hh);
  const now = performance.now();
  for (const id of ['L','R']) {
    const h = map[id]; if (!h) continue;
    const lm = h.lm;
    ctx.strokeStyle = 'rgba(238,241,255,.45)'; ctx.lineWidth = 2;
    ctx.beginPath(); for (const [a, b] of BONES) { ctx.moveTo(lm[a].x*W, lm[a].y*Hh); ctx.lineTo(lm[b].x*W, lm[b].y*Hh); } ctx.stroke();
    TIP.forEach((ti, f) => {
      const fx = tapFx.find(e => e.id === id && e.finger === f && now - e.t < 250);
      ctx.fillStyle = FHEX[f];
      ctx.beginPath(); ctx.arc(lm[ti].x*W, lm[ti].y*Hh, fx ? 14 : 6, 0, 7); ctx.fill();
    });
    const H = hands[id], on = onThr(H);
    const bar = $('bar' + id); const is = bar.querySelectorAll('i');
    H.lastD.forEach((d, f) => { is[f].style.height = Math.min(100, d / (on * 2) * 100) + '%'; is[f].style.background = FHEX[f]; });
    bar.querySelector('b').style.bottom = 'calc(4px + 50% - 4px)';
  }
  while (tapFx.length && now - tapFx[0].t > 400) tapFx.shift();
}

/* ---------- Elaborazione di un fotogramma (usata anche dai test) ---------- */
function processHands(result, t) {
  const list = (result.landmarks || []).map((lm, i) => ({ lm, g: geomOf(lm), label: result.handedness?.[i]?.[0]?.categoryName }));
  const map = assign(list);
  for (const id of ['L','R']) {
    const h = map[id]; if (!h) { if (t - hands[id].seen > 500) { hands[id].bl = null; hands[id].state = 'idle'; } continue; }
    calStep(id, h.g, t);
    stepHand(hands[id], h.g, t);
  }
  draw(list, map);
  return Object.keys(map).length;
}
window.__tk = { processHands, setAspect: a => { aspect = a; }, state: () => ({ text: words.join(''), taps: taps.map(t => t.hand + t.finger), raw: taps.map(t => [t.hand + t.finger, +(t.reach ?? 0).toFixed(2), +(t.lat ?? 0).toFixed(2)]), cands: Decoder.decode(taps, 3).map(c => c.w) }), hands };

/* ---------- Fotocamera e MediaPipe ---------- */
const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
let landmarker = null, stream = null, lastT = -1, running = false;
async function loadModel() {
  status('Carico il modello delle mani (circa 8 MB)…');
  const mp = await import(MP + '/vision_bundle.mjs');
  const fs = await mp.FilesetResolver.forVisionTasks(MP + '/wasm');
  const opts = d => ({ baseOptions: { modelAssetPath: MODEL, delegate: d }, runningMode: 'VIDEO', numHands: 2,
    minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5 });
  try { landmarker = await mp.HandLandmarker.createFromOptions(fs, opts('GPU')); }
  catch (e) { landmarker = await mp.HandLandmarker.createFromOptions(fs, opts('CPU')); }
}
async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) { status('Fotocamera non disponibile: apri la pagina da un indirizzo https in Safari.'); return; }
  try {
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: {
      facingMode: $('facing').value, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 60 } } });
    const v = $('video'); v.srcObject = stream; await v.play();
    aspect = v.videoWidth / v.videoHeight || 4/3;
    cv.width = v.videoWidth; cv.height = v.videoHeight;
    $('stage').style.aspectRatio = v.videoWidth + '/' + v.videoHeight;
    $('intro').style.display = 'none';
    if (!landmarker) await loadModel();
    status('Mani a riposo sul tavolo, poi premi Calibra.', 6000);
    if (!running) { running = true; loop(); }
  } catch (e) {
    status('Errore: ' + (e.name === 'NotAllowedError' ? 'permesso fotocamera negato.' : e.message));
  }
}
let fps = 0, fN = 0, fT = 0;
function loop() {
  const v = $('video');
  const tick = () => {
    if (landmarker && v.readyState >= 2 && v.currentTime !== lastT) {
      lastT = v.currentTime;
      const t = performance.now();
      const r = landmarker.detectForVideo(v, t);
      const n = processHands(r, t);
      fN++; if (t - fT > 1000) { fps = fN; fN = 0; fT = t; if (!cal && t > holdUntil) $('status').textContent = `${fps} fps · mani: ${n}/2 · ${nWords.toLocaleString('it')} parole`; }
    }
    if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(tick); else requestAnimationFrame(tick);
  };
  tick();
}
$('start').onclick = startCamera;
render();
loadDict().catch(e => status('Dizionario non caricato: ' + e.message, 1e9));
}

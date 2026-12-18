// Decoder: sequenza di tap (mano, dito, reach, laterale) -> parole italiane candidate.
// Funziona sia nel browser (window.Decoder) sia in node (module.exports).
(function (root) {
  'use strict';

  // Mappa dattilografica standard. row: 1 alta, 0 base, -1 bassa. col: 1 = colonna esterna dell'indice.
  const KEYS = {
    q: ['L', 4, 1, 0], a: ['L', 4, 0, 0], z: ['L', 4, -1, 0],
    w: ['L', 3, 1, 0], s: ['L', 3, 0, 0], x: ['L', 3, -1, 0],
    e: ['L', 2, 1, 0], d: ['L', 2, 0, 0], c: ['L', 2, -1, 0],
    r: ['L', 1, 1, 0], f: ['L', 1, 0, 0], v: ['L', 1, -1, 0],
    t: ['L', 1, 1, 1], g: ['L', 1, 0, 1], b: ['L', 1, -1, 1],
    u: ['R', 1, 1, 0], j: ['R', 1, 0, 0], m: ['R', 1, -1, 0],
    y: ['R', 1, 1, 1], h: ['R', 1, 0, 1], n: ['R', 1, -1, 1],
    i: ['R', 2, 1, 0], k: ['R', 2, 0, 0],
    o: ['R', 3, 1, 0], l: ['R', 3, 0, 0],
    p: ['R', 4, 1, 0]
  };
  const LETTERS = Object.keys(KEYS);
  const LIDX = {}; LETTERS.forEach((c, i) => { LIDX[c] = i; });
  const ACC = { 'à': 'a', 'è': 'e', 'é': 'e', 'ì': 'i', 'í': 'i', 'ò': 'o', 'ó': 'o', 'ù': 'u' };
  const base = c => ACC[c] || c;

  // Tasti per dito, per normalizzare la parte geometrica.
  const BYFINGER = {};
  for (const c of LETTERS) {
    const [h, f] = KEYS[c]; const id = h + f;
    (BYFINGER[id] = BYFINGER[id] || []).push(c);
  }

  const P = {
    R: 0.12, sR: 0.10,      // spostamento atteso per riga (frazioni della mano) e dispersione
    L: 0.12, sL: 0.08,      // spostamento laterale atteso per la colonna esterna dell'indice
    pAdj: 0.06, pNon: 0.012, pOther: 0.003,
    pDel: 0.012, pIns: 0.012,
    lambda: 0.7             // peso della frequenza (ln) della parola
  };

  let byLen = [];           // byLen[n] = [{w, codes:Int8Array, lf}]
  function load(dictText) {
    byLen = [];
    const parts = dictText.split(' ');
    for (const p of parts) {
      const k = p.lastIndexOf(':');
      const w = p.slice(0, k), z = +p.slice(k + 1) / 10;
      const codes = new Int8Array(w.length);
      let ok = true;
      for (let i = 0; i < w.length; i++) {
        const ix = LIDX[base(w[i])];
        if (ix === undefined) { ok = false; break; }
        codes[i] = ix;
      }
      if (!ok) continue;
      (byLen[w.length] = byLen[w.length] || []).push({ w, codes, lf: z * Math.LN10 });
    }
    return parts.length;
  }

  // Log-probabilità di ogni lettera dato un tap.
  function tapTable(o) {
    const t = new Float64Array(LETTERS.length);
    const myId = o.hand + o.finger;
    // Parte geometrica: softmax tra i tasti del dito che ha battuto.
    const geo = {};
    const own = BYFINGER[myId] || [];
    if (own.length) {
      const e = own.map(c => {
        const [, , row, col] = KEYS[c];
        let s = 0;
        if (o.reach != null) s -= (o.reach - row * P.R) ** 2 / (2 * P.sR * P.sR);
        if (o.finger === 1 && o.lat != null) s -= (o.lat - col * P.L) ** 2 / (2 * P.sL * P.sL);
        return s;
      });
      const mx = Math.max(...e);
      const lse = mx + Math.log(e.reduce((a, v) => a + Math.exp(v - mx), 0));
      own.forEach((c, i) => { geo[c] = e[i] - lse; });
    }
    LETTERS.forEach((c, i) => {
      const [h, f] = KEYS[c];
      if (h === o.hand && f === o.finger) { t[i] = geo[c]; return; }
      const n = BYFINGER[h + f].length;
      let pf;
      if (h !== o.hand) pf = P.pOther;
      else if (Math.abs(f - o.finger) === 1) pf = P.pAdj;
      else pf = P.pNon;
      t[i] = Math.log(pf / n);
    });
    return t;
  }

  function align(tables, codes) {
    const n = tables.length, m = codes.length;
    const lD = Math.log(P.pDel), lI = Math.log(P.pIns);
    let prev = new Float64Array(m + 1), cur = new Float64Array(m + 1);
    prev[0] = 0;
    for (let j = 1; j <= m; j++) prev[j] = prev[j - 1] + lD;
    for (let i = 1; i <= n; i++) {
      const T = tables[i - 1];
      cur[0] = prev[0] + lI;
      for (let j = 1; j <= m; j++) {
        let v = prev[j - 1] + T[codes[j - 1]];
        const d = cur[j - 1] + lD; if (d > v) v = d;
        const s = prev[j] + lI; if (s > v) v = s;
        cur[j] = v;
      }
      const tmp = prev; prev = cur; cur = tmp;
    }
    return prev[m];
  }

  // Restituisce i k migliori candidati per la sequenza di tap.
  function decode(taps, k = 6) {
    const n = taps.length;
    if (!n) return [];
    const tables = taps.map(tapTable);
    const slack = n <= 3 ? 1 : 2;
    const best = [];
    for (let m = Math.max(1, n - slack); m <= n + slack; m++) {
      const list = byLen[m]; if (!list) continue;
      for (const e of list) {
        const s = align(tables, e.codes) + P.lambda * e.lf;
        if (best.length < k || s > best[best.length - 1].s) {
          best.push({ w: e.w, s });
          best.sort((a, b) => b.s - a.s);
          if (best.length > k) best.pop();
        }
      }
    }
    return best;
  }

  function fingerOf(ch) { const k = KEYS[base(ch)]; return k ? { hand: k[0], finger: k[1], row: k[2], col: k[3] } : null; }

  const api = { load, decode, tapTable, fingerOf, KEYS, P, base };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Decoder = api;
})(this);

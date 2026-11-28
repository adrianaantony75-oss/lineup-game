// Procedural portrait generator: seeded, deterministic, realistic proportions & shading.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
const range = (r, a, b) => a + (b - a) * r();

export const SKIN = ['#f3cfae', '#e6b48c', '#d39a6e', '#bb7f52', '#9c6239', '#7b4a2a', '#5e3820'];
const HAIR = ['#120d0a', '#22170f', '#33231a', '#4a3322', '#6b4a2e'];
const GREY = ['#8f8b86', '#bdb8b1', '#dedad4'];
const IRIS = ['#2a1a10', '#3d2616', '#553620', '#6a5233', '#4f5a3a'];
const STYLES = { m: ['crop', 'sidepart', 'curly', 'receding', 'bald', 'quiff'], f: ['long', 'bun', 'braid', 'bob', 'curlylong'] };
const SHIRTS = ['#efe9dc'];

export function makeFace(seed) {
  const r = rng(seed);
  const g = r() < 0.5 ? 'm' : 'f';
  const age = pick(r, ['young', 'young', 'mid', 'mid', 'old']);
  const f = {
    g, age,
    skin: Math.floor(r() * SKIN.length),
    w: range(r, 50, 60),           // half face width
    jaw: range(r, 0, 1),            // 0 narrow chin, 1 square jaw
    chin: range(r, 0, 12),
    hair: pick(r, STYLES[g]),
    hairC: age === 'old' && r() < 0.7 ? 5 + Math.floor(r() * 3) : Math.floor(r() * HAIR.length),
    browT: range(r, 2.2, 6), browTilt: range(r, -0.18, 0.22),
    eyeS: range(r, 0.85, 1.2), eyeSp: range(r, -3, 4), iris: Math.floor(r() * IRIS.length), lids: r() < 0.35 ? 1 : 0,
    noseW: range(r, 9, 16), noseL: range(r, 0, 10),
    lipW: range(r, 15, 23), lipF: range(r, 0.6, 1.3),
    fh: g === 'm' ? pick(r, ['none', 'none', 'stubble', 'mustache', 'mustache', 'beard', 'goatee']) : 'none',
    glasses: r() < 0.3 ? pick(r, ['round', 'rect']) : 'none',
    bindi: g === 'f' && r() < 0.45 ? 1 : 0,
    ear: g === 'f' && r() < 0.6 ? pick(r, ['stud', 'jhumka']) : 'none',
    stud: g === 'f' && r() < 0.3 ? 1 : 0,
    mole: r() < 0.35 ? Math.floor(r() * 4) : -1,
    earS: range(r, 0.85, 1.15),
  };
  return f;
}

// Attribute mutations used to build look-alike decoys.
const MUT = {
  hair: (f, r) => { const o = STYLES[f.g].filter(s => s !== f.hair); f.hair = pick(r, o); },
  hairC: (f, r) => { f.hairC = (f.hairC + 1 + Math.floor(r() * 2)) % (HAIR.length + GREY.length); },
  brow: (f, r) => { f.browT = f.browT > 4 ? range(r, 2.2, 3.2) : range(r, 4.8, 6.2); f.browTilt = -f.browTilt; },
  eyes: (f, r) => { f.eyeS = f.eyeS > 1 ? range(r, 0.82, 0.92) : range(r, 1.1, 1.22); f.lids = 1 - f.lids; },
  nose: (f, r) => { f.noseW = f.noseW > 12.5 ? range(r, 8.5, 10.5) : range(r, 14.5, 17); f.noseL = 10 - f.noseL; },
  lips: (f, r) => { f.lipW = f.lipW > 19 ? range(r, 14, 16.5) : range(r, 21, 24); f.lipF = f.lipF > 0.95 ? 0.6 : 1.3; },
  jaw: (f, r) => { f.jaw = f.jaw > 0.5 ? range(r, 0, 0.2) : range(r, 0.8, 1); f.w = f.w > 55 ? range(r, 49, 52) : range(r, 58, 61); },
  glasses: (f, r) => { f.glasses = f.glasses === 'none' ? pick(r, ['round', 'rect']) : 'none'; },
  mole: (f, r) => { f.mole = f.mole === -1 ? Math.floor(r() * 4) : -1; },
  skin: (f, r) => { f.skin = Math.max(0, Math.min(SKIN.length - 1, f.skin + (r() < 0.5 ? -1 : 1) * (f.skin === 0 ? -1 : f.skin === SKIN.length - 1 ? 1 : 1))); },
  fh: (f, r) => { if (f.g === 'm') { const o = ['none', 'stubble', 'mustache', 'beard', 'goatee'].filter(x => x !== f.fh); f.fh = pick(r, o); } else { f.bindi = 1 - f.bindi; } },
  acc: (f, r) => { if (f.g === 'f') { f.ear = f.ear === 'none' ? 'jhumka' : 'none'; f.stud = 1 - f.stud; } else { f.chin = f.chin > 6 ? 0 : 12; } },
};
const sig = f => [f.hair, f.hairC, Math.round(f.browT), f.lids, Math.round(f.eyeS * 5), Math.round(f.noseW / 3), Math.round(f.lipW / 3), Math.round(f.jaw * 2), f.glasses, f.mole, f.skin, f.fh, f.bindi, f.ear, f.stud, Math.round(f.chin / 6)].join('|');

// Returns 6 faces; index 0 is the thief (caller shuffles).
export function makeLineup(seed) {
  const r = rng(seed ^ 0x9e3779b9);
  const base = makeFace(seed);
  const out = [base]; const seen = new Set([sig(base)]);
  const keys = Object.keys(MUT);
  let guard = 0;
  while (out.length < 6 && guard++ < 200) {
    const d = { ...base };
    const n = 2 + (r() < 0.3 ? 1 : 0);
    const ks = [...keys].sort(() => r() - 0.5).slice(0, n);
    ks.forEach(k => MUT[k](d, r));
    const s = sig(d);
    if (!seen.has(s)) { seen.add(s); out.push(d); }
  }
  return out;
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  let rr = (n >> 16) & 255, gg = (n >> 8) & 255, bb = n & 255;
  const t = amt < 0 ? 0 : 255, p = Math.abs(amt);
  rr = Math.round((t - rr) * p + rr); gg = Math.round((t - gg) * p + gg); bb = Math.round((t - bb) * p + bb);
  return '#' + ((1 << 24) | (rr << 16) | (gg << 8) | bb).toString(16).slice(1);
}
function mix(a, b, p) {
  const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
  const c = i => Math.round(((x >> i) & 255) * (1 - p) + ((y >> i) & 255) * p);
  return '#' + ((1 << 24) | (c(16) << 16) | (c(8) << 8) | c(0)).toString(16).slice(1);
}

let UID = 0;
export function faceSVG(f, opts = {}) {
  const u = 'f' + (UID++);
  const sk = SKIN[f.skin];
  const hc = f.hairC < HAIR.length ? HAIR[f.hairC] : GREY[f.hairC - HAIR.length];
  const W = f.w, cx = 100, y0 = 46, chinY = 186 + f.chin;
  const jw = W * (0.42 + f.jaw * 0.3);
  const head = `M${cx},${y0} C${cx + W * 1.02},${y0} ${cx + W * 1.04},${92} ${cx + W},${122} C${cx + W * 0.98},${150 + f.jaw * 12} ${cx + jw + 6},${chinY - 8} ${cx},${chinY} C${cx - jw - 6},${chinY - 8} ${cx - W * 0.98},${150 + f.jaw * 12} ${cx - W},${122} C${cx - W * 1.04},${92} ${cx - W * 1.02},${y0} ${cx},${y0}Z`;
  const ex = 22 + f.eyeSp, ey = 120, es = f.eyeS;
  const lip = mix(sk, '#9b3a3a', 0.38), lipD = shade(lip, -0.25);
  const old = f.age === 'old', mid = f.age === 'mid';
  const s = [];
  s.push(`<defs>
<radialGradient id="${u}bg" cx="50%" cy="35%" r="75%"><stop offset="0" stop-color="#dfe6e8"/><stop offset="1" stop-color="#9eb0b7"/></radialGradient>
<radialGradient id="${u}sk" cx="44%" cy="40%" r="70%"><stop offset="0" stop-color="${shade(sk, 0.14)}"/><stop offset="0.55" stop-color="${sk}"/><stop offset="1" stop-color="${shade(sk, -0.32)}"/></radialGradient>
<linearGradient id="${u}nk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${shade(sk, -0.35)}"/><stop offset="1" stop-color="${shade(sk, -0.12)}"/></linearGradient>
<linearGradient id="${u}hr" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${shade(hc, 0.18)}"/><stop offset="0.5" stop-color="${hc}"/><stop offset="1" stop-color="${shade(hc, -0.3)}"/></linearGradient>
<radialGradient id="${u}ir" cx="45%" cy="40%" r="60%"><stop offset="0" stop-color="${shade(IRIS[f.iris], 0.35)}"/><stop offset="1" stop-color="${IRIS[f.iris]}"/></radialGradient>
<clipPath id="${u}hc"><path d="${head}"/></clipPath>
<filter id="${u}bl"><feGaussianBlur stdDeviation="2.2"/></filter>
</defs>`);
  s.push(`<rect width="200" height="240" fill="url(#${u}bg)"/>`);
  // back hair
  if (['long', 'braid', 'curlylong'].includes(f.hair)) s.push(`<path d="M${cx - W - 8},100 C${cx - W - 14},170 ${cx - W - 10},215 ${cx - W + 4},240 L${cx + W - 4},240 C${cx + W + 10},215 ${cx + W + 14},170 ${cx + W + 8},100 Z" fill="url(#${u}hr)"/>`);
  if (f.hair === 'bob') s.push(`<path d="M${cx - W - 9},96 C${cx - W - 14},150 ${cx - W - 8},178 ${cx - W + 10},182 L${cx + W - 10},182 C${cx + W + 8},178 ${cx + W + 14},150 ${cx + W + 9},96Z" fill="url(#${u}hr)"/>`);
  // shoulders + shirt (identical across lineup)
  s.push(`<path d="M${cx - 26},${chinY - 18} L${cx - 24},${chinY + 22} L${cx + 24},${chinY + 22} L${cx + 26},${chinY - 18}Z" fill="url(#${u}nk)"/>`);
  s.push(`<path d="M0,240 C4,214 30,${chinY + 14} ${cx - 26},${chinY + 12} Q${cx},${chinY + 34} ${cx + 26},${chinY + 12} C170,${chinY + 14} 196,214 200,240Z" fill="${SHIRTS[0]}"/>`);
  s.push(`<path d="M${cx - 26},${chinY + 12} Q${cx},${chinY + 34} ${cx + 26},${chinY + 12}" fill="none" stroke="#c9a54a" stroke-width="3"/>`);
  // ears
  const es2 = f.earS;
  [[-1], [1]].forEach(([d]) => {
    s.push(`<ellipse cx="${cx + d * (W + 2)}" cy="124" rx="${7 * es2}" ry="${14 * es2}" fill="${shade(sk, -0.12)}"/><ellipse cx="${cx + d * (W + 2.5)}" cy="124" rx="${3.5 * es2}" ry="${8 * es2}" fill="${shade(sk, -0.3)}" opacity=".6"/>`);
    if (f.ear === 'stud') s.push(`<circle cx="${cx + d * (W + 2)}" cy="${136 * 1 + 2 * es2}" r="2.4" fill="#e7c25b" stroke="#9c7a22" stroke-width=".6"/>`);
    if (f.ear === 'jhumka') s.push(`<line x1="${cx + d * (W + 2)}" y1="138" x2="${cx + d * (W + 2)}" y2="146" stroke="#c9a54a" stroke-width="1.2"/><path d="M${cx + d * (W + 2) - 5},152 Q${cx + d * (W + 2)},140 ${cx + d * (W + 2) + 5},152Z" fill="#e7c25b" stroke="#9c7a22" stroke-width=".6"/>`);
  });
  // head
  s.push(`<path d="${head}" fill="url(#${u}sk)"/>`);
  s.push(`<g clip-path="url(#${u}hc)">`);
  // cheek warmth + jaw shadow
  s.push(`<ellipse cx="${cx - ex - 6}" cy="150" rx="14" ry="9" fill="#c4504a" opacity=".09" filter="url(#${u}bl)"/><ellipse cx="${cx + ex + 6}" cy="150" rx="14" ry="9" fill="#c4504a" opacity=".09" filter="url(#${u}bl)"/>`);
  // facial hair
  const fhc = hc;
  if (f.fh === 'stubble' || f.fh === 'beard' || f.fh === 'goatee') {
    const op = f.fh === 'stubble' ? 0.28 : 0.92;
    if (f.fh === 'goatee') s.push(`<path d="M${cx - 16},170 Q${cx},166 ${cx + 16},170 L${cx + 12},${chinY} Q${cx},${chinY + 4} ${cx - 12},${chinY}Z" fill="${fhc}" opacity=".9"/>`);
    else s.push(`<path d="M${cx - W},128 C${cx - W + 2},160 ${cx - jw},${chinY - 4} ${cx},${chinY + 3} C${cx + jw},${chinY - 4} ${cx + W - 2},160 ${cx + W},128 L${cx + W - 6},150 Q${cx + 20},${150} ${cx + 14},176 Q${cx},180 ${cx - 14},176 Q${cx - 20},150 ${cx - W + 6},150Z" fill="${fhc}" opacity="${op}"/>`);
  }
  // age lines
  if (old || mid) {
    const o = old ? 0.35 : 0.18;
    s.push(`<path d="M${cx - 20},${84} Q${cx},${80} ${cx + 20},${84} M${cx - 16},${92} Q${cx},${89} ${cx + 16},${92}" stroke="${shade(sk, -0.4)}" stroke-width="1" fill="none" opacity="${o}"/>`);
    s.push(`<path d="M${cx - 14},150 Q${cx - 22},163 ${cx - 19},172 M${cx + 14},150 Q${cx + 22},163 ${cx + 19},172" stroke="${shade(sk, -0.4)}" stroke-width="1.3" fill="none" opacity="${o + 0.1}"/>`);
  }
  s.push(`</g>`);
  // brows
  const by = 103, bt = f.browT, tl = f.browTilt * 10;
  [-1, 1].forEach(d => {
    const x1 = cx + d * (ex - 13), x2 = cx + d * (ex + 13);
    s.push(`<path d="M${x1},${by + 2} Q${cx + d * ex},${by - 4 - tl} ${x2},${by + 3 + tl}" stroke="${f.hairC >= HAIR.length ? shade(hc, -0.3) : hc}" stroke-width="${bt}" stroke-linecap="round" fill="none"/>`);
  });
  // eyes
  [-1, 1].forEach(d => {
    const x = cx + d * ex, hw = 12 * es, hh = 5.8 * es;
    const al = `M${x - hw},${ey} Q${x},${ey - hh * 1.6} ${x + hw},${ey} Q${x},${ey + hh * 1.15} ${x - hw},${ey}Z`;
    s.push(`<path d="M${x - hw - 3},${ey - 1} Q${x},${ey - hh * 2.4} ${x + hw + 3},${ey - 1}" fill="${shade(sk, -0.18)}" opacity=".45"/>`);
    s.push(`<clipPath id="${u}e${d}"><path d="${al}"/></clipPath><path d="${al}" fill="#f4efe8"/>`);
    s.push(`<g clip-path="url(#${u}e${d})"><circle cx="${x}" cy="${ey}" r="${5.6 * es}" fill="url(#${u}ir)"/><circle cx="${x}" cy="${ey}" r="${2.4 * es}" fill="#0b0705"/><circle cx="${x + 1.8}" cy="${ey - 1.8}" r="1.3" fill="#fff" opacity=".9"/>${f.lids ? `<path d="M${x - hw - 2},${ey - hh * 1.6} L${x + hw + 2},${ey - hh * 1.6} L${x + hw + 2},${ey - hh * 0.35} Q${x},${ey - hh * 0.9} ${x - hw - 2},${ey - hh * 0.35}Z" fill="${shade(sk, -0.08)}"/>` : ''}</g>`);
    s.push(`<path d="M${x - hw},${ey} Q${x},${ey - hh * (f.lids ? 0.9 : 1.6)} ${x + hw},${ey}" stroke="#1c120c" stroke-width="1.6" fill="none"/>`);
    if (old) s.push(`<path d="M${x + d * (hw + 1)},${ey + 1} l${d * 5},-2 M${x + d * (hw + 1)},${ey + 3} l${d * 5},2" stroke="${shade(sk, -0.4)}" stroke-width=".8" opacity=".5"/>`);
    s.push(`<path d="M${x - hw + 2},${ey + hh * 1.5} Q${x},${ey + hh * 2.2} ${x + hw - 2},${ey + hh * 1.5}" stroke="${shade(sk, -0.3)}" stroke-width="1" fill="none" opacity=".35"/>`);
  });
  // nose
  const nw = f.noseW, ny = 148 + f.noseL;
  s.push(`<path d="M${cx - 4},${ey + 4} C${cx - 7},${ny - 18} ${cx - nw * 0.5},${ny - 10} ${cx - nw * 0.55},${ny - 3} L${cx - 2},${ny - 4} C${cx - 3},${ny - 16} ${cx - 1},${ey + 10} ${cx - 1},${ey + 4}Z" fill="${shade(sk, -0.35)}" opacity=".35" filter="url(#${u}bl)"/>`);
  s.push(`<ellipse cx="${cx + 1}" cy="${ny - 6}" rx="${nw * 0.3}" ry="4.5" fill="${shade(sk, 0.2)}" opacity=".55" filter="url(#${u}bl)"/>`);
  s.push(`<path d="M${cx - nw * 0.95},${ny - 1} Q${cx - nw},${ny - 9} ${cx - nw * 0.55},${ny - 8}" stroke="${shade(sk, -0.4)}" stroke-width="1.3" fill="none" opacity=".7"/><path d="M${cx + nw * 0.95},${ny - 1} Q${cx + nw},${ny - 9} ${cx + nw * 0.55},${ny - 8}" stroke="${shade(sk, -0.4)}" stroke-width="1.3" fill="none" opacity=".7"/>`);
  s.push(`<path d="M${cx - nw * 0.95},${ny - 1} Q${cx - nw * 0.4},${ny + 3} ${cx},${ny + 1} Q${cx + nw * 0.4},${ny + 3} ${cx + nw * 0.95},${ny - 1}" stroke="${shade(sk, -0.3)}" stroke-width="1" fill="none" opacity=".5"/>`);
  s.push(`<ellipse cx="${cx - nw * 0.45}" cy="${ny - 1}" rx="2.8" ry="1.5" fill="${shade(sk, -0.6)}" transform="rotate(-15 ${cx - nw * 0.45} ${ny - 1})"/><ellipse cx="${cx + nw * 0.45}" cy="${ny - 1}" rx="2.8" ry="1.5" fill="${shade(sk, -0.6)}" transform="rotate(15 ${cx + nw * 0.45} ${ny - 1})"/>`);
  if (f.stud) s.push(`<circle cx="${cx - nw * 0.82}" cy="${ny - 3}" r="1.8" fill="#f1d373" stroke="#9c7a22" stroke-width=".5"/>`);
  // mustache
  if (f.fh === 'mustache' || f.fh === 'beard') s.push(`<path d="M${cx - 21},${my + 1} Q${cx - 12},${ny + 3} ${cx},${ny + 5} Q${cx + 12},${ny + 3} ${cx + 21},${my + 1} Q${cx + 10},${my - 4} ${cx},${my - 3} Q${cx - 10},${my - 4} ${cx - 21},${my + 1}Z" fill="${fhc}"/>`);
  // mouth
  const my = 166 + f.noseL * 0.5, lw = f.lipW, lf = f.lipF;
  s.push(`<path d="M${cx - lw},${my} Q${cx - lw * 0.5},${my - 5 * lf} ${cx - 2},${my - 3.5 * lf} Q${cx},${my - 2.5 * lf} ${cx + 2},${my - 3.5 * lf} Q${cx + lw * 0.5},${my - 5 * lf} ${cx + lw},${my} Q${cx},${my + 1.5} ${cx - lw},${my}Z" fill="${lipD}"/>`);
  s.push(`<path d="M${cx - lw},${my} Q${cx},${my + 1.5} ${cx + lw},${my} Q${cx},${my + 9 * lf} ${cx - lw},${my}Z" fill="${lip}"/>`);
  s.push(`<path d="M${cx - lw},${my} Q${cx},${my + 1.8} ${cx + lw},${my}" stroke="${shade(lip, -0.5)}" stroke-width="1.1" fill="none"/>`);
  s.push(`<ellipse cx="${cx}" cy="${my + 4 * lf}" rx="${lw * 0.35}" ry="1.4" fill="#fff" opacity=".18"/>`);
  // mole & bindi
  const MOLES = [[cx + 24, 160], [cx - 26, 140], [cx + 12, my + 10], [cx - 34, 108]];
  if (f.mole >= 0) { const [mx, myy] = MOLES[f.mole]; s.push(`<circle cx="${mx}" cy="${myy}" r="1.9" fill="${shade(sk, -0.6)}"/>`); }
  if (f.bindi) s.push(`<circle cx="${cx}" cy="${by - 2}" r="3.4" fill="#9b1b2a"/><circle cx="${cx - 0.8}" cy="${by - 3}" r="1" fill="#fff" opacity=".35"/>`);
  // front hair
  const H = hairFront(f.hair, cx, W, y0, u);
  if (H) s.push(H);
  // glasses
  if (f.glasses !== 'none') {
    const gw = 14 * Math.max(es, 1), gh = 11;
    const shape = x => f.glasses === 'round' ? `<circle cx="${x}" cy="${ey}" r="${gw}" />` : `<rect x="${x - gw - 1}" y="${ey - gh}" width="${2 * gw + 2}" height="${2 * gh}" rx="4"/>`;
    s.push(`<g fill="#ffffff" fill-opacity=".12" stroke="#1d1714" stroke-width="2.2">${shape(cx - ex)}${shape(cx + ex)}</g><path d="M${cx - ex + gw},${ey - 2} Q${cx},${ey - 7} ${cx + ex - gw},${ey - 2} M${cx - ex - gw},${ey - 3} L${cx - W},${ey - 6} M${cx + ex + gw},${ey - 3} L${cx + W},${ey - 6}" stroke="#1d1714" stroke-width="2" fill="none"/>`);
  }
  // soft vignette
  s.push(`<rect width="200" height="240" fill="none" stroke="#000" stroke-opacity=".06" stroke-width="10"/>`);
  return `<svg viewBox="16 14 168 202" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${opts.label || 'portrait'}">${s.join('')}</svg>`;
}

function hairFront(st, cx, W, y0, u) {
  const F = `url(#${u}hr)`;
  const cap = (top, fringe) => `M${cx - W - 4},118 C${cx - W - 8},${top + 10} ${cx - W * 0.6},${top - 14} ${cx},${top - 16} C${cx + W * 0.6},${top - 14} ${cx + W + 8},${top + 10} ${cx + W + 4},118 C${cx + W - 2},${fringe + 20} ${cx + W * 0.5},${fringe} ${cx},${fringe + 2} C${cx - W * 0.5},${fringe} ${cx - W + 2},${fringe + 20} ${cx - W - 4},118Z`;
  switch (st) {
    case 'crop': return `<path d="${cap(y0, 70)}" fill="${F}"/>`;
    case 'quiff': return `<path d="${cap(y0 - 8, 72)}" fill="${F}"/><path d="M${cx - 30},${y0 - 6} Q${cx - 5},${y0 - 30} ${cx + 34},${y0 - 12} Q${cx + 10},${y0 - 10} ${cx - 30},${y0 - 6}" fill="${F}"/>`;
    case 'sidepart': return `<path d="${cap(y0, 68)}" fill="${F}"/><path d="M${cx - W + 4},${84} Q${cx - 18},${54} ${cx + W - 6},${78} Q${cx + 4},${62} ${cx - 16},${66}Z" fill="${F}"/><path d="M${cx - 18},${y0 - 12} L${cx - 22},${70}" stroke="#000" stroke-opacity=".18" stroke-width="1.2"/>`;
    case 'receding': return `<path d="M${cx - W - 4},118 C${cx - W - 8},${y0 + 6} ${cx - W * 0.6},${y0 - 12} ${cx},${y0 - 12} C${cx + W * 0.6},${y0 - 12} ${cx + W + 8},${y0 + 6} ${cx + W + 4},118 C${cx + W - 2},90 ${cx + 30},56 ${cx + 18},${y0 + 6} Q${cx},${y0 + 2} ${cx - 18},${y0 + 6} C${cx - 30},56 ${cx - W + 2},90 ${cx - W - 4},118Z" fill="${F}"/>`;
    case 'bald': return `<path d="M${cx - W - 3},118 C${cx - W - 4},100 ${cx - W + 2},88 ${cx - W + 8},86 L${cx - W + 6},118Z M${cx + W + 3},118 C${cx + W + 4},100 ${cx + W - 2},88 ${cx + W - 8},86 L${cx + W - 6},118Z" fill="${F}"/><ellipse cx="${cx - 12}" cy="${y0 + 12}" rx="16" ry="7" fill="#fff" opacity=".16"/>`;
    case 'curly': {
      let c = ''; for (let i = 0; i < 15; i++) { const a = Math.PI * (0.98 - i / 14 * 0.96); c += `<circle cx="${cx + Math.cos(a) * (W + 2)}" cy="${86 - Math.sin(a) * 46}" r="13"/>`; }
      return `<g fill="${F}">${c}<path d="${cap(y0 - 4, 66)}"/></g>`;
    }
    case 'long': return `<path d="${cap(y0, 62)}" fill="${F}"/><path d="M${cx - 6},${y0 - 14} Q${cx - 30},${66} ${cx - W - 2},${118}" stroke="#000" stroke-opacity=".15" stroke-width="1.2" fill="none"/>`;
    case 'curlylong': {
      let c = ''; for (let i = 0; i < 13; i++) { const a = Math.PI * (0.98 - i / 12 * 0.96); c += `<circle cx="${cx + Math.cos(a) * (W + 4)}" cy="${84 - Math.sin(a) * 46}" r="12"/>`; }
      return `<g fill="${F}">${c}<path d="${cap(y0 - 2, 62)}"/></g>`;
    }
    case 'bun': return `<circle cx="${cx}" cy="${y0 - 20}" r="17" fill="${F}"/><path d="${cap(y0, 60)}" fill="${F}"/><path d="M${cx},${y0 - 14} L${cx},${62}" stroke="#000" stroke-opacity=".2" stroke-width="1.2"/>`;
    case 'braid': return `<path d="${cap(y0, 60)}" fill="${F}"/><path d="M${cx},${y0 - 14} L${cx},${62}" stroke="#000" stroke-opacity=".22" stroke-width="1.2"/><path d="M${cx - W + 2},${110} C${cx - W - 4},${80} ${cx - 10},${62} ${cx - 2},${62}" stroke="#e8e0d0" stroke-width="2.4" fill="none" opacity=".0"/>`;
    case 'bob': return `<path d="${cap(y0, 74)}" fill="${F}"/><path d="M${cx - W + 2},${86} Q${cx},${64} ${cx + W - 2},${86} L${cx + W - 2},${78} Q${cx},${56} ${cx - W + 2},${78}Z" fill="${F}"/>`;
  }
  return '';
}

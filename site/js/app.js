/* Mikra Concordance: page logic. */
'use strict';
(() => {
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const DATA = 'data/';

/* ---------------- settings ---------------- */
const DEFAULTS = {
  translit: 'off', tstyle: 'academic', accents: true, vowels: true, hfs: 1.35, theme: 'light', interlinear: false,
  cols: ['heb', 'lxx', 'tg', 'jps'], ctx: 7, trans: 'auto', showParse: true, ortho: true, dssRecon: 'partial', lxxAlign: true,
  mode: 'simple', scols: ['heb', 'kjv'], simpleEn: 'kjv',
};
const S = Object.assign({}, DEFAULTS, JSON.parse(localStorage.getItem('mikra.settings') || '{}'));
let RVER = 0;  // bumped when display settings change, so cached tabs re-render
const saveS = () => localStorage.setItem('mikra.settings', JSON.stringify(S));
const SIMPLE = () => S.mode === 'simple';
const colsKey = () => (SIMPLE() ? 'scols' : 'cols');
function applySettings() {
  RVER++;
  document.documentElement.dataset.theme = S.theme;
  document.body.classList.toggle('simple', SIMPLE());
  document.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === S.mode));
  document.documentElement.style.setProperty('--hfs', S.hfs);
}
applySettings();
/* phone layout (≤760px): one pane at a time, bottom sheets instead of hover; see "phone" below */
const PHONE_MQ = matchMedia('(max-width: 760px), (pointer: coarse) and (max-height: 500px)');  // incl. phones held sideways
const PHONE = () => PHONE_MQ.matches;
let setView = () => {};

/* ---------------- worker RPC ---------------- */
const worker = new Worker('js/engine.js');
let rpcId = 0;
const pending = new Map();
worker.onmessage = e => {
  const m = e.data, p = pending.get(m.id);
  if (!p) return;
  if (m.progress !== undefined) { p.onProgress && p.onProgress(m.progress, m.corpus); return; }
  pending.delete(m.id);
  m.error ? p.reject(new Error(m.error)) : p.resolve(m.result);
};
function rpc(type, args, onProgress) {
  return new Promise((resolve, reject) => { const id = ++rpcId; pending.set(id, { resolve, reject, onProgress }); worker.postMessage({ id, type, args }); });
}

/* ---------------- data ---------------- */
let CORPORA = [], CMAP = {}, STRUCT = {};
const cache = new Map();
function getJSON(p) {
  if (!cache.has(p)) cache.set(p, fetch(DATA + p).then(r => { if (!r.ok) throw new Error(p + ': ' + r.status); return r.json(); }));
  return cache.get(p);
}
/** Load the book of `cid` that corresponds to MT book `mt` (or the corpus' own id) */
function bookIdFor(cid, mt) {
  const c = CMAP[cid]; if (!c) return null;
  const b = c.books.find(x => x.id === mt) || c.books.find(x => x.mt === mt);
  return b ? b.id : null;
}
function loadBook(cid, mt) {
  const id = bookIdFor(cid, mt);
  return id ? getJSON(`${cid}/${id}.json`).catch(() => null) : Promise.resolve(null);
}
let HEBLEX = null, LXXLEM = null;
const hebLex = () => HEBLEX ? Promise.resolve(HEBLEX) : getJSON('lex/heb.json').then(d => (HEBLEX = d));
const lxxLem = () => LXXLEM ? Promise.resolve(LXXLEM) : getJSON('lxx/lemmas.json').then(d => (LXXLEM = d));
const lemKey = l => { if (!l) return ''; const x = l.split('/').pop().replace(/[ +]/g, ''); return /^\d+[a-z]?$/.test(x) ? x : ''; };

const SCRIPT_CLASS = c => {
  const m = CMAP[c] || {};
  if (m.script === 'hebrew') return c === 'tg' || c === 'tgpj' ? 'tg' : 'he';
  if (m.script === 'greek') return 'gr';
  if (m.script === 'syriac') return 'sy';
  return m.lang === 'la' ? 'la' : 'en';
};
const ENGLISH = ['jps', 'kjv', 'bsb', 'asv', 'ylt', 'darby', 'rotherham', 'webster', 'geneva', 'bbe', 'wycliffe', 'web', 'dra', 'brenton', 'tgen', 'tgpjen'];
const SEARCHABLE = ['heb', 'lxx', 'mam', 'tg', 'tgpj', 'syr', 'vul', 'sp', 'dss', ...ENGLISH];

/* ---------------- references ---------------- */
const ALIAS = {};
function buildAliases() {
  const add = (a, id) => { ALIAS[a.toLowerCase().replace(/[\s.]/g, '')] = id; };
  for (const c of CORPORA) for (const b of c.books) { add(b.id, b.mt || b.id); if (b.name) add(b.name, b.mt || b.id); if (b.he) add(b.he, b.id); }
  const extra = { gn: 'Gen', ge: 'Gen', ex: 'Exod', exo: 'Exod', lv: 'Lev', le: 'Lev', nu: 'Num', nm: 'Num', dt: 'Deut', de: 'Deut', jos: 'Josh', jdg: 'Judg', jg: 'Judg', ru: 'Ruth', rt: 'Ruth', '1sa': '1Sam', '2sa': '2Sam', '1s': '1Sam', '2s': '2Sam', '1ki': '1Kgs', '2ki': '2Kgs', '1k': '1Kgs', '2k': '2Kgs', '1kings': '1Kgs', '2kings': '2Kgs', '1ch': '1Chr', '2ch': '2Chr', ezr: 'Ezra', ne: 'Neh', est: 'Esth', es: 'Esth', jb: 'Job', psa: 'Ps', psalm: 'Ps', pss: 'Ps', pr: 'Prov', pro: 'Prov', ec: 'Eccl', ecc: 'Eccl', qoh: 'Eccl', qohelet: 'Eccl', so: 'Song', sos: 'Song', cant: 'Song', canticles: 'Song', songofsolomon: 'Song', is: 'Isa', jr: 'Jer', je: 'Jer', la: 'Lam', eze: 'Ezek', ezk: 'Ezek', dn: 'Dan', da: 'Dan', ho: 'Hos', jl: 'Joel', am: 'Amos', ob: 'Obad', jon: 'Jonah', mi: 'Mic', na: 'Nah', hb: 'Hab', zep: 'Zeph', hg: 'Hag', zec: 'Zech', ml: 'Mal' };
  for (const k in extra) add(k, extra[k]);
}
function parseRef(s) {
  s = s.trim();
  const m = /^(.+?)\s*(\d+)?(?:[:.,\s]\s*(\d+))?$/.exec(s);
  if (!m) return null;
  let name = m[1].toLowerCase().replace(/[\s.]/g, '');
  let b = ALIAS[name];
  if (!b) { const k = Object.keys(ALIAS).find(a => a.startsWith(name) && name.length >= 2); if (k) b = ALIAS[k]; }
  if (!b || !STRUCT[b]) return null;
  return { b, c: Math.min(+(m[2] || 1), STRUCT[b].length), v: +(m[3] || 1) };
}
const bookName = (b, cid = 'heb') => { const c = CMAP[cid] || CMAP.heb; const x = c.books.find(y => y.id === b) || CMAP.heb.books.find(y => y.id === b); return x ? x.name : b; };
const refStr = (b, k) => `${bookName(b)} ${k}`;
const shortRef = (b, k) => `${b} ${k}`;

/* ---------------- state + URL ---------------- */
const ST = { corpus: 'heb', q: '', scope: '', ref: { b: 'Gen', c: 1, v: 1 }, tab: 'kwic', rtab: 'parallel', stab: 'lexicon', sid: null, sort: 'canon', res: null, lemma: null };
function hashOf(st) {
  const p = new URLSearchParams();
  if (st.q) { p.set('q', st.q); p.set('c', st.corpus); if (st.scope) p.set('s', st.scope); }
  p.set('r', `${st.ref.b}.${st.ref.c}.${st.ref.v}`);
  if (st.rtab !== 'parallel') p.set('t', st.rtab);
  if (st.lemma) p.set('l', st.lemma.corpus + ':' + st.lemma.key);
  return p.toString();
}
function writeHash() {
  history.replaceState(null, '', '#' + hashOf(ST));
  saveTabs();
}
function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  if (p.get('c') && SEARCHABLE.includes(p.get('c'))) ST.corpus = p.get('c');
  ST.q = p.get('q') || '';
  ST.scope = p.get('s') || '';
  const r = (p.get('r') || '').split('.');
  if (r.length === 3 && STRUCT[r[0]]) ST.ref = { b: r[0], c: +r[1], v: +r[2] };
  if (p.get('t')) { const t = p.get('t'); if (Layout.inSide(t)) ST.stab = t; else ST.rtab = t; }
  if (p.get('l')) { const [c, k] = p.get('l').split(':'); ST.lemma = { corpus: c, key: k }; }
}

/* ---------------- word rendering ---------------- */
let REG = [];  // registry of rendered words for instant details
function regWord(o) { REG.push(o); return REG.length - 1; }
function hebSurface(t) {
  let s = t.replace(/\//g, '');
  if (!S.accents) s = Txt.stripHebAccents(s);
  if (!S.vowels) s = Txt.stripHebAll(s);
  return s;
}
function tl(text, script, morph) { return Txt.translit(text, script, S.tstyle === 'simple', morph); }
/** Hebrew OSHB word [text, lemma, morph, extra] -> html */
function hebWordHTML(w, cls = '', ctx = {}) {
  const i = regWord({ kind: 'heb', w, ctx, b: ctx.b, k: ctx.k, wi: ctx.wi });
  const surf = hebSurface(w[0]);
  const qere = w[3] && w[3].q ? w[3].q : (typeof w[3] === 'string' ? [w[3]] : null);
  let inner = esc(surf);
  if (qere) inner = `<span class="ketiv" title="Ketiv">${esc(Txt.stripHebAll(surf))}</span> <span class="kq" title="Qere">[${esc(hebSurface(qere[0]))}]</span>`;
  if (S.interlinear) {
    const lk = lemKey(w[1]);
    const g = HEBLEX && HEBLEX.lemmas[lk] ? (HEBLEX.lemmas[lk][3] || HEBLEX.lemmas[lk][6].split(/[;,|]/)[0]) : '';
    return `<span class="il"><span class="w ${cls}" data-i="${i}">${inner}</span>${S.translit !== 'off' ? `<span class="g">${esc(tl(w[0], 'hebrew', w[2]))}</span>` : ''}<span class="g">${esc(g)}</span>${S.showParse ? `<span class="p">${esc(w[2])}</span>` : ''}</span>`;
  }
  if (S.translit === 'only') return `<span class="w ${cls}" data-i="${i}" style="font-family:var(--ui);direction:ltr">${esc(tl(w[0], 'hebrew', w[2]))}</span>`;
  return `<span class="w ${cls}" data-i="${i}">${inner}</span>`;
}
function grkWordHTML(w, cls = '') {
  const i = regWord({ kind: 'lxx', w });
  if (S.interlinear) {
    const g = LXXLEM && LXXLEM[w[1]] ? LXXLEM[w[1]][1] : '';
    return `<span class="il"><span class="w ${cls}" data-i="${i}">${esc(w[0])}</span>${S.translit !== 'off' ? `<span class="g">${esc(tl(w[0], 'greek'))}</span>` : ''}<span class="g">${esc((g || '').split(/[;,]/)[0])}</span>${S.showParse ? `<span class="p">${esc(w[2])}</span>` : ''}</span>`;
  }
  if (S.translit === 'only') return `<span class="w ${cls}" data-i="${i}">${esc(tl(w[0], 'greek'))}</span>`;
  return `<span class="w ${cls}" data-i="${i}">${esc(w[0])}</span>`;
}
function joinHeb(words, hl = new Set(), ctx = {}) {
  // words joined by space, except after maqqef
  let out = '';
  words.forEach((w, i) => {
    out += hebWordHTML(w, hl && hl.has(i) ? "hl" : "", ctx.b ? Object.assign({}, ctx, { wi: i }) : ctx);
    if (!w[0].endsWith('־')) out += ' ';
  });
  return out;
}
function plainHTML(text, cid, hlIdx) {
  const sc = CMAP[cid] ? CMAP[cid].script : 'latin';
  if (typeof text !== 'string') return '';
  let s = text;
  if (sc === 'hebrew') { if (!S.accents) s = Txt.stripHebAccents(s); if (!S.vowels) s = Txt.stripHebAll(s); }
  const lx = window.Lexica && Lexica.CORPUS_LANG[cid];
  if (lx) s = s.split(/\s+/).map((t, i) => `<span class="pw${hlIdx && hlIdx.has(i) ? ' hl' : ''}" data-lx="${lx}">${esc(t)}</span>`).join(' ');  // clickable: lexica.js
  else if (hlIdx && hlIdx.size) s = s.split(/\s+/).map((t, i) => hlIdx.has(i) ? `<span class="w hl">${esc(t)}</span>` : esc(t)).join(' ');
  else s = esc(s);
  if (S.translit !== 'off' && ['hebrew', 'greek', 'syriac'].includes(sc)) {
    const x = esc(tl(text, sc));
    return S.translit === 'only' ? `<span style="font-family:var(--ui);direction:ltr;display:block">${x}</span>` : s + `<span class="xl">${x}</span>`;
  }
  return s;
}
function verseHTML(cid, val, hl, ref) {
  if (val == null) return '';
  if (cid === 'heb') return joinHeb(val, hl, ref || {}) + (S.translit === 'under' && !S.interlinear ? `<span class="xl">${esc(val.map(w => tl(w[0], 'hebrew', w[2])).join(' ').replace(/־ /g, '-'))}</span>` : '');
  if (cid === 'lxx') return val.map((w, i) => grkWordHTML(w, hl && hl.has(i) ? 'hl' : '')).join(' ') + (S.translit === 'under' && !S.interlinear ? `<span class="xl">${esc(val.map(w => tl(w[0], 'greek')).join(' '))}</span>` : '');
  if (cid === 'dss') return val.map(([sc, t]) => `<div><b class="muted">${esc(sc)}</b> ${plainHTML(t, 'dss')}</div>`).join('');
  return plainHTML(val, cid, hl);
}

/* ---------------- BHSA syntax names ---------------- */
const SYN_NAMES = {
  function: { Pred: 'predicate', Subj: 'subject', Objc: 'object', Cmpl: 'complement', Adju: 'adjunct', PreC: 'predicate complement', PreO: 'predicate with object suffix', PreS: 'predicate with subject suffix', PtcO: 'participle with object suffix', Conj: 'conjunction', Rela: 'relative', Nega: 'negation', Time: 'time', Loca: 'location', Modi: 'modifier', Intj: 'interjection', Voct: 'vocative', Ques: 'question', Frnt: 'fronted element', Supp: 'supplementary constituent', IntS: 'interjection with subject suffix', NCop: 'negative copula', NCoS: 'negative copula with subject suffix', Exst: 'existence', ExsS: 'existence with subject suffix', ModS: 'modifier with subject suffix', PrAd: 'predicative adjunct', PrcS: 'predicate complement with subject suffix', EPPr: 'enclitic personal pronoun' },
  phrase: { NP: 'noun phrase', VP: 'verb phrase', PP: 'prepositional phrase', CP: 'conjunctive phrase', AdvP: 'adverbial phrase', AdjP: 'adjective phrase', PrNP: 'proper-noun phrase', NegP: 'negative phrase', PPrP: 'personal pronoun phrase', DPrP: 'demonstrative pronoun phrase', IPrP: 'interrogative pronoun phrase', InrP: 'interrogative phrase', InjP: 'interjectional phrase' },
  clause: { Way0: 'wayyiqtol, no explicit subject', WayX: 'wayyiqtol + explicit subject', WQt0: 'weqatal, no explicit subject', WQtX: 'weqatal + explicit subject', WYq0: 'we + yiqtol, no explicit subject', WYqX: 'we + yiqtol + explicit subject', WIm0: 'we + imperative', WImX: 'we + imperative + explicit subject', ZQt0: 'qatal first, no explicit subject', ZQtX: 'qatal first + explicit subject', ZYq0: 'yiqtol first, no explicit subject', ZYqX: 'yiqtol first + explicit subject', ZIm0: 'imperative first', ZImX: 'imperative first + explicit subject', xQt0: 'other element + qatal, no explicit subject', xQtX: 'other element + qatal + explicit subject', xYq0: 'other element + yiqtol, no explicit subject', xYqX: 'other element + yiqtol + explicit subject', xIm0: 'other element + imperative', xImX: 'other element + imperative + explicit subject', XQtl: 'subject + qatal', XYqt: 'subject + yiqtol', XImp: 'subject + imperative', WXQt: 'we + subject + qatal', WXYq: 'we + subject + yiqtol', WXIm: 'we + subject + imperative', WxQ0: 'we + other element + qatal, no explicit subject', WxQX: 'we + other element + qatal + explicit subject', WxY0: 'we + other element + yiqtol, no explicit subject', WxYX: 'we + other element + yiqtol + explicit subject', WxI0: 'we + other element + imperative', WxIX: 'we + other element + imperative + explicit subject', NmCl: 'nominal clause', AjCl: 'adjective clause', Ptcp: 'participle clause', InfC: 'infinitive construct clause', InfA: 'infinitive absolute clause', CPen: 'casus pendens', Ellp: 'ellipsis', Voct: 'vocative clause', MSyn: 'macrosyntactic sign', XPos: 'extraposition', Reop: 'reopening' },
  rela: { Objc: 'object clause', Subj: 'subject clause', Attr: 'attributive clause', Adju: 'adjunct clause', Coor: 'coordinated clause', Cmpl: 'complement clause', Resu: 'resumptive clause', RgRc: 'regens/rectum', PreC: 'predicate-complement clause', ReVo: 'referral to vocative', PrAd: 'predicative adjunct', Spec: 'specification' },
};
let SYNBOOK = {};
const synBook = b => SYNBOOK[b] || (SYNBOOK[b] = getJSON(`syn/${b}.json`).catch(() => null));
function synLine(sy, codes) {
  if (!sy) return '';
  const [fn, pt, ct, rl] = sy.map((x, i) => codes[['function', 'phrase', 'clause', 'rela'][i]][x] || '');
  const parts = [];
  if (fn) parts.push(`<a data-search="function:${esc(fn)}" title="search this phrase function">${esc(SYN_NAMES.function[fn] || fn)}</a>`);
  if (pt) parts.push(esc(SYN_NAMES.phrase[pt] || pt));
  if (ct) parts.push(`clause: <a data-search="clause:${esc(ct)}" title="search this clause type">${esc(SYN_NAMES.clause[ct] || ct)}</a>${rl ? ' (' + esc(SYN_NAMES.rela[rl] || rl) + ')' : ''}`);
  return `<span title="ETCBC BHSA syntax">Syntax: ${parts.join(' · ')}</span>`;
}

/* ---------------- instant details ---------------- */
const details = $('#details');
async function showDetails(o, pin) {
  if (!o) return;
  if (o.kind === 'heb') {
    await hebLex();
    const w = o.w;
    const parts = w[1].split('/');
    const lk = lemKey(w[1]);
    const L = HEBLEX.lemmas[lk];
    const R = L && L[5] ? HEBLEX.roots[L[5]] : null;
    const pref = parts.slice(0, -1).map(p => ({ b: 'בְּ', c: 'וְ', d: 'הַ', i: 'הֲ', k: 'כְּ', l: 'לְ', m: 'מִן', s: 'שֶׁ' }[p] || p)).join(' + ');
    const q = w[3] && w[3].q;
    details.innerHTML = `<span class="d-word">${esc(hebSurface(w[0]))}</span>
      <span class="d-x">${esc(tl(w[0], 'hebrew', w[2]))}</span>
      <span class="d-parse">${Gloss.explainHTML(Morph.describeHeb(w[2]))}</span>
      ${L ? `<span>Lemma: <a data-lemma="heb:${lk}"><span class="d-word" style="font-size:1.2em">${esc(L[0])}</span></a> <span class="d-x">${esc(L[1])}</span> “${esc(L[3] || L[6].split(' | ')[0].slice(0, 80))}” <span class="muted">H${esc(lk)} · ${L[7]}×</span></span>` : ''}
      ${R ? `<span>Root: <a data-root="${esc(R[0])}"><span class="d-word" style="font-size:1.2em">${esc(R[0])}</span></a></span>` : ''}
      ${pref ? `<span class="muted">prefix: ${esc(pref)}</span>` : ''}
      ${q ? `<span>Qere: <span class="d-word" style="font-size:1.2em">${esc(hebSurface(q[0]))}</span> <span class="muted">${esc(Morph.describeHeb(q[2].split(' ').pop()))}</span></span>` : ''}
      ${w[3] && w[3].n ? `<span class="muted" title="${esc(w[3].n.join('\n'))}">note: ${esc(w[3].n[0].slice(0, 90))}</span>` : ''}
      <span class="muted">${esc(w[2])}</span><span class="syn"></span>`;
    if (o.b && o.k && o.wi !== undefined) synBook(o.b).then(d => { const sy = d && d.v[o.k] && d.v[o.k][o.wi]; const el = $('.syn', details); if (el && sy) el.innerHTML = synLine(sy, d.codes); });
    if (pin && lk) { if (PHONE()) wordSheet(`heb:${lk}`); else openLemma('heb', lk); }
  } else if (o.kind === 'lxx') {
    await lxxLem();
    const w = o.w, L = LXXLEM[w[1]] || [];
    details.innerHTML = `<span class="d-grk">${esc(w[0])}</span> <span class="d-x">${esc(tl(w[0], 'greek'))}</span>
      <span class="d-parse">${Gloss.explainHTML(Morph.describeGrk(w[2] || ''))}</span>
      <span>Lemma: <a data-lemma="lxx:${w[1]}"><span class="d-grk">${esc(L[0] || '')}</span></a> “${esc(L[1] || '')}” <span class="muted">${esc(L[2] || '')}</span></span>
      <span class="muted">${esc(w[2] || '')}</span>`;
    if (pin) { if (PHONE()) wordSheet(`lxx:${w[1]}`); else openLemma('lxx', String(w[1])); }
  }
}
/** phone: the details bar becomes a bottom sheet with a button to the full word study */
function wordSheet(lemma) {
  details.insertAdjacentHTML('afterbegin', `<button type="button" class="icon sheet-x" aria-label="Close">✕</button>`);
  details.insertAdjacentHTML('beforeend', `<button type="button" class="primary sheet-go" data-lemma="${esc(lemma)}">Word study →</button>`);
  document.body.classList.add('det-open');
  details.scrollTop = 0;
}
document.addEventListener('mouseover', e => {
  if (PHONE()) return;  // a tap also fires mouseover; the click handler shows the sheet
  const el = e.target.closest('.w[data-i]');
  if (el) showDetails(REG[+el.dataset.i]);
});
document.addEventListener('click', e => {
  const w = e.target.closest('.w[data-i]');
  if (w && !e.target.closest('.kwic')) { e.preventDefault(); $$('.w.sel').forEach(x => x.classList.remove('sel')); w.classList.add('sel'); showDetails(REG[+w.dataset.i], true); return; }
  const a = e.target.closest('[data-lemma]');
  if (a) { const [c, k] = a.dataset.lemma.split(':'); openLemma(c, k); return; }
  const r = e.target.closest('[data-root]');
  if (r) { runSearch('heb', 'root:' + r.dataset.root); return; }
  const ref = e.target.closest('[data-ref]');
  if (ref) { const x = parseOsis(ref.dataset.ref); if (x) gotoRef(x.b, x.c, x.v); return; }
  if (e.target.closest('[data-open-lexica]') && window.Lexica) { Lexica.openBrowser(); return; }
  const sq = e.target.closest('[data-search]');
  if (sq) { runSearch(sq.dataset.corpus || ST.corpus, sq.dataset.search); return; }
});
function parseOsis(s) {
  const m = /^(\w+)\.(\d+)(?:\.(\d+))?/.exec(s.split('-')[0]);
  if (!m) return null;
  return { b: m[1], c: +m[2], v: +(m[3] || 1) };
}

/* ---------------- search ---------------- */
/** Query text as HTML with right-to-left runs isolated, so "lemma:דבר ~3" doesn't get reordered. */
function qHTML(q) { return esc(q).replace(/[\u0590-\u05FF\u0700-\u074F]+(?:[\s־]+[\u0590-\u05FF\u0700-\u074F]+)*/g, m => `<bdi>${m}</bdi>`); }
const FIELD_NAMES = { word: 'form', lemma: 'lemma', root: 'root', gloss: 'gloss', pos: 'part of speech', stem: 'stem', form: 'verb form', person: 'person', gender: 'gender', number: 'number', state: 'state', pgn: 'PGN', suffix: 'suffix', prefix: 'prefix', lang: 'language', freq: 'lemma frequency', morph: 'morph code', strong: 'Strong\'s', tense: 'tense', voice: 'voice', mood: 'mood', case: 'case' };
/** Plain-language reading of the parsed query, plus a hint for the most common slip:
    field conditions separated by spaces are separate, consecutive words. */
function renderPlan(plan, q, homs) {
  const el = $('#qplan');
  if (!plan || !plan.length) { el.hidden = true; return; }
  const cond = c => {
    const v = c.vals.join(' or ');
    if (/^=\d+$/.test(c.vals[0] || '')) return `${c.neg ? 'not ' : ''}same ${c.key} as word ${c.vals[0].slice(1)}`;
    return `${c.neg ? 'not ' : ''}${FIELD_NAMES[c.key] || c.key} <b>${qHTML(v)}</b>`;
  };
  const parts = plan.map((t, i) => {
    const g = !i ? '' : t.gap && t.gap.any ? ' · anywhere in the same verse: ' : t.gap && t.gap.near !== undefined ? ` · within ${t.gap.near} words before or after (across verses): ` : t.gap && t.gap.verses !== undefined ? ` · within ${t.gap.verses} verse${t.gap.verses === 1 ? '' : 's'} before or after: ` : t.gap && t.gap.max > 1 ? ` · within ${t.gap.max} words after: ` : ' · then the next word: ';
    return `${g}<span class="qw">word ${i + 1}: ${t.conds.map(cond).join(' + ')}</span>`;
  }).join('');
  let hint = '';
  // top-level, space-separated terms that are all field conditions (no brackets, quotes or operators)
  if (plan.length > 1 && !/[\[\]"&~]/.test(q) && q.trim().split(/\s+/).every(x => /^!?[a-z]+:/i.test(x))) {
    const one = '[' + q.trim().split(/\s+/).join(' ') + ']';
    hint = ` <span class="qhint">These are ${plan.length} words in a row. For one word that meets every condition, search <a data-q="${esc(one)}">${qHTML(one)}</a>.</span>`;
  }
  // one consonantal lemma, several dictionary words: offer each one
  for (const h of homs || []) {
    const only = k => q.replace(/(^|[\s\[+])((?:lemma|l|lex):)([^\s\]+]+)/g, (m, p, f, vs) => p + f + vs.split('|').map(x => (x === h.v ? k : x)).join('|'));
    hint += ` <span class="qhint"><bdi>${esc(h.v)}</bdi> is ${h.keys.length} dictionary words; all are included. Only: ${h.keys.map(([k, w, pos, gl, n]) => `<a data-q="${esc(only(k))}" title="H${esc(k)}"><bdi>${esc(w)}</bdi> ${esc(gl || pos)} (${n})</a>`).join(' · ')}</span>`;
  }
  el.innerHTML = `<span class="muted">Searching for</span> ${parts}${hint}`;
  el.hidden = false;
  $$('[data-q]', el).forEach(a => { a.onclick = () => runSearch(ST.corpus, a.dataset.q); });
}
const statusEl = $('#status');
function setStatus(html) { statusEl.innerHTML = html; }
let HINT = '';
const setNavCount = n => { const el = $('#mnavCount'); if (el) el.textContent = n ? (n > 9999 ? Math.round(n / 1000) + 'k' : n.toLocaleString()) : ''; };
async function runSearch(corpus, q, opts = {}) {
  HINT = opts.hint || '';
  if (corpus) ST.corpus = corpus;
  if (q !== undefined) ST.q = q;
  if (![...$('#corpus').options].some(o => o.value === ST.corpus)) fillCorpus();
  $('#corpus').value = ST.corpus; $('#q').value = ST.q;
  if (opts.scope !== undefined) { ST.scope = opts.scope; $('#scope').value = ST.scope; }
  if (!ST.q.trim()) return;
  setView('results');
  if (!opts.quiet) addHistory(ST.corpus, ST.q, ST.scope);
  writeHash();
  setStatus('<span class="spinner"></span> searching…');
  const myTab = ACTIVE;
  $('#welcome') && ($('#welcome').hidden = true);
  const t0 = performance.now();
  try {
    const res = await rpc('search', { corpus: ST.corpus, query: ST.q, scope: scopeBooks(ST.scope), recon: S.dssRecon }, (p, c) => myTab === ACTIVE && setStatus(`<span class="spinner"></span> loading ${esc(CMAP[c].name)} ${Math.round(p * 100)}%`));
    if (myTab !== ACTIVE) { TCACHE.delete(myTab); return; }  // the tab was switched away meanwhile: search again when it comes back
    if (res.error) { ST.res = null; $('#resultsBody').innerHTML = `<div class="err">${esc(res.error)}</div>`; setStatus(''); $('#qplan').hidden = true; return; }
    ST.sid = res.sid; ST.res = res; ST.sort = 'canon'; $('#sortSel').value = 'canon';
    renderPlan(res.plan, ST.q, res.lemmaMatches);
    const secs = ((performance.now() - t0) / 1000).toFixed(2);
    const rn = res.reconMode ? ` · <span title="Dead Sea Scrolls: which reconstructed words are searched is set under Settings (⚙).">${res.reconSkipped ? `${res.reconSkipped.toLocaleString()} ${res.reconMode === 'none' ? 'partly or wholly' : 'wholly'} reconstructed matches left out` : ''}${res.reconSkipped && res.reconPartial ? '; ' : ''}${res.reconPartial ? `${res.reconPartial.toLocaleString()} hits are partly reconstructed` : ''}</span>` : '';
    setNavCount(res.total);
    setStatus(`<b>${res.total.toLocaleString()}</b> hits in <b>${res.verses.toLocaleString()}</b> verses${res.capped ? ' (capped)' : ''} · ${secs}s${rn}`);
    renderResults();
  } catch (err) {
    $('#resultsBody').innerHTML = `<div class="err">${esc(err.message)}</div>`; setStatus('');
  }
}
const isLatin = q => /[a-z]/i.test(q) && !/[\u0590-\u05FF\u0370-\u03FF\u1F00-\u1FFF\u0700-\u074F]/.test(q);
const hasSyntax = q => /\b[a-z]+:|[\[\]~&|!]/i.test(q);
const ENGLISH_NAME = c => CMAP[c] ? CMAP[c].name.replace(/ \(.*\)$/, '') : c;
function suggestions(q, corpus) {
  const out = [];
  const words = q.trim().split(/\s+/);
  if (isLatin(q) && !hasSyntax(q)) {
    if (CMAP[corpus].script !== 'latin') out.push(`<li><a data-corpus="${S.simpleEn}" data-search="${esc(q)}">Search the ${esc(ENGLISH_NAME(S.simpleEn))} for “${esc(q)}”</a></li>`);
    if (corpus !== 'heb' && words.length === 1) out.push(`<li><a data-corpus="heb" data-search="gloss:${esc(q)}">Find the Hebrew words that mean “${esc(q)}”</a></li>`);
    if (words.length > 1) out.push(`<li><a data-corpus="${esc(corpus)}" data-search="${esc(words.join(' & '))}">Find verses with all of these words, in any order</a></li>`);
    for (const c of ['kjv', 'bsb', 'jps', 'web'].filter(c => c !== corpus && c !== S.simpleEn && CMAP[c]).slice(0, 2)) out.push(`<li><a data-corpus="${c}" data-search="${esc(q)}">Try the ${esc(ENGLISH_NAME(c))} instead (wording differs between translations)</a></li>`);
  } else out.push('<li>Check the spelling, try fewer conditions, or use a wildcard: <code>*</code> for any letters.</li>');
  return `<ul class="sugg">${out.join('')}</ul>`;
}
/** Understand what a beginner typed: a verse reference, a word in another script, or English. */
function interpretQuery(corpus, q) {
  const t = q.trim();
  if (!t) return { corpus, q };
  if (/\d/.test(t) && !hasSyntax(t.replace(/(\d)\s*:\s*(\d)/g, '$1.$2'))) {
    const r = parseRef(t);
    if (r) return { ref: r };
  }
  // plain words such as "niphal ברא" or "imperative plural": read as one grammatical word
  const nat = !hasSyntax(t) && window.QAssist && QAssist.naturalize(corpus, t);
  if (nat) return { corpus: nat.corpus, q: nat.q, hint: `Read “${esc(t)}” as ${esc(nat.desc)}: <code>${qHTML(nat.q)}</code>. <a data-corpus="${esc(corpus)}" data-search="${esc('"' + t + '"')}">Search the exact words instead →</a>` };
  if (hasSyntax(t)) return { corpus, q: t };
  const heb = /[\u05D0-\u05EA]/.test(t), grk = /[\u0370-\u03FF\u1F00-\u1FFF]/.test(t), syr = /[\u0710-\u074F]/.test(t);
  const script = CMAP[corpus].script;
  if (heb && SIMPLE() && words2(t) === 1 && !/[\u0591-\u05C7*?]/.test(t)) return { corpus: 'heb', q: 'lemma:' + t, hint: `Showing every form of ${esc(t)}, with prefixes and suffixes. <a data-corpus="heb" data-search="${esc(t)}">Only this exact spelling →</a>`, fallback: t };
  if (heb && !['hebrew', 'aramaic'].includes(script) && !['tg', 'tgpj', 'sp', 'dss', 'mam'].includes(corpus)) return { corpus: 'heb', q: t, hint: `Searching the Hebrew Bible because you typed Hebrew letters.` };
  if (grk && corpus !== 'lxx') return { corpus: 'lxx', q: t, hint: 'Searching the Septuagint because you typed Greek letters.' };
  if (syr && corpus !== 'syr') return { corpus: 'syr', q: t };
  if (isLatin(t) && CMAP[corpus].script !== 'latin') {
    const words = t.split(/\s+/);
    if (SIMPLE()) return { corpus: S.simpleEn, q: t, hint: `Showing “${esc(t)}” in the ${esc(ENGLISH_NAME(S.simpleEn))}.${words.length === 1 ? ` <a data-corpus="heb" data-search="gloss:${esc(t)}">See the Hebrew words behind “${esc(t)}” →</a>` : ''}` };
    if (words.length === 1) return { corpus, q: 'gloss:' + t, hint: `Searching for words whose English meaning is “${esc(t)}”. <a data-corpus="${S.simpleEn}" data-search="${esc(t)}">Search the ${esc(ENGLISH_NAME(S.simpleEn))} text instead →</a>` };
  }
  if (SIMPLE() && isLatin(t) && words2(t) > 1 && CMAP[corpus].script === 'latin') return { corpus, q: t, fallbackAll: true };
  return { corpus, q: t };
}
const words2 = t => t.split(/\s+/).length;
async function smartSearch(corpus, q, scope) {
  const r = interpretQuery(corpus, q);
  if (r.ref) {
    $('#q').value = '';
    gotoRef(r.ref.b, r.ref.c, r.ref.v);
    setStatus(`Opened <b>${esc(bookName(r.ref.b))} ${r.ref.c}:${r.ref.v}</b>. Type a word to search.`);
    return;
  }
  await runSearch(r.corpus, r.q, { scope, hint: r.hint });
  if (r.fallback && (!ST.res || ST.res.total === 0)) await runSearch(r.corpus, r.fallback, { scope });
  if (r.fallbackAll && ST.res && ST.res.total === 0) await runSearch(r.corpus, r.q.trim().split(/\s+/).join(' & '), { scope, hint: `No verse has exactly “${esc(r.q)}”, so here are verses with all of those words.` });
}
let kwicRows = [], kwicFrom = 0, curHit = -1;
async function renderResults() {
  $$('#results .pane-tabs [data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === ST.tab));
  const body = $('#resultsBody');
  if (!ST.res) return;
  if (ST.res.total === 0) { body.innerHTML = `<div class="empty">No results for <code>${esc(ST.q)}</code> in ${esc(CMAP[ST.corpus].name)}.${suggestions(ST.q, ST.corpus)} <a id="helpLink">Search help</a></div>`; $('#helpLink').onclick = openHelp; return; }
  if (ST.tab === 'analysis') return renderAnalysis();
  kwicRows = []; kwicFrom = 0; curHit = -1;
  body.innerHTML = '';
  body.scrollTop = 0;
  if ((ST.corpus === 'heb' || ST.corpus === 'lxx') && SIMPLE()) await (ST.corpus === 'heb' ? hebLex() : lxxLem());
  await moreRows();
  if (HINT) body.insertAdjacentHTML('afterbegin', `<div class="hint">${HINT}</div>`);
}
async function moreRows() {
  const body = $('#resultsBody');
  const myTab = ACTIVE;
  const page = await rpc('page', { sid: ST.sid, from: kwicFrom, count: 150, sort: ST.sort });
  if (myTab !== ACTIVE) return;
  if (page.error) { if (page.error === 'expired' && ST.q) runSearch(undefined, undefined, { quiet: true }); return; }
  const startIdx = kwicRows.length;
  kwicRows.push(...page.rows);
  kwicFrom += page.rows.length;
  const rtl = CMAP[ST.corpus].dir === 'rtl';
  const cls = SCRIPT_CLASS(ST.corpus);
  if (ST.tab === 'kwic') {
    let tbl = $('table.kwic', body);
    if (!tbl) { body.innerHTML = `<table class="kwic ${rtl ? 'rtl' : 'ltr'}"><colgroup><col class="c-ref"><col><col class="c-kw"><col></colgroup><tbody></tbody></table><div class="more"></div>`; tbl = $('table.kwic', body); }
    tbl.style.direction = rtl ? 'rtl' : 'ltr';
    const tb = $('tbody', tbl);
    const html = page.rows.map((r, j) => {
      const i = startIdx + j;
      const kwset = new Set(r.kw);
      const ctx = S.ctx;
      const W = (a, b) => r.words.slice(Math.max(0, a), Math.max(0, b)).map((w, k) => wordForKwic(w, kwset.has(a + k) ? 'hl' : '', Math.max(0, a) + k, kwset)).join(' ');
      const last = r.last - r.first <= 3 ? r.last : r.first;
      const left = W(r.first - ctx, r.first), kw = r.words.slice(r.first, last + 1).map((w, k) => wordForKwic(w, kwset.has(r.first + k) ? 'hl' : '', r.first + k, kwset, true)).join(' '), right = W(last + 1, Math.max(last + 1 + ctx, r.last + 2));
      return `<tr data-h="${i}"><td class="ref">${esc(shortRef(r.b, r.k))}${r.k2 ? '–' + esc(r.k2.split(':')[0] === r.k.split(':')[0] ? r.k2.split(':')[1] : r.k2) : ''}${r.sc ? `<br><span class="muted">${esc(r.sc)}</span>` : ''}</td><td class="lc ${cls}"><div class="clip" style="display:flex;justify-content:flex-end;overflow:hidden"><span style="white-space:nowrap">${left}</span></div></td><td class="kw ${cls}">${kw}</td><td class="rc ${cls}"><div class="clip" style="display:flex;justify-content:flex-start;overflow:hidden"><span style="white-space:nowrap">${right}</span></div></td></tr>`;
    }).join('');
    tb.insertAdjacentHTML('beforeend', html);
  } else {
    let list = $('.vlist', body);
    if (!list) { body.innerHTML = '<div class="vlist"></div><div class="more"></div>'; list = $('.vlist', body); }
    const tr = transFor(ST.corpus);
    const html = page.rows.map((r, j) => `<div class="v" data-h="${startIdx + j}"><span class="ref">${esc(refStr(r.b, r.k))}${r.k2 ? '–' + esc(r.k2) : ''}${r.sc ? ' · ' + esc(r.sc) : ''}</span><span class="${cls}">${verseHTML(ST.corpus, ST.corpus === 'heb' || ST.corpus === 'lxx' ? r.words.map(w => ST.corpus === 'heb' ? [w[0], w[1], w[2], w[3] ? { q: [w[3], '', ''] } : undefined].filter(x => x !== undefined) : w) : r.words.map(w => w[0]).join(' '), new Set(r.kw))}</span>${tr ? `<div class="tr" data-tr="${esc(r.b)}|${esc(r.k)}"></div>` : ''}</div>`).join('');
    list.insertAdjacentHTML('beforeend', html);
    if (tr) fillTranslations(list, tr);
  }
  const more = $('.more', body);
  more.innerHTML = kwicFrom < page.total ? `<button id="moreBtn">Show more (${(page.total - kwicFrom).toLocaleString()} left)</button>` : `<span class="muted">${page.total.toLocaleString()} results</span>`;
  const mb = $('#moreBtn'); if (mb) mb.onclick = moreRows;
}
function wordForKwic(w, cls, idx, kwset, inKw) {
  if (ST.corpus === 'heb') {
    const ww = [w[0], w[1], w[2]]; if (w[3]) ww.push({ q: [w[3], '', ''] });
    let h = hebWordHTML(ww, cls);
    if (inKw && cls && SIMPLE()) { const g = glossOf(w[1]); if (g) h += `<span class="parse gl">“${esc(g)}”</span>`; }
    if (inKw && cls && S.showParse && !SIMPLE()) h += `<span class="parse">${Gloss.explainHTML(Morph.describeHeb(w[2]))}</span>`;
    return h;
  }
  if (ST.corpus === 'lxx') {
    let h = grkWordHTML(w, cls);
    if (inKw && cls && SIMPLE() && LXXLEM && LXXLEM[w[1]] && LXXLEM[w[1]][1]) h += `<span class="parse gl">“${esc(LXXLEM[w[1]][1].split(/[;,]/)[0])}”</span>`;
    if (inKw && cls && S.showParse && !SIMPLE()) h += `<span class="parse">${Gloss.explainHTML(Morph.describeGrk(w[2]))}</span>`;
    return h;
  }
  const sc = CMAP[ST.corpus].script;
  const t = S.translit === 'only' && ['hebrew', 'greek', 'syriac'].includes(sc) ? tl(w[0], sc) : w[0];
  return `<span class="${cls ? 'w ' + cls : ''}">${esc(t)}</span>`;
}
function glossOf(lemmaStr) {
  if (!HEBLEX || !lemmaStr) return '';
  const L = HEBLEX.lemmas[lemKey(lemmaStr)];
  return L ? (L[3] || (L[6] || '').split(/[;,|]/)[0]).slice(0, 40) : '';
}
function transFor(cid) {
  if (S.trans === 'none') return null;
  if (S.trans !== 'auto') return S.trans;
  return { heb: 'jps', mam: 'jps', sp: 'jps', dss: 'jps', lxx: 'brenton', tg: 'tgen', tgpj: 'tgpjen', syr: 'web', vul: 'dra' }[cid] || null;
}
async function fillTranslations(root, tr) {
  for (const el of $$('[data-tr]', root)) {
    if (el.dataset.done) continue; el.dataset.done = 1;
    const [b, k] = el.dataset.tr.split('|');
    const mt = (CMAP[ST.corpus].books.find(x => x.id === b) || {}).mt || b;
    loadBook(tr, mt).then(d => { el.textContent = d && d.v[k] ? d.v[k] : ''; });
  }
}
$('#resultsBody').addEventListener('click', e => {
  const tr = e.target.closest('[data-h]');
  if (!tr) return;
  selectHit(+tr.dataset.h);
});
function selectHit(i) {
  const r = kwicRows[i]; if (!r) return;
  curHit = i;
  $$('#resultsBody .cur').forEach(x => x.classList.remove('cur'));
  const el = $(`#resultsBody [data-h="${i}"]`); if (el) { el.classList.add('cur'); el.scrollIntoView({ block: 'nearest' }); }
  const mt = (CMAP[ST.corpus].books.find(x => x.id === r.b) || {}).mt || r.b;
  const [c, v] = r.k.split(':').map(Number);
  if (STRUCT[mt]) gotoRef(mt, c, v, { hl: { corpus: ST.corpus, idx: new Set(r.kw) } });
  const total = ST.res ? ST.res.total : kwicRows.length;
  $('#mhit .mh-n').textContent = `Hit ${(i + 1).toLocaleString()} of ${total.toLocaleString()}`;
  $('#mhit').hidden = false;
}

/* ---------------- analysis ---------------- */
async function renderAnalysis() {
  const body = $('#resultsBody');
  const st = ST.res.stats;
  const rtl = CMAP[ST.corpus].dir === 'rtl';
  const cls = SCRIPT_CLASS(ST.corpus);
  const per = $('#perTok') && $('#perTok').checked;
  const max = Math.max(...st.byBook.map(x => per ? x[1] / x[2] : x[1]));
  const bars = st.byBook.map(([b, n, tok]) => { const val = per ? n / tok : n; return `<span class="bk" data-book="${esc(b)}">${esc(bookName(b, ST.corpus))}</span><div class="bar" style="width:${(100 * val / max).toFixed(1)}%"></div><span class="n">${per ? (val * 10000).toFixed(1) : n}</span>`; }).join('');
  await (ST.corpus === 'heb' ? hebLex() : ST.corpus === 'lxx' ? lxxLem() : Promise.resolve());
  const lemName = k => ST.corpus === 'heb' ? (HEBLEX.lemmas[k] ? `<span class="he" style="font-size:1.1em">${esc(HEBLEX.lemmas[k][0])}</span> <span class="muted">${esc(HEBLEX.lemmas[k][3] || '')}</span>` : esc(k)) : (LXXLEM && LXXLEM[k] ? `<span class="gr">${esc(LXXLEM[k][0])}</span> <span class="muted">${esc((LXXLEM[k][1] || '').slice(0, 30))}</span>` : esc(k));
  const desc = m => ST.corpus === 'heb' ? Morph.describeHeb(m) : Morph.describeGrk(m);
  let matrix = '';
  if (st.verbMatrix && Object.keys(st.verbMatrix).length) {
    const forms = ['perfect', 'weqatal', 'imperfect', 'wayyiqtol', 'cohortative', 'jussive', 'imperative', 'participle', 'passive participle', 'infinitive construct', 'infinitive absolute'];
    const usedF = forms.filter(f => Object.values(st.verbMatrix).some(r => r[f]));
    const mx = Math.max(...Object.values(st.verbMatrix).flatMap(r => Object.values(r)));
    matrix = `<div class="card wide"><h3>Verb stems × forms</h3><div style="overflow:auto"><table class="t mat"><tr><th></th>${usedF.map(f => `<th>${esc(f.replace('infinitive', 'inf.').replace('participle', 'ptc.'))}</th>`).join('')}<th>total</th></tr>${Object.entries(st.verbMatrix).sort((a, b) => sum(b[1]) - sum(a[1])).map(([s, r]) => `<tr><th>${esc(s)}</th>${usedF.map(f => r[f] ? `<td class="heat click" data-search="${esc(refine(`stem:${s.replace(' ', '-')}+form:${f.replace(/ /g, '-')}`))}" style="background:rgba(138,75,22,${(0.1 + 0.6 * r[f] / mx).toFixed(2)});cursor:pointer">${r[f]}</td>` : '<td class="z">·</td>').join('')}<td class="n">${sum(r)}</td></tr>`).join('')}</table></div><div class="muted">Click a cell to narrow the search to that stem and form.</div></div>`;
  }
  body.innerHTML = `<div class="an">
    <div class="card wide"><h3>Distribution by book <label class="muted" style="font-weight:400"><input type="checkbox" id="perTok" ${per ? 'checked' : ''}> per 10,000 words</label></h3><div class="bars">${bars}</div></div>
    ${matrix}
    <div class="card"><h3>Forms</h3><table class="t">${st.forms.map(([f, n]) => `<tr class="click" data-search="${esc(ST.corpus === 'heb' ? f.replace(/[֑-ֽ֯]/g, '') : f)}"><td class="${cls}" style="font-size:1em">${esc(f)}</td>${S.translit !== 'off' && CMAP[ST.corpus].script !== 'latin' ? `<td class="muted">${esc(tl(f, CMAP[ST.corpus].script))}</td>` : ''}<td class="n">${n}</td></tr>`).join('')}</table></div>
    ${st.lemmas.length ? `<div class="card"><h3>Lemmas</h3><table class="t"><tr><th>lemma</th><th class="n">hits</th><th class="n">total</th></tr>${st.lemmas.map(([k, n, tot]) => `<tr class="click" data-lemma="${ST.corpus}:${esc(k)}"><td>${lemName(k)}</td><td class="n">${n}</td><td class="n">${tot}</td></tr>`).join('')}</table></div>` : ''}
    ${st.syntax && (st.syntax.functions.length || st.syntax.clauses.length) ? `<div class="card"><h3>Syntax (BHSA)</h3><table class="t"><tr><th>phrase function</th><th class="n">hits</th></tr>${st.syntax.functions.map(([f, n]) => `<tr class="click" data-search="${esc(refine('function:' + f))}"><td>${esc(SYN_NAMES.function[f] || f)} <span class="muted">${esc(f)}</span></td><td class="n">${n}</td></tr>`).join('')}<tr><th>clause type</th><th class="n">hits</th></tr>${st.syntax.clauses.map(([c, n]) => `<tr class="click" data-search="${esc(refine('clause:' + c))}"><td>${esc(SYN_NAMES.clause[c] || c)} <span class="muted">${esc(c)}</span></td><td class="n">${n}</td></tr>`).join('')}</table></div>` : ''}
    ${st.morphs.length ? `<div class="card"><h3>Parsings</h3><table class="t">${st.morphs.map(([m, n]) => `<tr class="click" data-search="${esc(refine('morph:' + m))}"><td>${esc(desc(m))}</td><td class="muted">${esc(m)}</td><td class="n">${n}</td></tr>`).join('')}</table></div>` : ''}
    <div class="card"><h3>Collocates <select id="colWin"><option value="1">±1</option><option value="3">±3</option><option value="5" selected>±5</option><option value="10">±10</option><option value="99">verse</option></select> <button id="colRun">Compute</button></h3><div id="colOut" class="muted">Words that occur near your hits more often than chance (log-likelihood).</div></div>
    <div class="card"><h3>Translation equivalents <select id="eqT">${['heb', 'lxx', 'tg', 'syr', 'vul', 'tgpj', 'jps'].filter(c => c !== ST.corpus && CMAP[c]).map(c => `<option value="${c}">${esc(CMAP[c].name)}</option>`).join('')}</select> <button id="eqRun">Compute</button></h3><div id="eqOut" class="muted">Which words of another version appear in the same verses (Dice score). Shows how a word or construction is rendered.</div></div>
  </div>`;
  $('#perTok').onchange = renderAnalysis;
  $$('.bars .bk', body).forEach(el => el.onclick = () => runSearch(ST.corpus, ST.q, { scope: el.dataset.book }));
  $('#colRun').onclick = async () => {
    $('#colOut').innerHTML = '<span class="spinner"></span>';
    const r = await rpc('collocates', { sid: ST.sid, window: +$('#colWin').value });
    $('#colOut').innerHTML = `<table class="t"><tr><th>${r.by}</th><th class="n">near</th><th class="n">total</th><th class="n">LL</th></tr>${r.rows.slice(0, 40).map(([k, n, f, ll]) => `<tr class="click" ${r.by === 'lemma' ? `data-search="${esc(refine('', '&', 'lemma:' + k))}"` : `data-search="${esc(ST.q + ' & ' + k)}"`}><td>${r.by === 'lemma' ? lemName(k) : `<span class="${cls}">${esc(k)}</span>`}</td><td class="n">${n}</td><td class="n">${f}</td><td class="n">${ll}</td></tr>`).join('')}</table>`;
  };
  $('#eqRun').onclick = async () => {
    const tgt = $('#eqT').value;
    $('#eqOut').innerHTML = '<span class="spinner"></span> loading ' + esc(CMAP[tgt].name) + '…';
    const r = await rpc('equivalents', { sid: ST.sid, target: tgt }, p => { $('#eqOut').innerHTML = `<span class="spinner"></span> loading ${Math.round(p * 100)}%`; });
    $('#eqOut').innerHTML = eqTable(r, tgt);
  };
}
const sum = o => Object.values(o).reduce((a, b) => a + b, 0);
function refine(cond, sep, extra) {
  // add a condition to the first term of the current query
  const q = ST.q.trim();
  if (extra) return q + ' ' + (sep || '&') + ' ' + extra;
  if (/^\[/.test(q)) return q.replace(/\]/, ' ' + cond + ']');
  const first = q.split(/\s+/)[0];
  return q.replace(first, first + '+' + cond);
}
function eqTable(r, tgt) {
  if (!r.rows || !r.rows.length) return '<span class="muted">No aligned verses.</span>';
  const name = k => {
    if (r.by === 'lemma' && tgt === 'heb' && HEBLEX) return HEBLEX.lemmas[k] ? `<span class="he">${esc(HEBLEX.lemmas[k][0])}</span> <span class="muted">${esc(HEBLEX.lemmas[k][3])}</span>` : esc(k);
    if (r.by === 'lemma' && tgt === 'lxx' && LXXLEM) return LXXLEM[k] ? `<span class="gr">${esc(LXXLEM[k][0])}</span> <span class="muted">${esc((LXXLEM[k][1] || '').slice(0, 30))}</span>` : esc(k);
    return `<span class="${SCRIPT_CLASS(tgt)}">${esc(k)}</span>`;
  };
  if (tgt === 'heb') hebLex(); if (tgt === 'lxx') lxxLem();
  return `<div class="muted">${r.verses} aligned verses in ${esc(CMAP[tgt].name)}</div><table class="t"><tr><th>${r.by}</th><th class="n">verses</th><th class="n">total</th><th class="n">Dice</th></tr>${r.rows.map(([k, n, f, d]) => `<tr class="click" data-corpus="${tgt}" data-search="${esc(r.by === 'lemma' ? 'lemma:' + (tgt === 'lxx' && LXXLEM && LXXLEM[k] ? LXXLEM[k][0] : k) : k)}"><td>${name(k)}</td><td class="n">${n}</td><td class="n">${f}</td><td class="n">${d}</td></tr>`).join('')}</table>`;
}

/* ---------------- reader ---------------- */
let readerHL = null;
async function gotoRef(b, c, v, opts = {}) {
  ST.ref = { b, c, v: v || 1 };
  readerHL = opts.hl || null;
  writeHash();
  $('#goto').value = `${bookName(b)} ${c}:${v || 1}`;
  if (ST.rtab === 'lexicon' && !opts.keepTab && !Layout.inSide('parallel')) ST.rtab = 'parallel';
  if (!opts.hl) $('#mhit').hidden = true;
  setView('reader');
  renderReader(true);
}
/* The reader views live in two zones: the reader pane and an optional side pane (js/layout.js),
   so that, say, the lexicon can stay open next to the text. Each view is in exactly one zone. */
const VIEWS = ['parallel', 'witness', 'lexicon', 'xref', 'tools'];
const viewsIn = zone => VIEWS.filter(v => (zone === 'side') === Layout.inSide(v) && !(SIMPLE() && (v === 'witness' || v === 'tools')));
/** Show reader view `v` in whichever pane holds it. */
function showView(v, scroll) {
  if (Layout.inSide(v)) { ST.stab = v; Layout.expand('side'); renderZone('side', scroll); }
  else { ST.rtab = v; Layout.expand('reader'); renderZone('reader', scroll); }
  writeHash();
}
async function renderReader(scroll) {
  REG = REG.length > 300000 ? [] : REG;
  renderZone('reader', scroll);
  if (Layout.sideVisible()) renderZone('side', scroll);
}
function renderZone(zone, scroll) {
  const side = zone === 'side', key = side ? 'stab' : 'rtab', avail = viewsIn(zone);
  if (!avail.includes(ST[key])) ST[key] = avail[0];
  $$(`#${zone} .pane-tabs [data-rtab]`).forEach(b => b.classList.toggle('on', b.dataset.rtab === ST[key]));
  const body = side ? $('#sideBody') : $('#readerBody'), v = ST[key];
  if (!v) { body.innerHTML = '<div class="empty">Drag a view\'s tab here.</div>'; return; }
  if (v === 'parallel') return renderParallel(body, scroll);
  if (v === 'witness') return renderWitnesses(body);
  if (v === 'lexicon') return renderLexicon(body);
  if (v === 'xref') return renderXref(body);
  if (v === 'tools') return renderTools(body);
}
async function renderParallel(body, scroll) {
  const { b, c, v } = ST.ref;
  const cols = S[colsKey()].filter(x => CMAP[x]);
  if (cols.includes('heb') && (S.interlinear || true)) hebLex();
  if (cols.includes('lxx')) lxxLem();
  const books = await Promise.all(cols.map(cid => loadBook(cid, b)));
  if (cols.includes('heb') && S.interlinear) await hebLex();
  if (cols.includes('lxx') && S.interlinear) await lxxLem();
  const nv = STRUCT[b][c - 1];
  let rows = '';
  const head = `<tr><th class="vn"></th>${cols.map((cid, i) => `<th>${esc(CMAP[cid].name)}${books[i] ? '' : ' <span class="muted">(n/a)</span>'}</th>`).join('')}</tr>`;
  for (let vn = 1; vn <= nv; vn++) {
    const k = `${c}:${vn}`;
    rows += `<tr data-v="${vn}" class="${vn === v ? 'cur' : ''}"><td class="vn" data-goto="${vn}">${vn}</td>${cols.map((cid, i) => {
      const d = books[i]; if (!d) return '<td></td>';
      const val = d.v[k];
      const hl = readerHL && readerHL.corpus === cid && vn === v ? readerHL.idx : null;
      const orig = d.orig && d.orig[k] ? `<div class="orig">${esc(d.orig[k])}</div>` : '';
      let extra = '';
      if (cid === 'heb' && d.seg && d.seg[k]) extra = `<span class="seg" title="${d.seg[k] === 'p' ? 'petuchah' : 'setumah'}">${d.seg[k] === 'p' ? 'פ' : 'ס'}</span>`;
      if (cid === 'mam' && d.notes && d.notes[k]) extra = ` <span class="kq" title="${esc(d.notes[k].map(n => n[1]).join('\n'))}">◦</span>`;
      return `<td class="${SCRIPT_CLASS(cid)}" dir="${CMAP[cid].dir}" data-corpus="${cid}" data-label="${esc(CMAP[cid].short || CMAP[cid].name.replace(/ \(.*\)$/, ''))}">${verseHTML(cid, val, hl, { b, k })}${extra}${orig}</td>`;
    }).join('')}</tr>`;
  }
  body.innerHTML = `<div class="chapter-head"><h2>${esc(bookName(b))} ${c}</h2><span class="muted he" style="font-size:1em">${esc((CMAP.heb.books.find(x => x.id === b) || {}).he || '')}</span><span class="spacer"></span>
    <label class="muted" title="Show how the Hebrew and Greek are pronounced, in English letters"><input type="checkbox" id="pron" ${S.translit !== 'off' ? 'checked' : ''}> pronunciation</label>
    <label class="muted" title="Put the English meaning under every Hebrew and Greek word"><input type="checkbox" id="ilin" ${S.interlinear ? 'checked' : ''}> ${SIMPLE() ? 'word-by-word English' : 'interlinear'}</label></div>
    <table class="ptable${cols.length > 2 ? ' many' : ''}"><colgroup><col style="width:3.2em">${cols.map(() => '<col>').join('')}</colgroup>${head}${rows}</table>`;
  $('#ilin').onchange = e => { S.interlinear = e.target.checked; saveS(); renderReader(); };
  $('#pron').onchange = e => { S.translit = e.target.checked ? (S.translit === 'only' ? 'only' : 'under') : 'off'; if (S.tstyle === 'academic' && SIMPLE() && e.target.checked) S.tstyle = 'simple'; saveS(); renderReader(); if (ST.res) renderResults(); };
  $$('td.vn', body).forEach(td => td.onclick = () => { ST.ref.v = +td.dataset.goto; readerHL = null; writeHash(); $$('tr.cur', body).forEach(x => x.classList.remove('cur')); td.parentElement.classList.add('cur'); $('#goto').value = `${bookName(b)} ${c}:${ST.ref.v}`; });
  if (scroll) { const tr = $(`tr[data-v="${v}"]`, body); if (tr) tr.scrollIntoView({ block: 'center' }); }
  if (window.Lexica) Lexica.afterRender(body, S.interlinear);
}

/* ----- witnesses ----- */
const consWords = s => (s || '').replace(/[\[\]]/g, '').split(/[\s־]+/).map(Txt.hebCons).filter(Boolean);
const orthNorm = w => w.replace(/[וי]/g, '').replace(/א$/, 'ה');
function lcs(a, b) {
  const n = a.length, m = b.length, dp = Array.from({ length: n + 1 }, () => new Int16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const pairs = []; let i = 0, j = 0;
  while (i < n && j < m) { if (a[i] === b[j]) { pairs.push([i, j]); i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++; }
  return pairs;
}
/** Split witness text into tokens, tracking which letters editors reconstructed ([ ]).
    Each token: { t: display text, r: 0 preserved | 1 partly reconstructed | 2 wholly reconstructed } */
function witTokens(text) {
  const out = []; let inBr = false;
  for (const raw of (text || '').split(/\s+/).filter(Boolean)) {
    // expand maqqef-joined tokens
    for (const t of raw.split(/(?<=־)/)) {
      let pres = 0, rec = 0, mask = '';
      for (const ch of t) {
        if (ch === '[') inBr = true; else if (ch === ']') inBr = false;
        else if (/[\u05D0-\u05EA]/.test(ch)) { if (inBr) { rec++; mask += '\u0001'; } else { pres++; mask += ch; } }
      }
      out.push({ t, mask, r: !rec ? 0 : pres ? 1 : 2 });
    }
  }
  return out;
}
/** Do the preserved letters of a partly reconstructed token fit `word`? `mask` has the
    preserved letters, with \u0001 for each reconstructed one. */
function survivesIn(mask, word) {
  const re = '^' + mask.split(/\u0001+/).map(x => Txt.hebCons(x)).join('.*') + '$';
  return new RegExp(re).test(word);
}
/** Compare witness text (display tokens) against base consonantal words; returns html with classes.
    Text an editor reconstructed is never counted as a variant, and MT words that fall where the
    manuscript is broken (before the first or after the last preserved word, or between
    reconstructed words) are reported as "not preserved", not as minuses. */
function diffHTML(baseWords, witText, opts = {}) {
  const wt = witTokens(witText);
  const toks = wt.map(x => x.t);
  const norm = toks.map(t => Txt.hebCons(t.replace(/[\[\]{}]/g, '')));
  const recon = wt.map(x => x.r === 2);
  const pairs = lcs(baseWords, norm);
  const matchedW = new Set(pairs.map(p => p[1])), matchedB = new Set(pairs.map(p => p[0]));
  // pair unmatched runs between anchors
  const cls = new Array(toks.length).fill('');
  const omitted = [], lacuna = [];
  const firstP = wt.findIndex(x => x.r < 2);
  let lastP = -1; wt.forEach((x, j) => { if (x.r < 2) lastP = j; });
  const anchors = [[-1, -1], ...pairs, [baseWords.length, toks.length]];
  for (let a = 0; a < anchors.length - 1; a++) {
    const [b0, w0] = anchors[a], [b1, w1] = anchors[a + 1];
    const bs = [], ws = [];
    for (let i = b0 + 1; i < b1; i++) if (!matchedB.has(i)) bs.push(i);
    for (let j = w0 + 1; j < w1; j++) if (!matchedW.has(j)) ws.push(j);
    // A fragment (DSS) only preserves part of the verse: MT words before its first word or after
    // its last word are lost, not omitted. In the leading run, line the witness words up with the
    // end of the MT run, and count none of the uncovered MT words as minuses.
    const lead = opts.fragment && a === 0;
    const off = lead ? Math.max(0, bs.length - ws.length) : 0;
    ws.forEach((j, k) => {
      if (!norm[j]) return;
      // a partly reconstructed word whose surviving letters fit the MT word is not evidence of a variant
      const bi = bs[k + off];
      if (bi !== undefined && wt[j].r === 1 && survivesIn(wt[j].mask, baseWords[bi])) return;
      if (bi !== undefined) cls[j] = opts.ortho && orthNorm(norm[j]) === orthNorm(baseWords[bi]) ? 'd-orth' : 'd-chg';
      else cls[j] = 'd-add';
    });
    // MT words with no counterpart: a real minus only if the manuscript is preserved on both sides
    const leftOk = w0 >= 0 && w0 < toks.length && !recon[w0] && w0 >= firstP;
    const rightOk = w1 < toks.length && !recon[w1] && w1 <= lastP;
    const rest = lead ? bs.slice(0, off) : bs.slice(ws.length);
    rest.forEach(i => (!lead && firstP >= 0 && leftOk && rightOk ? omitted : lacuna).push(i));
  }
  const html = toks.map((t, j) => {
    const c = recon[j] ? 'recon' : cls[j];
    const title = recon[j] ? 'reconstructed by the editors (not counted)' : cls[j] === 'd-chg' ? 'differs from MT' : cls[j] === 'd-orth' ? 'spelling only (matres lectionis)' : cls[j] === 'd-add' ? 'plus against MT' : '';
    return c ? `<span class="${c}"${title ? ` title="${title}"` : ''}>${esc(t)}</span>` : esc(t);
  }).join(' ');
  const counted = cls.filter((c, j) => c && !recon[j]);
  const nPres = wt.filter(x => x.r < 2).length;
  return { html, omitted, lacuna, lost: lacuna.length, nPres, nChg: counted.filter(c => c === 'd-chg').length, nAdd: counted.filter(c => c === 'd-add').length, nOrth: counted.filter(c => c === 'd-orth').length };
}
/** LXX row of the witnesses view, using the computed MT-LXX word alignment when there is one.
    al = [A, M, P, U]: A[j] = MT word rendered by Greek word j (-1 none), M = MT words not rendered,
    P = Greek pluses, U = Greek words whose rendering is unusual for that Hebrew word. */
function lxxRow(heb, L, k, al, row) {
  const g = L.v[k];
  const orig = L.orig && L.orig[k] ? ` <span class="orig muted">(LXX ${esc(L.orig[k])})</span>` : '';
  const sum = t => `<span class="muted" dir="ltr" style="font-family:var(--ui);font-size:.7em;display:inline-block;margin-inline-start:.6em">${t}</span>`;
  if (!al) return row('LXX', 'Rahlfs', verseHTML('lxx', g) + orig + sum('no word alignment for this passage'), 'gr', 'ltr');
  const [A = [], M = [], P = [], U = []] = al;
  const Ps = new Set(P), Us = new Set(U);
  const hw = i => esc(Txt.stripHebAccents(heb[i][0].replace(/\//g, '')));
  const gword = j => {
    const c = Ps.has(j) ? 'd-add' : Us.has(j) ? 'd-chg' : '';
    const t = A[j] >= 0 ? `renders ${Txt.stripHebAll(heb[A[j]][0].replace(/\//g, ''))}${Us.has(j) ? ' (unusual rendering)' : ''}` : Ps.has(j) ? 'no MT counterpart (plus)' : 'no MT counterpart';
    return `<span class="${c}" title="${esc(t)}">${grkWordHTML(g[j])}</span>`;
  };
  const counts = [U.length && U.length + ' unusual', P.length && P.length + ' plus', M.length && M.length + ' minus'].filter(Boolean).join(', ');
  const minus = M.length ? ` <span class="d-del he" dir="rtl" title="MT words with no counterpart in the LXX">−${M.map(hw).join(' ')}</span>` : '';
  const toggle = `<label class="muted" style="font-family:var(--ui);font-size:.75em;display:block;margin-top:4px"><input type="checkbox" id="lxxAlignChk" ${S.lxxAlign ? 'checked' : ''}> line up with the Hebrew word by word</label>`;
  let html;
  if (S.lxxAlign) {
    // one cell per MT word with its Greek beneath; Greek pluses get their own cell after the
    // MT word rendered just before them
    const under = heb.map(() => []), after = heb.map(() => []), lead = [];
    let last = -1;
    g.forEach((_, j) => {
      if (A[j] >= 0) { under[A[j]].push(j); last = Math.max(last, A[j]); }
      else if (!Ps.has(j) && last >= 0) under[last].push(j); // unlinked article, particle...: keep with its neighbour
      else (last < 0 ? lead : after[last]).push(j);
    });
    const Ms = new Set(M);
    const cell = (h, gs, cls = '') => `<span class="alc ${cls}"><span class="he">${h}</span><span class="gr" dir="ltr">${gs.map(gword).join(' ') || '&nbsp;'}</span></span>`;
    html = `<div class="algrid" dir="rtl">${lead.length ? cell('&nbsp;', lead, 'plus') : ''}${heb.map((_, i) => cell(Ms.has(i) ? `<span class="d-del">${hw(i)}</span>` : hw(i), under[i]) + (after[i].length ? cell('&nbsp;', after[i], 'plus') : '')).join('')}</div>`;
  } else html = `<span class="gr" dir="ltr">${g.map((_, j) => gword(j)).join(' ')}</span>${minus}`;
  return row('LXX', 'Rahlfs', html + orig + (counts ? sum(counts) : '') + toggle, '', 'ltr');
}
async function renderWitnesses(body) {
  const { b, c, v } = ST.ref;
  const k = `${c}:${v}`;
  body.innerHTML = '<div class="empty"><span class="spinner"></span></div>';
  const ids = ['heb', 'bhs', 'mam', 'sp', 'dss', 'lxx', 'tg', 'tgpj', 'syr', 'vul', 'jps'];
  const D = {};
  let AL = null;
  await Promise.all([...ids.map(id => loadBook(id, b).then(d => { D[id] = d; })), getJSON(`align/${b}.json`).then(d => { AL = d; }, () => {})]);
  if (D.lxx) await lxxLem();
  const heb = D.heb && D.heb.v[k];
  if (!heb) { body.innerHTML = '<div class="empty">No verse.</div>'; return; }
  const baseText = heb.map(w => w[0].replace(/\//g, '')).join(' ').replace(/־ /g, '־');
  const base = consWords(heb.map(w => (w[3] && w[3].k ? w[0] : w[0])).join(' ').replace(/\//g, ''));
  const qereText = heb.map(w => (w[3] && w[3].q ? w[3].q[0] : w[0]).replace(/\//g, '')).join(' ');
  const row = (sig, sub, html, cls = 'he', dir = 'rtl') => `<div class="row"><div class="sig">${sig}${sub ? `<small>${sub}</small>` : ''}</div><div class="txt ${cls}" dir="${dir}">${html}</div></div>`;
  let out = `<div class="wit"><div class="chapter-head" style="padding:0 0 8px"><h2>${esc(refStr(b, k))} · textual witnesses</h2><span class="spacer"></span><label class="muted"><input type="checkbox" id="orthChk" ${S.ortho ? 'checked' : ''}> mark spelling-only differences separately</label></div>
  <div class="legend muted"><span class="d-chg">different word</span><span class="d-add">plus</span><span class="d-del">minus</span><span class="d-orth">spelling only</span><span class="recon">[ ] reconstructed (not counted)</span></div>`;
  out += row('MT (WLC)', 'Leningrad Codex', joinHeb(heb, new Set(), { b, k }));
  const kq = heb.filter(w => w[3] && w[3].q);
  if (kq.length) out += row('Ketiv / Qere', '', kq.map(w => `<span class="ketiv">${esc(Txt.stripHebAll(w[0].replace(/\//g, '')))}</span> → <b>${esc(hebSurface(w[3].q[0]))}</b>`).join(' · '));
  const notes = heb.flatMap(w => (w[3] && w[3].n) || []);
  if (notes.length) out += row('WLC notes', 'L vs BHS', `<ul class="notes" dir="ltr" style="font-family:var(--ui);font-size:.8em">${[...new Set(notes)].map(n => `<li>${esc(n)}</li>`).join('')}</ul>`, '', 'ltr');
  if (D.bhs && D.bhs.v[k]) {
    // BHS (ETCBC) against WLC: words whose consonants or vowels differ (accents ignored)
    const split = t => t.replace(/\u05BE/g, '\u05BE ').split(/\s+/).filter(x => /[\u05D0-\u05EA]/.test(x));
    // BHSA writes holam male as holam + vav, WLC as vav + holam; paragraph marks פ/ס stand alone
    const nrm = x => Txt.hebPointed(x).replace(/\u05B9([\u05B0-\u05BC\u05C1\u05C2]*)\u05D5(?![\u05B0-\u05BC])/g, '$1\u05D5\u05B9').replace(/\u05BE/g, '');
    const bw = split(D.bhs.v[k]).filter(w => !/^[פס]$/.test(w)), ww = split(heb.map(w => w[0].replace(/\//g, '')).join(' '));
    const pairs = lcs(bw.map(nrm), ww.map(nrm)), same = new Set(pairs.map(p => p[0]));
    let nd = 0;
    const html = bw.map((w, i) => {
      const disp = esc(S.accents ? w : Txt.stripHebAccents(w));
      if (same.has(i)) return disp;
      nd++;
      return `<span class="${Txt.hebCons(w) === Txt.hebCons(ww[i] || '') ? 'd-orth' : 'd-chg'}" title="WLC: ${esc(Txt.stripHebAccents(ww[i] || ''))}">${disp}</span>`;
    }).join(' ').replace(/\u05BE /g, '\u05BE');
    out += row('BHS', 'ETCBC BHSA', html + (nd ? ` <span class="muted" dir="ltr" style="font-family:var(--ui);font-size:.7em;display:inline-block;margin-inline-start:.6em">${nd} word(s) differ from WLC</span>` : ''));
  }
  if (D.mam && D.mam.v[k]) {
    const mamText = D.mam.v[k];
    const split = t => t.replace(/\u05BE/g, '\u05BE ').split(/\s+/).filter(x => /[\u05D0-\u05EA]/.test(x));
    const mw = split(mamText), ww = split(qereText);
    const nrm = x => Txt.hebPointed(x).replace(/\u05BE/g, '');
    let ndiff = 0;
    const html = mw.map((w, i) => {
      const disp = esc(S.accents ? w : Txt.stripHebAccents(w));
      if (ww[i] !== undefined && nrm(ww[i]) !== nrm(w)) { ndiff++; return `<span class="d-orth" title="WLC: ${esc(Txt.stripHebAccents(ww[i]))}">${disp}</span>`; }
      return disp;
    }).join(' ').replace(/\u05BE /g, '\u05BE');
    const mismatch = mw.length !== ww.length ? ' (word division differs)' : '';
    out += row('MAM', 'Aleppo tradition', html + (ndiff || mismatch ? ` <span class="muted" dir="ltr" style="font-family:var(--ui);font-size:.7em">${ndiff} word(s) pointed differently from WLC${mismatch}</span>` : '') + (D.mam.notes && D.mam.notes[k] ? `<ul class="notes">${D.mam.notes[k].map(n => `<li><span class="muted" dir="ltr">${esc(n[0].replace('x-', ''))}</span> ${esc(n[1])}</li>`).join('')}</ul>` : ''));
  }
  const wrow = (sig, sub, text, fragment = false) => {
    const d = diffHTML(base, text, { ortho: S.ortho, fragment });
    const om = d.omitted.length ? ` <span class="d-del" title="MT words absent here">−${esc(d.omitted.map(i => base[i]).join(' '))}</span>` : '';
    const parts = [d.nChg && d.nChg + ' diff', d.nAdd && d.nAdd + ' plus', d.omitted.length && d.omitted.length + ' minus', d.nOrth && d.nOrth + ' spelling'].filter(Boolean);
    if (d.lacuna.length) parts.push(`${d.lacuna.length} of ${base.length} MT words in lacuna`);
    if (!d.nPres) parts.unshift('wholly reconstructed');
    const summary = parts.length ? `<span class="muted" dir="ltr" style="font-family:var(--ui);font-size:.7em;display:inline-block;margin-inline-start:.6em"> ${parts.join(', ')}</span>` : '';
    return row(sig, sub, d.html + om + summary);
  };
  if (D.sp && D.sp.v[k]) out += wrow('Samaritan Pent.', 'Tal & Florentin', D.sp.v[k]) + (D.sp.var && D.sp.var[k] ? row('', 'SP edition notes', `<ul class="notes">${D.sp.var[k].map(x => `<li>${esc(x)}</li>`).join('')}</ul>`) : '');
  if (D.dss && D.dss.v[k]) for (const [sc, t] of D.dss.v[k]) out += wrow(esc(sc), 'Qumran / Judean Desert', t, true);
  else if (CMAP.dss.books.some(x => x.id === b)) out += row('DSS', '', '<span class="muted" dir="ltr" style="font-family:var(--ui);font-size:.8em">not preserved in the scrolls</span>');
  if (D.lxx && D.lxx.v[k]) out += lxxRow(heb, D.lxx, k, AL && AL.v[k], row);
  if (D.tg && D.tg.v[k]) out += row('Targum', esc((CMAP.tg.books.find(x => x.id === b) || {}).source || '').replace(/^Sefaria: /, '').slice(0, 40), plainHTML(D.tg.v[k], 'tg'), 'tg');
  if (D.tgpj && D.tgpj.v[k]) out += row('Ps.-Jonathan', '', plainHTML(D.tgpj.v[k], 'tgpj'), 'tg');
  if (D.syr && D.syr.v[k]) out += row('Peshitta', 'Leiden (ETCBC)', plainHTML(D.syr.v[k], 'syr'), 'sy');
  if (D.vul && D.vul.v[k]) out += row('Vulgate', 'Clementine', plainHTML(D.vul.v[k], 'vul'), 'la', 'ltr');
  if (D.jps && D.jps.v[k]) out += row('JPS 1917', 'English', esc(D.jps.v[k]), 'en', 'ltr');
  out += `<p class="muted" style="font-family:var(--ui)">Differences are computed word-by-word on consonants against the MT ketiv. Use <a data-rtab-go="tools">Passage tools → Variant finder</a> to list every verse in a chapter or book where a witness differs. The LXX is lined up with the MT by an automatic word alignment learned from the whole LXX: a plus is a Greek word with no Hebrew counterpart, a minus a Hebrew word the Greek doesn't render, and an unusual rendering a Greek word rarely used for that Hebrew word. These are leads for a different Hebrew Vorlage or a free translation, not reconstructed readings.</p></div>`;
  body.innerHTML = out;
  $('#orthChk').onchange = e => { S.ortho = e.target.checked; saveS(); renderWitnesses(body); };
  const la = $('#lxxAlignChk', body); if (la) la.onchange = e => { S.lxxAlign = e.target.checked; saveS(); renderWitnesses(body); };
  const g = $('[data-rtab-go]', body); if (g) g.onclick = () => showView('tools');
}

/* ----- lexicon ----- */
async function openLemma(corpus, key) {
  ST.lemma = { corpus, key: String(key) };
  setView('reader');
  showView('lexicon');
  (corpus === 'lxx' ? lxxLem() : hebLex()).then(saveTabs, () => {});
}
async function renderLexicon(body) {
  if (!ST.lemma) { body.innerHTML = '<div class="empty">Click a Hebrew or Greek word to open its lexicon entry. Words of the Targum, Peshitta and Vulgate open a dictionary popup.<br><br><button class="primary" data-open-lexica>Browse the Lexica</button></div>'; return; }
  const { corpus, key } = ST.lemma;
  if (corpus === 'lxx') return renderLxxLemma(body, key);
  await hebLex();
  const L = HEBLEX.lemmas[key];
  if (!L) { body.innerHTML = `<div class="empty">No lexicon entry for ${esc(key)}.</div>`; return; }
  const [word, xlit, pos, gloss, bdbId, rootId, sdef, count] = L;
  const root = rootId ? HEBLEX.roots[rootId] : null;
  const family = rootId ? Object.entries(HEBLEX.lemmas).filter(([k, l]) => l[5] === rootId && k !== key).sort((a, b) => b[1][7] - a[1][7]) : [];
  body.innerHTML = `<div class="lex">
    <div class="lh"><h2>${esc(word)}</h2><span class="d-x" style="font-size:1.1em">${esc(xlit)}</span><span class="muted">${esc(pos)} · H${esc(key)} · ${count.toLocaleString()} occurrences</span></div>
    <div style="font-size:1.1em;margin:4px 0"><b>${esc(gloss)}</b>${L[8] ? ` <span class="muted">· ${esc(L[8])}</span>` : ''}</div>
    <div class="muted" id="sdef">${esc(sdef)}</div>
    ${root ? `<div style="margin-top:6px">Root: <a data-root="${esc(root[0])}"><span class="he" style="font-size:1.2em">${esc(root[0])}</span></a> ${root[1] ? `<span class="muted">${esc(root[1])}</span>` : ''}</div>` : ''}
    ${family.length ? `<div class="chips">${family.slice(0, 40).map(([k, l]) => `<span class="chip" data-lemma="heb:${esc(k)}"><span class="heb">${esc(l[0])}</span> ${esc(l[3] || '')} <span class="muted">${l[7]}</span></span>`).join('')}</div>` : ''}
    <div class="actions">
      <button class="primary" data-corpus="heb" data-search="lemma:${esc(key)}">Show all ${count.toLocaleString()} occurrences</button>
      ${root ? `<button data-corpus="heb" data-search="root:${esc(root[0])}">All words from this root</button>` : ''}
      <button id="lxEq">How the versions translate it</button>
    </div>
    <div id="lxStats"><span class="spinner"></span> counting…</div>
    <div id="lxEqOut"></div>
    <div id="lxAug" data-hw="${esc(word)}"></div>
    <div class="bdb" id="bdb">${bdbId ? '<span class="spinner"></span> loading BDB…' : '<span class="muted">No BDB entry linked.</span>'}</div>
  </div>`;
  if (window.Lexica) Lexica.augment($('#lxAug'), 'heb', key);
  getJSON('lex/heb-strong.json').then(d => { const el = $('#sdef'); if (el && d[key]) el.textContent = "Strong's: " + d[key]; }).catch(() => {});
  if (bdbId) getJSON(`lex/bdb/${bdbId.split('.')[0]}.json`).then(d => {
    let html = d[bdbId] || '';
    // also root entry for context
    const rootEntry = bdbId.split('.').slice(0, 2).join('.') + '.aa';
    const rh = rootEntry !== bdbId && d[rootEntry] && /root-entry/.test(d[rootEntry]) ? `<div class="muted" style="margin-bottom:6px">${d[rootEntry]}</div>` : '';
    const bd = $('#bdb'); if (!bd) return;
    bd.innerHTML = `<div class="muted" style="font-family:var(--ui);font-size:.8em;margin-bottom:4px">Brown–Driver–Briggs (${esc(bdbId)})</div>${rh}${html || '<span class="muted">Entry text not available.</span>'}`;
  }).catch(() => { const bd = $('#bdb'); if (bd) bd.textContent = 'BDB not available.'; });
  const info = await rpc('lemmaInfo', { corpus: 'heb', lemma: key });
  if (!$('#lxStats')) return;   // panel was replaced while loading
  const mx = Math.max(1, ...info.byBook.map(x => x[1]));
  $('#lxStats').innerHTML = `<div class="card" style="margin:8px 0"><h3>Forms</h3><div class="chips">${info.forms.map(([f, n]) => `<span class="chip" data-corpus="heb" data-search="${esc(f.replace(/־/g, ''))}+lemma:${esc(key)}"><span class="heb">${esc(f)}</span> <span class="muted">${n}</span></span>`).join('')}</div></div>
    <div class="card" style="margin:8px 0"><h3>Distribution</h3><div class="bars">${info.byBook.map(([bk, n]) => `<span class="bk" data-corpus="heb" data-search="lemma:${esc(key)}">${esc(bookName(bk))}</span><div class="bar" style="width:${(100 * n / mx).toFixed(1)}%"></div><span>${n}</span>`).join('')}</div></div>`;
  $('#lxEq').onclick = () => lemmaEquivalents('heb', key, ['lxx', 'tg', 'syr', 'vul']);
}
async function lemmaEquivalents(corpus, key, targets) {
  const out = $('#lxEqOut');
  out.innerHTML = '<span class="spinner"></span> searching…';
  const res = await rpc('search', { corpus, query: 'lemma:' + key });
  out.innerHTML = targets.map(t => `<div class="card" style="margin:8px 0"><h3>${esc(CMAP[t].name)}</h3><div id="eq_${t}"><span class="spinner"></span></div></div>`).join('');
  for (const t of targets) {
    const r = await rpc('equivalents', { sid: res.sid, target: t }, p => { const el = $('#eq_' + t); if (el) el.innerHTML = `<span class="spinner"></span> loading ${Math.round(p * 100)}%`; });
    const el = $('#eq_' + t); if (el) el.innerHTML = eqTable(Object.assign(r, { rows: r.rows.slice(0, 10) }), t);
  }
}
async function renderLxxLemma(body, key) {
  await lxxLem();
  const L = LXXLEM[+key] || [];
  body.innerHTML = `<div class="lex"><div class="lh"><h2 class="gr" style="font-family:var(--grk)">${esc(L[0])}</h2><span class="d-x">${esc(tl(L[0] || '', 'greek'))}</span><span class="muted">${esc(L[2] || '')}</span></div>
    <div style="font-size:1.1em;margin:4px 0"><b>${esc(L[1] || '')}</b></div>
    <div class="actions"><button class="primary" data-corpus="lxx" data-search="lemma:${esc(L[0])}">Show all occurrences</button><button id="lxEq">Hebrew &amp; other equivalents</button></div>
    <div id="lxAug"></div><div id="lxStats"><span class="spinner"></span></div><div id="lxEqOut"></div></div>`;
  if (window.Lexica) Lexica.augment($('#lxAug'), 'lxx', key);
  const info = await rpc('lemmaInfo', { corpus: 'lxx', lemma: key });
  if (!$('#lxStats')) return;
  const mx = Math.max(1, ...info.byBook.map(x => x[1]));
  $('#lxStats').innerHTML = `<div class="muted">${info.count.toLocaleString()} occurrences</div><div class="card" style="margin:8px 0"><h3>Forms</h3><div class="chips">${info.forms.map(([f, n]) => `<span class="chip gr" data-corpus="lxx" data-search="${esc(f)}">${esc(f)} <span class="muted">${n}</span></span>`).join('')}</div></div>
   <div class="card" style="margin:8px 0"><h3>Distribution</h3><div class="bars">${info.byBook.map(([bk, n]) => `<span class="bk">${esc(bookName(bk, 'lxx'))}</span><div class="bar" style="width:${(100 * n / mx).toFixed(1)}%"></div><span>${n}</span>`).join('')}</div></div>`;
  $('#lxEq').onclick = () => { hebLex(); lemmaEquivalents('lxx', L[0], ['heb', 'tg', 'vul']); };
}

/* ----- cross references ----- */
async function renderXref(body) {
  const { b, c, v } = ST.ref, k = `${c}:${v}`;
  body.innerHTML = '<div class="empty"><span class="spinner"></span></div>';
  const d = await loadBook('xref', b);
  const list = d && d.x && d.x[k] ? d.x[k] : [];
  const sim = rpc('similar', { corpus: 'heb', book: b, key: k });
  body.innerHTML = `<div class="xref"><h3>${esc(refStr(b, k))}: cross references</h3>${list.length ? list.map(([r, votes]) => `<div class="x" data-xr="${esc(r)}"><a class="ref" data-ref="${esc(r)}">${esc(r.replace(/\./g, ' ').replace(/ (\d+) (\d+)/, ' $1:$2'))}</a> <span class="votes">${votes} votes</span><div class="xt muted"></div></div>`).join('') : '<div class="muted">None listed.</div>'}
    <h3 style="margin-top:16px">Verses sharing rare Hebrew words</h3><div id="simOut"><span class="spinner"></span> computing…</div>
    <p class="muted">Cross references: OpenBible.info (CC BY). “Rare words” ranks verses by shared lemmas weighted by rarity.</p></div>`;
  // fill target texts (WEB for NT, JPS for OT)
  for (const el of $$('.x[data-xr]', body)) {
    const r = parseOsis(el.dataset.xr); if (!r) continue;
    const isOT = !!STRUCT[r.b];
    loadBook(isOT ? 'jps' : 'web', r.b).then(dd => { const t = dd && dd.v[`${r.c}:${r.v}`]; if (t) $('.xt', el).textContent = t.length > 220 ? t.slice(0, 220) + '…' : t; });
  }
  const s = await sim;
  const hb = {};
  $('#simOut').innerHTML = s.rows.length ? (await Promise.all(s.rows.map(async r => { hb[r.b] = hb[r.b] || await loadBook('heb', r.b); const words = hb[r.b].v[r.k] || []; return `<div class="x"><a class="ref" data-ref="${esc(r.b)}.${r.k.replace(':', '.')}">${esc(refStr(r.b, r.k))}</a> <span class="votes">score ${r.score}</span><div class="he" style="font-size:1em">${joinHeb(words, new Set(r.shared))}</div></div>`; }))).join('') : '<div class="muted">None.</div>';
}

/* ----- passage tools: vocabulary + variant finder ----- */
async function renderTools(body) {
  const { b, c } = ST.ref;
  body.innerHTML = `<div class="tools">
    <div class="card" style="margin-bottom:12px"><h3>Variant finder</h3>
      <div class="row">Compare MT with <select id="vfW"><option value="sp">Samaritan Pentateuch</option><option value="dss">Dead Sea Scrolls</option><option value="mam">MAM (pointing)</option><option value="lxx">Septuagint (word alignment)</option></select>
      in <select id="vfR"><option value="ch">${esc(bookName(b))} ${c}</option><option value="bk">all of ${esc(bookName(b))}</option></select>
      <label class="muted"><input type="checkbox" id="vfO" checked> ignore spelling-only</label>
      <button id="vfRun" class="primary">Find</button></div><div id="vfOut" class="muted">Lists every verse where the witness differs from the MT.</div></div>
    <div class="card"><h3>Vocabulary list</h3>
      <div class="row"><select id="voC"><option value="heb">Hebrew</option><option value="lxx">Greek (LXX)</option></select> for ${esc(bookName(b))} chapters <input id="voA" type="number" min="1" value="${c}" style="width:5em"> – <input id="voB" type="number" min="1" value="${c}" style="width:5em">
      <label>max total occurrences <input id="voF" type="number" value="" placeholder="any" style="width:6em"></label><button id="voRun" class="primary">List</button></div><div id="voOut" class="muted">Lemmas in the passage with their frequency in the passage and in the whole corpus — for reading and teaching.</div></div>
  </div>`;
  $('#voRun').onclick = async () => {
    const corpus = $('#voC').value;
    $('#voOut').innerHTML = '<span class="spinner"></span>';
    const r = await rpc('vocab', { corpus, book: bookIdFor(corpus, b), c1: +$('#voA').value, c2: +$('#voB').value });
    const maxF = +$('#voF').value || Infinity;
    if (corpus === 'heb') await hebLex(); else await lxxLem();
    const rows = r.rows.filter(x => x[2] <= maxF);
    $('#voOut').innerHTML = `<div class="muted">${rows.length} lemmas · ${r.total} words</div><table class="t"><tr><th>lemma</th><th>gloss</th><th class="n">here</th><th class="n">total</th></tr>${rows.map(([k, n, f]) => {
      const L = corpus === 'heb' ? HEBLEX.lemmas[k] : LXXLEM[+k];
      const w = L ? L[0] : k, g = corpus === 'heb' ? (L ? L[3] || L[6].split(/[;|]/)[0] : '') : (L ? L[1] : '');
      return `<tr class="click" data-lemma="${corpus}:${esc(k)}"><td class="${corpus === 'heb' ? 'he' : 'gr'}" style="font-size:1em">${esc(w)}</td><td>${esc((g || '').slice(0, 60))}</td><td class="n">${n}</td><td class="n">${f}</td></tr>`;
    }).join('')}</table>`;
  };
  $('#vfRun').onclick = async () => {
    const wit = $('#vfW').value, whole = $('#vfR').value === 'bk', ign = $('#vfO').checked;
    $('#vfOut').innerHTML = '<span class="spinner"></span>';
    const [H, W, AL] = await Promise.all([loadBook('heb', b), loadBook(wit, b), wit === 'lxx' ? getJSON(`align/${b}.json`).catch(() => null) : null]);
    if (wit === 'lxx') {
      if (!W || !AL) { $('#vfOut').innerHTML = `<span class="muted">No MT–LXX alignment for ${esc(bookName(b))}.</span>`; return; }
      const out = [];
      const hw = w => Txt.stripHebAll(w[0].split('/').join(''));
      for (const k in AL.v) {
        if (!whole && +k.split(':')[0] !== c) continue;
        const [, M = [], P = [], U = []] = AL.v[k];
        if (!(M.length + P.length + U.length)) continue;
        const g = W.v[k] || [], heb = H.v[k] || [];
        const bits = [P.length && `<span class="d-add">+${esc(P.map(j => g[j][0]).join(' '))}</span>`, M.length && `<span class="d-del he" dir="rtl">−${esc(M.map(i => hw(heb[i])).join(' '))}</span>`, U.length && `<span class="d-chg">${esc(U.map(j => g[j][0]).join(' '))}</span>`].filter(Boolean);
        out.push(`<div class="x"><a class="ref" data-ref="${b}.${k.replace(':', '.')}" data-wit="1">${esc(k)}</a> <b class="muted">LXX</b> <span class="gr" style="font-size:1em">${bits.join(' ')}</span></div>`);
      }
      $('#vfOut').innerHTML = out.length ? `<div class="muted">${out.length} verses where the LXX may differ (automatic alignment: plus, minus, unusual rendering). Click a reference to open the witness view.</div>${out.join('')}` : 'No differences found.';
      $$('[data-wit]', $('#vfOut')).forEach(a => a.addEventListener('click', () => setTimeout(() => showView('witness'), 0)));
      return;
    }
    if (!W) { $('#vfOut').innerHTML = `<span class="muted">${esc(CMAP[wit].name)} has no text for ${esc(bookName(b))}.</span>`; return; }
    const out = [];
    for (const k in H.v) {
      if (!whole && +k.split(':')[0] !== c) continue;
      const val = W.v[k]; if (!val) continue;
      const heb = H.v[k];
      if (wit === 'mam') {
        const q = heb.map(w => (w[3] && w[3].q ? w[3].q[0] : w[0])).join(' ');
        const a = Txt.hebPointed(q).replace(/ׇ/g, 'ָ'), m = Txt.hebPointed(val).replace(/ׇ/g, 'ָ');
        if (a !== m) out.push(`<div class="x"><a class="ref" data-ref="${b}.${k.replace(':', '.')}" data-wit="1">${esc(k)}</a> <span class="he" style="font-size:1em">${esc(Txt.stripHebAccents(val))}</span></div>`);
        continue;
      }
      const base = consWords(heb.map(w => w[0]).join(' ').replace(/\//g, ''));
      const texts = wit === 'dss' ? val : [['SP', val]];
      for (const [sig, t] of texts) {
        const d = diffHTML(base, t, { ortho: true, fragment: wit === 'dss' });
        const real = d.nChg + d.nAdd + d.omitted.length;
        if (real || (!ign && d.nOrth)) out.push(`<div class="x"><a class="ref" data-ref="${b}.${k.replace(':', '.')}" data-wit="1">${esc(k)}</a> <b class="muted">${esc(sig)}</b> <span class="he" style="font-size:1em">${d.html}</span></div>`);
      }
    }
    $('#vfOut').innerHTML = out.length ? `<div class="muted">${out.length} verses differ. Click a reference to open the witness view.</div>${out.join('')}` : 'No differences found.';
    $$('[data-wit]', $('#vfOut')).forEach(a => a.addEventListener('click', () => setTimeout(() => showView('witness'), 0)));
  };
}

/* ---------------- scope ---------------- */
const GROUPS = {
  Torah: ['Gen', 'Exod', 'Lev', 'Num', 'Deut'], 'Former Prophets': ['Josh', 'Judg', '1Sam', '2Sam', '1Kgs', '2Kgs'],
  'Latter Prophets': ['Isa', 'Jer', 'Ezek', 'Hos', 'Joel', 'Amos', 'Obad', 'Jonah', 'Mic', 'Nah', 'Hab', 'Zeph', 'Hag', 'Zech', 'Mal'],
  'The Twelve': ['Hos', 'Joel', 'Amos', 'Obad', 'Jonah', 'Mic', 'Nah', 'Hab', 'Zeph', 'Hag', 'Zech', 'Mal'],
  Writings: ['Ps', 'Prov', 'Job', 'Song', 'Ruth', 'Lam', 'Eccl', 'Esth', 'Dan', 'Ezra', 'Neh', '1Chr', '2Chr'],
  Poetry: ['Ps', 'Prov', 'Job'], 'Five Megillot': ['Song', 'Ruth', 'Lam', 'Eccl', 'Esth'],
  'Late Biblical Hebrew': ['Esth', 'Dan', 'Ezra', 'Neh', '1Chr', '2Chr'], 'Deuteronomistic History': ['Deut', 'Josh', 'Judg', '1Sam', '2Sam', '1Kgs', '2Kgs'],
};
GROUPS.Prophets = [...GROUPS['Former Prophets'], ...GROUPS['Latter Prophets']];
function scopeBooks(s) {
  if (!s) return null;
  if (GROUPS[s]) return GROUPS[s];
  return s.split(',').flatMap(part => {
    const [a, z] = part.split('-').map(x => parseRef(x) && parseRef(x).b);
    if (!a) return [];
    if (!z) return [a];
    const ord = CMAP.heb.books.map(x => x.id);
    return ord.slice(ord.indexOf(a), ord.indexOf(z) + 1);
  });
}
function fillScope() {
  const sel = $('#scope');
  sel.innerHTML = `<option value="">Whole Bible</option>${Object.keys(GROUPS).map(g => `<option>${g}</option>`).join('')}<optgroup label="Books">${CMAP.heb.books.map(b => `<option value="${b.id}">${esc(b.name)}</option>`).join('')}</optgroup><option value="custom">Custom range…</option>`;
  sel.onchange = () => {
    if (sel.value === 'custom') {
      const v = prompt('Books or ranges, e.g. "Gen-Deut, Ps, Isa"', ST.scope || '');
      if (v) { const o = document.createElement('option'); o.value = v; o.textContent = v; sel.insertBefore(o, sel.lastElementChild); sel.value = v; } else sel.value = ST.scope;
    }
    ST.scope = sel.value;
  };
}

/* ---------------- builder ---------------- */
const B_FIELDS = {
  heb: [
    ['word', 'Word / form', 'text', 'heb'], ['lemma', 'Lemma', 'text', 'heb'], ['root', 'Root', 'text', 'heb'], ['gloss', 'English gloss', 'text'],
    ['pos', 'Part of speech', ['', 'verb', 'noun', 'name', 'adjective', 'pronoun', 'preposition', 'conjunction', 'adverb', 'particle']],
    ['stem', 'Stem (binyan)', ['', 'qal', 'niphal', 'piel', 'pual', 'hiphil', 'hophal', 'hithpael', 'polel', 'polal', 'hithpolel', 'pilpel', 'qal-passive', '— Aramaic —', 'peal', 'peil', 'pael', 'haphel', 'aphel', 'hithpeel', 'hithpaal', 'shaphel', 'hophal']],
    ['form', 'Verb form', ['', 'perfect', 'weqatal', 'imperfect', 'wayyiqtol', 'cohortative', 'jussive', 'imperative', 'participle', 'passive-participle', 'infinitive-construct', 'infinitive-absolute']],
    ['person', 'Person', ['', '1', '2', '3']], ['gender', 'Gender', ['', 'masculine', 'feminine', 'common', 'both']],
    ['number', 'Number', ['', 'singular', 'plural', 'dual']], ['state', 'State', ['', 'absolute', 'construct', 'determined']],
    ['prefix', 'Prefix', ['', 'and', 'the', 'prep', 'interrogative', 'relative', 'none']],
    ['suffix', 'Suffix', ['', 'any', 'none', 'pronominal', '1cs', '2ms', '2fs', '3ms', '3fs', '1cp', '2mp', '2fp', '3mp', '3fp', 'directional', 'paragogic']],
    ['lang', 'Language', ['', 'hebrew', 'aramaic']], ['freq', 'Lemma frequency', 'text'],
    ['function', 'Phrase function (syntax)', ['', 'subject', 'object', 'predicate', 'complement', 'adjunct', 'predicate-complement', 'time', 'location', 'modifier', 'negation', 'vocative', 'question', 'fronted', 'relative', 'conjunction', 'interjection']],
    ['phrase', 'Phrase type (syntax)', ['', 'NP', 'VP', 'PP', 'CP', 'AdvP', 'AdjP', 'PrNP', 'NegP', 'pronoun', 'InrP', 'InjP']],
    ['clause', 'Clause type (syntax)', ['', 'wayyiqtol', 'weqatal', 'qatal', 'yiqtol', 'imperative', 'nominal', 'verbless', 'participle', 'infinitive-construct', 'infinitive-absolute', 'casus-pendens', 'ellipsis', 'vocative', '— exact —', 'Way0', 'WayX', 'WQt0', 'WQtX', 'xQt0', 'xQtX', 'XQtl', 'WXQt', 'xYq0', 'xYqX', 'XYqt', 'WXYq', 'ZIm0', 'NmCl', 'AjCl', 'Ptcp', 'InfC', 'InfA', 'CPen', 'Ellp']],
    ['clausekind', 'Clause kind (syntax)', ['', 'verbal', 'nominal', 'without-predicate']],
    ['rela', 'Clause relation (syntax)', ['', 'object', 'subject', 'attributive', 'adjunct', 'coordinated', 'complement', 'resumptive', 'predicate-complement']],
  ],
  lxx: [
    ['word', 'Word / form', 'text'], ['lemma', 'Lemma', 'text'], ['gloss', 'English gloss', 'text'],
    ['pos', 'Part of speech', ['', 'noun', 'verb', 'adjective', 'article', 'pronoun', 'preposition', 'conjunction', 'adverb', 'particle', 'numeral', 'interjection']],
    ['tense', 'Tense', ['', 'present', 'imperfect', 'future', 'aorist', 'perfect', 'pluperfect']], ['voice', 'Voice', ['', 'active', 'middle', 'passive']],
    ['mood', 'Mood', ['', 'indicative', 'subjunctive', 'optative', 'imperative', 'infinitive', 'participle']], ['case', 'Case', ['', 'nominative', 'genitive', 'dative', 'accusative', 'vocative']],
    ['person', 'Person', ['', '1', '2', '3']], ['gender', 'Gender', ['', 'masculine', 'feminine', 'neuter']], ['number', 'Number', ['', 'singular', 'plural']], ['freq', 'Lemma frequency', 'text'],
  ],
  other: [['word', 'Word (wildcards * ?)', 'text']],
};
let slots = [];
function bFields() { return B_FIELDS[ST.corpus] || B_FIELDS.other; }
function newSlot() { return { f: {}, neg: {}, rel: 'next', within: 3 }; }
function renderBuilder() {
  const box = $('#bSlots');
  if (!slots.length) slots.push(newSlot());
  const F = bFields();
  box.innerHTML = slots.map((s, i) => `${i ? `<div class="rel"><select data-rel="${i}"><option value="next" ${s.rel === 'next' ? 'selected' : ''}>then next word</option><option value="within" ${s.rel === 'within' ? 'selected' : ''}>then within…</option><option value="any" ${s.rel === 'any' ? 'selected' : ''}>anywhere in verse</option>${ST.corpus === 'heb' ? `<option value="clause" ${s.rel === 'clause' ? 'selected' : ''}>in the same clause</option><option value="phrase" ${s.rel === 'phrase' ? 'selected' : ''}>in the same phrase</option>` : ''}</select>${s.rel === 'within' ? `<input type="number" min="1" max="50" data-within="${i}" value="${s.within}" style="width:4em"> words` : ''}</div>` : ''}
    <div class="slot"><h4>Word ${i + 1} ${slots.length > 1 ? `<a data-del="${i}" title="remove">✕</a>` : ''}</h4>${F.map(([k, label, type, cls]) => `<label for="b_${i}_${k}">${label}</label>${Array.isArray(type)
      ? `<select id="b_${i}_${k}" data-s="${i}" data-k="${k}">${type.map(o => `<option ${o.startsWith('—') ? 'disabled' : ''} value="${o}" ${s.f[k] === o ? 'selected' : ''} title="${esc(Gloss.long(o))}">${o || '—'}${Gloss.short(o) ? ' – ' + esc(Gloss.short(o)) : ''}</option>`).join('')}</select>`
      : `<input id="b_${i}_${k}" data-s="${i}" data-k="${k}" class="${cls === 'heb' ? 'heb-in' : ''}" value="${esc(s.f[k] || '')}" ${k === 'freq' ? 'placeholder="e.g. 1 or <5"' : ''}>`}`).join('')}
      <label>Exclude</label><select data-s="${i}" data-neg="1"><option value="">—</option>${F.map(([k, l]) => `<option value="${k}" ${s.negKey === k ? 'selected' : ''}>NOT ${l.toLowerCase()}</option>`).join('')}</select>
    </div>`).join('');
  $$('[data-k]', box).forEach(el => el.oninput = el.onchange = () => { slots[+el.dataset.s].f[el.dataset.k] = el.value; previewBuilder(); });
  $$('[data-neg]', box).forEach(el => el.onchange = () => { slots[+el.dataset.s].negKey = el.value; previewBuilder(); });
  $$('[data-rel]', box).forEach(el => el.onchange = () => { slots[+el.dataset.rel].rel = el.value; renderBuilder(); });
  $$('[data-within]', box).forEach(el => el.oninput = () => { slots[+el.dataset.within].within = +el.value || 1; previewBuilder(); });
  $$('[data-del]', box).forEach(el => el.onclick = () => { slots.splice(+el.dataset.del, 1); renderBuilder(); });
  $$('input', box).forEach(el => el.addEventListener('focus', () => { lastInput = el; }));
  previewBuilder();
}
function builderQuery() {
  return slots.map((s, i) => {
    const conds = Object.entries(s.f).filter(([, v]) => v && v.trim()).map(([k, v]) => (s.negKey === k ? '!' : '') + (k === 'word' ? v.trim() : `${k}:${v.trim().replace(/\s+/g, '-')}`));
    const term = conds.length === 0 ? '*' : conds.length === 1 ? conds[0] : `[${conds.join(' ')}]`;
    const rel = i === 0 ? '' : s.rel === 'next' ? ' ' : s.rel === 'any' ? ' & ' : s.rel === 'clause' ? ' @clause ' : s.rel === 'phrase' ? ' @phrase ' : ` ~${s.within} `;
    return rel + term;
  }).join('');
}
function previewBuilder() { $('#bPreview').textContent = builderQuery(); }

/* ---------------- Hebrew keyboard ---------------- */
let lastInput = null;
function buildKeyboard() {
  const rows = [
    ['ק', 'ר', 'א', 'ט', 'ו', 'ן', 'ם', 'פ'], ['ש', 'ד', 'ג', 'כ', 'ע', 'י', 'ח', 'ל', 'ך', 'ף'], ['ז', 'ס', 'ב', 'ה', 'נ', 'מ', 'צ', 'ת', 'ץ'],
    ['ְ', 'ֱ', 'ֲ', 'ֳ', 'ִ', 'ֵ', 'ֶ', 'ַ', 'ָ', 'ֹ', 'ֻ', 'ּ', 'ׁ', 'ׂ'],
  ];
  const k = $('#kbd');
  k.innerHTML = rows.map((r, i) => `<div class="row">${r.map(c => `<button type="button" data-ch="${c}" title="${i === 3 ? 'vowel' : ''}">${i === 3 ? '◌' + c : c}</button>`).join('')}</div>`).join('') +
    `<div class="row"><button type="button" class="small" data-ch=" ">space</button><button type="button" class="small" data-ch="*">*</button><button type="button" class="small" data-ch="?">?</button><button type="button" class="small" data-bs="1">⌫</button><button type="button" class="small" data-close="1">close</button></div>`;
  k.onmousedown = e => e.preventDefault();
  k.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.close) { k.hidden = true; return; }
    const inp = lastInput && document.body.contains(lastInput) ? lastInput : $('#q');
    const st = inp.selectionStart ?? inp.value.length, en = inp.selectionEnd ?? inp.value.length;
    if (b.dataset.bs) { const a = Math.max(0, st === en ? st - 1 : st); inp.value = inp.value.slice(0, a) + inp.value.slice(en); inp.setSelectionRange(a, a); }
    else { inp.value = inp.value.slice(0, st) + b.dataset.ch + inp.value.slice(en); inp.setSelectionRange(st + b.dataset.ch.length, st + b.dataset.ch.length); }
    inp.dispatchEvent(new Event('input'));
    inp.focus();
  };
}

/* ---------------- history ---------------- */
const getH = () => JSON.parse(localStorage.getItem('mikra.hist') || '[]');
const getSaved = () => JSON.parse(localStorage.getItem('mikra.saved') || '[]');
function addHistory(c, q, s) {
  const h = getH().filter(x => !(x.c === c && x.q === q && x.s === s));
  h.unshift({ c, q, s, t: Date.now() });
  localStorage.setItem('mikra.hist', JSON.stringify(h.slice(0, 60)));
}
function openHist(btn) {
  const pop = $('#histPop');
  const item = (x, i, saved) => `<div class="item" data-i="${i}" data-saved="${saved ? 1 : ''}"><span class="muted">${esc(x.c)}</span> <code>${esc(x.q)}</code> ${x.s ? `<span class="muted">in ${esc(x.s)}</span>` : ''}${saved ? ` <a data-unsave="${i}" title="remove">✕</a>` : ''}</div>`;
  const sv = getSaved(), h = getH();
  pop.innerHTML = `<button id="saveCur" ${ST.q ? '' : 'disabled'}>★ Save current search</button><h4>Saved</h4>${sv.length ? sv.map((x, i) => item(x, i, true)).join('') : '<div class="muted">None yet.</div>'}<h4>Recent</h4>${h.map((x, i) => item(x, i)).join('') || '<div class="muted">None yet.</div>'}`;
  placePop(pop, btn);
  pop.onclick = e => {
    if (e.target.id === 'saveCur') { const s = getSaved(); s.unshift({ c: ST.corpus, q: ST.q, s: ST.scope }); localStorage.setItem('mikra.saved', JSON.stringify(s)); openHist(btn); return; }
    const un = e.target.closest('[data-unsave]'); if (un) { const s = getSaved(); s.splice(+un.dataset.unsave, 1); localStorage.setItem('mikra.saved', JSON.stringify(s)); openHist(btn); return; }
    const it = e.target.closest('.item'); if (!it) return;
    const x = (it.dataset.saved ? sv : h)[+it.dataset.i];
    pop.hidden = true;
    runSearch(x.c, x.q, { scope: x.s || '' });
  };
}
function placePop(pop, btn) {
  pop.hidden = false;
  const r = btn.getBoundingClientRect();
  pop.style.top = (r.bottom + 6) + 'px';
  pop.style.left = Math.max(8, Math.min(window.innerWidth - pop.offsetWidth - 8, r.right - pop.offsetWidth)) + 'px';
}

/* ---------------- settings popover ---------------- */
function openSettings(btn) {
  const pop = $('#settingsPop');
  const trOpts = ['auto', 'none', ...ENGLISH.filter(c => CMAP[c])].map(v => `<option value="${v}" ${S.trans === v ? 'selected' : ''}>${v === 'auto' ? 'automatic' : v === 'none' ? 'none' : esc(CMAP[v].name)}</option>`).join('');
  pop.innerHTML = `<h4>Transliteration</h4>
    <label><select id="sTr"><option value="off">off</option><option value="under">under the text</option><option value="only">instead of the text</option></select></label>
    <label><select id="sTs"><option value="academic">academic (bərēšît)</option><option value="simple">simple (bereshit)</option></select></label>
    <h4>Hebrew</h4>
    <label><input type="checkbox" id="sAc"> cantillation accents</label>
    <label><input type="checkbox" id="sVo"> vowel points</label>
    <label>size <input type="range" id="sFs" min="1" max="2" step="0.05"></label>
    <h4>Display</h4>
    <label><input type="checkbox" id="sIl"> interlinear glosses in the reader</label>
    <label><input type="checkbox" id="sPa"> show parsing codes / labels</label>
    <label>concordance context <input type="number" id="sCx" min="2" max="20" style="width:4em"> words</label>
    <label>translation under verses <select id="sTv">${trOpts}</select></label>
    <label>theme <select id="sTh"><option value="light">light</option><option value="sepia">sepia</option><option value="dark">dark</option></select></label>
    <h4>Dead Sea Scrolls</h4>
    <label>search <select id="sRc"><option value="none">only fully preserved words</option><option value="partial">words with a surviving letter</option><option value="all">also wholly reconstructed words</option></select></label>`;
  $('#sTr').value = S.translit; $('#sTs').value = S.tstyle; $('#sAc').checked = S.accents; $('#sVo').checked = S.vowels; $('#sFs').value = S.hfs;
  $('#sIl').checked = S.interlinear; $('#sPa').checked = S.showParse; $('#sCx').value = S.ctx; $('#sTh').value = S.theme; $('#sRc').value = S.dssRecon === true ? 'all' : S.dssRecon || 'partial';
  const upd = () => {
    Object.assign(S, { translit: $('#sTr').value, tstyle: $('#sTs').value, accents: $('#sAc').checked, vowels: $('#sVo').checked, hfs: +$('#sFs').value, interlinear: $('#sIl').checked, showParse: $('#sPa').checked, ctx: +$('#sCx').value || 7, trans: $('#sTv').value, theme: $('#sTh').value });
    const rc = $('#sRc').value !== S.dssRecon; S.dssRecon = $('#sRc').value;
    saveS(); applySettings(); renderReader(); if (rc && ST.res && ST.corpus === 'dss') runSearch(); else if (ST.res) renderResults();
  };
  $$('select,input', pop).forEach(el => el.onchange = upd);
  $('#sFs').oninput = () => { S.hfs = +$('#sFs').value; applySettings(); };
  placePop(pop, btn);
}

/* ---------------- columns dialog ---------------- */
function openCols() {
  const dlg = $('#colsDlg');
  const choices = CORPORA.filter(c => c.kind !== 'xref');
  dlg.innerHTML = `<div class="dlg"><button class="close" id="colsClose">Done</button><h2>Texts in the parallel view</h2><p class="muted">Pick the versions to show side by side (aligned by Hebrew verse numbering).</p>
    <div class="colgrid">${choices.map(c => `<label><input type="checkbox" value="${c.id}" ${S[colsKey()].includes(c.id) ? 'checked' : ''}> <span>${esc(c.name)}<br><span class="muted">${esc(c.license || '')}</span></span></label>`).join('')}</div>
    <h3>Presets</h3><div class="chips">
      <span class="chip" data-preset="heb,lxx,tg,jps">MT · LXX · Targum · JPS</span>
      <span class="chip" data-preset="heb,mam,sp,dss">Hebrew witnesses</span>
      <span class="chip" data-preset="heb,tg,tgen">Targum study</span>
      <span class="chip" data-preset="heb,lxx,brenton">Hebrew–Greek</span>
      <span class="chip" data-preset="heb,kjv,jps,bsb">MT · KJV · JPS · BSB</span>
      <span class="chip" data-preset="heb,ylt,rotherham,asv">Literal English</span>
      <span class="chip" data-preset="kjv,asv,ylt,darby,bsb,jps">Compare English versions</span>
      <span class="chip" data-preset="heb,syr,vul,dra">Peshitta &amp; Vulgate</span>
      <span class="chip" data-preset="heb,lxx,tg,syr,vul">All ancient versions</span></div></div>`;
  dlg.showModal();
  $$('input[type=checkbox]', dlg).forEach(el => el.onchange = () => { S[colsKey()] = $$('input:checked', dlg).map(x => x.value); saveS(); renderReader(); });
  $$('[data-preset]', dlg).forEach(el => el.onclick = () => { S[colsKey()] = el.dataset.preset.split(','); saveS(); dlg.close(); renderReader(); });
  $('#colsClose').onclick = () => dlg.close();
}

/* ---------------- help ---------------- */
function openHelp() {
  const dlg = $('#helpDlg');
  const src = CORPORA.map(c => `<tr><td><b>${esc(c.name)}</b></td><td>${esc(c.license || '')}</td><td>${esc(c.attribution || '')}${c.source ? ` <a href="${esc(c.source)}" target="_blank" rel="noopener">source</a>` : ''}${c.notes ? `<div class="muted">${esc(c.notes)}</div>` : ''}</td></tr>`).join('');
  dlg.innerHTML = `<div class="dlg"><button class="close" id="helpClose">Close</button><h2>How to search</h2>
  <p>Type Hebrew, Greek, Syriac, Latin or English words, or use <b>Builder</b> to put together a grammatical search without memorizing syntax. Results open in the parallel reader; hover any Hebrew or Greek word for <i>Instant Details</i>, and click it for the lexicon. Words of the Targum, Peshitta and Vulgate are clickable too: they open the Jastrow, Syriac or Latin dictionary, and with <i>interlinear</i> on they get a word-by-word gloss.</p>
  <p><b>Lexica</b> (button at the top, or <kbd>d</kbd>): browsable dictionaries for Biblical Hebrew and Aramaic (BDB), Greek (LSJ, Abbott-Smith, Dodson), Latin (Lewis &amp; Short, Whitaker's Words), Jewish Aramaic (Jastrow) and Syriac (ETCBC, SEDRA), with paradigm tables for every word and a transliteration converter.</p>
  <p><b>Search assistant:</b> as you type, the box under the search bar shows how your search will be read, points out problems with a one-click fix, and suggests fields, values and dictionary words (<kbd>↓</kbd>/<kbd>↑</kbd> to choose, <kbd>Tab</kbd> or <kbd>Enter</kbd> to take one). Plain words work too: <code>niphal ברא</code> or <code>imperative plural</code> become a grammatical search.</p>
  <h3>Words and phrases</h3>
  <table>
  <tr><td><code>ברא</code></td><td>a word by its consonants (vowels and accents ignored). Prefixes count as part of the word, so use <code>*ארץ</code> or <code>lemma:ארץ</code> to include הארץ, בארץ…</td></tr>
  <tr><td><code>בָּרָא</code></td><td>with vowels: only that vocalization</td></tr>
  <tr><td><code>*</code> <code>?</code></td><td>wildcards: any letters / one letter</td></tr>
  <tr><td><code>"ויאמר אלהים"</code> or <code>ויאמר אלהים</code></td><td>words in sequence</td></tr>
  <tr><td><code>A ~3 B</code></td><td>B within 3 words after A</td></tr>
  <tr><td><code>A &amp; B</code></td><td>A and B anywhere in the same verse</td></tr>
  <tr><td><code>A ~~5 B</code></td><td>B within 5 words before <i>or</i> after A, across verse boundaries (same book)</td></tr>
  <tr><td><code>A &amp;1 B</code></td><td>B in the same verse as A or the verse before or after (<code>&amp;2</code>: two verses each way)</td></tr>
  <tr><td><code>A @clause B</code>, <code>A @phrase B</code></td><td>A and B in the same clause or phrase, in any order (Hebrew Bible, BHSA syntax)</td></tr>
  <tr><td><code>[cond cond]</code> or <code>cond+cond</code></td><td>several conditions on <b>one</b> word. Without brackets, <code>lemma:ברא stem:qal</code> means two words in a row; the line above the results always says how a search was read.</td></tr>
  <tr><td><code>!cond</code></td><td>NOT (e.g. <code>[root:ברא !stem:qal]</code>)</td></tr>
  <tr><td><code>a|b</code></td><td>OR inside a field (e.g. <code>stem:piel|pual</code>)</td></tr>
  <tr><td><code>lemma:=1</code> <code>root:=1</code></td><td>same lemma / root as word 1 of the query (agreement). <code>[form:infinitive-absolute] ~2 [pos:verb lemma:=1]</code> finds paronomastic infinitives; <code>[pos:verb] ~4 [pos:noun root:=1]</code> finds cognate accusatives. <code>!lemma:=1</code> = a different lemma.</td></tr>
  </table>
  <h3>Hebrew fields (MT)</h3>
  <table>
  <tr><td><code>lemma:</code></td><td>dictionary form or Strong's number: <code>lemma:אמר</code>, <code>lemma:559</code>, <code>lemma:1254a</code>. Consonants match every homonym (<code>lemma:חסד</code> = kindness, shame and the verb); the line above the results lets you keep just one.</td></tr>
  <tr><td><code>root:</code></td><td>all words derived from a root (BDB/OSHB root grouping): <code>root:קדש</code></td></tr>
  <tr><td><code>gloss:</code></td><td>English meaning: <code>gloss:create</code>, <code>gloss:holy*</code></td></tr>
  <tr><td><code>pos:</code></td><td>verb, noun, name, adjective, pronoun, preposition, conjunction, adverb, particle</td></tr>
  <tr><td><code>stem:</code></td><td>qal, niphal, piel, pual, hiphil, hophal, hithpael, polel, polal, hithpolel, pilpel, qal-passive…; Aramaic peal, peil, pael, haphel, aphel, hithpeel, hithpaal, shaphel…</td></tr>
  <tr><td><code>form:</code></td><td>perfect (qatal), weqatal, imperfect (yiqtol), wayyiqtol, cohortative, jussive, imperative, participle, passive-participle, infinitive-construct, infinitive-absolute</td></tr>
  <tr><td><code>person: gender: number: state:</code></td><td>1/2/3; masculine/feminine/common; singular/plural/dual; absolute/construct/determined. Shorthand <code>pgn:3ms</code></td></tr>
  <tr><td><code>suffix:</code></td><td>any, none, pronominal, directional, paragogic, or a person: <code>suffix:3ms</code>, <code>suffix:2</code></td></tr>
  <tr><td><code>prefix:</code></td><td>and, the, prep, interrogative, relative, none</td></tr>
  <tr><td><code>lang:</code></td><td>hebrew or aramaic</td></tr>
  <tr><td><code>freq:</code></td><td>frequency of the word (BDB lexeme) in the Bible: <code>freq:1</code> (hapax legomena; <code>[freq:1 !pos:name]</code> without names), <code>freq:&lt;5</code>, <code>freq:2-10</code>. Strong's numbers that BDB treats as one word are counted together.</td></tr>
  <tr><td><code>morph:</code></td><td>raw OSHB code with wildcards: <code>morph:Vqp3*</code></td></tr>
  </table>
  <h3>Syntax (Hebrew Bible, from the ETCBC BHSA)</h3>
  <p>Every word carries the syntax of the phrase and clause it belongs to. A word inside a subject phrase matches <code>function:subject</code>, and so on. In clause codes, W = we-, Z = verb first, x = another element before the verb, X = an explicit subject, 0 = no explicit subject (e.g. <code>WayX</code> wayyiqtol with an explicit subject, <code>XQtl</code> subject + qatal).</p>
  <table>
  <tr><td><code>function:</code></td><td>phrase function: subject, object, predicate, complement, adjunct, predicate-complement, time, location, modifier, negation, vocative, question, fronted, relative, conjunction… or the ETCBC code (Subj, Objc, Pred, PreC, PreO, Cmpl, Adju…)</td></tr>
  <tr><td><code>phrase:</code></td><td>phrase type: NP, VP, PP, CP, AdvP, AdjP, PrNP (proper name), NegP, pronoun…</td></tr>
  <tr><td><code>clause:</code></td><td>clause type: wayyiqtol, weqatal, qatal, yiqtol, imperative, nominal, verbless, participle, infinitive, casus-pendens… or the exact ETCBC code (Way0, WayX, xQtX, NmCl, InfC…)</td></tr>
  <tr><td><code>clausekind:</code></td><td>verbal, nominal, without-predicate</td></tr>
  <tr><td><code>rela:</code></td><td>how the clause relates to its mother clause: object, subject, attributive, adjunct, coordinated, complement, resumptive</td></tr>
  </table>
  <p>Examples: <code>function:subject+lemma:יהוה</code> (YHWH as subject) · <code>[pos:verb stem:hiphil] @clause [function:object lemma:אלהים]</code> · <code>[clause:nominal function:predicate-complement pos:adjective]</code> · <code>lemma:ירא @clause [function:object lemma:יהוה]</code></p>
  <p>Ketiv/qere: both the written and the read form are searched.</p>
  <h3>Greek fields (LXX)</h3>
  <p><code>lemma:</code> (e.g. <code>lemma:ποιέω</code> or <code>lemma:G4160</code>), <code>gloss:</code>, <code>pos:</code>, <code>tense:</code> present/imperfect/future/aorist/perfect/pluperfect, <code>voice:</code>, <code>mood:</code>, <code>case:</code>, <code>person:</code>, <code>gender:</code>, <code>number:</code>, <code>freq:</code>, <code>morph:</code> (CCAT code, e.g. <code>morph:V.AAI*</code>). Accents are ignored.</p>
  <h3>Other texts</h3><p>In the Targumim the divine name is written <span class="he">יְיָ</span>; <code>יהוה</code>, <code>ייי</code> or <code>יי</code> find it with any prefix. Dead Sea Scrolls: by default a word counts if at least one of its letters survives; Settings ⚙ can restrict this to fully preserved words or include reconstructions. Targum, Peshitta, Vulgate, MAM, Samaritan Pentateuch, Dead Sea Scrolls and the English versions support word and phrase search with wildcards. Latin ignores j/i and v/u.</p>
  <h3>Keyboard</h3><p><kbd>/</kbd> search box · <kbd>j</kbd>/<kbd>k</kbd> next/previous result · <kbd>[</kbd>/<kbd>]</kbd> previous/next chapter · <kbd>b</kbd> builder · <kbd>w</kbd> witnesses · <kbd>p</kbd> parallel · <kbd>l</kbd> lexicon · <kbd>x</kbd> cross references · <kbd>d</kbd> Lexica · <kbd>n</kbd> new tab · <kbd>{</kbd>/<kbd>}</kbd> previous/next tab · <kbd>T</kbd> reopen closed tab · <kbd>Ctrl</kbd>-click open in a new tab · <kbd>?</kbd> help · <kbd>Esc</kbd> close</p>
  <h3>Sources and licenses</h3><table>${src}</table>
  <p class="muted">Lexicon: Open Scriptures Hebrew Lexicon (CC BY 4.0) with the public-domain Brown–Driver–Briggs and Strong's dictionaries. Hebrew glosses: <a href="https://github.com/STEPBible/STEPBible-Data" target="_blank" rel="noopener">STEPBible.org TBESH</a>, Tyndale House Cambridge (CC BY 4.0; sub-meanings split into alternative glosses). Lexica: Liddell–Scott–Jones and Lewis &amp; Short (Perseus Digital Library, CC BY-SA 4.0), Abbott-Smith and Dodson (public domain), Whitaker's Words (free for any use), Jastrow (public domain, digitized by Sefaria), ETCBC Syriac Corpus (CC BY-NC 4.0) and SEDRA III (George A. Kiraz, Syriac Computing Institute; personal and academic non-profit use). This work makes use of the Syriac Electronic Data Retrieval Archive (SEDRA) by George A. Kiraz, distributed by the Syriac Computing Institute. Fonts: Noto (OFL). This is a free, non-commercial site; several sources are licensed CC BY-NC.</p></div>`;
  dlg.showModal();
  $('#helpClose').onclick = () => dlg.close();
}

/* ---------------- welcome ---------------- */
function renderWelcome() {
  if (!$('#welcome')) return;
  if (SIMPLE()) return renderWelcomeSimple();
  const ex = [
    ['heb', 'root:ברא', 'Every word from the root ברא'],
    ['heb', '[root:קדש stem:hiphil]', 'Hiphil of קדש'],
    ['heb', '[pos:verb form:wayyiqtol pgn:3ms] [lemma:אלהים]', 'wayyiqtol 3ms followed by אלהים'],
    ['heb', 'lemma:חסד & lemma:אמת', 'חסד and אמת in the same verse'],
    ['heb', '[stem:niphal form:participle suffix:none]', 'Niphal participles'],
    ['heb', '[freq:1 !pos:name]', 'Hapax legomena (without names)'],
    ['heb', 'lemma:דבר ~3 lemma:יהוה', '“word … of YHWH” within 3 words'],
    ['heb', '[form:infinitive-absolute] ~2 [pos:verb !form:infinitive-absolute lemma:=1]', 'Infinitive absolute with a finite verb of the same lemma (paronomasia)'],
    ['heb', '[pos:verb] ~4 [pos:noun root:=1]', 'Cognate accusative: a verb and a noun of the same root'],
    ['heb', 'lang:aramaic+pos:verb', 'Biblical Aramaic verbs'],
    ['lxx', 'lemma:δικαιοσύνη', 'δικαιοσύνη in the Septuagint'],
    ['lxx', '[pos:verb tense:aorist mood:imperative]', 'Aorist imperatives (LXX)'],
    ['tg', 'מימרא', 'Memra in the Targumim'],
    ['dss', 'אלוהים', 'Plene spelling in the scrolls'],
  ];
  $('#welcome').innerHTML = `<div class="tour-cta"><button class="primary" id="wTour">▶ Take the guided tour</button><a class="btnlink" href="guide.html">Read the step-by-step guide</a>${localStorage.getItem('mikra.toured') ? '' : '<span class="muted">New here? The tour takes about 3 minutes and uses live examples.</span>'}</div>
    <h2>Mikra: a concordance of the Hebrew Bible and its ancient versions</h2>
    <p>Search the Masoretic text by form, lemma, root and full grammatical parsing, then compare each verse across the Targum, Septuagint, Peshitta, Vulgate, the Samaritan Pentateuch and the Dead Sea Scrolls. Everything runs in your browser: once a text is loaded, searches take milliseconds.</p>
    <div class="examples">${ex.map(([c, q, d]) => `<div class="ex" data-corpus="${c}" data-search="${esc(q)}"><code dir="ltr">${qHTML(q)}</code><div class="muted">${esc(d)} · ${esc(CMAP[c].name)}</div></div>`).join('')}</div>
    <p class="muted">Tip: click any Hebrew word in the reader for its BDB entry, all of its forms, and how the LXX, Targum, Peshitta and Vulgate translate it. The <b>Witnesses</b> tab compares MT, MAM, SP and the scrolls word by word. Targum, Peshitta and Vulgate words open their dictionaries too, and <a data-open-lexica>Lexica</a> has dictionaries, paradigms and a transliterator for all six languages.</p>`;
}

function renderWelcomeSimple() {
  const card = (icon, title, desc, items) => `<div class="wcard"><div class="wc-h"><span class="wc-i">${icon}</span><b>${title}</b></div><p class="muted">${desc}</p><div class="wc-items">${items}</div></div>`;
  const s = (c, q, label) => `<button class="pill" data-corpus="${c}" data-search="${esc(q)}">${label || esc(q)}</button>`;
  const r = (ref, label) => `<button class="pill" data-sref="${esc(ref)}">${esc(label || ref)}</button>`;
  $('#welcome').innerHTML = `<div class="hero">
    <h2>Explore the Bible in its original languages</h2>
    <p>Type anything in the search box above: an English word, a verse, or a Hebrew word. Then click a result to read it next to the Hebrew, and click any Hebrew word to learn what it means.</p>
    <div class="tour-cta"><button class="primary" id="wTour">▶ Show me how (3-minute tour)</button><a class="btnlink" href="guide.html">Step-by-step guide</a></div></div>
    <div class="wcards">
    ${card('🔎', 'Find a word', 'Every verse that uses a word, in English or Hebrew.', s('kjv', 'shepherd') + s('kjv', 'lovingkindness') + s('bsb', 'covenant') + s('heb', 'שלום', '<bdi>שלום</bdi> (peace)'))}
    ${card('📖', 'Read a passage', 'Open a chapter with the Hebrew and English side by side.', r('Gen 1:1', 'Genesis 1') + r('Ps 23:1', 'Psalm 23') + r('Isa 53:1', 'Isaiah 53') + r('Deut 6:4', 'Deuteronomy 6:4'))}
    ${card('🌱', 'Study a Hebrew word', 'See the Hebrew words behind an English idea, and every place they appear.', s('heb', 'gloss:love', 'Hebrew words for “love”') + s('heb', 'gloss:mercy', '… for “mercy”') + s('heb', 'lemma:חסד', '<bdi>חסד</bdi> (hesed, loyal love)') + s('heb', 'root:ברך', 'words from <bdi>ברך</bdi> (bless)'))}
    ${card('🏛️', 'Compare ancient translations', 'How the Greek Septuagint renders a verse, side by side with the Hebrew.', r('Isa 7:14', 'Isaiah 7:14') + r('Gen 1:1', 'Genesis 1:1') + s('lxx', 'λόγος', '<bdi>λόγος</bdi> (word) in the Greek'))}
    </div>
    <p class="muted center">Want grammatical searches, manuscripts and statistics? Switch to <a data-mode="advanced">Advanced</a> at the top right. Hover over any underlined term for a plain-English explanation.</p>`;
}

/* ---------------- workspace tabs ----------------
   Each tab is a whole workspace: a search with its results, a place in the text, and the views
   beside it. The tab you are in owns the page; others keep their rendered results (and scroll)
   in a detached fragment, so switching back is instant. Tabs are saved in localStorage. */
const TKEY = 'mikra.tabs';
let TABS = [], ACTIVE = null, CLOSED = [];
const TCACHE = new Map();
const tabId = () => 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const curTab = () => TABS.find(t => t.id === ACTIVE);
const BLANK = () => ({ corpus: ST.corpus, q: '', scope: '', ref: { ...ST.ref }, tab: 'kwic', rtab: 'parallel', stab: ST.stab, sort: 'canon', lemma: null });
function lemmaLabel(l) {
  if (!l) return '';
  if (l.corpus === 'lxx') return LXXLEM && LXXLEM[l.key] ? LXXLEM[l.key][0] : '';
  return HEBLEX && HEBLEX.lemmas[l.key] ? HEBLEX.lemmas[l.key][0] : '';
}
function snap() {
  const prev = curTab(), l = ST.lemma;
  const lab = lemmaLabel(l) || (prev && prev.st.lemma && l && prev.st.lemma.key === l.key ? prev.st.lab : '');
  return { corpus: ST.corpus, q: ST.q, scope: ST.scope, ref: { ...ST.ref }, tab: ST.tab, rtab: ST.rtab, stab: ST.stab, sort: ST.sort, lemma: l ? { ...l } : null, lab };
}
function tabInfo(st) {
  const ref = `${bookName(st.ref.b)} ${st.ref.c}`;
  if (st.q) return { i: '⌕', t: st.q, tip: `Search: ${st.q}\nin ${CMAP[st.corpus] ? CMAP[st.corpus].name : st.corpus}${st.scope ? ' · ' + st.scope : ''}\nReader at ${ref}:${st.ref.v}` };
  if (st.lemma && st.rtab === 'lexicon') { const w = lemmaLabel(st.lemma) || st.lab || 'Lexicon'; return { i: 'ℓ', t: w, tip: `Lexicon: ${w}` }; }
  return { i: '❡', t: ref, tip: `Reading ${ref}:${st.ref.v}` };
}
function renderTabStrip() {
  const list = $('#wtabs .wt-list');
  if (!list || $('[contenteditable="true"]', list)) return;  // don't clobber a rename in progress
  list.innerHTML = TABS.map(t => {
    const x = tabInfo(t.st), on = t.id === ACTIVE;
    return `<div class="wt${on ? ' on' : ''}" role="tab" aria-selected="${on}" draggable="true" data-id="${t.id}" title="${esc(x.tip)}&#10;Double-click to rename · middle-click to close · drag to reorder"><span class="wt-i">${x.i}</span><span class="wt-t">${esc(t.title || x.t)}</span><button class="wt-x" title="Close tab">×</button></div>`;
  }).join('');
  const on = $('.wt.on', list);
  if (on && (on.offsetLeft < list.scrollLeft || on.offsetLeft + on.offsetWidth > list.scrollLeft + list.clientWidth)) list.scrollLeft = on.offsetLeft - 20;
}
function saveTabs() {
  if (!ACTIVE) return;
  const t = curTab(); if (t) t.st = snap();
  try { localStorage.setItem(TKEY, JSON.stringify({ tabs: TABS.map(({ id, title, st }) => ({ id, title, st })), active: ACTIVE, closed: CLOSED.slice(-10) })); } catch (e) { /* storage full or blocked */ }
  renderTabStrip();
}
function syncForm() {
  fillCorpus();
  $('#corpus').value = ST.corpus; $('#q').value = ST.q; $('#scope').value = ST.scope;
  if (ST.scope && $('#scope').value !== ST.scope) { const o = document.createElement('option'); o.value = o.textContent = ST.scope; $('#scope').appendChild(o); $('#scope').value = ST.scope; }
  switchCorpus();
  $('#goto').value = `${bookName(ST.ref.b)} ${ST.ref.c}:${ST.ref.v}`;
  $('#sortSel').value = ST.sort;
  $$('#results .pane-tabs [data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === ST.tab));
}
function stashTab() {
  const t = curTab(); if (!t) return;
  t.st = snap();
  const body = $('#resultsBody'), qp = $('#qplan'), top = body.scrollTop;
  const frag = document.createDocumentFragment(), qf = document.createDocumentFragment();
  while (body.firstChild) frag.appendChild(body.firstChild);
  while (qp.firstChild) qf.appendChild(qp.firstChild);
  TCACHE.set(t.id, { frag, qf, qh: qp.hidden, top, res: ST.res, sid: ST.sid, rows: kwicRows, from: kwicFrom, hit: curHit, hint: HINT, status: statusEl.innerHTML, ver: RVER, hl: readerHL });
}
function activate(id) {
  const t = TABS.find(x => x.id === id); if (!t) return;
  if (ACTIVE === id) return;
  if (ACTIVE) stashTab();
  ACTIVE = id;
  Object.assign(ST, BLANK(), JSON.parse(JSON.stringify(t.st)));
  delete ST.lab;
  const c = TCACHE.get(id); TCACHE.delete(id);
  const body = $('#resultsBody'), qp = $('#qplan');
  body.innerHTML = ''; qp.innerHTML = '';
  syncForm();
  if (c && (c.res || !ST.q)) {
    body.appendChild(c.frag); qp.appendChild(c.qf); qp.hidden = c.qh;
    ST.res = c.res; ST.sid = c.sid; kwicRows = c.rows; kwicFrom = c.from; curHit = c.hit; HINT = c.hint; readerHL = c.hl;
    setStatus(c.status);
    body.scrollTop = c.top;
    if (c.ver !== RVER) { if (ST.res) renderResults(); else renderWelcome(); }
  } else {
    ST.res = null; ST.sid = null; kwicRows = []; kwicFrom = 0; curHit = -1; HINT = ''; readerHL = null;
    setStatus(''); qp.hidden = true;
    if (ST.q) runSearch(undefined, undefined, { quiet: true });
    else { body.innerHTML = '<div id="welcome"></div>'; renderWelcome(); }
  }
  setNavCount(ST.res && ST.res.total);
  $('#mhit').hidden = true;
  renderReader(true);
  history.replaceState(null, '', '#' + hashOf(ST));
  saveTabs();
}
function newTab(st = {}, opts = {}) {
  const t = { id: tabId(), title: opts.title || '', st: Object.assign(BLANK(), st) };
  TABS.splice(TABS.findIndex(x => x.id === ACTIVE) + 1, 0, t);
  if (opts.background) {
    saveTabs();
    const el = $(`.wt[data-id="${t.id}"]`); if (el) el.classList.add('fresh');
  } else {
    activate(t.id);
    if (opts.focus) { $('#q').focus(); }
  }
  return t;
}
function closeTab(id) {
  const i = TABS.findIndex(x => x.id === id); if (i < 0) return;
  if (id === ACTIVE) curTab().st = snap();
  const [t] = TABS.splice(i, 1);
  TCACHE.delete(id);
  CLOSED.push({ title: t.title, st: t.st });
  if (id !== ACTIVE) return saveTabs();
  ACTIVE = null;
  if (!TABS.length) TABS.push({ id: tabId(), title: '', st: Object.assign(BLANK(), { ref: t.st.ref }) });
  activate(TABS[Math.min(i, TABS.length - 1)].id);
}
function reopenTab() { const c = CLOSED.pop(); if (c) newTab(c.st, { title: c.title }); }
function cycleTab(d) {
  if (TABS.length < 2) return;
  const i = TABS.findIndex(x => x.id === ACTIVE);
  activate(TABS[(i + d + TABS.length) % TABS.length].id);
}
function initTabs() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(TKEY) || 'null'); } catch (e) { /* ignore */ }
  const here = snap();  // what the address bar asked for (readHash already ran)
  if (saved && Array.isArray(saved.tabs)) {
    TABS = saved.tabs.filter(t => t && t.id && t.st && t.st.ref && STRUCT[t.st.ref.b]);
    CLOSED = Array.isArray(saved.closed) ? saved.closed : [];
  }
  if (!TABS.length) { TABS = [{ id: tabId(), title: '', st: here }]; ACTIVE = TABS[0].id; return; }
  let act = TABS.find(t => t.id === saved.active) || TABS[0];
  // a link to a different search or passage opens in its own tab instead of replacing one
  if (location.hash.length > 1 && hashOf(here) !== hashOf(act.st)) {
    act = TABS.find(t => hashOf(t.st) === hashOf(here));
    if (!act) { act = { id: tabId(), title: '', st: here }; TABS.push(act); }
  }
  ACTIVE = act.id;
  Object.assign(ST, act.st);
  delete ST.lab;
}
/* ctrl/cmd-click or middle-click: open a link, word, verse or result in a new tab (shift: and go there) */
const NEWTAB_SEL = '[data-lemma],[data-ref],[data-sref],[data-search],[data-root],[data-q],#resultsBody [data-h],.w[data-i]';
function linkState(el) {
  const lexView = Layout.inSide('lexicon') ? { stab: 'lexicon' } : { rtab: 'lexicon' };
  if (el.dataset.lemma) { const [c, k] = el.dataset.lemma.split(':'); return { lemma: { corpus: c, key: k }, ...lexView }; }
  if (el.dataset.ref) { const x = parseOsis(el.dataset.ref); return x && STRUCT[x.b] ? { ref: x } : null; }
  if (el.dataset.sref) { const x = parseRef(el.dataset.sref); return x ? { ref: x } : null; }
  if (el.dataset.root) return { corpus: 'heb', q: 'root:' + el.dataset.root };
  if (el.dataset.search) return { corpus: el.dataset.corpus || ST.corpus, q: el.dataset.search, scope: ST.scope };
  if (el.dataset.q) return { corpus: ST.corpus, q: el.dataset.q, scope: ST.scope };
  if (el.dataset.h !== undefined) {
    const r = kwicRows[+el.dataset.h]; if (!r) return null;
    const mt = (CMAP[ST.corpus].books.find(x => x.id === r.b) || {}).mt || r.b, [c, v] = r.k.split(':').map(Number);
    return STRUCT[mt] ? { ref: { b: mt, c, v } } : null;
  }
  if (el.dataset.i !== undefined) {
    const o = REG[+el.dataset.i]; if (!o) return null;
    if (o.kind === 'heb') { const k = lemKey(o.w[1]); return k ? { lemma: { corpus: 'heb', key: k }, ...lexView } : null; }
    if (o.kind === 'lxx') return { lemma: { corpus: 'lxx', key: String(o.w[1]) }, ...lexView };
  }
  return null;
}
function openFrom(e) {
  if (e.target.closest('#wtabs, .popover, dialog')) return;
  const el = e.target.closest(NEWTAB_SEL); if (!el) return;
  const st = linkState(el); if (!st) return;
  e.preventDefault(); e.stopImmediatePropagation();
  newTab(st, { background: !e.shiftKey });
}
document.addEventListener('click', e => { if ((e.ctrlKey || e.metaKey) && e.button === 0) openFrom(e); }, true);
document.addEventListener('auxclick', e => { if (e.button === 1) openFrom(e); }, true);
document.addEventListener('mousedown', e => { if (e.button === 1 && e.target.closest(NEWTAB_SEL + ',.wt')) e.preventDefault(); }, true);
/* tab strip */
(() => {
  const strip = $('#wtabs');
  let dragId = null;
  strip.addEventListener('click', e => {
    if (e.target.closest('.wt-new')) return newTab({}, { focus: true });
    const t = e.target.closest('.wt'); if (!t) return;
    if (e.target.closest('.wt-x')) return closeTab(t.dataset.id);
    if (!e.target.closest('[contenteditable="true"]')) activate(t.dataset.id);
  });
  strip.addEventListener('auxclick', e => { const t = e.target.closest('.wt'); if (t && e.button === 1) closeTab(t.dataset.id); });
  strip.addEventListener('dblclick', e => {
    const t = e.target.closest('.wt');
    if (!t) { if (e.target.closest('.wt-list') || e.target === strip) newTab({}, { focus: true }); return; }
    const tt = $('.wt-t', t), tab = TABS.find(x => x.id === t.dataset.id), old = tt.textContent;
    tt.contentEditable = 'true'; t.draggable = false; tt.focus();
    getSelection().selectAllChildren(tt);
    const done = keep => {
      tt.removeAttribute('contenteditable');
      const v = tt.textContent.trim();
      if (keep && tab) tab.title = v && v !== tabInfo(tab.st).t ? v.slice(0, 60) : '';
      saveTabs();
    };
    tt.onkeydown = k => { if (k.key === 'Enter') { k.preventDefault(); tt.onblur = null; done(true); } else if (k.key === 'Escape') { tt.onblur = null; tt.textContent = old; done(false); } k.stopPropagation(); };
    tt.onblur = () => done(true);
  });
  strip.addEventListener('dragstart', e => { const t = e.target.closest('.wt'); if (!t) return; dragId = t.dataset.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'tab'); });
  strip.addEventListener('dragover', e => {
    if (!dragId) return;
    const t = e.target.closest('.wt'); $$('.wt.drop-before', strip).forEach(x => x.classList.remove('drop-before'));
    e.preventDefault();
    if (t && t.dataset.id !== dragId) t.classList.add('drop-before');
  });
  strip.addEventListener('drop', e => {
    if (!dragId) return;
    e.preventDefault();
    const t = e.target.closest('.wt'), from = TABS.findIndex(x => x.id === dragId);
    const [moved] = TABS.splice(from, 1);
    const to = t ? TABS.findIndex(x => x.id === t.dataset.id) : TABS.length;
    TABS.splice(to < 0 ? TABS.length : to, 0, moved);
    dragId = null; saveTabs();
  });
  strip.addEventListener('dragend', () => { dragId = null; $$('.wt.drop-before', strip).forEach(x => x.classList.remove('drop-before')); });
})();

Layout.init({
  // a view was moved between the reader and the side pane: show it where it went
  onViews: (v, to) => {
    if (to === 'side') ST.stab = v; else ST.rtab = v;
    if (CORPORA.length) { renderReader(true); writeHash(); }
  },
  onReflow: () => { if (CORPORA.length) renderReader(true); },
  onPanes: () => { if (CORPORA.length && Layout.sideVisible() && !$('#sideBody').firstChild) renderZone('side'); },
});

/* ---------------- wiring ---------------- */
document.addEventListener('click', e => { if (e.target.id === 'wTour' && window.Tour) Tour.start(); });
document.addEventListener('click', e => { const m = e.target.closest('[data-mode]'); if (m) setMode(m.dataset.mode); });
document.addEventListener('click', e => { const r = e.target.closest('[data-sref]'); if (r) { const x = parseRef(r.dataset.sref); if (x) gotoRef(x.b, x.c, x.v); } });
$('#corpus').addEventListener('change', () => { if (SIMPLE() && ST.q && $('#q').value.trim()) smartSearch($('#corpus').value, $('#q').value, ''); });
const SIMPLE_CORPORA = [['kjv', 'English: King James Version'], ['bsb', 'English: Berean Standard Bible (modern)'], ['jps', 'English: JPS 1917 (Jewish)'], ['heb', 'Hebrew (original text)'], ['lxx', 'Greek (Septuagint)']];
function fillCorpus() {
  const grp = (label, ids) => `<optgroup label="${label}">${ids.filter(c => CMAP[c]).map(c => `<option value="${c}">${esc(CMAP[c].name.replace(/ \(.*\)$/, ''))}</option>`).join('')}</optgroup>`;
  const sel = $('#corpus');
  if (SIMPLE()) {
    sel.innerHTML = SIMPLE_CORPORA.filter(([c]) => CMAP[c]).map(([c, n]) => `<option value="${c}">${esc(n)}</option>`).join('');
    if (!SIMPLE_CORPORA.some(([c]) => c === ST.corpus)) sel.insertAdjacentHTML('beforeend', `<option value="${ST.corpus}">${esc(CMAP[ST.corpus].name)}</option>`);
  } else sel.innerHTML = grp('Hebrew Bible', ['heb', 'mam']) + grp('Ancient versions', ['lxx', 'tg', 'tgpj', 'syr', 'vul']) + grp('Manuscripts', ['sp', 'dss']) + grp('English', ENGLISH);
  sel.value = ST.corpus;
}
function setMode(m) {
  S.mode = m; saveS(); applySettings(); fillCorpus(); switchCorpus(); renderWelcome(); renderReader();
  if (ST.res) renderResults();
  if (m === 'simple') { const b = $('#builder'); if (b) b.hidden = true; renderReader(); }
}
function switchCorpus() {
  ST.corpus = $('#corpus').value;
  slots = slots.map(s => ({ ...s, f: s.f.word ? { word: s.f.word } : {} }));
  if (!$('#builder').hidden) renderBuilder();
  const ph = SIMPLE() ? 'Type a word (love, shepherd, שלום), a verse (Psalm 23, Gen 1:1) or a phrase' : { heb: 'Search… e.g. [root:ברא stem:niphal]   or   [lemma:אמר] ~3 [lemma:יהוה]   or an English meaning: love', lxx: 'Search… e.g. lemma:λόγος   or   [tense:aorist mood:imperative]' }[ST.corpus] || 'Search words or phrases… (wildcards * ?)';
  $('#q').placeholder = ph;
}
async function boot() {
  [CORPORA, STRUCT] = await Promise.all([getJSON('corpora.json'), getJSON('structure.json')]);
  CORPORA.forEach(c => { CMAP[c.id] = c; });
  buildAliases();
  fillCorpus();
  const grp = (label, ids) => `<optgroup label="${label}">${ids.filter(c => CMAP[c]).map(c => `<option value="${c}">${esc(CMAP[c].name.replace(/ \(.*\)$/, ''))}</option>`).join('')}</optgroup>`;

  fillScope();
  renderWelcome();
  buildKeyboard();
  readHash();
  initTabs();
  fillCorpus();
  $('#corpus').value = ST.corpus; $('#q').value = ST.q; $('#scope').value = ST.scope;
  if (ST.scope && $('#scope').value !== ST.scope) { const o = document.createElement('option'); o.value = o.textContent = ST.scope; $('#scope').appendChild(o); $('#scope').value = ST.scope; }
  switchCorpus();
  $('#goto').value = `${bookName(ST.ref.b)} ${ST.ref.c}:${ST.ref.v}`;
  renderReader(true);
  saveTabs();
  if (ST.q) runSearch(undefined, undefined, { quiet: true });
  const tq = new URLSearchParams(location.search).get('tour');
  if (tq !== null && window.Tour) setTimeout(() => Tour.start(tq || undefined), 400);
  // warm up Hebrew engine in the background after first paint
  setTimeout(() => rpc('warm', { corpus: 'heb' }).catch(() => {}), 1500);
}
$('#searchForm').onsubmit = e => { e.preventDefault(); smartSearch($('#corpus').value, $('#q').value, SIMPLE() ? '' : ($('#scope').value === 'custom' ? '' : $('#scope').value)); };
$('#corpus').onchange = switchCorpus;
$('#q').addEventListener('focus', () => { lastInput = $('#q'); });
$('#builderBtn').onclick = () => { const b = $('#builder'); b.hidden = !b.hidden; if (!b.hidden) renderBuilder(); };
$('#bAdd').onclick = () => { slots.push(newSlot()); renderBuilder(); };
$('#bClear').onclick = () => { slots = [newSlot()]; renderBuilder(); };
$('#bRun').onclick = () => runSearch($('#corpus').value, builderQuery(), { scope: $('#scope').value });
$('#kbdBtn').onclick = () => { $('#kbd').hidden = !$('#kbd').hidden; };
$('#histBtn').onclick = e => { const p = $('#histPop'); if (!p.hidden) { p.hidden = true; return; } openHist(e.currentTarget); };
$('#settingsBtn').onclick = e => { const p = $('#settingsPop'); if (!p.hidden) { p.hidden = true; return; } openSettings(e.currentTarget); };
$('#helpBtn').onclick = openHelp;
$('#colsBtn').onclick = openCols;
$('#sortSel').onchange = e => { ST.sort = e.target.value; if (ST.tab === 'analysis') ST.tab = 'kwic'; renderResults(); };
$$('#results .pane-tabs [data-tab]').forEach(b => b.onclick = () => { ST.tab = b.dataset.tab; renderResults(); });
$$('[data-rtab]').forEach(b => { b.draggable = true; b.onclick = () => showView(b.dataset.rtab, true); });
$('#gotoForm').onsubmit = e => { e.preventDefault(); const r = parseRef($('#goto').value); if (r) gotoRef(r.b, r.c, r.v, { keepTab: true }); else $('#goto').select(); };
function stepChapter(d) {
  const ord = CMAP.heb.books.map(b => b.id);
  let { b, c } = ST.ref; c += d;
  if (c < 1) { const i = ord.indexOf(b) - 1; if (i < 0) return; b = ord[i]; c = STRUCT[b].length; }
  if (c > STRUCT[b].length) { const i = ord.indexOf(b) + 1; if (i >= ord.length) return; b = ord[i]; c = 1; }
  gotoRef(b, c, 1, { keepTab: true });
}
$('#prevCh').onclick = () => stepChapter(-1);
$('#nextCh').onclick = () => stepChapter(1);
$('#exportBtn').onclick = async () => {
  if (!ST.sid) return;
  const r = await rpc('export', { sid: ST.sid });
  const csv = [['book', 'ref', 'hit', 'lemma', 'parsing', 'verse'], ...r.rows].map(row => row.map(x => `"${String(x ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `mikra-${ST.corpus}-${ST.q.replace(/[^\w֐-׿]+/g, '_').slice(0, 40)}.csv`;
  a.click();
};
document.addEventListener('click', e => {
  for (const id of ['histPop', 'settingsPop']) { const p = $('#' + id); if (!p.hidden && !p.contains(e.target) && !e.target.closest('#histBtn,#settingsBtn')) p.hidden = true; }
});
document.addEventListener('keydown', e => {
  const typing = /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName);
  if (e.key === 'Escape') { $('#kbd').hidden = true; $('#layoutPop').hidden = true; $('#histPop').hidden = true; $('#settingsPop').hidden = true; if (typing) document.activeElement.blur(); return; }
  if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key;
  if (k === '/') { e.preventDefault(); $('#q').focus(); $('#q').select(); }
  else if (k === 'j') selectHit(Math.min(kwicRows.length - 1, curHit + 1));
  else if (k === 'k') selectHit(Math.max(0, curHit - 1));
  else if (k === ']') stepChapter(1);
  else if (k === '[') stepChapter(-1);
  else if (k === 'b') $('#builderBtn').click();
  else if (k === '?') openHelp();
  else if (k === 'd' && window.Lexica) Lexica.openBrowser();
  else if ({ w: 'witness', p: 'parallel', l: 'lexicon', x: 'xref', t: 'tools' }[k]) showView({ w: 'witness', p: 'parallel', l: 'lexicon', x: 'xref', t: 'tools' }[k], true);
  else if (k === 'n') newTab({}, { focus: true });
  else if (k === 'T') reopenTab();
  else if (k === '{' || k === '}') cycleTab(k === '}' ? 1 : -1);
});
// a link to another #q=…/#r=… on this page (e.g. from the guide, or Back/Forward) re-reads the state
window.addEventListener('hashchange', () => {
  const q0 = ST.q, c0 = ST.corpus, s0 = ST.scope;
  ST.lemma = null; ST.rtab = 'parallel';
  readHash();
  $('#corpus').value = ST.corpus; $('#q').value = ST.q; $('#scope').value = ST.scope;
  if (ST.corpus !== c0) switchCorpus();
  $('#goto').value = `${bookName(ST.ref.b)} ${ST.ref.c}:${ST.ref.v}`;
  renderReader(true);
  if (ST.q && (ST.q !== q0 || ST.corpus !== c0 || ST.scope !== s0)) runSearch(); else saveTabs();
});
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

/* ---------------- phone ----------------
   Under 760px wide: one pane at a time (results or reader) switched from a bottom bar,
   word details in a bottom sheet, popovers as sheets, swipe between chapters. */
(() => {
  const body = document.body, panes = { results: $('#results'), reader: $('#reader') };
  const scrollMem = {};
  let view = '';
  setView = v => {
    if (!PHONE()) { view = v; return; }
    closeSheets();
    if (v === view) return;
    const cur = view && panes[view] && $('.pane-body', panes[view]);
    if (cur) scrollMem[view] = cur.scrollTop;
    view = v;
    body.dataset.view = v;
    $$('#mnav [data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === v));
    const nb = $('.pane-body', panes[v]);
    if (nb && scrollMem[v] != null) requestAnimationFrame(() => { nb.scrollTop = scrollMem[v]; });
  };
  function closeSheets(keepMenu) {
    body.classList.remove('det-open');
    if (!keepMenu) { body.classList.remove('menu-open'); $('#mnavMore').setAttribute('aria-expanded', 'false'); }
    $('#histPop').hidden = true; $('#settingsPop').hidden = true;
    $$('.w.sel').forEach(x => x.classList.remove('sel'));
  }
  function apply() {
    const on = PHONE();
    body.classList.toggle('phone', on);
    if (on) { const v = view || (ST.q ? 'results' : (location.hash.includes('r=') ? 'reader' : 'results')); view = ''; setView(v); }
    else { delete body.dataset.view; closeSheets(); }
    $('#details .muted') && ($('#details .muted').textContent = on || matchMedia('(hover: none)').matches ? 'Tap a Hebrew or Greek word for its details.' : 'Instant details: hover over a Hebrew or Greek word.');
  }
  PHONE_MQ.addEventListener('change', apply);
  apply();
  $$('#mnav [data-view]').forEach(b => b.onclick = () => {
    if (b.dataset.view === view && !body.classList.contains('menu-open')) { const pb = $('.pane-body', panes[view]); pb && pb.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    closeSheets(); setView(b.dataset.view);
  });
  $('#mnavMore').onclick = e => {
    e.stopPropagation();
    const open = !body.classList.contains('menu-open');
    closeSheets(); body.classList.toggle('menu-open', open);
    e.currentTarget.setAttribute('aria-expanded', String(open));
  };
  // a choice in the More sheet closes it (the settings/history popovers open as their own sheets)
  $('.top-right').addEventListener('click', e => { if (PHONE() && e.target.closest('button,a')) setTimeout(() => { body.classList.remove('menu-open'); $('#mnavMore').setAttribute('aria-expanded', 'false'); }, 0); });
  // tap outside a sheet closes it
  document.addEventListener('click', e => {
    if (!PHONE()) return;
    if (e.target.closest('.sheet-x')) { closeSheets(); return; }
    if (body.classList.contains('det-open') && !e.target.closest('#details,.w[data-i],#mnav')) body.classList.remove('det-open');
    if (body.classList.contains('menu-open') && !e.target.closest('.top-right,#mnav')) { body.classList.remove('menu-open'); $('#mnavMore').setAttribute('aria-expanded', 'false'); }
  });
  // step through hits from the reader
  $('#mhit').onclick = e => {
    const b = e.target.closest('[data-mh]'); if (!b) return;
    const d = +b.dataset.mh;
    if (!d) { setView('results'); return; }
    const n = curHit + d;
    if (n < 0) return;
    if (n >= kwicRows.length) { if (ST.res && kwicRows.length < ST.res.total) moreRows().then(() => selectHit(n)); return; }
    selectHit(n);
  };
  // swipe left/right in the reader: next/previous chapter
  let sx = 0, sy = 0, st = 0;
  const rb = $('#readerBody');
  rb.addEventListener('touchstart', e => { const t = e.touches[0]; sx = t.clientX; sy = t.clientY; st = Date.now(); }, { passive: true });
  rb.addEventListener('touchend', e => {
    if (!PHONE() || ST.rtab !== 'parallel' || e.touches.length) return;
    const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy;
    if (Date.now() - st > 600 || Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) * 0.5) return;
    if (e.target.closest('.pg, table.t, .algrid') || getSelection().toString()) return;
    rb.classList.add(dx < 0 ? 'swipe-l' : 'swipe-r');
    setTimeout(() => rb.classList.remove('swipe-l', 'swipe-r'), 260);
    stepChapter(dx < 0 ? 1 : -1);
  }, { passive: true });
  // Android back button / iOS edge swipe: leave the reader for the results before leaving the page
  // (handled by the browser; nothing to intercept, the hash only changes with replaceState)
})();

window.Mikra = {
  runSearch: (c, q, o) => runSearch(c, q, o || {}),
  gotoRef: (b, c, v) => gotoRef(b, c, v, { keepTab: true }),
  openLemma: (c, k) => openLemma(c, k),
  setReaderTab: t => showView(t, true),
  newTab: (st, o) => newTab(st || {}, o || {}),
  setResultsTab: t => { ST.tab = t; renderResults(); },
  getMode: () => S.mode,
  setMode: m => setMode(m),
  suggest: a => rpc('suggest', a),
  fields: c => B_FIELDS[c] || B_FIELDS.other,
  interpret: (c, q) => interpretQuery(c, q),
  refLabel: r => `${bookName(r.b)} ${r.c}:${r.v}`,
  corpusName: c => (CMAP[c] ? CMAP[c].name : c),
  isTagged: c => c === 'heb' || c === 'lxx',
  submit: () => $('#searchForm').requestSubmit(),
  reveal: el => { if (!PHONE() || !el) return; if (el.closest('#results')) setView('results'); else if (el.closest('#reader')) setView('reader'); else if (el.id === 'details') document.body.classList.add('det-open'); else if (el.closest('.top-right')) document.body.classList.add('menu-open'); },
  openBuilder: on => { const b = $('#builder'); b.hidden = !on; if (on) renderBuilder(); },
};
boot().catch(err => { document.body.insertAdjacentHTML('afterbegin', `<div class="err">Failed to start: ${esc(err.message)}</div>`); });
})();

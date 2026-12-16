/* Search engine web worker.
   Loads a corpus (all its book files) on first use, builds columnar token indexes,
   compiles queries into dictionary masks and scans tokens. */
'use strict';
importScripts('text.js', 'morph.js');

const DATA = '../data/';
let META = null;          // corpora.json
const CORPORA = {};       // id -> manifest
const IDX = {};           // id -> index (Promise or object)
let HEBLEX = null;
let HEBEN = null;         // lex/heb-en.json: English words per lemma (gloss + Strong's + KJV renderings)        // lex/heb.json
let LXXLEM = null;        // lxx/lemmas.json
const RESULTS = {};       // searchId -> result

async function getJSON(p) {
  const r = await fetch(DATA + p);
  if (!r.ok) throw new Error('HTTP ' + r.status + ' for ' + p);
  return r.json();
}

async function init() {
  if (META) return META;
  META = await getJSON('corpora.json');
  for (const c of META) CORPORA[c.id] = c;
  return META;
}

function post(msg) { self.postMessage(msg); }

/* ---------- index building ---------- */
class Dict {
  constructor() { this.map = new Map(); this.list = []; }
  id(s) { let i = this.map.get(s); if (i === undefined) { i = this.list.length; this.list.push(s); this.map.set(s, i); } return i; }
}

function growI32(a, n) { const b = new Int32Array(n); b.set(a); return b; }

async function buildIndex(cid, progress) {
  await init();
  const man = CORPORA[cid];
  if (!man) throw new Error('Unknown corpus ' + cid);
  const script = man.script === 'latin' ? (man.lang === 'la' ? 'latin' : 'english') : man.script;
  const norm = Txt.normFor(script);
  const isHeb = cid === 'heb', isLxx = cid === 'lxx';
  if (isHeb && !HEBLEX) HEBLEX = await getJSON('lex/heb.json');
  if (isLxx && !LXXLEM) LXXLEM = await getJSON('lxx/lemmas.json');
  const books = man.books.map(b => b.id);
  if (isHeb || isLxx) return buildFromSearchIndex(cid, man, books, script, norm, progress);
  let loaded = 0;
  const files = await Promise.all(books.map(b => getJSON(cid + '/' + b + '.json').then(d => {
    loaded++; if (progress) progress(loaded / books.length); return d;
  })));
  const forms = new Dict(), pforms = new Dict(), lemmas = new Dict(), morphs = new Dict();
  let cap = 1 << 19, n = 0;
  let F = new Int32Array(cap), PF = new Int32Array(cap), LM = new Int32Array(cap), MO = new Int32Array(cap), VI = new Int32Array(cap);
  const verses = []; // {b: bookIdx, k, s: start, e: end}
  const alt = new Map(); // token -> {f, pf, l, m} (qere)
  const recon = new Map(); // DSS: token -> 1 partly / 2 wholly reconstructed by the editors
  const disp = []; // display text per token (strings)
  forms.id(''); pforms.id(''); lemmas.id(''); morphs.id('');
  const bookTokens = new Int32Array(books.length);
  files.forEach((d, bi) => {
    const v = d.v || {};
    for (const k in v) {
      const val = v[k];
      const s = n;
      let toks;
      if (isHeb) toks = val;
      else if (isLxx) toks = val;
      else if (typeof val === 'string') toks = Txt.tokenize(val);
      else if (Array.isArray(val) && Array.isArray(val[0])) {
        // DSS: [[scroll, text], ...] -> one pseudo-verse per scroll
        for (const [sc, txt] of val) {
          const s2 = n;
          let inBr = false;
          for (const t of Txt.tokenize(txt)) {
            if (n >= cap) { cap *= 2; F = growI32(F, cap); PF = growI32(PF, cap); LM = growI32(LM, cap); MO = growI32(MO, cap); VI = growI32(VI, cap); }
            // a word is "reconstructed" when none of its letters survive outside [ ]
            let pres = false, rec = false;
            for (const ch of t) { if (ch === '[') inBr = true; else if (ch === ']') inBr = false; else if (/[\u05D0-\u05EA]/.test(ch)) { if (inBr) rec = true; else pres = true; } }
            if (rec) recon.set(n, pres ? 1 : 2);
            F[n] = forms.id(norm(t)); PF[n] = 0; LM[n] = 0; MO[n] = 0; disp.push(t); VI[n] = verses.length; n++;
          }
          verses.push({ b: bi, k, s: s2, e: n, sc });
          bookTokens[bi] += n - s2;
        }
        continue;
      } else continue;
      for (const t of toks) {
        if (n >= cap) { cap *= 2; F = growI32(F, cap); PF = growI32(PF, cap); LM = growI32(LM, cap); MO = growI32(MO, cap); VI = growI32(VI, cap); }
        if (isHeb) {
          F[n] = forms.id(Txt.hebCons(t[0])); PF[n] = pforms.id(Txt.hebPointed(t[0]));
          LM[n] = lemmas.id(lemmaKey(t[1])); MO[n] = morphs.id(t[2]);
          disp.push(t[0]);
          if (t[3] && t[3].q) {
            const q = t[3].q;
            alt.set(n, { f: forms.id(Txt.hebCons(q[0])), pf: pforms.id(Txt.hebPointed(q[0])), l: lemmas.id(lemmaKey(q[1].split(' ').pop())), m: morphs.id(q[2].split(' ').pop()), t: q[0] });
          }
        } else if (isLxx) {
          F[n] = forms.id(Txt.greek(t[0])); PF[n] = 0;
          LM[n] = lemmas.id(String(t[1])); MO[n] = morphs.id(t[2] || '');
          disp.push(t[0]);
        } else {
          F[n] = forms.id(norm(t)); PF[n] = 0; LM[n] = 0; MO[n] = 0;
          disp.push(t);
        }
        VI[n] = verses.length;
        n++;
      }
      verses.push({ b: bi, k, s, e: n });
      bookTokens[bi] += n - s;
    }
  });
  // lemma frequencies
  const lemFreq = new Int32Array(lemmas.list.length);
  for (let i = 0; i < n; i++) lemFreq[LM[i]]++;
  const formFreq = new Int32Array(forms.list.length);
  for (let i = 0; i < n; i++) formFreq[F[i]]++;
  const idx = {
    cid, man, script, norm, books, n, F, PF, LM, MO, VI, verses, alt, disp, forms: forms.list, pforms: pforms.list,
    lemmas: lemmas.list, morphs: morphs.list, lemFreq, formFreq, bookTokens, recon,
    verseByKey: null,
  };
  // verse lookup by "Book c:v"
  idx.verseByKey = new Map();
  verses.forEach((vv, i) => { const key = books[vv.b] + ' ' + vv.k; if (!idx.verseByKey.has(key)) idx.verseByKey.set(key, i); });
  // book -> mt id
  idx.bookMt = man.books.map(b => b.mt || null);
  return idx;
}


/* Fast path for the tagged corpora: one compact index (search.json + search.bin). */
async function fetchWithProgress(url, progress, weight, base) {
  const r = await fetch(DATA + url);
  if (!r.ok) throw new Error('HTTP ' + r.status + ' for ' + url);
  const total = +r.headers.get('content-length') || 0;
  if (!r.body || !total) return r.arrayBuffer();
  const reader = r.body.getReader(); const chunks = []; let got = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got += value.length; if (progress) progress(base + weight * Math.min(1, got / total)); }
  const out = new Uint8Array(got); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; }
  return out.buffer;
}
async function buildFromSearchIndex(cid, man, books, script, norm, progress) {
  const isHeb = cid === 'heb';
  let pj = 0, pb = 0;
  const rep = () => progress && progress(0.5 * pj + 0.5 * pb);
  const [jbuf, bin] = await Promise.all([
    fetchWithProgress(cid + '/search.json', p => { pj = p; rep(); }, 1, 0),
    fetchWithProgress(cid + '/search.bin', p => { pb = p; rep(); }, 1, 0),
  ]);
  const J = JSON.parse(new TextDecoder().decode(jbuf));
  const B = new Uint8Array(bin);
  const n = J.n;
  const forms = new Dict(), pforms = new Dict();
  forms.id(''); pforms.id('');
  const T = J.tf.length;
  const tF = new Int32Array(T), tPF = new Int32Array(T);
  for (let i = 0; i < T; i++) {
    const f = J.tf[i];
    tF[i] = forms.id(isHeb ? Txt.hebCons(f) : Txt.greek(f));
    tPF[i] = isHeb ? pforms.id(Txt.hebPointed(f)) : 0;
  }
  const F = new Int32Array(n), PF = new Int32Array(n), LM = new Int32Array(n), MO = new Int32Array(n), VI = new Int32Array(n), TR = new Int32Array(n);
  for (let t = 0, o = 0; t < n; t++, o += 3) {
    const tr = B[o] | (B[o + 1] << 8) | (B[o + 2] << 16);
    TR[t] = tr; F[t] = tF[tr]; PF[t] = tPF[tr]; LM[t] = J.tl[tr]; MO[t] = J.tm[tr];
  }
  const verses = [];
  const bookTokens = new Int32Array(books.length);
  let s = 0;
  for (let i = 0; i < J.verses.length; i += 4) {
    const [bi, c, v, len] = [J.verses[i], J.verses[i + 1], J.verses[i + 2], J.verses[i + 3]];
    for (let t = s; t < s + len; t++) VI[t] = verses.length;
    verses.push({ b: bi, k: c + ':' + v, s, e: s + len });
    bookTokens[bi] += len; s += len;
  }
  const alt = new Map();
  for (let i = 0; i < J.alt.length; i += 2) {
    const tr = J.alt[i + 1];
    alt.set(J.alt[i], { f: tF[tr], pf: tPF[tr], l: J.tl[tr], m: J.tm[tr], t: J.tf[tr] });
  }
  const disp = { length: n };
  const dispProxy = new Proxy(disp, { get: (o, k) => (k === 'length' ? n : J.tf[TR[k]]) });
  const lemFreq = new Int32Array(J.lemmas.length);
  for (let i = 0; i < n; i++) lemFreq[LM[i]]++;
  const formFreq = new Int32Array(forms.list.length);
  for (let i = 0; i < n; i++) formFreq[F[i]]++;
  const idx = { cid, man, script, norm, books: J.books, n, F, PF, LM, MO, VI, verses, alt, disp: dispProxy,
    forms: forms.list, pforms: pforms.list, lemmas: J.lemmas, morphs: J.morphs, lemFreq, formFreq, bookTokens };
  idx.verseByKey = new Map();
  verses.forEach((vv, i) => idx.verseByKey.set(J.books[vv.b] + ' ' + vv.k, i));
  idx.bookMt = man.books.map(b => b.mt || null);
  return idx;
}

function lemmaKey(l) {
  if (!l) return '';
  const last = l.split('/').pop().replace(/[ +]/g, '');
  return /^\d+[a-z]?$/.test(last) ? last : '';
}

function getIndex(cid, reqId) {
  if (!IDX[cid]) {
    IDX[cid] = buildIndex(cid, p => post({ id: reqId, progress: p, corpus: cid })).then(ix => (IDX[cid] = ix));
  }
  return Promise.resolve(IDX[cid]);
}

/* ---------- query parsing ---------- */
/* Query grammar:
   query   := term (sep term)*
   term    := '[' cond+ ']' | cond('+'cond)* | '"' words '"'
   sep     := whitespace (adjacent) | '~N' (within N words after, same verse) | '~~N' (within N words
              before or after, across verse boundaries in the same book) | '&' (anywhere in same verse)
              | '&N' (within N verses before or after, same book) | '..' (same as ~99)
              | '@clause' / '@phrase' (anywhere in the same clause / phrase, Hebrew Bible only; BHSA syntax)
   cond    := ['!'] [key ':'] value ('|' value)*
*/
function tokenizeQuery(q) {
  const out = [];
  let i = 0;
  while (i < q.length) {
    const c = q[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '[') { const j = q.indexOf(']', i); const body = q.slice(i + 1, j < 0 ? q.length : j); out.push({ t: 'term', body: splitConds(body) }); i = j < 0 ? q.length : j + 1; continue; }
    if (c === '"') {
      const j = q.indexOf('"', i + 1); const body = q.slice(i + 1, j < 0 ? q.length : j);
      body.split(/\s+/).filter(Boolean).forEach((w, wi) => { if (wi) out.push({ t: 'gap', max: 1 }); out.push({ t: 'term', body: [w] }); });
      i = j < 0 ? q.length : j + 1; continue;
    }
    if (c === '&') { const m = /^&(\d+)/.exec(q.slice(i)); out.push(m ? { t: 'gap', verses: +m[1] } : { t: 'gap', any: true }); i += m ? m[0].length : 1; continue; }
    if (q.startsWith('~~', i)) { const m = /^~~(\d+)/.exec(q.slice(i)); out.push({ t: 'gap', near: m ? +m[1] : 5 }); i += m ? m[0].length : 2; continue; }
    if (c === '~') { const m = /^~(\d+)/.exec(q.slice(i)); out.push({ t: 'gap', max: m ? +m[1] : 5 }); i += m ? m[0].length : 1; continue; }
    if (q.startsWith('..', i)) { out.push({ t: 'gap', max: 999 }); i += 2; continue; }
    if (c === '@') {
      const m = /^@(clause|phrase|cl|ph)\b/i.exec(q.slice(i));
      if (m) { out.push({ t: 'gap', same: /^c/i.test(m[1]) ? 'SCL' : 'SPH' }); i += m[0].length; continue; }
    }
    const m = /^[^\s\[\]"&~@]+/.exec(q.slice(i));
    out.push({ t: 'term', body: m[0].split('+').filter(Boolean) });
    i += m[0].length;
  }
  // assemble
  const terms = [];
  let gap = { max: 1 };
  for (const x of out) {
    if (x.t === 'gap') { gap = x; continue; }
    terms.push({ conds: x.body.map(parseCond), gap: terms.length ? gap : null });
    gap = { max: 1 };
  }
  return terms;
}
function splitConds(body) {
  const out = []; let cur = '', inq = false;
  for (const ch of body) {
    if (ch === '"') { inq = !inq; continue; }
    if (/\s/.test(ch) && !inq) { if (cur) out.push(cur); cur = ''; } else cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}
function parseCond(s) {
  let neg = false;
  if (s[0] === '!' || s[0] === '-') { neg = true; s = s.slice(1); }
  let key = 'word', val = s;
  const m = /^([a-zA-Z]+):(.*)$/.exec(s);
  if (m) { key = m[1].toLowerCase(); val = m[2]; }
  const ALIAS = { binyan: 'stem', tense: 'tense', conj: 'form', aspect: 'form', verbform: 'form', p: 'person', g: 'gender', n: 'number', st: 'state', l: 'lemma', r: 'root', lex: 'lemma', w: 'word', f: 'word', surface: 'word', form: 'form', sfx: 'suffix', suf: 'suffix', pre: 'prefix', strongs: 'strong', def: 'gloss', meaning: 'gloss', png: 'pgn', func: 'function', fn: 'function', fun: 'function', ph: 'phrase', phr: 'phrase', cl: 'clause', clausetype: 'clause', rel: 'rela', relation: 'rela', ck: 'clausekind', ckind: 'clausekind' };
  key = ALIAS[key] || key;
  return { key, neg, vals: val.split('|').filter(x => x !== '') };
}

function wildRe(v) {
  return new RegExp('^' + v.replace(/[.+^${}()\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$');
}

/* Build a per-dictionary mask for a condition. Returns {col, mask, altAware} or a token predicate. */
function compileCond(ix, c, errors) {
  const { key } = c;
  const isHeb = ix.cid === 'heb', isLxx = ix.cid === 'lxx';
  const mk = len => new Uint8Array(len);
  const anyRe = (vals, f) => vals.map(v => f(v));
  // --- surface ---
  if (key === 'word') {
    const vals = c.vals;
    if (isHeb) {
      const pointed = vals.some(v => /[ְ-ׇ]/.test(v));
      const list = pointed ? ix.pforms : ix.forms;
      const res = anyRe(vals, v => wildRe(pointed ? Txt.hebPointed(v) : Txt.hebCons(v.replace(/[*?]/g, m => m === '*' ? '\u0001' : '\u0002')).replace(/\u0001/g, '*').replace(/\u0002/g, '?')));
      const mask = mk(list.length);
      list.forEach((f, i) => { if (res.some(r => r.test(f))) mask[i] = 1; });
      return { col: pointed ? 'PF' : 'F', mask };
    }
    const norm = isLxx ? Txt.greek : ix.norm;
    if (ix.cid === 'tg' || ix.cid === 'tgpj') {
      // The Targumim write the divine name יְיָ (with prefixes דַּייָ, וַייָ…); let יהוה, ייי or יי find it
      const DN = /^[ודלבמכ]{0,2}(יי|ייי|יהוה)$/;
      if (vals.some(v => /^(יהוה|ייי|יי)$/.test(Txt.hebCons(v)))) {
        const mask = mk(ix.forms.length);
        ix.forms.forEach((f, i) => { if (f && DN.test(f)) mask[i] = 1; });
        const rest = vals.filter(v => !/^(יהוה|ייי|יי)$/.test(Txt.hebCons(v)));
        if (rest.length) { const m2 = compileCond(ix, { key, neg: false, vals: rest }, errors); if (m2) m2.mask.forEach((x, i) => { if (x) mask[i] = 1; }); }
        return { col: 'F', mask };
      }
    }
    const res = vals.map(v => wildRe(v.split(/[*?]/).map(norm).reduce((a, p, i, arr) => a, '') || '') );
    // build pattern preserving wildcards
    const pats = vals.map(v => {
      let out = '', buf = '';
      for (const ch of v) { if (ch === '*' || ch === '?') { out += norm(buf) + ch; buf = ''; } else buf += ch; }
      return wildRe(out + norm(buf));
    });
    const mask = mk(ix.forms.length);
    ix.forms.forEach((f, i) => { if (f && pats.some(r => r.test(f))) mask[i] = 1; });
    void res;
    return { col: 'F', mask };
  }
  // agreement with an earlier word of the query: lemma:=1, root:=2 (same lemma/root as word 1/2)
  if ((key === 'lemma' || key === 'root') && c.vals.length === 1 && /^=\d+$/.test(c.vals[0])) {
    if (!isHeb && !isLxx) { errors.push(`"${key}:=" only works for the Hebrew and Greek tagged texts.`); return null; }
    if (key === 'root' && !isHeb) { errors.push('"root:=" is only available for the Hebrew Bible.'); return null; }
    return { agree: key, ref: +c.vals[0].slice(1) - 1 };
  }
  if (isHeb) return compileHeb(ix, c, errors);
  if (isLxx) return compileLxx(ix, c, errors);
  errors.push(`"${key}:" only works for the Hebrew and Greek tagged texts; ${ix.man.name} supports plain word search.`);
  return null;
}

const R_LEMMA = []; // homonym reports of the search being compiled
/* Frequency of a lexeme, not of a Strong's number: Strong's sometimes gives one BDB word several
   numbers (בִּכּוּרָה 1063/1073, בֹּסֶר 1154/1155), which made each look like a hapax. */
let LEXFREQ = null;
function lexemeFreq() {
  if (LEXFREQ) return LEXFREQ;
  LEXFREQ = new Map();
  for (const k in HEBLEX.lemmas) { const l = HEBLEX.lemmas[k]; if (l[4]) LEXFREQ.set(l[4], (LEXFREQ.get(l[4]) || 0) + l[7]); }
  return LEXFREQ;
}

function rangeTest(v) {
  const m = /^(<=|>=|<|>|=)?(\d+)(?:-(\d+))?$/.exec(v);
  if (!m) return null;
  const a = +m[2], b = m[3] ? +m[3] : null;
  if (b !== null) return x => x >= a && x <= b;
  switch (m[1]) { case '<': return x => x < a; case '>': return x => x > a; case '<=': return x => x <= a; case '>=': return x => x >= a; default: return x => x === a; }
}

/* ---------- BHSA syntax (heb only, loaded on demand) ---------- */
const SYN_FIELDS = { function: 'SFN', phrase: 'SPT', clause: 'SCT', rela: 'SRL', clausekind: 'SCK' };
const SYN_JSON_FIELD = { function: 'function', phrase: 'phrase', clause: 'clause', rela: 'rela', clausekind: 'kind' };
const SYN_ALIAS = {
  function: { subject: 'Subj', subj: 'Subj', object: 'Objc', obj: 'Objc', predicate: 'Pred', verb: 'Pred', complement: 'Cmpl',
    adjunct: 'Adju', time: 'Time', location: 'Loca', place: 'Loca', negation: 'Nega', vocative: 'Voct', conjunction: 'Conj',
    relative: 'Rela', modifier: 'Modi', interjection: 'Intj', question: 'Ques', fronted: 'Frnt', 'predicate-complement': 'PreC',
    'predicate-object': 'PreO|PtcO', 'predicate-subject': 'PreS', existence: 'Exst|ExsS', supplement: 'Supp' },
  phrase: { noun: 'NP', verb: 'VP', prep: 'PP', preposition: 'PP', conj: 'CP', conjunction: 'CP', adverb: 'AdvP', adjective: 'AdjP',
    name: 'PrNP', negative: 'NegP', pronoun: 'PPrP|DPrP|IPrP', interrogative: 'InrP', interjection: 'InjP' },
  clause: { wayyiqtol: 'Way0|WayX', weqatal: 'WQt0|WQtX', nominal: 'NmCl', verbless: 'NmCl|AjCl', participle: 'Ptcp',
    infinitive: 'InfC|InfA', 'infinitive-construct': 'InfC', 'infinitive-absolute': 'InfA', imperative: 'ZIm0|ZImX|WIm0|WImX|xIm0|xImX|XImp|WXIm',
    qatal: 'xQt0|xQtX|XQtl|WXQt|ZQt0|ZQtX|WxQ0|WxQX', yiqtol: 'xYq0|xYqX|XYqt|WXYq|ZYq0|ZYqX|WxY0|WxYX|WYq0|WYqX',
    ellipsis: 'Ellp', vocative: 'Voct', casus: 'CPen', 'casus-pendens': 'CPen', macrosyntactic: 'MSyn' },
  rela: { object: 'Objc', attributive: 'Attr', adjunct: 'Adju', coordinated: 'Coor', subject: 'Subj', complement: 'Cmpl',
    resumptive: 'Resu', regens: 'RgRc', specification: 'Spec', 'predicate-complement': 'PreC' },
  clausekind: { verbal: 'VC', nominal: 'NC', 'without-predicate': 'WP', wp: 'WP' },
};
let SYNJ = null;
async function loadSyntax(ix) {
  if (ix.SFN) return;
  const [jb, bin] = await Promise.all([fetch(DATA + 'heb/syntax.json').then(r => r.json()), fetch(DATA + 'heb/syntax.bin').then(r => r.arrayBuffer())]);
  SYNJ = jb;
  const n = jb.n;
  if (n !== ix.n) throw new Error('syntax data does not match the Hebrew index');
  ix.SFN = new Uint8Array(bin, 0, n); ix.SPT = new Uint8Array(bin, n, n); ix.SCT = new Uint8Array(bin, 2 * n, n);
  ix.SRL = new Uint8Array(bin, 3 * n, n); ix.SCK = new Uint8Array(bin, 4 * n, n);
  const b = bin.slice(5 * n);
  ix.SCL = new Uint16Array(b, 0, n); ix.SPH = new Uint16Array(b, 2 * n, n);
}
const needsSyntax = q => /(^|[\s\[+!-])(function|func|fn|fun|phrase|phr|ph|clause|clausetype|cl|rela|rel|relation|clausekind|ckind|ck):|@(clause|phrase|cl|ph)\b/i.test(q);
function compileSyn(ix, c, errors) {
  if (!ix.SFN) { errors.push('Syntax data is not loaded.'); return null; }
  const list = SYNJ.fields[SYN_JSON_FIELD[c.key]], al = SYN_ALIAS[c.key];
  const mask = new Uint8Array(list.length);
  for (const v of c.vals) {
    const codes = (al[v.toLowerCase()] || v).split('|');
    let any = false;
    for (const cd of codes) {
      const re = wildRe(cd.toLowerCase());
      list.forEach((x, i) => { if (x && re.test(x.toLowerCase())) { mask[i] = 1; any = true; } });
    }
    if (!any) errors.push(`Unknown value "${v}" for ${c.key}:. Values: ${list.filter(Boolean).join(', ')}`);
  }
  return { col: SYN_FIELDS[c.key], mask };
}

function compileHeb(ix, c, errors) {
  if (SYN_FIELDS[c.key]) return compileSyn(ix, c, errors);
  const L = HEBLEX.lemmas, R = HEBLEX.roots;
  const V = Morph.VOCAB.heb;
  const key = c.key, vals = c.vals;
  if (key === 'lemma' || key === 'strong' || key === 'root' || key === 'gloss' || key === 'freq') {
    const mask = new Uint8Array(ix.lemmas.length);
    let test;
    if (key === 'lemma' || key === 'strong') {
      const tests = vals.map(v => {
        v = v.replace(/^H/i, '');
        if (/^\d+[a-z]?$/.test(v)) return k => (/[a-z]$/.test(v) ? k === v : k.replace(/[a-z]$/, '') === v);
        if (!/[*?]/.test(v) && key === 'lemma') {
          // a consonantal lemma can stand for several dictionary words (חסד I "kindness", II "shame",
          // the verb): report them so the page can offer to narrow the search
          const cv = Txt.hebCons(v);
          const keys = Object.keys(L).filter(k => Txt.hebCons(L[k][0]) === cv);
          if (keys.length > 1) R_LEMMA.push({ v, keys: keys.map(k => [k, L[k][0], L[k][2], L[k][3], L[k][7]]).sort((a, b) => b[4] - a[4]) });
        }
        const r = wildRe(Txt.hebCons(v.replace(/\*/g, 'ⴰ').replace(/\?/g, 'ⴱ')).replace(/ⴰ/g, '*').replace(/ⴱ/g, '?'));
        const rr = new RegExp(r.source.replace(/ⴰ/g, '.*').replace(/ⴱ/g, '.'));
        return k => L[k] && rr.test(Txt.hebCons(L[k][0]));
      });
      test = k => tests.some(t => t(k));
    } else if (key === 'root') {
      const roots = new Set();
      vals.forEach(v => {
        if (/^H?\d+[a-z]?$/i.test(v)) { const l = L[v.replace(/^H/i, '')]; if (l && l[5]) roots.add(l[5]); return; }
        const cv = Txt.hebCons(v);
        for (const rid in R) if (Txt.hebCons(R[rid][0]) === cv) roots.add(rid);
      });
      if (!roots.size) errors.push('No root found for "' + vals.join('|') + '". Use the consonants of the root, e.g. root:ברא');
      test = k => L[k] && roots.has(L[k][5]);
    } else if (key === 'gloss') {
      const res = vals.map(v => new RegExp('\\b' + v.replace(/[.+^${}()\\[\]]/g, '\\$&').replace(/\*/g, '\\w*').replace(/\?/g, '\\w') + '\\b', 'i'));
      test = k => L[k] && res.some(r => r.test((HEBEN && HEBEN[k] ? HEBEN[k] + '; ' : '') + L[k][3] + '; ' + (L[k][8] || '') + '; ' + L[k][6].split(' | KJV:')[0]));
    } else {
      const tests = vals.map(rangeTest).filter(Boolean);
      const LF = lexemeFreq();
      test = k => { const f = L[k] ? (L[k][4] ? LF.get(L[k][4]) : L[k][7]) : 0; return tests.some(t => t(f)); };
    }
    ix.lemmas.forEach((k, i) => { if (k && test(k)) mask[i] = 1; });
    return { col: 'LM', mask };
  }
  // morphology-based
  const mask = new Uint8Array(ix.morphs.length);
  let pred;
  const look = (tbl, v) => (tbl[v.toLowerCase()] !== undefined ? tbl[v.toLowerCase()] : null);
  const bad = v => errors.push(`Unknown value "${v}" for ${key}:`);
  switch (key) {
    case 'pos': {
      const codes = vals.map(v => look(V.pos, v) || (/^[ACDNPRSTV][a-z]?$/.test(v) ? v : (bad(v), '?')));
      pred = p => codes.some(cd => p.head.pos === cd[0] && (cd.length === 1 || p.head.type === cd[1]));
      break;
    }
    case 'stem': {
      const codes = vals.flatMap(v => (look(V.stem, v) || (bad(v), '??')).split('|'));
      pred = p => p.head.pos === 'V' && codes.some(cd => p.lang === cd[0] && p.head.stem === cd[1]);
      break;
    }
    case 'form': {
      const codes = vals.map(v => look(V.form, v) || (/^[pqiwhjvrsac]$/.test(v) ? v : (bad(v), '?'))).join('');
      pred = p => p.head.pos === 'V' && codes.includes(p.head.form);
      break;
    }
    case 'person': case 'gender': case 'number': case 'state': {
      const codes = vals.map(v => look(V[key], v) || (bad(v), '?'));
      pred = p => codes.includes(p.head[key]);
      break;
    }
    case 'pgn': {
      pred = p => vals.some(v => (p.head.person || '') + (p.head.gender || '') + (p.head.number || '') === v.toLowerCase());
      break;
    }
    case 'suffix': {
      pred = p => {
        const sp = p.suffix.filter(s => s.pos === 'S');
        return vals.some(v => {
          v = v.toLowerCase();
          if (v === 'any' || v === 'yes') return sp.length > 0;
          if (v === 'none' || v === 'no') return sp.length === 0;
          if (v === 'pronominal') return sp.some(s => s.type === 'p');
          if (v === 'directional') return sp.some(s => s.type === 'd');
          if (v === 'paragogic') return sp.some(s => s.type === 'h' || s.type === 'n');
          return sp.some(s => ((s.person || '') + (s.gender || '') + (s.number || '')).startsWith(v));
        });
      };
      break;
    }
    case 'prefix': {
      pred = p => vals.some(v => {
        const cd = look(V.prefix, v) || v;
        if (cd === '-') return p.prefixes.length === 0;
        if (cd === 'any') return p.prefixes.length > 0;
        if (cd === 'Td') return p.prefixes.some(s => (s.pos === 'T' && s.type === 'd') || (s.pos === 'R' && s.type === 'd'));
        if (['b', 'k', 'l', 'm'].includes(cd)) return false; // handled by lemma prefix letters below
        return p.prefixes.some(s => s.pos === cd[0] && (cd.length === 1 || s.type === cd[1]));
      });
      break;
    }
    case 'lang': {
      const codes = vals.map(v => look(V.lang, v) || v.toUpperCase());
      pred = p => codes.includes(p.lang);
      break;
    }
    case 'morph': {
      const res = vals.map(wildRe);
      pred = (p, code) => res.some(r => r.test(code));
      break;
    }
    default:
      errors.push(`Unknown search field "${key}:". See Help for the list.`);
      return null;
  }
  ix.morphs.forEach((code, i) => { if (code && pred(Morph.parseHeb(code), code)) mask[i] = 1; });
  return { col: 'MO', mask };
}

function compileLxx(ix, c, errors) {
  const key = c.key, vals = c.vals;
  const V = Morph.VOCAB.lxx;
  if (key === 'lemma' || key === 'strong' || key === 'gloss' || key === 'freq') {
    const mask = new Uint8Array(ix.lemmas.length);
    let test;
    if (key === 'strong' || (key === 'lemma' && vals.every(v => /^G?\d+$/i.test(v)))) {
      const set = new Set(vals.map(v => 'G' + v.replace(/^G/i, '')));
      test = li => set.has(LXXLEM[li][2]);
    } else if (key === 'lemma') {
      const res = vals.map(v => wildRe(Txt.greek(v.replace(/\*/g, 'ⴰ').replace(/\?/g, 'ⴱ')) || v)).map(r => new RegExp(r.source.replace(/ⴰ/g, '.*').replace(/ⴱ/g, '.')));
      const pats = vals.map(v => { let out = '', buf = ''; for (const ch of v) { if (ch === '*' || ch === '?') { out += Txt.greek(buf) + ch; buf = ''; } else buf += ch; } return wildRe(out + Txt.greek(buf)); });
      void res;
      test = li => pats.some(r => r.test(Txt.greek(LXXLEM[li][0])));
    } else if (key === 'gloss') {
      const res = vals.map(v => new RegExp('\\b' + v.replace(/\*/g, '\\w*') + '\\b', 'i'));
      test = li => res.some(r => r.test(LXXLEM[li][1] || ''));
    } else {
      const tests = vals.map(rangeTest).filter(Boolean);
      const fr = ix.lemFreq;
      test = (li, i) => tests.some(t => t(fr[i]));
    }
    ix.lemmas.forEach((k, i) => { if (k !== '' && LXXLEM[+k] && test(+k, i)) mask[i] = 1; });
    return { col: 'LM', mask };
  }
  const mask = new Uint8Array(ix.morphs.length);
  const look = (tbl, v) => (tbl[v.toLowerCase()] !== undefined ? tbl[v.toLowerCase()] : null);
  let pred;
  const feat = { tense: 'tense', voice: 'voice', mood: 'mood', case: 'case', person: 'person', gender: 'gender', number: 'number' }[key];
  if (key === 'pos') {
    const codes = vals.map(v => look(V.pos, v) || v.toUpperCase());
    pred = p => codes.some(cd => p.pos === cd || (cd === 'R' && p.pos[0] === 'R'));
  } else if (feat) {
    const codes = vals.map(v => look(V[key], v) || v.toUpperCase());
    pred = p => codes.includes(p[feat]);
  } else if (key === 'morph') {
    const res = vals.map(v => wildRe(v.toUpperCase()));
    pred = (p, code) => res.some(r => r.test(code));
  } else if (key === 'form' || key === 'stem') {
    errors.push(`"${key}:" is a Hebrew field. For Greek use tense:, voice:, mood:.`); return null;
  } else { errors.push(`Unknown search field "${key}:" for the LXX.`); return null; }
  ix.morphs.forEach((code, i) => { if (code && pred(Morph.parseGrk(code), code)) mask[i] = 1; });
  return { col: 'MO', mask };
}

function compileTerm(ix, term, errors, termNo = 0) {
  const all = term.conds.map(c => ({ c, m: compileCond(ix, c, errors) })).filter(x => x.m);
  const agrees = all.filter(x => x.m.agree);
  for (const a of agrees) if (a.m.ref < 0 || a.m.ref >= termNo) errors.push(termNo ? `"${a.c.key}:=${a.m.ref + 1}" in word ${termNo + 1} must point to an earlier word (1–${termNo}).` : `"${a.c.key}:=${a.m.ref + 1}" compares with an earlier word, so it can't be in the first word. Example: [form:infinitive-absolute] ~2 [pos:verb lemma:=1]`);
  const rootOf = li => { const L = HEBLEX && HEBLEX.lemmas[ix.lemmas[li]]; return L && L[5] ? L[5] : null; };
  const agreeOk = (t, toks) => agrees.every(({ c, m }) => {
    const u = toks[m.ref]; if (u === undefined) return false;
    const same = m.agree === 'lemma' ? (ix.LM[t] !== 0 && ix.LM[t] === ix.LM[u]) : (rootOf(ix.LM[t]) !== null && rootOf(ix.LM[t]) === rootOf(ix.LM[u]));
    return same !== c.neg;
  });
  const cs = all.filter(x => !x.m.agree);
  const cols = cs.map(x => ix[x.m.col]);
  const masks = cs.map(x => x.m.mask);
  const negs = cs.map(x => x.c.neg);
  const colNames = cs.map(x => x.m.col);
  const alt = ix.alt;
  const k = cs.length;
  return function (t, toks) {
    for (let j = 0; j < k; j++) {
      let ok = masks[j][cols[j][t]] === 1;
      if (!ok && alt.size) { const a = alt.get(t); if (a) ok = masks[j][a[{ F: 'f', PF: 'pf', LM: 'l', MO: 'm' }[colNames[j]]]] === 1; }
      if (ok === negs[j]) return false;
    }
    return !agrees.length || agreeOk(t, toks || []);
  };
}

/* ---------- search ---------- */
/* recon (Dead Sea Scrolls): 'none' = only words with no reconstructed letters, 'partial' = words
   with at least one surviving letter (default), 'all' = also words wholly reconstructed. */
async function search(reqId, { corpus, query, scope, recon = 'partial', maxHits = 200000 }) {
  if (recon === true) recon = 'all'; else if (recon === false || !recon) recon = 'partial';
  const ix = await getIndex(corpus, reqId);
  if (corpus === 'heb' && !HEBEN && /\b(gloss|meaning|def):/i.test(query)) HEBEN = await getJSON('lex/heb-en.json').catch(() => ({}));
  const t0 = performance.now();
  R_LEMMA.length = 0;
  const terms = tokenizeQuery(query.trim());
  if (!terms.length) return { error: 'Empty query' };
  if (needsSyntax(query)) {
    if (corpus !== 'heb') return { error: 'Clause and phrase syntax (function:, phrase:, clause:, rela:, @clause, @phrase) can only be searched in the Hebrew Bible.' };
    await loadSyntax(ix);
  }
  const errors = [];
  let preds = terms.map((t, i) => compileTerm(ix, t, errors, i));
  if (errors.length) return { error: errors.join('\n') };
  // Dead Sea Scrolls: words the editors wholly reconstructed are not evidence; skip them unless asked
  let reconSkipped = 0;
  if (recon !== 'all' && ix.recon && ix.recon.size) {
    const lim = recon === 'none' ? 1 : 2;
    preds = preds.map(p => (t, toks) => { if (!p(t, toks)) return false; if ((ix.recon.get(t) || 0) >= lim) { reconSkipped++; return false; } return true; });
  }
  const bookOk = new Uint8Array(ix.books.length);
  if (scope && scope.length) {
    const s = new Set(scope);
    ix.books.forEach((b, i) => { if (s.has(b) || s.has(ix.bookMt[i])) bookOk[i] = 1; });
  } else bookOk.fill(1);
  const { VI, verses, n } = ix;
  const hits = []; // [verseIdx, tok0, tok1, ...]
  const p0 = preds[0];
  for (let t = 0; t < n && hits.length < maxHits; t++) {
    const vi = VI[t];
    if (!bookOk[verses[vi].b]) { t = verses[vi].e - 1; continue; }
    if (!p0(t, [])) continue;
    const toks = [t];
    if (terms.length === 1 || matchRest(ix, preds, terms, 1, t, vi, toks)) hits.push([vi, ...toks]);
  }
  const ms = performance.now() - t0;
  const sid = 's' + reqId;
  RESULTS[sid] = { ix, hits, terms, query, corpus };
  for (const k of Object.keys(RESULTS)) if (k !== sid && Object.keys(RESULTS).length > 16) delete RESULTS[k];
  const verseSet = new Set(hits.map(h => h[0]));
  return { sid, total: hits.length, verses: verseSet.size, ms: Math.round(ms), capped: hits.length >= maxHits, reconSkipped: terms.length === 1 ? reconSkipped : 0, reconMode: ix.recon && ix.recon.size ? recon : null, reconPartial: ix.recon && ix.recon.size ? hits.reduce((a, h) => a + (h.slice(1).some(t => ix.recon.get(t) === 1) ? 1 : 0), 0) : 0, lemmaMatches: R_LEMMA.splice(0), plan: terms.map(t => ({ gap: t.gap, conds: t.conds })), stats: stats(ix, hits) };
}

function matchRest(ix, preds, terms, i, prevTok, vi, toks) {
  if (i >= terms.length) return true;
  const V = ix.verses, v = V[ix.VI[prevTok]];
  const gap = terms[i].gap || { max: 1 };
  let from, to, sameBook = false;
  const same = gap.same ? ix[gap.same] : null, sid = same ? same[prevTok] : 0;
  if (same && !sid) return false;
  if (same) { from = Math.max(0, prevTok - 80); to = Math.min(ix.n - 1, prevTok + 80); }
  else if (gap.any) { from = v.s; to = v.e - 1; }
  else if (gap.near !== undefined || gap.verses !== undefined) {
    const pv = ix.VI[prevTok];
    if (V[pv].sc !== undefined) {
      // scroll pseudo-verses: never cross from one manuscript into another
      if (gap.near !== undefined) { from = Math.max(V[pv].s, prevTok - gap.near); to = Math.min(V[pv].e - 1, prevTok + gap.near); }
      else { from = V[pv].s; to = V[pv].e - 1; }
    } else if (gap.near !== undefined) { from = Math.max(0, prevTok - gap.near); to = Math.min(ix.n - 1, prevTok + gap.near); sameBook = true; }
    else { from = V[Math.max(0, pv - gap.verses)].s; to = V[Math.min(V.length - 1, pv + gap.verses)].e - 1; sameBook = true; }
  } else { from = prevTok + 1; to = Math.min(v.e - 1, prevTok + gap.max); }
  const book = V[ix.VI[prevTok]].b;
  for (let t = from; t <= to; t++) {
    if (toks.includes(t)) continue;
    if (same && same[t] !== sid) continue;
    if (sameBook && V[ix.VI[t]].b !== book) continue;
    if (preds[i](t, toks)) { toks.push(t); if (matchRest(ix, preds, terms, i + 1, t, vi, toks)) return true; toks.pop(); }
  }
  return false;
}

/* ---------- statistics ---------- */
function stats(ix, hits) {
  const byBook = new Int32Array(ix.books.length);
  const forms = new Map(), lemmas = new Map(), morphs = new Map();
  for (const h of hits) {
    byBook[ix.verses[h[0]].b]++;
    const t = h[1];
    const f = ix.cid === 'heb' ? Txt.stripHebAccents(ix.disp[t]).replace(/\//g, '').replace(/[־׀]/g, '').trim() : ix.disp[t].replace(/[.,;:·!?“”‘’"()\[\]]/g, '');
    forms.set(f, (forms.get(f) || 0) + 1);
    if (ix.LM[t]) lemmas.set(ix.LM[t], (lemmas.get(ix.LM[t]) || 0) + 1);
    if (ix.MO[t]) morphs.set(ix.MO[t], (morphs.get(ix.MO[t]) || 0) + 1);
  }
  const top = (m, n) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
  const out = {
    byBook: ix.books.map((b, i) => [b, byBook[i], ix.bookTokens[i]]).filter(x => x[1] > 0),
    forms: top(forms, 60),
    lemmas: top(lemmas, 60).map(([li, c]) => [ix.lemmas[li], c, ix.lemFreq[li]]),
    morphs: top(morphs, 60).map(([mi, c]) => [ix.morphs[mi], c]),
  };
  if (ix.SFN && SYNJ) {
    const fn = new Map(), ct = new Map();
    for (const h of hits) {
      const t = h[1];
      if (ix.SFN[t]) fn.set(SYNJ.fields.function[ix.SFN[t]], (fn.get(SYNJ.fields.function[ix.SFN[t]]) || 0) + 1);
      if (ix.SCT[t]) ct.set(SYNJ.fields.clause[ix.SCT[t]], (ct.get(SYNJ.fields.clause[ix.SCT[t]]) || 0) + 1);
    }
    out.syntax = { functions: top(fn, 30), clauses: top(ct, 40) };
  }
  // verb stem x form matrix for Hebrew
  if (ix.cid === 'heb') {
    const mat = {};
    for (const [mi, c] of morphs) {
      const p = Morph.parseHeb(ix.morphs[mi]);
      if (p.head.pos !== 'V') continue;
      const s = (p.lang === 'A' ? Morph.A_STEMS : Morph.H_STEMS)[p.head.stem] || p.head.stem;
      const f = Morph.V_FORMS[p.head.form] || p.head.form;
      mat[s] = mat[s] || {}; mat[s][f] = (mat[s][f] || 0) + c;
    }
    out.verbMatrix = mat;
  }
  return out;
}

function collocates(sid, { window = 5, by = 'lemma' }) {
  const R = RESULTS[sid]; if (!R) return { error: 'expired' };
  const ix = R.ix;
  const col = (by === 'lemma' && (ix.cid === 'heb' || ix.cid === 'lxx')) ? ix.LM : ix.F;
  const freq = col === ix.LM ? ix.lemFreq : ix.formFreq;
  const counts = new Map();
  let span = 0;
  for (const h of R.hits) {
    const v = ix.verses[h[0]];
    const hs = new Set(h.slice(1));
    for (const t of h.slice(1)) {
      const a = Math.max(v.s, t - window), b = Math.min(v.e - 1, t + window);
      for (let u = a; u <= b; u++) {
        if (hs.has(u)) continue;
        const id = col[u]; if (!id) continue;
        counts.set(id, (counts.get(id) || 0) + 1); span++;
      }
    }
  }
  const N = ix.n;
  const rows = [];
  for (const [id, o11] of counts) {
    if (o11 < 2) continue;
    const f = freq[id];
    const e11 = span * f / N;
    // log-likelihood (2x2) simplified
    const o12 = span - o11, o21 = f - o11, o22 = N - span - f + o11;
    const e12 = span * (N - f) / N, e21 = (N - span) * f / N, e22 = (N - span) * (N - f) / N;
    const ll = 2 * [[o11, e11], [o12, e12], [o21, e21], [o22, e22]].reduce((s, [o, e]) => s + (o > 0 && e > 0 ? o * Math.log(o / e) : 0), 0);
    const mi = Math.log2(o11 / e11);
    if (o11 > e11) rows.push([col === ix.LM ? ix.lemmas[id] : ix.forms[id], o11, f, +ll.toFixed(1), +mi.toFixed(2)]);
  }
  rows.sort((a, b) => b[3] - a[3]);
  return { rows: rows.slice(0, 80), by: col === ix.LM ? 'lemma' : 'form' };
}

/* translation equivalents: which words of corpus `target` co-occur with the hit verses */
async function equivalents(reqId, sid, { target }) {
  const R = RESULTS[sid]; if (!R) return { error: 'expired' };
  const src = R.ix;
  const tx = await getIndex(target, reqId);
  const col = (target === 'heb' || target === 'lxx') ? tx.LM : tx.F;
  const nv = tx.verses.length;
  // map source verses to target verse indices via MT book id + key
  const tv = new Set();
  for (const h of R.hits) {
    const v = src.verses[h[0]];
    const mt = src.bookMt[v.b] || src.books[v.b];
    // target book id with that mt
    const tbi = tx.bookMt.indexOf(mt);
    if (tbi < 0) continue;
    const i = tx.verseByKey.get(tx.books[tbi] + ' ' + v.k);
    if (i !== undefined) tv.add(i);
  }
  if (!tv.size) return { rows: [], verses: 0 };
  // document frequency per id (precompute lazily)
  if (!tx.df || tx.dfCol !== col) {
    const df = new Int32Array((col === tx.LM ? tx.lemmas : tx.forms).length);
    for (let i = 0; i < nv; i++) { const v = tx.verses[i]; const seen = new Set(); for (let t = v.s; t < v.e; t++) seen.add(col[t]); for (const id of seen) df[id]++; }
    tx.df = df; tx.dfCol = col;
  }
  const c = new Map();
  for (const i of tv) { const v = tx.verses[i]; const seen = new Set(); for (let t = v.s; t < v.e; t++) seen.add(col[t]); for (const id of seen) if (id) c.set(id, (c.get(id) || 0) + 1); }
  const rows = [];
  for (const [id, k] of c) {
    const dice = 2 * k / (tv.size + tx.df[id]);
    if (k >= 2 || tv.size < 4) rows.push([col === tx.LM ? tx.lemmas[id] : tx.forms[id], k, tx.df[id], +dice.toFixed(3)]);
  }
  rows.sort((a, b) => b[3] - a[3]);
  return { rows: rows.slice(0, 30), verses: tv.size, by: col === tx.LM ? 'lemma' : 'form', target };
}

/* page of KWIC rows */
function page(sid, { from = 0, count = 100, sort = 'canon', ctx = 8 }) {
  const R = RESULTS[sid]; if (!R) return { error: 'expired' };
  const ix = R.ix;
  let hits = R.hits;
  if (sort !== 'canon') {
    if (!R.sorted || R.sortKey !== sort) {
      const key = h => {
        const t = h[1];
        const f = u => (u >= ix.verses[h[0]].s && u < ix.verses[h[0]].e ? (ix.cid === 'heb' ? ix.forms[ix.F[u]] : ix.forms[ix.F[u]]) : '');
        if (sort === 'kw') return f(t);
        if (sort === 'left') return f(t - 1) + ' ' + f(t - 2);
        if (sort === 'right') return f(h[h.length - 1] + 1) + ' ' + f(h[h.length - 1] + 2);
        if (sort === 'lemma') return ix.lemmas[ix.LM[t]] || '';
        if (sort === 'morph') return ix.morphs[ix.MO[t]] || '';
        return '';
      };
      R.sorted = hits.map((h, i) => [key(h), i]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1])).map(x => hits[x[1]]);
      R.sortKey = sort;
    }
    hits = R.sorted;
  }
  const rows = hits.slice(from, from + count).map(h => {
    const kw = h.slice(1);
    const a = Math.min(...kw), b = Math.max(...kw);
    // a hit can span verses (~~N, &N): show every verse it touches
    const v = ix.verses[Math.min(h[0], ix.VI[a])], v2 = ix.verses[Math.max(h[0], ix.VI[b])];
    const toks = [];
    for (let t = v.s; t < v2.e; t++) toks.push(t);
    const words = toks.map(t => tokInfo(ix, t));
    return { b: ix.books[v.b], k: v.k, k2: v2 !== v ? v2.k : undefined, sc: v.sc, words, kw: kw.map(t => t - v.s), first: a - v.s, last: b - v.s };
  });
  return { rows, total: hits.length };
}

function tokInfo(ix, t) {
  if (ix.cid === 'heb') {
    const a = ix.alt.get(t);
    return [ix.disp[t], ix.lemmas[ix.LM[t]], ix.morphs[ix.MO[t]], a ? a.t : undefined];
  }
  if (ix.cid === 'lxx') return [ix.disp[t], ix.lemmas[ix.LM[t]], ix.morphs[ix.MO[t]]];
  return [ix.disp[t]];
}

function exportHits(sid, { limit = 100000 }) {
  const R = RESULTS[sid]; if (!R) return { error: 'expired' };
  const ix = R.ix;
  const rows = R.hits.slice(0, limit).map(h => {
    const v = ix.verses[h[0]];
    const text = [];
    for (let t = v.s; t < v.e; t++) text.push(ix.disp[t].replace(/\//g, ''));
    const kw = h.slice(1).map(t => ix.disp[t].replace(/\//g, '')).join(' ');
    const lem = h.slice(1).map(t => ix.lemmas[ix.LM[t]] || '').join(' ');
    const mo = h.slice(1).map(t => ix.morphs[ix.MO[t]] || '').join(' ');
    return [ix.books[v.b], v.k + (v.sc ? ' ' + v.sc : ''), kw, lem, mo, text.join(' ')];
  });
  return { rows };
}

/* vocabulary of a passage: lemma counts in scope vs whole corpus */
async function vocab(reqId, { corpus, book, c1, c2 }) {
  const ix = await getIndex(corpus, reqId);
  const bi = ix.books.indexOf(book);
  const counts = new Map();
  let total = 0;
  const col = (corpus === 'heb' || corpus === 'lxx') ? ix.LM : ix.F;
  for (const v of ix.verses) {
    if (v.b !== bi) continue;
    const c = +v.k.split(':')[0];
    if (c1 && c < c1) continue; if (c2 && c > c2) continue;
    for (let t = v.s; t < v.e; t++) { const id = col[t]; if (!id) continue; counts.set(id, (counts.get(id) || 0) + 1); total++; }
  }
  const freq = col === ix.LM ? ix.lemFreq : ix.formFreq;
  const rows = [...counts.entries()].map(([id, k]) => [col === ix.LM ? ix.lemmas[id] : ix.forms[id], k, freq[id]]).sort((a, b) => b[1] - a[1] || a[2] - b[2]);
  return { rows, total };
}

/* similar verses: rare shared lemmas (tf-idf overlap) */
async function similar(reqId, { corpus, book, key, limit = 15 }) {
  const ix = await getIndex(corpus, reqId);
  const vi = ix.verseByKey.get(book + ' ' + key);
  if (vi === undefined) return { rows: [] };
  const col = (corpus === 'heb' || corpus === 'lxx') ? ix.LM : ix.F;
  const freq = col === ix.LM ? ix.lemFreq : ix.formFreq;
  const v = ix.verses[vi];
  const w = new Map();
  for (let t = v.s; t < v.e; t++) { const id = col[t]; if (!id || freq[id] > 3000) continue; w.set(id, Math.log(ix.n / freq[id])); }
  if (!ix.postings || ix.postingsCol !== col) {
    // inverted index id -> verse list (built once, lazily)
    const lists = new Map();
    for (let i = 0; i < ix.verses.length; i++) { const vv = ix.verses[i]; for (let t = vv.s; t < vv.e; t++) { const id = col[t]; let l = lists.get(id); if (!l) lists.set(id, (l = [])); if (l[l.length - 1] !== i) l.push(i); } }
    ix.postings = lists; ix.postingsCol = col;
  }
  const score = new Map();
  for (const [id, wt] of w) for (const i of ix.postings.get(id) || []) if (i !== vi) score.set(i, (score.get(i) || 0) + wt);
  const rows = [...score.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([i, s]) => {
    const vv = ix.verses[i];
    const shared = [];
    for (let t = vv.s; t < vv.e; t++) if (w.has(col[t])) shared.push(t - vv.s);
    return { b: ix.books[vv.b], k: vv.k, score: +s.toFixed(1), shared };
  });
  return { rows };
}

/* Autocomplete for lemma:/root: as the user types (Hebrew or Greek letters, or an English meaning). */
let ROOTFREQ = null, LXXFREQ = null;
async function suggest(reqId, { corpus, key, prefix, limit = 8 }) {
  const p = String(prefix || '').trim();
  if (!p || p.length > 40) return [];
  const latin = /^[a-z][a-z -]*$/i.test(p);
  const starts = (txt, w) => !!txt && new RegExp('(^|[^a-z])' + w.replace(/[^a-z ]/gi, ''), 'i').test(txt);
  const out = [];
  if (corpus === 'heb' || corpus === 'mam') {
    if (!HEBLEX) HEBLEX = await getJSON('lex/heb.json');
    const L = HEBLEX.lemmas, R = HEBLEX.roots, cp = Txt.hebCons(p);
    if (!latin && !cp) return [];
    if (key === 'root') {
      if (!ROOTFREQ) { ROOTFREQ = new Map(); for (const k in L) if (L[k][5]) ROOTFREQ.set(L[k][5], (ROOTFREQ.get(L[k][5]) || 0) + L[k][7]); }
      const seen = new Set();
      for (const rid in R) {
        const r = R[rid], c = Txt.hebCons(r[0]);
        if (seen.has(c) || !(latin ? starts(r[1], p) : c.startsWith(cp))) continue;
        seen.add(c);
        out.push({ v: c, gloss: r[1] || '', n: ROOTFREQ.get(rid) || 0, exact: c === cp });
      }
    } else {
      for (const k in L) {
        const l = L[k];
        if (!(latin ? starts(l[3], p) : Txt.hebCons(l[0]).startsWith(cp))) continue;
        out.push({ v: l[0], gloss: l[3] || '', pos: l[2], n: l[7], exact: !latin && Txt.hebCons(l[0]) === cp, key: k });
      }
    }
  } else if (corpus === 'lxx' && key !== 'root') {
    if (!LXXLEM) LXXLEM = await getJSON('lxx/lemmas.json');
    const ix = IDX.lxx && !(IDX.lxx instanceof Promise) ? IDX.lxx : null;
    if (ix && !LXXFREQ) { LXXFREQ = new Map(); ix.lemmas.forEach((k, i) => { if (k !== '') LXXFREQ.set(+k, ix.lemFreq[i]); }); }
    const gp = Txt.greek(p);
    LXXLEM.forEach((l, i) => {
      if (!(latin ? starts(l[1], p) : Txt.greek(l[0]).startsWith(gp))) return;
      out.push({ v: l[0], gloss: l[1] || '', n: LXXFREQ ? LXXFREQ.get(i) || 0 : 0, exact: !latin && Txt.greek(l[0]) === gp });
    });
  }
  // a few exact matches first (homonyms), then the most frequent words that start that way
  out.sort((a, b) => b.n - a.n);
  const ex = out.filter(x => x.exact).slice(0, 3);
  return ex.concat(out.filter(x => !ex.includes(x))).slice(0, limit);
}

/* lemma distribution (for the lexicon panel) */
async function lemmaInfo(reqId, { corpus, lemma }) {
  const ix = await getIndex(corpus, reqId);
  const li = ix.lemmas.indexOf(String(lemma));
  if (li < 0) return { count: 0, byBook: [], forms: [] };
  const byBook = new Int32Array(ix.books.length);
  const forms = new Map();
  for (let t = 0; t < ix.n; t++) {
    if (ix.LM[t] !== li) continue;
    byBook[ix.verses[ix.VI[t]].b]++;
    const f = corpus === 'heb' ? Txt.stripHebAccents(ix.disp[t]).replace(/[\/־׀]/g, '').trim() : ix.disp[t].replace(/[.,;:·]/g, '');
    forms.set(f, (forms.get(f) || 0) + 1);
  }
  return {
    count: ix.lemFreq[li],
    byBook: ix.books.map((b, i) => [b, byBook[i], ix.bookTokens[i]]).filter(x => x[1]),
    forms: [...forms.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40),
  };
}

const HANDLERS = {
  init: () => init(),
  search: (id, a) => search(id, a),
  page: (id, a) => page(a.sid, a),
  collocates: (id, a) => collocates(a.sid, a),
  equivalents: (id, a) => equivalents(id, a.sid, a),
  export: (id, a) => exportHits(a.sid, a),
  vocab: (id, a) => vocab(id, a),
  similar: (id, a) => similar(id, a),
  lemmaInfo: (id, a) => lemmaInfo(id, a),
  suggest: (id, a) => suggest(id, a),
  warm: (id, a) => getIndex(a.corpus, id).then(() => ({ ok: true })),
};

self.onmessage = async e => {
  const { id, type, args } = e.data;
  try {
    const h = HANDLERS[type];
    if (!h) throw new Error('Unknown request ' + type);
    const result = await h(id, args || {});
    post({ id, result });
  } catch (err) {
    post({ id, error: String(err && err.message || err) });
  }
};

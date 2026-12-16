/* Mikra Concordance: lexicons, paradigms and transliteration.
   - Lexica browser (dialog): Biblical Hebrew, Biblical Aramaic, Greek, Latin, Jewish Aramaic, Syriac
   - click/hover lookup for words of the Targum, Peshitta and Vulgate (+ interlinear glosses)
   - attested paradigms (forms found in the texts), generated Latin paradigms, reference charts
   - transliteration converter
   Data: site/data/lexica/<lang>/ (see build/build_lexica.py). Everything is fetched lazily,
   one letter / one chunk at a time. Attaches to window.Lexica. */
'use strict';
(() => {
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const DATA = 'data/lexica/';
const App = () => window.MikraApp || {};

const cache = new Map();
function getJSON(p) {
  if (!cache.has(p)) cache.set(p, fetch(p.startsWith('data/') ? p : DATA + p).then(r => { if (!r.ok) throw new Error(p + ': ' + r.status); return r.json(); }));
  return cache.get(p);
}

/* ---------------- languages ---------------- */
const CORPUS_LANG = { tg: 'tmr', tgpj: 'tmr', syr: 'syc', vul: 'lat' };
const FONT = { he: 'he', gr: 'gr', la: 'la', sy: 'sy' };
const LANG_LABEL = { hbo: 'Hebrew', arc: 'Biblical Aramaic', grc: 'Greek', lat: 'Latin', tmr: 'Jewish Aramaic', syc: 'Syriac' };
const syrKey = s => s.replace(/[̀-ͯܰ-݊]/g, '').replace(/[^ܐ-ܯ]/g, '').replace(/ܕ/g, 'ܕ').replace(/ܖ/g, 'ܛ');
const KEY = {
  grc: s => Txt.greek(s),
  lat: s => Txt.latin(s),
  tmr: s => Txt.hebCons(s),
  hbo: s => Txt.hebCons(s),
  arc: s => Txt.hebCons(s),
  syc: syrKey,
};
const meta = lang => getJSON(`${lang}/meta.json`);
function chunkOf(m, id) {
  let lo = 0, hi = m.chunks.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (m.chunks[mid] <= id) lo = mid; else hi = mid - 1; }
  return lo;
}
/** entry: [headword, gloss, html, ...extra] */
async function entry(lang, id) {
  const m = await meta(lang);
  const c = await getJSON(`${lang}/e/${chunkOf(m, id)}.json`);
  return c[id];
}
async function letterList(lang, n) { return getJSON(`${lang}/list/${n}.json`); }
async function para(lang, id) {
  const m = await meta(lang);
  if (!m.paraBucket) return null;
  const b = Math.floor(parseInt(String(id).match(/\d+/)[0], 10) / m.paraBucket);
  try { const d = await getJSON(`${lang}/p/${b}.json`); return d[id] || null; } catch (e) { return null; }
}
/** analyses for a surface form: [{id, parse, hw, gloss, parts?}] */
async function lookup(lang, surface) {
  const k = KEY[lang](surface);
  if (!k) return [];
  const m = await meta(lang);
  if (!m.formBuckets || !m.formBuckets.includes(k[0])) return [];
  const d = await getJSON(`${lang}/f/${k[0]}.json`);
  const v = d[k];
  if (!v) return [];
  const out = [];
  if (lang === 'syc') {          // [[ [id, parse], ... ], ...] (prefix + word + suffix)
    for (const ana of v) {
      const parts = await Promise.all(ana.map(async ([id, p]) => { const e = await entry(lang, id); return { id, parse: p, hw: e[0], gloss: e[1] }; }));
      out.push({ parts });
    }
    return out;
  }
  for (const x of v) {
    if (Array.isArray(x)) {
      if (x[0] < 0) { out.push({ id: -1, parse: x[1], hw: surface, gloss: x[2] }); continue; }
      const e = await entry(lang, x[0]);
      out.push({ id: x[0], parse: x[1], hw: e[0], gloss: e[1] });
    } else {
      const e = await entry(lang, x);
      out.push({ id: x, parse: '', hw: e[0], gloss: e[1], aram: e[3] });
    }
  }
  return out;
}

/* ---------------- word clicks in plain-text versions ---------------- */
// app.js marks words of the tg/tgpj/syr/vul columns as <span class="pw" data-lx="lang">
let pop = null;
function closePop() { if (pop) { pop.remove(); pop = null; } }
function placeNear(el, box) {
  const r = el.getBoundingClientRect();
  box.style.left = Math.max(8, Math.min(window.innerWidth - box.offsetWidth - 8, r.left + r.width / 2 - box.offsetWidth / 2)) + 'px';
  const below = r.bottom + 6, h = box.offsetHeight;
  box.style.top = (below + h < window.innerHeight - 8 ? below : Math.max(8, r.top - h - 6)) + 'px';
}
function anaHTML(lang, a, fcls) {
  if (a.parts) {
    return a.parts.map(p => `<span class="lx-a"><a data-lxo="${lang}:${p.id}" class="${fcls}">${esc(p.hw)}</a> <span class="lx-gl">${esc(p.gloss)}</span>${p.parse ? ` <span class="lx-pa">${esc(p.parse)}</span>` : ''}</span>`).join('<span class="muted"> + </span>');
  }
  if (a.id < 0) return `<span class="lx-a"><b>${esc(a.hw)}</b> <span class="lx-pa">${esc(a.parse)}</span> <span class="lx-gl">${esc(a.gloss)}</span></span>`;
  return `<span class="lx-a"><a data-lxo="${lang}:${a.id}" class="${fcls}">${esc(a.hw)}</a>${a.aram ? ' <span class="lx-tag">Aram.</span>' : ''} <span class="lx-gl">${esc(a.gloss)}</span>${a.parse ? ` <span class="lx-pa">${esc(a.parse)}</span>` : ''}</span>`;
}
async function showWordPop(el) {
  closePop();
  const lang = el.dataset.lx, word = el.textContent.trim();
  const fcls = FONT[(await meta(lang)).font] || '';
  pop = document.createElement('div');
  pop.className = 'lx-pop';
  pop.innerHTML = `<div class="lx-pop-h"><span class="${fcls}">${esc(word)}</span><span class="muted">${esc(LANG_LABEL[lang])}</span><span class="spacer"></span><button class="icon lx-x" title="Close">✕</button></div><div class="lx-pop-b"><span class="spinner"></span></div>`;
  document.body.appendChild(pop);
  placeNear(el, pop);
  const res = await lookup(lang, word).catch(() => []);
  if (!pop) return;
  const m = await meta(lang);
  const corpus = el.closest('[data-corpus]') ? el.closest('[data-corpus]').dataset.corpus : '';
  pop.querySelector('.lx-pop-b').innerHTML = (res.length
    ? res.slice(0, 8).map(a => `<div class="lx-row">${anaHTML(lang, a, fcls)}</div>`).join('')
    : `<div class="muted">No dictionary match for this form. Try the <a data-lxsearch="${lang}:${esc(word)}">Lexica search</a>.</div>`)
    + (m.note && res.length && lang === 'tmr' ? `<div class="muted lx-note">${esc(m.note)}</div>` : '')
    + `<div class="lx-pop-f">${corpus ? `<a data-search="${esc(Txt.normFor(m.script)(word) ? word.replace(/[.,:;!?·׃]+$/, '') : word)}" data-corpus="${esc(corpus)}">Find this word in the concordance</a> · ` : ''}<a data-lxsearch="${lang}:${esc(word)}">Open in Lexica</a></div>`;
  placeNear(el, pop);
}
async function hoverWord(el) {
  if (document.body.classList.contains('phone')) return;  // phone: the tap popup is enough
  const lang = el.dataset.lx, word = el.textContent.trim();
  const det = $('#details'); if (!det) return;
  const res = await lookup(lang, word).catch(() => []);
  const fcls = FONT[(await meta(lang)).font] || '';
  det.innerHTML = `<span class="${fcls}" style="font-size:1.3em">${esc(word)}</span> ` +
    (res.length ? res.slice(0, 3).map(a => anaHTML(lang, a, fcls)).join('<span class="muted"> · </span>') : '<span class="muted">no dictionary match</span>') +
    ` <span class="muted">· click for details</span>`;
}
document.addEventListener('click', e => {
  const w = e.target.closest('.pw[data-lx]');
  if (w && !e.target.closest('.kwic')) { e.preventDefault(); e.stopPropagation(); $$('.pw.sel').forEach(x => x.classList.remove('sel')); w.classList.add('sel'); showWordPop(w); return; }
  const o = e.target.closest('[data-lxo]');
  if (o) { e.preventDefault(); const [l, id] = o.dataset.lxo.split(':'); closePop(); openBrowser({ lang: l, id: +id }); return; }
  const s = e.target.closest('[data-lxsearch]');
  if (s) { e.preventDefault(); const i = s.dataset.lxsearch.indexOf(':'); closePop(); openBrowser({ lang: s.dataset.lxsearch.slice(0, i), q: s.dataset.lxsearch.slice(i + 1) }); return; }
  if (e.target.closest('.lx-x') || (pop && !pop.contains(e.target))) closePop();
}, true);
document.addEventListener('mouseover', e => { const w = e.target.closest('.pw[data-lx]'); if (w) hoverWord(w); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closePop(); });

/** called by app.js after rendering the parallel reader: interlinear glosses for tg/syr/vul */
async function afterRender(root, interlinear) {
  if (!interlinear) return;
  const words = $$('.pw[data-lx]', root).filter(w => !w.parentElement.classList.contains('il'));
  for (const w of words) {
    const il = document.createElement('span'); il.className = 'il';
    w.replaceWith(il); il.appendChild(w);
    const g = document.createElement('span'); g.className = 'g'; il.appendChild(g);
  }
  for (const w of words) {
    const res = await lookup(w.dataset.lx, w.textContent).catch(() => []);
    const g = w.nextSibling; if (!g) continue;
    if (!res.length) continue;
    const a = res[0];
    g.textContent = (a.parts ? a.parts.filter(p => !/^(and|in|of|to|that|which)$/.test(p.gloss)).map(p => p.gloss).join(' ') || a.parts.map(p => p.gloss).join(' ') : a.gloss || '').split(/[;,]/)[0].slice(0, 28);
  }
}

/* ---------------- attested paradigms ---------------- */
const PGN = ['3ms', '3fs', '3cs', '2ms', '2fs', '1cs', '3mp', '3fp', '3cp', '2mp', '2fp', '2cp', '1cp'];
function cell(forms, opts = {}) {
  if (!forms || !forms.length) return '<td class="z">·</td>';
  forms.sort((a, b) => b[2] - a[2]);
  return `<td>${forms.slice(0, opts.max || 4).map(([f, m, n]) => `<span class="pf ${opts.cls || ''}" ${opts.search ? `data-search="${esc(opts.search(f))}" data-corpus="${opts.corpus}"` : ''} title="${esc(m)} · ${n}×">${esc(f)}<sup>${n}</sup></span>`).join(' ')}${forms.length > (opts.max || 4) ? ` <span class="muted">+${forms.length - (opts.max || 4)}</span>` : ''}</td>`;
}
function grid(title, rows, cols, get, opts) {
  const usedC = cols.filter(([c]) => rows.some(([r]) => (get(r, c) || []).length));
  const usedR = rows.filter(([r]) => usedC.some(([c]) => (get(r, c) || []).length));
  if (!usedR.length) return '';
  return `<div class="pg"><h4>${esc(title)}</h4><table class="t pt"><tr><th></th>${usedC.map(([, l]) => `<th>${esc(l)}</th>`).join('')}</tr>${usedR.map(([r, rl]) => `<tr><th>${esc(rl)}</th>${usedC.map(([c]) => cell(get(r, c), opts)).join('')}</tr>`).join('')}</table></div>`;
}
function listBlock(title, items, opts, label) {
  if (!items.length) return '';
  const by = new Map();
  for (const it of items) { const k = label(it); if (!by.has(k)) by.set(k, []); by.get(k).push(it); }
  return `<div class="pg"><h4>${esc(title)}</h4><table class="t pt">${[...by].map(([k, v]) => `<tr><th>${esc(k)}</th>${cell(v, Object.assign({ max: 6 }, opts))}</tr>`).join('')}</table></div>`;
}

function hebParadigm(rows, lang, key) {
  const A = lang === 'arc';
  const opts = { cls: 'he', corpus: 'heb', search: f => `${f.replace(/[֑-ׇ]/g, '') ? Txt.hebPointed(f) : f}+lemma:${key}` };
  const P = r => Morph.parseHeb((A ? 'A' : '') + r[1]);
  const plain = rows.filter(r => !P(r).suffix.length);
  const suff = rows.filter(r => P(r).suffix.length);
  const head = r => P(r).segs[0] || {};
  let html = '';
  const verbs = plain.filter(r => head(r).pos === 'V');
  const stems = [...new Set(verbs.map(r => head(r).stem))];
  const STEM = A ? Morph.A_STEMS : Morph.H_STEMS;
  for (const st of stems) {
    const vs = verbs.filter(r => head(r).stem === st);
    const fin = vs.filter(r => !'rsac'.includes(head(r).form));
    const pgn = h => (h.person || '') + (h.gender || '') + (h.number || '');
    const cols = [['p', A ? 'perfect' : 'perfect (qatal)'], ['q', 'weqatal'], ['i', A ? 'imperfect' : 'imperfect (yiqtol)'], ['w', 'wayyiqtol'], ['j', 'jussive'], ['h', 'cohortative'], ['v', 'imperative']];
    html += grid(`${STEM[st] || st}`, PGN.map(x => [x, x]), cols, (r, c) => fin.filter(x => pgn(head(x)) === r && head(x).form === c), opts);
    const nf = vs.filter(r => 'rsac'.includes(head(r).form));
    html += listBlock(`${STEM[st] || st}: infinitives and participles`, nf, opts, r => { const h = head(r); return [Morph.V_FORMS[h.form], (h.gender || '') + (h.number || ''), h.state ? Morph.STATE[h.state] : ''].filter(Boolean).join(' '); });
  }
  const noms = plain.filter(r => 'NA'.includes(head(r).pos) && head(r).number);
  if (noms.length) {
    const cols = [['a', 'absolute'], ['c', 'construct'], ['d', 'determined']];
    const rws = [['ms', 'masc. sg.'], ['fs', 'fem. sg.'], ['bs', 'sg.'], ['md', 'masc. dual'], ['fd', 'fem. dual'], ['mp', 'masc. pl.'], ['fp', 'fem. pl.'], ['bp', 'pl.'], ['cs', 'sg.'], ['cp', 'pl.']];
    html += grid('Forms', rws, cols, (r, c) => noms.filter(x => (head(x).gender || 'b') + (head(x).number || '') === r && (head(x).state || 'a') === c), opts);
  }
  const other = plain.filter(r => !'VNA'.includes(head(r).pos) || ('NA'.includes(head(r).pos) && !head(r).number));
  html += listBlock('Forms', other, opts, r => Morph.describeHeb((A ? 'A' : '') + r[1]).replace(/^Aramaic: /, ''));
  html += listBlock('With pronominal suffixes', suff, opts, r => Morph.describeHeb((A ? 'A' : '') + r[1]).replace(/^Aramaic: /, ''));
  return html;
}
function grkParadigm(rows, lemma) {
  const opts = { cls: 'gr', corpus: 'lxx', search: f => `${f}` };
  const P = r => Morph.parseGrk(r[1]);
  let html = '';
  const verbs = rows.filter(r => P(r).pos === 'V');
  const T = ['P', 'I', 'F', 'A', 'X', 'Y'], Vc = ['A', 'M', 'P'];
  for (const t of T) for (const v of Vc) {
    const vs = verbs.filter(r => P(r).tense === t && P(r).voice === v);
    if (!vs.length) continue;
    const fin = vs.filter(r => !'NP'.includes(P(r).mood));
    html += grid(`${Morph.G_TENSE[t]} ${Morph.G_VOICE[v]}`, [['1S', '1 sg'], ['2S', '2 sg'], ['3S', '3 sg'], ['1P', '1 pl'], ['2P', '2 pl'], ['3P', '3 pl'], ['1D', '1 du'], ['2D', '2 du'], ['3D', '3 du']],
      [['I', 'indicative'], ['S', 'subjunctive'], ['O', 'optative'], ['D', 'imperative']], (r, c) => fin.filter(x => P(x).person + P(x).number === r && P(x).mood === c), opts);
    const inf = vs.filter(r => P(r).mood === 'N');
    if (inf.length) html += listBlock(`${Morph.G_TENSE[t]} ${Morph.G_VOICE[v]}: infinitive`, inf, opts, () => 'infinitive');
    const ptc = vs.filter(r => P(r).mood === 'P');
    if (ptc.length) html += caseGrid(`${Morph.G_TENSE[t]} ${Morph.G_VOICE[v]} participle`, ptc, opts);
  }
  const nom = rows.filter(r => P(r).pos !== 'V' && P(r).case);
  if (nom.length) html += caseGrid('Declension', nom, opts);
  const other = rows.filter(r => P(r).pos !== 'V' && !P(r).case);
  html += listBlock('Forms', other, opts, r => Morph.describeGrk(r[1]));
  return html;
}
function caseGrid(title, rows, opts) {
  const P = r => Morph.parseGrk(r[1]);
  const gens = ['M', 'F', 'N', ''].filter(g => rows.some(r => (P(r).gender || '') === g));
  const cols = [];
  for (const n of ['S', 'P', 'D']) for (const g of gens) cols.push([g + n, (g ? { M: 'm', F: 'f', N: 'n' }[g] + '. ' : '') + { S: 'sg', P: 'pl', D: 'du' }[n]]);
  return grid(title, [['N', 'nom.'], ['G', 'gen.'], ['D', 'dat.'], ['A', 'acc.'], ['V', 'voc.']], cols, (r, c) => rows.filter(x => P(x).case === r && (P(x).gender || '') + P(x).number === c), opts);
}
function syrParadigm(rows) {
  const opts = { cls: 'sy', corpus: 'syr', search: f => f };
  const P = r => r[1].split(' ');
  let html = '';
  const STEM = { pe: 'Peal', pa: 'Pael', af: 'Aphel' };
  const verbs = rows.filter(r => STEM[P(r)[0]]);
  for (const st of Object.keys(STEM)) {
    const vs = verbs.filter(r => P(r)[0] === st);
    if (!vs.length) continue;
    const fin = vs.filter(r => ['pf', 'ipf', 'imp'].includes(P(r)[1]));
    const pgn = r => { const p = P(r); return (p[2] || '') + (p[4] || 'c') + (p[3] === 'sg' ? 's' : p[3] === 'pl' ? 'p' : ''); };
    html += grid(STEM[st] + ' (as attested, incl. passive-reflexive forms)', PGN.map(x => [x, x]), [['pf', 'perfect'], ['ipf', 'imperfect'], ['imp', 'imperative']], (r, c) => fin.filter(x => pgn(x) === r && P(x)[1] === c), opts);
    html += listBlock(STEM[st] + ': participles and infinitive', vs.filter(r => ['ptc', 'inf'].includes(P(r)[1])), opts, r => P(r).slice(1).join(' ').replace('ptc', 'participle').replace('inf', 'infinitive'));
  }
  const noms = rows.filter(r => !STEM[P(r)[0]]);
  if (noms.length) html += grid('Forms', [['sg m', 'masc. sg.'], ['sg f', 'fem. sg.'], ['pl m', 'masc. pl.'], ['pl f', 'fem. pl.'], ['sg', 'sg.'], ['pl', 'pl.']],
    [['abs', 'absolute'], ['cst', 'construct'], ['emph', 'emphatic'], ['', '—']], (r, c) => noms.filter(x => { const p = P(x); const st = ['abs', 'cst', 'emph'].includes(p[p.length - 1]) ? p[p.length - 1] : ''; return p.filter(y => !['abs', 'cst', 'emph', 'c'].includes(y)).join(' ') === r && st === c; }), opts);
  return html;
}

/* ---------------- Latin paradigm generator (Whitaker's inflections) ---------------- */
let INFL = null;
const latInfl = () => INFL ? Promise.resolve(INFL) : getJSON('lat/inflects.json').then(d => (INFL = d));
const FQ = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
function latForms(e, pos, pred) {
  const out = [];
  for (const r of INFL) {
    if (r[0] !== pos) continue;
    if (r[1] !== e.which && r[1] !== 0) continue;
    if (r[2] !== 0 && r[2] !== e.var) continue;
    const f = r[3].split(' ');
    if (!pred(f)) continue;
    const st = e.stems[r[4] - 1];
    if (!st || st === 'zzz') continue;
    out.push([st + r[5], FQ.indexOf(r[6])]);
  }
  out.sort((a, b) => a[1] - b[1]);
  const seen = new Set();
  return out.filter(([f]) => !seen.has(f) && seen.add(f));
}
function latCell(e, forms) {
  if (!forms.length) return '<td class="z">·</td>';
  return '<td>' + forms.slice(0, 3).map(([f, fq], i) => {
    const n = e.att ? e.att[Txt.latin(f)] : 0;
    return `<span class="pf la ${n ? 'att' : ''} ${i || fq > 1 ? 'alt' : ''}" ${n ? `title="${n}× in the Vulgate" data-search="${esc(f.replace(/v/g, 'u'))}" data-corpus="vul"` : ''}>${esc(f)}${n ? `<sup>${n}</sup>` : ''}</span>`;
  }).join(' ') + '</td>';
}
function latTable(e, title, rows, cols, get) {
  const body = rows.map(([r, rl]) => [rl, cols.map(([c]) => get(r, c))]).filter(([, cs]) => cs.some(x => x.length));
  if (!body.length) return '';
  const usedC = cols.filter((_, i) => body.some(([, cs]) => cs[i].length));
  return `<div class="pg"><h4>${esc(title)}</h4><table class="t pt"><tr><th></th>${usedC.map(([, l]) => `<th>${esc(l)}</th>`).join('')}</tr>${body.map(([rl, cs]) => `<tr><th>${esc(rl)}</th>${cols.map((c, i) => usedC.includes(c) ? latCell(e, cs[i]) : '').join('')}</tr>`).join('')}</table></div>`;
}
const CASES = [['NOM', 'nom.'], ['GEN', 'gen.'], ['DAT', 'dat.'], ['ACC', 'acc.'], ['ABL', 'abl.'], ['VOC', 'voc.'], ['LOC', 'loc.']];
const PERS = [['1 S', '1 sg'], ['2 S', '2 sg'], ['3 S', '3 sg'], ['1 P', '1 pl'], ['2 P', '2 pl'], ['3 P', '3 pl']];
const ESSE = { 'PRES IND': 'sum es est sumus estis sunt', 'IMPF IND': 'eram eras erat eramus eratis erant', 'FUT IND': 'ero eris erit erimus eritis erunt', 'PRES SUB': 'sim sis sit simus sitis sint', 'IMPF SUB': 'essem esses esset essemus essetis essent' };
async function latParadigm(e) {
  await latInfl();
  let html = '';
  const gOK = g => e.pos !== 'N' || g === 'X' || (g === 'C' ? 'MFC'.includes(e.g) : g === e.g);
  if (e.pos === 'N' || e.pos === 'PRON' || e.pos === 'PACK') {
    const pos = e.pos === 'PACK' ? 'PRON' : e.pos;
    if (e.pos === 'N') html += latTable(e, 'Declension', CASES, [['S', 'singular'], ['P', 'plural']], (r, c) => latForms(e, pos, f => f[0] === r && f[1] === c && gOK(f[2])));
    else html += latTable(e, 'Declension', CASES, [['S M', 'm. sg'], ['S F', 'f. sg'], ['S N', 'n. sg'], ['P M', 'm. pl'], ['P F', 'f. pl'], ['P N', 'n. pl']], (r, c) => { const [n, g] = c.split(' '); return latForms(e, pos, f => f[0] === r && f[1] === n && (f[2] === g || f[2] === 'X' || (f[2] === 'C' && g !== 'N'))); });
  } else if (e.pos === 'ADJ' || e.pos === 'NUM') {
    for (const [deg, dl] of [['POS', 'Positive'], ['COMP', 'Comparative'], ['SUPER', 'Superlative']]) {
      if (e.pos === 'NUM' && deg !== 'POS') continue;
      html += latTable(e, e.pos === 'NUM' ? 'Declension' : dl, CASES, [['S M', 'm. sg'], ['S F', 'f. sg'], ['S N', 'n. sg'], ['P M', 'm. pl'], ['P F', 'f. pl'], ['P N', 'n. pl']], (r, c) => {
        const [n, g] = c.split(' ');
        return latForms(e, e.pos, f => f[0] === r && f[1] === n && (f[2] === g || f[2] === 'X' || (f[2] === 'C' && g !== 'N')) && (e.pos === 'NUM' ? f[3] === 'CARD' : (f[3] === deg || (deg === 'POS' && f[3] === 'X'))));
      });
    }
  } else if (e.pos === 'V') {
    const dep = e.kind === 'DEP' || e.kind === 'SEMIDEP';
    const ppp = e.stems[3] && e.stems[3] !== 'zzz' ? e.stems[3] : null;
    const isEsse = e.which === 5 && e.var === 1;
    const tense = [['PRES', 'present'], ['IMPF', 'imperfect'], ['FUT', 'future'], ['PERF', 'perfect'], ['PLUP', 'pluperfect'], ['FUTP', 'future perfect']];
    for (const [voice, vl] of [['ACTIVE', 'active'], ['PASSIVE', 'passive']]) {
      if (dep && voice === 'ACTIVE') continue;
      if (voice === 'PASSIVE' && (e.kind === 'INTRANS' || isEsse) && !dep) continue;
      for (const [mood, ml, ts] of [['IND', 'indicative', tense], ['SUB', 'subjunctive', tense.filter(t => !['FUT', 'FUTP'].includes(t[0]))]]) {
        html += latTable(e, `${ml} ${dep ? '(deponent: passive forms, active meaning)' : vl}`, PERS, ts, (r, t) => {
          const [p, n] = r.split(' ');
          let fs = latForms(e, 'V', f => f[0] === t && f[1] === voice && f[2] === mood && f[3] === p && f[4] === n);
          if (!fs.length && voice === 'PASSIVE' && ['PERF', 'PLUP', 'FUTP'].includes(t) && ppp) {
            const aux = { 'PERF IND': ESSE['PRES IND'], 'PLUP IND': ESSE['IMPF IND'], 'FUTP IND': ESSE['FUT IND'], 'PERF SUB': ESSE['PRES SUB'], 'PLUP SUB': ESSE['IMPF SUB'] }[t + ' ' + mood];
            if (aux) fs = [[`${ppp}${n === 'S' ? 'us' : 'i'} ${aux.split(' ')[PERS.findIndex(x => x[0] === r)]}`, 0]];
          }
          return fs;
        });
      }
      html += latTable(e, `imperative ${dep ? '' : vl}`, [['2 S', '2 sg'], ['3 S', '3 sg'], ['2 P', '2 pl'], ['3 P', '3 pl']], [['PRES', 'present'], ['FUT', 'future']], (r, t) => { const [p, n] = r.split(' '); return latForms(e, 'V', f => f[0] === t && f[1] === voice && f[2] === 'IMP' && f[3] === p && f[4] === n); });
    }
    const inf = [['PRES ACTIVE', 'present active'], ['PRES PASSIVE', 'present passive'], ['PERF ACTIVE', 'perfect active'], ['PERF PASSIVE', 'perfect passive'], ['FUT ACTIVE', 'future active']];
    html += latTable(e, 'infinitives', inf, [['INF', '']], r => {
      const [t, v] = r.split(' ');
      const fs = latForms(e, 'V', f => f[0] === t && f[1] === v && f[2] === 'INF');
      if (!fs.length && ppp && r === 'PERF PASSIVE' && !dep) return [[ppp + 'us esse', 0]];
      if (!fs.length && ppp && r === 'FUT ACTIVE') return [[ppp + 'urus esse', 0]];
      return fs;
    });
    html += latTable(e, 'participles (nom. sg. m.), gerund, supine', [['PRES ACTIVE', 'present active'], ['PERF PASSIVE', 'perfect passive'], ['FUT ACTIVE', 'future active'], ['FUT PASSIVE', 'gerundive'], ['GER', 'gerund (gen.)'], ['SUP', 'supine']], [['x', '']], r => {
      if (r === 'GER') return latForms(e, 'VPAR', f => f[0] === 'GEN' && f[1] === 'S' && f[4] === 'FUT' && f[5] === 'PASSIVE' && (f[2] === 'N' || f[2] === 'X'));
      if (r === 'SUP') return latForms(e, 'SUPINE', f => true);
      const [t, v] = r.split(' ');
      return latForms(e, 'VPAR', f => f[0] === 'NOM' && f[1] === 'S' && (f[2] === 'M' || f[2] === 'X' || f[2] === 'C') && f[3] === t && f[4] === v);
    });
    if (isEsse) html = latTable(e, 'esse: indicative and subjunctive', PERS, [['PRES IND', 'pres. ind.'], ['IMPF IND', 'impf. ind.'], ['FUT IND', 'fut. ind.'], ['PRES SUB', 'pres. subj.'], ['IMPF SUB', 'impf. subj.']], (r, c) => {
      const i = PERS.findIndex(x => x[0] === r);
      return [[(e.stems[1] || '') + ESSE[c].split(' ')[i], 0]];
    }) + html;
  }
  return html ? `<div class="muted">Generated from Whitaker's stems and endings. <b>Bold</b> forms occur in the Vulgate (click to find them); faded forms are rarer variants.</div>` + html : '';
}

/* ---------------- browser dialog ---------------- */
const B = { lang: 'hbo', letter: 0, id: null, mode: 'dict', q: '' };
let LANGS = null;
function dlg() {
  let d = $('#lexDlg');
  if (!d) { d = document.createElement('dialog'); d.id = 'lexDlg'; document.body.appendChild(d); }
  return d;
}
async function openBrowser(opts = {}) {
  Object.assign(B, opts);
  if (opts.lang && opts.id == null && opts.q == null) B.id = null;
  if (opts.q != null) B.mode = 'dict';
  LANGS = LANGS || await getJSON('index.json');
  const d = dlg();
  d.innerHTML = `<div class="lxd">
    <div class="lxd-top">
      <strong>Lexica</strong>
      <div class="seg" id="lxLangs">${LANGS.map(l => `<button data-l="${l.id}" class="${l.id === B.lang ? 'on' : ''}">${esc(LANG_LABEL[l.id])}</button>`).join('')}</div>
      <span class="spacer"></span>
      <div class="seg" id="lxModes"><button data-m="dict">Dictionary</button><button data-m="para">Paradigms</button><button data-m="tl">Transliterate</button></div>
      <button class="icon" id="lxClose" title="Close (Esc)">✕</button>
    </div>
    <div class="lxd-main" id="lxMain"></div></div>`;
  if (!d.open) d.showModal();
  $$('#lxLangs button', d).forEach(b => b.onclick = () => { B.lang = b.dataset.l; B.letter = 0; B.id = null; B.q = ''; openBrowser(); });
  $$('#lxModes button', d).forEach(b => { b.classList.toggle('on', b.dataset.m === B.mode); b.onclick = () => { B.mode = b.dataset.m; openBrowser(); }; });
  $('#lxClose', d).onclick = () => d.close();
  d.onclick = e => {
    if (e.target === d) d.close();
    if (e.target.closest('[data-search]') || e.target.closest('[data-lemma]')) d.close();   // app.js runs the search / opens the reader
  };
  if (B.mode === 'para') return renderParadigms();
  if (B.mode === 'tl') return renderTranslit();
  return renderDict();
}

async function renderDict() {
  const m = await meta(B.lang);
  const fcls = FONT[m.font] || '';
  const main = $('#lxMain');
  main.innerHTML = `<div class="lxd-side">
      <input id="lxQ" type="search" placeholder="Look up a word or form…" value="${esc(B.q)}" dir="auto" class="${fcls}">
      <div class="lxd-letters">${m.letters.map(([l, n], i) => `<button data-i="${i}" class="${i === B.letter && !B.q ? 'on' : ''} ${fcls}" title="${n} entries">${esc(l)}</button>`).join('')}</div>
      <div class="lxd-list" id="lxList"><span class="spinner"></span></div>
    </div>
    <div class="lxd-entry" id="lxEntry"></div>`;
  $$('.lxd-letters button', main).forEach(b => b.onclick = () => { B.letter = +b.dataset.i; B.q = ''; $('#lxQ').value = ''; $$('.lxd-letters button', main).forEach(x => x.classList.toggle('on', x === b)); showList(); });
  let t = null;
  $('#lxQ').oninput = e => { clearTimeout(t); t = setTimeout(() => { B.q = e.target.value.trim(); showList(); }, 220); };
  await showList();
  if (B.id != null) showEntry(B.id);
  else $('#lxEntry').innerHTML = welcome(m);
}
function welcome(m) {
  return `<div class="lx-welcome"><h2>${esc(m.name)}</h2><p>${m.n.toLocaleString()} entries. Pick a letter, type a word or any inflected form, or click a word in the reader.</p>
    <h4>Sources</h4><ul>${m.sources.map(s => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name)}</a> · ${esc(s.by)} · <span class="muted">${esc(s.license)}</span></li>`).join('')}</ul>${m.note ? `<p class="muted">${esc(m.note)}</p>` : ''}</div>`;
}
async function showList() {
  const m = await meta(B.lang), el = $('#lxList'), fcls = FONT[m.font] || '';
  if (!el) return;
  const row = r => `<div class="lx-li ${B.id === r[0] ? 'on' : ''}" data-id="${r[0]}"><span class="${fcls}">${esc(r[1])}</span> <span class="muted">${esc(r[2] || '')}</span></div>`;
  let rows;
  if (B.q) {
    el.innerHTML = '<span class="spinner"></span>';
    const q = B.q;
    const key = KEY[B.lang](q);
    const forms = await lookup(B.lang, q).catch(() => []);
    // headword matches: in the letter list of the first character
    let hw = [];
    const li = !key ? -1 : m.letters.findIndex(([l]) => KEY[B.lang](l)[0] === key[0] || (B.lang === 'lat' && l.toLowerCase() === key[0]));
    if (li >= 0 && key) {
      const all = await letterList(B.lang, li);
      const kk = r => KEY[B.lang](r[1]);
      const freq = r => (B.lang === 'hbo' || B.lang === 'arc') ? +r[5] || 0 : 0;
      hw = all.filter(r => kk(r).startsWith(key)).sort((a, b) => (kk(a) !== key) - (kk(b) !== key) || kk(a).length - kk(b).length || freq(b) - freq(a)).slice(0, 60);
    }
    // English: search glosses of the loaded lists
    let en = [];
    if (/^[a-z ]{3,}$/i.test(q) && B.lang !== 'lat') {
      const lists = await Promise.all(m.letters.map((_, i) => letterList(B.lang, i)));
      const rx = new RegExp(`\\b${q.replace(/[^a-z ]/gi, '')}\\b`, 'i');
      en = lists.flat().filter(r => rx.test(r[2] || '')).slice(0, 80);
    }
    if (q !== B.q) return;
    el.innerHTML = (forms.length ? `<div class="lx-sec">Analyses of “${esc(q)}”</div>` + forms.map(a => `<div class="lx-li">${anaHTML(B.lang, a, fcls)}</div>`).join('') : '')
      + (hw.length ? `<div class="lx-sec">Headwords</div>` + hw.map(row).join('') : '')
      + (en.length ? `<div class="lx-sec">English “${esc(q)}”</div>` + en.map(row).join('') : '')
      || '<div class="muted" style="padding:8px">Nothing found.</div>';
  } else {
    el.innerHTML = '<span class="spinner"></span>';
    rows = await letterList(B.lang, B.letter);
    el.innerHTML = rows.map(row).join('');
  }
  $$('.lx-li[data-id]', el).forEach(x => x.onclick = () => { $$('.lx-li.on', el).forEach(y => y.classList.remove('on')); x.classList.add('on'); showEntry(+x.dataset.id); });
  const on = $('.lx-li.on', el); if (on) on.scrollIntoView({ block: 'center' });
}
async function showEntry(id) {
  B.id = id;
  const lang = B.lang, m = await meta(lang), el = $('#lxEntry'), fcls = FONT[m.font] || '';
  el.innerHTML = '<span class="spinner"></span>';
  const e = await entry(lang, id);
  if (!e) { el.innerHTML = '<div class="muted">Entry not found.</div>'; return; }
  const [hw, gloss, body] = e;
  let head = `<div class="lx-h"><h2 class="${fcls}">${esc(hw)}</h2>`;
  if (m.script !== 'latin') head += `<span class="d-x">${esc(Txt.translit(lang === 'hbo' || lang === 'arc' ? hw : hw, m.script, false))}</span>`;
  head += `<span class="lx-gl1">${esc(gloss)}</span></div>`;
  let html = head;
  const actions = [];
  if (lang === 'hbo' || lang === 'arc') {
    const [, , , key, bdb, count, pos] = e;
    html += `<div class="muted">${esc(pos)} · H${esc(key)} · ${(+count).toLocaleString()} occurrences</div><div class="bdb lx-body" id="lxBdb">${bdb ? '<span class="spinner"></span>' : ''}</div>`;
    actions.push(`<button class="primary" data-corpus="heb" data-search="lemma:${esc(key)}">All ${(+count).toLocaleString()} occurrences</button>`, `<button data-lemma="heb:${esc(key)}">Open in the reader's lexicon</button>`);
    if (lang === 'arc') actions.push(`<button data-lxsearch="tmr:${esc(hw)}">Jastrow</button>`);
    if (bdb) getJSON(`data/lex/bdb/${bdb.split('.')[0]}.json`).then(d => { const b = $('#lxBdb'); if (b) b.innerHTML = `<div class="muted">Brown–Driver–Briggs</div>${d[bdb] || ''}`; }).catch(() => {});
  } else {
    html += `<div class="lx-body">${body}</div>`;
    if (lang === 'grc') actions.push(`<button class="primary" data-corpus="lxx" data-search="lemma:${esc(hw)}">All occurrences in the LXX</button>`, `<button data-lemma="lxx:${id}">Open in the reader's lexicon</button>`);
    if (lang === 'tmr') actions.push(`<button data-corpus="tg" data-search="${esc(Txt.hebCons(hw))}">Find in the Targum</button>`);
  }
  el.innerHTML = html + (actions.length ? `<div class="actions">${actions.join('')}</div>` : '') + `<div id="lxPara"></div>`;
  $$('#lxBdb a[data-bdb], .lx-body a.xr', el).forEach(a => a.addEventListener('click', ev => { ev.preventDefault(); if (a.dataset.hw) { B.q = a.dataset.hw; $('#lxQ').value = B.q; showList(); } }));
  // paradigm
  const pe = $('#lxPara');
  if (lang === 'lat') {
    const pd = await para(lang, id);
    if (pd) { const h = await latParadigm(pd); if (h) pe.innerHTML = `<h3>Paradigm</h3>${h}`; }
    if (pd && pd.att) {
      const forms = Object.keys(pd.att);
      el.querySelector('.actions') || el.insertAdjacentHTML('beforeend', '<div class="actions"></div>');
      el.querySelector('.actions').insertAdjacentHTML('afterbegin', `<button class="primary" data-corpus="vul" data-search="${esc(forms.slice(0, 40).join(' | '))}">Find in the Vulgate (${Object.values(pd.att).reduce((a, b) => a + b, 0)}×)</button>`);
    }
  } else {
    const key = lang === 'hbo' || lang === 'arc' ? e[3] : id;
    const pd = await para(lang, key);
    if (pd && pd.length) {
      const h = lang === 'grc' ? grkParadigm(pd, hw) : lang === 'syc' ? syrParadigm(pd) : hebParadigm(pd, lang, key);
      pe.innerHTML = `<h3>Attested forms <span class="muted">(${lang === 'syc' ? 'ETCBC Peshitta books' : lang === 'grc' ? 'LXX' : 'Masoretic Text'}; superscript = occurrences; click to search)</span></h3>${h}`;
    }
  }
}

/* reader lexicon panel (app.js) gets the attested paradigm and, for Greek, the lexicon articles */
async function augment(el, corpus, key) {
  if (!el) return;
  if (corpus === 'lxx') {
    const e = await entry('grc', +key).catch(() => null);
    const pd = await para('grc', +key).catch(() => null);
    el.innerHTML = (e && e[2] ? `<details class="lx-pd" open><summary>Lexicon: ${[...e[2].matchAll(/<h4>([^<]+)<\/h4>/g)].map(m => m[1]).join(' · ')}</summary><div class="lx-body gr-lex">${e[2]}</div></details>` : '') +
      (pd && pd.length ? `<details class="lx-pd"><summary>Paradigm: every form in the LXX</summary>${grkParadigm(pd, e ? e[0] : '')}</details>` : '') +
      `<div class="actions"><button data-lxo="grc:${key}">Open in Lexica</button></div>`;
  } else if (corpus === 'heb') {
    for (const lang of ['hbo', 'arc']) {
      const pd = await para(lang, key).catch(() => null);
      if (pd && pd.length) {
        el.innerHTML = `<details class="lx-pd"><summary>Paradigm: every form in the Masoretic Text</summary>${hebParadigm(pd, lang, key)}</details>` +
          (lang === 'arc' ? `<div class="actions"><button data-lxsearch="tmr:${esc(el.dataset.hw || '')}">Look up in Jastrow</button></div>` : '');
        return;
      }
    }
  }
}

/* ---------------- reference paradigms ---------------- */
let REF = null;
function loadRef() {
  if (REF) return Promise.resolve(REF);
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'js/paradigms.js'; s.onload = () => res(REF = window.PARADIGMS); s.onerror = rej; document.head.appendChild(s); });
}
const LAT_EXAMPLES = [['amo', 'verb, 1st conj.'], ['moneo', 'verb, 2nd conj.'], ['rego', 'verb, 3rd conj.'], ['capio', 'verb, 3rd -io'], ['audio', 'verb, 4th conj.'], ['sequor', 'deponent'], ['sum', 'to be'], ['eo', 'to go'], ['volo', 'to want'], ['fero', 'to carry'],
  ['rosa', '1st decl.'], ['dominus', '2nd decl.'], ['verbum', '2nd decl. n.'], ['rex', '3rd decl.'], ['nomen', '3rd decl. n.'], ['manus', '4th decl.'], ['dies', '5th decl.'], ['bonus', 'adj. 1/2'], ['omnis', 'adj. 3rd'], ['qui', 'relative pronoun'], ['hic', 'demonstrative'], ['ego', 'personal pronoun']];
async function renderParadigms() {
  const main = $('#lxMain');
  main.innerHTML = '<span class="spinner"></span>';
  const R = await loadRef();
  const m = await meta(B.lang);
  const tabs = (R[B.lang] || []);
  let html = `<div class="lxd-para">`;
  if (B.lang === 'lat') {
    html += `<p class="muted">Latin tables are generated from Whitaker's Words for any word in the dictionary. Pick an example or open any entry in the Dictionary.</p><div class="chips">${LAT_EXAMPLES.map(([w, d]) => `<span class="chip" data-latex="${w}"><span class="la">${w}</span> <span class="muted">${d}</span></span>`).join('')}</div><div id="latOut"></div>`;
  } else {
    html += `<p class="muted">${esc(R.notes[B.lang] || '')} Every dictionary entry also shows the forms actually attested in the texts.</p>`;
    html += `<div class="chips">${tabs.map((t, i) => `<span class="chip" data-pt="${i}">${esc(t.title)}</span>`).join('')}</div><div id="refOut"></div>`;
  }
  main.innerHTML = html + '</div>';
  const show = i => {
    const t = tabs[i]; if (!t) return;
    $$('[data-pt]', main).forEach(c => c.classList.toggle('on', +c.dataset.pt === i));
    const fc = FONT[m.font] || '';
    $('#refOut').innerHTML = `<div class="pg"><h4>${esc(t.title)}</h4>${t.note ? `<p class="muted">${t.note}</p>` : ''}<table class="t pt ref"><tr><th></th>${t.cols.map(c => `<th>${esc(c)}</th>`).join('')}</tr>${t.rows.map(r => `<tr><th>${esc(r[0])}</th>${r.slice(1).map(c => { const [sc, tx] = c.split('|'); return `<td><span class="${fc}">${esc(sc)}</span>${sc && sc !== '—' ? `<span class="xl">${esc(tx || Txt.translit(sc.replace(/^\[|\]$/g, ''), m.script, false))}</span>` : ''}</td>`; }).join('')}</tr>`).join('')}</table></div>`;
  };
  $$('[data-pt]', main).forEach(c => c.onclick = () => show(+c.dataset.pt));
  if (tabs.length) show(0);
  $$('[data-latex]', main).forEach(c => c.onclick = async () => {
    $$('[data-latex]', main).forEach(x => x.classList.toggle('on', x === c));
    const out = $('#latOut'); out.innerHTML = '<span class="spinner"></span>';
    const res = await lookup('lat', c.dataset.latex);
    const want = { sum: 'V', eo: 'V', volo: 'V', fero: 'V', qui: 'PRON', hic: 'PRON', ego: 'PRON', bonus: 'ADJ', omnis: 'ADJ' }[c.dataset.latex];
    let best = null;
    for (const a of res) { if (a.id < 0) continue; const p = await para('lat', a.id); if (p && (!want || p.pos === want || (want === 'PRON' && p.pos === 'PACK'))) { best = [a, p]; break; } }
    if (!best) { out.innerHTML = '<div class="muted">Not found.</div>'; return; }
    out.innerHTML = `<h3><a data-lxo="lat:${best[0].id}" class="la">${esc(best[0].hw)}</a> <span class="muted">${esc(best[0].gloss)}</span></h3>` + await latParadigm(best[1]);
  });
  const first = $('[data-latex]', main); if (first) first.click();
}

/* ---------------- transliteration ---------------- */
function detect(s) {
  if (/[֐-׿]/.test(s)) return 'hebrew';
  if (/[Ͱ-Ͽἀ-῿]/.test(s)) return 'greek';
  if (/[܀-ݏ]/.test(s)) return 'syriac';
  return 'latin';
}
const GREEK_IN = [['rh', 'ρ', 'rough'], ['th', 'θ'], ['ph', 'φ'], ['ch', 'χ'], ['ps', 'ψ'], ['nch', 'γχ'], ['ng', 'γγ'], ['nk', 'γκ'], ['nx', 'γξ'], ['ou', 'ου'], ['ē', 'η'], ['ō', 'ω'], ['ā', 'α'], ['ī', 'ι'], ['ū', 'υ'], ['ȳ', 'υ'],
  ['a', 'α'], ['b', 'β'], ['g', 'γ'], ['d', 'δ'], ['e', 'ε'], ['z', 'ζ'], ['i', 'ι'], ['k', 'κ'], ['c', 'κ'], ['l', 'λ'], ['m', 'μ'], ['n', 'ν'], ['x', 'ξ'], ['o', 'ο'], ['p', 'π'], ['r', 'ρ'], ['s', 'σ'], ['t', 'τ'], ['y', 'υ'], ['u', 'υ'], ['w', 'ω'], ['q', 'θ'], ['f', 'φ'], ['v', 'β']];
function toGreek(text) {
  return text.split(/(\s+|[.,;:!?·]+)/).map(w => {
    if (!/[a-zāēīōūȳ]/i.test(w)) return w;
    let s = w.normalize('NFC'), out = '', cap = s[0] !== s[0].toLowerCase();
    s = s.toLowerCase();
    let rough = false;
    if (s[0] === 'h' && s.length > 1) { rough = true; s = s.slice(1); }
    for (let i = 0; i < s.length;) {
      const m = GREEK_IN.find(([lat]) => s.startsWith(lat, i));
      if (!m) { out += s[i]; i++; continue; }
      out += m[1]; i += m[0].length;
      if (m[2] === 'rough' && out.length === 1) out += '̔';
    }
    out = out.replace(/σ(?=$|[^Ͱ-Ͽ̀-ͯ])/g, 'ς');
    if (rough) {   // rough breathing on the first vowel (second of a diphthong)
      const mm = out.match(/^(αι|ει|οι|υι|αυ|ευ|ου|ηυ|[αεηιοωυ])/);
      if (mm) out = mm[0] + '̔' + out.slice(mm[0].length);
    } else if (/^[αεηιοωυ]/.test(out)) {
      const mm = out.match(/^(αι|ει|οι|υι|αυ|ευ|ου|ηυ|[αεηιοωυ])/);
      out = mm[0] + '̓' + out.slice(mm[0].length);
    }
    if (cap) out = out[0].toUpperCase() + out.slice(1);
    return out.normalize('NFC');
  }).join('');
}
const SYR_IN = [['sh', 'ܫ'], ['š', 'ܫ'], ['ts', 'ܨ'], ['ṣ', 'ܨ'], ['ḥ', 'ܚ'], ['kh', 'ܟ'], ['ṭ', 'ܛ'], ['th', 'ܬ'], ['ph', 'ܦ'], ['ʾ', 'ܐ'], ["'", 'ܐ'], ['ʿ', 'ܥ'], ['`', 'ܥ'], ['b', 'ܒ'], ['v', 'ܒ'], ['g', 'ܓ'], ['d', 'ܕ'], ['h', 'ܗ'], ['w', 'ܘ'], ['z', 'ܙ'],
  ['y', 'ܝ'], ['k', 'ܟ'], ['l', 'ܠ'], ['m', 'ܡ'], ['n', 'ܢ'], ['s', 'ܣ'], ['p', 'ܦ'], ['f', 'ܦ'], ['q', 'ܩ'], ['r', 'ܪ'], ['t', 'ܬ'], ['x', 'ܚ']];
const HEB_IN = [['sh', 'ש'], ['š', 'ש'], ['ś', 'שׂ'], ['ts', 'צ'], ['tz', 'צ'], ['ṣ', 'צ'], ['ḥ', 'ח'], ['ch', 'ח'], ['kh', 'כ'], ['ḵ', 'כ'], ['ṭ', 'ט'], ['th', 'ת'], ['ṯ', 'ת'], ['ph', 'פ'], ['p̄', 'פ'], ['ʾ', 'א'], ["'", 'א'], ['ʿ', 'ע'], ['`', 'ע'],
  ['b', 'ב'], ['ḇ', 'ב'], ['v', 'ב'], ['g', 'ג'], ['ḡ', 'ג'], ['d', 'ד'], ['ḏ', 'ד'], ['h', 'ה'], ['w', 'ו'], ['z', 'ז'], ['y', 'י'], ['k', 'כ'], ['l', 'ל'], ['m', 'מ'], ['n', 'נ'], ['s', 'ס'], ['p', 'פ'], ['f', 'פ'], ['q', 'ק'], ['r', 'ר'], ['t', 'ת'], ['x', 'ח']];
const HEB_FINAL = { 'כ': 'ך', 'מ': 'ם', 'נ': 'ן', 'פ': 'ף', 'צ': 'ץ' };
/** romanized -> consonantal script; long vowels (macron/circumflex) become matres lectionis */
function toSemitic(text, table, script) {
  const A = script === 'syriac' ? 'ܐ' : 'א', Y = script === 'syriac' ? 'ܝ' : 'י', W = script === 'syriac' ? 'ܘ' : 'ו', H = script === 'syriac' ? 'ܐ' : 'ה';
  return text.split(/(\s+|[.,;:!?-]+)/).map(w => {
    if (!/[a-zʾʿ'`ḥṭṣšśḇḡḏḵṯāēīōūâêîôû]/i.test(w)) return w;
    let s = w.normalize('NFC').toLowerCase(), out = '';
    if (/^[aeiouāēīōūâêîôûəăĕŏ]/.test(s)) out += A;
    for (let i = 0; i < s.length;) {
      const ch = s[i];
      if ('îīê'.includes(ch) && !(script === 'syriac' && ch === 'ē')) { out += (ch === 'ê' && i === s.length - 1 && script !== 'syriac') ? H : Y; i++; continue; }
      if ('ûūôō'.includes(ch)) { out += (ch === 'ō' && script === 'hebrew') ? W : W; i++; continue; }
      if ('âā'.includes(ch) && i === s.length - 1) { out += H; i++; continue; }
      if ('aeiouāēəăĕŏâ'.includes(ch)) { i++; continue; }
      const m = table.find(([lat]) => s.startsWith(lat, i));
      if (!m) { i++; continue; }
      out += m[1]; i += m[0].length;
    }
    if (script === 'hebrew') out = out.replace(/[כמנפצ]$/, c => HEB_FINAL[c]);
    return out;
  }).join('');
}
function renderTranslit() {
  const main = $('#lxMain');
  main.innerHTML = `<div class="lxd-tl">
    <p class="muted">Paste Hebrew, Aramaic, Greek or Syriac to transliterate it (SBL academic and simple styles). Type in Latin letters to convert a transliteration back into Greek, Hebrew or Syriac script (e.g. <code>logos</code>, <code>bereshit bara</code>, <code>shlama</code>).</p>
    <textarea id="tlIn" rows="4" dir="auto" placeholder="ἐν ἀρχῇ ἦν ὁ λόγος  ·  בְּרֵאשִׁית בָּרָא  ·  ܒܪܫܝܬ ܐܝܬܘܗܝ ܗܘܐ ܡܠܬܐ"></textarea>
    <div id="tlOut"></div>
    <details class="tl-key"><summary>Transliteration schemes</summary>${tlKey()}</details></div>`;
  const run = () => {
    const s = $('#tlIn').value, sc = detect(s), out = $('#tlOut');
    if (!s.trim()) { out.innerHTML = ''; return; }
    const row = (label, v, cls = '') => `<div class="tl-row"><div class="tl-l">${label}</div><div class="tl-v ${cls}">${esc(v)}</div><button class="icon tl-copy" title="Copy">⧉</button></div>`;
    if (sc === 'latin') out.innerHTML = row('Greek', toGreek(s), 'gr') + row('Hebrew / Aramaic (consonantal)', toSemitic(s, HEB_IN, 'hebrew'), 'he') + row('Syriac (consonantal)', toSemitic(s, SYR_IN, 'syriac'), 'sy');
    else out.innerHTML = row('Academic (SBL)', Txt.translit(s, sc, false)) + row('Simple', Txt.translit(s, sc, true)) + (sc === 'hebrew' ? row('Consonants only', Txt.stripHebAll(s), 'he') : '') + (sc === 'greek' ? row('Without accents', s.normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC'), 'gr') : '');
    $$('.tl-copy', out).forEach(b => b.onclick = () => navigator.clipboard && navigator.clipboard.writeText(b.previousElementSibling.textContent));
  };
  $('#tlIn').oninput = run;
  $('#tlIn').focus();
}
function tlKey() {
  const t = (title, pairs, cls) => `<h4>${title}</h4><div class="tl-grid">${pairs.map(([a, b]) => `<span><span class="${cls}">${a}</span> ${b}</span>`).join('')}</div>`;
  return t('Hebrew / Aramaic', [['א', 'ʾ'], ['ב', 'b ḇ'], ['ג', 'g ḡ'], ['ד', 'd ḏ'], ['ה', 'h'], ['ו', 'w'], ['ז', 'z'], ['ח', 'ḥ'], ['ט', 'ṭ'], ['י', 'y'], ['כ', 'k ḵ'], ['ל', 'l'], ['מ', 'm'], ['נ', 'n'], ['ס', 's'], ['ע', 'ʿ'], ['פ', 'p p̄'], ['צ', 'ṣ'], ['ק', 'q'], ['ר', 'r'], ['שׁ', 'š'], ['שׂ', 'ś'], ['ת', 't ṯ']], 'he')
    + t('Greek', [['α', 'a'], ['β', 'b'], ['γ', 'g (n before γκξχ)'], ['δ', 'd'], ['ε', 'e'], ['ζ', 'z'], ['η', 'ē'], ['θ', 'th'], ['ι', 'i'], ['κ', 'k'], ['λ', 'l'], ['μ', 'm'], ['ν', 'n'], ['ξ', 'x'], ['ο', 'o'], ['π', 'p'], ['ρ', 'r (ῥ rh)'], ['σ ς', 's'], ['τ', 't'], ['υ', 'y (u in diphthongs)'], ['φ', 'ph'], ['χ', 'ch'], ['ψ', 'ps'], ['ω', 'ō'], ['῾', 'h']], 'gr')
    + t('Syriac', [['ܐ', 'ʾ'], ['ܒ', 'b'], ['ܓ', 'g'], ['ܕ', 'd'], ['ܗ', 'h'], ['ܘ', 'w'], ['ܙ', 'z'], ['ܚ', 'ḥ'], ['ܛ', 'ṭ'], ['ܝ', 'y'], ['ܟ', 'k'], ['ܠ', 'l'], ['ܡ', 'm'], ['ܢ', 'n'], ['ܣ', 's'], ['ܥ', 'ʿ'], ['ܦ', 'p'], ['ܨ', 'ṣ'], ['ܩ', 'q'], ['ܪ', 'r'], ['ܫ', 'š'], ['ܬ', 't']], 'sy')
    + '<p class="muted">Simple style: ḥ → ch/h, ṭ → t, ṣ → ts/tz, š → sh, long-vowel marks dropped, ʾ and ʿ dropped at word edges.</p>';
}

window.Lexica = { openBrowser, lookup, entry, augment, afterRender, CORPUS_LANG };
})();

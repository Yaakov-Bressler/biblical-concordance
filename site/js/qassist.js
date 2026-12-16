/* Search assistant: a guided layer over the query syntax.
   - live preview of how the query will be read ("word 1: verb · root ברא · niphal")
   - inline problems with one-click fixes (unknown field or value, unclosed bracket, conditions that
     were meant for one word, grammar typed as plain words)
   - autocomplete for field names, their values, and lemmas/roots (asked of the search worker)
   - chips that add a condition to the word under the cursor or a link to the next word
   window.QAssist = { naturalize(corpus, text) } is also used by the page when a search is run. */
'use strict';
(() => {
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const bidi = s => esc(s).replace(/[֐-׿܀-ݏ]+(?:[\s־]+[֐-׿܀-ݏ]+)*/g, m => `<bdi>${m}</bdi>`);
const M = () => window.Mikra;
const corpus = () => $('#corpus').value;
const simple = () => M() && M().getMode() === 'simple';
const tagged = c => c === 'heb' || c === 'lxx';
const HEB_RE = /[א-ת]/, GRK_RE = /[Ͱ-Ͽἀ-῿]/;

/* ---------- vocabulary ---------- */
// same aliases as the engine (engine.js parseCond)
const ALIAS = { binyan: 'stem', conj: 'form', aspect: 'form', verbform: 'form', p: 'person', g: 'gender', n: 'number', st: 'state', l: 'lemma', r: 'root', lex: 'lemma', w: 'word', f: 'word', surface: 'word', sfx: 'suffix', suf: 'suffix', pre: 'prefix', strongs: 'strong', def: 'gloss', meaning: 'gloss', png: 'pgn', func: 'function', fn: 'function', fun: 'function', ph: 'phrase', phr: 'phrase', cl: 'clause', clausetype: 'clause', rel: 'rela', relation: 'rela', ck: 'clausekind', ckind: 'clausekind' };
const FIELD_INFO = {
  word: ['exact spelling', 'the word as written; * and ? are wildcards'],
  lemma: ['dictionary word', 'every form of one dictionary word (type Hebrew/Greek, or an English meaning to look it up)'],
  root: ['root', 'every word built on a root, e.g. root:ברא'],
  gloss: ['English meaning', 'words whose dictionary meaning includes an English word'],
  pos: ['part of speech', 'verb, noun, adjective, preposition…'],
  stem: ['stem (binyan)', 'qal, niphal, piel, hiphil…'],
  form: ['verb form', 'perfect, wayyiqtol, imperative, participle…'],
  person: ['person', '1, 2 or 3'], gender: ['gender', 'masculine, feminine, common'], number: ['number', 'singular, plural, dual'],
  state: ['state', 'absolute or construct'], prefix: ['prefix', 'and (waw), the (article), prep…'], suffix: ['suffix', 'pronoun suffix: any, none, 3ms, 1cp…'],
  pgn: ['person+gender+number', 'e.g. 3ms, 2fp, 1cs'], lang: ['language', 'hebrew or aramaic'],
  freq: ['frequency', 'how often the dictionary word occurs: 1 (hapax), <5, 10-20'],
  strong: ["Strong's number", 'e.g. strong:1254'], morph: ['morphology code', 'raw tag with wildcards, e.g. HVq*'],
  function: ['phrase function (syntax)', 'subject, object, predicate, time, location…'], phrase: ['phrase type (syntax)', 'NP, VP, PP…'],
  clause: ['clause type (syntax)', 'wayyiqtol, nominal, imperative…'], clausekind: ['clause kind (syntax)', 'verbal, nominal'],
  rela: ['clause relation (syntax)', 'object, attributive, coordinated…'],
  tense: ['tense', 'present, aorist, future…'], voice: ['voice', 'active, middle, passive'], mood: ['mood', 'indicative, imperative, participle…'], case: ['case', 'nominative, genitive, dative, accusative'],
};
const FIELDS = {
  heb: ['lemma', 'root', 'gloss', 'pos', 'stem', 'form', 'pgn', 'person', 'gender', 'number', 'state', 'prefix', 'suffix', 'word', 'freq', 'lang', 'strong', 'morph', 'function', 'phrase', 'clause', 'clausekind', 'rela'],
  lxx: ['lemma', 'gloss', 'pos', 'tense', 'voice', 'mood', 'case', 'person', 'gender', 'number', 'word', 'freq', 'strong', 'morph'],
  other: ['word'],
};
const fieldsFor = c => FIELDS[c] || FIELDS.other;
const FREE = new Set(['word', 'lemma', 'root', 'gloss', 'freq', 'strong', 'morph', 'pgn']);
/** Known values of an enumerated field: [name, hint] */
function valuesFor(c, key) {
  const out = new Map();
  const bf = (M() ? M().fields(c) : []).find(f => f[0] === key);
  if (bf && Array.isArray(bf[2])) bf[2].forEach(v => { if (v && !v.startsWith('—')) out.set(v, Gloss.short(v)); });
  if (key === 'pgn') ['3ms', '3fs', '3mp', '3fp', '2ms', '2fs', '2mp', '2fp', '1cs', '1cp'].forEach(v => out.set(v, Gloss.pgn ? Gloss.pgn(v) : ''));
  if (key === 'freq') [['1', 'once only (hapax)'], ['<5', 'fewer than 5 times'], ['<=10', 'up to 10 times'], ['>500', 'very common']].forEach(([v, h]) => out.set(v, h));
  return out;
}
/** Every spelling the engine accepts for a field (for validation): VOCAB keys + builder values */
function accepted(c, key) {
  const V = (Morph.VOCAB[c === 'lxx' ? 'lxx' : 'heb'] || {})[key];
  const s = new Set(V ? Object.keys(V) : []);
  valuesFor(c, key).forEach((_, v) => s.add(v.toLowerCase()));
  return s;
}

/* ---------- parsing (mirrors engine.js tokenizeQuery, but keeps positions) ---------- */
function parse(q) {
  const items = []; // {t:'term', s, e, bracket, conds:[{raw,s,e,neg,key,rawKey,vals}]} | {t:'gap', s, e, g}
  const problems = [];
  let i = 0;
  const cond = (raw, s) => {
    let neg = false, body = raw;
    if (body[0] === '!' || body[0] === '-') { neg = true; body = body.slice(1); }
    const m = /^([a-zA-Z]+):(.*)$/.exec(body);
    const rawKey = m ? m[1].toLowerCase() : '';
    const key = m ? (ALIAS[rawKey] || rawKey) : 'word';
    return { raw, s, e: s + raw.length, neg, key, rawKey, vals: (m ? m[2] : body).split('|').filter(x => x !== '') };
  };
  while (i < q.length) {
    const c = q[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '[') {
      const j = q.indexOf(']', i);
      if (j < 0) problems.push({ msg: 'This word is missing its closing <code>]</code>.', fix: q + ']', fixLabel: 'Add ]' });
      const end = j < 0 ? q.length : j;
      const conds = []; const re = /[^\s"]+|"[^"]*"?/g; let m;
      const body = q.slice(i + 1, end);
      while ((m = re.exec(body))) conds.push(cond(m[0].replace(/"/g, ''), i + 1 + m.index));
      items.push({ t: 'term', s: i, e: j < 0 ? q.length : j + 1, bracket: true, conds });
      i = j < 0 ? q.length : j + 1; continue;
    }
    if (c === ']') { problems.push({ msg: 'There is a <code>]</code> without an opening <code>[</code>.', fix: q.slice(0, i) + q.slice(i + 1), fixLabel: 'Remove it' }); i++; continue; }
    if (c === '"') {
      const j = q.indexOf('"', i + 1);
      if (j < 0) problems.push({ msg: 'The phrase is missing its closing quote.', fix: q + '"', fixLabel: 'Add "' });
      const body = q.slice(i + 1, j < 0 ? q.length : j);
      const re = /\S+/g; let m, first = true;
      while ((m = re.exec(body))) { if (!first) items.push({ t: 'gap', g: { max: 1 } }); first = false; items.push({ t: 'term', s: i + 1 + m.index, e: i + 1 + m.index + m[0].length, conds: [cond(m[0], i + 1 + m.index)], phrase: true }); }
      i = j < 0 ? q.length : j + 1; continue;
    }
    let m;
    if (c === '&') { m = /^&(\d+)/.exec(q.slice(i)); items.push({ t: 'gap', s: i, g: m ? { verses: +m[1] } : { any: true } }); i += m ? m[0].length : 1; continue; }
    if (q.startsWith('~~', i)) { m = /^~~(\d+)/.exec(q.slice(i)); items.push({ t: 'gap', s: i, g: { near: m ? +m[1] : 5 } }); i += m ? m[0].length : 2; continue; }
    if (c === '~') { m = /^~(\d+)/.exec(q.slice(i)); items.push({ t: 'gap', s: i, g: { max: m ? +m[1] : 5 } }); i += m ? m[0].length : 1; continue; }
    if (q.startsWith('..', i)) { items.push({ t: 'gap', s: i, g: { max: 999 } }); i += 2; continue; }
    if (c === '@') {
      m = /^@(clause|phrase|cl|ph)\b/i.exec(q.slice(i));
      if (m) { items.push({ t: 'gap', s: i, g: { same: /^c/i.test(m[1]) ? 'clause' : 'phrase' } }); i += m[0].length; continue; }
      m = /^@\w*/.exec(q.slice(i));
      problems.push({ msg: `<code>${esc(m[0])}</code> is not a link. Use <code>@clause</code> or <code>@phrase</code>.`, fix: q.slice(0, i) + '@clause' + q.slice(i + m[0].length), fixLabel: 'Use @clause' });
      i += m[0].length; continue;
    }
    m = /^[^\s\[\]"&~@]+/.exec(q.slice(i));
    const conds = []; let off = i;
    m[0].split('+').forEach(part => { if (part) conds.push(cond(part, off)); off += part.length + 1; });
    items.push({ t: 'term', s: i, e: i + m[0].length, conds });
    i += m[0].length;
  }
  // gaps attach to the following term
  const terms = []; let gap = null;
  for (const x of items) { if (x.t === 'gap') { gap = x.g; continue; } x.gap = terms.length ? gap || { max: 1 } : null; terms.push(x); gap = null; }
  return { terms, problems };
}

/* ---------- checking ---------- */
function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
function closest(word, cands) {
  let best = null, bd = 99;
  for (const c of cands) {
    const d = c.startsWith(word) && word.length >= 3 ? 0.5 : lev(word, c);
    if (d < bd) { bd = d; best = c; }
  }
  return bd <= Math.max(1, Math.floor(word.length / 3)) ? best : null;
}
/** A bare word that is really a grammar term: "niphal" -> {key:'stem', v:'niphal'} */
function grammarWord(c, w) {
  w = w.toLowerCase();
  if (/^[123][mfc][sp]$/.test(w) && c !== 'lxx') return { key: 'pgn', v: w };
  for (const key of fieldsFor(c)) {
    if (FREE.has(key) || ['person', 'prefix', 'suffix', 'lang'].includes(key)) continue;
    const acc = accepted(c, key);
    if (acc.has(w)) return { key, v: w };
    if (key === 'pos' && /s$/.test(w) && acc.has(w.slice(0, -1))) return { key, v: w.slice(0, -1) }; // "verbs"
  }
  return null;
}
const replaceSpan = (q, s, e, txt) => q.slice(0, s) + txt + q.slice(e);

function check(q, c, terms, problems, pos = -1) {
  const out = problems.slice();
  const fl = fieldsFor(c);
  const allKeys = [...new Set([...fl, ...Object.keys(ALIAS).filter(a => fl.includes(ALIAS[a]) && a.length > 2)])];
  let nth = 0;
  for (const t of terms) {
    nth++;
    for (const cd of t.conds) {
      if (cd.rawKey) {
        if (!FIELD_INFO[cd.key] && !fl.includes(cd.key)) {
          const sug = closest(cd.rawKey, allKeys);
          out.push({ msg: `<code>${esc(cd.rawKey)}:</code> is not a search field.${sug ? ` Did you mean <code>${esc(sug)}:</code>?` : ''}`, fix: sug ? replaceSpan(q, cd.s + (cd.neg ? 1 : 0), cd.s + (cd.neg ? 1 : 0) + cd.rawKey.length, sug) : null, fixLabel: sug ? `Use ${sug}:` : '', key: true });
          continue;
        }
        if (!fl.includes(cd.key)) {
          const name = M() ? M().corpusName(c) : c;
          const where = FIELDS.heb.includes(cd.key) ? 'heb' : 'lxx';
          out.push({ msg: `<code>${esc(cd.key)}:</code> is not available in ${esc(name)}${tagged(c) ? '' : ', which supports plain word search only'}.`, corpusFix: where, fixLabel: `Search the ${where === 'heb' ? 'Hebrew Bible' : 'Septuagint'}` });
          continue;
        }
        if (!cd.vals.length) { if (pos !== cd.e) out.push({ msg: `<code>${esc(cd.rawKey)}:</code> needs a value${FREE.has(cd.key) ? '' : `, e.g. <code>${esc(cd.key)}:${esc([...valuesFor(c, cd.key).keys()][0] || '')}</code>`}.`, soft: true }); continue; }
        if (!FREE.has(cd.key) && !(c === 'heb' && cd.key === 'phrase')) {
          const acc = accepted(c, cd.key);
          if (acc.size) {
            let off = cd.s + (cd.neg ? 1 : 0) + cd.rawKey.length + 1;
            for (const v of cd.vals) {
              const lv = v.toLowerCase();
              const typing = pos >= off && pos <= off + v.length && [...acc].some(x => x.startsWith(lv));
              if (!typing && !acc.has(lv) && !/[*?]/.test(v) && !(cd.key === 'clause' || cd.key === 'function' || cd.key === 'rela') ) {
                const sug = closest(lv, [...acc].filter(x => x.length > 1));
                out.push({ msg: `<code>${esc(v)}</code> is not a ${esc(FIELD_INFO[cd.key] ? FIELD_INFO[cd.key][0] : cd.key)}.${sug ? ` Did you mean <code>${esc(sug)}</code>?` : ` Try: ${[...valuesFor(c, cd.key).keys()].slice(0, 8).map(esc).join(', ')}.`}`, fix: sug ? replaceSpan(q, off, off + v.length, sug) : null, fixLabel: sug ? `Use ${sug}` : '', complete: !sug ? { key: cd.key } : null });
              }
              off += v.length + 1;
            }
          }
        }
        if ((cd.key === 'lemma' || cd.key === 'root') && /^=\d+$/.test(cd.vals[0] || '') && +cd.vals[0].slice(1) >= nth) out.push({ msg: `<code>${esc(cd.key)}:${esc(cd.vals[0])}</code> must point to an earlier word (1–${nth - 1 || 1}).`, soft: true });
      } else if (tagged(c) && !t.phrase && /^[a-z]+$/i.test(cd.vals[0] || '') && cd.vals.length === 1) {
        // a grammar word typed bare inside a bracket or next to other conditions
        const g = grammarWord(c, cd.vals[0]);
        if (g && (t.bracket || t.conds.length > 1 || terms.length > 1)) out.push({ msg: `<code>${esc(cd.raw)}</code> is searched as a spelling. Did you mean <code>${esc(g.key)}:${esc(g.v)}</code>?`, fix: replaceSpan(q, cd.s + (cd.neg ? 1 : 0), cd.e, `${g.key}:${g.v}`), fixLabel: `Use ${g.key}:${g.v}` });
      }
    }
  }
  // "root:ברא stem:niphal" = two words in a row; almost always meant as one word
  if (terms.length > 1 && terms.every(t => !t.bracket && !t.phrase && t.conds.every(cd => cd.rawKey)) && terms.slice(1).every(t => t.gap && t.gap.max === 1 && !/[~&@]/.test(q))) {
    const one = '[' + terms.map(t => q.slice(t.s, t.e)).join(' ') + ']';
    out.unshift({ msg: `Spaces between conditions mean <b>${terms.length} words in a row</b>. For one word that matches all of them, put them in brackets.`, fix: one, fixLabel: `Use ${one}`, main: true });
  }
  return out;
}

/* ---------- describing ---------- */
const gapText = g => !g ? '' : g.any ? 'anywhere in the same verse' : g.same ? `in the same ${g.same}` : g.near !== undefined ? `within ${g.near} words either side` : g.verses !== undefined ? `within ${g.verses} verse${g.verses === 1 ? '' : 's'}` : g.max > 1 ? `within ${g.max} words after` : 'right after it';
function condText(c, cd) {
  const v = cd.vals.join(' or ');
  if (!cd.rawKey) return `${cd.neg ? 'not ' : ''}spelled <b>${bidi(v)}</b>`;
  if (/^=\d+$/.test(cd.vals[0] || '')) return `${cd.neg ? 'not ' : ''}same ${cd.key} as word ${cd.vals[0].slice(1)}`;
  const name = FIELD_INFO[cd.key] ? FIELD_INFO[cd.key][0] : cd.key;
  const hint = cd.vals.length === 1 ? Gloss.short(cd.vals[0]) : '';
  return `${cd.neg ? 'not ' : ''}${esc(name)} <b>${bidi(v || '…')}</b>${hint && !/^(word|lemma|root)$/.test(cd.key) ? ` <span class="muted">(${esc(hint)})</span>` : ''}`;
}
function describe(c, terms) {
  return terms.map((t, i) => `${i ? `<span class="qa-gap">${gapText(t.gap)}</span>` : ''}<span class="qa-w"><span class="qa-n">${i + 1}</span>${t.conds.map(cd => condText(c, cd)).join(' + ') || '…'}</span>`).join('');
}

/* ---------- plain words -> grammar ("niphal ברא", "imperative plural verbs") ---------- */
const FILLER = new Set(['of', 'the', 'a', 'an', 'in', 'from', 'with', 'as', 'form', 'forms', 'stem', 'binyan', 'all', 'every', 'any', 'word', 'words', 'occurrences', 'lemma', 'root']);
// common English words: alone, these are meanings, not grammar
const AMBIG = new Set(['perfect', 'future', 'present', 'active', 'passive', 'middle', 'name', 'relative', 'absolute', 'construct', 'common', 'both', 'and', 'the', 'number', 'none', 'any', 'object', 'subject', 'time', 'location', 'place', 'question', 'negation', 'conjunction', 'modifier', 'complement', 'predicate', 'adjunct', 'fronted', 'supplement', 'nominal', 'verbal', 'coordinated', 'singular', 'plural', 'masculine', 'feminine', 'dual', 'neuter']);
function naturalize(c, text) {
  const t = text.trim();
  if (!t || /[\[\]"~&@:|!*?]/.test(t)) return null;
  const toks = t.split(/\s+/);
  const heb = HEB_RE.test(t), grk = GRK_RE.test(t);
  const target = heb ? 'heb' : grk ? 'lxx' : tagged(c) ? c : null;
  if (!target || (heb && grk)) return null;
  const conds = []; let gram = 0, strong = 0, rootNext = false, words = 0;
  for (const w of toks) {
    const lw = w.toLowerCase();
    if (HEB_RE.test(w) || GRK_RE.test(w)) { words++; conds.push(`${rootNext && target === 'heb' ? 'root' : 'lemma'}:${w}`); rootNext = false; continue; }
    if (lw === 'root') { rootNext = true; continue; }
    if (lw === 'or' || lw === 'not') return null;
    if (FILLER.has(lw)) continue;
    const g = grammarWord(target, lw);
    if (!g) return null;
    gram++; if (!AMBIG.has(lw)) strong++;
    conds.push(`${g.key}:${g.v}`);
  }
  if (!gram || words > 1) return null;
  if (!words && !strong) return null; // "perfect love": a meaning, leave it alone
  if (!heb && !grk && !simple() && toks.length === 1 && !strong) return null;
  const q = conds.length === 1 ? conds[0] : `[${conds.join(' ')}]`;
  const desc = conds.map(x => { const [k, v] = x.split(':'); return k === 'lemma' ? `the word ${v}` : k === 'root' ? `root ${v}` : v; }).join(', ');
  return { corpus: target, q, desc: (words ? '' : 'any word: ') + desc };
}

/* ---------- examples ---------- */
const EXAMPLES = {
  simple: [['Psalm 23', 'open a chapter'], ['shepherd', 'find an English word'], ['love your neighbor', 'find a phrase'], ['שלום', 'every form of a Hebrew word'], ['niphal ברא', 'grammar in plain words']],
  heb: [['[root:ברא stem:niphal]', 'niphal (passive) of the root ברא “create”'], ['lemma:אהב', 'every form of אהב “love”'], ['gloss:shepherd', 'Hebrew words that mean “shepherd”'], ['imperative plural', 'plain words work too'], ['[pos:verb form:imperative] ~3 lemma:יהוה', 'an imperative within 3 words of the divine name'], ['[form:infinitive-absolute] ~2 [pos:verb lemma:=1]', 'infinitive absolute + the same verb'], ['[function:subject lemma:אלהים]', 'אלהים as the subject of a clause'], ['lemma:חסד & lemma:אמת', 'two words in the same verse']],
  lxx: [['lemma:λόγος', 'every form of λόγος'], ['[tense:aorist mood:imperative]', 'aorist imperatives'], ['gloss:love', 'Greek words that mean “love”'], ['lemma:ἀγαπάω ~3 lemma:κύριος', 'two words close together']],
  other: [['"in the beginning"', 'an exact phrase'], ['light & darkness', 'both words in the same verse'], ['lov*', 'wildcard: love, loved, loving…'], ['mercy ~5 truth', 'within five words']],
};

/* ---------- UI ---------- */
const inp = $('#q');
const box = document.createElement('div');
box.id = 'qassist'; box.className = 'qassist'; box.hidden = true;
box.setAttribute('role', 'listbox');
inp.closest('.qwrap').appendChild(box);
inp.setAttribute('aria-autocomplete', 'list'); inp.setAttribute('aria-controls', 'qassist');
let items = [], sel = -1, sugSeq = 0, open = false;

/** The condition fragment around the cursor */
function context(q, pos) {
  let s = pos; while (s > 0 && !/[\s\[\]+"]/.test(q[s - 1])) s--;
  let e = pos; while (e < q.length && !/[\s\[\]+"]/.test(q[e])) e++;
  const lb = q.lastIndexOf('[', pos - 1), rb = q.lastIndexOf(']', pos - 1);
  const inBracket = lb > rb;
  let frag = q.slice(s, pos), neg = '';
  if (/^[!-]/.test(frag)) { neg = frag[0]; frag = frag.slice(1); }
  const m = /^([a-zA-Z]+):(.*)$/.exec(frag);
  if (m) {
    const key = ALIAS[m[1].toLowerCase()] || m[1].toLowerCase();
    const bar = m[2].lastIndexOf('|');
    const vs = s + neg.length + m[1].length + 1 + bar + 1;
    return { mode: 'value', key, partial: m[2].slice(bar + 1), s: vs, e, inBracket };
  }
  return { mode: 'word', partial: frag, s: s + neg.length, e, inBracket, neg };
}

function itemHTML(it, i) {
  return `<li role="option" data-i="${i}" class="qa-item${i === sel ? ' on' : ''}${it.cls ? ' ' + it.cls : ''}"><span class="qa-l">${it.html || bidi(it.label)}</span>${it.note ? `<span class="qa-note">${it.note}</span>` : ''}</li>`;
}
function render(head) {
  if (!open) { box.hidden = true; return; }
  const c = corpus();
  const chips = simple() ? '' : chipBar(c);
  box.innerHTML = `${head || ''}${items.length ? `<ul class="qa-list">${items.map(itemHTML).join('')}</ul>` : ''}${chips}`;
  box.hidden = !box.innerHTML.trim();
}
function chipBar(c) {
  const q = inp.value;
  const add = tagged(c) ? (c === 'heb' ? ['lemma', 'root', 'stem', 'form', 'pos', 'pgn', 'gloss', 'function'] : ['lemma', 'pos', 'tense', 'voice', 'mood', 'case', 'gloss']) : [];
  const links = q.trim() ? [['next', 'next word', ' '], ['within', 'within 3 words', ' ~3 '], ['verse', 'same verse', ' & ']].concat(c === 'heb' ? [['clause', 'same clause', ' @clause ']] : []) : [];
  return `<div class="qa-chips">${add.length ? `<span class="qa-cl">${q.trim() ? 'Add to this word' : 'Search by'}</span>${add.map(k => `<button type="button" class="chip" data-add="${k}" title="${esc(FIELD_INFO[k][1])}">${esc(FIELD_INFO[k][0].replace(/ \(.*\)/, ''))}</button>`).join('')}` : ''}
    ${q.trim() && tagged(c) ? `<button type="button" class="chip neg" data-add="!" title="Exclude: put ! before a condition">not…</button>` : ''}
    ${links.length ? `<span class="qa-cl">Then another word</span>${links.map(([k, l, ins]) => `<button type="button" class="chip link" data-link="${esc(ins)}">${esc(l)}</button>`).join('')}` : ''}
    ${tagged(c) ? '<button type="button" class="chip ghost" data-open="builder">Builder…</button>' : ''}<button type="button" class="chip ghost" data-open="help">Syntax help</button></div>`;
}

function preview(q, c) {
  if (!q.trim()) return '';
  if (simple() || !/[\[\]:~&@|!"+]/.test(q)) {
    const r = M() && M().interpret(c, q);
    if (!r) return '';
    if (r.ref) return `<div class="qa-prev"><span class="qa-k">Enter opens</span> <b>${esc(M().refLabel(r.ref))}</b></div>`;
    if (r.hint) return `<div class="qa-prev"><span class="qa-k">Enter:</span> ${r.hint.replace(/<a [^>]*>.*?<\/a>/g, '').replace(/\s*$/, '')}</div>`;
    if (r.corpus !== c || !simple()) {
      const { terms } = parse(r.q);
      if (simple()) return `<div class="qa-prev"><span class="qa-k">Enter searches</span> ${esc(M().corpusName(r.corpus))}</div>`;
      return `<div class="qa-prev"><span class="qa-k">Searching for</span> ${describe(r.corpus, terms)}${r.corpus !== c ? ` <span class="muted">in ${esc(M().corpusName(r.corpus))}</span>` : ''}</div>`;
    }
    return '';
  }
  const { terms, problems } = parse(q);
  const probs = check(q, c, terms, problems, inp.selectionStart ?? -1);
  const pv = terms.length ? `<div class="qa-prev"><span class="qa-k">Searching for</span> ${describe(c, terms)}</div>` : '';
  const pr = probs.map((p, i) => `<div class="qa-prob${p.soft ? ' soft' : ''}"><span class="qa-ic">${p.soft ? 'ⓘ' : '⚠'}</span> <span>${p.msg}</span>${p.fix ? ` <button type="button" class="chip fix" data-fix="${i}">${bidi(p.fixLabel)}</button>` : p.corpusFix ? ` <button type="button" class="chip fix" data-corpusfix="${p.corpusFix}">${esc(p.fixLabel)}</button>` : ''}</div>`).join('');
  lastProbs = probs;
  return pv + pr;
}
let lastProbs = [];

function update() {
  if (!open) return;
  const q = inp.value, c = corpus(), pos = inp.selectionStart ?? q.length;
  const head = preview(q, c);
  const ctx = context(q, pos);
  items = []; sel = -1;
  const seq = ++sugSeq;
  if (!q.trim()) {
    const ex = simple() ? EXAMPLES.simple : EXAMPLES[c] || EXAMPLES.other;
    items = ex.map(([qq, note]) => ({ label: qq, note: esc(note), run: qq, cls: 'ex' }));
    render(`<div class="qa-prev"><span class="qa-k">Try</span> <span class="muted">click an example, or press ↓ to pick one</span></div>`);
    return;
  }
  if (!simple() && tagged(c)) {
    if (ctx.mode === 'value') {
      const vals = valuesFor(c, ctx.key);
      const p = ctx.partial.toLowerCase();
      if (vals.size && !['lemma', 'root', 'word', 'gloss', 'strong', 'morph'].includes(ctx.key)) {
        items = [...vals].filter(([v]) => v.toLowerCase().startsWith(p) && v.toLowerCase() !== p).slice(0, 12).map(([v, h]) => ({ label: v, note: esc(h || ''), ins: v, ctx }));
      }
      if ((ctx.key === 'lemma' || ctx.key === 'root') && ctx.partial && !/^=|[*?]/.test(ctx.partial)) askWorker(c, ctx, seq, head);
    } else if (/^[a-z]+$/i.test(ctx.partial)) {
      const p = ctx.partial.toLowerCase();
      const fl = fieldsFor(c).filter(k => k.startsWith(p) || (FIELD_INFO[k] && FIELD_INFO[k][0].toLowerCase().startsWith(p)));
      Object.keys(ALIAS).forEach(a => { if (a.startsWith(p) && a.length > 2 && fieldsFor(c).includes(ALIAS[a]) && !fl.includes(ALIAS[a])) fl.push(ALIAS[a]); });
      items = fl.slice(0, 6).map(k => ({ html: `<code>${esc(k)}:</code>`, note: esc(FIELD_INFO[k][0] + ' · ' + FIELD_INFO[k][1]), ins: k + ':', field: true, ctx }));
      // values typed without their field: "nip" -> stem:niphal
      if (p.length >= 2) for (const key of fieldsFor(c)) {
        if (FREE.has(key) || items.length >= 10) continue;
        for (const [v, h] of valuesFor(c, key)) if (v.toLowerCase().startsWith(p) && items.length < 10) items.push({ html: `<code>${esc(key)}:${esc(v)}</code>`, note: esc(h || FIELD_INFO[key][0]), ins: `${key}:${v}`, ctx });
      }
    } else if ((HEB_RE.test(ctx.partial) && c === 'heb') || (GRK_RE.test(ctx.partial) && c === 'lxx')) {
      askWorker(c, { ...ctx, key: 'lemma', asField: true }, seq, head);
    }
  }
  render(head);
}

function askWorker(c, ctx, seq, head) {
  clearTimeout(askWorker.t);
  askWorker.t = setTimeout(() => {
    M().suggest({ corpus: c, key: ctx.key, prefix: ctx.partial }).then(res => {
      if (seq !== sugSeq || !open || !res.length) return;
      const more = res.map(r => ({ html: `${ctx.asField ? '<code>lemma:</code>' : ''}<bdi class="${c === 'heb' ? 'qa-heb' : 'qa-grk'}">${esc(r.v)}</bdi>`, note: `${esc(r.gloss)}${r.n ? ` <span class="qa-cnt">${r.n.toLocaleString()}×</span>` : ''}`, ins: ctx.asField ? `lemma:${r.v}` : r.v, ctx }));
      items = items.concat(more).slice(0, 12);
      render(head);
    }).catch(() => {});
  }, 120);
}

function setQuery(q, cursor) {
  inp.value = q;
  const p = cursor ?? q.length;
  inp.focus(); inp.setSelectionRange(p, p);
  update();
}
function accept(it) {
  if (it.run) { inp.value = it.run; close(); M().submit(); return; }
  const q = inp.value, ctx = it.ctx;
  const nq = q.slice(0, ctx.s) + it.ins + q.slice(ctx.e);
  setQuery(nq, ctx.s + it.ins.length);
}
/** Add "key:" to the word under the cursor (wrapping a bare word in brackets when needed) */
function addCond(key) {
  const q = inp.value, pos = inp.selectionStart ?? q.length;
  if (!q.trim()) return setQuery(key + ':');
  const { terms } = parse(q);
  let t = terms.find(x => pos >= x.s && pos <= x.e) || terms[terms.length - 1];
  if (!t || t.phrase) { const nq = q.replace(/\s*$/, ' ') + key + ':'; return setQuery(nq); }
  if (key === '!') {
    // negate: in a bracket add "!" before a new condition, otherwise wrap
    if (t.bracket) { const at = q[t.e - 1] === ']' ? t.e - 1 : t.e; const nq = q.slice(0, at) + ' !' + q.slice(at); return setQuery(nq, at + 2); }
    const inner = q.slice(t.s, t.e).replace(/\+/g, ' ');
    const rep = `[${inner} !]`; return setQuery(q.slice(0, t.s) + rep + q.slice(t.e), t.s + rep.length - 1);
  }
  if (t.bracket) {
    const at = q[t.e - 1] === ']' ? t.e - 1 : t.e;
    const ins = (/\s|\[/.test(q[at - 1]) ? '' : ' ') + key + ':';
    return setQuery(q.slice(0, at) + ins + q.slice(at), at + ins.length);
  }
  const inner = q.slice(t.s, t.e).replace(/\+/g, ' ');
  const rep = `[${inner} ${key}:]`;
  setQuery(q.slice(0, t.s) + rep + q.slice(t.e), t.s + rep.length - 1);
}

function openBox() { if (!open) { open = true; } update(); }
function close() { open = false; items = []; sel = -1; box.hidden = true; }

inp.addEventListener('focus', openBox);
inp.addEventListener('input', () => { open = true; update(); });
inp.addEventListener('click', () => { open = true; update(); });
inp.addEventListener('keyup', e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') update(); });
inp.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== inp && !box.contains(document.activeElement)) close(); }, 150));
inp.addEventListener('keydown', e => {
  if (!open || box.hidden) return;
  if (e.key === 'ArrowDown' && items.length) { e.preventDefault(); sel = (sel + 1) % items.length; renderSel(); }
  else if (e.key === 'ArrowUp' && items.length) { e.preventDefault(); sel = sel <= 0 ? items.length - 1 : sel - 1; renderSel(); }
  else if ((e.key === 'Tab' && items.length && !e.shiftKey && (sel >= 0 || !items[0].run)) || (e.key === 'Enter' && sel >= 0)) { e.preventDefault(); accept(items[Math.max(0, sel)]); }
  else if (e.key === 'Escape') { e.stopPropagation(); close(); }
  else if (e.key === 'Enter') close();
});
function renderSel() { box.querySelectorAll('.qa-item').forEach((li, i) => { li.classList.toggle('on', i === sel); if (i === sel) li.scrollIntoView({ block: 'nearest' }); }); }
box.addEventListener('mousedown', e => { if (e.target.tagName !== 'INPUT') e.preventDefault(); });
box.addEventListener('click', e => {
  e.stopPropagation();
  const li = e.target.closest('.qa-item'); if (li) return accept(items[+li.dataset.i]);
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.fix !== undefined) { const p = lastProbs[+b.dataset.fix]; if (p && p.fix !== null) setQuery(p.fix); return; }
  if (b.dataset.corpusfix) { $('#corpus').value = b.dataset.corpusfix; $('#corpus').dispatchEvent(new Event('change')); inp.focus(); update(); return; }
  if (b.dataset.add) return addCond(b.dataset.add);
  if (b.dataset.link !== undefined) { const nq = inp.value.replace(/\s+$/, '') + b.dataset.link.replace(/^ /, ' '); return setQuery(nq.replace(/ $/, ' ')); }
  if (b.dataset.open === 'builder') { close(); M().openBuilder(true); return; }
  if (b.dataset.open === 'help') { close(); $('#helpBtn').click(); }
});
$('#corpus').addEventListener('change', () => { if (open) update(); });
$('#searchForm').addEventListener('submit', () => close());
document.addEventListener('click', e => { if (open && !e.target.closest('.qwrap, #kbd')) close(); });

window.QAssist = { naturalize, parse, check: (q, c) => { const p = parse(q); return check(q, c, p.terms, p.problems); } };
})();

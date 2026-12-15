/* Morphology code parsers for OSHB (Hebrew/Aramaic) and CCAT (LXX Greek).
   Works both in the page and in the web worker (attaches to self.Morph). */
(function (root) {
  'use strict';

  const H_STEMS = {
    q: 'qal', N: 'niphal', p: 'piel', P: 'pual', h: 'hiphil', H: 'hophal', t: 'hithpael', o: 'polel',
    O: 'polal', r: 'hithpolel', m: 'poel', M: 'poal', k: 'palel', K: 'pulal', Q: 'qal passive',
    l: 'pilpel', L: 'polpal', f: 'hithpalpel', D: 'nithpael', j: 'pealal', i: 'pilel', u: 'hothpaal',
    c: 'tiphil', v: 'hishtaphel', w: 'nithpalel', y: 'nithpoel', z: 'hithpoel',
  };
  const A_STEMS = {
    q: 'peal', Q: 'peil', u: 'hithpeel', p: 'pael', P: 'ithpaal', M: 'hithpaal', a: 'aphel', h: 'haphel',
    s: 'saphel', e: 'shaphel', H: 'hophal', i: 'ithpeel', t: 'hishtaphel', v: 'ishtaphel', w: 'hithaphel',
    o: 'polel', z: 'ithpoel', r: 'hithpolel', f: 'hithpalpel', b: 'hephal', c: 'tiphel', m: 'poel',
    l: 'palpel', L: 'ithpalpel', O: 'ithpolel', G: 'ittaphal',
  };
  const V_FORMS = {
    p: 'perfect', q: 'weqatal', i: 'imperfect', w: 'wayyiqtol', h: 'cohortative', j: 'jussive',
    v: 'imperative', r: 'participle', s: 'passive participle', a: 'infinitive absolute', c: 'infinitive construct',
  };
  const POS = {
    A: 'adjective', C: 'conjunction', D: 'adverb', N: 'noun', P: 'pronoun', R: 'preposition', S: 'suffix',
    T: 'particle', V: 'verb',
  };
  const ADJ = { a: 'adjective', c: 'cardinal number', g: 'gentilic', o: 'ordinal number' };
  const NOUN = { c: 'common', g: 'gentilic', p: 'proper name', x: 'unknown' };
  const PRON = { d: 'demonstrative', f: 'indefinite', i: 'interrogative', p: 'personal', r: 'relative' };
  const PART = {
    a: 'affirmation', d: 'article', e: 'exhortation', i: 'interrogative', j: 'interjection',
    m: 'demonstrative', n: 'negative', o: 'object marker', r: 'relative',
  };
  const SUFF = { d: 'directional ה', h: 'paragogic ה', n: 'paragogic נ', p: 'pronominal' };
  const GEN = { m: 'masculine', f: 'feminine', b: 'both', c: 'common' };
  const NUM = { s: 'singular', p: 'plural', d: 'dual' };
  const STATE = { a: 'absolute', c: 'construct', d: 'determined' };

  function pgn(s, i, o) { // person gender number at s[i..]
    if (/[123]/.test(s[i] || '')) { o.person = s[i]; i++; }
    if (GEN[s[i]]) { o.gender = s[i]; i++; }
    if (NUM[s[i]]) { o.number = s[i]; i++; }
    return i;
  }

  function parseSeg(s, lang) {
    const o = { pos: s[0], code: s };
    let i = 1;
    switch (s[0]) {
      case 'V': {
        o.stem = s[1]; o.form = s[2]; i = 3;
        if ('rs'.includes(o.form)) { if (GEN[s[i]]) o.gender = s[i++]; if (NUM[s[i]]) o.number = s[i++]; if (STATE[s[i]]) o.state = s[i++]; }
        else if (!'ac'.includes(o.form)) i = pgn(s, i, o);
        break;
      }
      case 'N':
        o.type = s[1] || ''; i = 2;
        if (o.type !== 'p') { if (GEN[s[i]]) o.gender = s[i++]; if (NUM[s[i]]) o.number = s[i++]; if (STATE[s[i]]) o.state = s[i++]; }
        else { if (GEN[s[i]]) o.gender = s[i++]; if (NUM[s[i]]) o.number = s[i++]; }
        break;
      case 'A':
        o.type = s[1] || ''; i = 2;
        if (GEN[s[i]]) o.gender = s[i++]; if (NUM[s[i]]) o.number = s[i++]; if (STATE[s[i]]) o.state = s[i++];
        break;
      case 'P':
        o.type = s[1] || ''; i = pgn(s, 2, o); break;
      case 'S':
        o.type = s[1] || ''; i = pgn(s, 2, o); break;
      case 'R': case 'T':
        o.type = s[1] || ''; break;
    }
    o.lang = lang;
    return o;
  }

  const cacheH = new Map();
  /** Parse an OSHB morph code as stored by the build ('R/Ncfsa'; Aramaic prefixed 'A').
      Returns {lang, segs, head, prefixes, suffix} */
  function parseHeb(code) {
    let r = cacheH.get(code);
    if (r) return r;
    let lang = 'H', c = code;
    if (c[0] === 'A' && c.length > 1 && /[ACDNPRSTV]/.test(c[1])) { lang = 'A'; c = c.slice(1); }
    const segs = c.split('/').filter(Boolean).map(s => parseSeg(s, lang));
    let hi = segs.length - 1;
    while (hi > 0 && segs[hi].pos === 'S') hi--;
    // prefixes are segments before head (conj, prep, article, interrogative he, relative)
    const head = segs[hi] || { pos: '' };
    const prefixes = segs.slice(0, hi);
    const suffix = segs.slice(hi + 1);
    r = { lang, segs, head, prefixes, suffix };
    cacheH.set(code, r);
    return r;
  }

  function describeSeg(o) {
    const stems = o.lang === 'A' ? A_STEMS : H_STEMS;
    const p = [];
    switch (o.pos) {
      case 'V': p.push(stems[o.stem] || o.stem, V_FORMS[o.form] || o.form); break;
      case 'N': p.push(o.type === 'p' ? 'proper noun' : (o.type === 'g' ? 'gentilic noun' : 'noun')); break;
      case 'A': p.push(ADJ[o.type] || 'adjective'); break;
      case 'P': p.push((PRON[o.type] || '') + ' pronoun'); break;
      case 'S': p.push((SUFF[o.type] || '') + (o.type === 'p' ? ' suffix' : '')); break;
      case 'R': p.push(o.type === 'd' ? 'preposition + article' : 'preposition'); break;
      case 'T': p.push(PART[o.type] ? (PART[o.type] + (o.type === 'd' || o.type === 'r' || o.type === 'o' ? '' : ' particle')) : 'particle'); break;
      default: p.push(POS[o.pos] || o.pos);
    }
    const g = [];
    if (o.person) g.push(o.person);
    if (o.gender) g.push(o.gender);
    if (o.number) g.push(o.number);
    if (g.length) p.push(g.join(''));
    if (o.state) p.push(STATE[o.state]);
    return p.join(' ').trim();
  }

  function describeHeb(code) {
    const r = parseHeb(code);
    return (r.lang === 'A' ? 'Aramaic: ' : '') + r.segs.map(describeSeg).join(' + ');
  }

  /* ---------- LXX (CCAT) ---------- */
  const G_POS = {
    N: 'noun', V: 'verb', A: 'adjective', RA: 'article', RD: 'demonstrative pronoun', RI: 'interrogative/indefinite pronoun',
    RP: 'personal pronoun', RR: 'relative pronoun', RX: 'pronoun', C: 'conjunction', P: 'preposition', D: 'adverb',
    X: 'particle', I: 'interjection', M: 'numeral',
  };
  const G_TENSE = { P: 'present', I: 'imperfect', F: 'future', A: 'aorist', X: 'perfect', Y: 'pluperfect' };
  const G_VOICE = { A: 'active', M: 'middle', P: 'passive' };
  const G_MOOD = { I: 'indicative', D: 'imperative', S: 'subjunctive', O: 'optative', N: 'infinitive', P: 'participle' };
  const G_CASE = { N: 'nominative', G: 'genitive', D: 'dative', A: 'accusative', V: 'vocative' };
  const G_GEN = { M: 'masculine', F: 'feminine', N: 'neuter' };
  const G_NUM = { S: 'singular', P: 'plural', D: 'dual' };
  const cacheG = new Map();
  function parseGrk(code) {
    let r = cacheG.get(code);
    if (r) return r;
    const [p, rest = ''] = code.split('.');
    r = { pos: p, code };
    if (p === 'V' || p === 'VC') {
      r.pos = 'V';
      r.tense = rest[0]; r.voice = rest[1]; r.mood = rest[2];
      const tail = rest.slice(3);
      if (r.mood === 'P') { r.case = tail[0]; r.number = tail[1]; r.gender = tail[2]; }
      else if (r.mood !== 'N') { r.person = tail[0]; r.number = tail[1]; }
    } else if (rest) {
      if (/^[123]/.test(rest) && p === 'RP') { r.person = rest[0]; r.case = rest[1]; r.number = rest[2]; r.gender = rest[3]; }
      else { r.case = rest[0]; r.number = rest[1]; r.gender = rest[2]; if (rest[3]) r.degree = rest[3]; }
    }
    cacheG.set(code, r);
    return r;
  }
  function describeGrk(code) {
    const r = parseGrk(code);
    const p = [G_POS[r.pos] || r.pos];
    if (r.pos === 'V') p.push(G_TENSE[r.tense] || '', G_VOICE[r.voice] || '', G_MOOD[r.mood] || '');
    if (r.person) p.push(r.person + (r.number ? r.number.toLowerCase() : ''));
    if (r.case) p.push(G_CASE[r.case] || '');
    if (r.number && !r.person) p.push(G_NUM[r.number] || '');
    if (r.gender) p.push(G_GEN[r.gender] || '');
    if (r.degree) p.push({ C: 'comparative', S: 'superlative' }[r.degree] || '');
    return p.filter(Boolean).join(' ');
  }

  /* Vocabulary for the query language (value aliases -> codes) */
  const VOCAB = {
    heb: {
      pos: { verb: 'V', noun: 'N', adjective: 'A', adj: 'A', pronoun: 'P', preposition: 'R', prep: 'R', conjunction: 'C', conj: 'C', adverb: 'D', adv: 'D', particle: 'T', name: 'Np', proper: 'Np', number: 'Ac' },
      // A stem name can exist in both Hebrew and Aramaic (hophal, polel, hishtaphel...), so
      // values are '|'-separated lists of language+stem codes.
      stem: (() => {
        const t = {};
        const add = (name, code) => { t[name] = t[name] ? t[name] + '|' + code : code; };
        Object.entries(H_STEMS).forEach(([k, v]) => add(v.replace(' ', '-'), 'H' + k));
        Object.entries(A_STEMS).forEach(([k, v]) => add(v.replace(' ', '-'), 'A' + k));
        return Object.assign(t, { hitpael: 'Ht', hifil: 'Hh', hofal: 'HH|AH', nifal: 'HN' });
      })(),
      form: { perfect: 'p', qatal: 'p', weqatal: 'q', 'sequential-perfect': 'q', imperfect: 'i', yiqtol: 'i', wayyiqtol: 'w', 'sequential-imperfect': 'w', cohortative: 'h', jussive: 'j', imperative: 'v', participle: 'r', 'active-participle': 'r', 'passive-participle': 's', 'infinitive-absolute': 'a', 'inf-abs': 'a', 'infinitive-construct': 'c', 'inf-cs': 'c', infinitive: 'ac' },
      person: { 1: '1', 2: '2', 3: '3', first: '1', second: '2', third: '3' },
      gender: { m: 'm', masculine: 'm', f: 'f', feminine: 'f', c: 'c', common: 'c', b: 'b', both: 'b' },
      number: { s: 's', singular: 's', sg: 's', p: 'p', plural: 'p', pl: 'p', d: 'd', dual: 'd' },
      state: { a: 'a', absolute: 'a', c: 'c', construct: 'c', d: 'd', determined: 'd' },
      prefix: { and: 'C', conj: 'C', waw: 'C', the: 'Td', article: 'Td', prep: 'R', preposition: 'R', interrogative: 'Ti', relative: 'Tr', none: '-' },
      lang: { hebrew: 'H', aramaic: 'A', h: 'H', a: 'A' },
    },
    lxx: {
      pos: { noun: 'N', verb: 'V', adjective: 'A', adj: 'A', article: 'RA', pronoun: 'R', conjunction: 'C', conj: 'C', preposition: 'P', prep: 'P', adverb: 'D', adv: 'D', particle: 'X', interjection: 'I', numeral: 'M', name: 'N' },
      tense: { present: 'P', imperfect: 'I', future: 'F', aorist: 'A', perfect: 'X', pluperfect: 'Y' },
      voice: { active: 'A', middle: 'M', passive: 'P' },
      mood: { indicative: 'I', imperative: 'D', subjunctive: 'S', optative: 'O', infinitive: 'N', participle: 'P' },
      case: { nominative: 'N', nom: 'N', genitive: 'G', gen: 'G', dative: 'D', dat: 'D', accusative: 'A', acc: 'A', vocative: 'V', voc: 'V' },
      person: { 1: '1', 2: '2', 3: '3' },
      gender: { m: 'M', masculine: 'M', f: 'F', feminine: 'F', n: 'N', neuter: 'N' },
      number: { s: 'S', singular: 'S', sg: 'S', p: 'P', plural: 'P', pl: 'P', d: 'D', dual: 'D' },
    },
  };

  root.Morph = {
    parseHeb, describeHeb, describeSeg, parseGrk, describeGrk, VOCAB,
    H_STEMS, A_STEMS, V_FORMS, POS, GEN, NUM, STATE, PART, G_TENSE, G_VOICE, G_MOOD, G_CASE, G_POS,
  };
})(typeof self !== 'undefined' ? self : this);

/* Text normalization (for searching) and transliteration (for display).
   Shared by the page and the worker: attaches to self.Txt. */
(function (root) {
  'use strict';

  const FINALS = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
  const reAccents = /[֑-ֽ֯׀׃-׆׳״]/g;
  const reAllMarks = /[֑-ׇ]/g;
  const reNonHeb = /[^א-ת]/g;

  /** Hebrew: drop cantillation + meteg, keep vowels. '/' (morpheme marks) removed. */
  function hebPointed(s) {
    return s.normalize('NFD').replace(/\u05C7/g, '\u05B8').replace(/\u05BA/g, '\u05B9').replace(/\//g, '').replace(reAccents, '').replace(/[־\s׀]/g, '').replace(/[ךםןףץ]/g, c => FINALS[c]);
  }
  /** Hebrew consonants only, finals normalized */
  function hebCons(s) {
    return s.normalize('NFD').replace(reAllMarks, '').replace(reNonHeb, '').replace(/[ךםןףץ]/g, c => FINALS[c]);
  }
  function hebDisplay(s) { return s.replace(/\//g, ''); }
  function stripHebAccents(s) { return s.replace(reAccents, ''); }
  function stripHebAll(s) { return s.replace(reAllMarks, ''); }

  function greek(s) {
    return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/ς/g, 'σ').replace(/[^Ͱ-Ͽἀ-῿]/g, '');
  }
  function latin(s) {
    return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/æ/g, 'ae').replace(/œ/g, 'oe')
      .replace(/j/g, 'i').replace(/v/g, 'u').replace(/[^a-z]/g, '');
  }
  function english(s) {
    return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9']/g, '').replace(/^'+|'+$/g, '');
  }
  function syriac(s) {
    return s.replace(/[̀-ͯܰ-ܑ݊]/g, '').replace(/[^ܐ-ܯ]/g, '');
  }

  /** Split a verse string into [token, ...] keeping display tokens (words with punctuation). */
  function tokenize(s) { return s.split(/\s+/).filter(Boolean); }

  /* Normalizer per script for search keys; returns '' for pure punctuation */
  const NORM = { hebrew: hebCons, greek, latin, english, syriac };
  function normFor(script) { return NORM[script] || english; }

  /* ---------- Hebrew transliteration ---------- */
  const CONS = {
    'א': ['ʾ', "'"], 'ב': ['b', 'b'], 'ג': ['g', 'g'], 'ד': ['d', 'd'], 'ה': ['h', 'h'], 'ו': ['w', 'v'],
    'ז': ['z', 'z'], 'ח': ['ḥ', 'ch'], 'ט': ['ṭ', 't'], 'י': ['y', 'y'], 'כ': ['k', 'k'], 'ך': ['k', 'k'],
    'ל': ['l', 'l'], 'מ': ['m', 'm'], 'ם': ['m', 'm'], 'נ': ['n', 'n'], 'ן': ['n', 'n'], 'ס': ['s', 's'],
    'ע': ['ʿ', "'"], 'פ': ['p', 'p'], 'ף': ['p', 'p'], 'צ': ['ṣ', 'tz'], 'ץ': ['ṣ', 'tz'], 'ק': ['q', 'k'],
    'ר': ['r', 'r'], 'ש': ['š', 'sh'], 'ת': ['t', 't'],
  };
  const SPIRANT = { 'ב': ['ḇ', 'v'], 'ג': ['ḡ', 'g'], 'ד': ['ḏ', 'd'], 'כ': ['ḵ', 'kh'], 'ך': ['ḵ', 'kh'], 'פ': ['p̄', 'f'], 'ף': ['p̄', 'f'], 'ת': ['ṯ', 't'] };
  const V = { // vowel point -> [academic, simple, long?]
    'ְ': ['ə', 'e', 0], 'ֱ': ['ĕ', 'e', 0], 'ֲ': ['ă', 'a', 0], 'ֳ': ['ŏ', 'o', 0],
    'ִ': ['i', 'i', 0], 'ֵ': ['ē', 'e', 1], 'ֶ': ['e', 'e', 0], 'ַ': ['a', 'a', 0],
    'ָ': ['ā', 'a', 1], 'ֹ': ['ō', 'o', 1], 'ֺ': ['ō', 'o', 1], 'ֻ': ['u', 'u', 0], 'ׇ': ['o', 'o', 0],
  };
  const BGDKPT = 'בגדכךפףת';

  // Accents that sit on a fixed letter rather than on the stressed syllable (pre-/postpositive)
  const NON_STRESS = /[\u0592\u0599\u05A0\u05A9\u05AE]/;
  /** Letter clusters with their points. acc: carries a stress-marking accent; met: meteg/silluq. */
  function clusters(word) {
    const out = [];
    for (const ch of word.normalize('NFD')) {
      if (/[א-ת]/.test(ch)) out.push({ c: ch, m: '', acc: false, met: false });
      else if (!out.length) continue;
      else if (ch === '\u05BD') out[out.length - 1].met = true;
      else if (/[\u0591-\u05AF]/.test(ch)) { if (!NON_STRESS.test(ch)) out[out.length - 1].acc = true; }
      else if (/[ְ-ׇ]/.test(ch)) out[out.length - 1].m += ch;
    }
    return out;
  }
  /** Qal perfect / weqatal 3fs or 3cp (šāmərâ, šāmərû): the one common pattern where an unaccented
      qamets before shewa is long and the shewa vocal. */
  const LONG_QAMETS_MORPH = /(^|\/)A?Vq[pq]3[fc]/;

  /** morph: OSHB code of the word (optional); proclitic: the word is joined by maqqef to the next. */
  function translitHebWord(word, simple, morph, proclitic) {
    const k = simple ? 1 : 0;
    const bare = word.replace(/[\u0591-\u05C7\/]/g, '');
    if (bare === 'יהוה' || bare.endsWith('יהוה') && bare.length <= 6) {
      const pre = bare.length > 4 ? translitHebWord(word.replace(/\/?י[\u0591-\u05C7]*ה[\u0591-\u05C7]*ו[\u0591-\u05C7]*ה[\u0591-\u05C7]*$/, ''), simple) : '';
      return pre + (simple ? 'YHWH' : 'YHWH');
    }
    // the Targumim write the divine name יְיָ (דַּייָ, וַייָ…)
    if (/^[ודלבמכ]{0,2}יי$/.test(bare)) {
      const m = /^(.*?)י[\u0591-\u05C7]*י[\u0591-\u05C7]*$/.exec(word.replace(/\//g, ''));
      return (m && m[1] ? translitHebWord(m[1], simple) : '') + 'YHWH';
    }
    const cl = clusters(word.replace(/\//g, ''));
    // first letter of the stem, after prefixes that OSHB marks with '/' (וּ/בְ/...)
    const pre = word.lastIndexOf('/') >= 0 && !/\//.test(word.slice(word.lastIndexOf('/') + 1, word.lastIndexOf('/') + 2)) ? word.slice(0, word.search(/\/(?=[^/]*$)/)) : '';
    let stem0 = (pre.match(/[א-ת]/g) || []).length;
    // a '/' can also separate a suffix (רָחְבָּ/הּ): the stem starts after the last prefix, i.e. after
    // the morph's prefix segments
    let stemEnd = cl.length - 1;
    if (morph) {
      const segs = morph.split('/'); const np = segs.findIndex(x => /^A?[VNA]/.test(x)); const parts = word.split('/');
      const len = a => a.join('').replace(/[^א-ת]/g, '').length;
      if (np >= 0 && parts.length === segs.length) { stem0 = len(parts.slice(0, np)); stemEnd = len(parts.slice(0, np + 1)) - 1; } else stem0 = 0;
    }
    // last cluster that carries a full vowel (for qamets before maqqef: כָּל־ = kol)
    let lastV = -1; cl.forEach((x, j) => { if (/[\u05B4-\u05BB\u05C7]/.test(x.m)) lastV = j; });
    let s = '';
    let prevVowel = null; // last vowel char written (for shewa/matres)
    for (let i = 0; i < cl.length; i++) {
      const { c, m } = cl[i];
      const dag = m.includes('ּ');
      const vowel = [...m].find(x => V[x]);
      const next = cl[i + 1];
      const isLast = i === cl.length - 1;
      // matres lectionis
      if (c === 'ו' && m.includes('ֹ') && !vowel?.match(/[ְ-ָֻ]/) && i > 0 && !cl[i - 1].m.match(/[ְ-ׇֻ]/) ) {
        s += k ? 'o' : 'ô'; prevVowel = 'ô'; continue;
      }
      if (c === 'ו' && dag && !vowel && i > 0 && !cl[i - 1].m.match(/[ְ-ׇֻ]/)) {
        s += k ? 'u' : 'û'; prevVowel = 'û'; continue;
      }
      if (c === 'ו' && dag && !vowel && i === 0) { s += k ? 'u' : 'û'; prevVowel = 'û'; continue; }
      if (c === 'י' && !m && i > 0 && cl[i - 1].m.match(/[ִֵֶ]/) && !(next && next.m.match(/[ְ-ֻ]/) && false)) {
        const pv = cl[i - 1].m;
        if (!(next && !next.m && false)) {
          if (pv.includes('ִ')) { s = s.replace(/i$/, k ? 'i' : 'î'); prevVowel = 'î'; continue; }
          if (pv.includes('ֵ')) { s = s.replace(/ē$/, 'ê').replace(/e$/, 'e'); prevVowel = 'ê'; continue; }
          if (pv.includes('ֶ')) { s = s.replace(/e$/, k ? 'e' : 'ê'); prevVowel = 'ê'; continue; }
        }
      }
      if (c === 'ה' && isLast && !m.includes('ּ') && !vowel && i > 0) {
        // final he as mater: lengthen previous vowel mark (academic: â, ê, ô)
        if (!k) s = s.replace(/ā$/, 'â').replace(/ē$/, 'ê').replace(/e$/, 'ê').replace(/ō$/, 'ô');
        continue;
      }
      if (c === 'א' && !vowel && !dag && i > 0 && cl[i - 1].m.match(/[ִ-ֻ]/) && (!next || true)) {
        // quiescent aleph
        if (isLast || !m) { if (!k) s += 'ʾ'; continue; }
      }
      // consonant
      let cons;
      if (c === 'ש') cons = m.includes('ׂ') ? (k ? 's' : 'ś') : CONS[c][k];
      else if (BGDKPT.includes(c) && !dag && i > 0) cons = SPIRANT[c][k];
      else cons = CONS[c][k];
      if (simple && (c === 'א' || c === 'ע') && (i === 0 || isLast)) cons = '';
      // furtive patah
      if (isLast && m.includes('ַ') && 'חעה'.includes(c) && i > 0) { s += 'a' + cons; prevVowel = 'a'; continue; }
      const mappiq = c === 'ה' && dag && isLast;
      const gem = !mappiq && dag && i > 0 && prevVowel && !BGDKPT.includes(c) || (dag && i > 0 && prevVowel && BGDKPT.includes(c));
      s += gem ? cons + cons : cons;
      if (vowel) {
        if (vowel === 'ְ') {
          // vocal shewa: word-initial, after long vowel, under geminated consonant, or second of two shewas
          const prevShewa = i > 0 && cl[i - 1].m.includes('ְ');
          // a shewa after a stressed long vowel closes the syllable (לָ֑יְלָה laylâ); after meteg it is vocal
          const afterStress = i > 0 && cl[i - 1].acc && !cl[i - 1].met;
          const vocal = !isLast && (i === 0 || gem || prevShewa || (!afterStress && prevVowel && /[āēōîêôû]/.test(prevVowel) && i > 0 && !cl[i - 1].m.includes('ְ')));
          prevVowel = null;
          if (vocal) s += V[vowel][k];
        } else {
          let v = V[vowel][k];
          if (vowel === 'ָ' && qametsHatuf(cl, i, morph, proclitic, lastV, stem0, stemEnd)) v = 'o';
          s += v; prevVowel = v;
        }
      } else prevVowel = null;
      if (!vowel && cl[i].m.includes('ֹ') && c !== 'ו') { s += k ? 'o' : 'ō'; prevVowel = 'ō'; }
    }
    return s;
  }

  /** Is the qamets of cluster i a qamets hatuf (short o)? It is when it stands in a closed,
      unstressed syllable: no accent or meteg on it, and the next letter has a silent shewa
      (חָכְמָה ḥoḵmâ, קָדְשׁוֹ qoḏšô) or it is the last vowel of a word joined by maqqef (כָּל־ kol).
      Without the word's parsing we can't tell חָכְמָה from שָׁמְרָה, so we keep ā then. */
  function qametsHatuf(cl, i, morph, proclitic, lastV, stem0 = 0, stemEnd = cl.length - 1) {
    const x = cl[i], nx = cl[i + 1];
    if (x.acc || x.met) return false;
    if (proclitic && i === lastV && nx && !/[\u05B0-\u05BB\u05C7]/.test(nx.m) && !'אה'.includes(nx.c) && i + 1 === cl.length - 1) return true;
    if (!morph || !nx || i + 1 === cl.length - 1) return false;
    if (!nx.m.includes('ְ') || nx.m.includes('ּ') && !BGDKPT.includes(nx.c)) return false;
    const seg = morph.split('/').find(m => /^A?[VNA]/.test(m)) || '';
    // qal perfect 3fs/3cp (šāmərû) keeps a long ā; qal infinitives and imperatives are qoṭl (ʾăḵolḵā, šomrēnî)
    if (LONG_QAMETS_MORPH.test(seg)) return false;
    if (/^A?Vq[cv]/.test(seg)) return true;
    // elsewhere, qoṭl- bases (ḥoḵmâ, ʾoznê, hošlaḵ, qoḏšô) have the qamets on the stem's first letter and
    // another stem letter after the shewa; otherwise (yāḏəḵā, dəḇārəḵā, naḥălāṯəḵā) it is a long ā
    return i === stem0 && i + 1 < stemEnd;
  }

  /** morphs: optional OSHB code per word (same order as the words in text) */
  function translitHeb(text, simple, morphs) {
    const parts = text.split(/(\s+|־)/);
    let wi = 0;
    return parts.map((p, j) => {
      if (/[א-ת]/.test(p)) {
        const m = morphs ? morphs[wi] : null; wi++;
        return translitHebWord(p, simple, m, parts[j + 1] === '־');
      }
      return p === '־' ? '-' : p.replace(/[׃׀]/g, m => (m === '׃' ? '.' : '|'));
    }).join('');
  }

  /* ---------- Greek ---------- */
  const GR = { α: 'a', β: 'b', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'ē', θ: 'th', ι: 'i', κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'x', ο: 'o', π: 'p', ρ: 'r', σ: 's', ς: 's', τ: 't', υ: 'y', φ: 'ph', χ: 'ch', ψ: 'ps', ω: 'ō' };
  function translitGrkWord(w, simple) {
    const d = w.normalize('NFD');
    let out = '', rough = false, upperFirst = false;
    const base = [];
    for (const ch of d) {
      if (ch === '̔') { rough = true; continue; }
      if (ch === '\u0345') continue; // iota subscript (SBL omits)
      if (/[̀-ͯ]/.test(ch)) continue;
      base.push(ch);
    }
    if (base[0] && base[0] !== base[0].toLowerCase()) upperFirst = true;
    const b = base.map(c => c.toLowerCase());
    for (let i = 0; i < b.length; i++) {
      const c = b[i], n = b[i + 1];
      if (c === 'γ' && 'γκξχ'.includes(n || '-')) { out += 'n'; continue; }
      if (c === 'υ' && i > 0 && 'αεηο'.includes(b[i - 1])) { out += 'u'; continue; }
      if (c === 'ρ' && i === 0 && rough) { out += 'rh'; rough = false; continue; }
      out += GR[c] !== undefined ? GR[c] : c;
    }
    if (rough) out = 'h' + out;
    if (simple) out = out.replace(/ē/g, 'e').replace(/ō/g, 'o').replace(/y/g, 'u');
    if (upperFirst) out = out.charAt(0).toUpperCase() + out.slice(1);
    return out;
  }
  function translitGrk(text, simple) { return text.split(/(\s+)/).map(p => (/\S/.test(p) ? translitGrkWord(p, simple) : p)).join(''); }

  /* ---------- Syriac ---------- */
  const SY = { 'ܐ': 'ʾ', 'ܒ': 'b', 'ܓ': 'g', 'ܕ': 'd', 'ܗ': 'h', 'ܘ': 'w', 'ܙ': 'z', 'ܚ': 'ḥ', 'ܛ': 'ṭ', 'ܝ': 'y', 'ܟ': 'k', 'ܠ': 'l', 'ܡ': 'm', 'ܢ': 'n', 'ܣ': 's', 'ܥ': 'ʿ', 'ܦ': 'p', 'ܨ': 'ṣ', 'ܩ': 'q', 'ܪ': 'r', 'ܫ': 'š', 'ܬ': 't', 'ܖ': 'r', 'ܤ': 's' };
  const SYV = { 'ܰ': 'a', 'ܱ': 'a', 'ܲ': 'a', 'ܳ': 'ā', 'ܴ': 'ā', 'ܵ': 'ā', 'ܶ': 'e', 'ܷ': 'e', 'ܸ': 'ē', 'ܹ': 'ē', 'ܺ': 'i', 'ܻ': 'i', 'ܼ': 'i', 'ܽ': 'u', 'ܾ': 'u', 'ܿ': 'o' };
  const SY_SIMPLE = { 'ʾ': '', 'ʿ': "'", 'ḥ': 'h', 'ṭ': 't', 'ṣ': 'ts', 'š': 'sh', 'ā': 'a', 'ē': 'e' };
  function translitSyr(text, simple) {
    if (simple) return translitSyr(text).replace(/[ʾʿḥṭṣšāē]/g, c => SY_SIMPLE[c]);
    let out = '';
    for (const ch of text) {
      if (SY[ch]) out += SY[ch];
      else if (SYV[ch]) out += SYV[ch];
      else if (/[̀-ͯ݀-ܑ݊]/.test(ch)) continue;
      else if (ch === '܀' || ch === '܁' || ch === '܂') out += '.';
      else out += ch;
    }
    return out;
  }

  function translit(text, script, simple, morph) {
    if (script === 'hebrew') return translitHeb(text, simple, morph ? [morph] : null);
    if (script === 'greek') return translitGrk(text, simple);
    if (script === 'syriac') return translitSyr(text, simple);
    return text;
  }

  /* Latin-keyboard -> Hebrew input helper (for users without a Hebrew layout) */
  const KEYMAP = { a: 'א', b: 'ב', g: 'ג', d: 'ד', h: 'ה', w: 'ו', v: 'ו', z: 'ז', x: 'ח', j: 'ח', T: 'ט', y: 'י', k: 'כ', l: 'ל', m: 'מ', n: 'נ', s: 'ס', e: 'ע', '`': 'ע', p: 'פ', f: 'פ', c: 'צ', q: 'ק', r: 'ר', S: 'ש', $: 'ש', t: 'ת', '\'': 'א' };
  function latinToHebrew(s) { return [...s].map(c => KEYMAP[c] || c).join(''); }

  root.Txt = {
    hebPointed, hebCons, hebDisplay, stripHebAccents, stripHebAll, greek, latin, english, syriac, tokenize,
    normFor, translit, translitHeb, translitGrk, translitSyr, latinToHebrew, FINALS,
  };
})(typeof self !== 'undefined' ? self : this);

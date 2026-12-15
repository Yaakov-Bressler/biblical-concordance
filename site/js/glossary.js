/* Plain-language explanations of grammatical terms, used for tooltips and for simple mode.
   window.Gloss = { TERMS, short(term), long(term), explainHTML(description), pgn(code) } */
(function () {
  'use strict';
  // term -> [short hint shown in menus, longer explanation shown on hover]
  const TERMS = {
    // Hebrew stems (binyanim)
    'qal': ['simple action', 'Qal: the basic stem of a Hebrew verb, plain active meaning ("he broke").'],
    'niphal': ['passive / reflexive', 'Niphal: usually the passive or reflexive of the Qal ("it was broken", "he hid himself").'],
    'piel': ['intensive / causing a state', 'Piel: often intensive, or making something be in a state ("he smashed", "he made holy").'],
    'pual': ['passive of piel', 'Pual: the passive of the Piel ("it was smashed").'],
    'hiphil': ['causative', 'Hiphil: usually causative, making someone do or be something ("he made king", "he brought out").'],
    'hophal': ['passive causative', 'Hophal: the passive of the Hiphil ("he was made king", "he was brought out").'],
    'hithpael': ['reflexive / reciprocal', 'Hithpael: reflexive or reciprocal, acting on oneself or each other ("he consecrated himself").'],
    'polel': ['intensive (hollow verbs)', 'Polel: the Piel-type stem of hollow and doubled verbs.'],
    'polal': ['passive of polel', 'Polal: the passive of the Polel.'],
    'hithpolel': ['reflexive (hollow verbs)', 'Hithpolel: the Hithpael-type stem of hollow and doubled verbs.'],
    'pilpel': ['repeated action', 'Pilpel: a stem with a doubled root, often for repeated action.'],
    'qal-passive': ['old passive of qal', 'Qal passive: an old passive of the basic stem ("it was taken").'],
    'peal': ['Aramaic simple', 'Peal: the basic stem of an Aramaic verb (like Hebrew Qal).'],
    'peil': ['Aramaic passive', 'Peil: Aramaic passive of the Peal.'],
    'pael': ['Aramaic intensive', 'Pael: Aramaic intensive stem (like Hebrew Piel).'],
    'haphel': ['Aramaic causative', 'Haphel: Aramaic causative stem (like Hebrew Hiphil).'],
    'aphel': ['Aramaic causative', 'Aphel: Aramaic causative stem (like Hebrew Hiphil).'],
    'hithpeel': ['Aramaic passive/reflexive', 'Hithpeel: Aramaic passive or reflexive of the Peal.'],
    'hithpaal': ['Aramaic reflexive', 'Hithpaal: Aramaic reflexive of the Pael.'],
    'shaphel': ['Aramaic causative', 'Shaphel: a rare Aramaic causative stem.'],
    // Hebrew verb forms
    'perfect': ['completed action (qatal)', 'Perfect (qatal): usually a completed action, translated with a past tense ("he said").'],
    'qatal': ['completed action', 'Qatal (perfect): usually a completed action ("he said").'],
    'imperfect': ['ongoing / future (yiqtol)', 'Imperfect (yiqtol): usually future, ongoing or repeated action ("he will say", "he used to say").'],
    'yiqtol': ['ongoing / future', 'Yiqtol (imperfect): future, ongoing or repeated action.'],
    'wayyiqtol': ['story past: "and he did…"', 'Wayyiqtol: the main past-tense form of biblical narrative, with "and" attached ("and he said").'],
    'weqatal': ['"and he will do…"', 'Weqatal: "and" + perfect, usually continuing a future or command ("and you shall say").'],
    'cohortative': ['"let me / let us…"', 'Cohortative: a first-person wish or resolve ("let me go", "let us make").'],
    'jussive': ['"let him / may he…"', 'Jussive: a third-person wish or mild command ("let there be light", "may he bless").'],
    'imperative': ['command', 'Imperative: a direct command ("go!", "listen!").'],
    'participle': ['"-ing" / one who does', 'Participle: a verbal adjective or noun ("going", "the one who keeps").'],
    'passive-participle': ['"-ed" / one who is', 'Passive participle: "blessed", "written".'],
    'infinitive': ['"to do…"', 'Infinitive: the verb as a noun ("to go", "going").'],
    'infinitive construct': ['"to do… / when doing…"', 'Infinitive construct: "to go", "when he went"; often after a preposition.'],
    'infinitive-construct': ['"to do… / when doing…"', 'Infinitive construct: "to go", "when he went"; often after a preposition.'],
    'infinitive absolute': ['emphasis: "surely…"', 'Infinitive absolute: often adds emphasis ("you shall surely die") or acts as a command.'],
    'infinitive-absolute': ['emphasis: "surely…"', 'Infinitive absolute: often adds emphasis ("you shall surely die") or acts as a command.'],
    // nouns
    'absolute': ['ordinary form', 'Absolute state: the ordinary dictionary form of a noun.'],
    'construct': ['"…of"', 'Construct state: the noun is bound to the next word, translated with "of" ("the word of the LORD").'],
    'determined': ['"the…" (Aramaic)', 'Determined (emphatic) state: Aramaic "the…".'],
    'pronominal suffix': ['"my, his, their…"', 'Pronominal suffix: a pronoun attached to the end ("his", "me", "their").'],
    'suffix': ['ending', 'Suffix: something attached to the end of the word (a pronoun, a direction "-ward", or a lengthening).'],
    'directional': ['"toward…"', 'Directional he: an ending meaning "toward" ("eastward").'],
    'paragogic': ['extra ending', 'Paragogic letter: an extra ending, usually for emphasis or sound.'],
    'lemma': ['dictionary form', 'Lemma: the dictionary headword that all forms of a word share.'],
    'root': ['word family', 'Root: the core consonants (usually three) that a family of related words is built on.'],
    'gloss': ['short meaning', 'Gloss: a short English meaning.'],
    'ketiv': ['as written', 'Ketiv: the word as written in the manuscript.'],
    'qere': ['as read', 'Qere: the word as the Masoretes tell you to read it aloud.'],
    'hapax': ['occurs once', 'Hapax legomenon: a word that occurs only once in the Bible.'],
    // Greek
    'aorist': ['simple past / whole action', 'Aorist: views the action as a whole; usually a simple past ("he said").'],
    'present': ['ongoing action', 'Present: ongoing or repeated action ("he says / is saying").'],
    'future': ['will do', 'Future: "he will say".'],
    'pluperfect': ['had done', 'Pluperfect: "he had said".'],
    'active': ['subject acts', 'Active voice: the subject does the action.'],
    'middle': ['for/on oneself', 'Middle voice: the subject acts on or for itself.'],
    'passive': ['subject receives', 'Passive voice: the action is done to the subject.'],
    'indicative': ['statement', 'Indicative: a plain statement or question of fact.'],
    'subjunctive': ['"might / should"', 'Subjunctive: possibility, purpose or wish ("that he might…").'],
    'optative': ['"may it…"', 'Optative: a wish ("may it be!").'],
    'nominative': ['subject', 'Nominative case: the subject of the sentence.'],
    'genitive': ['"of…"', 'Genitive case: usually "of" (possession, source).'],
    'dative': ['"to / for / with…"', 'Dative case: usually "to", "for" or "with".'],
    'accusative': ['object', 'Accusative case: the direct object.'],
    'vocative': ['addressing someone', 'Vocative case: calling someone ("O Lord!").'],
  };
  const PRON = { '1cs': 'I / me', '1cp': 'we / us', '2ms': 'you (m. sg.)', '2fs': 'you (f. sg.)', '2mp': 'you (m. pl.)', '2fp': 'you (f. pl.)', '3ms': 'he / him', '3fs': 'she / her', '3mp': 'they (m.)', '3fp': 'they (f.)', '3cp': 'they', '2cp': 'you (pl.)', '1s': 'I', '1p': 'we', '2s': 'you (sg.)', '2p': 'you (pl.)', '3s': 'he / she / it', '3p': 'they' };
  const P = { 1: '1st person', 2: '2nd person', 3: '3rd person' }, G = { m: 'masculine', f: 'feminine', c: 'common', b: 'both' }, N = { s: 'singular', p: 'plural', d: 'dual' };
  function pgn(code) {
    const m = /^([123])?([mfcb])?([spd])$/.exec(code);
    if (!m) return '';
    const parts = [P[m[1]], G[m[2]], N[m[3]]].filter(Boolean).join(' ');
    return PRON[code] ? `${parts}: "${PRON[code]}"` : parts;
  }
  const NOUNPGN = { ms: 'masculine singular', fs: 'feminine singular', mp: 'masculine plural', fp: 'feminine plural', md: 'masculine dual', fd: 'feminine dual', cs: 'common singular', cp: 'common plural' };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const keys = Object.keys(TERMS).sort((a, b) => b.length - a.length).map(k => k.replace(/[-]/g, '[- ]'));
  const RE = new RegExp(`\\b(${keys.join('|')}|[123][mfc][spd]|[mfc][spd]|[123][sp])\\b`, 'gi');
  /** Wrap known terms of a parsing description in <abbr> with an explanation. */
  function explainHTML(text) {
    if (!text) return '';
    let out = '', last = 0;
    String(text).replace(RE, (m, _g, off) => {
      out += esc(text.slice(last, off));
      const k = m.toLowerCase();
      const t = TERMS[k] || TERMS[k.replace(/ /g, '-')];
      const title = t ? t[1] : (pgn(k) || NOUNPGN[k] || '');
      out += title ? `<abbr class="term" title="${esc(title)}">${esc(m)}</abbr>` : esc(m);
      last = off + m.length;
      return m;
    });
    return out + esc(text.slice(last));
  }
  const short = t => (TERMS[String(t).toLowerCase()] || [])[0] || '';
  const long = t => (TERMS[String(t).toLowerCase()] || [])[1] || '';
  window.Gloss = { TERMS, short, long, explainHTML, pgn };
})();

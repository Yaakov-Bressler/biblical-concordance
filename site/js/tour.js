/* Guided tour: spotlights each part of the app, runs live examples, explains what to do.
   Uses window.Mikra (exposed by app.js). Start with Tour.start() or Tour.start('witnesses'). */
'use strict';
(() => {
const $ = s => document.querySelector(s);
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 15000) { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await wait(120); } return false; }
const M = () => window.Mikra;
const searchDone = () => /hits|No results/.test(($('#status') || {}).textContent || '') || !!document.querySelector('#resultsBody .err, #resultsBody .empty');
async function search(c, q) { $('#status').textContent = ''; M().runSearch(c, q); await until(searchDone, 30000); await wait(300); }
async function rtab(t) { M().setReaderTab(t); await wait(600); }

const CHAPTERS = [
  { id: 'basics', title: 'Searching basics' },
  { id: 'grammar', title: 'Grammatical searches' },
  { id: 'results', title: 'Working with results' },
  { id: 'reader', title: 'Reading in parallel' },
  { id: 'witnesses', title: 'Comparing textual witnesses' },
  { id: 'lexicon', title: 'Lexicon & every use of a word' },
  { id: 'more', title: 'Cross-references, tools & settings' },
];

const STEPS = [
  { ch: 'basics', title: 'Welcome to Mikra', body: `This tour shows you how to do everything in the concordance, with live examples. Use <b>Next</b> / <b>Back</b> (or the ← → keys), jump to any topic from the menu below, or press <b>Esc</b> to leave. You can reopen it any time from the <b>Tour</b> button.<br><br>The tour shows the <b>Advanced</b> screen so you can see every tool; when it ends you go back to the mode you were in. The <b>Simple / Advanced</b> switch at the top right changes it any time.` },
  { ch: 'basics', el: '#corpus', title: '1. Choose what to search', body: `Pick the text: the <b>Hebrew Bible</b> (fully tagged), the <b>Septuagint</b> (tagged Greek), or the Targum, Peshitta, Vulgate, MAM, Samaritan Pentateuch, Dead Sea Scrolls or an English version (word and phrase search).` },
  { ch: 'basics', el: '.qwrap', title: '2. Type a search', body: `You can type plain English (<code>love</code>), a verse (<code>Psalm 23</code>) or Hebrew. Type a Hebrew word by its consonants (<code>ברא</code>) and vowels and accents are ignored. Type it with vowels (<code>בָּרָא</code>) to match only that vocalization. Use <code>*</code> and <code>?</code> as wildcards. No Hebrew keyboard? Click <b>⌨</b> for an on-screen one.` },
  { ch: 'basics', el: '#scope', title: '3. Limit the range', body: `Search the whole Bible, a section (Torah, Prophets, Writings, Megillot, Late Biblical Hebrew…), one book, or choose <b>Custom range…</b> and type e.g. <code>Gen-Deut, Ps</code>.` },
  { ch: 'basics', el: '#status', title: '4. Run it', before: () => search('heb', 'root:ברא'), body: `I just searched <code>root:ברא</code>. The count shows hits and verses. The first search loads the Hebrew text (a few seconds); after that every search takes milliseconds.` },
  { ch: 'basics', el: '#resultsBody', title: '5. The concordance (KWIC)', body: `Each line is one hit with its context, keyword centered and parsed underneath. <b>Click a line</b> to open that verse in the reader on the right. Press <b>j</b> / <b>k</b> to step through hits.` },

  { ch: 'grammar', el: '.qwrap', title: 'Search by grammar', before: () => search('heb', '[root:קדש stem:hiphil]'), body: `Put conditions for one word inside brackets: <code>[root:קדש stem:hiphil]</code> found every Hiphil of קדש. Fields include <code>lemma:</code> <code>root:</code> <code>gloss:</code> <code>pos:</code> <code>stem:</code> <code>form:</code> (perfect, wayyiqtol, imperative…) <code>person:</code> <code>gender:</code> <code>number:</code> <code>state:</code> <code>prefix:</code> <code>suffix:</code> <code>lang:</code> <code>freq:</code>.` },
  { ch: 'grammar', el: '#builderBtn', title: 'Not sure of the syntax? Use the Builder', body: `The <b>Builder</b> lets you pick everything from menus. Next I'll open it.` },
  { ch: 'grammar', el: '#builder', before: async () => { M().openBuilder(true); await wait(300); }, title: 'Construct search', body: `Each box is one word. Fill in only what matters, e.g. Stem = piel, Verb form = imperative. <b>+ Add word</b> adds another word; between boxes choose <i>next word</i>, <i>within N words</i>, or <i>anywhere in the verse</i>. The query appears below; press <b>Search</b>. <b>Exclude</b> turns a field into NOT.` },
  { ch: 'grammar', el: '.qwrap', before: async () => { M().openBuilder(false); await search('heb', 'lemma:דבר ~3 lemma:יהוה'); }, title: 'Phrases and proximity', body: `<code>A B</code> = A followed by B. <code>A ~3 B</code> = B within 3 words after A (here: “word … of the LORD”). <code>A &amp; B</code> = both anywhere in the verse. <code>!</code> negates a condition, <code>|</code> means OR: <code>stem:piel|pual</code>.` },
  { ch: 'grammar', el: '#corpus', before: () => search('lxx', '[lemma:λόγος case:genitive]'), title: 'Greek works the same way', body: `In the Septuagint use <code>lemma:</code>, <code>tense:</code>, <code>voice:</code>, <code>mood:</code>, <code>case:</code>, <code>person:</code>, <code>gender:</code>, <code>number:</code>. Accents are ignored. Here: λόγος in the genitive.` },

  { ch: 'results', el: '#sortSel', before: () => search('heb', '[pos:verb form:wayyiqtol pgn:3ms] lemma:אלהים'), title: 'Sort the concordance', body: `Sort hits in biblical order, by keyword form, lemma, parsing, or by the preceding/following word, which is handy for spotting formulas and collocations.` },
  { ch: 'results', el: '[data-tab="verses"]', before: async () => { M().setResultsTab('verses'); await wait(800); }, title: 'Verses view', body: `Shows each hit verse in full with the keyword highlighted and a translation underneath. Choose which translation in ⚙ settings.` },
  { ch: 'results', el: '#resultsBody', before: async () => { M().setResultsTab('analysis'); await wait(1200); }, title: 'Analysis', body: `Hit distribution by book (tick <i>per 10,000 words</i> to normalize), the forms, lemmas and parsings found, and for verbs a <b>stem × form table</b>: click a cell to narrow your search. Scroll down for <b>Collocates</b> (words that cluster near your hits) and <b>Translation equivalents</b> (how the LXX, Targum, Peshitta or Vulgate render them). Click any row to search for it.` },
  { ch: 'results', el: '#exportBtn', before: async () => { M().setResultsTab('kwic'); await wait(500); }, title: 'Export', body: `Download all hits as a CSV file (reference, hit, lemma, parsing, verse) to open in Excel or Sheets.` },
  { ch: 'results', el: '#histBtn', title: 'History and saved searches', body: `Every search is remembered here. Click <b>★ Save current search</b> to keep it. The address bar always holds your search and passage, so you can bookmark or share a link.` },

  { ch: 'reader', el: '#readerBody', before: async () => { M().gotoRef('Gen', 1, 1); await rtab('parallel'); }, title: 'The parallel reader', body: `The chapter in several texts side by side, aligned by Hebrew verse numbers. Where a version numbers differently, its own reference is shown in small print. Click a verse number to select it.` },
  { ch: 'reader', el: '#colsBtn', title: 'Choose your texts', body: `Pick any combination: MT, MAM, Targum Onkelos/Jonathan, Pseudo-Jonathan, LXX, Peshitta, Vulgate, Samaritan Pentateuch, Dead Sea Scrolls, JPS 1917, WEB, Douay-Rheims, Targum translations. Presets give common layouts.` },
  { ch: 'reader', el: '#gotoForm', title: 'Go anywhere', body: `Type a reference (<code>Isa 53:5</code>, <code>ps 23</code>, <code>1 Sam 3</code>) and press Enter. ◀ ▶ (or the <b>[</b> <b>]</b> keys) move by chapter.` },
  { ch: 'reader', el: '#details', before: async () => { await wait(300); const w = document.querySelector('#readerBody .w'); if (w) w.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); await wait(600); }, title: 'Instant Details', body: `Hover any Hebrew or Greek word: this bar shows its transliteration, full parsing, lemma with gloss and Strong's number, root, prefixes, and ketiv/qere. <b>Click</b> the word to open its lexicon entry.` },
  { ch: 'reader', el: '#ilin', title: 'Interlinear', body: `Tick <b>interlinear</b> to put a gloss and parsing under every Hebrew and Greek word.` },

  { ch: 'witnesses', el: '#readerBody', before: async () => { M().gotoRef('Isa', 40, 3); await rtab('witness'); await wait(800); }, title: 'Compare textual witnesses', body: `The <b>Witnesses</b> tab lines up Isaiah 40:3 in the MT, MAM, and every Dead Sea Scroll that preserves it (for the Torah, also the Samaritan Pentateuch), compared word by word on the consonants. Colors: <span class="d-chg">different word</span> <span class="d-add">plus</span> <span class="d-del">minus</span> <span class="d-orth">spelling only</span>; text in [ ] is reconstructed. Ketiv/qere, the WLC notes, MAM notes, the LXX, Targum, Peshitta and Vulgate follow below.` },
  { ch: 'witnesses', el: '#readerBody', before: () => rtab('tools'), title: 'Variant finder', body: `In <b>Passage tools</b>, the Variant finder lists every verse in a chapter or a whole book where the Samaritan Pentateuch, the scrolls, or MAM's pointing differ from the MT. Click a reference to open it in the Witnesses view.` },

  { ch: 'lexicon', el: '#readerBody', before: async () => { M().openLemma('heb', '1254a'); await wait(1500); }, title: 'Every use of a word', body: `Clicking a word opens this panel: dictionary form, transliteration, gloss, Strong's, the <b>root</b> and its word family, <b>all forms</b> with counts (click one to search it), the distribution across books, and the full <b>Brown–Driver–Briggs</b> entry below.` },
  { ch: 'lexicon', el: '#readerBody', title: 'Show all occurrences / translations', body: `<b>Show all occurrences</b> puts every use in the concordance on the left. Then the Analysis tab groups them by form and stem. <b>How the versions translate it</b> lists the words the LXX, Targum, Peshitta and Vulgate use in the same verses, with counts.` },

  { ch: 'lexicon', el: '#lexicaBtn', title: 'Lexica: six languages', body: `<b>Lexica</b> (or the <kbd>d</kbd> key) opens dictionaries for Biblical Hebrew (BDB), Biblical Aramaic, Greek (Dodson, Abbott-Smith, Liddell–Scott–Jones), Latin (Lewis &amp; Short with a full form analyser), Targumic Aramaic (Jastrow) and Syriac (SEDRA, ETCBC). Type a word in any form, or an English meaning, or browse letter by letter. The <b>Paradigms</b> tab has reference tables plus every form actually attested in the Bible, and <b>Transliterate</b> converts Hebrew, Aramaic, Greek and Syriac to Latin letters (academic or simple) and back.` },
  { ch: 'lexicon', el: '#readerBody', before: async () => { M().gotoRef('Gen', 1, 1); await rtab('parallel'); }, title: 'Click any word in any version', body: `In the parallel reader every word of the Targum, Peshitta and Vulgate is clickable too: a small card shows its dictionary form, meaning and parsing, with buttons to search for it or open the full entry. Tick <b>interlinear</b> to see a gloss under every word.` },
  { ch: 'more', el: '#readerBody', before: async () => { M().gotoRef('Gen', 1, 1); await rtab('xref'); }, title: 'Cross-references', body: `Cross-references for the selected verse (OpenBible.info, ranked by votes) with their text, plus <b>verses sharing rare Hebrew words</b>, a quick way to find allusions and parallels.` },
  { ch: 'more', el: '#readerBody', before: () => rtab('tools'), title: 'Vocabulary lists', body: `Also in Passage tools: list every lemma in a range of chapters with its frequency there and in the whole Bible. Set a maximum frequency to see only the rarer words.` },
  { ch: 'more', el: '#settingsBtn', title: 'Display settings', body: `⚙ controls <b>transliteration</b> (under or instead of the text; academic or simple), cantillation and vowels on/off, Hebrew size, interlinear, parsing labels, context width, the translation shown under verses, and light / sepia / dark themes.` },
  { ch: 'more', el: '#helpBtn', title: 'Help and shortcuts', body: `<b>?</b> opens the full search-syntax reference and the list of sources and licenses. Shortcuts: <kbd>/</kbd> search · <kbd>j</kbd>/<kbd>k</kbd> next/prev hit · <kbd>[</kbd>/<kbd>]</kbd> chapter · <kbd>b</kbd> builder · <kbd>d</kbd> Lexica · <kbd>p</kbd> <kbd>w</kbd> <kbd>l</kbd> <kbd>x</kbd> <kbd>t</kbd> reader tabs. The site also works offline for texts you've opened, and can be installed as an app from your browser menu.` },
  { ch: 'more', title: "You're ready", body: `That's everything. Try the example searches on the start page, or reopen this tour from the <b>Tour</b> button at the top whenever you need it.` },
];

let i = 0, box, spot, running = false, token = 0;
function ensureDom() {
  if (box) return;
  spot = document.createElement('div'); spot.id = 'tourSpot';
  box = document.createElement('div'); box.id = 'tourBox'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-live', 'polite');
  document.body.append(spot, box);
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-t]'); if (!b) return;
    const a = b.dataset.t;
    if (a === 'next') go(i + 1); else if (a === 'back') go(i - 1); else if (a === 'end') end();
    else if (a.startsWith('ch:')) go(STEPS.findIndex(s => s.ch === a.slice(3)));
  });
  document.addEventListener('keydown', e => {
    if (!running) return;
    if (e.key === 'Escape') { e.stopPropagation(); end(); }
    else if (e.key === 'ArrowRight' && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); go(i + 1); }
    else if (e.key === 'ArrowLeft' && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); go(i - 1); }
  }, true);
  window.addEventListener('resize', () => running && place());
}
function place() {
  const s = STEPS[i];
  const el = s.el && document.querySelector(s.el);
  if (el && window.Mikra && Mikra.reveal) Mikra.reveal(el);
  const r = el && el.offsetParent !== null ? el.getBoundingClientRect() : null;
  if (r && r.width) {
    const pad = 6;
    Object.assign(spot.style, { display: 'block', left: (r.left - pad) + 'px', top: (r.top - pad) + 'px', width: (r.width + 2 * pad) + 'px', height: (r.height + 2 * pad) + 'px' });
  } else Object.assign(spot.style, { display: 'block', left: '50%', top: '40%', width: '0px', height: '0px' });
  const bw = Math.min(420, window.innerWidth - 24);
  box.style.width = bw + 'px';
  const bh = box.offsetHeight;
  let left, top;
  if (!r || !r.width) { left = (window.innerWidth - bw) / 2; top = Math.max(20, (window.innerHeight - bh) / 2); }
  else {
    const big = r.height > window.innerHeight * 0.5 || r.width > window.innerWidth * 0.6;
    if (big) { left = r.left + Math.max(10, (r.width - bw) / 2); top = r.top + 40; }
    else if (r.bottom + bh + 16 < window.innerHeight) { top = r.bottom + 14; left = r.left; }
    else if (r.top - bh - 16 > 0) { top = r.top - bh - 14; left = r.left; }
    else { top = Math.max(12, (window.innerHeight - bh) / 2); left = r.right + 14 + bw < window.innerWidth ? r.right + 14 : r.left - bw - 14; }
  }
  box.style.left = Math.max(12, Math.min(window.innerWidth - bw - 12, left)) + 'px';
  box.style.top = Math.max(12, Math.min(window.innerHeight - bh - 12, top)) + 'px';
}
function render(loading) {
  const s = STEPS[i];
  const chIdx = CHAPTERS.findIndex(c => c.id === s.ch);
  const inCh = STEPS.filter(x => x.ch === s.ch), pos = inCh.indexOf(s) + 1;
  box.innerHTML = `<div class="tour-ch">${CHAPTERS[chIdx].title} <span class="muted">· ${pos}/${inCh.length}</span></div>
    <h3>${s.title}</h3><div class="tour-body">${loading ? '<span class="spinner"></span> setting up the example…' : s.body}</div>
    <div class="tour-nav"><button data-t="end" class="link">End tour</button><span class="spacer"></span>
      ${i > 0 ? '<button data-t="back">Back</button>' : ''}${i < STEPS.length - 1 ? '<button data-t="next" class="primary">Next</button>' : '<button data-t="end" class="primary">Finish</button>'}</div>
    <div class="tour-chs">${CHAPTERS.map((c, k) => `<button data-t="ch:${c.id}" class="${k === chIdx ? 'on' : ''}" title="${c.title}">${k + 1}. ${c.title}</button>`).join('')}</div>`;
  place();
}
async function go(n) {
  if (n < 0 || n >= STEPS.length) return;
  i = n; const my = ++token;
  const s = STEPS[i];
  if (s.before) { render(true); try { await s.before(); } catch (e) { /* keep going */ } if (my !== token) return; }
  render(false);
  const el = s.el && document.querySelector(s.el);
  if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
  place();
}
function start(chapter) {
  if (!window.Mikra) return;
  ensureDom();
  if (!running && Mikra.getMode && Mikra.getMode() === 'simple') { restoreMode = 'simple'; Mikra.setMode('advanced'); }
  running = true; document.body.classList.add('touring');
  localStorage.setItem('mikra.toured', '1');
  go(chapter ? Math.max(0, STEPS.findIndex(s => s.ch === chapter)) : 0);
}
let restoreMode = null;
function end() { if (restoreMode) { Mikra.setMode(restoreMode); restoreMode = null; } running = false; token++; document.body.classList.remove('touring'); if (spot) spot.style.display = 'none'; if (box) box.innerHTML = ''; }
window.Tour = { start, end, CHAPTERS };
})();

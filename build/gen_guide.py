import html, urllib.parse
def T(c, q, label=None, s=None):
    p = {'c': c, 'q': q}
    if s: p['s'] = s
    href = 'index.html#' + urllib.parse.urlencode(p, quote_via=urllib.parse.quote)
    return f'<a class="try" href="{html.escape(href)}">Try it: <code>{html.escape(label or q)}</code></a>'
def R(ref, t=None, l=None):
    p = {'r': ref}
    if t: p['t'] = t
    if l: p['l'] = l
    return 'index.html#' + urllib.parse.urlencode(p, quote_via=urllib.parse.quote)
def SHOW(ch): return f'<a class="show" href="index.html?tour={ch}">▶ Show me in the tour</a>'

sections = []
def sec(id, title, body): sections.append((id, title, body))

sec('start', 'Getting started', f'''
<p>Mikra is a concordance of the Hebrew Bible with the ancient versions and the textual witnesses beside it. It runs completely in your browser: the first search in a text downloads that text once (about 1–3&nbsp;MB), after which searches take milliseconds and work offline.</p>
<p>The screen has three parts:</p>
<ol class="steps">
<li><b>The search bar</b> at the top: the text to search, the query box, the range of books, and the <b>Builder</b>, <b>☰ history</b>, <b>⚙ settings</b> and <b>? help</b> buttons.</li>
<li><b>The results pane</b> on the left: <i>Concordance</i> (keyword in context), <i>Verses</i> and <i>Analysis</i>.</li>
<li><b>The reader</b> on the right: <i>Parallel</i>, <i>Witnesses</i>, <i>Lexicon</i>, <i>Cross-refs</i> and <i>Passage tools</i> for the verse you are on. Drag the bar between the panes to resize them.</li>
</ol>
<p>The strip at the very bottom is <b>Instant Details</b>: hover over any Hebrew or Greek word and its lemma, gloss and full parsing appear there.</p>
<p>Every search and every verse you open is kept in the address bar, so you can bookmark a search or send a link to it.</p>
{SHOW('basics')}''')

sec('modes', 'Simple and Advanced modes', f'''
<p>The switch at the top right changes how much of the program you see. Nothing is lost when you switch; your searches and settings stay.</p>
<ol class="steps">
<li><b>Simple</b> (the default) is for anyone. Type what you are looking for in plain words and the program works out what you mean:
  <ul>
  <li>an English word or phrase (<code>shepherd</code>, <code>love thy neighbour</code>) searches an English Bible (KJV unless you pick another), with a link to the Hebrew words behind it;</li>
  <li>a verse or chapter (<code>Psalm 23</code>, <code>Gen 1:1</code>, <code>isa 53:5</code>) opens it;</li>
  <li>a Hebrew word (<code>שלום</code>) finds every form of it, with prefixes and suffixes; Greek letters search the Septuagint.</li>
  </ul></li>
<li>In Simple mode each Hebrew hit shows its English meaning, the reader shows the Hebrew beside the KJV, and the tabs are called <b>Results</b>, <b>Read</b>, <b>Word study</b> and <b>Related verses</b>. Tick <b>pronunciation</b> or <b>word-by-word English</b> above the chapter for extra help.</li>
<li><b>Advanced</b> adds everything else: the Builder, grammatical search syntax, ranges, sorting, Analysis, export, history, Witnesses and Passage tools, and every ancient version in the text menu.</li>
<li>In both modes, any grammar term with a dotted underline (qal, wayyiqtol, construct, aorist…) explains itself when you hover over it.</li>
</ol>
<p>{T('kjv','shepherd')} <a class="try" href="{html.escape(R('Ps.23.1'))}">Try it: Psalm 23</a></p>''')

sec('search', 'Your first search', f'''
<ol class="steps">
<li>Pick the text in the first drop-down. <b>Masoretic Text</b> is the default; the others are the Septuagint, MAM, the Targumim, Peshitta, Vulgate, Samaritan Pentateuch, Dead Sea Scrolls and the English versions.</li>
<li>Type a word in the search box. In Simple mode you can type plain English or a verse reference too (see above). In Hebrew, consonants are enough: <code>ברא</code> finds every vocalization of ברא. If you have no Hebrew keyboard, click <b>⌨</b> at the right edge of the box for an on-screen one.</li>
<li>Optionally pick a range in the second drop-down: Whole Bible, Torah, Prophets, Writings, Poetry, Five Megillot, Late Biblical Hebrew, one book, or <b>Custom…</b> for something like <code>Gen-Deut, Ps, Isa</code>.</li>
<li>Press <kbd>Enter</kbd> or click <b>Search</b>. The hit count and timing appear above the results.</li>
<li>Click any result line. The reader jumps to that verse with the hit highlighted.</li>
</ol>
<p>{T('heb','ברא')} {T('heb','ברא','ברא in the Torah','Torah')}</p>
<div class="tip"><b>Prefixes:</b> a plain word matches the whole written word, so <code>ארץ</code> does not find <code>הארץ</code>. Use a wildcard (<code>*ארץ</code>) or, better, a lemma search (<code>lemma:ארץ</code>), which finds every form with any prefix or suffix.</div>''')

sec('syntax', 'Words, phrases and combinations', f'''
<p>Combine these freely:</p>
<table class="t">
<tr><th>Type</th><th>Finds</th></tr>
<tr><td><code>בָּרָא</code></td><td>only that vocalization (vowels count when you type them; accents are always ignored)</td></tr>
<tr><td><code>*</code> and <code>?</code></td><td>any letters / exactly one letter: <code>ו*אמר</code></td></tr>
<tr><td><code>ויאמר אלהים</code></td><td>words in sequence (quotes optional)</td></tr>
<tr><td><code>A ~3 B</code></td><td>B within 3 words after A</td></tr>
<tr><td><code>A &amp; B</code></td><td>A and B anywhere in the same verse</td></tr>
<tr><td><code>A ~~5 B</code></td><td>B within 5 words before <i>or</i> after A, across verse boundaries (same book)</td></tr>
<tr><td><code>A &amp;1 B</code></td><td>B in the same verse as A or the verse before or after</td></tr>
<tr><td><code>lemma:=1</code> <code>root:=1</code></td><td>same lemma / root as word 1 (paronomasia, cognate accusative)</td></tr>
<tr><td><code>[cond cond]</code> or <code>cond+cond</code></td><td>several conditions on the <i>same</i> word</td></tr>
<tr><td><code>!cond</code></td><td>NOT: <code>[root:ברא !stem:qal]</code></td></tr>
<tr><td><code>a|b</code></td><td>OR inside a field: <code>stem:piel|pual</code></td></tr>
</table>
<p>{T('heb','lemma:חסד & lemma:אמת')} {T('heb','lemma:דבר ~3 lemma:יהוה')} {T('heb','lemma:חסד &1 lemma:אמת')} {T('heb','[form:infinitive-absolute] ~2 [pos:verb lemma:=1]')} {T('heb','ויאמר אלהים')}</p>''')

sec('grammar', 'Grammatical searches (Hebrew)', f'''
<p>Every Hebrew word carries the Open Scriptures morphology, so you can search by any part of the parsing.</p>
<ol class="steps">
<li>Start with a field name, a colon and a value: <code>stem:hiphil</code>.</li>
<li>Put several conditions on one word in square brackets: <code>[root:קדש stem:hiphil]</code>.</li>
<li>Put bracketed words side by side to search a sequence of word types: <code>[pos:verb form:wayyiqtol pgn:3ms] [lemma:אלהים]</code>.</li>
<li>Look at <b>Analysis</b> to see how the hits break down, and click any number there to narrow the search.</li>
</ol>
<table class="t">
<tr><th>Field</th><th>Values</th></tr>
<tr><td><code>lemma:</code></td><td>dictionary form or Strong's number: <code>lemma:אמר</code>, <code>lemma:559</code>, <code>lemma:1254a</code></td></tr>
<tr><td><code>root:</code></td><td>every word from a root: <code>root:קדש</code> (nouns, verbs and adjectives together)</td></tr>
<tr><td><code>gloss:</code></td><td>English meaning, wildcards allowed: <code>gloss:holy*</code></td></tr>
<tr><td><code>pos:</code></td><td>verb, noun, name, adjective, pronoun, preposition, conjunction, adverb, particle</td></tr>
<tr><td><code>stem:</code></td><td>qal, niphal, piel, pual, hiphil, hophal, hithpael, polel, pilpel, qal-passive…; Aramaic peal, pael, haphel, aphel, hithpeel…</td></tr>
<tr><td><code>form:</code></td><td>perfect, weqatal, imperfect, wayyiqtol, cohortative, jussive, imperative, participle, passive-participle, infinitive-construct, infinitive-absolute</td></tr>
<tr><td><code>person: gender: number: state:</code></td><td>1/2/3; masculine/feminine/common; singular/plural/dual; absolute/construct/determined; shorthand <code>pgn:3ms</code></td></tr>
<tr><td><code>suffix:</code></td><td>any, none, pronominal, directional, paragogic, or a person: <code>suffix:3ms</code></td></tr>
<tr><td><code>prefix:</code></td><td>and, the, prep, interrogative, relative, none</td></tr>
<tr><td><code>lang:</code></td><td>hebrew or aramaic</td></tr>
<tr><td><code>freq:</code></td><td>how often the word (BDB lexeme) occurs: <code>freq:1</code> (hapax legomena; <code>[freq:1 !pos:name]</code> leaves out names), <code>freq:&lt;5</code>, <code>freq:2-10</code></td></tr>
<tr><td><code>morph:</code></td><td>raw OSHB code with wildcards: <code>morph:Vqp3*</code></td></tr>
</table>
<p>{T('heb','[root:קדש stem:hiphil]')} {T('heb','[stem:niphal form:participle suffix:none]')} {T('heb','[freq:1 !pos:name]')} {T('heb','lang:aramaic+pos:verb')}</p>
<div class="tip">Ketiv and qere are both searched, so a word found only in the qere still turns up.</div>
{SHOW('grammar')}''')

sec('builder', 'The Builder (no syntax needed)', f'''
<ol class="steps">
<li>Click <b>Builder</b> in the search bar (or press <kbd>b</kbd>).</li>
<li>For the first word, choose values from the drop-downs: lemma or root, part of speech, stem, form, person, gender, number, suffix and so on. Leave anything you don't care about empty.</li>
<li>Click <b>+ Add word</b> to add another word and choose how it relates to the one before: <i>then next word</i>, <i>then within…</i> N words, or <i>anywhere in verse</i>. Each word can also have a NOT condition.</li>
<li>Watch the query being written in the search box as you choose. That is a good way to learn the syntax.</li>
<li>Click <b>Search</b> in the Builder.</li>
</ol>
{SHOW('grammar')}''')

sec('greek', 'Searching the Septuagint and other texts', f'''
<ol class="steps">
<li>Choose <b>Septuagint</b> in the text drop-down.</li>
<li>Search by Greek lemma (<code>lemma:ποιέω</code> or <code>lemma:G4160</code>), by meaning (<code>gloss:</code>) or by parsing: <code>tense:</code>, <code>voice:</code>, <code>mood:</code>, <code>case:</code>, <code>person:</code>, <code>gender:</code>, <code>number:</code>, <code>pos:</code>, <code>morph:</code> (CCAT code, e.g. <code>morph:V.AAI*</code>). Accents are ignored.</li>
<li>For the Targumim, Peshitta, Vulgate, MAM, Samaritan Pentateuch, Dead Sea Scrolls and the English versions, search words and phrases with wildcards. Latin treats j/i and v/u as the same letter.</li>
</ol>
<p>{T('lxx','lemma:δικαιοσύνη')} {T('lxx','[pos:verb tense:aorist mood:imperative]')} {T('tg','מימרא')} {T('dss','אלוהים')}</p>''')

sec('results', 'Reading the results', f'''
<ol class="steps">
<li><b>Concordance</b> shows each hit in the middle of a line with words of context on both sides. Press <kbd>j</kbd> and <kbd>k</kbd> to move down and up; the reader follows.</li>
<li>Use the sort menu to group hits: biblical order, by keyword, by lemma, by parsing, or by the preceding or following word. Sorting by the following word is the fastest way to see a word's typical objects and phrases.</li>
<li><b>Verses</b> lists the full verses with the hits highlighted.</li>
<li>Change how many words of context the concordance shows in <b>⚙ Settings → concordance context</b>.</li>
</ol>
{SHOW('results')}''')

sec('analysis', 'Analysis: statistics, collocates and translation equivalents', f'''
<ol class="steps">
<li>Run a search and click the <b>Analysis</b> tab.</li>
<li>Read the cards: <b>Distribution by book</b> (tick <i>per 10,000 words</i> to adjust for book length), <b>Forms</b>, <b>Lemmas</b> and <b>Parsings</b>. Click a book or an entry to narrow the search.</li>
<li>For verbs, the <b>stems × forms</b> table shows every combination. Click a cell to narrow your search to it.</li>
<li><b>Collocates</b>: pick a window (±1, ±3, ±5, ±10 words or the whole verse) and click <b>Compute</b> to see which words keep company with your hits.</li>
<li><b>Translation equivalents</b>: pick a version (LXX, Targum, Peshitta, Vulgate…) and click <b>Compute</b> to see which words that version uses in the same verses. This is how you see, for example, how the LXX renders חסד.</li>
</ol>
<p>{T('heb','lemma:חסד')} then open Analysis → Translation equivalents → Septuagint.</p>
{SHOW('results')}''')

sec('export', 'Export, history and saved searches', '''
<ol class="steps">
<li>Click <b>⤓</b> above the results to download every hit as a CSV file (book, reference, hit, lemma, parsing, verse) that opens in Excel or Google Sheets.</li>
<li>Click <b>☰</b> in the search bar to see your recent searches. Click one to run it again.</li>
<li>In the same menu, click <b>Save current search</b> to keep a search in a separate list that is never pushed out by new history.</li>
<li>To share or bookmark a search, copy the address bar: it holds the text, query, range and verse.</li>
</ol>''')

sec('reader', 'The parallel reader', f'''
<ol class="steps">
<li>Type a reference in <b>Go to…</b> in the reader bar (<code>Gen 1:1</code>, <code>Ps 23</code>, <code>1 Sam 3:4</code>) and press <kbd>Enter</kbd>. Use ◀ ▶ or <kbd>[</kbd> <kbd>]</kbd> to change chapter.</li>
<li>Click <b>Texts</b> to choose which versions appear side by side, or click a preset: <i>MT · LXX · Targum · JPS</i>, <i>Hebrew witnesses</i>, <i>Hebrew–Greek</i> (with Brenton's English LXX), <i>MT · KJV · JPS · BSB</i>, <i>Literal English</i>, <i>Compare English versions</i>, <i>All ancient versions</i>. All columns follow Hebrew verse numbering, so where the LXX or Vulgate numbers differently the right verse still lines up.</li>
<li>Hover over a Hebrew or Greek word to see <b>Instant Details</b> at the bottom of the screen.</li>
<li>Click a word to open its lexicon entry.</li>
<li>Tick <b>interlinear</b> above the chapter to put a gloss under every Hebrew and Greek word.</li>
<li>Petuchah and setumah paragraph marks (פ / ס) and the MAM ketiv/qere notes (◦) appear at the end of verses; hover for details.</li>
</ol>
<p><a class="try" href="{html.escape(R('Ps.23.1'))}">Try it: open Psalm 23</a></p>
{SHOW('reader')}''')

sec('translit', 'Transliteration, translation and display', '''
<ol class="steps">
<li>Click <b>⚙</b> in the top right.</li>
<li><b>Transliteration</b>: <i>under the text</i> adds a line under each Hebrew and Greek verse; <i>instead of the text</i> replaces it. Choose <i>academic</i> (bərēšît) or <i>simple</i> (bereshit).</li>
<li><b>Hebrew</b>: turn cantillation accents and vowel points on or off, and set the Hebrew font size.</li>
<li><b>Translation under verses</b>: show any English version (JPS, KJV, BSB, ASV, YLT, Brenton and more) under each verse, or leave it on automatic (JPS under Hebrew, Brenton under the Greek, Targum English under the Targum).</li>
<li><b>Theme</b>: light, sepia or dark.</li>
</ol>
<p>Settings are saved in your browser and apply to this guide too.</p>''')

sec('witnesses', 'Comparing textual witnesses', f'''
<ol class="steps">
<li>Go to a verse and click the <b>Witnesses</b> tab (or press <kbd>w</kbd>).</li>
<li>The Masoretic Text is on top. Under it are the Miqra according to the Masorah (MAM), the Samaritan Pentateuch (Torah only) and every Dead Sea Scroll that preserves the verse, each word aligned to the MT.</li>
<li>Read the colours (the legend is at the top): <span class="sw chg">different word</span>, <span class="sw add">plus</span>, <span class="sw del">minus</span> and <span class="sw orth">spelling only</span> (plene/defective). Hover a word for details. Square brackets [ ] mark letters the editors reconstructed in a damaged scroll.</li>
<li>Untick <b>mark spelling-only</b> at the top if you only want real variants coloured.</li>
<li>Where the MT has ketiv/qere, a row lists them, and the Leningrad Codex notes (where it differs from BHS) get their own row.</li>
<li>Below the Hebrew witnesses, the ancient versions (LXX, Targum, Peshitta, Vulgate) and JPS are shown for the same verse.</li>
</ol>
<p><a class="try" href="{html.escape(R('Gen.4.8','witness'))}">Try it: Genesis 4:8 in the witnesses</a> (the Samaritan Pentateuch has Cain's missing words)</p>
<h3 id="variants">Finding every variant in a passage</h3>
<ol class="steps">
<li>Open <b>Passage tools</b> (or press <kbd>t</kbd>).</li>
<li>Under <b>Variant finder</b>, pick a witness (Samaritan Pentateuch, Dead Sea Scrolls, or MAM pointing) and a range (the current chapter or the whole book).</li>
<li>Leave <b>ignore spelling-only</b> ticked to skip plene/defective differences.</li>
<li>Click <b>Find</b>. Every verse where the witness differs is listed with the difference highlighted. Click a reference to open it in the Witnesses tab.</li>
</ol>
{SHOW('witnesses')}''')

sec('lexicon', 'The lexicon and every use of a word', f'''
<ol class="steps">
<li>Click any Hebrew word in the reader or the results. The <b>Lexicon</b> tab opens (press <kbd>l</kbd> later to come back to it).</li>
<li>The top shows the headword, transliteration, part of speech, Strong's number, how many times it occurs, the gloss and the Strong's definition.</li>
<li>The <b>root</b> is linked, and the other words from the same root are listed as chips with their counts. Click one to open it.</li>
<li><b>Forms</b> lists every form of the word in the Bible with counts. Click one to search for exactly that form.</li>
<li><b>Distribution</b> shows how the word spreads across the books.</li>
<li>The full <b>Brown–Driver–Briggs</b> entry is underneath, with the root entry above it for context.</li>
<li>Click <b>How the versions translate it</b> to see the words the Septuagint, Targum, Peshitta and Vulgate use where this word appears, with counts.</li>
<li>Click <b>Show all … occurrences</b> to list every use in the concordance, or <b>All words from this root</b> for the whole word family.</li>
<li>Greek words have their own entry too (click a word in the LXX column), with <b>Hebrew &amp; other equivalents</b> going the other way.</li>
</ol>
<p><a class="try" href="{html.escape(R('Gen.1.1','lexicon','heb:1254a'))}">Try it: the lexicon entry for ברא</a></p>
{SHOW('lexicon')}''')

sec('xref', 'Cross-references and similar verses', f'''
<ol class="steps">
<li>Go to a verse and click <b>Cross-refs</b> (or press <kbd>x</kbd>).</li>
<li>The top list is the cross-references for the verse (OpenBible.info data), with the text of each one shown so you can scan them. Click a reference to go there.</li>
<li><b>Verses sharing rare Hebrew words</b> lists the verses that share the most uncommon words with this one, which finds parallels and quotations the cross-references miss.</li>
</ol>
{SHOW('more')}''')

sec('tools', 'Vocabulary lists', '''
<ol class="steps">
<li>Open <b>Passage tools</b>.</li>
<li>Under <b>Vocabulary list</b>, choose Hebrew or Greek (LXX) and the chapters of the current book.</li>
<li>Optionally set <b>max total occurrences</b> (for example 50) to keep only the rarer words.</li>
<li>Click <b>List</b>. You get every lemma with its gloss, how often it occurs in the passage and in the whole Bible, ready for reading preparation. Click a row to open it in the lexicon.</li>
</ol>''')

sec('lexica', 'Dictionaries, paradigms and transliteration (Lexica)', '''
<ol class="steps">
<li>Click <b>Lexica</b> at the top (or press <kbd>d</kbd>). Choose a language: Biblical Hebrew, Biblical Aramaic, Greek, Latin, Targumic Aramaic or Syriac.</li>
<li><b>Dictionary</b>: type a word as it appears in the text (any inflected form), a dictionary form, or an English meaning. Inflected forms are analysed for you, for example Latin <code>dixitque</code> gives <i>dico, perfect active indicative 3rd singular + -que</i>. Or browse the list letter by letter.</li>
<li><b>Paradigms</b>: reference tables (Hebrew and Aramaic verb stems, Greek declensions and λύω, Syriac ܟܬܒ…), and for any word, every form actually attested in the Bible with counts. Click a form to search for it. Latin tables are generated in full for any verb, noun or adjective.</li>
<li><b>Transliterate</b>: paste Hebrew, Aramaic, Greek or Syriac to get the academic (SBL) or simple transliteration, or type Latin letters to get the original script.</li>
<li>In the reader, <b>click any word</b> in the Targum, Peshitta or Vulgate (as well as the Hebrew and Greek) for a quick card with its meaning and parsing.</li>
</ol>
<div class="tip">Each dictionary loads one letter at a time, so it stays quick on a slow connection. Targum words are matched to Jastrow automatically and the best guesses are listed first; check the entry when it matters.</div>''')

sec('keys', 'Keyboard shortcuts', '''
<table class="t">
<tr><td><kbd>/</kbd></td><td>jump to the search box</td></tr>
<tr><td><kbd>j</kbd> / <kbd>k</kbd></td><td>next / previous result</td></tr>
<tr><td><kbd>[</kbd> / <kbd>]</kbd></td><td>previous / next chapter</td></tr>
<tr><td><kbd>b</kbd></td><td>open the Builder</td></tr>
<tr><td><kbd>d</kbd></td><td>open Lexica (dictionaries, paradigms, transliteration)</td></tr>
<tr><td><kbd>p</kbd> <kbd>w</kbd> <kbd>l</kbd> <kbd>x</kbd> <kbd>t</kbd></td><td>Parallel, Witnesses, Lexicon, Cross-refs, Passage tools</td></tr>
<tr><td><kbd>?</kbd></td><td>quick help with the full syntax and the sources</td></tr>
<tr><td><kbd>Esc</kbd></td><td>close any popup</td></tr>
<tr><td><kbd>←</kbd> <kbd>→</kbd></td><td>during the tour: previous / next step</td></tr>
</table>''')

sec('offline', 'Installing it and using it offline', '''
<ol class="steps">
<li>In Chrome or Edge, click the install icon in the address bar (or menu → <i>Install Mikra</i>). On iPhone or iPad, use Share → <i>Add to Home Screen</i>.</li>
<li>Open each text you want once while online. It is saved in your browser.</li>
<li>After that the site opens and searches without a connection.</li>
</ol>
<div class="tip">On a slow connection, the first search in the Masoretic Text or the Septuagint downloads a compact index of a few hundred KB; full verse texts are fetched one book at a time as you read.</div>''')

sec('sources', 'Sources and licenses', '''
<p>All texts are free and openly licensed. Several are licensed for non-commercial use only, which is why this site is free and non-commercial.</p>
<ul>
<li><b>Masoretic Text</b>: Westminster Leningrad Codex with Open Scriptures morphology (CC BY 4.0).</li>
<li><b>MAM</b> (Miqra according to the Masorah): CC BY-SA 4.0.</li>
<li><b>Lexicon</b>: Open Scriptures Hebrew Lexicon with Brown–Driver–Briggs and Strong's (CC BY 4.0 / public domain). AlHatorah's BDB has no open download, so the Open Scriptures BDB is used (an outline of senses; most long entries omit BDB's verse citations). Hebrew glosses: STEPBible.org TBESH, Tyndale House Cambridge (CC BY 4.0).</li>
<li><b>Septuagint</b>: CenterBLC/CCAT morphology (CC BY-NC 4.0).</li>
<li><b>Peshitta</b>, <b>Dead Sea Scrolls</b>, <b>Samaritan Pentateuch</b>: ETCBC and DT-UCPH editions (CC BY-NC).</li>
<li><b>Targum Onkelos/Jonathan, Targum Pseudo-Jonathan</b> and their English translations, <b>JPS 1917</b>: Sefaria (license per text).</li>
<li><b>Vulgate</b> (Clementine), <b>Douay-Rheims</b>, <b>World English Bible</b>: public domain.</li>
<li><b>English versions</b>: KJV, ASV, Young's Literal, Darby, Berean Standard Bible, Rotherham, Geneva 1599, Webster, Bible in Basic English and Wycliffe (public domain, via scrollmapper/bible_databases), and <b>Brenton's Septuagint</b> in English (public domain, updated edition CC0).</li>
<li><b>Lexica</b>: Liddell–Scott–Jones and Lewis &amp; Short (Perseus, CC BY-SA 4.0), Abbott-Smith and Dodson (public domain), Whitaker's Words (free use), Jastrow (public domain, via Sefaria), ETCBC Syriac (CC BY-NC 4.0) and SEDRA. This work makes use of the Syriac Electronic Data Retrieval Archive (SEDRA) by George A. Kiraz, distributed by the Syriac Computing Institute.</li>
<li><b>Cross-references</b>: OpenBible.info (CC BY).</li>
</ul>
<p>Press <kbd>?</kbd> in the app for the full table with links to each source.</p>''')

toc = '\n'.join(f'<li><a href="#{i}">{html.escape(t)}</a></li>' for i, t, _ in sections)
body = '\n'.join(f'<section id="{i}"><h2>{n}. {html.escape(t)}</h2>{b}<p class="top"><a href="#">↑ Contents</a></p></section>' for n, (i, t, b) in enumerate(sections, 1))
page = f'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Guide · Mikra Concordance</title>
<link href="https://fonts.googleapis.com/css2?family=Noto+Serif+Hebrew:wght@400;600&family=Noto+Serif:ital,wght@0,400;0,600;1,400&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="css/app.css">
<link rel="manifest" href="manifest.webmanifest">
<meta name="theme-color" content="#8a4b16">
<script>try{{document.documentElement.dataset.theme=JSON.parse(localStorage.getItem('mikra.settings')||'{{}}').theme||'light'}}catch(e){{}}</script>
<style>
body.guide {{ overflow: auto; display: block; height: auto; }}
.guide header#top {{ position: sticky; top: 0; z-index: 5; }}
.guide-wrap {{ display: grid; grid-template-columns: 240px minmax(0, 760px); gap: 40px; max-width: 1080px; margin: 0 auto; padding: 24px 20px 80px; }}
.guide nav.toc {{ position: sticky; top: 70px; align-self: start; max-height: calc(100vh - 90px); overflow: auto; font-size: .9em; }}
.guide nav.toc ol {{ padding-left: 1.3em; margin: 0; }}
.guide nav.toc li {{ margin: 4px 0; }}
.guide main {{ line-height: 1.6; }}
.guide h1 {{ font-size: 1.7em; margin: 0 0 .3em; }}
.guide h2 {{ font-size: 1.25em; margin: 2em 0 .5em; padding-top: .3em; border-top: 1px solid var(--line); scroll-margin-top: 70px; }}
.guide h3 {{ scroll-margin-top: 70px; }}
.guide section {{ scroll-margin-top: 70px; }}
.guide ol.steps {{ counter-reset: st; list-style: none; padding: 0; }}
.guide ol.steps > li {{ counter-increment: st; position: relative; padding: 6px 0 6px 40px; }}
.guide ol.steps > li::before {{ content: counter(st); position: absolute; left: 0; top: 6px; width: 26px; height: 26px; border-radius: 50%; background: var(--accent); color: #fff; font-weight: 600; font-size: .85em; display: flex; align-items: center; justify-content: center; }}
html[data-theme="dark"] .guide ol.steps > li::before {{ color: #1b1b1b; }}
.guide table.t {{ border-collapse: collapse; width: 100%; margin: .6em 0; font-size: .93em; }}
.guide table.t td, .guide table.t th {{ border-bottom: 1px solid var(--line); padding: 6px 8px; text-align: left; vertical-align: top; }}
.guide code {{ unicode-bidi: plaintext; }}
.guide .try, .guide .show {{ display: inline-block; margin: 4px 8px 4px 0; padding: 4px 10px; border: 1px solid var(--line); border-radius: 6px; background: var(--panel); font-size: .9em; }}
.guide .show {{ border-color: var(--accent); color: var(--accent); }}
.guide .tip {{ background: var(--sel); border-left: 3px solid var(--accent); padding: 8px 12px; border-radius: 4px; margin: .8em 0; font-size: .93em; }}
.guide .sw {{ padding: 0 4px; border-radius: 3px; }}
.guide .sw.add {{ background: var(--add); }} .guide .sw.del {{ background: var(--del); }} .guide .sw.chg {{ background: var(--chg); }} .guide .sw.orth {{ background: var(--orth); }}
.guide .top {{ font-size: .85em; text-align: right; margin: 0; }}
.guide .lead {{ font-size: 1.05em; color: var(--muted); }}
@media (max-width: 820px) {{ .guide-wrap {{ grid-template-columns: 1fr; }} .guide nav.toc {{ position: static; max-height: none; }} }}
</style>
</head>
<body class="guide">
<header id="top">
  <a class="brand" href="index.html" style="color:inherit"><span class="logo">מ</span><span class="brand-name">Mikra</span></a>
  <strong>Step-by-step guide</strong>
  <span class="spacer"></span>
  <a class="btnlink" href="index.html?tour=basics">▶ Take the tour</a>
  <a class="btnlink" href="index.html">Open the concordance</a>
</header>
<div class="guide-wrap">
<nav class="toc"><strong>Contents</strong><ol>{toc}</ol></nav>
<main>
<h1>How to use Mikra</h1>
<p class="lead">Every feature, one step at a time. Each section has <b>Try it</b> links that open the concordance with the example already loaded, and <b>Show me</b> links that start the guided tour at that topic.</p>
{body}
</main>
</div>
</body>
</html>
'''
open(__import__('os').path.join(__import__('os').path.dirname(__file__), '..', 'site', 'guide.html'), 'w', encoding='utf-8').write(page)
print(len(page))

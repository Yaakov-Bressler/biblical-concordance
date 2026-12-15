# Data format (site/data)

Everything the site loads is static JSON under `site/data/`, written compact
(`json.dump(..., ensure_ascii=False, separators=(',', ':'))`). Data is split per
corpus and per book so the browser only fetches what it needs.

## Book ids
`build/books.py` holds the canonical MT book list (`BOOKS`, OSIS ids such as
`Gen`, `1Sam`, `Ps`) and code maps for each source. A book that has an MT
counterpart is always stored under its MT OSIS id. Books with no MT
counterpart (LXX deuterocanon, NT) use their own id (e.g. `Sir`, `1Macc`,
`Matt`).

## Versification
Every book with an MT counterpart is stored in **MT (Hebrew) versification**,
so parallels line up by key. Convert where needed:
- English-numbered texts (WEB, Douay-Rheims, Vulgate outside Psalms, OpenBible
  cross-refs): use `src/morphhb/wlc/VerseMap.xml` (wlc <-> kjv pairs; only the
  differing verses are listed; `type="partial"` means part of a verse).
- LXX and Vulgate Psalms: LXX numbering -> MT: Ps 1-8 same; LXX 9:1-21 = MT
  9:1-21, LXX 9:22-39 = MT 10:1-18; LXX 10-112 = MT 11-113; LXX 113:1-8 = MT
  114; LXX 113:9-26 = MT 115:1-18; LXX 114 = MT 116:1-9; LXX 115 = MT
  116:10-19; LXX 116-145 = MT 117-146; LXX 146 = MT 147:1-11; LXX 147 = MT
  147:12-20; 148-150 same. LXX Ps 151 has no MT counterpart (book `Ps151`).
  Verse numbers inside a psalm are kept as the source has them.
- Where a source's own reference differs from the MT key, record it in `orig`.
- Where no mapping is known (e.g. LXX Jeremiah order), keep the source's own
  chapter:verse and say so in `notes` in the manifest.

## Corpus manifest: `site/data/<corpus>/index.json`
```json
{"id":"vul","name":"Vulgate (Clementine)","lang":"la","dir":"ltr","script":"latin",
 "kind":"text",            // "text" | "morph" | "apparatus" | "xref"
 "books":[{"id":"Gen","name":"Genesis","mt":"Gen","verses":1533}],
 "license":"Public Domain","source":"https://github.com/seven1m/open-bibles",
 "attribution":"...", "notes":"..."}
```
`books` is in canonical order (MT books first in `BOOKS` order, then others).

## Plain text corpus: `site/data/<corpus>/<Book>.json`
```json
{"b":"Gen","v":{"1:1":"In principio creavit Deus...","1:2":"..."},"orig":{"32:1":"31:55"}}
```
Keys `"chapter:verse"` in reading order. Text is plain Unicode: strip HTML,
footnote markers and editorial brackets, collapse whitespace. Keep vowel
points and accents in Hebrew/Aramaic.

## Morphologically tagged corpus (LXX)
`site/data/lxx/<Book>.json`:
```json
{"b":"Gen","v":{"1:1":[["ἐν",17,"P"],["ἀρχῇ",210,"N.DSF"]]},"orig":{}}
```
Each word is `[surface, lemmaIndex, morphCode]`. `site/data/lxx/lemmas.json`
is `[[lemma, gloss, strongs], ...]` indexed by `lemmaIndex`. Punctuation stays
attached to the surface form, as the source has it.

## Apparatus corpora
- `mam`: `{"b":..,"v":{"1:1":"text"},"notes":{"1:1":[["x-slh-word","note text"]]},"kq":{"1:1":[["ketiv","qere"]]}}`
- `sp` (Samaritan Pentateuch): plain text corpus format, consonantal text;
  optional `"var":{"1:1":["variant note", ...]}`.
- `dss`: `{"b":..,"v":{"1:1":[["1QIsaa","consonantal text"],["4Q55","..."]]}}`
  (one entry per scroll that preserves any part of the verse, words in order).

## BHSA syntax and BHS text
Written by `build/build_bhs.py` from the ETCBC BHSA (Text-Fabric, tf/2021).
- `bhs/<Book>.json`: plain text corpus (BHS text with BHSA pointing and accents).
- `heb/syntax.json` + `heb/syntax.bin`: syntax per OSHB token, in `heb/search.bin`
  token order. The bin holds 5 byte columns (phrase function, phrase type, clause
  type, clause relation, clause kind; codes index the lists in `syntax.json`
  `fields`, 0 = none), then two uint16 LE columns (clause id, phrase id; dense
  ids mod 65535 + 1, 0 = none; only compared between nearby tokens).
- `syn/<Book>.json`: `{"b","codes":{...},"v":{"1:1":[[fn,pt,ct,rl] | 0, ...]}}`
  per OSHB word, for the reader.
Rebuild `heb/syntax.*` whenever `heb/` or `heb/search.*` changes.

## MT-LXX word alignment: `site/data/align/<Book>.json`
Written by `build/build_align.py` from `heb/` and `lxx/` (no source clones needed).
`{"b":"Gen","v":{"1:1":[A, M, P, U]}}` — `A[j]`: index of the MT word that LXX
word `j` renders, or -1; `M`: MT word indices the LXX doesn't render (minus);
`P`: LXX word indices with no MT counterpart (plus); `U`: LXX word indices whose
rendering of that Hebrew word is rare across the LXX. Trailing empty lists are
dropped. Jer 25–51, Exod 35–40 and Prov 24–31 (LXX order) have no alignment.

## Cross references: `site/data/xref/<Book>.json`
`{"b":"Gen","x":{"1:1":[["Ps.90.2",62],["John.1.1",300]]}}` — targets as OSIS
`Book.ch.v` or `Book.ch.v-Book.ch.v` range, OT targets in MT numbering, sorted
by votes desc, keep votes >= 3 (and at most 25 per verse).

## Lexica: `site/data/lexica/`

`index.json` lists the languages. Each language `<lang>` (hbo, arc, grc, lat, tmr, syc) has:

- `meta.json`: name, script, direction, font, sources, entry count `n`, `letters` (`[label, count]`
  in browse order), `chunks` (first entry id of each entry chunk), `formBuckets`, `paraBucket`.
- `list/<n>.json`: browse list for letter n, rows `[id, headword, gloss, ...extra]`
  (hbo/arc extra: lemma key, BDB id, count, part of speech, transliteration).
- `e/<n>.json`: entries `{id: [headword, gloss, html, ...extra]}`, about 90 KB per chunk, by id range.
- `f/<key>.json`: form index for words whose normalized key starts with `<key>`:
  `{form: analyses}`; an analysis is `[entryId, parse]` (Latin uniques: `[-1, analysis, meaning]`).
- `p/<bucket>.json`: attested paradigms, `{id: [[form, parse, count], ...]}` (Latin: stems,
  declension/conjugation and attested form counts; bucket = id // 250, for hbo/arc the digits of the
  OSHB lemma key // 250).
- `lat/inflects.json`: Whitaker endings `[pos, which, var, features, key, ending, freq]` used by
  the in-browser Latin table generator.

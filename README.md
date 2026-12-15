# Mikra Concordance

A free, fast, in-browser concordance of the Hebrew Bible and its ancient versions, built for
biblical research. It's a personal, non-commercial alternative to commercial Bible software.

**Live site:** https://yaakov-bressler.github.io/biblical-concordance/

## What it does

**Search**
- Search the Masoretic Text (WLC, with OSHB morphology) by surface form (with or without vowels),
  **lemma**, **root**, **English gloss**, and full parsing: part of speech, **stem/binyan**
  (Hebrew and Aramaic), verb form (qatal, wayyiqtol, weqatal, yiqtol, cohortative, jussive,
  imperative, participles, infinitives), person/gender/number, state, prefixes and pronominal
  suffixes. You can also search by lexeme frequency (`[freq:1 !pos:name]` finds hapax legomena).
- Phrase and proximity search (`A B`, `A ~3 B`, `A & B`; `A ~~5 B` either side and across verses, `A &1 B`
  within a verse either side), agreement (`lemma:=1`, `root:=1`: same lemma/root as word 1), NOT (`!`),
  OR (`|`) and wildcards (`*`, `?`).
- **Syntax search** from the ETCBC BHSA: phrase function (`function:subject`, `object`, `predicate`…),
  phrase type (`phrase:NP`), clause type (`clause:wayyiqtol`, `clause:NmCl`…), clause kind and clause
  relation, plus `A @clause B` / `A @phrase B` for words in the same clause or phrase. Hovering a Hebrew
  word shows its syntax, and the Analysis tab breaks hits down by phrase function and clause type.
- A **construct-search builder** for putting together grammatical searches without learning the syntax.
- Search the **Septuagint** (Rahlfs, with lemma and morphology: tense, voice, mood, case and so on),
  plus word and phrase search in the Targumim, Peshitta, Vulgate, MAM, the Samaritan Pentateuch,
  the Dead Sea Scrolls and the English versions.
- Searches run in a web worker over columnar indexes. Once a corpus is loaded, a search takes
  milliseconds.

**Results**
- KWIC concordance, which you can sort by keyword, lemma, parsing or preceding/following word, with
  parsing labels under each hit. There's also a verse list with a translation under each verse.
- **Analysis**: distribution by book (absolute or per 10,000 words), forms, lemmas, parsings, a
  verb stem × form matrix you can click to narrow the search, **collocates** (log-likelihood), and
  **translation equivalents**: how the LXX, Targum, Peshitta or Vulgate render the hits (Dice
  co-occurrence).
- CSV export, search history, saved searches, and shareable URLs (the query, scope and passage are
  kept in the address bar).

**Reading and comparing**
- A **parallel reader** with any combination of texts side by side, aligned to Hebrew verse
  numbering. There's an interlinear mode with glosses and parsing.
- **Instant details**: hover a Hebrew or Greek word to see its parsing, lemma, gloss, root and
  ketiv/qere. Click it to open the lexicon.
- **Witnesses**: a word-by-word comparison of the MT with MAM (Aleppo tradition pointing), ketiv/qere,
  the WLC/BHS notes, the Samaritan Pentateuch and every Dead Sea Scroll that preserves the verse.
  Differences are highlighted as different word, plus, minus or spelling-only. The LXX, Targum,
  Pseudo-Jonathan, Peshitta and Vulgate appear in the same view.
- **MT–LXX alignment**: in the Witnesses view the LXX is lined up with the Hebrew word by word,
  with Greek pluses, Hebrew words the LXX doesn't render (minuses) and unusual renderings marked.
  The alignment is learned automatically from the whole LXX (`build/build_align.py`), so treat the
  marks as leads, not reconstructed readings.
- **Variant finder**: lists every verse in a chapter or book where SP, the DSS or MAM differ from the MT.
- **Lexicon**: the BDB entry as digitized by Open Scriptures (an outline of senses and glosses; most
  long entries leave out BDB's verse citations and discussion), translation glosses from STEPBible's
  TBESH, Strong's definition, the root and its word family, every form
  with counts, distribution, and "how the versions translate it".
- **Cross references** (OpenBible.info) and "verses sharing rare words" (rarity-weighted lemma overlap).
- **Passage tools**: vocabulary lists for any range of chapters, with a frequency filter.
- **Transliteration** (academic or simple) for Hebrew, Aramaic, Greek and Syriac. It can be shown
  under the text or instead of it.
- **Lexica** (header button or `d`): dictionaries, paradigms and transliteration for Biblical Hebrew,
  Biblical Aramaic, Greek, Latin, Targumic Aramaic and Syriac. Look up any inflected form (forms are
  analysed: Latin through a port of Whitaker's Words, Greek/Syriac/Aramaic from the tagged corpora
  and Jastrow), a headword or an English meaning, or browse letter by letter. Paradigm tables give
  reference charts plus every form attested in the Bible; Latin tables are generated for any word.
  A converter transliterates Hebrew, Aramaic, Greek and Syriac (SBL academic or simple) and back.
  Every word of the Targum, Peshitta and Vulgate in the reader is clickable, with a quick card and
  interlinear glosses. Each dictionary loads one letter or chunk at a time.
- Light, sepia and dark themes; adjustable Hebrew size; you can turn accents and vowels off;
  an on-screen Hebrew keyboard; keyboard shortcuts (`/`, `j`/`k`, `[`/`]`, `w`, `p`, `l`, `x`, `?`).
  It works offline (PWA) for the texts you've already opened.

## Sources and licenses

All data comes from openly licensed sources. Each one keeps its own license, and you can see them
on the site under **? → Sources and licenses**. Several are **non-commercial** (CC BY-NC), so the
site as a whole is for non-commercial use.

| Text | Source | License |
|---|---|---|
| Hebrew Bible (WLC) with lemmas and morphology | [Open Scriptures Hebrew Bible](https://github.com/openscriptures/morphhb) | WLC: public domain; OSHB morphology: CC BY 4.0 |
| Hebrew lexicon: Brown–Driver–Briggs, Strong's, root index | [OSHB HebrewLexicon](https://github.com/openscriptures/HebrewLexicon) | CC BY 4.0 (BDB and Strong text: public domain) |
| Hebrew glosses (TBESH, Gloss column only; sub-meanings split into alternative glosses) | [STEPBible-Data](https://github.com/STEPBible/STEPBible-Data), Tyndale House Cambridge | CC BY 4.0 |
| BHS text and syntax (BHSA 2021) | [ETCBC/bhsa](https://github.com/ETCBC/bhsa) | CC BY-NC 4.0 ([10.5281/zenodo.1007624](https://doi.org/10.5281/zenodo.1007624)) |
| Miqra according to the Masorah (MAM) | Seth (Avi) Kadish, via [MAPM in morphhb](https://github.com/openscriptures/morphhb/tree/master/MAPM) | CC BY-SA 4.0 |
| Septuagint (Rahlfs 1935) with morphology | [CenterBLC/LXX](https://github.com/CenterBLC/LXX) (from CATSS/CCAT, via Eliran Wong) | CC BY-NC 4.0 ([10.5281/zenodo.5807147](https://doi.org/10.5281/zenodo.5807147)) |
| Peshitta (Leiden edition) | [ETCBC/peshitta](https://github.com/ETCBC/peshitta) | CC BY-NC 4.0 |
| Samaritan Pentateuch | [DT-UCPH/sp](https://github.com/DT-UCPH/sp) (CACCHT) | CC BY-NC 4.0 ([10.5281/zenodo.7734632](https://doi.org/10.5281/zenodo.7734632)) |
| Biblical Dead Sea Scrolls | [ETCBC/dss](https://github.com/ETCBC/dss), based on Martin Abegg's data | CC BY-NC 4.0 |
| Targum Onkelos (Yemenite Taj vocalization) | Sefaria | CC BY-SA |
| Targum Jonathan (Prophets), Targum to the Writings, Targum Pseudo-Jonathan | Sefaria (Mikraot Gedolot, Wikisource) | Public domain |
| English Targum translations | Sefaria (Etheridge 1862, London 1871, Ginsburg 1861, Sefaria Community Translation) | Public domain / CC0 / CC BY |
| JPS 1917 | Sefaria | Public domain |
| World English Bible, Clementine Vulgate, Douay-Rheims | [seven1m/open-bibles](https://github.com/seven1m/open-bibles) | Public domain |
| KJV (1769), ASV (1901), Young's Literal, Darby, Berean Standard Bible, Rotherham, Geneva 1599, Webster, Bible in Basic English, Wycliffe | [scrollmapper/bible_databases](https://github.com/scrollmapper/bible_databases) (built by `build/build_english.py`) | Public domain (BSB dedicated 2023; BBE public domain in the US) |
| Brenton's Septuagint in English (updated by Adam Boyd) | [curran-gehring/modern-brenton-septuagint](https://github.com/curran-gehring/modern-brenton-septuagint) `data/source/usfm` | Public domain / CC0 |
| Greek lexica: Liddell–Scott–Jones; Latin: Lewis & Short | [PerseusDL/lexica](https://github.com/PerseusDL/lexica) | CC BY-SA 4.0 |
| Abbott-Smith, *Manual Greek Lexicon of the NT* | [translatable-exegetical-tools/Abbott-Smith](https://github.com/translatable-exegetical-tools/Abbott-Smith) | Public domain |
| Dodson Greek lexicon | [biblicalhumanities/Dodson-Greek-Lexicon](https://github.com/biblicalhumanities/Dodson-Greek-Lexicon) | Public domain |
| Latin morphology (stems, endings) | [Whitaker's Words](https://github.com/mk270/whitakers-words) | Free for any use |
| Jastrow, *Dictionary of the Targumim* | Sefaria database export (`lexicon_entry`) | Public domain |
| Syriac lexemes, glosses, morphology | [ETCBC/syriac](https://github.com/ETCBC/syriac), [ETCBC/peshitta](https://github.com/ETCBC/peshitta) | CC BY-NC 4.0 |
| Syriac lexicon (SEDRA III) | George A. Kiraz, via [ETCBC/linksyr](https://github.com/ETCBC/linksyr) | Personal/academic non-profit use, with acknowledgement (below) |
| Cross references | [OpenBible.info](https://www.openbible.info/labs/cross-references/) | CC BY 4.0 |

This work makes use of the Syriac Electronic Data Retrieval Archive (SEDRA) by George A. Kiraz,
distributed by the Syriac Computing Institute. SEDRA's terms allow personal and academic non-profit
use and ask that altered versions of its files not be redistributed. The site ships only derived
indexes (headwords, meanings and forms reshaped into its own JSON), not the SEDRA files.

**Not included**
- **BHS apparatus:** the printed BHS critical apparatus is copyrighted by the Deutsche Bibelgesellschaft and
  isn't included. The BHS text and the ETCBC syntax are.
- **AlHatorah BDB:** we couldn't find an openly licensed download of AlHatorah's BDB edition. The
  site uses the same public-domain BDB text as digitized by the Open Scriptures project.
- **Sources with no clear open license were skipped:** Targum Neofiti, several English Targum
  translations marked NC, "unknown" or unlicensed on Sefaria, and the original CCAT LXX files.
- **LXX apparatus:** we couldn't find an openly licensed critical apparatus for the LXX, so LXX
  variants aren't included.

**Versification:** every text is stored in Hebrew (MT) verse numbering so that the versions line up.
LXX and Vulgate Psalms, English-numbered chapters, the Decalogue and similar cases are converted.
Where a source's own number differs, the reader shows it in small print. LXX Jeremiah 25–51,
Exodus 35–40 and Proverbs 24–31 keep the LXX order. See each corpus's notes on the site.

## Layout

```
site/            static site (deployed to GitHub Pages)
  index.html, css/, js/   app (vanilla JS, no build step)
  js/engine.js   search engine (web worker)
  js/morph.js    OSHB and CCAT morphology parsers
  js/text.js     normalization and transliteration
  data/          generated JSON, one file per corpus per book
build/           Python scripts that generate site/data from the sources
```

## Rebuilding the data

The scripts read local clones of the sources (see the paths in each script's `--help`):

```
python build/build_hebrew.py      # heb/, lex/  (needs lxml)
python build/build_glosses.py TBESH.txt   # Hebrew glosses from STEPBible TBESH into lex/heb.json (run after build_hebrew)
python build/build_versions.py    # lxx, syr, vul, web, dra, jps, tg, tgpj, tgen, tgpjen (needs text-fabric)
python build/build_apparatus.py   # mam, sp, dss, xref
python build/build_meta.py        # corpora.json, structure.json
python build/build_bhs.py --bhsa <bhsa>/tf/2021   # bhs/, syn/, heb/syntax.* (needs text-fabric)
python build/build_align.py       # align/ (MT-LXX word alignment, from heb/ and lxx/)
python build/build_lexica.py --dl ../dl   # lexica/ (hbo, arc, grc, lat, tmr, syc); see build/LEXICA_SOURCES.md
```

`build/fetch_sefaria.py` downloads the Targum and JPS files from Sefaria's public export bucket.
`build/DATA_FORMAT.md` describes the JSON format.

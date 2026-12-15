# Lexica sources

`build/build_lexica.py` builds `site/data/lexica/` from local copies of these sources in one
directory (`--dl`, default `../dl`). Run it after `build_hebrew.py` and `build_versions.py`, since
it also reads the site's own corpora (`site/data/heb`, `lxx`, `vul`, `tg`, `syr`, `lex`) for
attested forms and paradigms.

| Dir in `--dl` | Get it | Used for | License |
|---|---|---|---|
| `PerseusDL_lexica` | `git clone --depth 1 https://github.com/PerseusDL/lexica PerseusDL_lexica` | LSJ (`CTS_XML_TEI/perseus/pdllex/grc/lsj`), Lewis & Short (`.../lat/ls`) | CC BY-SA 4.0 |
| `translatable-exegetical-tools_Abbott-Smith` | `git clone --depth 1 https://github.com/translatable-exegetical-tools/Abbott-Smith ...` | Abbott-Smith (TEI) | Public domain |
| `biblicalhumanities_Dodson-Greek-Lexicon` | `git clone --depth 1 https://github.com/biblicalhumanities/Dodson-Greek-Lexicon ...` | Dodson glosses | Public domain |
| `mk270_whitakers-words` | `git clone --depth 1 https://github.com/mk270/whitakers-words ...` | `DICTLINE.GEN`, `INFLECTS.LAT`, `UNIQUES.LAT`, `ADDONS.LAT` | Free for any use (William Whitaker) |
| `sefaria/dump/sefaria/lexicon_entry.bson` | `curl -s https://storage.googleapis.com/sefaria-mongo-backup/dump_small.tar.gz \| tar xzf - --wildcards '*lexicon*'` (inside `sefaria/`) | Jastrow entries (`parent_lexicon: "Jastrow Dictionary"`) | Public domain (Jastrow 1903) |
| `ETCBC_syriac` | `git clone --depth 1 https://github.com/ETCBC/syriac ETCBC_syriac` | Syriac lexemes, glosses (TF 0.92) | CC BY-NC 4.0 |
| `ETCBC_peshitta` | `git clone --depth 1 https://github.com/ETCBC/peshitta ETCBC_peshitta` | Peshitta word forms | CC BY-NC 4.0 |
| `ETCBC_linksyr` | `git clone --depth 1 https://github.com/ETCBC/linksyr ETCBC_linksyr` | SEDRA III (`data/sedra`) | SEDRA terms: personal/academic non-profit use; acknowledge; do not redistribute altered files |

Python needs `lxml`, `pymongo` (for `bson`) and `betacode`. Text-Fabric files are read with the small
reader in `build/lexica/tfread.py`, so `text-fabric` itself is not required.

SEDRA acknowledgement: *This work makes use of the Syriac Electronic Data Retrieval Archive (SEDRA)
by George A. Kiraz, distributed by the Syriac Computing Institute.*

## How forms are matched

- **Greek**: lemmas are the LXX lemma list; Dodson, Abbott-Smith and LSJ entries are joined by
  normalized headword (with spelling variants such as -ομαι/-ω, γιν-/γιγν-, -ττ-/-σσ-).
- **Latin**: a Python port of Whitaker's stem + ending analysis, with enclitics; Lewis & Short
  matched by headword and part of speech.
- **Targumic Aramaic**: Targum words are matched to Jastrow headwords by consonants after stripping
  prefixes and suffixes, then ranked using the lemmas of the Hebrew verse (cognates and glosses).
  This is heuristic; the best guesses are listed first.
- **Syriac**: ETCBC Peshitta analyses give the lexeme and parsing; SEDRA supplies meanings and roots.

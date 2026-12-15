#!/usr/bin/env python3
"""Build the lexicons, form indexes and attested paradigms under site/data/lexica/.

Languages (each in its own module under build/lexica/):
  hbo  Biblical Hebrew        browse index + attested paradigms (BDB text is site/data/lex/bdb)
  arc  Biblical Aramaic       same, for the Aramaic lemmas of the OSHB
  grc  Greek (LXX)            LSJ + Abbott-Smith + Dodson, attested LXX paradigms
  lat  Latin (Vulgate)        Whitaker's Words + Lewis & Short, form analyses, generated paradigms
  tmr  Targumic Aramaic       Jastrow (Sefaria), consonantal headword index
  syc  Syriac                 ETCBC Syriac corpus glossary + SEDRA III, form index, attested paradigms

Usage: python build/build_lexica.py [--only grc,lat,...] [--dl DIR] [--sefaria-bson FILE]
Sources are cloned/downloaded into --dl (default ../dl); see build/LEXICA_SOURCES.md.
"""
import argparse
import importlib
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
sys.path.insert(0, HERE)

LANGS = ['hbo', 'arc', 'grc', 'lat', 'tmr', 'syc']
MODULES = {'hbo': 'hebrew', 'arc': 'hebrew', 'grc': 'greek', 'lat': 'latin', 'tmr': 'jastrow', 'syc': 'syriac'}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', default=','.join(LANGS))
    ap.add_argument('--dl', default=os.path.join(os.path.dirname(REPO), 'dl'))
    ap.add_argument('--site', default=os.path.join(REPO, 'site', 'data'))
    a = ap.parse_args()
    out = os.path.join(a.site, 'lexica')
    done = set()
    for lang in a.only.split(','):
        mod = importlib.import_module('lexica.' + MODULES[lang])
        if MODULES[lang] == 'hebrew':
            if 'hebrew' in done:
                continue
            done.add('hebrew')
        mod.build(a.site, a.dl, out)
    import lexica.index as idx
    idx.write_index(out, LANGS)


if __name__ == '__main__':
    main()

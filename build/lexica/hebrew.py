"""Biblical Hebrew (hbo) and Biblical Aramaic (arc) browse indexes and attested paradigms.

The entries themselves are the site's existing OSHB lexicon (site/data/lex/heb.json,
BDB in site/data/lex/bdb/); here we add per-letter headword lists and, for every
lemma, the table of forms it takes in the Masoretic Text with OSHB parsing.
A lemma is Aramaic when its BDB entry is in BDB's Aramaic section (ids x...) or
when it occurs only in Aramaic-tagged words.
"""
import collections
import glob
import json
import os
import re

from .common import LangWriter

HEB_ORDER = list('אבגדהוזחטיכלמנסעפצקרשת')


def lemkey(l):
    x = l.split('/')[-1].replace(' ', '').replace('+', '')
    return x if re.fullmatch(r'\d+[a-z]?', x) else ''


def build(site_data, dl, out_root):
    lex = json.load(open(os.path.join(site_data, 'lex/heb.json'), encoding='utf8'))
    L = lex['lemmas']
    para = collections.defaultdict(collections.Counter)
    lang_n = collections.defaultdict(collections.Counter)
    for fp in glob.glob(os.path.join(site_data, 'heb/*.json')):
        if os.path.basename(fp) in ('index.json', 'search.json'):
            continue
        d = json.load(open(fp, encoding='utf8'))
        for words in d['v'].values():
            for w in words:
                k = lemkey(w[1])
                if not k:
                    continue
                m = w[2]
                aram = m.startswith('A')
                head = m.split('/')[-1] if '/' in m else m
                # morph of the lemma segment: the segment whose index matches the lemma position
                segs = m.lstrip('AH').split('/')
                lsegs = w[1].split('/')
                seg = segs[len(lsegs) - 1] if len(segs) >= len(lsegs) else segs[-1]
                form = w[0].split('/')[len(lsegs) - 1] if len(w[0].split('/')) >= len(lsegs) else w[0]
                form = re.sub(r'[֑-ֽ֯׀׃-׆]', '', form)   # drop accents, keep vowels
                rest = '/'.join(segs[len(lsegs):])
                para[k][(form.replace('־', '').strip(), seg + ('/' + rest if rest else ''))] += 1
                lang_n[k]['A' if aram else 'H'] += 1
    for lang, name in (('hbo', 'Biblical Hebrew'), ('arc', 'Biblical Aramaic')):
        W = LangWriter(out_root, lang, {
            'name': name + ' · BDB', 'script': 'hebrew', 'dir': 'rtl', 'font': 'he', 'kind': 'oshb',
            'sources': [
                {'name': 'Brown–Driver–Briggs Hebrew and English Lexicon (1906)' + (' – Aramaic section' if lang == 'arc' else ''),
                 'by': 'Open Scriptures HebrewLexicon', 'url': 'https://github.com/openscriptures/HebrewLexicon', 'license': 'Public domain text; markup CC BY 4.0'},
                {'name': 'Attested forms: OSHB morphology of the WLC', 'by': 'Open Scriptures Hebrew Bible',
                 'url': 'https://github.com/openscriptures/morphhb', 'license': 'CC BY 4.0'},
            ],
            'columns': ['lemma', 'gloss', 'Strong'],
        })
        out_para = {}
        for k, l in sorted(L.items(), key=lambda kv: -kv[1][7]):
            word, xlit, pos, gloss, bdb, root, sdef, count = l
            is_ar = (bdb or '').startswith('x') or (lang_n[k]['A'] > 0 and lang_n[k]['H'] == 0)
            if is_ar != (lang == 'arc'):
                continue
            cons = re.sub(r'[^א-ת]', '', word)
            letter = cons[:1] or '?'
            g = gloss or (sdef or '').split('|')[0].split(';')[0].split(',')[0]
            i = W.add(word, g[:80], '', letter, (cons, word), extra=[k, bdb or '', count, pos, xlit])
            if para.get(k):
                out_para[k] = sorted([[f, m, n] for (f, m), n in para[k].items()], key=lambda x: (x[1], -x[2]))
        meta = W.write(HEB_ORDER, para=out_para, para_bucket=lambda k: int(re.match(r'\d+', k).group()) // 250)
        meta_para = meta
        print(lang, meta['n'], 'lemmas')

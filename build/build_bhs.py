"""BHS text and clause/phrase syntax from the ETCBC BHSA (Text-Fabric).

Source: https://github.com/ETCBC/bhsa (tf/2021), CC BY-NC 4.0.
Needs text-fabric (pip install text-fabric) and a clone of the BHSA data.

Writes
- site/data/bhs/<Book>.json + index.json: the BHS text (BHSA vocalization and
  accents), plain text corpus format, MT keys.
- site/data/heb/syntax.json + syntax.bin: BHSA syntax for every OSHB token, in the
  same token order as heb/search.bin (books in manifest order, verses in file order):
    syntax.bin = n bytes phrase function | n bytes phrase type | n bytes clause type |
                 n bytes clause relation | n bytes clause kind |
                 n uint16 LE clause id | n uint16 LE phrase id   (dense ids mod 65535, + 1; 0 = none)
  syntax.json = {"n":.., "fields":{"function":[codes], "phrase":[..], "clause":[..], "rela":[..], "kind":[..]}}
  Code 0 = no value (token not matched to the BHSA).
- site/data/syn/<Book>.json: the same per OSHB word, for the reader's word details:
  {"b":..,"codes":{"function":[..],"phrase":[..],"clause":[..],"rela":[..]},"v":{"1:1":[[fn,pt,ct,rl] or 0, ...]}}

BHSA splits prefixes (ו, ב, ה...) into words of their own; OSHB keeps them in one
word. Each BHSA word is placed in the OSHB word that holds its first consonant, and an
OSHB word takes the syntax of its last BHSA word (the head, e.g. the noun in בְּ/רֵאשִׁית).

Usage: python build/build_bhs.py --bhsa ~/src/bhsa/tf/2021
"""
import argparse
import json
import os
import re
import struct
import sys
import unicodedata

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from books import BOOKS, OSIS  # noqa: E402

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'site', 'data')
BHSA_BOOKS = ['Genesis', 'Exodus', 'Leviticus', 'Numeri', 'Deuteronomium', 'Josua', 'Judices', 'Samuel_I',
              'Samuel_II', 'Reges_I', 'Reges_II', 'Jesaia', 'Jeremia', 'Ezechiel', 'Hosea', 'Joel', 'Amos',
              'Obadia', 'Jona', 'Micha', 'Nahum', 'Habakuk', 'Zephania', 'Haggai', 'Sacharia', 'Maleachi',
              'Psalmi', 'Iob', 'Proverbia', 'Ruth', 'Canticum', 'Ecclesiastes', 'Threni', 'Esther', 'Daniel',
              'Esra', 'Nehemia', 'Chronica_I', 'Chronica_II']
BHSA2OSIS = {'Genesis': 'Gen', 'Exodus': 'Exod', 'Leviticus': 'Lev', 'Numeri': 'Num', 'Deuteronomium': 'Deut',
             'Josua': 'Josh', 'Judices': 'Judg', 'Samuel_I': '1Sam', 'Samuel_II': '2Sam', 'Reges_I': '1Kgs',
             'Reges_II': '2Kgs', 'Jesaia': 'Isa', 'Jeremia': 'Jer', 'Ezechiel': 'Ezek', 'Hosea': 'Hos',
             'Joel': 'Joel', 'Amos': 'Amos', 'Obadia': 'Obad', 'Jona': 'Jonah', 'Micha': 'Mic', 'Nahum': 'Nah',
             'Habakuk': 'Hab', 'Zephania': 'Zeph', 'Haggai': 'Hag', 'Sacharia': 'Zech', 'Maleachi': 'Mal',
             'Psalmi': 'Ps', 'Iob': 'Job', 'Proverbia': 'Prov', 'Ruth': 'Ruth', 'Canticum': 'Song',
             'Ecclesiastes': 'Eccl', 'Threni': 'Lam', 'Esther': 'Esth', 'Daniel': 'Dan', 'Esra': 'Ezra',
             'Nehemia': 'Neh', 'Chronica_I': '1Chr', 'Chronica_II': '2Chr'}
FINALS = str.maketrans('ךםןףץ', 'כמנפצ')


def cons(s):
    s = unicodedata.normalize('NFD', s)
    return ''.join(ch for ch in s if 'א' <= ch <= 'ת').translate(FINALS)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--bhsa', required=True, help='path to bhsa/tf/<version>')
    args = ap.parse_args()
    from tf.fabric import Fabric
    TF = Fabric(locations=args.bhsa, silent='deep')
    api = TF.load('book chapter verse g_cons_utf8 g_word_utf8 trailer_utf8 function typ rela kind', silent='deep')
    F, L = api.F, api.L

    fields = {k: [''] for k in ('function', 'phrase', 'clause', 'rela', 'kind')}
    fid = {k: {'': 0} for k in fields}

    def code(f, v):
        v = v or ''
        if v in ('NA', 'none'):
            v = ''
        if v not in fid[f]:
            fid[f][v] = len(fields[f]); fields[f].append(v)
        return fid[f][v]

    # BHSA per verse: list of (consonants, syntax tuple), and BHS text
    bhs = {}
    syn_of = {}
    for vn in F.otype.s('verse'):
        bk, c, v = L.u(vn, 'book')[0], F.chapter.v(vn), F.verse.v(vn)
        b = BHSA2OSIS[F.book.v(bk)]
        key = '%d:%d' % (c, v)
        words = L.d(vn, 'word')
        text = ''.join((F.g_word_utf8.v(w) or '') + (F.trailer_utf8.v(w) or '') for w in words).strip()
        bhs.setdefault(b, {})[key] = re.sub(r'\s+', ' ', text)
        row = []
        for w in words:
            ph = L.u(w, 'phrase')[0]
            cl = L.u(w, 'clause')[0]
            row.append((cons(F.g_cons_utf8.v(w) or ''), (
                code('function', F.function.v(ph)), code('phrase', F.typ.v(ph)), code('clause', F.typ.v(cl)),
                code('rela', F.rela.v(cl)), code('kind', F.kind.v(cl)), cl, ph)))
        syn_of[(b, key)] = row

    # map onto OSHB tokens
    man = json.load(open(os.path.join(DATA, 'heb', 'index.json'), encoding='utf-8'))
    cols = [bytearray() for _ in range(5)]
    cl_ids, ph_ids = [], []
    n = matched = 0
    per_book = {}
    for bi in [b['id'] for b in man['books']]:
        d = json.load(open(os.path.join(DATA, 'heb', bi + '.json'), encoding='utf-8'))
        pb = per_book.setdefault(bi, {})
        for key, words in d['v'].items():
            pv = pb.setdefault(key, [])
            row = syn_of.get((bi, key), [])
            # character offsets of BHSA words
            starts, pos = [], 0
            for cs, _ in row:
                starts.append(pos); pos += len(cs)
            bh = ''.join(cs for cs, _ in row)
            ospans, pos = [], 0
            for w in words:
                cw = cons(w[0].replace('/', ''))
                ospans.append((pos, pos + len(cw))); pos += len(cw)
            oh = ''.join(cons(w[0].replace('/', '')) for w in words)
            ok = bh == oh
            for wi, (s, e) in enumerate(ospans):
                head = None
                if ok:
                    for (cs, sy), st in zip(row, starts):
                        if cs and s <= st < e:
                            head = sy
                pv.append(list(head[:4]) if head else 0)
                if head:
                    matched += 1
                    for i in range(5):
                        cols[i].append(head[i])
                    cl_ids.append(head[5]); ph_ids.append(head[6])
                else:
                    for i in range(5):
                        cols[i].append(0)
                    cl_ids.append(0); ph_ids.append(0)
                n += 1
    with open(os.path.join(DATA, 'heb', 'syntax.bin'), 'wb') as f:
        for c in cols:
            f.write(bytes(c))
        # ids only need to tell neighbouring clauses/phrases apart, so number them densely
        # and keep 16 bits (0 = none)
        for ids in (cl_ids, ph_ids):
            dense = {}
            f.write(struct.pack('<%dH' % n, *[(dense.setdefault(x, len(dense) + 1) % 65535) + 1 if x else 0 for x in ids]))
    with open(os.path.join(DATA, 'heb', 'syntax.json'), 'w', encoding='utf-8') as f:
        json.dump({'n': n, 'fields': fields}, f, ensure_ascii=False, separators=(',', ':'))
    sd = os.path.join(DATA, 'syn')
    os.makedirs(sd, exist_ok=True)
    for bi, v in per_book.items():
        with open(os.path.join(sd, bi + '.json'), 'w', encoding='utf-8') as f:
            json.dump({'b': bi, 'codes': {k: fields[k] for k in ('function', 'phrase', 'clause', 'rela')}, 'v': v},
                      f, ensure_ascii=False, separators=(',', ':'))
    print('tokens', n, 'with syntax', matched, '(%.2f%%)' % (100 * matched / n), file=sys.stderr)

    # BHS text corpus
    od = os.path.join(DATA, 'bhs')
    os.makedirs(od, exist_ok=True)
    names = {b[0]: b[1] for b in BOOKS}
    books = []
    for b in OSIS:
        v = bhs.get(b)
        if not v:
            continue
        v = dict(sorted(v.items(), key=lambda kv: tuple(map(int, kv[0].split(':')))))
        with open(os.path.join(od, b + '.json'), 'w', encoding='utf-8') as f:
            json.dump({'b': b, 'v': v}, f, ensure_ascii=False, separators=(',', ':'))
        books.append({'id': b, 'name': names[b], 'mt': b, 'verses': len(v)})
    manifest = {
        'id': 'bhs', 'name': 'BHS (ETCBC BHSA)', 'lang': 'he', 'dir': 'rtl', 'script': 'hebrew', 'kind': 'text',
        'books': books, 'license': 'CC BY-NC 4.0', 'source': 'https://github.com/ETCBC/bhsa',
        'attribution': 'Biblia Hebraica Stuttgartensia Amstelodamensis (BHSA), ETCBC, Vrije Universiteit Amsterdam, '
                       'version 2021, doi:10.5281/zenodo.1007624. Text of the Biblia Hebraica Stuttgartensia '
                       'with the ETCBC linguistic database. The printed BHS apparatus is not included.',
        'notes': 'The BHS text with the ETCBC syntax. Clause and phrase syntax from this database is searchable '
                 'in the Hebrew Bible corpus with function:, phrase:, clause:, rela: and the @clause / @phrase '
                 'operators.',
    }
    with open(os.path.join(od, 'index.json'), 'w', encoding='utf-8') as f:
        json.dump(manifest, f, ensure_ascii=False, separators=(',', ':'))


if __name__ == '__main__':
    main()

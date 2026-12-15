"""Build compact search indexes for the tagged corpora (heb, lxx).

The browser downloads these instead of every book file when it searches:
  <corpus>/search.json  {"books":[...], "verses":[b,c,v,n, ...], "tf":[form...], "tl":[lemma...],
                          "tm":[morphIdx...], "lemmas":[...], "morphs":[...], "alt":[tok, tri, ...]}
  <corpus>/search.bin   3 bytes per token (little endian): index into the tf/tl/tm "triple" table
Hebrew forms keep vowels and '/' morpheme marks but drop cantillation (accents are shown in the reader).
"""
import json, os, re, sys, unicodedata

DATA = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..', 'site', 'data')
ACC = re.compile('[֑-ֽ֯׀׃-׆]')


def heb_form(s):
    return ACC.sub('', unicodedata.normalize('NFD', s)).replace(' ׀', '')


def lemma_key(l):
    if not l:
        return ''
    last = l.split('/')[-1].replace(' ', '').replace('+', '')
    return last if re.match(r'^\d+[a-z]?$', last) else ''


def build(cid):
    man = json.load(open(os.path.join(DATA, cid, 'index.json'), encoding='utf-8'))
    books = [b['id'] for b in man['books']]
    tri, tri_id = [], {}
    lemmas, lem_id = [''], {'': 0}
    morphs, mor_id = [''], {'': 0}
    verses, toks, alt = [], bytearray(), []

    def lid(x):
        if x not in lem_id:
            lem_id[x] = len(lemmas); lemmas.append(x)
        return lem_id[x]

    def mid(x):
        if x not in mor_id:
            mor_id[x] = len(morphs); morphs.append(x)
        return mor_id[x]

    def tid(f, l, m):
        k = (f, l, m)
        if k not in tri_id:
            tri_id[k] = len(tri); tri.append(k)
        return tri_id[k]

    n = 0
    for bi, b in enumerate(books):
        d = json.load(open(os.path.join(DATA, cid, b + '.json'), encoding='utf-8'))
        for key, words in d['v'].items():
            c, v = key.split(':')
            for w in words:
                if cid == 'heb':
                    t = tid(heb_form(w[0]), lid(lemma_key(w[1])), mid(w[2]))
                    if len(w) > 3 and isinstance(w[3], dict) and 'q' in w[3]:
                        q = w[3]['q']
                        alt += [n, tid(heb_form(q[0]), lid(lemma_key(q[1].split(' ')[-1])), mid(q[2].split(' ')[-1]))]
                else:
                    t = tid(w[0], lid(str(w[1])), mid(w[2] or ''))
                toks += t.to_bytes(3, 'little')
                n += 1
            verses += [bi, int(c), int(v), len(words)]
    out = {'books': books, 'verses': verses, 'tf': [x[0] for x in tri], 'tl': [x[1] for x in tri],
           'tm': [x[2] for x in tri], 'lemmas': lemmas, 'morphs': morphs, 'alt': alt, 'n': n}
    with open(os.path.join(DATA, cid, 'search.json'), 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    with open(os.path.join(DATA, cid, 'search.bin'), 'wb') as f:
        f.write(toks)
    print(cid, 'tokens', n, 'triples', len(tri), 'lemmas', len(lemmas), 'morphs', len(morphs))


for c in ('heb', 'lxx'):
    build(c)

"""Word alignment of the Septuagint to the Masoretic Text.

No openly licensed MT-LXX alignment exists (the CATSS parallel text is not openly
licensed), so this script learns one from the site's own data: the OSHB Hebrew
(lemmas and morphology) and the Rahlfs LXX (lemmas), paired verse by verse.

Method
- Hebrew side: one token per morpheme (prefix letters, lemma, pronominal suffix),
  each remembering the word it belongs to. Greek side: one token per word (lemma).
- IBM Model 1 in both directions, with a fast_align-style preference for the
  diagonal, trained with EM over every verse pair whose keys line up.
- Proper names that look alike (consonant skeletons) get a boost, since names are
  too rare for the model to learn.
- Viterbi links from both directions are symmetrized (intersection, then
  grow-diagonal from the union).
- Per Greek word: the Hebrew word it renders, or none (a plus). Per Hebrew word with
  nothing rendering it: a minus, but only when that lemma is normally rendered (so the
  object marker and the like don't count). A link whose pair is rarely seen elsewhere
  is marked "unusual" (seen once in the whole LXX, between common words), which points at a different Vorlage or a free rendering.

Output: site/data/align/<Book>.json
  {"b":"Gen","v":{"1:1":[A, M, P, U]}}
  A: for each LXX word, the index of the MT word it renders, or -1
  M: MT word indices with no rendering (minus in the LXX)
  P: LXX word indices with no MT counterpart (plus in the LXX)
  U: LXX word indices whose rendering is unusual for that Hebrew word
Trailing empty lists are dropped. Verses whose keys don't line up in content
(Jer 25-51, Exod 35-40, Prov 24-31, which keep LXX order) are skipped.

Usage: python build/build_align.py [--iters 5]
"""
import argparse
import json
import math
import os
import sys
from collections import defaultdict

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'site', 'data')
SKIP = {'Jer': range(25, 52), 'Exod': range(35, 41), 'Prov': range(24, 32)}
NULL = 0
LAMBDA = 4.0  # diagonal tension


def load(corpus, book):
    p = os.path.join(ROOT, corpus, book + '.json')
    if not os.path.exists(p):
        return None
    with open(p, encoding='utf-8') as f:
        return json.load(f)


GRK_CONS = dict(zip('βγδζθκλμνπρστφχψξ', 'bgdztklmnprstpkPX'))
HEB_CONS = dict(zip('בגדזטכךלמםנןסעפףצץקרשת', 'bgdztkklmmnns_ppsskrst'))


def skeleton(word, table):
    import unicodedata
    w = unicodedata.normalize('NFD', word.lower())
    out = ''.join(table.get(ch, '') for ch in w).replace('_', '')
    return out.replace('P', 'ps').replace('X', 'ks')


def lcs_ratio(a, b):
    if not a or not b:
        return 0.0
    dp = [[0] * (len(b) + 1) for _ in range(len(a) + 1)]
    for i in range(len(a) - 1, -1, -1):
        for j in range(len(b) - 1, -1, -1):
            dp[i][j] = dp[i + 1][j + 1] + 1 if a[i] == b[j] else max(dp[i + 1][j], dp[i][j + 1])
    return 2 * dp[0][0] / (len(a) + len(b))


def name_sim(hnames, gnames):
    """Similarity of proper names: {(heb tok i, grk tok j): 0..1} for pairs that look alike."""
    out = {}
    for i, hs in hnames.items():
        for j, gs in gnames.items():
            r = lcs_ratio(hs, gs)
            if r >= .6:
                out[(i, j)] = r
    return out


def heb_tokens(words):
    """Return (token strings, word index of each token, {token index: consonant skeleton of names})."""
    toks, widx, names = [], [], {}
    for wi, (surf, lemma, morph, *_) in enumerate(words):
        lem = lemma.split('/')
        mor = morph.split('/')
        srf = surf.split('/')
        li = 0
        for mi, m in enumerate(mor):
            if m.startswith('Np') and mi < len(srf):
                names[len(toks)] = skeleton(srf[mi], HEB_CONS)
            if m.startswith('S'):  # pronominal suffix, no lemma of its own
                toks.append('S:' + m[2:])
            else:
                l = lem[li] if li < len(lem) else '?'
                li += 1
                toks.append('H:' + l.split(' ')[0])
            widx.append(wi)
    return toks, widx, names


def grk_names(words):
    return {j: skeleton(w[0], GRK_CONS) for j, w in enumerate(words) if w[0][:1].isupper() and w[2].startswith('N')}


def grk_tokens(words):
    return ['G:%d' % w[1] for w in words]


class Model1:
    """IBM Model 1 with a diagonal prior. t[f][e] = p(f | e); e = 0 is NULL."""

    def __init__(self):
        self.t = None

    @staticmethod
    def prior(j, i, n, m):
        # i in 1..m (source), j in 0..n-1 (target)
        return math.exp(-LAMBDA * abs((j + .5) / n - (i - .5) / m))

    def train(self, pairs, iters):
        # pairs: list of (src ids, tgt ids); src gets NULL prepended
        t = defaultdict(lambda: defaultdict(lambda: 1.0))
        for it in range(iters):
            count = defaultdict(lambda: defaultdict(float))
            total = defaultdict(float)
            for src, tgt in pairs:
                m, n = len(src), len(tgt)
                for j, f in enumerate(tgt):
                    tf = t[f]
                    ps = [tf[NULL] * 0.08] + [tf[e] * self.prior(j, i + 1, n, m) for i, e in enumerate(src)]
                    z = sum(ps)
                    if z <= 0:
                        continue
                    cf = count[f]
                    cf[NULL] += ps[0] / z
                    total[NULL] += ps[0] / z
                    for i, e in enumerate(src):
                        c = ps[i + 1] / z
                        if c > 1e-4:
                            cf[e] += c
                            total[e] += c
            nt = defaultdict(lambda: defaultdict(lambda: 1e-6))
            for f, row in count.items():
                for e, c in row.items():
                    nt[f][e] = c / total[e]
            t = nt
            print('  iter', it + 1, file=sys.stderr)
        self.t = t

    def viterbi(self, src, tgt, boost=None):
        """boost: {(src i, tgt j): similarity} for names that look alike."""
        m, n = len(src), len(tgt)
        out = []
        for j, f in enumerate(tgt):
            tf = self.t[f]
            best, bi = tf[NULL] * 0.08, -1
            for i, e in enumerate(src):
                p = (tf[e] + (boost.get((i, j), 0) if boost else 0)) * self.prior(j, i + 1, n, m)
                if p > best:
                    best, bi = p, i
            out.append(bi)
        return out


def symmetrize(g2h, h2g, nh, ng):
    """g2h[j] = heb token i or -1; h2g[i] = greek j or -1. Returns set of (i, j)."""
    fwd = {(i, j) for j, i in enumerate(g2h) if i >= 0}
    bwd = {(i, j) for i, j in enumerate(h2g) if j >= 0}
    links = fwd & bwd
    union = fwd | bwd
    added = True
    while added:
        added = False
        for (i, j) in sorted(union - links):
            if any((i + di, j + dj) in links for di in (-1, 0, 1) for dj in (-1, 0, 1) if di or dj):
                hi = any(x == i for x, _ in links)
                gj = any(y == j for _, y in links)
                if not hi or not gj:
                    links.add((i, j))
                    added = True
    # final: unaligned words get their one-directional link
    for (i, j) in sorted(union - links):
        if not any(x == i for x, _ in links) and not any(y == j for _, y in links):
            links.add((i, j))
    return links


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--iters', type=int, default=5)
    args = ap.parse_args()

    man = json.load(open(os.path.join(ROOT, 'lxx', 'index.json'), encoding='utf-8'))
    books = [b['id'] for b in man['books'] if b.get('mt') == b['id']]

    # vocab ids
    vocab = {'<null>': 0}
    vid = lambda s: vocab.setdefault(s, len(vocab))
    verses = []  # (book, key, heb words, heb tok ids, heb widx, grk tok ids)
    for b in books:
        H, G = load('heb', b), load('lxx', b)
        if not H or not G:
            continue
        for k, gw in G['v'].items():
            c = int(k.split(':')[0])
            if b in SKIP and c in SKIP[b]:
                continue
            hw = H['v'].get(k)
            if not hw or not gw:
                continue
            ht, hx, hn = heb_tokens(hw)
            sim = name_sim(hn, grk_names(gw))
            verses.append((b, k, hw, [vid(x) for x in ht], hx, [vid(x) for x in grk_tokens(gw)], sim, set(hn)))
    print(len(verses), 'verse pairs', file=sys.stderr)

    print('training Greek|Hebrew', file=sys.stderr)
    gh = Model1(); gh.train([(v[3], v[5]) for v in verses], args.iters)
    print('training Hebrew|Greek', file=sys.stderr)
    hg = Model1(); hg.train([(v[5], v[3]) for v in verses], args.iters)

    # pass 1: links, and how often each lemma is rendered / each pair occurs
    results = []
    rendered = defaultdict(lambda: [0, 0])   # heb lemma tok -> [rendered, total]
    greek_linked = defaultdict(lambda: [0, 0])
    pair_n = defaultdict(int)
    for (b, k, hw, ht, hx, gt, sim, _) in verses:
        links = symmetrize(gh.viterbi(ht, gt, sim), hg.viterbi(gt, ht, {(j, i): r for (i, j), r in sim.items()}), len(ht), len(gt))
        results.append(links)
        hl = {i for i, _ in links}
        gl = {j for _, j in links}
        for i, e in enumerate(ht):
            rendered[e][1] += 1
            if i in hl:
                rendered[e][0] += 1
        for j, f in enumerate(gt):
            greek_linked[f][1] += 1
            if j in gl:
                greek_linked[f][0] += 1
        for i, j in links:
            pair_n[(ht[i], gt[j])] += 1

    inv = {v: k for k, v in vocab.items()}
    out = defaultdict(dict)
    stats = defaultdict(int)
    for (b, k, hw, ht, hx, gt, _, names), links in zip(verses, results):
        # Greek word -> MT word: the link to the token with the highest t
        A = []
        for j, f in enumerate(gt):
            cands = [i for i, jj in links if jj == j]
            if not cands:
                A.append(-1)
                continue
            i = max(cands, key=lambda i: gh.t[f][ht[i]])
            A.append(hx[i])
        # minus: MT word none of whose lemma tokens is rendered, and whose main lemma
        # is rendered at least 85% of the time elsewhere
        linked_w = {hx[i] for i, _ in links}
        M = []
        for wi in range(len(hw)):
            if wi in linked_w:
                continue
            toks = [ht[i] for i in range(len(ht)) if hx[i] == wi and inv[ht[i]].startswith('H:')]
            if not toks:
                continue
            main_tok = toks[-1]
            r, tot = rendered[main_tok]
            if tot >= 5 and r / tot >= .85:
                M.append(wi)
        # plus: Greek word with no link, whose lemma is normally linked
        P = []
        for j, f in enumerate(gt):
            if A[j] == -1:
                r, tot = greek_linked[f]
                if tot < 3 or r / tot >= .9:
                    P.append(j)
        # unusual: linked pair seen at most twice in the whole LXX, between content
        # words (lemma frequency >= 10 on both sides)
        U = []
        for i, j in links:
            e, f = ht[i], gt[j]
            if not inv[e].startswith('H:') or i in names:  # names are transliterated, not translated
                continue
            if pair_n[(e, f)] <= 2 and rendered[e][1] >= 10 and greek_linked[f][1] >= 10 and gh.t[f][e] < .02 and hg.t[e][f] < .02:
                if j not in U:
                    U.append(j)
        U.sort()
        row = [A, M, P, U]
        while len(row) > 1 and not row[-1]:
            row.pop()
        out[b][k] = row
        stats['M'] += len(M); stats['P'] += len(P); stats['U'] += len(U)
        stats['g'] += len(gt); stats['gl'] += sum(1 for a in A if a >= 0)

    od = os.path.join(ROOT, 'align')
    os.makedirs(od, exist_ok=True)
    for b, v in out.items():
        with open(os.path.join(od, b + '.json'), 'w', encoding='utf-8') as f:
            json.dump({'b': b, 'v': v}, f, ensure_ascii=False, separators=(',', ':'))
    print(dict(stats), 'Greek linked %.1f%%' % (100 * stats['gl'] / stats['g']), file=sys.stderr)


if __name__ == '__main__':
    main()

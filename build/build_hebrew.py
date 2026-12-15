"""Build the morphologically tagged Hebrew Bible (OSHB/WLC) and the Hebrew lexicon (BDB).

Usage:
  python build_hebrew.py --wlc SRC/morphhb/wlc --lex SRC/HebrewLexicon --out site/data

Outputs
  heb/<Book>.json   {"b":..,"v":{"1:1":[word,...]},"seg":{"1:1":"p"|"s"}}
                    word = [text, lemma, morph] or [text, lemma, morph, extra]
                    text keeps vowels+accents; '/' marks morpheme boundaries; a
                    trailing '־' marks maqqef.  extra = {"q":[qere text, lemma, morph]}
                    for ketiv words, {"n":[notes]} for OSHB BHS/L notes.
  heb/index.json    corpus manifest
  lex/heb.json      {lemmaKey: [word, xlit, pos, gloss, bdbId, rootKey, strongDef]}
                    rootKey is a LexicalIndex id; roots in "roots": {id: [word, gloss]}
  lex/bdb/<x>.json  {bdbId: html} split by the BDB part letter (a..v)
"""
import argparse, json, os, re, sys, collections
from lxml import etree

sys.path.insert(0, os.path.dirname(__file__))
from books import BOOKS, OSIS

OS = '{http://www.bibletechnologies.net/2003/OSIS/namespace}'


def dump(obj, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, separators=(',', ':'))


def lemma_key(lemma):
    """'c/d/1254 a' -> '1254a'; returns '' if no numeric lemma."""
    if not lemma:
        return ''
    last = lemma.split('/')[-1].replace(' ', '').replace('+', '')
    return last if re.match(r'^\d+[a-z]?$', last) else ''


def text_of(el):
    return ''.join(el.itertext())


def build_heb(wlc, out):
    manifest_books = []
    lemma_counts = collections.Counter()
    for osis in OSIS:
        tree = etree.parse(os.path.join(wlc, osis + '.xml'))
        verses, seg = {}, {}
        for v in tree.iter(OS + 'verse'):
            ref = v.get('osisID')  # Gen.1.1
            _, c, vn = ref.split('.')
            key = f'{c}:{vn}'
            words = []
            notes_pending = []
            for el in v:
                tag = el.tag.replace(OS, '')
                if tag == 'w':
                    t = text_of(el)
                    w = [t, el.get('lemma', ''), el.get('morph', '')[1:] if el.get('morph') else '']
                    lang = (el.get('morph') or 'H')[0]
                    if lang == 'A':
                        w[2] = 'A' + w[2]  # mark Aramaic morph with leading 'A'
                    if el.get('type') == 'x-ketiv':
                        w.append({'k': 1})
                    words.append(w)
                    lemma_counts[lemma_key(w[1])] += 1
                elif tag == 'seg':
                    st = el.get('type')
                    if st == 'x-maqqef' and words:
                        words[-1][0] += '־'
                    elif st in ('x-pe', 'x-samekh'):
                        seg[key] = 'p' if st == 'x-pe' else 's'
                    elif st == 'x-paseq' and words:
                        words[-1][0] += ' ׀'
                elif tag == 'note':
                    nt = el.get('type')
                    if nt == 'variant':
                        rdg = el.find(OS + 'rdg')
                        if rdg is not None and rdg.get('type') == 'x-qere' and words:
                            qs = rdg.findall(OS + 'w')
                            q = [' '.join(text_of(x) for x in qs), ' '.join(x.get('lemma', '') for x in qs),
                                 ' '.join((x.get('morph') or 'H')[1:] for x in qs)]
                            ex = words[-1][3] if len(words[-1]) > 3 else {}
                            ex['q'] = q
                            if len(words[-1]) == 3:
                                words[-1].append(ex)
                            # count qere lemmas too
                            for x in qs:
                                lemma_counts[lemma_key(x.get('lemma', ''))] += 0
                    elif nt == 'alternative':
                        rdg = el.find(OS + 'rdg')
                        if rdg is not None and words:
                            ex = words[-1][3] if len(words[-1]) > 3 else {}
                            ex.setdefault('n', []).append('Alternative accentuation: ' + text_of(rdg))
                            if len(words[-1]) == 3:
                                words[-1].append(ex)
                    elif nt == 'exegesis':
                        pass
                    else:
                        n = el.get('n')
                        txt = text_of(el).strip()
                        if txt.startswith('KJV:'):
                            continue
                        if words and txt:
                            ex = words[-1][3] if len(words[-1]) > 3 else {}
                            ex.setdefault('n', []).append(txt)
                            if len(words[-1]) == 3:
                                words[-1].append(ex)
            verses[key] = words
        dump({'b': osis, 'v': verses, 'seg': seg}, os.path.join(out, 'heb', osis + '.json'))
        bk = next(b for b in BOOKS if b[0] == osis)
        manifest_books.append({'id': osis, 'name': bk[1], 'he': bk[2], 'section': bk[3], 'mt': osis,
                               'verses': len(verses),
                               'chapters': max(int(k.split(':')[0]) for k in verses)})
        print(osis, len(verses), file=sys.stderr)
    dump({'id': 'heb', 'name': 'Hebrew Bible (WLC, OSHB morphology)', 'lang': 'he', 'dir': 'rtl', 'script': 'hebrew',
          'kind': 'morph', 'books': manifest_books,
          'license': 'WLC text: Public Domain; OSHB lemma & morphology: CC BY 4.0',
          'source': 'https://github.com/openscriptures/morphhb',
          'attribution': 'Open Scriptures Hebrew Bible (OSHB), based on the Westminster Leningrad Codex. Morphology © OSHB, CC BY 4.0.'},
         os.path.join(out, 'heb', 'index.json'))
    return lemma_counts


def build_lex(lexdir, out, lemma_counts):
    li = etree.parse(os.path.join(lexdir, 'LexicalIndex.xml'))
    ns = li.getroot().nsmap.get(None)
    q = (lambda t: '{%s}%s' % (ns, t)) if ns else (lambda t: t)
    entries, by_strong = {}, {}
    for e in li.iter(q('entry')):
        eid = e.get('id')
        w = e.find(q('w'))
        pos = e.find(q('pos'))
        d = e.find(q('def'))
        x = e.find(q('xref'))
        et = e.find(q('etym'))
        ent = {
            'w': w.text if w is not None else '', 'x': w.get('xlit', '') if w is not None else '',
            'pos': pos.text if pos is not None else '', 'def': d.text if d is not None else '',
            'bdb': x.get('bdb') if x is not None else None, 'strong': x.get('strong') if x is not None else None,
            'etype': et.get('type') if et is not None else None, 'etext': (et.text or '').strip() if et is not None else '',
            'eroot': et.get('root') if et is not None else None,
        }
        entries[eid] = ent
        if ent['strong']:
            for s in ent['strong'].split():
                by_strong.setdefault(s, eid)
    aug = {}
    ai = etree.parse(os.path.join(lexdir, 'AugIndex.xml'))
    for w in ai.iter():
        if isinstance(w.tag, str) and w.tag.endswith('w') and w.get('aug'):
            aug[w.get('aug')] = (w.text or '').strip()
    # Strong's dictionary for fallback glosses
    hs = etree.parse(os.path.join(lexdir, 'HebrewStrong.xml'))
    hns = hs.getroot().nsmap.get(None)
    hq = (lambda t: '{%s}%s' % (hns, t)) if hns else (lambda t: t)
    strong = {}
    for e in hs.iter(hq('entry')):
        sid = e.get('id', '')[1:]
        w = e.find(hq('w'))
        mean = e.find(hq('meaning'))
        usage = e.find(hq('usage'))
        strong[sid] = {
            'w': w.text if w is not None else '', 'x': w.get('xlit', '') if w is not None else '',
            'pos': w.get('pos', '') if w is not None else '',
            'mean': re.sub(r'\s+', ' ', ''.join(mean.itertext())).strip() if mean is not None else '',
            'usage': re.sub(r'\s+', ' ', ''.join(usage.itertext())).strip() if usage is not None else '',
        }

    def root_of(eid):
        e = entries.get(eid)
        if not e:
            return None
        if e['etype'] == 'main':
            return eid
        if e['etype'] == 'sub' and e['etext']:
            r = e['etext'].split(',')[0].strip()
            return r if r in entries else None
        return None

    lex, roots = {}, {}
    for key in sorted(k for k in lemma_counts if k):
        base = re.match(r'\d+', key).group()
        eid = aug.get(key) or aug.get(base) or by_strong.get(base)
        e = entries.get(eid) if eid else None
        s = strong.get(base, {})
        r = root_of(eid) if eid else None
        if r:
            re_ = entries[r]
            roots[r] = [re_['eroot'] or re_['w'], re_['def'] or '']
        lex[key] = [
            (e['w'] if e and e['w'] else s.get('w', '')),
            (e['x'] if e and e['x'] else s.get('x', '')),
            (e['pos'] if e else '') or s.get('pos', ''),
            (e['def'] if e and e['def'] else ''),
            e['bdb'] if e else None,
            r,
            (s.get('mean', '') + (' | KJV: ' + s['usage'] if s.get('usage') else '')).strip(' |'),
            lemma_counts[key],
        ]
    # keep the main lexicon small: short Strong's meaning here, full text in a separate file
    full = {}
    for k, v in lex.items():
        full[k] = v[6]
        short = v[6].split(' | KJV:')[0]
        v[6] = short if len(short) <= 90 else short[:87].rsplit(' ', 1)[0] + '…'
    dump(full, os.path.join(out, 'lex', 'heb-strong.json'))
    dump({'lemmas': lex, 'roots': roots,
          'fields': ['word', 'xlit', 'pos', 'gloss', 'bdb', 'root', 'strongDef', 'count'],
          'license': 'OSHB Hebrew Lexicon (CC BY 4.0); BDB and Strong text public domain',
          'source': 'https://github.com/openscriptures/HebrewLexicon'},
         os.path.join(out, 'lex', 'heb.json'))
    print('lemmas', len(lex), 'roots', len(roots), 'missing lex', sum(1 for v in lex.values() if not v[4]),
          file=sys.stderr)

    # BDB entries -> HTML, chunked by part letter
    bdb = etree.parse(os.path.join(lexdir, 'BrownDriverBriggs.xml'))
    bns = bdb.getroot().nsmap.get(None)
    strip = lambda t: t.split('}')[-1] if isinstance(t, str) else ''
    chunks = collections.defaultdict(dict)
    TAGMAP = {'w': 'span class="h"', 'def': 'b', 'pos': 'i class="pos"', 'em': 'em',
              'foreign': 'span class="fr"', 'stem': 'span class="stem"', 'asp': 'span class="asp"',
              'sense': 'span class="sense"'}

    def render(el):
        tag = strip(el.tag)
        inner = (el.text or '')
        inner = esc(inner)
        for ch in el:
            inner += render(ch) + esc(ch.tail or '')
        if tag in ('status', 'page'):
            return ''
        if tag == 'ref':
            return '<a class="ref" data-ref="%s">%s</a>' % (el.get('r', ''), inner)
        if tag == 'sense':
            n = el.get('n')
            return '<div class="sense">%s%s</div>' % (('<b class="sn">%s</b> ' % n) if n else '', inner)
        if tag in TAGMAP:
            open_ = TAGMAP[tag]
            close = open_.split()[0]
            if tag == 'w' and el.get('src'):
                open_ += ' data-bdb="%s"' % el.get('src')
            return '<%s>%s</%s>' % (open_, inner, close)
        return inner

    def esc(s):
        return s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')

    for e in bdb.iter():
        if strip(e.tag) == 'entry':
            eid = e.get('id')
            html = render(e)
            if e.get('type') == 'root':
                html = '<div class="root-entry">' + html + '</div>'
            html = re.sub(r'\s+', ' ', html).strip()
            chunks[eid.split('.')[0]][eid] = html
    for part, d in chunks.items():
        dump(d, os.path.join(out, 'lex', 'bdb', part + '.json'))
    print('bdb parts', len(chunks), sum(len(d) for d in chunks.values()), file=sys.stderr)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--wlc', default='/home/claude/src/morphhb/wlc')
    ap.add_argument('--lex', default='/home/claude/src/HebrewLexicon')
    ap.add_argument('--out', default=os.path.join(os.path.dirname(__file__), '..', 'site', 'data'))
    a = ap.parse_args()
    counts = build_heb(a.wlc, a.out)
    build_lex(a.lex, a.out, counts)

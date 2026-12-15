"""Replace the one-word OSHB/LexicalIndex glosses in site/data/lex/heb.json with the English
glosses of STEPBible's TBESH (Translators Brief lexicon of Extended Strongs for Hebrew), which
Tyndale House scholars wrote as translation glosses (ברא "to create", חסד "kindness", קדוש "holy")
rather than BDB's etymological first sense ("shape", "goodness", "sacred").

Source: https://github.com/STEPBible/STEPBible-Data (Lexicons/TBESH ...txt), CC BY 4.0,
Tyndale House Cambridge and STEPBible.org. Only the Gloss column is used. TBESH's "Meaning"
column comes from the Online Bible abridged BDB and is not used.

Changes to their data: a gloss like "truth: faithful" (a sub-meaning) is reduced to its head
("truth"); the sub-meanings are kept as alternative glosses for searching.

Writes, per lemma key: field 3 (gloss) = TBESH gloss, old gloss kept when TBESH has none;
field 8 (alt) = other TBESH and old glosses, '; '-separated, searched by gloss:.

Usage: python3 build/build_glosses.py path/to/TBESH.txt [site/data/lex/heb.json]
"""
import json
import re
import sys


def read_tbesh(path):
    """{ 'H1254a' : ['to create', ...] } in file order (first = main gloss)."""
    out = {}
    with open(path, encoding='utf-8-sig') as f:
        for line in f:
            p = line.rstrip('\n').split('\t')
            if len(p) < 7 or not re.match(r'^H\d+[a-zA-Z]?$', p[0]):
                continue
            g = re.sub(r'<[^>]+>', '', p[6]).strip()
            if g:
                out.setdefault(p[0], []).append(g)
    return out


def tidy(g):
    g = re.sub(r'\s+', ' ', g).strip(' ;,')
    return g


def main():
    tb = read_tbesh(sys.argv[1])
    path = sys.argv[2] if len(sys.argv) > 2 else 'site/data/lex/heb.json'
    with open(path, encoding='utf-8') as f:
        lex = json.load(f)
    hit = 0
    for key, v in lex['lemmas'].items():
        m = re.match(r'^(\d+)([a-z]?)$', key)
        if not m:
            continue
        n, letter = int(m.group(1)), m.group(2)
        cands = [f'H{n:04d}{letter}', f'H{n}{letter}', f'H{n:04d}{letter.upper()}']
        if not letter:
            cands += [f'H{n:04d}a', f'H{n:04d}A']
        gl = next((tb[c] for c in cands if c in tb), None)
        old = v[3] or ''
        alts = []
        if gl:
            heads = []
            for g in gl:
                head, _, sub = g.partition(': ')
                for x in (head, sub):
                    x = tidy(x)
                    # skip name-compound rows like "(LORD)-Elohe"
                    if x.startswith('(') and heads:
                        continue
                    if x and x.lower() not in (h.lower() for h in heads):
                        heads.append(x)
            v[3] = heads[0]
            alts = heads[1:]
            hit += 1
        if old and old.lower() != v[3].lower() and old.lower() not in (a.lower() for a in alts):
            alts.append(old)
        alt = '; '.join(alts)
        if len(v) < 9:
            v.extend([''] * (9 - len(v)))
        v[8] = alt
    fields = lex.get('fields', [])
    if len(fields) < 9:
        lex['fields'] = fields[:8] + ['altGloss']
    lex['glossSource'] = ('Glosses: STEPBible.org TBESH (Tyndale House Cambridge, CC BY 4.0), '
                          'https://github.com/STEPBible/STEPBible-Data; sub-meanings split into alternative glosses')
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(lex, f, ensure_ascii=False, separators=(',', ':'))
    print(f'{hit} of {len(lex["lemmas"])} lemmas glossed from TBESH', file=sys.stderr)


if __name__ == '__main__':
    main()

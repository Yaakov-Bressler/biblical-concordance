"""Write site/data/lex/heb-en.json: for each Hebrew lemma, the English words of its gloss,
Strong's definition and KJV renderings. The search worker loads it for gloss:/meaning: searches,
so "mercy" finds חסד (KJV: ... mercy ...) even when the short gloss says "goodness"."""
import json, os, re
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'site', 'data', 'lex')
strong = json.load(open(os.path.join(D, 'heb-strong.json'), encoding='utf-8'))
lem = json.load(open(os.path.join(D, 'heb.json'), encoding='utf-8'))['lemmas']
STOP = set('a an the of to and or in on by for as is be i e from with at it its his her their this that which into one who what used s etc see also'.split())
out = {}
for k, l in lem.items():
    txt = ' '.join(filter(None, [l[3] or '', strong.get(k) or l[6] or '']))
    ws = []
    for w in re.findall(r'[a-z]+', txt.lower()):
        if w not in STOP and len(w) > 1 and w not in ws:
            ws.append(w)
    out[k] = ' '.join(ws)
json.dump(out, open(os.path.join(D, 'heb-en.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(len(out), 'lemmas')

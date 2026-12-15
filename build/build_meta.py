"""Collect corpus manifests into site/data/corpora.json and MT chapter structure into structure.json."""
import json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from books import OSIS
data = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), '..', 'site', 'data')
ORDER = ['heb', 'bhs', 'mam', 'tg', 'tgpj', 'lxx', 'syr', 'vul', 'jps', 'kjv', 'bsb', 'asv', 'ylt', 'darby', 'rotherham', 'webster', 'geneva', 'bbe', 'wycliffe', 'web', 'dra', 'brenton', 'tgen', 'tgpjen', 'sp', 'dss', 'xref']
corpora = []
for cid in ORDER:
    p = os.path.join(data, cid, 'index.json')
    if os.path.exists(p):
        corpora.append(json.load(open(p, encoding='utf-8')))
structure = {}
for b in OSIS:
    d = json.load(open(os.path.join(data, 'heb', b + '.json'), encoding='utf-8'))
    counts = {}
    for k in d['v']:
        c, v = map(int, k.split(':'))
        counts[c] = max(counts.get(c, 0), v)
    structure[b] = [counts[c] for c in sorted(counts)]
w = lambda o, n: json.dump(o, open(os.path.join(data, n), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
w(corpora, 'corpora.json')
w(structure, 'structure.json')
print(len(corpora), 'corpora')

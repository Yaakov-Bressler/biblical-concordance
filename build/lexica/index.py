import json
import os

from .common import dump


def write_index(out, langs):
    """site/data/lexica/index.json: the languages and their metadata (without chunk tables)."""
    res = []
    for l in langs:
        p = os.path.join(out, l, 'meta.json')
        if not os.path.exists(p):
            continue
        m = json.load(open(p, encoding='utf8'))
        res.append({k: m[k] for k in ('id', 'name', 'script', 'dir', 'font', 'sources', 'n') if k in m})
    dump(os.path.join(out, 'index.json'), res)

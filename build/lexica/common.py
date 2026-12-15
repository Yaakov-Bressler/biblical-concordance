"""Shared helpers for the lexicon builders (see build/build_lexica.py).

Output layout for one language, under site/data/lexica/<lang>/ (see DATA_FORMAT.md):
  meta.json        name, sources, letters, entry-chunk boundaries
  list/<n>.json    headword rows for one letter: [[id, headword, gloss, extra...], ...]
  e/<n>.json       entries: {"<id>": [headword, gloss, html, extra...], ...}
  f/<key>.json     surface form -> analyses, bucketed by the form's first letter
  p/<n>.json       attested paradigm data per entry id (hbo/arc: per OSHB lemma key)
"""
import html
import json
import os
import re
import shutil
import unicodedata

CHUNK_BYTES = 90_000      # target size of an entry chunk (uncompressed)
PARA_BUCKET = 250         # entry ids per paradigm file


def dump(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', encoding='utf8') as f:
        json.dump(obj, f, ensure_ascii=False, separators=(',', ':'))


def nfc(s):
    return unicodedata.normalize('NFC', s)


def strip_marks(s):
    """Remove all combining marks (accents, vowel points)."""
    return ''.join(c for c in unicodedata.normalize('NFD', s) if not unicodedata.combining(c))


def squeeze(s):
    return re.sub(r'\s+', ' ', s).strip()


def esc(s):
    return html.escape(s, quote=False)


class LangWriter:
    """Collects entries for one language and writes the chunked files.

    Entries are added in id order (ids are 0..n-1). Each entry has a headword,
    a short gloss, a sort key, a letter label, an html body and optional extra
    list fields."""

    def __init__(self, out_root, lang, meta):
        self.dir = os.path.join(out_root, lang)
        self.meta = dict(meta, id=lang)
        self.rows = []      # (id, letter, sortkey, [id, hw, gloss, *extra])
        self.bodies = []

    def add(self, hw, gloss, body, letter, sortkey, extra=()):
        i = len(self.bodies)
        self.bodies.append([hw, gloss, body, *extra])
        self.rows.append((letter, sortkey, [i, hw, gloss, *extra]))
        return i

    def write(self, letter_order, forms=None, para=None, form_key=None, para_bucket=None):
        if os.path.isdir(self.dir):
            shutil.rmtree(self.dir)
        # entry chunks by id range
        chunks, cur, size, start = [], {}, 0, 0
        for i, b in enumerate(self.bodies):
            n = len(b[2]) + len(b[0]) + len(b[1]) + 20
            if cur and size + n > CHUNK_BYTES:
                chunks.append((start, cur)); cur, size, start = {}, 0, i
            cur[str(i)] = b; size += n
        if cur:
            chunks.append((start, cur))
        for n, (_, c) in enumerate(chunks):
            dump(os.path.join(self.dir, 'e', f'{n}.json'), c)
        # headword lists per letter
        by = {}
        for letter, sk, row in self.rows:
            by.setdefault(letter, []).append((sk, row))
        letters = []
        order = [l for l in letter_order if l in by] + sorted(l for l in by if l not in letter_order)
        for n, l in enumerate(order):
            rows = [r for _, r in sorted(by[l], key=lambda x: x[0])]
            dump(os.path.join(self.dir, 'list', f'{n}.json'), rows)
            letters.append([l, len(rows)])
        meta = dict(self.meta, n=len(self.bodies), letters=letters, chunks=[s for s, _ in chunks])
        if forms is not None:
            buckets = {}
            for form, v in forms.items():
                buckets.setdefault(form_key(form), {})[form] = v
            for k, d in buckets.items():
                dump(os.path.join(self.dir, 'f', f'{k}.json'), d)
            meta['formBuckets'] = sorted(buckets)
        if para:
            files = {}
            pb = para_bucket or (lambda i: int(i) // PARA_BUCKET)
            for i, v in para.items():
                files.setdefault(pb(i), {})[str(i)] = v
            for k, d in files.items():
                dump(os.path.join(self.dir, 'p', f'{k}.json'), d)
            meta['paraBucket'] = PARA_BUCKET
        dump(os.path.join(self.dir, 'meta.json'), meta)
        return meta


def dir_size(path):
    t = 0
    for r, _, fs in os.walk(path):
        for f in fs:
            t += os.path.getsize(os.path.join(r, f))
    return t

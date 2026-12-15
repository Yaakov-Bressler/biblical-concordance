"""Download Targum and JPS 1917 texts from the public Sefaria export bucket.
Usage: python fetch_sefaria.py SEFARIA_EXPORT_DIR OUT_DIR
Keeps per-version license info in OUT_DIR/manifest.json."""
import json, sys, os, urllib.request
src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
books = json.load(open(os.path.join(src, 'books.json')))['books']
want = []
for b in books:
    c = b['categories']
    if b['versionTitle'] == 'merged':
        continue
    if 'Targum' in c and b['language'] == 'Hebrew':
        want.append(b)
    elif 'Targum' in c and b['language'] == 'English':
        want.append(b)
    elif c[:1] == ['Tanakh'] and 'Targum' not in c and b['language'] == 'English' and b['versionTitle'] == 'The Holy Scriptures A New Translation JPS 1917':
        want.append(b)
manifest = []
for b in want:
    fn = (b['title'] + '__' + b['language'] + '__' + b['versionTitle']).replace('/', '_')[:180] + '.json'
    p = os.path.join(out, fn)
    if not os.path.exists(p):
        try:
            urllib.request.urlretrieve(b['json_url'], p)
        except Exception as e:
            print('FAIL', fn, e); continue
    d = json.load(open(p))
    manifest.append({'file': fn, 'title': b['title'], 'language': b['language'], 'versionTitle': b['versionTitle'],
                     'categories': b['categories'], 'license': d.get('license'), 'versionSource': d.get('versionSource')})
json.dump(manifest, open(os.path.join(out, 'manifest.json'), 'w'), ensure_ascii=False, indent=1)
print(len(manifest))

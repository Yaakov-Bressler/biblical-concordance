"""Minimal Text-Fabric (.tf) node-feature reader, so the build needs no text-fabric install."""
def read_tf(path):
    """Minimal Text-Fabric node feature reader -> dict node->value"""
    out = {}
    with open(path, encoding='utf8') as f:
        lines = f.read().split('\n')
    i = 0
    while i < len(lines) and lines[i].startswith('@'): i += 1
    i += 1  # blank line
    n = 1
    for ln in lines[i:]:
        if ln == '' : n += 1; continue
        if '\t' in ln:
            spec, val = ln.split('\t', 1)
            nodes = []
            for part in spec.split(','):
                if '-' in part:
                    a, b = part.split('-'); nodes += range(int(a), int(b) + 1)
                elif part: nodes.append(int(part))
            for x in nodes: out[x] = val
            n = (nodes[-1] if nodes else n) + 1
        else:
            out[n] = ln; n += 1
    return out
def otypes(path):
    """otype.tf: returns list of (start,end,type)"""
    res = []
    for ln in open(path, encoding='utf8'):
        if ln.startswith('@') or not ln.strip(): continue
        if '\t' in ln:
            spec, t = ln.rstrip('\n').split('\t')
            a, b = (spec.split('-') + [spec])[:2]
            res.append((int(a), int(b), t))
        else:
            res.append((None, None, ln.strip()))
    return res

"""Turn TEI dictionary markup (Perseus LSJ / Lewis & Short, Abbott-Smith) into compact HTML."""
import re
from lxml import etree

from .common import esc

try:
    import betacode.conv as _bc
except ImportError:  # pragma: no cover
    _bc = None


def beta(s):
    if not s or _bc is None:
        return s
    # keep trailing punctuation/spaces; betacode lib handles final sigma
    try:
        return _bc.beta_to_uni(s)
    except Exception:
        return s


def _local(tag):
    return tag.split('}')[-1] if isinstance(tag, str) else ''


class TeiHtml:
    """Recursive converter. `greek_beta`: Greek text in lang="greek" is Beta Code."""

    def __init__(self, greek_beta=False, max_level=3):
        self.greek_beta = greek_beta
        self.max_level = max_level

    def text(self, el, greek):
        return esc(beta(el) if (greek and self.greek_beta) else el)

    def conv(self, el, greek=False):
        tag = _local(el.tag)
        lang = el.get('lang') or el.get('{http://www.w3.org/XML/1998/namespace}lang') or ''
        g = greek or lang in ('greek', 'grc')
        if lang in ('la', 'lat', 'en', 'eng'):
            g = False
        inner = ''
        if el.text:
            inner += self.text(el.text, g)
        for ch in el:
            inner += self.conv(ch, g)
            if ch.tail:
                inner += self.text(ch.tail, g)
        inner = re.sub(r'\s+', ' ', inner)
        if tag in ('orth',):
            return f'<b class="{"g" if g else "o"}">{inner}</b>'
        if tag in ('foreign', 'quote') and g:
            return f'<span class="g">{inner}</span>'
        if tag in ('tr', 'gloss', 'hi', 'emph', 'def') and (tag != 'hi' or 'ital' in (el.get('rend') or 'ital')):
            return f'<i>{inner}</i>'
        if tag == 'sense':
            n = el.get('n') or ''
            lvl = el.get('level') or '1'
            num = f'<b class="sn">{esc(n)}</b> ' if n and n not in ('0',) else ''
            return f'<div class="s l{min(int(lvl) if lvl.isdigit() else 1, self.max_level)}">{num}{inner.strip()}</div>'
        if tag == 'bibl':
            return f'<span class="bb">{inner.strip()}</span>'
        if tag in ('etym',):
            return f'<span class="et">{inner}</span>'
        if tag in ('pos', 'itype', 'gen', 'gramGrp', 'case', 'mood', 'tns', 'number', 'per', 'subc', 'usg'):
            return f'<span class="gr">{inner}</span>'
        if tag in ('lb',):
            return ' '
        if tag in ('note',) and el.get('type') == 'editorial':
            return ''
        return inner


def entry_html(el, greek_beta=False):
    h = TeiHtml(greek_beta).conv(el)
    h = re.sub(r'\s+', ' ', h)
    h = re.sub(r'\s+([,.;:)])', r'\1', h)
    return h.strip()


def iter_entries(path, tag='entryFree'):
    for _, el in etree.iterparse(path, events=('end',), tag=('{*}' + tag, tag), recover=True, huge_tree=True):
        yield el
        el.clear()

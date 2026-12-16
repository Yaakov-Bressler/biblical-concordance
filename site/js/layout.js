/* Mikra Concordance: workspace layout.
   Panes (results, reader, side) can be resized by dragging the bars between them, collapsed to a
   strip, maximized, hidden, rearranged by dragging their ⠿ handle, and stacked or set side by side.
   Reader views (Parallel, Witnesses, Lexicon, …) can be dragged into a side pane so two are shown at
   once. Everything is saved in localStorage. On narrow screens the panes simply stack. */
'use strict';
window.Layout = (() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const KEY = 'mikra.layout';
  const PANES = ['results', 'reader', 'side'];
  const NAMES = { results: 'Results', reader: 'Reader', side: 'Side pane' };
  const VIEWS = ['parallel', 'witness', 'lexicon', 'xref', 'tools'];
  const VNAMES = { parallel: 'Parallel', witness: 'Witnesses', lexicon: 'Lexicon', xref: 'Cross-refs', tools: 'Passage tools' };
  const DEF = () => ({ orient: 'row', order: PANES.slice(), grow: { results: 1, reader: 1, side: 0.75 }, collapsed: {}, hidden: {}, max: null, side: [], details: true });
  let L = DEF();
  try { L = Object.assign(DEF(), JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* keep defaults */ }
  if (!PANES.every(p => L.order.includes(p))) L.order = PANES.slice();
  L.side = L.side.filter(v => VIEWS.includes(v));
  let onViews = () => {}, onPanes = () => {}, onReflow = () => {};
  const save = () => localStorage.setItem(KEY, JSON.stringify(L));
  const narrow = () => matchMedia('(max-width: 900px)').matches;
  const pane = id => document.getElementById(id);
  // the phone view (body.phone, set by app.js) shows one pane at a time, so side-pane views fold back into the reader
  const phone = () => document.body.classList.contains('phone');
  const SIDE = () => (phone() ? [] : L.side);
  const sideOpen = () => SIDE().length > 0 && !L.hidden.side;
  const visible = id => (id === 'side' ? SIDE().length > 0 && !L.hidden.side : phone() || !L.hidden[id]) && (phone() || !L.max || L.max === id);

  function apply() {
    const main = $('#main');
    main.classList.toggle('stacked', L.orient === 'col');
    main.classList.toggle('row', L.orient !== 'col');
    $$('.split', main).forEach(s => s.remove());
    const shown = L.order.filter(visible);
    L.order.forEach((id, i) => {
      const el = pane(id);
      el.style.order = i * 2;
      el.hidden = !shown.includes(id);
      const col = !!L.collapsed[id] && !L.max && shown.length > 1 && !phone();
      el.classList.toggle('collapsed', col);
      el.classList.toggle('maxed', L.max === id);
      el.style.setProperty('--grow', L.grow[id] || 1);
      const mn = $('.pc-min', el); if (mn) { mn.textContent = col ? '▸' : '–'; mn.title = col ? `Expand the ${NAMES[id].toLowerCase()}` : `Collapse the ${NAMES[id].toLowerCase()} to a strip`; }
      const mx = $('.pc-max', el); if (mx) { mx.textContent = L.max === id ? '⤡' : '⤢'; mx.title = L.max === id ? 'Restore the other panes' : `Maximize the ${NAMES[id].toLowerCase()}`; }
    });
    for (let i = 0; i < shown.length - 1; i++) {
      const a = shown[i], b = shown[i + 1];
      const s = document.createElement('div');
      s.className = 'split';
      s.dataset.a = a; s.dataset.b = b;
      s.style.order = L.order.indexOf(a) * 2 + 1;
      const fixed = L.collapsed[a] || L.collapsed[b];
      if (fixed) s.classList.add('fixed');
      else { s.tabIndex = 0; s.setAttribute('role', 'separator'); s.title = 'Drag to resize · double-click to make equal · arrow keys work too'; }
      main.appendChild(s);
    }
    // reader views: put each view's tab button in the zone that holds it
    const zr = $('#reader .zone-views'), zs = $('#side .zone-views');
    VIEWS.forEach(v => { const b = $(`[data-rtab="${v}"]`); if (b) (SIDE().includes(v) ? zs : zr).appendChild(b); });
    $('#details').hidden = !L.details;
    save();
    onPanes();
  }

  /* ---------- resizing ---------- */
  function startDrag(e) {
    const s = e.target.closest('.split'); if (!s || s.classList.contains('fixed') || narrow()) return;
    e.preventDefault();
    const A = pane(s.dataset.a), B = pane(s.dataset.b), row = L.orient !== 'col';
    const ra = A.getBoundingClientRect(), rb = B.getBoundingClientRect();
    const start = row ? ra.left : ra.top, total = row ? ra.width + rb.width : ra.height + rb.height;
    const G = (L.grow[s.dataset.a] || 1) + (L.grow[s.dataset.b] || 1);
    const MIN = row ? 180 : 90;
    s.setPointerCapture(e.pointerId);
    s.classList.add('drag'); document.body.classList.add('resizing');
    const move = ev => {
      const na = Math.min(total - MIN, Math.max(MIN, (row ? ev.clientX : ev.clientY) - start));
      L.grow[s.dataset.a] = G * na / total; L.grow[s.dataset.b] = G - L.grow[s.dataset.a];
      A.style.setProperty('--grow', L.grow[s.dataset.a]); B.style.setProperty('--grow', L.grow[s.dataset.b]);
    };
    const up = () => { s.removeEventListener('pointermove', move); s.removeEventListener('pointerup', up); s.classList.remove('drag'); document.body.classList.remove('resizing'); save(); };
    s.addEventListener('pointermove', move); s.addEventListener('pointerup', up);
  }
  function nudge(s, d) {
    const a = s.dataset.a, b = s.dataset.b, G = (L.grow[a] || 1) + (L.grow[b] || 1);
    L.grow[a] = Math.min(G * 0.85, Math.max(G * 0.15, (L.grow[a] || 1) + d * G));
    L.grow[b] = G - L.grow[a];
    apply();
    const n = $(`.split[data-a="${a}"][data-b="${b}"]`); if (n) n.focus();
  }

  /* ---------- pane header controls ---------- */
  function decorate() {
    for (const id of PANES) {
      const hd = $('.pane-tabs', pane(id));
      hd.insertAdjacentHTML('afterbegin', `<span class="pane-grip" draggable="true" title="Drag onto another pane to swap places">⠿</span><span class="pane-title">${NAMES[id]}</span>`);
      const ctl = document.createElement('span');
      ctl.className = 'pane-ctl';
      ctl.innerHTML = (id === 'reader' ? '<button class="pc pc-side" title="Show this view in a side pane, next to the others">⇥</button>' : '')
        + (id === 'side' ? '<button class="pc pc-back" title="Move this view back into the reader">⇤</button>' : '')
        + '<button class="pc pc-min"></button><button class="pc pc-max"></button>'
        + (id === 'side' ? '<button class="pc pc-close" title="Close the side pane (its views go back to the reader)">×</button>' : '');
      hd.appendChild(ctl);
    }
    $('#details').insertAdjacentHTML('beforeend', '<button class="pc pc-det" title="Hide the details bar (bring it back under Layout)">×</button>');
  }
  const activeView = zone => { const b = $(`#${zone} .zone-views [data-rtab].on`) || $(`#${zone} .zone-views [data-rtab]:not([hidden])`); return b && b.dataset.rtab; };
  function moveView(v, to) {
    if (!VIEWS.includes(v)) return;
    L.side = L.side.filter(x => x !== v);
    if (to === 'side') { L.side.push(v); L.hidden.side = false; L.collapsed.side = false; if (L.max && L.max !== 'side') L.max = null; }
    // never leave the reader empty: if everything went to the side, bring Parallel back
    if (VIEWS.every(x => L.side.includes(x))) L.side = L.side.filter(x => x !== 'parallel');
    apply();
    onViews(v, to);
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('.pc');
    const p = e.target.closest('.pane');
    if (b) {
      e.stopPropagation();
      if (b.classList.contains('pc-det')) { L.details = false; return apply(); }
      const id = p.id;
      if (b.classList.contains('pc-min')) { L.collapsed[id] = !L.collapsed[id]; if (L.max) L.max = null; }
      else if (b.classList.contains('pc-max')) { L.max = L.max === id ? null : id; L.collapsed[id] = false; }
      else if (b.classList.contains('pc-close')) { const vs = L.side.slice(); L.side = []; apply(); vs.forEach(v => onViews(v, 'reader')); return; }
      else if (b.classList.contains('pc-side')) { const v = activeView('reader'); if (v) moveView(v, 'side'); return; }
      else if (b.classList.contains('pc-back')) { const v = activeView('side'); if (v) moveView(v, 'reader'); return; }
      return apply();
    }
    // a click anywhere on a collapsed pane's strip expands it
    if (p && p.classList.contains('collapsed') && e.target.closest('.pane-tabs')) { L.collapsed[p.id] = false; apply(); }
  }, true);

  /* ---------- drag and drop: panes and views ---------- */
  let dragging = null;
  document.addEventListener('dragstart', e => {
    const g = e.target.closest && e.target.closest('.pane-grip');
    const v = e.target.closest && e.target.closest('[data-rtab]');
    if (g) { dragging = { pane: g.closest('.pane').id }; e.dataTransfer.setData('text/plain', 'pane'); e.dataTransfer.setDragImage(g.closest('.pane-tabs'), 20, 15); document.body.classList.add('dragging-pane'); }
    else if (v) { dragging = { view: v.dataset.rtab, from: v.closest('.pane').id }; e.dataTransfer.setData('text/plain', 'view'); document.body.classList.add('dragging-view'); if (!sideOpen()) $('#sideDrop').hidden = false; }
    else return;
    e.dataTransfer.effectAllowed = 'move';
  });
  const target = e => {
    if (!dragging) return null;
    if (dragging.pane) { const p = e.target.closest('.pane'); return p && p.id !== dragging.pane ? p : null; }
    if (e.target.closest('#sideDrop')) return $('#sideDrop');
    const p = e.target.closest('#reader, #side');
    return p && p.id !== dragging.from ? p : null;
  };
  document.addEventListener('dragover', e => {
    $$('.drop-on').forEach(x => x.classList.remove('drop-on'));
    const t = target(e); if (!t) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move'; t.classList.add('drop-on');
  });
  document.addEventListener('drop', e => {
    const t = target(e); if (!t) return;
    e.preventDefault();
    if (dragging.pane) {
      const i = L.order.indexOf(dragging.pane), j = L.order.indexOf(t.id);
      [L.order[i], L.order[j]] = [L.order[j], L.order[i]];
      apply();
    } else moveView(dragging.view, t.id === 'reader' ? 'reader' : 'side');
  });
  document.addEventListener('dragend', () => { dragging = null; $('#sideDrop').hidden = true; $$('.drop-on').forEach(x => x.classList.remove('drop-on')); document.body.classList.remove('dragging-pane', 'dragging-view'); });

  /* ---------- Layout menu ---------- */
  const PRESETS = {
    default: { label: 'Concordance + reader', set: () => Object.assign(L, { orient: 'row', order: PANES.slice(), grow: { results: 1, reader: 1, side: 0.75 }, collapsed: {}, hidden: {}, max: null, side: [] }) },
    study: { label: 'Study: lexicon beside the text', set: () => Object.assign(L, { orient: 'row', collapsed: {}, hidden: {}, max: null, side: ['lexicon'], grow: { results: 0.9, reader: 1.1, side: 0.8 } }) },
    witness: { label: 'Text criticism: witnesses beside the text', set: () => Object.assign(L, { orient: 'row', collapsed: {}, hidden: {}, max: null, side: ['witness', 'tools'], grow: { results: 0.8, reader: 1, side: 1 } }) },
    read: { label: 'Reading: reader only', set: () => Object.assign(L, { collapsed: { results: true }, hidden: {}, max: null }) },
  };
  function openMenu(btn) {
    const pop = $('#layoutPop');
    const ck = (k, label, on, dis) => `<label><input type="checkbox" data-k="${k}" ${on ? 'checked' : ''} ${dis ? 'disabled' : ''}> ${label}</label>`;
    pop.innerHTML = `<h4>Arrangement</h4>
      <div class="lay-row"><button data-orient="row" class="${L.orient !== 'col' ? 'on' : ''}" title="Panes next to each other">▥ Side by side</button><button data-orient="col" class="${L.orient === 'col' ? 'on' : ''}" title="Panes above each other">☰ Stacked</button><button data-swap title="Swap the results and the reader">⇄ Swap</button></div>
      <h4>Show</h4>
      ${ck('results', 'Results', !L.hidden.results)}${ck('reader', 'Reader', !L.hidden.reader)}${ck('details', 'Details bar (word under the mouse)', L.details)}
      <h4>Side pane: show these views next to the reader</h4>
      ${VIEWS.map(v => `<label class="${['witness', 'tools'].includes(v) ? 'adv' : ''}"><input type="checkbox" data-view="${v}" ${L.side.includes(v) ? 'checked' : ''}> ${VNAMES[v]}</label>`).join('')}
      <h4>Presets</h4>
      <div class="lay-presets">${Object.entries(PRESETS).map(([k, p]) => `<button data-preset="${k}">${p.label}</button>`).join('')}</div>
      <p class="muted lay-tip">Drag the bars between panes to resize them. Drag a pane's ⠿ handle onto another pane to swap them. Drag a view's tab (Lexicon, Witnesses…) to the right edge to open it in the side pane. The – button collapses a pane; ⤢ maximizes it.</p>
      <button data-reset>Reset layout</button>`;
    pop.hidden = false;
    const r = btn.getBoundingClientRect();
    pop.style.top = (r.bottom + 6) + 'px';
    pop.style.left = Math.max(8, Math.min(window.innerWidth - pop.offsetWidth - 8, r.right - pop.offsetWidth)) + 'px';
    pop.onchange = e => {
      const k = e.target.dataset.k, v = e.target.dataset.view;
      if (k === 'details') L.details = e.target.checked;
      else if (k) { L.hidden[k] = !e.target.checked; if (!e.target.checked && L.max === k) L.max = null; if (PANES.every(p => !visible(p))) { L.hidden[k] = false; e.target.checked = true; } }
      if (v) return moveView(v, e.target.checked ? 'side' : 'reader');
      apply();
    };
    pop.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      const before = L.side.slice();
      if (b.dataset.orient) L.orient = b.dataset.orient;
      else if (b.dataset.swap !== undefined) { const i = L.order.indexOf('results'), j = L.order.indexOf('reader'); [L.order[i], L.order[j]] = [L.order[j], L.order[i]]; }
      else if (b.dataset.preset) PRESETS[b.dataset.preset].set();
      else if (b.dataset.reset !== undefined) { L = DEF(); }
      else return;
      apply();
      VIEWS.forEach(v => { if (before.includes(v) !== L.side.includes(v)) onViews(v, L.side.includes(v) ? 'side' : 'reader'); });
      openMenu(btn);
    };
  }
  document.addEventListener('click', e => {
    const pop = $('#layoutPop'); if (!pop) return;
    const btn = e.target.closest('#layoutBtn');
    if (btn) { if (pop.hidden) openMenu(btn); else pop.hidden = true; return; }
    if (!pop.hidden && !pop.contains(e.target)) pop.hidden = true;
  });

  function init(opts) {
    onViews = opts.onViews || onViews; onPanes = opts.onPanes || onPanes; onReflow = opts.onReflow || onReflow;
    let wasPhone = phone();
    new MutationObserver(() => { if (phone() !== wasPhone) { wasPhone = phone(); apply(); onReflow(); } }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    decorate();
    const main = $('#main');
    main.insertAdjacentHTML('beforeend', '<div id="sideDrop" hidden>Drop here to open it in a side pane</div>');
    main.addEventListener('pointerdown', startDrag);
    main.addEventListener('dblclick', e => { const s = e.target.closest('.split'); if (s && !s.classList.contains('fixed')) { const G = (L.grow[s.dataset.a] || 1) + (L.grow[s.dataset.b] || 1); L.grow[s.dataset.a] = L.grow[s.dataset.b] = G / 2; apply(); } });
    main.addEventListener('keydown', e => {
      const s = e.target.closest('.split'); if (!s) return;
      const d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
      if (d) { e.preventDefault(); e.stopPropagation(); nudge(s, d * 0.05); }
    });
    apply();
  }
  return {
    init,
    inSide: v => SIDE().includes(v),
    sideVisible: () => sideOpen() && !(L.max && L.max !== 'side'),
    moveView,
    expand: id => { if (L.collapsed[id] || L.hidden[id] || (L.max && L.max !== id)) { L.collapsed[id] = false; L.hidden[id] = false; if (L.max && L.max !== id) L.max = null; apply(); } },
    toggleCollapse: id => { L.collapsed[id] = !L.collapsed[id]; if (L.max) L.max = null; apply(); },
    toggleMax: id => { L.max = L.max === id ? null : id; L.collapsed[id] = false; apply(); },
  };
})();

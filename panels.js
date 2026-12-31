// Panels that dock: drag a panel's tab to move it, drag the lines between panels to resize them, switch any of them off.
// Layout is the arrangement and has no DOM in it, so it is tested in Node. dock() draws one on a page.
(function (root) {
'use strict';
// A node is a leaf { tabs: [id], at: id } or a split { dir: 'row' | 'col', kids: [node], sizes: [number] }.
// A panel that is switched off keeps its place in the tree, so it comes back where it was.
class Layout {
  constructor(tree, off = []) { this.root = tree; this.off = new Set(off); this.tidy(); }
  static load(saved, first, ids) { // a saved arrangement, if it still makes sense
    const l = new Layout(JSON.parse(JSON.stringify(first.root)), first.off);
    try {
      const seen = new Set(), ok = n => {
        if (Array.isArray(n.tabs)) { const tabs = n.tabs.filter(t => ids.includes(t) && !seen.has(t) && seen.add(t)); return { tabs, at: n.at }; }
        if (!['row', 'col'].includes(n.dir) || !Array.isArray(n.kids)) throw 0;
        return { dir: n.dir, kids: n.kids.map(ok), sizes: n.kids.map((_, i) => n.sizes[i] > 0 && isFinite(n.sizes[i]) ? n.sizes[i] : 1) };
      };
      const tree = ok(saved.root); if (!seen.size) return l; const m = new Layout(tree, saved.off.filter(i => ids.includes(i)));
      for (const i of ids) if (!seen.has(i)) { // a panel added since goes behind a neighbour from the first layout, or along the right side
        const by = l.leaf(i)?.tabs.find(t => seen.has(t)), at = by && m.leaf(by).at; if (by) { m.stack(i, by); m.leaf(by).at = at; } else m.edge(i, 'right');
        seen.add(i); if (first.off.includes(i)) m.off.add(i);
      }
      return m;
    } catch { return l; }
  }
  save() { return { root: this.root, off: [...this.off] }; }
  leaves(n = this.root) { return n.tabs ? [n] : n.kids.flatMap(k => this.leaves(k)); }
  leaf(id) { return this.leaves().find(l => l.tabs.includes(id)); }
  on(id) { return !this.off.has(id); }
  tabs(leaf) { return leaf.tabs.filter(t => this.on(t)); }
  front(leaf) { const t = this.tabs(leaf); return t.includes(leaf.at) ? leaf.at : t[0]; }
  seen(n) { return n.tabs ? this.tabs(n).length > 0 : n.kids.some(k => this.seen(k)); }
  tidy() { // no empty leaves, no split of one, no row straight inside a row
    const go = n => {
      if (n.tabs) return n.tabs.length ? n : null;
      const kids = [], sizes = [];
      n.kids.forEach((k, i) => { const t = go(k); if (!t) return; const sum = t.dir === n.dir ? t.sizes.reduce((a, b) => a + b, 0) : 0; if (sum) t.kids.forEach((x, j) => { kids.push(x); sizes.push(n.sizes[i] * t.sizes[j] / sum); }); else { kids.push(t); sizes.push(n.sizes[i]); } });
      return kids.length > 1 ? { dir: n.dir, kids, sizes } : kids[0] || null;
    };
    this.root = go(this.root) || { tabs: [], at: null };
  }
  swap(n, to, at = this.root) { if (at === n) { this.root = to; return; } if (at.kids) { const i = at.kids.indexOf(n); if (i >= 0) at.kids[i] = to; else at.kids.forEach(k => this.swap(n, to, k)); } }
  take(id) { const l = this.leaf(id); if (l) l.tabs = l.tabs.filter(t => t !== id); }
  // Puts a panel in the same stack as another, before the tab `before` or at the end
  stack(id, by, before) {
    const l = this.leaf(by); if (id === before) before = l.tabs[l.tabs.indexOf(id) + 1]; this.take(id); const i = l.tabs.indexOf(before); l.tabs.splice(i < 0 ? l.tabs.length : i, 0, id); l.at = id; this.off.delete(id); this.tidy();
  }
  // Puts a panel on one side of the stack another is in
  beside(id, by, side) {
    const l = this.leaf(by); if (l.tabs.length === 1 && l.tabs[0] === id) return; this.take(id); this.off.delete(id);
    const me = { tabs: [id], at: id }, first = side === 'left' || side === 'top', old = { ...l };
    this.swap(l, { dir: side === 'left' || side === 'right' ? 'row' : 'col', kids: first ? [me, old] : [old, me], sizes: [1, 1] }); this.tidy();
  }
  // Puts a panel along one whole side of the window
  edge(id, side) {
    this.take(id); this.off.delete(id); this.tidy(); const me = { tabs: [id], at: id }, first = side === 'left' || side === 'top';
    this.root = this.root.tabs && !this.root.tabs.length ? me : { dir: side === 'left' || side === 'right' ? 'row' : 'col', kids: first ? [me, this.root] : [this.root, me], sizes: first ? [1, 3] : [3, 1] }; this.tidy();
  }
}

// panels: { id: { name, el, tab } }. A panel with `tab` is one of several of its kind: it can be closed for good, and has a + beside it.
// opts: narrow (a media query), strip (the panel that sits on top of others when narrow), strips (which others those are),
// before() and onlayout() around every redraw, onsave(layout), onpick(id) when a tab is chosen, onclose(id) and onmore(id) for the tabs.
function dock(box, panels, layout, opts) {
  const ids = () => Object.keys(panels), mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; if (tag === 'button') e.type = 'button'; return e; };
  const store = mk('div'); store.hidden = true; box.after(store); const nav = mk('nav', 'panelnav'); store.after(nav);
  const shade = mk('div', 'dropshade'), tag = mk('div', 'dragtag'); shade.hidden = tag.hidden = true; document.body.append(shade, tag);
  const narrow = matchMedia(opts.narrow); let one = null, places = [];
  const X = '<svg class="i" viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17"/></svg>';
  const shown = id => layout.on(id) && (narrow.matches ? id === one || (id === opts.strip && opts.strips.includes(one)) : layout.front(layout.leaf(id)) === id);
  const save = () => opts.onsave(layout.save());

  function draw() {
    opts.before();
    // Moving an element forgets how far it was scrolled and what had focus
    const at = document.activeElement, far = ids().flatMap(id => [panels[id].el, ...panels[id].el.querySelectorAll('*')]).filter(e => e.scrollTop || e.scrollLeft).map(e => [e, e.scrollTop, e.scrollLeft]);
    const slid = nav.scrollLeft; for (const id of ids()) store.append(panels[id].el); box.replaceChildren(); nav.replaceChildren(); places = []; nav.hidden = !narrow.matches;
    if (narrow.matches) drawNarrow(); else if (layout.seen(layout.root)) box.append(drawNode(layout.root)); else { const p = mk('p', 'nopanels', 'Every panel is off. Turn one on from the strip on the left.'); box.append(p); }
    for (const p of places) inView(p.strip, p.strip.querySelector('.front')); nav.scrollLeft = slid; inView(nav, nav.querySelector('.shut') || nav.querySelector('[aria-pressed=true]'));
    for (const [e, y, x] of far) { e.scrollTop = y; e.scrollLeft = x; }
    if (at && at !== document.activeElement && box.contains(at)) at.focus({ preventScroll: true });
    opts.onlayout();
  }
  function inView(row, e) { if (!e) return; const a = row.getBoundingClientRect(), b = e.getBoundingClientRect(), more = row.querySelector('.more')?.offsetWidth || 0; if (b.right > a.right - more) row.scrollLeft += b.right - a.right + more; if (b.left < a.left) row.scrollLeft -= a.left - b.left; }
  const more = id => { const b = mk('button', 'more', '+'); b.title = 'New tab'; b.setAttribute('aria-label', 'New tab'); b.onclick = () => opts.onmore(id); return b; };
  const shut = id => { const x = mk('button', 'shut'), v = panels[id].tab ? 'Close' : 'Hide'; x.innerHTML = X; x.setAttribute('aria-label', `${v} ${panels[id].name}`); x.onclick = () => close(id); return x; };
  const close = id => panels[id].tab ? opts.onclose(id) : api.hide(id), pick = (l, id) => { l.at = id; draw(); save(); opts.onpick(id); };
  function drawNarrow() { // one panel at a time, with the rest a tap away
    const l = layout.leaves().flatMap(x => layout.tabs(x)).filter(id => id !== opts.strip); if (!l.includes(one)) one = l[0] || null;
    if (shown(opts.strip)) { const s = mk('div', 'panelstrip'); s.append(panels[opts.strip].el); box.append(s); }
    if (one) { const b = mk('div', 'panelbody'); b.append(panels[one].el); box.append(b); }
    for (const id of l) { const b = mk('button', '', panels[id].name); b.setAttribute('aria-pressed', id === one); b.dataset.go = id; b.onclick = () => { one = id; draw(); opts.onpick(id); }; nav.append(b); if (id === one && panels[id].tab && l.filter(i => panels[i].tab).length > 1) nav.append(shut(id)); }
    const t = l.filter(i => panels[i].tab).pop(); if (t) nav.append(more(t));
  }
  function drawNode(n) {
    if (n.tabs) return drawLeaf(n);
    const e = mk('div', 'panelsplit across-' + n.dir), kids = n.kids.map((k, i) => [k, i]).filter(([k]) => layout.seen(k));
    kids.forEach(([k, i], at) => { const c = drawNode(k); c.style.flex = `${n.sizes[i]} 1 0`; if (at) e.append(line(n, kids[at - 1][1], i)); e.append(c); }); return e;
  }
  function line(n, a, b) { // the line between two neighbours
    const e = mk('div', 'panelline'), row = n.dir === 'row'; e.tabIndex = 0; e.setAttribute('role', 'separator'); e.setAttribute('aria-orientation', row ? 'vertical' : 'horizontal'); e.setAttribute('aria-label', 'Resize panels');
    const len = x => x.getBoundingClientRect()[row ? 'width' : 'height'], both = () => len(e.previousSibling) + len(e.nextSibling);
    const set = px => { const all = both(), min = Math.min(row ? 160 : 90, all / 2), sum = n.sizes[a] + n.sizes[b], p = Math.max(min, Math.min(all - min, px)); n.sizes[a] = sum * p / all; n.sizes[b] = sum - n.sizes[a]; e.previousSibling.style.flexGrow = n.sizes[a]; e.nextSibling.style.flexGrow = n.sizes[b]; e.setAttribute('aria-valuenow', Math.round(100 * p / all)); };
    e.setAttribute('aria-valuenow', Math.round(100 * n.sizes[a] / (n.sizes[a] + n.sizes[b])));
    e.onpointerdown = d => {
      if (d.button) return; d.preventDefault(); e.setPointerCapture(d.pointerId); const from = row ? d.clientX : d.clientY, was = len(e.previousSibling); e.classList.add('on');
      e.onpointermove = m => set(was + (row ? m.clientX : m.clientY) - from); e.onpointerup = e.onpointercancel = () => { e.onpointermove = e.onpointerup = e.onpointercancel = null; e.classList.remove('on'); save(); };
    };
    e.ondblclick = () => { set(both() / 2); save(); };
    e.onkeydown = k => { const d = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[k.key]; if (d && (row === /Left|Right/.test(k.key))) { k.preventDefault(); k.stopPropagation(); set(len(e.previousSibling) + d * 24); save(); } };
    return e;
  }
  function drawLeaf(l) {
    const e = mk('section', 'panel'), strip = mk('div', 'paneltabs'), body = mk('div', 'panelbody'), front = layout.front(l), tabs = []; strip.setAttribute('role', 'tablist'); e.setAttribute('aria-label', panels[front].name);
    for (const id of layout.tabs(l)) {
      const w = mk('div', 'paneltab' + (id === front ? ' front' : '')), b = mk('button', '', panels[id].name), x = shut(id); w.setAttribute('role', 'presentation'); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', id === front); b.dataset.panel = id; b.title = `${panels[id].name}. Drag to move`;
      if (panels[id].tab) { w.onmousedown = d => { if (d.button === 1) d.preventDefault(); }; w.onauxclick = d => { if (d.button === 1) close(id); }; } b.onpointerdown = d => grab(d, id, b);
      b.onclick = () => { if (b.dragged) { b.dragged = false; return; } pick(l, id); box.querySelector(`[data-panel="${id}"]`).focus({ preventScroll: true }); };
      b.onkeydown = k => { const t = layout.tabs(l), d = { ArrowLeft: -1, ArrowRight: 1 }[k.key]; if (d && t.length > 1) { k.preventDefault(); pick(l, t[(t.indexOf(id) + d + t.length) % t.length]); box.querySelector(`[data-panel="${l.at}"]`).focus(); } };
      w.append(b, x); strip.append(w); tabs.push([id, w]);
    }
    const t = layout.tabs(l).filter(i => panels[i].tab).pop(); if (t) strip.append(more(t)); strip.onwheel = d => { if (!d.deltaX) strip.scrollLeft += d.deltaY; };
    body.append(panels[front].el); e.append(strip, body); places.push({ l, e, strip, tabs }); return e;
  }

  // ---------- moving a panel by its tab ----------
  function spot(id, x, y) { // what letting go here would do, and where to show it
    const r = box.getBoundingClientRect(); if (x < r.left - 8 || x > r.right + 8 || y < r.top - 8 || y > r.bottom + 8) return null;
    const part = (q, side, k) => side === 'left' ? [q.left, q.top, q.width * k, q.height] : side === 'right' ? [q.right - q.width * k, q.top, q.width * k, q.height] : side === 'top' ? [q.left, q.top, q.width, q.height * k] : [q.left, q.bottom - q.height * k, q.width, q.height * k];
    const rim = [['left', x - r.left], ['right', r.right - x], ['bottom', r.bottom - y]].sort((a, b) => a[1] - b[1])[0];
    if (rim[1] < 18) return { at: part(r, rim[0], .25), go: () => layout.edge(id, rim[0]) };
    for (const p of places) {
      const q = p.e.getBoundingClientRect(); if (x < q.left || x > q.right || y < q.top || y > q.bottom) continue;
      const s = p.strip.getBoundingClientRect(), by = layout.tabs(p.l)[0], alone = p.l.tabs.length === 1 && p.l.tabs[0] === id;
      if (y <= s.bottom) { const t = p.tabs.find(([, w]) => { const b = w.getBoundingClientRect(); return x < b.left + b.width / 2; }), last = p.tabs[p.tabs.length - 1][1].getBoundingClientRect(), left = t ? t[1].getBoundingClientRect().left : last.right; return alone ? null : { at: [left - 2, s.top, 4, s.height], go: () => layout.stack(id, by, t && t[0]) }; }
      if (alone) return null;
      const near = [['left', (x - q.left) / q.width], ['right', (q.right - x) / q.width], ['top', (y - s.bottom) / (q.bottom - s.bottom)], ['bottom', (q.bottom - y) / (q.bottom - s.bottom)]].sort((a, b) => a[1] - b[1])[0];
      return near[1] < .3 ? { at: part(q, near[0], .5), go: () => layout.beside(id, by, near[0]) } : { at: [q.left, q.top, q.width, q.height], go: () => layout.stack(id, by) };
    }
    return null;
  }
  function grab(d, id, b) {
    if (d.button) return; const sx = d.clientX, sy = d.clientY; let on = false, to = null; b.dragged = false;
    const end = () => { for (const [k, f] of [['pointermove', move], ['pointerup', up], ['pointercancel', end], ['keydown', key]]) removeEventListener(k, f, true); shade.hidden = tag.hidden = true; document.body.classList.remove('dragging'); };
    const move = m => {
      if (m.pointerId !== d.pointerId) return; if (!on) { if (Math.hypot(m.clientX - sx, m.clientY - sy) < 6) return; on = b.dragged = true; document.body.classList.add('dragging'); tag.textContent = panels[id].name; tag.hidden = false; }
      m.preventDefault(); tag.style.transform = `translate(${m.clientX + 12}px,${m.clientY + 12}px)`; to = spot(id, m.clientX, m.clientY); shade.hidden = !to;
      if (to) { const [x, y, w, h] = to.at; Object.assign(shade.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' }); }
    };
    const up = u => { if (u.pointerId !== d.pointerId) return; end(); setTimeout(() => b.dragged = false); if (on && to) { to.go(); draw(); save(); opts.onpick(id); } };
    const key = k => { if (k.key === 'Escape' && on) { k.preventDefault(); k.stopPropagation(); end(); } };
    for (const [k, f] of [['pointermove', move], ['pointerup', up], ['pointercancel', end], ['keydown', key]]) addEventListener(k, f, true);
  }
  narrow.addEventListener('change', draw);

  const api = {
    draw, shown, on: id => layout.on(id), narrow: () => narrow.matches,
    show(id, ...also) { for (const i of [id, ...also]) layout.off.delete(i); layout.leaf(id).at = id; if (id !== opts.strip) one = id; draw(); save(); },
    front(id) { if (layout.on(id) && !shown(id)) api.show(id); },
    hide(...l) { for (const i of l) layout.off.add(i); draw(); save(); },
    toggle(id) { shown(id) ? api.hide(id) : api.show(id); },
    // If a is in view and b is stacked behind it, turn to b
    turn(a, b) { if (shown(a) && layout.on(b) && (narrow.matches || layout.leaf(a) === layout.leaf(b))) api.show(b); },
    add(id, panel, by) { panels[id] = panel; const t = layout.leaf(by).tabs; layout.stack(id, by, t[t.indexOf(by) + 1]); one = id; draw(); save(); },
    drop(id, next) { const l = layout.leaf(id); if (l.tabs.includes(next)) l.at = next; if (one === id) one = next; layout.take(id); layout.off.delete(id); layout.tidy(); panels[id].el.remove(); delete panels[id]; draw(); save(); },
    name(id, name) { // without a redraw, so nothing being typed is disturbed
      if (panels[id].name === name) return; panels[id].name = name; const b = document.querySelector(`[data-panel="${id}"]`); if (b) { b.textContent = name; b.title = `${name}. Drag to move`; b.nextSibling.setAttribute('aria-label', `Close ${name}`); }
      const n = nav.querySelector(`[data-go="${id}"]`); if (n) n.textContent = name;
    },
    mate(id) { const t = layout.tabs(layout.leaf(id)).filter(i => i === id || panels[i].tab), i = t.indexOf(id); return t[i + 1] || t[i - 1]; }, // the tab to turn to when this one closes
    move(id, side) { layout.edge(id, side); draw(); save(); }, stack(id, by) { layout.off.delete(by); layout.stack(id, by); draw(); save(); },
    reset(l) { layout = l; draw(); save(); }, layout: () => layout,
  };
  return api;
}
root.Panels = { Layout, dock };
if (typeof module !== 'undefined') module.exports = root.Panels;
})(globalThis);

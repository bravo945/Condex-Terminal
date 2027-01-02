// Condex notes: a notebook kept in a Condex. No DOM in here, so the same file runs in a browser or in Node.
//   A note            is a peer. Its text is a markdown file in the peer's Media.
//   A title           is a name from the registry. Other names work as aliases.
//   [[Note]]          is a tie in >Links.
//   [[>Ctx, Note]]    is a tie in >Ctx. Several contexts make several ties.
//   #ctx, [[>Ctx]]    puts the note itself in >Ctx.
// Each tie remembers which notes wrote it and with what words (tie.via), so a link holds on to the peer's ID, not its name.
(function (root) {
'use strict';
const Condex = root.Condex || require('./condex.js');
const ABSURDOS = Condex.ABSURDOS, NAMES = 'C-1', OWNS = 'C-2';
const low = s => s.toLowerCase(), loose = s => low(s).replace(/[-_\s]+/g, ' ').trim(), num = id => +id.split('-')[1];
const RULES = {
  Directed: 'Ties point one way, from the note that writes them.',
  Indexed: 'No two notes in it share a name.',
  Loopless: 'Following its ties never leads back to the start.',
  Exclusive: 'Each note writes one tie at most. A new one replaces the old.',
  Contained: 'A folder tree. The note that writes the tie is the parent, and each tree is loopless.',
};

// ---------- reading links out of markdown ----------
const blank = s => s.replace(/[^\n]/g, ' ');
const hideCode = t => t.replace(/^ {0,3}(```+|~~~+)[^\n]*\n[\s\S]*?(?:^ {0,3}\1[^\n]*$|$(?![\s\S]))/gm, blank).replace(/(`+)(?!`)[^\n]*?[^`\n]\1(?!`)/g, blank);
function readLink(body) { // the inside of [[ ]]
  const bar = body.indexOf('|'), show = bar < 0 ? '' : body.slice(bar + 1).trim(); let s = bar < 0 ? body : body.slice(0, bar);
  const ctxs = []; let m;
  while ((m = /^\s*>\s*(?:'([^']+)'|([^,>]+))\s*(?:,|$)/.exec(s))) { ctxs.push((m[1] || m[2]).trim()); s = s.slice(m[0].length); }
  let target = s.trim().replace(/^'(.*)'$/, '$1'); const hash = target.indexOf('#'); if (hash > 0) target = target.slice(0, hash).trim();
  return { ctxs, target: target || null, show };
}
function links(text) {
  const out = []; let t = hideCode(text);
  t = t.replace(/(!?)\[\[([^\[\]\n]+)\]\]/g, (all, bang, body, at) => { out.push({ at, end: at + all.length, ...readLink(body) }); return blank(all); });
  for (const m of t.matchAll(/(^|[\s(])#(\p{L}[\p{L}\p{N}_-]*)/gmu)) { const at = m.index + m[1].length; out.push({ at, end: m.index + m[0].length, ctxs: [m[2]], target: null, show: '', tag: true }); }
  return out.filter(l => l.target || l.ctxs.length).sort((a, b) => a.at - b.at);
}

class Notebook {
  constructor(saved) {
    const c = this.c = new Condex(saved && saved.c); this.refused = new Map(); this.last = null;
    // The same as Condex's own addName, with the name nodes looked up instead of searched for: imports add thousands
    const known = new WeakMap();
    c.addName = function (id, name) {
      let nodes = known.get(this.s), up = ABSURDOS, text = '';
      if (!nodes) known.set(this.s, nodes = new Map(this.all('N').map(n => [n.text, n.id])));
      for (const ch of name) { text += ch; if (!nodes.has(text)) nodes.set(text, this.reg('N', { text, up }).id); up = nodes.get(text); }
      return this.reg('T', { a: up, ctx: NAMES, b: id });
    };
    if (!saved) {
      // The app's origin takes the place Personal has in the terminal, so Trv alone returns here
      const home = c.reg('C', { name: 'Notes', sch: [], fixed: true }), l = c.reg('C', { name: 'Links', sch: [], fixed: true });
      c.s.personal = c.s.home = home.id; c.s.links = l.id; c.loc = { peer: null, ctxs: [home.id] };
    } else this.resync();
  }
  get home() { return this.c.s.home; }
  get linksCtx() { return this.c.s.links; }
  save() { return { v: 1, app: 'condex-notes', c: this.c.save() }; }
  backup() { return { v: 1, app: 'condex-notes', c: { ...this.c.save(), undo: [], log: [] } }; }

  // One undo step. Nothing is kept if nothing changed, and a run of edits to one note counts as one step.
  act(label, fn, run) {
    const c = this.c, out = c.commit(label, fn), top = c.undo[c.undo.length - 1];
    if (top.s === JSON.stringify(c.s)) { c.undo.pop(); return out; }
    const now = Date.now(), l = this.last;
    if (run && l && l.run === run && now - l.at < 60000 && c.undo[c.undo.length - 2] === l.top) { c.undo.pop(); l.at = now; }
    else this.last = { run, at: now, top };
    return out;
  }
  undo() { const r = this.c.exec('Und'); this.last = null; this.resync(); return r; }
  run(line) { // a line for the Condex shell
    const c = this.c;
    if (!c.pending && /(^|&&|\|\|)\s*(cor\s+)?git\b/i.test(line)) return { ok: false, lines: [[['Git works in the Condex terminal, not here.', 'err']]] };
    const was = c.undo[c.undo.length - 1], r = c.exec(line); this.last = null;
    if (!r.asking) this.resync(c.undo[c.undo.length - 1] !== was && !/^\s*und\b/i.test(line)); return r;
  }
  resync(join) { const c = this.c, n = c.undo.length, was = c.undo[n - 1]; this.act('Links', () => this.syncAll()); if (join && c.undo[c.undo.length - 1] !== was) c.undo.pop(); }

  // ---------- notes ----------
  media(id) { const m = this.c.get(id).props.Media || []; return m.find(f => f.mime === 'text/markdown' && !f.blob) || null; }
  text(id) { const f = this.media(id); return f ? f.content : ''; }
  label(id) { return this.c.label(id); }
  peers() { return this.c.all('P').filter(p => !p.fixed).map(p => p.id); }
  contexts() { return this.c.all('C').filter(c => !c.core && c.name !== 'Personal' && c.id !== this.home); }
  isName(name, id) {
    const n = name.replace(/\s+/g, ' ').trim();
    if (!n) this.fail('A name can’t be empty.');
    if (/[\[\]|#]|^>/.test(n)) this.fail('A name can’t contain [ ] | or #, or start with >, because links use them.');
    if (/^[PTCND]-\d+$/i.test(n)) this.fail(`${n} looks like a registry ID.`);
    return n;
  }
  fail(m) { throw new Error(m); }
  make(name, text, ctxs = []) { // inside act
    const c = this.c, loc = c.loc; c.loc = { peer: null, ctxs: [this.home] }; let p; try { p = c.newPeer(name || null); } finally { c.loc = loc; }
    if (text !== null) this.put(p.id, text || '', name);
    for (const x of ctxs) if (x !== this.home) c.reg('T', { a: p.id, ctx: x, b: x });
    return p.id;
  }
  put(id, text, name) {
    const c = this.c, x = c.get(id), f = this.media(id);
    if (f) { if (f.content === text) return; f.content = text; } else { x.props.Media = [...(x.props.Media || []), { name: (name || c.names(id)[0] || id) + '.md', mime: 'text/markdown', content: text }]; }
    x.modified = new Date().toISOString();
  }
  create(name, text = '', ctxs = []) {
    if (name) name = this.isName(name);
    return this.act(`making ${name ? `'${name}'` : 'a note'}`, () => { const id = this.make(name, text, ctxs); this.syncAll(); return id; });
  }
  write(id, text, caret) { this.act(`editing '${this.label(id)}'`, () => { this.put(id, text); this.sync(id, this.look(), caret); }, id); }
  rename(id, name) {
    name = this.isName(name); const c = this.c, old = c.names(id); if (old[0] === name) return;
    // The first name is only the oldest tie, so a new title re-registers the names in order.
    // The old title stays as an alias while another note still links by it.
    const used = old.length && c.ends(id).some(t => t.via && Object.keys(t.via).some(n => n !== id && low(t.via[n]) === low(old[0])));
    this.act(`renaming '${this.label(id)}'`, () => {
      for (const t of c.ends(id)) if (t.ctx === NAMES) c.kill(t);
      for (const n of [name, ...old.slice(used ? 0 : 1).filter(n => n !== name)]) c.addName(id, n);
      const f = this.media(id); if (f) f.name = name + '.md'; c.touch(id); this.syncAll();
    });
  }
  alias(id, name) { name = this.isName(name); const c = this.c; if (c.names(id).includes(name)) this.fail('It already has that name.'); this.act('adding a name', () => { c.addName(id, name); this.syncAll(); }); }
  unalias(id, name) { const c = this.c; this.act('removing a name', () => { for (const t of c.ends(id)) if (t.ctx === NAMES && c.get(t.a).text === name) c.kill(t); this.syncAll(); }); }
  setProp(id, name, type, raw) {
    const c = this.c; name = this.isName(name); let d = c.all('D').find(d => low(d.name) === low(name));
    if (d && (d.type === 'Enum' || d.type === 'Directorate')) this.fail(`${d.name} is ${d.type === 'Enum' ? 'an Enum' : 'a Directorate'}. Set it in the console.`);
    if (/^(media|created|modified)$/i.test(name)) this.fail(`Every peer already has ${name}.`);
    const v = c.parse(d || { name, type }, raw);
    this.act(`setting ${name}`, () => { if (!d) d = c.reg('D', { name, type, def: null }); c.get(id).props[d.id] = v; c.touch(id); });
  }
  dropProp(id, d) { this.act('removing a property', () => { const c = this.c; delete c.get(id).props[d]; const x = c.get(d); if (x.ctx) for (const t of c.ends(id)) if (t.ctx === x.ctx && t.a === id) c.kill(t); c.touch(id); }); }

  // ---------- ties made by hand ----------
  tie(a, b, name) {
    const c = this.c;
    this.act('tying', () => {
      const look = this.look(), ctx = this.ctxId(name, true, look), had = this.pair(look, a, b, ctx);
      if (had) { if (!had.via || had.hand) this.fail(`They are already tied in >${c.label(ctx)}.`); had.hand = true; return; }
      c.makeTie(a, b, ctx).tie.hand = true; this.syncAll();
    });
  }
  untie(t) { const c = this.c; this.act('untying', () => { const x = c.get(t); if (x.via && Object.keys(x.via).length) delete x.hand; else c.kill(x); this.syncAll(); }); }

  // ---------- keeping ties in step with the text ----------
  look() { // lookups that stay valid while ties are made
    const c = this.c; c.ix = null; const L = { pairs: new Map(), via: new Map(), names: new Map(), loose: new Map(), ctx: new Map(), abs: c.index().abs };
    for (const t of c.all('T')) if (t.ctx !== NAMES && t.ctx !== OWNS) { L.pairs.set(`${t.ctx} ${t.a} ${t.b}`, t); for (const n in t.via) this.push(L.via, n, t); }
    for (const p of c.all('P')) if (!p.fixed) for (const n of c.names(p.id)) { this.push(L.names, n, p.id); this.push(L.loose, low(n), p.id); }
    for (const x of c.all('C')) { L.ctx.set(low(x.name), x.id); if (!L.ctx.has(loose(x.name))) L.ctx.set(loose(x.name), x.id); }
    return L;
  }
  push(map, k, v) { const l = map.get(k); if (l) l.push(v); else map.set(k, [v]); }
  pair(L, a, b, ctx) { return L.pairs.get(`${ctx} ${a} ${b}`) || (!this.c.has(ctx, 'Directed') && L.pairs.get(`${ctx} ${b} ${a}`)) || null; }
  ctxId(name, create, L) {
    const id = L.ctx.get(low(name)) || L.ctx.get(loose(name));
    if (id) { const x = this.c.get(id); if (x.core || x.enumOf || x.name === 'Personal') this.fail(x.enumOf ? `>${x.name} is set by a property.` : `>${x.name} is kept by Core.`); return id; }
    if (!create) return null;
    if (/[\[\]|#,>\/'"]/.test(name) || !name.trim()) this.fail('A context name can’t contain [ ] | # , > / or quotes.');
    const x = this.c.reg('C', { name: name.trim(), sch: [] }); L.ctx.set(low(x.name), x.id); L.ctx.set(loose(x.name), x.id); return x.id;
  }
  // Which peer do these words mean, in this note? First whatever they were already tied to, then an ID, then a name.
  find(words, from, L) {
    for (const t of L.via.get(from) || []) if (!t.gone && t.via[from] !== undefined && low(t.via[from]) === low(words)) { const o = t.a === from ? t.b : t.a; if (this.c.get(o).k === 'P') return { id: o, many: 1 }; }
    if (/^P-\d+$/i.test(words)) { const x = this.c.get(words.toUpperCase()); return x && !x.gone ? { id: x.id, many: 1 } : null; }
    const hit = L.names.get(words) || L.loose.get(low(words)) || (words.includes('/') && L.loose.get(low(words.slice(words.lastIndexOf('/') + 1).replace(/\.md$/i, ''))));
    return hit ? { id: hit[0], many: new Set(hit).size } : null;
  }
  syncAll() { const L = this.look(); this.refused.clear(); for (const id of this.peers()) this.sync(id, L); }
  sync(id, L, caret) {
    const c = this.c, want = new Map(), no = [], mine = (L.via.get(id) || []).filter(t => !t.gone);
    for (const l of links(this.text(id))) {
      const to = l.target ? this.find(l.target, id, L) : null, words = l.target || '';
      if (l.target && !to) continue; // nobody has that name yet
      if (to && to.many > 1) no.push({ words, soft: true, why: `${to.many} notes are named “${words}”. This goes to ${to.id}. To choose, write [[P-…|${words}]].` });
      for (const name of l.ctxs.length ? l.ctxs : [null]) {
        try {
          if (name && l.end === caret && l.tag && !this.ctxId(name, false, L)) continue; // still being typed
          const ctx = name ? this.ctxId(name, true, L) : this.linksCtx, b = to ? to.id : ctx;
          if (L.abs[ctx] && (L.abs[ctx].has(id) || L.abs[ctx].has(b))) this.fail(`'${this.label(L.abs[ctx].has(id) ? id : b)}' is absolved within >${c.label(ctx)}. Tie it by hand to bring it back.`);
          if (c.has(ctx, 'Exclusive')) for (const [k, w] of want) if (w.ctx === ctx) { want.delete(k); no.push({ words: w.words || '>' + c.label(ctx), why: `>${c.label(ctx)} is Exclusive, so only the last tie counts.` }); }
          want.set(`${ctx} ${b}`, { ctx, b, words });
        } catch (e) { no.push({ words: words || '>' + name, why: e.message }); }
      }
    }
    const keep = new Set();
    for (const w of want.values()) { w.tie = this.pair(L, id, w.b, w.ctx); if (w.tie) keep.add(w.tie); }
    for (const t of mine) if (!keep.has(t)) { delete t.via[id]; if (!Object.keys(t.via).length) { if (t.hand) delete t.via; else this.cut(t, L); } }
    for (const w of want.values()) {
      const x = c.get(w.ctx);
      if (!w.tie) {
        if (c.has(w.ctx, 'Exclusive')) for (const t of c.ends(id)) if (t.ctx === w.ctx && t.a === id) this.cut(t, L);
        const t = c.reg('T', { a: id, ctx: w.ctx, b: w.b });
        if (x.sch.length) { const bad = c.check(w.ctx, x.sch); if (bad.length) { delete c.s.i[t.id]; c.s.next.T--; c.ix = null; no.push({ words: w.words || '>' + x.name, why: `>${x.name} is ${bad[0].rule}: ${bad[0].why}` }); continue; } }
        L.pairs.set(`${w.ctx} ${id} ${w.b}`, t); w.tie = t; t.via = {};
      } else if (!w.tie.via) { w.tie.via = {}; w.tie.hand = true; }
      if (w.tie.via[id] === undefined) this.push(L.via, id, w.tie);
      w.tie.via[id] = w.words;
    }
    if (no.length) this.refused.set(id, no); else this.refused.delete(id);
  }
  cut(t, L) { this.c.kill(t); L.pairs.delete(`${t.ctx} ${t.a} ${t.b}`); }

  // ---------- contexts ----------
  newContext(name) { return this.act(`making >${name}`, () => { const L = this.look(); if (this.ctxId(name, false, L)) this.fail(`>${name} already exists.`); return this.ctxId(name, true, L); }); }
  renameContext(id, name) {
    name = name.trim(); const x = this.c.get(id), was = x.name; if (name === was) return; const o = this.look().ctx.get(loose(name));
    if (o && o !== id) this.fail(`>${this.label(o)} already exists.`);
    if (!name || /[\[\]|#,>\/'"]/.test(name)) this.fail('A context name can’t contain [ ] | # , > / or quotes.');
    // Contexts have one name and no aliases, so the words in the notes have to change with it
    this.act(`renaming >${was}`, () => {
      const same = n => loose(n) === loose(was);
      for (const p of this.peers()) {
        const t = this.text(p); let out = '', at = 0;
        for (const l of links(t)) {
          if (!l.ctxs.some(same)) continue; const src = t.slice(l.at, l.end);
          const to = l.tag ? (/^\p{L}[\p{L}\p{N}_ -]*$/u.test(name) ? '#' + name.replace(/ /g, '-') : `[[>${name}]]`) : src.replace(/>\s*(?:'([^']+)'|([^,>|\]]+))/g, (all, q, n) => same(q || n) ? '>' + name : all);
          out += t.slice(at, l.at) + to; at = l.end;
        }
        if (at) this.put(p, out + t.slice(at));
      }
      this.c.get(id).name = name; this.c.ix = null; this.syncAll();
    });
  }
  // What would break if this context took these rules?
  wouldBreak(id, sch) { return this.c.check(id, sch); }
  setRules(id, sch) { this.act(`changing the rules of >${this.label(id)}`, () => { const c = this.c; for (const b of c.check(id, sch)) { if (!b.tie) this.fail(b.why); c.kill(c.get(b.tie)); } c.get(id).sch = sch; this.syncAll(); }); }

  // ---------- absolving, and coming back ----------
  absolve(id, ctx) { const r = this.c.exec(`ABS ${id}${ctx ? ' ' + ctx : ''}`); this.last = null; if (!r.ok) this.fail(r.lines[0][0][0]); this.resync(true); }
  absolved() { return Object.values(this.c.s.i).filter(x => (x.k === 'P' || x.k === 'C') && x.gone === x.id).map(x => ({ id: x.id, k: x.k, name: x.k === 'C' ? '>' + x.name : this.lastName(x.id) })); }
  lastName(id) { const t = Object.values(this.c.s.i).find(t => t.k === 'T' && t.ctx === NAMES && t.b === id && t.gone === id); return t ? this.c.get(t.a).text : id; }
  restore(id) {
    const c = this.c, s = c.s.i, x = s[id], out = y => y !== ABSURDOS && s[y].gone;
    if (x.k === 'C' && c.all('C').some(o => loose(o.name) === loose(x.name))) this.fail(`Another context is now named >${x.name}.`);
    this.act(`restoring ${id}`, () => {
      delete x.gone; c.ix = null; const owner = { ...c.index().owner };
      for (const t of Object.values(s)) if (t.k === 'T' && t.gone === id) {
        const still = [t.a, t.b, t.ctx].find(out);
        if (still) { if (t.ctx !== OWNS) t.gone = still; continue; } // it comes back with the other end
        if (t.ctx === OWNS && owner[t.b]) continue;
        delete t.gone;
      }
      c.ix = null; if (x.k === 'P' && !c.index().owner[id]) c.reg('T', { a: this.home, ctx: OWNS, b: id });
      this.syncAll();
    });
  }

  // ---------- moving about: a place is some contexts and maybe a note ----------
  open(id) {
    const c = this.c, l = c.loc; if (l.peer === id) return;
    c.go({ peer: id, ctxs: l.ctxs.every(x => c.isIn(x, id)) ? l.ctxs : c.isIn(this.home, id) ? [this.home] : [c.index().owner[id]] });
  }
  through(ctxs) { const c = this.c, cs = ctxs.filter(x => x !== this.home); const to = cs.length ? cs : [this.home], p = c.loc.peer; c.go({ peer: p && to.every(x => c.isIn(x, p)) ? p : null, ctxs: to }); }
  step(ctx) { const cs = this.c.loc.ctxs; this.through(cs.includes(ctx) ? cs.filter(x => x !== ctx) : [...cs, ctx]); }
  leave() { if (this.c.loc.peer) this.c.go({ peer: null, ctxs: this.c.loc.ctxs }); }
  back() { return this.c.exec('Bck').ok; }
  forward() { return this.c.exec('Fwd').ok; }
  path() { return this.c.loc.ctxs.map(x => '>' + this.label(x)).join(', ') + (this.c.loc.peer ? `, '${this.label(this.c.loc.peer)}'` : ''); }
  here() { const c = this.c; return c.view().filter(id => c.get(id).k === 'P' && !c.get(id).fixed); }

  // ---------- what the graph and the lists show ----------
  // Notes here that nobody has put in a context. >Links doesn't count, since every plain [[link]] is in it, and nor does a property's choice.
  loose() {
    const c = this.c, held = new Set(), skip = new Map();
    for (const t of c.all('T')) { if (!skip.has(t.ctx)) { const x = c.get(t.ctx); skip.set(t.ctx, x.core || !!x.enumOf || x.id === this.linksCtx); } if (t.b !== ABSURDOS && !skip.get(t.ctx)) { held.add(t.a); held.add(t.b); } }
    return this.here().filter(id => !held.has(id));
  }
  degrees() { // how many ties each note has to other notes, in every context. Being in a context doesn't count
    const c = this.c, n = new Map(), skip = new Map();
    for (const t of c.all('T')) { if (!skip.has(t.ctx)) { const x = c.get(t.ctx); skip.set(t.ctx, x.core || !!x.enumOf); } if (skip.get(t.ctx) || t.a === t.b || t.b === t.ctx || t.b === ABSURDOS) continue; for (const p of [t.a, t.b]) n.set(p, (n.get(p) || 0) + 1); }
    return n;
  }
  graph(near, depth, only) { // only: the notes to show, when not everything in this place
    const c = this.c, home = c.loc.ctxs.length === 1 && c.loc.ctxs[0] === this.home; let ids = new Set(only || this.here()); const L = this.look();
    const ties = c.all('T').filter(t => t.ctx !== NAMES && t.ctx !== OWNS && t.b !== ABSURDOS && !c.get(t.ctx).core);
    if (near) {
      let ring = [near]; const seen = new Set(ring), by = new Map(); for (const t of ties) { this.push(by, t.a, t.b); this.push(by, t.b, t.a); }
      for (let d = 0; d < depth; d++) { const next = []; for (const p of ring) for (const o of by.get(p) || []) if (!seen.has(o) && o[0] === 'P') { seen.add(o); next.push(o); } ring = next; }
      ids = seen;
    }
    const groups = new Map(), lines = [], ghosts = new Map();
    for (const t of ties) { if (ids.has(t.a) && ids.has(t.b)) lines.push(t); else if (t.b === t.ctx && ids.has(t.a)) this.push(groups, t.ctx, t.a); }
    for (const id of ids) for (const l of links(this.text(id))) if (l.target && !this.find(l.target, id, L)) { const k = low(l.target); if (!ghosts.has(k)) ghosts.set(k, { name: l.target, from: new Set() }); ghosts.get(k).from.add(id); }
    return { ids: [...ids], lines, groups, ghosts: [...ghosts.values()], home };
  }
  depths(ctx, ids) { // how deep each note sits in a Contained context
    const c = this.c, up = new Map(), d = new Map(); for (const t of c.all('T')) if (t.ctx === ctx && t.b !== ctx && t.b !== ABSURDOS) this.push(up, t.b, t.a);
    const deep = id => { if (!d.has(id)) d.set(id, up.has(id) ? 1 + Math.max(...up.get(id).map(deep)) : 0); return d.get(id); }; ids.forEach(deep); return d;
  }
  tiesOf(id) { // grouped by context, the way Vt lists them
    const c = this.c, by = new Map();
    for (const t of c.ends(id)) if (t.ctx !== NAMES && t.ctx !== OWNS && t.b !== ABSURDOS) this.push(by, t.ctx, { t, other: t.a === id ? t.b : t.a, out: t.a === id, arrow: c.has(t.ctx, 'Directed'), here: !!(t.via && t.via[id] !== undefined), there: !!(t.via && Object.keys(t.via).some(n => n !== id)) });
    return [...by].sort((a, b) => num(a[0]) - num(b[0]));
  }
  propsOf(id) { return this.c.propsOf(id).map(([d, v]) => ({ d, v, show: this.c.show(d, v, id)[0] })); }
  // Walks the public prefix chain. The chain only knows how names begin, so words inside names and text are found by reading.
  search(q) {
    const c = this.c, k = low(q), live = c.index().live, chain = [], next = new Set(), named = new Map(), rest = [];
    const nodes = c.all('N').filter(n => live.has(n.id));
    for (const n of nodes) { const t = low(n.text); if (k.startsWith(t) && t && !chain[t.length - 1]) chain[t.length - 1] = n.text; if (t.startsWith(k)) { if ([...t].length === [...k].length + 1) next.add(t); for (const e of c.ends(n.id)) if (e.ctx === NAMES && !c.get(e.b).fixed && !named.has(e.b)) named.set(e.b, n.text); } }
    if (k) for (const id of this.peers()) if (!named.has(id)) {
      const inName = c.names(id).find(n => low(n).includes(k)), t = this.text(id), at = low(t).indexOf(k);
      if (inName) rest.unshift({ id, bit: inName === this.label(id) ? '' : `also named ${inName}` }); else if (at >= 0) rest.push({ id, bit: (at > 30 ? '…' : '') + t.slice(Math.max(0, at - 30), at + 60).replace(/\s+/g, ' ') });
    }
    return { chain: chain.length === [...k].length ? chain : [], next: [...next].sort(), named: [...named].map(([id, as]) => ({ id, as })).sort((a, b) => a.as.localeCompare(b.as)), rest, ctxs: this.contexts().filter(x => low(x.name).startsWith(k)) };
  }

  // ---------- bringing files in ----------
  // files: [{ path, text }]. Folders become peers in a Contained context named after the top folder.
  bring(files) {
    const c = this.c, list = files.filter(f => /\.(md|markdown|txt)$/i.test(f.path) && !f.path.split('/').some(s => s.startsWith('.')));
    if (!list.length) this.fail('There are no markdown files there.');
    return this.act(`importing ${list.length} notes`, () => {
      const L = this.look(), dirs = new Map(), root = list[0].path.includes('/') ? list[0].path.split('/')[0] : null, clean = s => s.replace(/[\[\]|#]/g, ' ').replace(/^[>\s]+/, '').replace(/\s+/g, ' ').trim() || 'Untitled'; let ctx = null;
      if (root) { const base = clean(root).replace(/[,>\/'"]/g, ' ').trim() || 'Folder'; let n = base; for (let i = 2; L.ctx.has(low(n)) || L.ctx.has(loose(n)); i++) n = `${base} ${i}`; ctx = c.reg('C', { name: n, sch: ['Contained'] }).id; }
      const under = (id, dir) => { if (dir) c.reg('T', { a: dir, ctx, b: id }).hand = true; else if (ctx) c.reg('T', { a: id, ctx, b: ctx }).hand = true; return id; };
      const folder = path => { if (!path) return null; if (!dirs.has(path)) { const cut = path.lastIndexOf('/'); dirs.set(path, under(this.make(clean(path.slice(cut + 1)), null), folder(cut < 0 ? '' : path.slice(0, cut)))); } return dirs.get(path); };
      const ids = list.map(f => { const cut = f.path.lastIndexOf('/'); return under(this.make(clean(f.path.slice(cut + 1).replace(/\.\w+$/, '')), f.text), folder(cut < 0 ? '' : f.path.slice(0, cut))); });
      this.syncAll(); return { notes: ids.length, folders: dirs.size, ctx };
    });
  }
}

// ---------- markdown to HTML. Everything from the note is escaped ----------
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const safe = u => /^(https?:|mailto:)/i.test(u.trim()) ? u.trim() : null;
// opts.link(link) gives the HTML for a [[link]] or #tag; opts.embed(link) for ![[link]]
function render(src, opts = {}) {
  const inline = s => {
    const held = [], hold = h => `\u0001${held.push(h) - 1}\u0002`;
    s = s.replace(/[\u0001\u0002]/g, '')
      .replace(/\\([\\`*_{}\[\]()#+\-.!|~=>])/g, (_, c) => hold(esc(c)))
      .replace(/(`+)(?!`)(.*?[^`])\1(?!`)/g, (_, q, c) => hold(`<code>${esc(c.trim())}</code>`))
      .replace(/(!?)\[\[([^\[\]\n]+)\]\]/g, (_, bang, b) => { const l = readLink(b); return hold(bang && opts.embed ? opts.embed(l) : opts.link ? opts.link(l) : esc(l.show || l.target || '>' + l.ctxs.join(', >'))); })
      .replace(/!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g, (_, alt, u) => hold(/^data:image\/(png|jpe?g|gif|webp);/i.test(u) || /^https?:/i.test(u) ? `<img src="${esc(u)}" alt="${esc(alt)}" loading="lazy">` : esc(alt)))
      .replace(/\[([^\]]+)\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g, (_, t, u) => safe(u) ? hold(`<a href="${esc(safe(u))}" target="_blank" rel="noopener noreferrer">`) + t + hold('</a>') : t)
      .replace(/https?:\/\/[^\s<>"'\u0001\u0002]*[^\s<>"'.,;:!?)\u0001\u0002]/g, u => hold(`<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(u)}</a>`))
      .replace(/(^|[\s(])#(\p{L}[\p{L}\p{N}_-]*)/gu, (_, p, n) => p + hold(opts.link ? opts.link({ ctxs: [n], target: null, show: '', tag: true }) : '#' + esc(n)));
    s = esc(s)
      .replace(/\*\*(?=\S)(.+?)(?<=\S)\*\*/g, '<strong>$1</strong>').replace(/(^|[^\p{L}\p{N}_])__(?=\S)(.+?)(?<=\S)__(?![\p{L}\p{N}_])/gu, '$1<strong>$2</strong>')
      .replace(/\*(?=[^\s*])(.+?)(?<=[^\s*])\*/g, '<em>$1</em>').replace(/(^|[^\p{L}\p{N}_])_(?=\S)(.+?)(?<=\S)_(?![\p{L}\p{N}_])/gu, '$1<em>$2</em>')
      .replace(/~~(?=\S)(.+?)~~/g, '<del>$1</del>').replace(/==(?=\S)(.+?)==/g, '<mark>$1</mark>');
    for (let i = 0; i < 4 && /\u0001/.test(s); i++) s = s.replace(/\u0001(\d+)\u0002/g, (_, n) => held[n]);
    return s;
  };
  const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])(?:\s+|$)(.*)$/, HR = /^ {0,3}([-*_])(\s*\1){2,}\s*$/, FENCE = /^ {0,3}(```+|~~~+)\s*([\w+-]*)/;
  const cells = s => s.trim().replace(/^\||\|$/g, '').replace(/\[\[[^\[\]\n]+\]\]/g, l => l.replace(/\|/g, '\u0003')).replace(/\\?\u0003|\\\|/g, '\u0003').split('|').map(c => c.replace(/\u0003/g, '|').trim());
  const isTable = (ls, i) => ls[i][0].includes('|') && i + 1 < ls.length && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(ls[i + 1][0]) && ls[i + 1][0].includes('-') && cells(ls[i][0]).length === cells(ls[i + 1][0]).length;
  const blocks = (ls, tight) => { // ls: [text, line number]
    let h = '', i = 0;
    while (i < ls.length) {
      const [t, n] = ls[i]; let m;
      if (!t.trim()) { i++; continue; }
      if ((m = FENCE.exec(t))) { const end = new RegExp('^ {0,3}' + m[1]), body = []; i++; while (i < ls.length && !end.test(ls[i][0])) body.push(ls[i++][0]); i++; h += `<pre><code>${esc(body.join('\n'))}</code></pre>`; continue; }
      if ((m = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(t))) { h += `<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`; i++; continue; }
      if (HR.test(t)) { h += '<hr>'; i++; continue; }
      if (/^ {0,3}>/.test(t)) { const q = []; while (i < ls.length && ls[i][0].trim() && (/^ {0,3}>/.test(ls[i][0]) || !ITEM.test(ls[i][0]))) { q.push([ls[i][0].replace(/^ {0,3}> ?/, ''), ls[i][1]]); i++; } h += `<blockquote>${blocks(q)}</blockquote>`; continue; }
      if (isTable(ls, i)) {
        const al = cells(ls[i + 1][0]).map(c => /^:.*:$/.test(c) ? 'center' : /:$/.test(c) ? 'end' : ''), rows = [cells(t)]; i += 2; while (i < ls.length && ls[i][0].includes('|') && ls[i][0].trim()) rows.push(cells(ls[i++][0]));
        // A column of short words stays on one line, and a column of sentences gets room for them. A table wider than its panel scrolls
        const html = rows.map(r => al.map((_, j) => inline(r[j] || ''))), wide = al.map((_, j) => Math.max(...html.map(r => r[j].replace(/<[^>]*>|&\w+;/g, m => m[0] === '&' ? '.' : '').length))), row = (r, tag) => '<tr>' + al.map((a, j) => `<${tag}${wide[j] > 48 ? ' class="long"' : wide[j] > 18 ? ' class="mid"' : ''}${a ? ` style="text-align:${a}"` : ''}>${r[j]}</${tag}>`).join('') + '</tr>';
        h += `<div class="scroll"><table><thead>${row(html[0], 'th')}</thead><tbody>${html.slice(1).map(r => row(r, 'td')).join('')}</tbody></table></div>`; continue;
      }
      if ((m = ITEM.exec(t))) {
        const base = m[1].length, ol = /\d/.test(m[2]), items = [];
        while (i < ls.length) {
          const s = ls[i][0], k = ITEM.exec(s);
          if (k && k[1].length <= base + 1 && !HR.test(s)) { if (/\d/.test(k[2]) !== ol || k[1].length < base) break; items.push({ n: ls[i][1], ls: [[k[3], ls[i][1]]] }); i++; continue; }
          if (!s.trim()) { const nx = ls[i + 1]; if (nx && nx[0].trim() && (/^\s{2,}/.test(nx[0]) && /^\s*/.exec(nx[0])[0].length > base || (ITEM.test(nx[0]) && ITEM.exec(nx[0])[1].length === base))) { items[items.length - 1].ls.push(['', ls[i][1]]); i++; continue; } break; }
          if (!k && /^\s*/.exec(s)[0].length <= base && (FENCE.test(s) || /^ {0,3}(#{1,6}\s|>)/.test(s) || HR.test(s))) break;
          items[items.length - 1].ls.push([s.replace(new RegExp(`^\\s{0,${base + 2}}`), ''), ls[i][1]]); i++;
        }
        h += `<${ol ? `ol start="${parseInt(m[2], 10)}"` : 'ul'}>` + items.map(it => { const box = /^\[([ xX])\]\s+/.exec(it.ls[0][0]); if (box) it.ls[0][0] = it.ls[0][0].slice(box[0].length); return `<li${box ? ' class="task"' : ''}>${box ? `<input type="checkbox" data-line="${it.n}"${box[1] === ' ' ? '' : ' checked'}${opts.tasks ? '' : ' disabled'} aria-label="Done">` : ''}${box ? `<div>${blocks(it.ls, true)}</div>` : blocks(it.ls, true)}</li>`; }).join('') + `</${ol ? 'ol' : 'ul'}>`; continue;
      }
      const p = [t]; i++;
      while (i < ls.length && ls[i][0].trim() && !FENCE.test(ls[i][0]) && !/^ {0,3}(#{1,6}\s|>)/.test(ls[i][0]) && !HR.test(ls[i][0]) && !ITEM.test(ls[i][0]) && !isTable(ls, i)) p.push(ls[i++][0]);
      const x = inline(p.map(s => s.replace(/^\s+/, '')).join('\n')).replace(/( {2,}|\\)\n/g, '<br>'); h += tight ? x : `<p>${x}</p>`;
    }
    return h;
  };
  let ls = src.replace(/\r\n?/g, '\n').split('\n').map((t, n) => [t.replace(/\t/g, '    '), n]), head = '';
  if (ls[0][0].trim() === '---') { const e = ls.findIndex((l, i) => i && l[0].trim() === '---'); if (e > 0) { head = `<pre class="front">${esc(ls.slice(1, e).map(l => l[0]).join('\n'))}</pre>`; ls = ls.slice(e + 1); } }
  return head + blocks(ls);
}
// Ticks or clears the task on one line
const tick = (text, n) => text.split('\n').map((l, i) => i === n ? l.replace(/\[([ xX])\]/, (_, c) => c === ' ' ? '[x]' : '[ ]') : l).join('\n');

// ---------- the notebook a new visitor finds ----------
const SAMPLE = [
['Start here', `This notebook is a small Condex. Every note is a **peer**, and there are no folders. What holds the notes together is the ties between them, and each tie belongs to a context.

Try these first:

- [ ] Click a circle in the graph to open that note
- [ ] Click a context such as Model in Contexts to see only the notes in it. Click a second one to see the notes in both
- [ ] Press **Edit** and type \`[[\` to link a note
- [ ] Drag the Ties tab onto another panel, or to the edge of one
- [ ] Ctrl+click or Cmd+click a link to open it in its own tab
- [ ] Rename a note, then check that the links to it still work

## Writing ties

| You write | You get |
| --- | --- |
| \`[[Peers]]\` | a tie in >Links |
| \`[[>Inspires, Peers]]\` | a tie in >Inspires |
| \`#Model\` | this note, placed in >Model |
| \`[[Something new]]\` | a dashed circle, until you make the note |

The ideas behind it are in [[Condex]]. What the notebook taught us about the model is in [[What this app shows]].`],
['Condex', `A file system without a hierarchy. Files are peers in a community, joined by ties in named contexts.

Its parts, as a Contained tie for each:

- [[>Parts, Peers]]
- [[>Parts, Ties]]
- [[>Parts, Contexts]]
- [[>Parts, ABSURDOS]]

Open the Parts context to see them drawn as a tree. #Model`],
['Peers', `A peer is a file and a folder at once. It has a permanent ID, which is never reused, and any number of names.

- [[>Parts, Names]] come from the registry
- [[>Parts, Properties]] hold data that needs no tie

This note's own content is a property: a markdown file in its Media. #Model`],
['Ties', `A tie joins two peers within one context. Two peers can have many ties, one for each way they relate.

Here a tie remembers which note wrote it. You can also tie two notes by hand, without writing anything in either. #Model`],
['Contexts', `A context is a named kind of relation, like a slice through the community. Its rules are called [[>Parts, Schemites]].

Contexts in a path are additive. \`>Model, >Open-questions\` means the notes in both, in any order. #Model`],
['Schemites', `The rules a context puts on its ties:

- **Directed**: ties point one way
- **Indexed**: no two members share a name
- **Loopless**: no tie leads back to its start
- **Exclusive**: one tie for each peer, and a new one replaces the old
- **Contained**: a folder tree, made of parent ties

A link that breaks a rule stays in your text, but no tie is made and the note says why. #Model`],
['Names', `Registering a name registers all of its beginnings too: *hello, hell, hel, he, h*, then [[ABSURDOS]]. Search walks this chain and shows you where it leads next.

A name is not an identity. Rename this note and every link to it holds, because the ties keep its ID. #Model`],
['Properties', `Data that belongs to one peer and needs no tie. A property is defined once, with a type, and then any peer can carry it. #Model`],
['ABSURDOS', `The undefined fullness that everything is defined out of. It is not a null.

Deleting a note absolves it back into ABSURDOS. It keeps its ID and can be brought back, with its ties, from the ABSURDOS panel. #Model`],
['Memex', `Vannevar Bush described the memex in 1945, in "As We May Think": a desk that stores a person's books and records, and lets them join any two items into a trail.

[[>Inspires, Hypertext]] #History`],
['Hypertext', `Ted Nelson's word, from 1965, for writing that branches and lets the reader choose.

[[>Inspires, ZigZag]] and [[>Inspires, Linked notes]] #History`],
['ZigZag', `Ted Nelson's structure of cells joined along any number of named dimensions. Along one dimension, a cell has at most one neighbour each way.

Its dimensions are close to Condex [[Contexts]]. [[>Inspires, Condex]] #History`],
['Slip box', `Niklas Luhmann kept about 90,000 numbered cards. A card's number never changed, and cards pointed to each other by number.

That is the same bargain as permanent IDs on [[Peers]]. [[>Inspires, Linked notes]] #History`],
['Semantic file systems', `Proposed by Gifford and others in 1991. Directories become queries over the attributes of files, not places where files sit.

[[>Inspires, Condex]] #History`],
['Linked notes', `Apps such as Obsidian join markdown files with \`[[links]]\` and draw them as a graph. The files still live in folders, and every link is of the same kind.

This notebook keeps the writing and swaps what is underneath for [[Condex]]. #History`],
['What this app shows', `Where the model helps:

- Links survive a rename, because ties hold IDs
- One graph can be read many ways, a context at a time
- A folder tree is only one more context

Where it needs a decision:

- [[Which name comes first?]]
- [[Do tombstones ever go?]]
- [[Who owns a tie?]]`],
['Which name comes first?', `A peer can have many names, but nothing says which is its title. The app takes the oldest. To change a title it has to register the names again, in order.

About [[Names]]. #Model #Open-questions`],
['Do tombstones ever go?', `IDs are never reused, so each tie you cut leaves a record. Writing makes and cuts ties all day, so the records grow with use and not with size.

About [[Ties]]. #Model #Open-questions`],
['Who owns a tie?', `If two notes link to each other in a context without direction, that is one tie. Deleting the link from one note must not cut it for the other, so the app records who wrote it. The model has no place for that yet.

About [[Ties]]. #Model #Open-questions`],
];
// swaps: other words for a note, or a function that changes them, by the note's name
Notebook.sample = (swaps = {}) => {
  const n = new Notebook(), c = n.c;
  c.commit('sample', () => {
    const L = n.look(); for (const [name, sch] of [['Model', []], ['History', []], ['Open questions', []], ['Parts', ['Contained']], ['Inspires', ['Directed', 'Loopless']]]) c.get(n.ctxId(name, true, L)).sch = sch;
    for (const [name, text] of SAMPLE) { const w = swaps[name]; n.make(name, typeof w === 'function' ? w(text) : w || text); } n.syncAll();
  });
  c.undo = []; c.loc = { peer: n.search('Start here').named[0].id, ctxs: [n.home] }; return n;
};
Notebook.check = d => { // is this a backup we can open?
  if (!d || d.v !== 1 || d.app !== 'condex-notes' || !d.c || !d.c.s || !d.c.s.i || !d.c.s.home) throw new Error('That isn’t a .json saved from Condex notes.');
  const n = new Notebook(d); n.here(); return n;
};
Object.assign(Notebook, { links, readLink, render, tick, esc, RULES });
root.Notebook = Notebook;
if (typeof module !== 'undefined') module.exports = Notebook;
})(globalThis);

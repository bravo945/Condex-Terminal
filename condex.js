// Condex core: an in-memory model of the Condex design spec plus its shell.
// No DOM in here, so the same file runs in a browser or in Node.
(function (root) {
'use strict';
const ABSURDOS = 'ABSURDOS', NAMES = 'C-1', OWNS = 'C-2', MODERATES = 'C-3';
const SCHEMITES = ['Free', 'Directed', 'Indexed', 'Sub-Indexed', 'Loopless', 'Exclusive', 'Contained'];
const TYPES = ['String', 'Num', 'Bool', 'Time', 'Enum', 'Directorate'];
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', txt: 'text/plain', md: 'text/markdown', html: 'text/html', json: 'application/json', pdf: 'application/pdf', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', csv: 'text/csv', xml: 'application/xml', webp: 'image/webp', ico: 'image/x-icon', zip: 'application/zip', mp3: 'audio/mpeg', mp4: 'video/mp4' };
const HELP = [
  ['Vw', '[instance]', 'View what is inside. Alone, it views the current context.'],
  ['Vt', '(peer) [context]', 'View a peer’s ties, optionally through one context.'],
  ['Trv', '[instance]', 'Travel to a peer, or shift into a context. Alone, it returns to your origin.'],
  ['Bck', '', 'Go back one step.'],
  ['Fwd', '', 'Go forward again after Bck.'],
  ['Fnd', '(text) [context]', 'Find by name, walking the prefix chain.'],
  ['New', '(type) [name]', 'Create a peer or a context.'],
  ['Nm', '(instance) (name)', 'Add a name.'],
  ['Xnm', '(instance) (name)', 'Remove a name.'],
  ['Tie', '(peer) (peer) [context]', 'Tie two peers. In a Contained context the parent comes first.'],
  ['Xtie', '(peer) (peer) [context]', 'Remove that tie.'],
  ['Sch', '(context) (schemite)', 'Assign a schemite: ' + SCHEMITES.join(', ') + '.'],
  ['Pro', '(name) (type) [default]', 'Define a property: ' + TYPES.join(', ') + '.'],
  ['Add', '(peer) (property) [value]', 'Put a property on a peer, or a file in its Media.'],
  ['Set', '(peer/property) (value)', 'Change a value.'],
  ['Xpro', '(peer/property)', 'Take a property off one peer.'],
  ['ABS', '(instance) [context]', 'Absolve an instance everywhere, or within one context. End with all to take what is inside it too.'],
  ['Und', '', 'Undo the last change.'],
  ['Grt', '(actor) (context)', 'Grant an actor access to a context.'],
  ['Rvk', '(actor) (context)', 'Revoke that access.'],
  ['Git', '[address] [context]', 'Pull a repo into a Contained context. Again, it updates that context.'],
];
class Fail extends Error { constructor(msg, lines) { super(msg); this.lines = lines || []; } }
const fail = (m, l) => { throw new Fail(m, l); };
const num = id => +id.split('-')[1] || 0;
const low = s => s.toLowerCase();
const isId = t => !t.q && /^[PTCND]-\d+$/i.test(t.t);

// ---------- reading a command line ----------
const CLOSE = { "'": "'", '"': '"', '‘': '’', '“': '”' };
class Reader {
  constructor(src) { this.s = src; this.i = 0; }
  ws() { while (/\s/.test(this.s[this.i] || '')) this.i++; }
  end() { this.ws(); return this.i >= this.s.length; }
  word(what) {
    const c = this.s[this.i], q = CLOSE[c];
    if (q) {
      let out = '', j = this.i + 1;
      for (; j < this.s.length && this.s[j] !== q; j++) { if (this.s[j] === '\\' && j + 1 < this.s.length) j++; out += this.s[j]; }
      if (j >= this.s.length) fail(`There is no closing quote after ${c}${out}`);
      if (!out.trim()) fail('A name can’t be empty.');
      this.i = j + 1; return { t: out, q: true };
    }
    const m = /^[^\s,\/>'"‘“]+/.exec(this.s.slice(this.i));
    if (!m) fail(`Expected ${what} ${this.i < this.s.length ? `at “${this.s.slice(this.i)}”` : 'at the end of the line'}.`);
    this.i += m[0].length; return { t: m[0], q: false };
  }
  // >Ctx, >Ctx, 'Peer'/prop/prop   or   'Peer'>Ctx'Peer' (no spaces) to follow ties
  arg(what) {
    if (this.end()) fail(`Missing ${what}.`);
    const a = { ctxs: [], peer: null, props: [], steps: [] };
    while (this.s[this.i] === '>') {
      this.i++; a.ctxs.push(this.word('a context name'));
      const at = this.i; this.ws();
      if (this.s[this.i] === ',') { this.i++; this.ws(); if (this.i >= this.s.length) fail('The path ends with a comma.'); }
      else { this.i = at; this.props(a); return a; }
    }
    a.peer = this.word(what);
    while (this.s[this.i] === '>') { this.i++; a.steps.push({ ctx: this.word('a context name'), peer: this.word('a peer after the tie') }); }
    this.props(a);
    return a;
  }
  props(a) { while (this.s[this.i] === '/') { this.i++; a.props.push(this.word('a property name').t); } }
  rest() { // a value: quoted text, or everything left
    this.ws(); if (this.i >= this.s.length) return null;
    const r = this.s.slice(this.i).trim();
    if (CLOSE[r[0]]) { const v = this.word('a value').t; if (!this.end()) fail(`I didn’t expect “${this.s.slice(this.i)}” after the value.`); return v; }
    this.i = this.s.length; return r;
  }
  done() { if (!this.end()) fail(`I didn’t expect “${this.s.slice(this.i)}”.`); }
}

// Split a line on && and ||, as a Linux shell does. Quoted text is left alone.
function split(src) {
  const out = []; let op = null, from = 0, word = 0;
  const cut = (to, next) => {
    const cmd = src.slice(from, to).trim();
    if (!cmd && !op && !next) return;
    if (!cmd || /^[&|]/.test(cmd)) fail(!cmd && !next ? `Syntax error: there is no command after ${op}. Nothing ran.` : `Syntax error near “${cmd ? cmd[0] : next}”. Nothing ran.`);
    out.push({ op, cmd });
  };
  for (let i = 0; i < src.length; i++) {
    const c = src[i], two = src.slice(i, i + 2);
    if (/\s/.test(c)) { word = i + 1; continue; }
    if (two === '&&' || two === '||') { cut(i, two); op = two; from = word = i + 2; i++; continue; }
    // A quote opens at the start of a word or inside a >path, so the one in isn't is only an apostrophe.
    if (CLOSE[c] && (i === word || /[,\/'"’”]/.test(src[i - 1]) || src.slice(word, i).includes('>'))) {
      let j = i + 1; while (j < src.length && src[j] !== CLOSE[c]) j += src[j] === '\\' ? 2 : 1;
      if (j < src.length) i = j;
    }
  }
  cut(src.length, null); return out;
}

class Condex {
  constructor(saved, blobs) {
    this.blobs = blobs || new Map(); this.fresh = []; // contents of pulled files, kept outside the undoable state
    this.pending = null; this.chain = []; this.ok = true; this.undo = []; this.log = [];
    if (saved) { this.s = saved.s; this.loc = saved.loc; this.trail = saved.trail; this.ahead = saved.ahead || []; this.undo = saved.undo || []; this.log = saved.log || []; }
    else this.genesis();
  }
  save() { return { v: 1, s: this.s, loc: this.loc, trail: this.trail.slice(-50), ahead: this.ahead.slice(-50), undo: this.recent(15, 4e6), log: this.log.slice(-500) }; }
  recent(n, size) { const l = this.undo.slice(-n); let t = 0, i = l.length; while (i && (t += l[i - 1].s.length) <= size) i--; return l.slice(i); }
  genesis() {
    this.s = { next: { P: 0, T: 0, C: 0, N: 0, D: 0 }, i: {} };
    for (const n of ['names', 'owns', 'moderates']) this.reg('C', { name: n, sch: n === 'moderates' ? ['Directed'] : [], core: true });
    this.s.personal = this.reg('C', { name: 'Personal', sch: ['Contained'], fixed: true }).id;
    this.loc = { peer: null, ctxs: [this.s.personal] }; this.trail = []; this.ahead = [];
    const me = this.newPeer('Moderator'); me.fixed = true; this.s.me = me.id;
  }

  // ---------- storage ----------
  reg(k, o) { const id = `${k}-${++this.s.next[k]}`; const x = { id, k, ...o }; if (k === 'P' || k === 'T' || k === 'C') x.props = x.props || {}; this.s.i[id] = x; this.ix = null; return x; }
  get(id) { return this.s.i[id]; }
  all(k) {
    if (!this.ix) this.ix = { lists: {} };
    return this.ix.lists[k] || (this.ix.lists[k] = Object.values(this.s.i).filter(x => x.k === k && !x.gone).sort((a, b) => num(a.id) - num(b.id)));
  }
  kill(x, why) { if (!x.gone) { x.gone = why || x.id; this.ix = null; } }
  index() {
    if (this.ix && this.ix.ends) return this.ix;
    const ix = { lists: this.ix ? this.ix.lists : {}, ends: {}, names: {}, mem: {}, abs: {}, owner: {}, live: new Set() }, push = (o, k, v) => (o[k] = o[k] || []).push(v);
    this.ix = ix; const ties = this.all('T');
    for (const t of ties) {
      push(ix.ends, t.a, t); if (t.b !== t.a) push(ix.ends, t.b, t);
      if (t.ctx === NAMES) { push(ix.names, t.b, this.get(t.a).text); for (let n = t.a; n !== ABSURDOS && !ix.live.has(n); n = this.get(n).up) ix.live.add(n); }
      if (t.ctx === OWNS) ix.owner[t.b] = t.a;
      if (t.b === ABSURDOS) (ix.abs[t.ctx] = ix.abs[t.ctx] || new Set()).add(t.a);
    }
    const add = (c, id) => { if (id !== c && id !== ABSURDOS && !(ix.abs[c] && ix.abs[c].has(id))) (ix.mem[c] = ix.mem[c] || new Set()).add(id); };
    for (const t of ties) { if (t.ctx === OWNS) add(t.a, t.b); else if (t.ctx !== NAMES && t.b !== ABSURDOS) { add(t.ctx, t.a); add(t.ctx, t.b); } }
    return ix;
  }
  ends(id) { return this.index().ends[id] || []; }
  names(id) { const x = this.get(id); return !x ? [] : x.k === 'C' || x.k === 'D' ? [x.name] : this.index().names[id] || []; }
  label(id) { return id === ABSURDOS ? ABSURDOS : (this.names(id)[0] || id); }
  members(c) { return [...(this.index().mem[c] || [])].sort((a, b) => num(a) - num(b)); }
  isIn(c, id) { const m = this.index().mem[c]; return !!m && m.has(id); }
  view() { return this.loc.ctxs.map(c => this.members(c)).reduce((a, b) => a.filter(x => b.includes(x))); }
  has(c, sch) { const s = this.get(c).sch; return s.includes(sch) || (s.includes('Contained') && (sch === 'Directed' || sch === 'Loopless')); }
  parent(id, c) { const t = this.ends(id).find(t => t.ctx === c && t.b === id && t.a !== c); return t && t.a; }

  // ---------- changes, all undoable ----------
  commit(label, fn) {
    const before = JSON.stringify(this.s);
    try {
      const out = fn();
      for (const c of this.all('C')) if (c.sch.length) { const bad = this.check(c.id, c.sch); if (bad.length) fail(`>${c.name} is ${bad[0].rule}: ${bad[0].why}`); }
      this.undo.push({ label, s: before }); this.undo = this.recent(100, 4e7); if (!this.undo.length) this.undo = [{ label, s: before }];
      this.fixLoc(); return out;
    } catch (e) { this.s = JSON.parse(before); this.ix = null; throw e; }
  }
  // Ties are judged oldest first, so when two clash the oldest stays.
  check(c, sch) {
    const on = r => sch.includes(r), bad = [], dir = on('Directed') || on('Contained');
    const ties = this.all('T').filter(t => t.ctx === c && t.b !== ABSURDOS);
    const reach = {}, group = {}, find = x => { while (group[x] !== undefined && group[x] !== x) x = group[x] = group[group[x]] === undefined ? group[x] : group[group[x]]; return x; };
    const leads = (from, to, seen = new Set()) => from === to || (!seen.has(from) && (seen.add(from), (reach[from] || []).some(n => leads(n, to, seen))));
    const used = {}, one = new Set();
    const named = on('Indexed') ? 'Indexed' : on('Sub-Indexed') ? 'Sub-Indexed' : null;
    const clash = (id, scope) => {
      for (const n of this.names(id)) {
        const k = JSON.stringify([scope, n, on('Indexed') ? '' : this.kindOf(id)]);
        if (used[k] && used[k] !== id) return `'${n}' is already the name of ${used[k]} there.`;
        used[k] = id;
      }
    };
    const mine = !on('Contained') && named ? this.all('T').filter(t => t.ctx === OWNS && t.a === c).map(t => t.b) : [];
    for (const id of mine) { const w = clash(id, ''); if (w) bad.push({ tie: null, rule: named, why: w }); }
    for (const t of ties) {
      let rule, why;
      if (on('Loopless') || on('Contained')) {
        const loop = t.a === t.b || (dir ? leads(t.b, t.a) : find(t.a) === find(t.b));
        if (loop) { rule = on('Contained') ? 'Contained, so Loopless' : 'Loopless'; why = `tying '${this.label(t.a)}' to '${this.label(t.b)}' leads back to its start.`; }
      }
      if (!why && on('Exclusive') && one.has(t.a)) { rule = 'Exclusive'; why = `'${this.label(t.a)}' already has a tie there.`; }
      if (!why && named) {
        why = on('Contained') ? (t.a === c ? '' : clash(t.b, t.a)) : [t.a, t.b].filter(x => x !== c).map(x => clash(x, '')).find(Boolean);
        if (why) rule = named;
      }
      if (why) { bad.push({ tie: t.id, rule, why }); continue; }
      (reach[t.a] = reach[t.a] || []).push(t.b); group[find(t.a)] = find(t.b); one.add(t.a);
    }
    return bad;
  }
  kindOf(id) { const p = this.get(id).props; const m = p && p.Media; return m && m[0] ? m[0].mime : ''; }
  newPeer(name) {
    const now = new Date().toISOString(), p = this.reg('P', { created: now, modified: now });
    const [own, ...more] = this.loc.ctxs;
    this.reg('T', { a: own, ctx: OWNS, b: p.id });
    for (const c of more) this.reg('T', { a: p.id, ctx: c, b: c });
    if (name) this.addName(p.id, name);
    return p;
  }
  addName(id, name) {
    let up = ABSURDOS, node; const chars = [...name];
    for (let n = 1; n <= chars.length; n++) {
      const text = chars.slice(0, n).join('');
      node = this.all('N').find(x => x.text === text) || this.reg('N', { text, up });
      up = node.id;
    }
    return this.reg('T', { a: node.id, ctx: NAMES, b: id });
  }
  touch(id) { const x = this.get(id); if (x && x.modified) x.modified = new Date().toISOString(); this.ix = null; }
  makeTie(a, b, c) {
    const twin = this.ends(a).find(t => t.ctx === c && ((t.a === a && t.b === b) || (!this.has(c, 'Directed') && t.b === a && t.a === b)));
    if (twin) fail(`They are already tied in >${this.label(c)} (${twin.id}).`);
    let old = null;
    for (const t of this.ends(a)) if (t.ctx === c && t.a === a && (t.b === ABSURDOS || this.has(c, 'Exclusive'))) { if (t.b !== ABSURDOS) old = t; this.kill(t); }
    for (const t of this.ends(b)) if (t.ctx === c && t.b === ABSURDOS) this.kill(t);
    return { tie: this.reg('T', { a, ctx: c, b }), old };
  }
  fixLoc() {
    const ok = id => id && this.get(id) && !this.get(id).gone;
    this.loc.ctxs = this.loc.ctxs.filter(ok); if (!this.loc.ctxs.length) this.loc.ctxs = [this.s.personal];
    if (!ok(this.loc.peer)) this.loc.peer = null;
    const still = l => l.ctxs.every(ok) && (!l.peer || ok(l.peer)); this.trail = this.trail.filter(still); this.ahead = this.ahead.filter(still);
  }

  // ---------- finding instances ----------
  ctx(tok) {
    const cs = this.all('C');
    if (isId(tok)) { const c = this.byId(tok); if (c.k !== 'C') fail(`${c.id} is not a context.`); return c.id; }
    const c = cs.find(c => c.name === tok.t) || cs.find(c => low(c.name) === low(tok.t));
    return c ? c.id : fail(`There is no context named >${tok.t}. Create it with: New context '${tok.t}'`);
  }
  byId(tok) {
    const x = this.get(tok.t.toUpperCase());
    if (!x) fail(`${tok.t.toUpperCase()} has never been registered.`);
    if (x.gone) fail(`${x.id} is absolved into ABSURDOS. It keeps its ID but has no place in the system.`);
    return x;
  }
  named(tok, ids) {
    const hit = f => ids.filter(id => this.names(id).some(f)), e = hit(n => n === tok.t);
    return e.length ? e : hit(n => low(n) === low(tok.t));
  }
  matches(a) {
    const cs = a.ctxs.map(c => this.ctx(c));
    if (!a.peer) { if (cs.length > 1) fail('That path names several contexts and no peer.'); return cs; }
    const t = a.peer;
    if (!t.q && low(t.t) === 'absurdos') return [ABSURDOS];
    let found;
    if (isId(t)) { found = [this.byId(t).id]; }
    else {
      found = this.named(t, this.all('P').map(p => p.id));
      if (!cs.length && found.length > 1) { const near = found.filter(id => this.loc.ctxs.every(c => this.isIn(c, id))); if (near.length) found = near; const here = this.loc.peer && found.filter(id => this.ends(id).some(t => this.loc.ctxs.includes(t.ctx) && (t.a === this.loc.peer || t.b === this.loc.peer))); if (here && here.length) found = here; }
      if (!found.length && !cs.length) found = this.named(t, this.all('C').map(p => p.id));
      if (!found.length && !cs.length) found = this.named(t, this.all('D').map(p => p.id));
    }
    if (!found.length) fail(`Nothing is named '${t.t}'.`);
    const whole = found; found = found.filter(id => cs.every(c => this.isIn(c, id)));
    if (!found.length) fail(`'${this.label(whole[0])}' (${whole[0]}) is not in ${cs.filter(c => !this.isIn(c, whole[0])).map(c => '>' + this.label(c)).join(' or ')}.`);
    for (const st of a.steps) {
      const c = this.ctx(st.ctx), next = new Set();
      for (const id of found) for (const e of this.ends(id)) if (e.ctx === c) { if (e.a === id) next.add(e.b); else if (!this.has(c, 'Directed')) next.add(e.a); }
      const ids = isId(st.peer) ? [...next].filter(x => x === st.peer.t.toUpperCase()) : this.named(st.peer, [...next]);
      if (!ids.length) fail(`No >${this.label(c)} tie leads from '${this.label(found[0])}' to '${st.peer.t}'.`);
      found = ids;
    }
    return found;
  }
  one(a, kinds, what) {
    let m = this.matches(a);
    if (kinds) { const f = m.filter(id => id !== ABSURDOS && kinds.includes(this.get(id).k)); if (!f.length) fail(m[0] === ABSURDOS ? 'ABSURDOS can’t be edited or managed.' : `${this.label(m[0])} (${m[0]}) is not ${what}.`); m = f; }
    if (m.length > 1) fail(`${m.length} instances match. Use an ID, or name more contexts.`, m.slice(0, 40).map(id => this.row(id, this.place(id))));
    return m[0];
  }
  plain(a, what) { if (a.props.length) fail(`${what} doesn’t take a property.`); return a; }

  // ---------- output: a line is a list of [text, style, id] ----------
  ref(id) { const k = id === ABSURDOS ? 'abs' : { P: 'peer', C: 'ctx', D: 'prop', T: 'id', N: 'str' }[this.get(id).k]; const n = this.label(id); return [k === 'ctx' ? '>' + n : k === 'peer' && n !== id ? `'${n}'` : k === 'str' ? `“${this.get(id).text}”` : n, k, id]; }
  place(id) { const t = this.ends(id).find(t => t.b === id && this.get(t.ctx).sch.includes('Contained') && this.get(t.a).k === 'P'); return t ? `in '${this.label(t.a)}'` : ''; }
  row(id, extra) { return [['  ' + (id === ABSURDOS ? '' : (id + ' ').padEnd(6)), 'dim'], this.ref(id), ...(extra ? [['  ' + extra, 'dim']] : [])]; }
  tieRow(t, from) {
    const dir = this.has(t.ctx, 'Directed') || t.b === ABSURDOS, back = from === t.b && t.a !== t.b, [x, y] = back ? [t.b, t.a] : [t.a, t.b];
    return [['  ' + (t.id + ' ').padEnd(6), 'dim'], this.ref(x), [dir && back ? ' ←[' : ' —[', 'dim'], this.ref(t.ctx), [dir && !back ? ']→ ' : ']— ', 'dim'], this.ref(y)];
  }
  show(def, v, id) {
    if (def.type === 'Enum') { const t = this.ends(id).find(t => t.ctx === def.ctx && t.a === id); return t ? this.ref(t.b) : ['not chosen', 'dim']; }
    if (def.type === 'Time') return [v ? new Date(v).toLocaleString() : 'not set', v ? 'val' : 'dim'];
    if (def.type === 'Directorate') return [`${v.length} item${v.length === 1 ? '' : 's'}`, 'val'];
    return v === null ? ['not set', 'dim'] : [def.type === 'String' ? `"${v}"` : String(v), 'val'];
  }
  text(f) { return f.blob ? this.blobs.get(f.blob) : f.content; }
  files(list, full) {
    return list.flatMap((f, i) => {
      const t = this.text(f), size = f.size === undefined ? '' : f.size < 1024 ? `  ${f.size} B` : `  ${(f.size / 1024).toFixed(1)} KB`;
      const head = [['    ' + f.name, 'val'], ['  ' + f.mime + size + (i === 0 ? '  primary' : '') + (f.why ? `  ${f.why}, so its content wasn’t kept` : ''), 'dim']];
      if (!t) return [head]; const lines = t.trimEnd().split(/\r?\n/);
      if (!full || (lines.length === 1 && t.length < 80)) return [[...head, [lines.length > 1 || t.length > 80 ? `  "${lines[0].slice(0, 60)}…"` : `  "${t}"`, 'val']]];
      const cut = lines.slice(0, 400).map(l => [['    ' + (l.length > 400 ? l.slice(0, 400) + '…' : l), 'text']]);
      return [head, ...cut, ...(lines.length > 400 ? [[[`    and ${lines.length - 400} more lines`, 'dim']]] : [])];
    });
  }
  propsOf(id) { const p = this.get(id).props || {}; return Object.keys(p).filter(k => k !== 'Media' && !this.get(k).gone).map(k => [this.get(k), p[k]]); }

  // ---------- running a line ----------
  exec(src) {
    const lines = []; let clear = false;
    this.out = (...seg) => lines.push(seg); this.block = l => lines.push(l); this.wipe = () => { lines.length = 0; clear = true; };
    // this.ok is the exit status of the last command that ran, like $? being 0
    const step = fn => { this.ok = true; try { fn(); } catch (e) { if (!(e instanceof Fail)) throw e; this.ok = false; lines.push([[e.message, 'err']], ...e.lines); } };
    if (this.pending) { const p = this.pending; this.pending = null; step(() => p.fn(typeof src === 'string' ? src.trim() : src)); }
    else { this.chain = []; step(() => { this.chain = split(src); }); }
    // && and || rank equally and read left to right. A question pauses the line until it is answered.
    while (!this.pending && this.chain.length) { const { op, cmd } = this.chain.shift(); if (!op || (op === '&&') === this.ok) step(() => this.run(cmd)); }
    if (this.pending) lines.push([[this.pending.q, 'ask']]);
    return { ok: this.ok, lines, clear, asking: !!this.pending, zip: this.pending ? this.pending.zip : undefined };
  }
  ask(q, fn) { this.pending = { q, fn }; }
  confirm(q, fn, src) { this.ask(q + ' (y/n)', a => { if (/^y(es)?$/i.test(a)) { fn(); } else this.declined(); }); }
  declined() { this.ok = false; this.out(['Nothing changed.', 'dim']); }
  run(src) {
    const m = /^(\S+)\s*([\s\S]*)$/.exec(src), key = low(m[1]);
    if (key === 'cor') {
      if (!m[2]) fail('cor is a prefix. Put a command after it, as in: cor ABS P-12');
      if (/^cor\b/i.test(m[2])) fail('One cor is enough.');
      return this.confirm(`Run “${m[2]}” once at Core level?`, () => {
        const back = () => this.out(['Back at Moderate.', 'dim']); this.run(m[2]);
        if (this.pending) { const p = this.pending, fn = p.fn; p.fn = a => { fn(a); if (!this.pending) back(); }; } else back();
      });
    }
    if (key === 'help' || key === '?') return this.help(m[2]);
    if (key === 'clear') { if (m[2]) fail(`I didn’t expect “${m[2]}”.`); return this.wipe(); }
    const cmd = HELP.find(h => low(h[0]) === key);
    if (!cmd) fail(`${m[1]} is not a command. Type Help to see them all.`);
    this.src = src;
    try { this['c' + cmd[0]](new Reader(m[2])); }
    catch (e) { if (e instanceof Fail && /^(Missing|Expected|I didn)/.test(e.message)) e.lines.push([['Usage: ', 'dim'], [cmd[0] + ' ', 'cmd'], [cmd[1], 'prop']]); throw e; }
  }
  did() { this.log.push(this.src); }
  change(label, fn) { const src = this.src, r = this.commit(label, fn); this.log.push(src); return r; }
  help(w) {
    const h = HELP.filter(h => !w || low(h[0]) === low(w)); if (!h.length) fail(`${w} is not a command.`);
    for (const [c, a, d] of h) { this.out(['  ' + c.padEnd(5), 'cmd'], [a.padEnd(26), 'prop'], [d, 'text']); }
    if (w) return;
    this.out(['  cor  ', 'cmd'], ['(command)'.padEnd(26), 'prop'], ['Run one command at Core level.', 'text']);
    this.out(['  Clear', 'cmd'], [' '.repeat(26), 'prop'], ['Clear the screen. Nothing in Condex changes.', 'text']);
    this.out(['  &&   ', 'cmd'], ['(command) && (command)'.padEnd(26), 'prop'], ['Run the second only if the first worked.', 'text']);
    this.out(['  ||   ', 'cmd'], ['(command) || (command)'.padEnd(26), 'prop'], ['Run the second only if the first failed or found nothing.', 'text']);
    this.out(['Paths  ', 'dim'], [">Icons, >Applications, 'MyIcon'/Media/image/png", 'text'], ['  an ID such as P-3 works anywhere', 'dim']);
    this.out(['Follow ', 'dim'], ["'Projects'>Files'Condex'", 'text'], ['  written without spaces', 'dim']);
    this.out(['Repos  ', 'dim'], ['Git github.com/owner/repo', 'text'], ['  also gitlab.com and bitbucket.org, or any repo zip with Git alone', 'dim']);
    this.out(['Lists  ', 'dim'], ['Vw contexts, Vw peers, Vw properties', 'text']);
  }
  cVw(r) {
    if (r.end()) return this.viewCtx(this.loc.ctxs);
    const a = r.arg('an instance'); r.done();
    const w = a.peer && !a.peer.q && !a.ctxs.length && !a.props.length && !a.steps.length && low(a.peer.t);
    const kind = { peers: 'P', peer: 'P', contexts: 'C', context: 'C', ties: 'T', properties: 'D', property: 'D' }[w];
    if (kind && !this.named(a.peer, this.all('P').map(p => p.id)).length) {
      const l = this.all(kind); if (!l.length) this.out(['None yet.', 'dim']);
      for (const x of l) this.block(kind === 'T' ? this.tieRow(x) : this.row(x.id, kind === 'C' ? (x.sch.join(' + ') || 'Free') + (x.core ? '  built in' : '') : kind === 'D' ? x.type : ''));
      return;
    }
    if (!a.peer && a.ctxs.length > 1) return this.viewCtx(a.ctxs.map(c => this.ctx(c)));
    const m = this.matches(a);
    if (m.length > 1) { this.out([`${m.length} instances match:`, 'text']); for (const id of m.slice(0, 200)) this.block(this.row(id, this.place(id))); return; }
    const id = m[0];
    if (a.props.length) return this.viewProp(id, a.props);
    if (id === ABSURDOS) return this.out(['ABSURDOS ', 'abs'], ['is.', 'text']);
    const x = this.get(id);
    if (x.k === 'C') return this.viewCtx([id]);
    if (x.k === 'T') { this.block(this.tieRow(x)); for (const [d, v] of this.propsOf(id)) this.out(['    ' + d.name + ': ', 'prop'], this.show(d, v, id)); return; }
    if (x.k === 'D') return this.out([x.id + ' ', 'dim'], this.ref(id), [`  ${x.type}` + (x.type === 'Enum' ? `, options from >${this.label(x.from)}` : x.def !== null ? `, default ${x.def}` : ''), 'text']);
    if (x.k === 'N') {
      const chain = []; for (let n = x; n; n = n.up === ABSURDOS ? null : this.get(n.up)) chain.push(n.text);
      this.out(['  ' + chain.join(' → ') + ' → ', 'str'], this.ref(ABSURDOS));
      for (const n of this.all('N').filter(n => n.up === id && this.index().live.has(n.id))) this.block(this.row(n.id, 'next in the chain'));
      for (const t of this.ends(id)) this.block(this.row(t.b, 'named by it')); return;
    }
    this.out([id + ' ', 'dim'], this.ref(id));
    const f = (n, ...v) => this.out(['  ' + (n + ':').padEnd(11), 'prop'], ...v), ns = this.names(id);
    f('names', [ns.length ? ns.map(n => `'${n}'`).join(', ') : 'none', ns.length ? 'val' : 'dim']);
    f('owned by', this.ref(this.index().owner[id]));
    f('Created', [new Date(x.created).toLocaleString(), 'val']);
    f('Modified', [new Date(x.modified).toLocaleString(), 'val']);
    f('Media', x.props.Media && x.props.Media.length ? [`${x.props.Media.length} item${x.props.Media.length > 1 ? 's' : ''}`, 'val'] : ['empty', 'dim']);
    for (const l of this.files(x.props.Media || [])) this.block(l);
    for (const [d, v] of this.propsOf(id)) { f(d.name, this.show(d, v, id)); if (d.type === 'Directorate') for (const l of this.files(v)) this.block(l); }
  }
  viewCtx(cs) {
    const ids = cs.map(c => this.members(c)).reduce((a, b) => a.filter(x => b.includes(x)));
    const head = cs.flatMap((c, i) => [...(i ? [[', ', 'dim']] : []), this.ref(c)]);
    this.block([...head, [`  ${cs.length > 1 ? '' : (this.get(cs[0]).sch.join(' + ') || 'Free') + ', '}${ids.length} instance${ids.length === 1 ? '' : 's'}`, 'dim']]);
    if (cs.length === 1 && this.has(cs[0], 'Contained')) {
      const c = cs[0], seen = new Set(), inside = new Set(ids), kids = {}, tops = []; let left = 300;
      for (const id of ids) { const p = this.parent(id, c); if (inside.has(p)) (kids[p] = kids[p] || []).push(id); else tops.push(id); }
      const walk = (id, d) => { if (seen.has(id)) return; seen.add(id); if (left-- > 0) this.block([['  ' + (id + ' ').padEnd(6) + '  '.repeat(d), 'dim'], this.ref(id)]); for (const k of kids[id] || []) walk(k, d + 1); };
      tops.forEach(id => walk(id, 0)); if (left < 0) this.out([`  and ${-left} more`, 'dim']);
    } else { for (const id of ids.slice(0, 300)) this.block(this.row(id)); if (ids.length > 300) this.out([`  and ${ids.length - 300} more`, 'dim']); }
  }
  viewProp(id, segs) {
    const { def, list, segs: s } = this.findProp(id, segs);
    if (!list) { if (s.length) fail(`${def.name} has nothing inside it.`); return this.out(['  ' + def.name + ': ', 'prop'], def.fixed ? [new Date(def.fixed).toLocaleString(), 'val'] : this.show(def, this.get(id).props[def.id], id)); }
    const f = this.pick(list, s); if (!f.length) fail(s.length ? `${def.name} holds nothing at /${s.join('/')}.` : `${def.name} is empty.`);
    for (const l of this.files(f, f.length === 1)) this.block(l);
  }
  // /Media/MIME/Image/png, /Media/image/png and /Media/'icon.png' all work
  pick(list, s) {
    if (s.length && low(s[0]) === 'mime') s = s.slice(1);
    if (!s.length) return list;
    const byName = s.length === 1 ? list.filter(f => low(f.name) === low(s[0])) : [];
    return byName.length ? byName : list.filter(f => (f.mime + '/').startsWith(low(s.join('/')) + '/'));
  }
  def(name) { const d = this.all('D'); return isId({ t: name }) && this.get(name.toUpperCase())?.k === 'D' ? this.byId({ t: name }) : d.find(x => x.name === name) || d.find(x => low(x.name) === low(name)); }
  findProp(id, segs) {
    if (id === ABSURDOS) fail('ABSURDOS has no properties. It only is.');
    const x = this.get(id), [p, ...s] = segs;
    if (!x.props) fail(`${id} can’t hold properties.`);
    if (x.k === 'P' && low(p) === 'media') return { def: { name: 'Media', type: 'Directorate' }, list: x.props.Media || [], segs: s };
    if (x.k === 'P' && /^(created|modified)$/i.test(p)) return { def: { name: low(p) === 'created' ? 'Created' : 'Modified', type: 'Time', fixed: x[low(p)] }, segs: s };
    const d = this.def(p);
    if (!d) fail(`No property is named '${p}'. Define it with: Pro '${p}' String`);
    if (!(d.id in x.props)) fail(`'${this.label(id)}' doesn’t have ${d.name}. Add it with: Add ${id} '${d.name}'`);
    return { def: d, list: d.type === 'Directorate' ? x.props[d.id] : null, segs: s };
  }
  cVt(r) {
    const id = r.end() && this.loc.peer ? this.loc.peer : this.one(this.plain(r.arg('a peer'), 'Vt'));
    let c = null; if (!r.end()) { c = this.ctxArg(r); r.done(); }
    if (id === ABSURDOS) {
      const t = this.all('T').filter(t => t.b === ABSURDOS && (!c || t.ctx === c)); for (const x of t) this.block(this.tieRow(x));
      const g = Object.values(this.s.i).filter(x => x.gone && (x.k === 'P' || x.k === 'C' || x.k === 'D'));
      if (!c && g.length) this.out(['  absolved: ', 'dim'], [g.map(x => x.id).join(', '), 'abs']);
      if (!t.length && (c || !g.length)) this.out(['Nothing has been absolved.', 'dim']); return;
    }
    const all = this.ends(id).filter(t => !c || t.ctx === c);
    this.block([this.ref(id), [`  ${all.length} tie${all.length === 1 ? '' : 's'}${c ? ' in >' + this.label(c) : ''}`, 'dim']]);
    for (const t of [...all].sort((a, b) => num(a.ctx) - num(b.ctx))) this.block(this.tieRow(t, id));
  }
  ctxArg(r) { const a = r.arg('a context'); this.plain(a, 'A context'); if (a.ctxs.length + (a.peer ? 1 : 0) !== 1 || a.steps.length) fail('Name one context here.'); return this.ctx(a.ctxs[0] || a.peer); }
  go(loc) { this.trail.push(this.loc); this.loc = loc; this.ahead = []; } // somewhere new, so nothing is ahead
  cTrv(r) {
    if (r.end()) { // a moderator's origin is their Personal context
      const o = this.s.personal, l = this.loc;
      if (!l.peer && l.ctxs.length === 1 && l.ctxs[0] === o) return this.out(['You are already at your origin, ', 'text'], this.ref(o));
      this.go({ peer: null, ctxs: [o] });
      return this.out(['Back at your origin, ', 'text'], this.ref(o));
    }
    const a = this.plain(r.arg('an instance'), 'Trv'); r.done();
    const shift = cs => {
      const same = cs.length === this.loc.ctxs.length && cs.every(c => this.loc.ctxs.includes(c)), p = this.loc.peer;
      const stay = p && !same && cs.every(c => this.isIn(c, p));
      this.go({ peer: stay ? p : null, ctxs: [...new Set(cs)] });
      this.block([['Looking through ', 'text'], ...cs.flatMap((c, i) => [...(i ? [[', ', 'dim']] : []), this.ref(c)]), ...(stay ? [[' from ', 'text'], this.ref(p)] : [])]);
    };
    if (!a.peer) return shift(a.ctxs.map(c => this.ctx(c)));
    const id = this.one(a);
    if (id === ABSURDOS) fail('ABSURDOS has no place to travel to. It only is.');
    const k = this.get(id).k;
    if (k === 'C') return shift([id]);
    if (k !== 'P') fail(`${id} is not a place. Travel to a peer or a context.`);
    let cs = a.steps.length ? [this.ctx(a.steps[a.steps.length - 1].ctx)] : a.ctxs.length ? a.ctxs.map(c => this.ctx(c)) : this.loc.ctxs, moved = false;
    if (!cs.every(c => this.isIn(c, id))) { const o = this.index().owner[id]; cs = [this.isIn(o, id) ? o : (this.all('C').find(c => this.isIn(c.id, id)) || { id: o }).id]; moved = true; }
    this.go({ peer: id, ctxs: cs });
    this.block([['At ', 'text'], this.ref(id), [moved ? ', now looking through ' : ', looking through ', 'text'], ...cs.flatMap((c, i) => [...(i ? [[', ', 'dim']] : []), this.ref(c)])]);
  }
  cBck(r) { r.done(); if (!this.trail.length) fail('This is where you started.'); this.ahead.push(this.loc); this.loc = this.trail.pop(); this.block([['Back to ', 'text'], ...this.where()]); }
  cFwd(r) { r.done(); if (!this.ahead.length) fail('There is nothing to go forward to.'); this.trail.push(this.loc); this.loc = this.ahead.pop(); this.block([['Forward to ', 'text'], ...this.where()]); }
  where() { const l = this.loc, cs = l.ctxs.flatMap((c, i) => [...(i ? [[', ', 'dim']] : []), this.ref(c)]); return l.peer ? [...cs, [', ', 'dim'], this.ref(l.peer)] : cs; }
  cFnd(r) {
    if (r.end()) fail('Missing text.');
    const t = r.word('text').t, c = r.end() ? null : this.ctxArg(r); r.done();
    const nodes = this.all('N').filter(n => low(n.text).startsWith(low(t)) && this.index().live.has(n.id));
    const hit = new Map();
    for (const n of nodes) for (const e of this.ends(n.id)) if (e.ctx === NAMES && (!c || this.isIn(c, e.b))) hit.set(e.b + n.text, [e.b, n.text]);
    const start = nodes.find(n => n.text.length === t.length);
    if (start) { const ch = []; for (let n = start; n; n = n.up === ABSURDOS ? null : this.get(n.up)) ch.unshift(n.text); this.out(['  '], this.ref(ABSURDOS), [' → ' + ch.join(' → '), 'str']); }
    for (const [id, n] of hit.values()) this.block(this.row(id, n === this.label(id) ? this.place(id) : `as '${n}'`));
    const cs = c ? [] : this.all('C').filter(x => low(x.name).startsWith(low(t))); for (const x of cs) this.block(this.row(x.id));
    if (!hit.size && !cs.length) this.ok = false, this.out([`No name starts with “${t}”${c ? ' in >' + this.label(c) : ''}.`, 'dim']);
  }
  nameArg(r) { if (r.end()) fail('Missing a name.'); const n = r.word('a name').t; return n; }
  cNew(r) {
    if (r.end()) fail('Missing a type: peer or context.');
    const k = low(r.word('a type').t); if (k !== 'peer' && k !== 'context') fail(k === 'tie' ? 'Make ties with Tie.' : k === 'property' ? 'Define properties with Pro.' : 'New makes a peer or a context.');
    const name = r.end() ? null : this.nameArg(r); r.done();
    if (k === 'context') {
      if (!name) fail('A context needs a name.'); this.freeCtx(name);
      const c = this.change('New context', () => this.reg('C', { name, sch: [] }));
      return this.out(['Registered ', 'text'], this.ref(c.id), [` as ${c.id}, Free`, 'dim']);
    }
    const p = this.change('New peer', () => this.newPeer(name));
    this.block([['Registered ', 'text'], this.ref(p.id), [` as ${p.id} in `, 'dim'], ...this.loc.ctxs.flatMap((c, i) => [...(i ? [[', ', 'dim']] : []), this.ref(c)])]);
  }
  freeCtx(name) { const c = this.all('C').find(c => low(c.name) === low(name)); if (c) fail(`${c.id} is already named >${c.name}, and paths need context names to be unique.`); }
  cNm(r) {
    const id = this.one(this.plain(r.arg('an instance'), 'Nm'), ['P', 'C', 'D'], 'something you can name'), n = this.nameArg(r); r.done(); const x = this.get(id);
    if (x.k === 'P') {
      if (this.names(id).includes(n)) fail(`${id} already has that name.`);
      this.change('Nm', () => { this.addName(id, n); this.touch(id); });
      return this.out([id + ' ', 'dim'], ['is now also ', 'text'], [`'${n}'`, 'peer', id]);
    }
    if (x.core || x.fixed) fail(`${id} is built in and keeps its name.`);
    if (x.k === 'C') this.freeCtx(n); else if (this.def(n)) fail(`A property is already named '${n}'.`);
    const was = x.name; this.change('Nm', () => { this.get(id).name = n; this.ix = null; });
    this.out([`${was} is now `, 'text'], this.ref(id), [x.k === 'C' ? '  a context has only one name' : '', 'dim']);
  }
  cXnm(r) {
    const id = this.one(this.plain(r.arg('an instance'), 'Xnm'), ['P'], 'a peer, and only peers can lose a name'), n = this.nameArg(r); r.done();
    const t = this.ends(id).find(t => t.ctx === NAMES && this.get(t.a).text === n); if (!t) fail(`${id} isn’t named '${n}'.`);
    this.change('Xnm', () => { this.kill(this.get(t.id)); this.touch(id); });
    this.out([id, 'dim'], [this.names(id).length ? ' keeps the name ' : ' has no name now, only its ID', 'text'], ...(this.names(id).length ? [this.ref(id)] : []));
  }
  usable(c) { if (this.get(c).core) fail(`>${this.label(c)} is kept by Core. Use ${{ [NAMES]: 'Nm and Xnm', [OWNS]: 'New', [MODERATES]: 'Grt and Rvk' }[c]} instead.`); return c; }
  pair(r) {
    const a = this.one(this.plain(r.arg('a peer'), 'Tie'), ['P', 'C'], 'a peer or a context'), second = this.plain(r.arg('a second peer'), 'Tie');
    const m = this.matches(second), b = m[0] === ABSURDOS ? ABSURDOS : this.one(second, ['P', 'C'], 'a peer or a context');
    let cs = r.end() ? null : [this.usable(this.ctxArg(r))]; r.done();
    if (!cs) cs = b !== ABSURDOS && this.get(b).k === 'C' ? [this.usable(b)] : this.loc.ctxs.map(c => this.usable(c));
    return { a, b, cs };
  }
  cTie(r) {
    const { a, b, cs } = this.pair(r);
    if (b === ABSURDOS) return this.absIn(a, cs);
    const made = this.change('Tie', () => cs.map(c => this.makeTie(a, b, c)));
    for (const m of made) { this.block(this.tieRow(m.tie)); if (m.old) this.out([`    replaced ${m.old.id}, because >${this.label(m.old.ctx)} is Exclusive`, 'dim']); }
  }
  cXtie(r) {
    const { a, b, cs } = this.pair(r);
    const ts = cs.map(c => this.ends(a).find(t => t.ctx === c && ((t.a === a && t.b === b) || (t.a === b && t.b === a)))).filter(Boolean);
    if (!ts.length) fail(`They aren’t tied in ${cs.map(c => '>' + this.label(c)).join(', ')}.`);
    this.change('Xtie', () => ts.forEach(t => this.kill(this.get(t.id))));
    for (const t of ts) this.out([`Untied ${t.id}. Both ends are untouched.`, 'text']);
  }
  cSch(r) {
    const c = this.usable(this.ctxArg(r)), w = this.nameArg(r); r.done();
    const s = SCHEMITES.find(x => low(x) === low(w)); if (!s) fail(`${w} is not a schemite. Choose ${SCHEMITES.join(', ')}.`);
    const cur = this.get(c).sch; if (cur.includes(s)) fail(`>${this.label(c)} is already ${s}.`);
    const next = s === 'Free' ? [] : [...cur, s], bad = this.check(c, next), src = this.src;
    const stuck = bad.find(b => !b.tie); if (stuck) fail(`>${this.label(c)} can’t be ${s} yet: ${stuck.why} Rename one first.`);
    const apply = () => { this.src = src; this.change('Sch', () => { bad.forEach(b => this.kill(this.get(b.tie))); this.get(c).sch = next; }); this.out(this.ref(c), [` is now ${next.join(' + ') || 'Free'}`, 'text'], [bad.length ? `, ${bad.length} tie${bad.length > 1 ? 's' : ''} disconnected` : '', 'dim']); };
    if (!bad.length) return apply();
    this.out([`${bad.length} tie${bad.length > 1 ? 's' : ''} would break:`, 'text']); for (const b of bad) this.block(this.tieRow(this.get(b.tie)));
    this.confirm(`Disconnect ${bad.length > 1 ? 'them' : 'it'} and make >${this.label(c)} ${s}?`, apply);
  }
  parse(d, raw) {
    if (d.type === 'Num') { if (raw.trim() === '' || !isFinite(raw)) fail(`${d.name} is a Num, and “${raw}” isn’t a number.`); return +raw; }
    if (d.type === 'Bool') { if (!/^(true|false)$/i.test(raw)) fail(`${d.name} is a Bool. Use true or false.`); return low(raw) === 'true'; }
    if (d.type === 'Time') { const t = low(raw) === 'now' ? new Date() : new Date(/^\d{4}-\d\d-\d\d$/.test(raw) ? raw + 'T00:00' : raw); if (isNaN(t)) fail(`${d.name} is a Time. Use a date such as 2026-12-23 or 2026-12-23T14:30, or now.`); return t.toISOString(); }
    return raw;
  }
  define(name, type, extra) {
    return this.commit('Pro', () => {
      const d = { name, type, def: null };
      if (type === 'Enum') { d.from = extra; d.ctx = this.reg('C', { name, sch: ['Directed', 'Exclusive'] }).id; }
      else if (extra !== null && extra !== undefined) d.def = this.parse(d, extra);
      const x = this.reg('D', d); if (d.ctx) this.get(d.ctx).enumOf = x.id; return x;
    });
  }
  cPro(r) {
    const name = this.nameArg(r), w = r.end() ? fail('Missing a type: ' + TYPES.join(', ') + '.') : r.word('a type').t;
    const type = TYPES.find(t => low(t) === low(w)); if (!type) fail(`${w} is not a type. Choose ${TYPES.join(', ')}.`);
    if (/^(media|created|modified)$/i.test(name) || this.def(name)) fail(`A property is already named '${name}'.`);
    let extra = null;
    if (type === 'Enum') { if (r.end()) fail(`An Enum takes the context that holds its options, as in: Pro '${name}' Enum >Statuses`); extra = this.ctxArg(r); this.freeCtx(name); }
    else if (type !== 'Directorate') extra = r.rest(); r.done();
    const d = this.define(name, type, extra); this.did();
    this.out(['Defined ', 'text'], this.ref(d.id), [` as ${d.id}, ${type}`, 'dim']);
    if (d.ctx) this.out(['  Selections are ties in ', 'dim'], this.ref(d.ctx), [', which is Exclusive', 'dim']);
  }
  file(name) { const e = low(name.split('.').pop()); return { name, mime: MIME[e] || 'application/octet-stream', content: '' }; }
  cAdd(r) {
    const a = r.arg('a peer'), id = this.one(a, ['P', 'C', 'T'], 'something that holds properties');
    if (a.props.length) {
      const f = this.findProp(id, a.props); if (!f.list || f.segs.length) fail('Only a Directorate such as Media holds items.');
      const n = this.nameArg(r); r.done(); if (f.list.some(x => low(x.name) === low(n))) fail(`${f.def.name} already holds ${n}.`);
      this.change('Add', () => { const p = this.get(id).props, k = f.def.id || 'Media'; (p[k] = p[k] || []).push(this.file(n)); this.touch(id); });
      return this.out([`Added ${n} to `, 'text'], this.ref(id), ['/' + f.def.name, 'prop']);
    }
    const name = this.nameArg(r), raw = r.rest(), src = this.src;
    if (/^(media|created|modified)$/i.test(name)) fail(`Every peer already has ${name}.`);
    const d = this.def(name);
    if (d) return this.put(id, d, raw);
    const types = TYPES.filter(t => t !== 'Enum');
    this.ask(`'${name}' isn’t defined. Type ${types.join(', ')} to define it now, or n to stop.`, ans => {
      const t = types.find(t => low(t) === low(ans)); if (!t) return this.declined();
      if (raw !== null && t !== 'Directorate') this.parse({ name, type: t }, raw);
      const nd = this.define(name, t, null); this.log.push(`Pro '${name}' ${t}`);
      this.out(['Defined ', 'text'], this.ref(nd.id), [` as ${nd.id}, ${t}`, 'dim']); this.src = src; this.put(id, nd, raw);
    });
  }
  put(id, d, raw) {
    if (d.id in this.get(id).props) fail(`'${this.label(id)}' already has ${d.name}. Change it with Set.`);
    this.change('Add', () => { this.get(id).props[d.id] = d.type === 'Directorate' ? [] : d.type === 'Enum' ? true : raw !== null ? this.parse(d, raw) : d.def; if (d.type === 'Enum' && raw !== null) this.choose(id, d, raw); this.touch(id); });
    this.out(this.ref(id), ['/' + d.name + ' = ', 'prop'], this.show(d, this.get(id).props[d.id], id));
  }
  choose(id, d, raw) {
    const opts = this.members(d.from), hit = /^P-\d+$/i.test(raw) ? opts.filter(o => o === raw.toUpperCase()) : this.named({ t: raw }, opts);
    if (hit.length !== 1) fail(`${d.name} takes one of: ${opts.map(o => this.label(o)).join(', ') || 'nothing yet, because >' + this.label(d.from) + ' is empty'}.`);
    const cur = this.ends(id).find(t => t.ctx === d.ctx && t.a === id); if (cur && cur.b === hit[0]) fail(`${d.name} is already ${raw}.`);
    this.makeTie(id, hit[0], d.ctx);
  }
  cSet(r) {
    const a = r.arg('a peer/property'); if (!a.props.length) fail("Say which property, as in: Set 'MyIcon'/Finished true");
    const id = this.one({ ...a, props: [] }, ['P', 'C', 'T'], 'something that holds properties'), { def: d, list, segs } = this.findProp(id, a.props);
    if (d.fixed) fail(`${d.name} is kept by Core and is read-only.`);
    const raw = r.rest(); if (raw === null) fail('Missing a value.');
    if (list) {
      if (!segs.length) fail(`${d.name} holds items. Set one of them, as in: Set ${id}/${d.name}/'notes.txt' Hello`);
      const f = this.pick(list, segs); if (f.length !== 1) fail(f.length ? `${f.length} items match. Use the item’s name.` : `${d.name} holds nothing at /${segs.join('/')}.`);
      this.change('Set', () => { const f2 = this.get(id).props[d.id || 'Media'].find(x => x.name === f[0].name); f2.content = raw; delete f2.blob; delete f2.why; if (f2.size !== undefined) f2.size = new TextEncoder().encode(raw).length; this.touch(id); });
      return this.out([f[0].name, 'val'], [' now holds ', 'text'], [`"${raw}"`, 'val']);
    }
    if (segs.length) fail(`${d.name} has nothing inside it.`);
    this.change('Set', () => { if (d.type === 'Enum') this.choose(id, d, raw); else this.get(id).props[d.id] = this.parse(d, raw); this.touch(id); });
    this.out(this.ref(id), ['/' + d.name + ' = ', 'prop'], this.show(d, this.get(id).props[d.id], id));
  }
  cXpro(r) {
    const a = r.arg('a peer/property'); r.done(); if (!a.props.length) fail("Say which property, as in: Xpro 'MyIcon'/Finished");
    const id = this.one({ ...a, props: [] }), { def: d, list, segs } = this.findProp(id, a.props);
    if (d.fixed || (d.name === 'Media' && !segs.length)) fail(`${d.name} is built in and stays on every peer.`);
    if (segs.length) {
      const f = this.pick(list || [], segs); if (f.length !== 1) fail(f.length ? `${f.length} items match. Use the item’s name.` : `${d.name} holds nothing at /${segs.join('/')}.`);
      this.change('Xpro', () => { const p = this.get(id).props, k = d.id || 'Media'; p[k] = p[k].filter(x => x.name !== f[0].name); this.touch(id); });
      return this.out([`Took ${f[0].name} out of `, 'text'], this.ref(id), ['/' + d.name, 'prop']);
    }
    this.change('Xpro', () => { delete this.get(id).props[d.id]; for (const t of this.ends(id)) if (d.ctx && t.ctx === d.ctx && t.a === id) this.kill(t); this.touch(id); });
    this.out([`Took ${d.name} off `, 'text'], this.ref(id), ['. The definition stays.', 'dim']);
  }
  absIn(id, cs) {
    if (id === ABSURDOS) fail('ABSURDOS can’t be deleted, edited or managed.');
    for (const c of cs) if (!this.isIn(c, id)) fail(`'${this.label(id)}' isn’t in >${this.label(c)}.`);
    this.change('ABS', () => { for (const c of cs) { for (const t of this.ends(id)) if (t.ctx === c) this.kill(t); this.reg('T', { a: id, ctx: c, b: ABSURDOS }); } });
    this.block([['Absolved ', 'text'], this.ref(id), [' within ', 'text'], ...cs.map(c => this.ref(c)), ['. It stays defined everywhere else.', 'dim']]);
  }
  cABS(r) {
    const a = this.plain(r.arg('an instance'), 'ABS'), id = this.one(a);
    if (id === ABSURDOS) fail('ABSURDOS can’t be deleted, edited or managed.');
    const all = !r.end() && /^all\s*$/i.test(r.s.slice(r.i));
    if (!all && !r.end()) { if (/\sall\s*$/i.test(r.s.slice(r.i))) fail("all absolves peers everywhere, so it can’t be limited to one context. To choose the tree, put its context first: ABS >Files, 'Projects' all"); const c = this.usable(this.ctxArg(r)); r.done(); if (this.get(id).k !== 'P' && this.get(id).k !== 'C') fail('Only peers and contexts can be absolved within a context.'); return this.absIn(id, [c]); }
    const x = this.get(id);
    if (x.core) fail(`>${x.name} is built in and can’t be destroyed.`); if (x.fixed) fail(x.k === 'P' ? 'That is you.' : 'That is your Personal context.');
    if (x.k === 'N') fail('Name nodes belong to the registry. Remove a name with Xnm.');
    if (x.k === 'T' && (x.ctx === OWNS || x.ctx === NAMES)) fail(x.ctx === OWNS ? 'Every peer must have an owning context.' : 'Remove a name with Xnm.');
    if (x.enumOf && !this.get(x.enumOf).gone) fail(`>${x.name} holds the selections of a property. Absolve ${x.enumOf} instead.`);
    const user = x.k === 'C' && this.all('D').find(d => d.from === id); if (user) fail(`${user.name} takes its options from >${x.name}. Absolve ${user.id} first.`);
    if (!all) return this.absolve(id, x.k === 'C' ? this.only(id, this.members(id).filter(p => this.get(p).from === id)) : [], 'pulled ');
    if (x.k !== 'C' && x.k !== 'P') fail('all works on a context, or on a peer in a Contained context.');
    const { doomed, stay, under } = x.k === 'C' ? this.inside(id) : this.beneath(id, a.ctxs.map(c => this.ctx(c))), src = this.src;
    if (!doomed.length && !stay.length) return this.absolve(id, []);
    const list = (ids, end) => { const seg = ids.slice(0, 8).flatMap((p, i) => [...(i ? [[', ', 'dim']] : []), this.ref(p)]); this.block([[`  ${ids.length.toLocaleString()} peer${ids.length === 1 ? '' : 's'} ${end}: `, 'text'], ...seg, ...(ids.length > 8 ? [[` and ${(ids.length - 8).toLocaleString()} more`, 'dim']] : [])]); };
    this.block([['Besides ', 'text'], this.ref(id), [':', 'text']]);
    if (doomed.length) list(doomed, 'will be absolved'); if (stay.length) list(stay, 'will stay, tied elsewhere' + (under ? ', with what is beneath' : ''));
    this.confirm(`Absolve ${x.k === 'C' ? '>' : ''}${this.label(id)}${doomed.length ? ` and ${doomed.length === 1 ? 'that peer' : `those ${doomed.length.toLocaleString()} peers`}` : ''}?`, () => { this.src = src; this.absolve(id, doomed); });
  }
  // Does a tie in some other context hold this peer? Who owns it, its names and its own enum choices don't count.
  shared(p, c) { return !!this.get(p).fixed || this.ends(p).some(t => t.ctx !== c && t.ctx !== OWNS && t.ctx !== NAMES && t.a !== c && t.b !== c && t.b !== ABSURDOS && !(this.get(t.ctx).enumOf && t.a === p)); }
  only(c, ids) { return ids.filter(p => !this.shared(p, c)); }
  inside(c) { const ps = this.members(c).filter(p => this.get(p).k === 'P'), doomed = this.only(c, ps), d = new Set(doomed); return { doomed, stay: ps.filter(p => !d.has(p)) }; }
  beneath(id, named) { // everything under a peer in a Contained context; a peer with another surviving parent stays
    const has = c => this.has(c, 'Contained') && this.ends(id).some(t => t.ctx === c && t.a === id && t.b !== ABSURDOS), any = this.all('C').map(c => c.id).filter(has), near = (named.length ? named : this.loc.ctxs).filter(has);
    const cs = near.length || named.length ? near : any; if (!cs.length) return { doomed: [], stay: [] };
    if (cs.length > 1) fail(`'${this.label(id)}' has peers beneath it in ${cs.map(c => '>' + this.label(c)).join(' and ')}. Choose one, as in: ABS >${this.label(cs[0])}, '${this.label(id)}' all`);
    const c = cs[0], order = [], seen = new Set([id]), kids = {}, up = {};
    for (const t of this.all('T')) if (t.ctx === c && t.b !== ABSURDOS) { (kids[t.a] = kids[t.a] || []).push(t.b); (up[t.b] = up[t.b] || []).push(t.a); }
    for (let q = [id]; q.length;) { const p = q.shift(); for (const k of kids[p] || []) if (!seen.has(k) && this.get(k).k === 'P') { seen.add(k); order.push(k); q.push(k); } }
    const d = new Set([id, ...this.only(c, order)]);
    for (let more = true; more;) { more = false; for (const p of d) if (p !== id && up[p].some(u => !d.has(u))) { d.delete(p); more = true; } }
    return { doomed: order.filter(p => d.has(p)), stay: order.filter(p => !d.has(p) && up[p].some(u => d.has(u))), under: order.some(p => !d.has(p) && !up[p].some(u => d.has(u))) };
  }
  absolve(id, went, kind = '') { // the instance, and the peers that go with it
    const x = this.get(id), name = this.ref(id), out = new Set(went), roots = new Set([id, ...went]); let n = 0, homed = 0;
    if (x.ctx && x.k === 'D') roots.add(x.ctx);
    this.change('ABS', () => {
      const s = this.s.i;
      for (const t of this.all('T')) {
        if (!roots.has(t.ctx) && !roots.has(t.a) && !roots.has(t.b)) continue;
        if (t.ctx === OWNS && !roots.has(t.b)) { homed++; this.reg('T', { a: this.s.personal, ctx: OWNS, b: t.b }); } else if (t.ctx !== OWNS && t.ctx !== NAMES) n++;
        s[t.id].gone = id;
      }
      for (const p of roots) s[p].gone = p;
      this.ix = null;
    });
    this.out(['Absolved ', 'text'], [name[0], name[1]], [' into ', 'text'], this.ref(ABSURDOS), [`. ${id} is kept${n ? `, and ${n.toLocaleString()} tie${n > 1 ? 's' : ''} went with it` : ''}.`, 'dim']);
    if (out.size) this.out([`  ${out.size.toLocaleString()} ${kind}peer${out.size > 1 ? 's' : ''} went too`, 'dim']);
    if (homed) this.out([`  ${homed} peer${homed > 1 ? 's' : ''} it owned moved to `, 'dim'], this.ref(this.s.personal));
  }
  cUnd(r) {
    r.done(); const u = this.undo.pop(); if (!u) fail('There is nothing to undo.');
    const cur = this.s, old = JSON.parse(u.s); // IDs handed out since then stay used, as tombstones
    for (const id in cur.i) if (!old.i[id]) old.i[id] = { ...cur.i[id], gone: cur.i[id].gone || 'Und' };
    old.next = cur.next; this.s = old; this.ix = null; this.fixLoc(); this.log.push('Und');
    this.out([`Undid ${u.label}.`, 'text']);
  }
  grant(r) { const a = this.one(this.plain(r.arg('an actor'), 'A grant'), ['P'], 'an actor'), c = this.ctxArg(r); r.done(); if (this.get(c).core) fail('Core contexts can’t be granted.'); return [a, c, this.ends(a).find(t => t.ctx === MODERATES && t.a === a && t.b === c)]; }
  cGrt(r) { const [a, c, t] = this.grant(r); if (a === this.s.me) fail('You already control your contexts.'); if (t) fail(`Already granted (${t.id}).`); const n = this.change('Grt', () => this.reg('T', { a, ctx: MODERATES, b: c })); this.block(this.tieRow(n)); }
  cRvk(r) { const [a, c, t] = this.grant(r); if (!t) fail(`'${this.label(a)}' has no grant for >${this.label(c)}.`); this.change('Rvk', () => this.kill(this.get(t.id))); this.out([`Revoked ${t.id}.`, 'text']); }

  // ---------- repositories ----------
  // Git stops and waits for the repo's files. The host page gets them with git.js: directly if it can, else from a zip.
  cGit(r) {
    const src = this.src, m = r.end() || r.s[r.i] === '>' ? null : /^\S+/.exec(r.s.slice(r.i)); let from = null, name = null;
    if (m) { from = root.CondexGit.address(m[0].replace(/^['"]|['"]$/g, '')); if (!from) fail('Give the repo’s address, as in: Git github.com/owner/repo'); r.i += m[0].length; }
    if (!r.end()) { if (r.s[r.i] === '>') r.i++; name = this.nameArg(r); r.done(); }
    if (from || name) this.gitHome(from && from.url, name || from.repo);
    const wait = () => this.ask(from && from.zip ? 'Waiting for the repo’s files. Type n to stop.' : 'Choose the repo’s zip. Type n to stop.', a => {
      if (typeof a === 'string') { if (/^no?$/i.test(a)) return this.declined(); wait(); this.pending.zip = zip; return; }
      if (a.error) fail(a.error);
      if (from && a.top && !low(a.top).includes(low(from.repo))) fail(`That zip holds ${a.top}, not ${from.repo}.`);
      this.src = src; this.graft(a, from, name || (from ? from.repo : a.top.replace(/-[0-9a-f]{7,40}$/, '') || 'Repo'));
    });
    const zip = { link: from && from.zip, repo: from && from.path, sub: from ? from.sub : '', from };
    if (from && !from.zip) this.out([`I don’t know where ${from.host} keeps its zips. Download one from the repo’s page.`, 'text']);
    wait(); this.pending.zip = zip;
  }
  gitHome(url, name) { // the context to update, or null to make a new one
    const c = this.all('C').find(c => low(c.name) === low(name)); if (!c) return null;
    if (!url || !c.git || c.git.url !== url) fail(`>${c.name} already exists and isn’t this repo. Give another name, as in: Git ${url ? url.replace(/[@:].*/, '') : ''} >${name}-2`.replace('  ', ' '));
    return c.id;
  }
  graft(tree, from, name) {
    const url = from ? from.url : null, had = this.gitHome(url, name), n = { files: 0, folders: 0, changed: 0, gone: 0, kept: 0, left: 0 }; let ctx = had, home;
    this.change('Git', () => {
      const s = this.s, now = new Date().toISOString(), nodes = new Map(this.all('N').map(x => [x.text, x.id]));
      const mk = (k, o) => { const id = `${k}-${++s.next[k]}`; return s.i[id] = { id, k, ...o }; }; // without reindexing each time
      if (!ctx) ctx = mk('C', { name, sch: ['Contained', 'Indexed'], props: {} }).id;
      s.i[ctx].git = { url, commit: tree.commit };
      const have = new Map(), dropped = new Set();
      if (had) for (const p of Object.values(s.i)) if (p.k === 'P' && p.from === ctx) { if (!p.gone) have.set(p.git, p); else if (p.gone === p.id) dropped.add(p.git); }
      for (const p of have.keys()) dropped.delete(p);
      const add = (path, label, parent, media) => {
        const p = mk('P', { created: now, modified: now, props: media ? { Media: [media] } : {}, git: path, from: ctx }); let up = ABSURDOS, text = '';
        for (const ch of label) { text += ch; let id = nodes.get(text); if (!id) nodes.set(text, id = mk('N', { text, up }).id); up = id; }
        mk('T', { a: ctx, ctx: OWNS, b: p.id, props: {} }); mk('T', { a: up, ctx: NAMES, b: p.id, props: {} });
        if (parent) mk('T', { a: parent.id, ctx, b: p.id, props: {} });
        have.set(path, p); return p;
      };
      const folder = path => {
        if (have.has(path)) return have.get(path); if (dropped.has(path)) return null;
        if (path === '') return add('', name, null);
        const cut = path.lastIndexOf('/'), up = folder(cut < 0 ? '' : path.slice(0, cut)); if (!up) return null;
        n.folders++; return add(path, path.slice(cut + 1), up);
      };
      const seen = new Set(); home = folder('');
      for (const e of tree.entries) {
        const cut = e.path.lastIndexOf('/'), base = e.path.slice(cut + 1), dir = cut < 0 ? '' : e.path.slice(0, cut);
        for (let d = dir; d; d = d.includes('/') ? d.slice(0, d.lastIndexOf('/')) : '') seen.add(d); seen.add(e.path);
        const media = { ...this.file(base), size: e.size }; delete media.content; if (/octet-stream/.test(media.mime) && e.text !== null) media.mime = 'text/plain';
        if (e.text === null) media.why = e.why; else { media.blob = e.key; } media.key = e.key;
        const old = have.get(e.path);
        if (old) {
          const f = (old.props.Media || [])[0];
          if (!f || f.key !== e.key) { if (f && f.key && (f.blob || f.why)) { old.props.Media[0] = media; old.modified = now; n.changed++; } else n.kept++; }
        } else { const up = dropped.has(e.path) ? null : folder(dir); if (!up) { n.left++; continue; } add(e.path, base, up, media); n.files++; }
        if (e.text !== null && !this.blobs.has(e.key)) { this.blobs.set(e.key, e.text); this.fresh.push(e.key); }
      }
      this.ix = null;
      if (had) for (const [path, p] of have) if (path && !seen.has(path)) {
        const f = (p.props.Media || [])[0]; if (f && !f.blob && !f.why) { n.kept++; continue; }
        for (const t of this.ends(p.id)) t.gone = 'Git'; p.gone = 'Git'; n.gone++;
      }
      this.ix = null;
    });
    const say = (k, one, many) => n[k] ? [`${n[k].toLocaleString()} ${n[k] === 1 ? one : many}`] : [], commit = tree.commit ? `, at commit ${tree.commit.slice(0, 7)}` : '';
    const what = had ? [...say('files', 'new file', 'new files'), ...say('folders', 'new folder', 'new folders'), ...say('changed', 'changed', 'changed'), ...say('gone', 'absolved', 'absolved')] : [...say('folders', 'folder', 'folders'), ...say('files', 'file', 'files')];
    this.out([had ? 'Updated ' : 'Pulled into ', 'text'], this.ref(ctx), [`: ${what.join(', ') || 'nothing had changed'}${commit}`, 'text']);
    const odd = {}; for (const e of tree.entries) if (e.why) odd[e.why] = (odd[e.why] || 0) + 1;
    if (Object.keys(odd).length) this.out(['  Listed without their content: ' + Object.entries(odd).map(([k, c]) => `${c} ${k}`).join(', '), 'dim']);
    if (n.kept) this.out([`  Kept your version of ${n.kept} file${n.kept > 1 ? 's' : ''} you changed here`, 'dim']);
    if (n.left) this.out([`  Left out ${n.left} file${n.left > 1 ? 's' : ''} you absolved here`, 'dim']);
    if (home) { this.go({ peer: home.id, ctxs: [ctx] }); this.block([['At ', 'text'], this.ref(home.id), [', looking through ', 'text'], this.ref(ctx)]); }
  }

  static sample() {
    const x = new Condex();
    for (const l of Condex.SAMPLE) { const r = x.exec(l); if (!r.ok || r.asking) throw new Error(l + ': ' + JSON.stringify(r.lines)); }
    x.undo = []; x.trail = []; x.ahead = []; x.log = []; return x;
  }
}
Condex.SAMPLE = `New context 'Files'
Sch >Files Contained
Sch >Files Indexed
New context 'Icons'
New context 'Applications'
New context 'Statuses'
New peer 'Projects'
New peer 'Condex'
New peer 'My Drawing'
New peer 'MyIcon'
New peer 'Helper'
Tie 'Projects' 'Condex' >Files
Tie 'Condex' 'My Drawing' >Files
Tie 'Condex' 'MyIcon' >Files
Tie 'MyIcon' 'Condex' >Icons
Tie 'MyIcon' 'Condex' >Applications
Add 'MyIcon'/Media 'icon.png'
Add 'My Drawing'/Media 'Drawing.png'
Add 'My Drawing'/Media 'Title.txt'
Set 'My Drawing'/Media/'Title.txt' This is my drawing!
Trv >Statuses
New peer 'To do'
New peer 'Doing'
New peer 'Done'
Trv >Personal
Pro 'Status' Enum >Statuses
Add 'My Drawing' 'Status' 'Done'
Pro 'Finished' Bool false
Grt 'Helper' >Icons`.split('\n');
Condex.HELP = HELP; Condex.ABSURDOS = ABSURDOS;
root.Condex = Condex;
if (typeof module !== 'undefined') module.exports = Condex;
})(globalThis);

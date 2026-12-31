// Saving a notebook as a folder of markdown for Obsidian and other editors. No DOM in here, so it runs in Node too.
// Those editors know links, tags and properties, but not contexts on a link. So in the files:
//   [[>Inspires, Peers]]   becomes [[Peers]] in the text, and Inspires: ["[[Peers]]"] in the note's properties
//   [[>Model]], #Model     are the tag #Model
//   other names            are aliases, and a tie made by hand is a property like the first
//   folders                come back for notes that were imported from folders
(function (root) {
'use strict';
const Notebook = root.Notebook || require('./notes.js'), ABSURDOS = root.Condex.ABSURDOS;
const low = s => s.toLowerCase(), quote = s => JSON.stringify(String(s)), tagOf = n => n.trim().replace(/[^\p{L}\p{N}_-]+/gu, '-');
const plain = s => /^[\p{L}][\p{L}\p{N} _-]*$/u.test(s) && !/^(true|false|null|yes|no|on|off|y|n)$/i.test(s) && s === s.trim() ? s : quote(s);
// A name every system and Obsidian's links accept
function fileName(name) {
  const s = [...name.normalize('NFC').replace(/[\u0000-\u001f\u007f*"\\/<>:|?#^\[\]]+/g, ' ').replace(/\s+/g, ' ').trim()].slice(0, 100).join('').replace(/^[.\s]+|[.\s]+$/g, '') || 'Untitled';
  return /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(s) ? s + '_' : s;
}

// Adds properties to the top of a note, inside the ones it already has. items: [key, value or list of YAML values]
function withProps(text, items) {
  if (!items.length) return text; const nl = /\r\n/.test(text) ? '\r\n' : '\n', ls = text.split(/\r?\n/), end = ls[0].trim() === '---' ? ls.findIndex((l, i) => i && l.trim() === '---') : -1;
  const head = end > 0 ? ls.slice(1, end) : [], rest = end > 0 ? ls.slice(end + 1) : ls;
  for (const [key, v] of items) {
    const list = Array.isArray(v), at = head.findIndex(l => { const m = /^("(?:[^"\\]|\\.)*"|[^\s:#][^:]*?)\s*:(\s|$)/.exec(l); return m && low(m[1].replace(/^(["'])(.*)\1$/, '$2')) === low(key); });
    if (at < 0) { head.push(...(list ? [plain(key) + ':', ...v.map(x => '  - ' + x)] : [`${plain(key)}: ${v}`])); continue; }
    if (!list) continue; // what the note says about itself wins
    const m = /^(.*?:)\s*(.*?)\s*$/.exec(head[at]); let to = at + 1; while (to < head.length && /^\s*-\s|^\s+\S/.test(head[to])) to++;
    const had = head.slice(at, to).join('\n'), more = v.filter(x => !had.includes(x)); if (!more.length) continue;
    if (!m[2]) head.splice(to, 0, ...more.map(x => (/^\s*/.exec(head[at + 1] && to > at + 1 ? head[at + 1] : '  ')[0]) + '- ' + x));
    else if (/^\[.*\]$/.test(m[2])) head[at] = `${m[1]} [${[m[2].slice(1, -1).trim(), ...more].filter(Boolean).join(', ')}]`;
    else if (to === at + 1 && !/^[|>&*!{\[]/.test(m[2])) head[at] = `${m[1]} [${[...m[2].split(low(key) === 'tags' ? /[\s,]+/ : /$^/), ...more].join(', ')}]`;
  }
  return ['---', ...head, '---', ...rest].join(nl);
}

function vault(nb) { // [{ path, text, at }]
  const c = nb.c, L = nb.look(), peers = nb.peers(), used = new Set(), out = [], home = new Map();
  const once = (name, ext) => { let n = name; for (let i = 2; used.has(low(n + ext)); i++) n = `${name} ${i}`; used.add(low(n + ext)); return n; };
  // Folders: peers without a file, joined by hand in a Contained context, are what an import makes of them
  const folded = t => t.hand && !Object.keys(t.via || {}).length && c.has(t.ctx, 'Contained'), up = new Map(), holds = new Set();
  for (const t of c.all('T')) if (folded(t)) { const kid = t.b === t.ctx ? t.a : t.b, by = t.b === t.ctx ? null : t.a; if (!up.has(kid)) up.set(kid, { t, by }); if (by) holds.add(by); }
  const isDir = id => holds.has(id) && !(c.get(id).props.Media || []).length && up.has(id);
  const where = id => { // the folders above a note, or null if its place isn't only folders
    if (home.has(id)) return home.get(id); home.set(id, null); const u = up.get(id); let p = null;
    if (u && !u.by) p = ''; // the top folder is a peer as well
    else if (u && isDir(u.by) && up.get(u.by).t.ctx === u.t.ctx) { const above = where(u.by); if (above !== null) p = above + fileName(nb.label(u.by)) + '/'; }
    home.set(id, p); return p;
  };
  const own = id => c.ends(id).filter(t => !['C-1', 'C-2'].includes(t.ctx) && t.b !== ABSURDOS && !c.get(t.ctx).core);
  // A folder is only a folder, unless something else is said about it
  const files = peers.filter(id => !(isDir(id) && where(id) !== null && own(id).every(folded) && c.names(id).length < 2 && !nb.propsOf(id).length));
  const named = new Map(files.map(id => [id, once(fileName(nb.label(id)), '.md')])), link = id => `[[${named.get(id)}]]`;

  const body = id => {
    const src = nb.text(id), head = /^---\s*\n[\s\S]*?\n---\s*(\n|$)/.exec(src)?.[0].length || 0; let s = '', at = 0;
    for (const l of Notebook.links(src)) {
      if (l.tag) continue; const raw = src.slice(l.at, l.end), bang = raw[0] === '!' ? '!' : ''; let to;
      if (!l.target) to = (/(^|[\s(])$/.test(src.slice(0, l.at)) ? '' : ' ') + l.ctxs.map(n => '#' + tagOf(n)).join(' ');
      else {
        const inner = raw.slice(bang.length + 2, -2).split('|')[0], part = /[^#]#([^#].*)$/.exec(inner), hit = nb.find(l.target, id, L), file = hit && named.get(hit.id);
        const shown = l.show || (file && !bang && l.at >= head && file !== l.target ? (/^P-\d+$/i.test(l.target) ? nb.label(hit.id) : l.target) : ''), row = /^\s*\|/.test(src.slice(src.lastIndexOf('\n', l.at - 1) + 1, l.at + 1));
        to = `${bang}[[${file || l.target}${part ? '#' + part[1].trim() : ''}${shown ? (row ? '\\|' : '|') + shown : ''}]]`;
      }
      s += src.slice(at, l.at) + to; at = l.end;
    }
    return s + src.slice(at);
  };
  const time = v => new Date(v).toISOString().slice(0, 19), value = (d, v, show, id) => d.type === 'Enum' ? (t => t ? quote(named.has(t.b) ? link(t.b) : nb.label(t.b)) : null)(c.ends(id).find(t => t.ctx === d.ctx && t.a === id)) : v === null || v === undefined || v === '' ? null : d.type === 'Num' || d.type === 'Bool' ? String(v) : d.type === 'Time' ? time(v) : quote(d.type === 'String' ? v : show);
  for (const id of files) {
    const name = named.get(id), names = c.names(id), dir = where(id) || '', props = [], taken = new Set(['aliases', 'tags', 'cssclasses']);
    const add = (k, v, kind) => { let n = k; if (taken.has(low(n))) n = `${k} (${kind})`; for (let i = 2; taken.has(low(n)); i++) n = `${k} (${kind} ${i})`; taken.add(low(n)); props.push([n, v]); };
    const also = names.filter(n => n !== name); if (also.length) props.push(['aliases', also.map(quote)]);
    const tags = [], ties = new Map();
    for (const t of own(id)) {
      if (t.a !== id || c.get(t.ctx).enumOf) continue; const written = t.via && t.via[id] !== undefined;
      if (t.b === t.ctx) { if (!written && !(folded(t) && where(id) !== null && up.get(id).t === t)) tags.push(tagOf(c.label(t.ctx))); continue; }
      if (t.ctx === nb.linksCtx && t.via && Object.keys(t.via).length) continue; // a plain link in the text says it already
      if (!named.has(t.b) || (folded(t) && isDir(id) && up.get(t.b).t === t && where(t.b) !== null)) continue;
      nb.push(ties, t.ctx, quote(link(t.b)));
    }
    if (tags.length) props.push(['tags', tags.map(plain)]);
    for (const [x, l] of ties) add(c.label(x), l, 'context');
    for (const { d, v, show } of nb.propsOf(id)) { const y = value(d, v, show, id); if (y !== null) add(d.name, y, 'property'); }
    out.push({ path: `${dir}${name}.md`, text: withProps(body(id), props), at: c.get(id).modified });
    for (const f of c.get(id).props.Media || []) if (f !== nb.media(id) && typeof c.text(f) === 'string') { const m = /^(.*?)(\.[^.]*)?$/.exec(f.name), ext = (m[2] || '').replace(/[^.\w]/g, ''); out.push({ path: `${dir}${once(fileName(m[1]), ext)}${ext}`, text: c.text(f), at: c.get(id).modified }); }
  }
  return out;
}

// ---------- a zip, with nothing compressed ----------
const TABLE = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
const crc = b => { let c = -1; for (const x of b) c = TABLE[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function zip(files) { // [{ path, text, at }] to a list of byte arrays
  if (files.length > 65535) throw new Error('That is too many notes for one zip.');
  const enc = new TextEncoder(), parts = [], list = []; let at = 0;
  for (const f of files) {
    const name = enc.encode(f.path), data = enc.encode(f.text), d = new Date(f.at || Date.now()), when = (d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1) + (Math.max(0, d.getFullYear() - 1980) << 9 | d.getMonth() + 1 << 5 | d.getDate()) * 65536;
    const h = new DataView(new ArrayBuffer(30)), e = new DataView(new ArrayBuffer(46)), sum = crc(data);
    h.setUint32(0, 0x04034b50, true); e.setUint32(0, 0x02014b50, true); e.setUint16(4, 20, true); e.setUint32(42, at, true);
    for (const [v, o] of [[h, 4], [e, 6]]) { v.setUint16(o, 20, true); v.setUint16(o + 2, 0x800, true); v.setUint32(o + 6, when, true); v.setUint32(o + 10, sum, true); v.setUint32(o + 14, data.length, true); v.setUint32(o + 18, data.length, true); v.setUint16(o + 22, name.length, true); }
    parts.push(new Uint8Array(h.buffer), name, data); list.push(new Uint8Array(e.buffer), name); at += 30 + name.length + data.length;
  }
  const size = list.reduce((n, x) => n + x.length, 0), z = new DataView(new ArrayBuffer(22)); z.setUint32(0, 0x06054b50, true); z.setUint16(8, files.length, true); z.setUint16(10, files.length, true); z.setUint32(12, size, true); z.setUint32(16, at, true);
  return [...parts, ...list, new Uint8Array(z.buffer)];
}
root.Vault = { vault, zip, withProps, fileName };
if (typeof module !== 'undefined') module.exports = root.Vault;
})(globalThis);

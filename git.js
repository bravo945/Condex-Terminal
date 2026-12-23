// Reading repositories for the Git command: addresses, the zips that Git hosts hand out, and direct pulls.
// No DOM in here, so it also runs in Node.
(function (root) {
'use strict';
const LIMIT = { files: 3000, file: 512 * 1024, total: 24 * 1024 * 1024 };
const enc = p => p.split('/').map(encodeURIComponent).join('/');

// "github.com/owner/repo", "owner/repo", a full URL or git@host:owner/repo
function address(text) {
  let t = text.trim().replace(/^git@([^:]+):/, '$1/').replace(/^[a-z+]+:\/\/([^@\/]*@)?/i, '').replace(/^www\./i, '').replace(/[?#].*$/, '').replace(/\/+$/, '');
  let parts = t.split('/').filter(Boolean); if (parts.length < 2) return null;
  let host = 'github.com'; if (parts[0].includes('.') && parts.length > 2) host = parts.shift().toLowerCase();
  let ref = 'HEAD', sub = '', at = parts.indexOf('-');
  if (host === 'gitlab.com') { if (at > 0) { if (/^(tree|blob)$/.test(parts[at + 1])) { ref = parts[at + 2] || ref; sub = parts.slice(at + 3).join('/'); } parts = parts.slice(0, at); } }
  else { if (/^(tree|blob|src)$/.test(parts[2])) { ref = parts[3] || ref; sub = parts.slice(4).join('/'); } parts = parts.slice(0, 2); }
  if (parts.length < 2) return null;
  const repo = parts[parts.length - 1] = parts[parts.length - 1].replace(/\.git$/i, ''), path = parts.join('/'); if (!repo) return null;
  const zip = { 'github.com': `https://github.com/${enc(path)}/archive/${enc(ref)}.zip`, 'gitlab.com': `https://gitlab.com/${enc(path)}/-/archive/${enc(ref)}/${enc(repo)}.zip`, 'bitbucket.org': `https://bitbucket.org/${enc(path)}/get/${enc(ref)}.zip` }[host] || null;
  return { text: text.trim(), host, path, repo, ref, sub, zip, url: `${host}/${path}` + (ref !== 'HEAD' ? '@' + ref : '') + (sub ? ':' + sub : '') };
}

async function inflate(bytes, cap) {
  const rd = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), got = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; n += value.length; if (n > cap) { rd.cancel().catch(() => {}); return null; } got.push(value); }
  const out = new Uint8Array(n); let at = 0; for (const g of got) { out.set(g, at); at += g.length; } return out;
}
function asText(b) { if (b.subarray(0, 8000).includes(0)) return null; try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return null; } }

// -> { top, commit, entries: [{ path, size, key, text, why }] }, text is null when it wasn't kept
async function readZip(buffer, sub = '') {
  const b = new Uint8Array(buffer), v = new DataView(b.buffer, b.byteOffset, b.byteLength), dec = new TextDecoder(), bad = m => { throw new Error(m); };
  let e = b.length - 22; while (e >= 0 && e > b.length - 65558 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0 || v.getUint32(e, true) !== 0x06054b50) bad('That file isn’t a zip.');
  const count = v.getUint16(e + 10, true); let p = v.getUint32(e + 16, true);
  if (count === 0xffff || p === 0xffffffff) bad('That repo is too large to read here.');
  const note = dec.decode(b.subarray(e + 22, e + 22 + v.getUint16(e + 20, true))).trim(), files = [];
  for (let i = 0; i < count; i++) {
    if (p + 46 > b.length || v.getUint32(p, true) !== 0x02014b50) bad('That zip is damaged.');
    const nl = v.getUint16(p + 28, true), path = dec.decode(b.subarray(p + 46, p + 46 + nl));
    files.push({ path, how: v.getUint16(p + 10, true), crc: v.getUint32(p + 16, true), packed: v.getUint32(p + 20, true), size: v.getUint32(p + 24, true), at: v.getUint32(p + 42, true), locked: v.getUint16(p + 8, true) & 1 });
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  const first = files.length ? files[0].path.split('/')[0] : '', top = files.length && files.every(f => f.path.startsWith(first + '/')) ? first : '';
  const base = (top ? top + '/' : '') + (sub ? sub + '/' : ''), one = (top ? top + '/' : '') + sub;
  let list = files.filter(f => !f.path.endsWith('/') && (f.path.startsWith(base) || (sub && f.path === one)));
  if (!list.length) bad(sub ? `The repo has nothing at ${sub}.` : 'That repo has no files.');
  if (list.length > LIMIT.files) bad(`That is ${list.length.toLocaleString()} files, and this terminal can hold ${LIMIT.files.toLocaleString()} from one repo. Pull one folder instead, as in: Git github.com/owner/repo/tree/main/docs`);
  let total = 0; const entries = [];
  for (const f of list) {
    const path = (f.path.startsWith(base) ? f.path.slice(base.length) : f.path.split('/').pop()).split('/').filter(x => x.trim() && x !== '.' && x !== '..').join('/'); if (!path) continue;
    const o = { path, size: f.size, key: `${f.crc.toString(16)}-${f.size}`, text: null, why: '' }; entries.push(o);
    if (f.size > LIMIT.file || total + f.size > LIMIT.total) { o.why = 'large'; continue; }
    if (f.locked || (f.how !== 0 && f.how !== 8)) { o.why = 'unreadable'; continue; }
    if (f.at + 30 > b.length || v.getUint32(f.at, true) !== 0x04034b50) bad('That zip is damaged.');
    const s = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true), raw = b.subarray(s, s + f.packed);
    let data; try { data = f.how ? await inflate(raw, LIMIT.file) : raw; } catch { bad('That zip is damaged.'); }
    if (!data || data.length !== f.size) { o.why = 'unreadable'; continue; }
    o.text = asText(data); if (o.text === null) o.why = 'binary'; else total += data.length;
  }
  return { top, commit: /^[0-9a-f]{40}$/.test(note) ? note : null, entries };
}
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = b => { let c = -1; for (const x of b) c = TABLE[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };

// Pull without a zip. With server.js the zip comes through it; from any other host GitHub is asked directly.
// Returns null when this page has no way to reach the repo, so the person can choose a zip instead.
async function pull(from, onStep = () => {}) {
  const say = m => { throw new Error(m); };
  if (!from.zip) return null;
  let r = null; try { r = await fetch('pull?repo=' + encodeURIComponent(from.text)); } catch {}
  if (r && r.headers.get('x-condex')) { if (!r.ok) say(await r.text()); return readZip(await r.arrayBuffer(), from.sub); }
  if (from.host !== 'github.com') return null;
  const api = async p => {
    const a = await fetch(`https://api.github.com/repos/${enc(from.path)}/${p}`); if (a.ok) return a.json();
    say(a.status === 404 ? `GitHub has no public repo at ${from.path}${from.ref === 'HEAD' ? '' : ', or no branch ' + from.ref}.` : a.status === 403 || a.status === 429 ? 'GitHub’s hourly limit for this network is used up. Try later, or choose a zip.' : `GitHub answered with an error (${a.status}).`);
  };
  let head; try { head = await api('commits/' + enc(from.ref)); } catch (e) { if (e instanceof TypeError) return null; throw e; }
  const t = await api(`git/trees/${head.sha}?recursive=1`), base = from.sub ? from.sub + '/' : '', files = t.tree.filter(f => f.type === 'blob' && (f.path.startsWith(base) || f.path === from.sub));
  if (t.truncated || files.length > LIMIT.files) say(`That repo has more files than this terminal can hold (${LIMIT.files.toLocaleString()}). Pull one folder instead, as in: Git ${from.host}/${from.path}/tree/main/docs`);
  if (!files.length) say(from.sub ? `The repo has nothing at ${from.sub}.` : 'That repo has no files.');
  const entries = files.map(f => ({ path: f.path.startsWith(base) ? f.path.slice(base.length) : f.path.split('/').pop(), size: f.size, key: 'git-' + f.sha, text: null, why: 'large', full: f.path }));
  let next = 0, done = 0, total = 0;
  const work = async () => {
    while (next < entries.length) {
      const e = entries[next++]; if (e.size <= LIMIT.file && total + e.size <= LIMIT.total) {
        total += e.size; const a = await fetch(`https://raw.githubusercontent.com/${enc(from.path)}/${head.sha}/${enc(e.full)}`).catch(() => null); if (!a || !a.ok) { next = entries.length; say(`The pull stopped at ${e.full}. Nothing was changed.`); }
        const b = new Uint8Array(await a.arrayBuffer()); e.size = b.length; e.key = `${crc(b).toString(16)}-${b.length}`; e.text = asText(b); e.why = e.text === null ? 'binary' : ''; // the same key a zip gives
      }
      delete e.full; onStep(++done, entries.length);
    }
  };
  await Promise.all(Array.from({ length: 12 }, work));
  return { top: '', commit: head.sha, entries };
}
root.CondexGit = { pull, address, readZip, LIMIT };
if (typeof module !== 'undefined') module.exports = root.CondexGit;
})(globalThis);

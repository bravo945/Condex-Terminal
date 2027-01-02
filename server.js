// Runs the Condex terminal on your own computer, so Git can pull repos directly.
//   node server.js            then open http://localhost:8080, /notes for the notebook, or /lii for its list explorer
//   PORT=3000 node server.js  uses another port
// It only answers this computer. To let others in, set HOST=0.0.0.0; they could then pull public repos through it.
// Needs Node 18 or newer, and nothing else.
'use strict';
const http = require('http'), https = require('https'), fs = require('fs'), path = require('path'), { address } = require('./git.js');
const PORT = +process.env.PORT || 8080, HOST = process.env.HOST || '127.0.0.1', MAX = 150 * 1024 * 1024;
const FILES = { '/': 'index.html', '/index.html': 'index.html', '/condex.js': 'condex.js', '/git.js': 'git.js', '/notes': 'notes.html', '/notes.html': 'notes.html', '/notes.js': 'notes.js', '/panels.js': 'panels.js', '/vault.js': 'vault.js', '/lii': 'lii.html', '/lii.html': 'lii.html', '/style.css': 'style.css', '/condex.css': 'condex.css' };

// Follows redirects, but only between the Git hosts themselves
function get(url, left = 5) {
  const u = new URL(url); if (u.protocol !== 'https:' || !/(^|\.)(github\.com|gitlab\.com|bitbucket\.org)$/.test(u.hostname)) return Promise.reject(new Error('unexpected address'));
  return new Promise((ok, no) => {
    const q = https.get(u, { headers: { 'user-agent': 'condex-terminal' }, timeout: 60000 }, r => {
      if (r.statusCode > 300 && r.statusCode < 400 && r.headers.location && left) { r.resume(); get(new URL(r.headers.location, u).href, left - 1).then(ok, no); } else ok(r);
    });
    q.on('timeout', () => q.destroy(new Error('timeout'))); q.on('error', no);
  });
}

async function pull(repo, res) {
  const no = (code, text) => { res.writeHead(code, { 'content-type': 'text/plain; charset=utf-8', 'x-condex': '1' }); res.end(text); };
  const from = address(repo); if (!from || !from.zip) return no(400, 'This server pulls from github.com, gitlab.com and bitbucket.org.');
  try {
    const r = await get(from.zip);
    if (r.statusCode !== 200) { r.resume(); return no(r.statusCode === 404 ? 404 : 502, [401, 403, 404].includes(r.statusCode) ? `${from.host} has no public repo at ${from.path}${from.ref === 'HEAD' ? '' : ', or no branch ' + from.ref}.` : `${from.host} answered with an error (${r.statusCode}).`); }
    if (!/zip|octet-stream/.test(r.headers['content-type'] || '')) { r.resume(); return no(404, `${from.host} has no public repo at ${from.path}.`); }
    const parts = []; let n = 0; for await (const p of r) { n += p.length; if (n > MAX) { r.destroy(); return no(413, 'That repo’s zip is over 150 MB.'); } parts.push(p); }
    res.writeHead(200, { 'content-type': 'application/zip', 'content-length': n, 'x-condex': '1' }); res.end(Buffer.concat(parts));
  } catch { no(502, `${from.host} couldn’t be reached.`); }
}
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (req.method === 'GET' && u.pathname === '/pull') return pull(u.searchParams.get('repo') || '', res);
  const f = req.method === 'GET' && FILES[u.pathname]; if (!f) { res.writeHead(404); return res.end(); }
  fs.readFile(path.join(__dirname, f), (e, data) => { if (e) { res.writeHead(500); return res.end(); } res.writeHead(200, { 'content-type': ({ js: 'text/javascript', css: 'text/css' }[f.split('.').pop()] || 'text/html') + '; charset=utf-8', 'cache-control': 'no-cache' }); res.end(data); });
}).listen(PORT, HOST, () => console.log(`Condex terminal: http://localhost:${PORT}`));

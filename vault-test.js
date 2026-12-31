// Run with: node vault-test.js. test.js runs it too.
const N = require('./notes.js'), { vault, zip, withProps, fileName } = require('./vault.js'), { readZip } = require('./git.js'), assert = require('assert'), eq = assert.equal, id = (n, name) => n.look().names.get(name)[0];
const out = n => Object.fromEntries(vault(n).map(f => [f.path, f.text]));
{ // links, contexts, names, properties
  const n = new N(), a = n.create('A'), b = n.create('What? *Why*'), c = n.create('what why'); n.write(a, 'x[[>Good for, What? *Why*]] ![[what why]] [[>Good for]] y[[>Z]] [[Nobody|no]] [[what why#Part|w]] `[[>Z, A]]`\n| [[What? *Why*]] |');
  let o = out(n); eq(Object.keys(o).length, 3); const f = o['A.md']; assert(o['What Why.md'] !== undefined && o['what why 2.md'] !== undefined);
  assert(f.includes('x[[What Why|What? *Why*]] ![[what why 2]] #Good-for y #Z [[Nobody|no]] [[what why 2#Part|w]] `[[>Z, A]]`\n| [[What Why\\|What? *Why*]] |'), f); assert(f.startsWith('---\nGood for:\n  - "[[What Why]]"\n---\n'), f); assert(o['What Why.md'].includes('aliases:\n  - "What? *Why*"'));
  n.tie(b, c, 'By hand'); n.tie(b, a, 'Links'); /* A's text has this one already */ n.alias(b, 'Al: "x"'); n.setProp(b, 'Year', 'Num', '2026'); n.setProp(b, 'By hand', 'String', 'q: "z"'); n.setProp(b, 'Done', 'Bool', 'true'); o = out(n);
  eq(o['What Why.md'], '---\naliases:\n  - "What? *Why*"\n  - "Al: \\"x\\""\nBy hand:\n  - "[[what why 2]]"\nYear: 2026\n"By hand (property)": "q: \\"z\\""\nDone: true\n---\n');
  n.rename(c, 'New'); assert(out(n)['A.md'].includes('[[New|w]]') || out(n)['A.md'].includes('[[New#Part|w]]')); n.absolve(c); assert(!out(n)['New.md']);
}
{ // a vault that came in goes out with its folders, and its own properties are kept
  const n = new N(), files = [{ path: 'V/a.md', text: '---\ntags: [p]\naliases:\n- old\nup: "[[b]]"\n---\n[[b]] [[sub/c]]' }, { path: 'V/sub/b.md', text: '' }, { path: 'V/sub/deep/c.md', text: '#x' }]; n.bring(files);
  let o = out(n); eq(Object.keys(o).sort().join(), 'V/a.md,V/sub/b.md,V/sub/deep/c.md'); eq(o['V/a.md'], files[0].text.replace('[[sub/c]]', '[[c|sub/c]]')); eq(o['V/sub/deep/c.md'], '#x');
  n.alias(id(n, 'a'), 'Ay'); n.create('D', '[[sub]]'); o = out(n); assert(o['V/a.md'].includes('- old\n- "Ay"\nup:'), o['V/a.md']); assert(o['V/sub.md'] !== undefined && o['V/sub/b.md'] !== undefined);
}
eq(withProps('---\ntags: a b\n---\nx', [['tags', ['c']]]), '---\ntags: [a, b, c]\n---\nx'); eq(withProps('x', []), 'x'); eq(withProps('---\ntags: []\nk: 1\n---', [['tags', ['c']], ['k', '2']]), '---\ntags: [c]\nk: 1\n---');
eq(fileName('../a/b:c'), 'a b c'); eq(fileName('???'), 'Untitled'); eq(fileName('con'), 'con_'); eq(fileName('é' + 'x'.repeat(300)).length, 100);
(async () => {
  const f = vault(N.sample()), b = Buffer.concat(zip([...f, { path: 'é/日.md', text: '✓' }])), r = await readZip(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), l = r.entries;
  eq(l.length, f.length + 1); eq(f.length, 19); eq(l.at(-1).path + l.at(-1).text, 'é/日.md✓'); console.log('vault ok');
})();

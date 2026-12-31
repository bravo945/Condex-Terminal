// Run with: node panels-test.js. test.js runs it too.
const { Layout } = require('./panels.js'), assert = require('assert'), eq = assert.equal, leaf = (...t) => ({ tabs: t, at: t[0] }), split = (dir, ...kids) => ({ dir, kids, sizes: kids.map(() => 1) });
const show = n => n.tabs ? n.tabs.join('+') : `${n.dir}(${n.kids.map(show).join(' ')})`, ids = ['a', 'b', 'c', 'd'], make = () => new Layout(split('row', leaf('a'), split('col', leaf('b', 'c'), leaf('d'))));
let l = make(); eq(show(l.root), 'row(a col(b+c d))');
l.beside('c', 'a', 'left'); eq(show(l.root), 'row(c a col(b d))'); l.stack('d', 'c'); eq(show(l.root), 'row(c+d a b)'); eq(l.leaf('d').at, 'd'); l.stack('d', 'c', 'c'); eq(show(l.root), 'row(d+c a b)'); l.stack('d', 'c', 'd'); eq(show(l.root), 'row(d+c a b)');
l.beside('d', 'c', 'bottom'); eq(show(l.root), 'row(col(c d) a b)'); l.edge('a', 'top'); eq(show(l.root), 'col(a row(col(c d) b))'); l.beside('a', 'a', 'left'); eq(show(l.root), 'col(a row(col(c d) b))');
l = make(); l.off.add('c'); eq(l.front(l.leaf('b')), 'b'); l.leaf('b').at = 'c'; eq(l.front(l.leaf('b')), 'b'); l.off.add('b'); assert(!l.seen(l.leaf('b'))); l.off.delete('c'); eq(l.front(l.leaf('b')), 'c'); // off keeps its place
const first = { root: leaf('a', 'b', 'c', 'd'), off: ['d'] };
eq(show(Layout.load(null, first, ids).root), 'a+b+c+d'); eq(show(Layout.load({ root: { dir: 'x' }, off: [] }, first, ids).root), 'a+b+c+d'); eq(show(Layout.load({ root: split('row', leaf('a', 'zz', 'a'), leaf('b', 'c')), off: ['zz'] }, first, ids).root), 'row(a+d b+c)');
l = make(); eq(show(Layout.load(JSON.parse(JSON.stringify(l.save())), first, ids).root), show(l.root));
eq(show(Layout.load({ root: split('row', leaf('a'), leaf('b')), off: [] }, { root: split('row', leaf('b'), leaf('a', 'c'), leaf('d')), off: [] }, ids).root), 'row(a+c b d)'); eq(Layout.load({ root: leaf('a'), off: [] }, first, ids).leaf('a').at, 'a'); // new panels join the neighbours they start with
const R = a => a[Math.random() * a.length | 0]; l = make();
for (let i = 0; i < 5000; i++) {
  const x = R(ids), y = R(ids), s = R(['left', 'right', 'top', 'bottom']); R([() => l.beside(x, y, s), () => l.stack(x, y), () => l.stack(x, y, R(ids)), () => l.edge(x, s), () => l.off.add(x)])();
  eq(l.leaves().flatMap(k => k.tabs).sort().join(''), 'abcd'); (function ok(n) { if (n.tabs) return assert(n.tabs.length); assert(n.kids.length > 1 && n.sizes.length === n.kids.length && n.sizes.every(z => z > 0)); n.kids.forEach(k => { assert(k.dir !== n.dir); ok(k); }); })(l.root);
}
console.log('panels ok');

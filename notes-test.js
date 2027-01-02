// Run with: node notes-test.js. test.js runs it too.
const N = require('./notes.js'), assert = require('assert'), eq = assert.equal;
const id = (n, name) => n.peers().find(p => n.c.names(p).includes(name)), ctx = (n, name) => n.c.all('C').find(c => c.name === name).id;
const tied = (n, a, b, c) => n.c.all('T').filter(t => t.ctx === ctx(n, c) && [t.a, t.b].includes(a) && [t.a, t.b].includes(b)).length;
const why = (n, p) => (n.refused.get(p) || []).map(r => r.why).join(' ');
// every tie a note claims to have written is in its text, and no rule is broken
const sound = n => {
  for (const c of n.c.all('C')) eq(n.c.check(c.id, c.sch).length, 0, c.name);
  for (const t of n.c.all('T')) for (const p in t.via || {}) if (n.c.get(p) && !n.c.get(p).gone) assert(N.links(n.text(p)).some(l => (l.target || '').toLowerCase() === t.via[p].toLowerCase()), `${t.id} ${p}`);
  for (const p of n.peers()) eq(n.c.ends(p).filter(t => t.ctx === 'C-2').length, 1, 'one owner');
};

{ // reading links
  const l = N.links("a [[B]] `[[no]]` [[>X, >'Y z', B c|shown]] [[>X]] #tag x#no ## h\n```\n[[no]] #no\n```\n(#t2) [[D#part]]");
  eq(JSON.stringify(l.map(x => [x.ctxs, x.target, x.show])), JSON.stringify([[[], 'B', ''], [['X', 'Y z'], 'B c', 'shown'], [['X'], null, ''], [['tag'], null, ''], [['t2'], null, ''], [[], 'D', '']]));
}
{ // links are ties, and hold by ID
  const n = new N(), b = n.create('B'), a = n.create('A', 'see [[B]] and [[>Cites, >Likes, b]] #Topic'); sound(n);
  eq(tied(n, a, b, 'Links'), 1); eq(tied(n, a, b, 'Cites'), 1); eq(tied(n, a, b, 'Likes'), 1); assert(n.c.isIn(ctx(n, 'Topic'), a));
  n.rename(b, 'Bee'); sound(n); eq(tied(n, a, b, 'Links'), 1); eq(n.c.names(b).join(), 'Bee,B'); n.unalias(b, 'B'); eq(tied(n, a, b, 'Links'), 1);
  const b2 = n.create('B'); eq(tied(n, a, b2, 'Links'), 0); n.write(a, '[[>Cites, B]]'); eq(tied(n, a, b, 'Links'), 0); eq(tied(n, a, b, 'Cites'), 1); assert(!n.c.isIn(ctx(n, 'Topic'), a)); sound(n);
  n.rename(b2, 'C'); eq(n.c.names(b2).join(), 'C'); // nobody linked by the old name, so it goes
}
{ // one tie, two authors
  const n = new N(), a = n.create('A', '[[B]]'), b = n.create('B', '[[A]]'); eq(tied(n, a, b, 'Links'), 1);
  n.write(a, ''); eq(tied(n, a, b, 'Links'), 1); n.write(b, ''); eq(tied(n, a, b, 'Links'), 0);
  n.tie(a, b, 'Links'); n.write(a, '[[B]]'); n.write(a, ''); eq(tied(n, a, b, 'Links'), 1); assert.throws(() => n.tie(a, b, 'Links'), /already/);
  n.untie(n.tiesOf(a)[0][1][0].t.id); eq(tied(n, a, b, 'Links'), 0); sound(n);
}
{ // absolve, restore, undo
  const n = new N(), a = n.create('A', '[[>Cites, B]] [[C]]'), b = n.create('B', '[[C]]'), c = n.create('C');
  n.absolve(b); eq(n.graph().ghosts.map(g => g.name).join(), 'B'); eq(n.absolved()[0].name, 'B'); n.absolve(c); n.restore(b); eq(tied(n, a, b, 'Cites'), 1); n.restore(c); eq(tied(n, b, c, 'Links'), 1); eq(tied(n, a, c, 'Links'), 1); sound(n);
  n.absolve(b); n.write(a, ''); n.restore(b); eq(tied(n, a, b, 'Cites'), 0); sound(n);
  n.write(a, '[[C]]'); n.write(a, '[[C]] [[B]]'); n.undo(); eq(n.text(a), ''); sound(n);
  n.write(a, '#K'); n.absolve(ctx(n, 'K')); assert(n.c.all('C').some(x => x.name === 'K')); // the text still says so
  n.absolve(a, ctx(n, 'K')); assert(!n.c.isIn(ctx(n, 'K'), a)); assert.match(why(n, a), /absolved within/); n.tie(a, c, 'K'); assert(n.c.isIn(ctx(n, 'K'), a)); eq(why(n, a), ''); sound(n);
}
{ // schemites refuse ties, and keep the words
  const n = new N(), a = n.create('A', '[[>Tree, B]]'), b = n.create('B', '[[>Tree, A]] [[>Pick, A]]'), t = ctx(n, 'Tree');
  eq(n.wouldBreak(t, ['Contained']).length, 0); // one tie without direction serves both
  n.setRules(t, ['Contained']); assert.match(why(n, b), /Loopless/); eq(n.text(b).includes('Tree'), true); sound(n);
  const c = n.create('C'); n.setRules(ctx(n, 'Pick'), ['Directed', 'Exclusive']); n.write(b, '[[>Pick, A]] [[>Pick, C]]'); eq(tied(n, b, c, 'Pick'), 1); eq(tied(n, b, a, 'Pick'), 0); assert.match(why(n, b), /last tie/);
  const T = n.c.s.next.T; n.syncAll(); n.syncAll(); eq(n.c.s.next.T, T); sound(n);
  n.write(a, '[[>names, B]] [[>owns, B]]'); assert.match(why(n, a), /Core/);
}
{ // a context's name changes in the text too
  const n = new N(), b = n.create('B'), a = n.create('A', "#Old-one `#Old-one` [[>Old one, >X, B|b]] [[>'Old one']]"), k = ctx(n, 'Old-one'); n.renameContext(k, 'New one');
  eq(n.text(a), '#New-one `#Old-one` [[>New one, >X, B|b]] [[>New one]]'); eq(n.c.all('C').filter(c => /one/.test(c.name)).length, 1); sound(n); assert.throws(() => n.renameContext(k, 'links'), /exists/);
}
{ // notes without a context: plain links don't count, any other tie does, from either end
  const n = new N(), a = n.create('A', '[[B]]'), b = n.create('B'), c = n.create('C', '#X'), d = n.create('D', '[[>Y, E]]'), e = n.create('E'), names = () => n.loose().map(p => n.label(p)).join('');
  eq(names(), 'AB'); eq(n.graph(null, 1, n.loose()).lines.length, 1); n.write(c, ''); eq(names(), 'ABC'); n.write(b, '#X'); eq(names(), 'AC'); n.absolve(b, ctx(n, 'X')); eq(names(), 'ABC');
}
{ // half-typed tags make nothing
  const n = new N(), a = n.create('A'); n.write(a, 'x #to', 5); assert(!n.c.all('C').some(c => c.name === 'to')); n.write(a, 'x #topic ', 9); assert(n.c.isIn(ctx(n, 'topic'), a));
}
{ // paths, moving, search, properties, console
  const n = N.sample(); sound(n); eq(n.graph().ghosts.length, 0); eq(n.refused.size, 0);
  n.through([ctx(n, 'Model'), ctx(n, 'Open questions')]); eq(n.here().length, 3); eq(n.c.loc.peer, null); n.open(id(n, 'Memex')); eq(n.path(), ">Notes, 'Memex'"); assert(n.back() && n.path() === '>Model, >Open questions' && n.forward());
  const s = n.search('co'); eq(s.chain.join(), 'C,Co'); eq(s.next.join(), 'con'); eq(s.named.length, 2); assert(n.search('questions').ctxs.length === 0 && n.search('desk').rest.length === 1);
  const d = n.depths(ctx(n, 'Parts'), n.peers()); eq(d.get(id(n, 'Condex')), 0); eq(d.get(id(n, 'Names')), 2);
  const p = id(n, 'Memex'); n.setProp(p, 'Year', 'Num', '1945'); eq(n.propsOf(p)[0].show, '1945'); assert.throws(() => n.setProp(p, 'Year', 'Num', 'x'), /number/); n.dropProp(p, n.propsOf(p)[0].d.id); eq(n.propsOf(p).length, 0);
  assert(n.run("Tie Memex Peers >Model").ok); assert(!n.run('Git a/b').ok); assert(!n.run('Vw && cor git a/b').ok); sound(n);
  n.run('ABS >Model all'); n.run('n'); eq(n.graph(p, 1).ids.includes(id(n, 'Peers')), true);
  const m = N.check(JSON.parse(JSON.stringify(n.backup()))); eq(m.peers().length, n.peers().length); eq(m.c.all('T').length, n.c.all('T').length); assert.throws(() => N.check({}), /saved from Condex/);
}
{ // another explorer can put its own words in the sample
  const n = N.sample({ Memex: 'x', Condex: t => t + ' y' }); eq(n.text(id(n, 'Memex')), 'x'); assert(/ y$/.test(n.text(id(n, 'Condex')))); sound(n);
}
{ // a folder of markdown becomes a Contained context
  const n = new N(), r = n.bring([{ path: 'V/a.md', text: '[[b]] [[sub/c]]' }, { path: 'V/sub/b.md', text: '' }, { path: 'V/sub/c.md', text: '#x' }, { path: 'V/.obsidian/x.md', text: '' }, { path: 'V/p.png', text: '' }]);
  eq(r.notes, 3); eq(r.folders, 2); eq(tied(n, id(n, 'sub'), id(n, 'b'), 'V'), 1); eq(tied(n, id(n, 'a'), id(n, 'c'), 'Links'), 1); sound(n); n.undo(); eq(n.peers().length, 0);
}
{ // what sizes the graph's circles
  const n = new N(), a = n.create('A'), b = n.create('B', '[[A]] [[>X, A]] #X'), d = () => n.degrees(); eq(d().get(a), 2); eq(d().get(b), 2); n.create('C', '[[A]]'); eq(d().get(a), 3); n.absolve(b); eq(d().get(a), 1); eq(d().get(b), undefined);
}
{ // markdown
  const r = N.render, no = (s, re) => assert.doesNotMatch(r(s), re, s), has = (s, h) => assert(r(s).includes(h), `${s} => ${r(s)}`);
  no('<img src=x onerror=alert(1)>', /<img/); no('[x](javascript:alert(1))', /href/); no('[x](https://a"onmouseover="b)', /"onmouseover/); no('`<b>`', /<b>/); no('![a"onload="x](https://b)', /"onload/); no('```\n<script>\n```', /<script/);
  has('**a** *b* ~~c~~ ==d== `e*f*`', '<strong>a</strong> <em>b</em> <del>c</del> <mark>d</mark> <code>e*f*</code>'); has('snake_case_name', 'snake_case_name'); has('- a\n  - b\n- c', '<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>');
  has('3. x\n4. y', '<ol start="3"><li>x</li><li>y</li></ol>'); has('|a|b|\n|-|-:|\n|1|2|', '<td style="text-align:end">2</td>'); has('intro\n| a | b |\n|--|--|\n| [[N|show]] | [[M\\|m]] x\\|y |', '<p>intro</p><div class="scroll"><table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td>show</td><td>m x|y</td></tr>'); has('|a|\n|-|\n|' + 'word '.repeat(20) + '|', '<th class="long">'); has('x\n\n- [x] t', 'data-line="2" checked'); has('> q\n> r', '<blockquote><p>q\nr</p></blockquote>'); has('---\na: 1\n---\n# T', '<h1>T</h1>');
  eq(N.tick('a\n- [ ] b', 1), 'a\n- [x] b'); r('- \n-\n>\n|\n```'); has('[**b** x](https://a.b)', '<strong>b</strong> x</a>');
}
{ // random soak
  const n = N.sample(), R = a => a[Math.random() * a.length | 0], names = ['Peers', 'Ties', 'Names', 'Memex', 'Nobody', 'Condex'], cs = ['Parts', 'Inspires', 'Links', 'Model', 'Z']; let top = 0;
  const some = () => Array.from({ length: Math.random() * 4 | 0 }, () => R([`[[${R(names)}]]`, `[[>${R(cs)}, ${R(names)}]]`, `#${R(cs)}`])).join(' ');
  for (let i = 0; i < 600; i++) {
    const p = R(n.peers()), q = R(n.peers()), gone = n.absolved(), x = R(n.contexts()).id;
    try { R([() => n.write(p, some()), () => n.write(p, some()), () => n.rename(p, R(names)), () => n.create(R(names), some()), () => n.absolve(p), () => gone.length && n.restore(R(gone).id), () => n.undo(), () => n.tie(p, q, R(cs)), () => n.absolve(p, x), () => x !== n.linksCtx && n.absolve(x), () => n.setRules(x, R([[], ['Contained'], ['Exclusive'], ['Loopless'], ['Directed']])), () => n.renameContext(x, R(cs))])(); }
    catch (e) { if (e instanceof assert.AssertionError || /undefined|not a function|null/.test(e.message)) throw e; }
    sound(n); assert(n.c.s.next.P >= top); top = n.c.s.next.P; n.graph(p, 2); n.search('p');
  }
}
console.log('notes ok');

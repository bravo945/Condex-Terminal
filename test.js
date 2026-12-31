const C=(require('./git.js'),require('./condex.js')),assert=require('assert');let x=C.sample();
const T=l=>l.map(s=>s.map(a=>a[0]).join('')).join('\n');
const run=(l,re,ok=true)=>{const r=x.exec(l),t=T(r.lines);if(process.env.V)console.log('> '+l+'\n'+t);assert.equal(r.ok,ok,l+' => '+t);if(re)assert.match(t,re,l);return t};
const bad=(l,re)=>run(l,re,false);
run('Vw',/Personal/);run(">Icons",/not a command/,false);
run("Vw >Icons, >Applications, 'MyIcon'/Media/MIME/Image/png",/icon\.png/);
run("Vw 'MyIcon'/Media/image/png",/icon/);run("Vw P-5/Media/'icon.png'",/icon/);
run("Vw 'Projects'>Files'Condex'",/P-3/);run("Vt 'Projects' >Files",/1 tie/);
bad("Vw 'Condex'>Files'Projects'");
bad("Tie 'My Drawing' 'Projects' >Files",/Loopless/);
run("New peer 'MyIcon'");bad("Tie 'Condex' P-10 >Files",/Indexed/);bad("Vw >Files, P-10",/not in/);
bad("Trv >Files, 'nope'",/Nothing/);run("Vw MyIcon",/2 instances/);
run("ABS P-10",/P-10 is kept/);bad("Vw P-10",/absolved/);run('Und',/Undid ABS/);run('Vw P-10',/MyIcon/);
run('Und');bad('Vw P-10');run("New peer 'Zed'",/P-11/);
run("ABS 'MyIcon' >Icons",/within/);bad("Vw >Icons, 'MyIcon'",/not in/);run("Vt ABSURDOS",/Icons/);run("Tie MyIcon Condex >Icons");run("Vw >Icons, 'MyIcon'");
run("Set 'My Drawing'/Status Doing",/Doing/);run("Add Condex Status Doing",/Doing/);bad("Set 'My Drawing'/Status Nope",/takes one of/);
run("Vt 'My Drawing' >Status",/1 tie/);
run("Add 'MyIcon' Finished",/false/);bad("Set MyIcon/Finished 3",/Bool/);run("Set 'MyIcon'/Finished true",/true/);
run("Add MyIcon Due 2026-12-25",/defined/);run('Num',/number/,false);bad('Vw MyIcon/Due',/No property/);
run("Add MyIcon Due 2026-12-25");run('Time',/Due = /);run("ABS Due");bad("Vw MyIcon/Due");run('Und');run("Vw MyIcon/Due");run("Xpro MyIcon/Due",/definition stays/);
run("New context 'Loop'");run("Trv >Loop");run('New peer a');run('New peer b');run('New peer c');run('Tie a b');run('Tie b c');run('Tie c a');
run('Sch >Loop Loopless',/1 tie would break/);bad('n',/Nothing/);run('Sch >Loop Loopless');run('y',/disconnected/);bad('Tie c a',/Loopless/);run('Und');run('Vw >Loop',/Free/);
run('Trv a',/At/);run('Trv >Personal',/Looking/);run('Bck',/Loop.*a/);run('ABS >Loop',/3 peers/);assert.equal(T([x.where()]),'>Personal, \'a\'');run('Und');run('Vw >Loop',/3 inst/);
run('Fnd My',/MyIcon/);run('Fnd my');bad('Fnd zz',/No name/);run('Vw N-1',/ABSURDOS/);run('Vw ABSURDOS',/is\./);
bad('ABS ABSURDOS');bad('cor');run('cor ABS Zed',/Core/);run('y',/Moderate/);bad('ABS >names');bad("Tie a b >names");bad('ABS >Status');bad('ABS >Statuses');
run('Rvk Helper >Icons');run("Nm Condex 'Cdx'");run('Vw Cdx',/P-3/);run("Xnm Condex 'Cdx'");run("Tie Condex >Applications",/Applications/);
run("Trv >Icons, >Applications");run("New peer 'Both'");run("Vw >Icons, >Applications, Both");
bad("Vw 'open",/closing/);bad("Tie a",/Usage|Missing/);run("Help",/Follow/);run('Vw contexts');run('Vw properties');run('Vw T-9');
run("Tie a ABSURDOS >Loop");run("Vw >Loop",/2 inst/);
x=new C(JSON.parse(JSON.stringify(x.save())));run('Vw');run('Und');
x=C.sample();run('Trv',/already/);assert.equal(x.trail.length,0);run("Trv >Icons, 'MyIcon'");run('Trv',/Back at your origin, >Personal/);assert.equal(T([x.where()]),'>Personal');run('Bck',/>Icons, 'MyIcon'/);run('Trv Condex');run('Trv >Personal');run('Help Trv',/origin/);run("New context 'Loop'");
// && and ||, checked against what bash does
x=C.sample();const P=n=>x.all('P').some(p=>x.names(p.id).includes(n));
run("New peer A && Tie A Condex >Icons && Vt A >Icons",/1 tie/);bad("Vw nope && New peer B",/Nothing is named/);assert(!P('B'));
run("Vw nope || New peer B",/Registered/);run("Vw A || New peer Z1");assert(!P('Z1'));run("Fnd Qq || New peer Qq",/Registered/);run("Fnd Qq || New peer Qq2");assert(!P('Qq2'));
run("Blah || Vw A",/not a command/);run("New peer D&&New peer E");assert(P('D')&&P('E'));
{const cp=require('child_process');for(let n=2;n<6;n++)for(let i=0;i<4**n;i++){let l='',b='';for(let k=0;k<n;k++){const d=(i>>2*k)&3,o=k?(d&2?' && ':' || '):'';l+=o+(d&1?`Vw A`:`Vw no${k}`);b+=o+(d&1?`t`:`f ${k}`);}
 if(n>3&&i%7)continue;const r=x.exec(l),g=T(r.lines).split('\n').filter(s=>/^P-\d+ |Nothing/.test(s)).map(s=>/no(\d)/.test(s)?'f'+RegExp.$1:'t').join(' ')+' '+r.ok;
 const w=cp.execFileSync('bash',['-c',`t(){ echo t;};f(){ echo f$1;return 1;};${b};[ $? = 0 ]&&echo true||echo false`],{encoding:'utf8'}).trim().split('\n').join(' ');assert.equal(g,w,l);}}
for(const l of ['&& Vw','Vw &&','Vw ||','New peer S && && Vw','New peer S || && Vw','New peer S &&& Vw','New peer S ||| Vw','||'])bad(l,/Syntax error/);assert(!P('S'));
run("New peer 'a && b' && Vw 'a && b'",/P-/);run("New peer \"c || d\"");assert(P('a && b')&&P('c || d'));
run("Set 'My Drawing'/Media/'Title.txt' It isn't done && New peer F",/isn't done"[\s\S]*Registered/);run("Set 'My Drawing'/Media/'Title.txt' 'x && y' && New peer F2",/x && y/);
run("New peer 'q && r'");run("Tie Projects 'q && r' >Files && Vw 'Projects'>Files'q && r' && New peer G",/Registered/);
run("cor ABS D && New peer H",/Core/);assert(!P('H'));run('y',/Back at Moderate[\s\S]*Registered/);assert(!P('D')&&P('H'));
run("cor ABS E && New peer I");bad('n',/Nothing/);assert(P('E')&&!P('I'));run("cor ABS E || New peer I");run('n',/Registered/);
run("Add A Due 2026-12-25 && New peer J",/defined/);run('Time',/Due = [\s\S]*Registered/);run("cor ABS E && New peer K");x.pending=null;run('Vw');assert(!P('K'));
{const r=x.exec('Vw && Clear && Vw A');assert(r.clear&&!/Personal, /.test(T(r.lines))&&/P-/.test(T(r.lines)));assert(!x.exec('Vw nope && Clear').clear);}
assert(x.log.includes('New peer A')&&!x.log.some(l=>/ (&&|\|\|) (New|Tie)/.test(l)));run('Help',/only if the first worked/);
x=C.sample();run("New context 'Loop'");
x=C.sample(); // Fwd
bad('Fwd',/nothing to go forward/);run('Trv Condex && Trv MyIcon && Trv >Icons');run('Bck && Bck',/'Condex'/);run('Fwd',/Forward to .*'MyIcon'/);x=new C(JSON.parse(JSON.stringify(x.save())));run('Fwd',/>Icons, 'MyIcon'/);bad('Fwd');
run('Bck');run('Vw && New peer w');run('Fwd');run('Bck && Bck');run('Trv Projects');bad('Fwd');run('Bck',/'Condex'/);run('Fwd',/'Projects'/);run('Bck');run('ABS Projects');bad('Fwd');bad('Fwd x',/didn’t expect/);run('Fwd || Vw',/Personal/);{const old=x.save();delete old.ahead;x=new C(old);bad('Fwd');}
x=C.sample(); // ABS ... all
run("New peer solo && New peer pal && Tie solo pal >Icons && Trv >Icons && New peer born && Trv");
run('ABS >Icons all',/3 peers will be absolved: 'solo', 'pal', 'born'[\s\S]*2 peers will stay, tied elsewhere: 'Condex', 'MyIcon'[\s\S]*y\/n/);{const r=x.exec('n');assert(!r.ok&&P('solo'));}
x.exec('ABS >Icons all && New peer nope');x.exec('n');assert(!P('nope'));run('ABS >Icons all && New peer yep');run('y',/3 peers went too[\s\S]*yep/);assert(!P('solo')&&!P('born')&&P('MyIcon')&&P('Condex'));run('Und && Und');assert(P('solo')&&P('pal')&&P('born'));run('Vw >Icons',/5 inst/);
run("New peer F && New peer G && New peer H && Tie Projects F >Files && Tie F G >Files && Tie F H >Files && Tie Condex H >Files && Add G Status Done");
run("ABS F all",/1 peer will be absolved: 'G'[\s\S]*1 peer will stay, tied elsewhere: 'H'/);run('y',/1 peer went/);assert(!P('F')&&!P('G')&&P('H')&&P('Done'));run('Und');assert(P('G'));run("Vw G/Status",/Done/);
run("ABS >Files, 'Projects' all",/absolved: 'F', 'G'[\s\S]*with what is beneath: .*'Condex'/);run('y');assert(!P('Projects')&&!P('F')&&P('My Drawing')&&P('Condex')&&P('Moderator'));run('Und');
bad("ABS Projects >Files all",/can’t be limited/);bad('ABS >Personal all',/Personal/);bad('ABS >Statuses all',/takes its options/);bad('ABS ABSURDOS all');bad('ABS T-9 all',/context/);run('ABS yep all || Vw');
run('cor ABS >Icons all');assert(!/Back/.test(run('y',/will be/)));run('y',/went too[\s\S]*Back at Moderate/);run('Und');
x=C.sample(); // repositories
{const tr=(files,commit)=>({top:'demo-abc',commit,entries:Object.entries(files).map(([path,text])=>({path,text,size:text===null?9:text.length,key:'k'+text+(text===null?path:''),why:text===null?'binary':''}))});
const git=(l,tree,re,ok=true)=>{const a=x.exec(l);assert(a.zip,l);const r=x.exec(tree),t=T(r.lines);assert.equal(r.ok,ok,t);assert.match(t,re)};
git('Git me/demo',tr({'README.md':'one','src/a.js':'A','src/b/README.md':'two','logo.png':null}),/2 folders, 4 files[\s\S]*1 binary/);
run('Vw README.md',/one/);run("Trv src && Trv b && Vw README.md",/two/);run("Set 'demo'>demo'README.md'/Media/README.md mine");run("ABS 'src'>demo'a.js'");
run("Trv");git('Git github.com/me/demo',tr({'README.md':'three','src/a.js':'A2','src/b/README.md':'four','new/c.txt':'c'}),/1 new file, 1 new folder, 1 changed, 1 absolved[\s\S]*Kept your version of 1[\s\S]*Left out 1/);
run("Vw 'demo'>demo'README.md'/Media/README.md",/mine/);bad('Vw logo.png');run('Und');run('Vw logo.png',/binary/);
bad('Git other/demo',/already exists/);git('Git other/demo >demo2',{...tr({a:'1'}),top:'nope'},/holds nope/,false);
{const a=x.exec("Git other/demo >demo2 && New peer 'After'");assert(a.zip&&!P('After'));assert(x.exec('hm').zip);x.exec(tr({a:'1'}));assert(P('After'));}
x.exec('Git a/b');assert(!x.exec('n').ok);bad('Git zzz',/address/);run("ABS 'src'>demo'b' all",/1 peer will/);run('y');git('Git me/demo',tr({'README.md':'q','src/b/README.md':'z','src/b/n':'n'}),/Left out 2/);run('Und && Und');run("Tie Condex 'src' >Icons");run('ABS >demo',/pulled peers went too/);run("Vw src");run('Und');
const g=globalThis.CondexGit.address;assert.equal(g('https://github.com/o/r.git').url,'github.com/o/r');assert.equal(g('git@gitlab.com:g/s/r.git').path,'g/s/r');assert.equal(g('https://gitlab.com/g/r/-/tree/main/docs/x').sub,'docs/x');assert.equal(g('https://github.com/o/r/tree/dev/docs').ref,'dev');assert.equal(g('x'),null);}
x=C.sample();run("New context 'Loop'");
// random soak: no crash, no rule left broken, ids never reused
const names=['a','b','c','Condex','MyIcon','Projects','P-2','P-4'],cs=['>Files','>Icons','>Loop','>Personal'],R=a=>a[Math.random()*a.length|0];let seen=0;
for(let i=0;i<1500;i++){const l=R([()=>`Tie ${R(names)} ${R(names)} ${R(cs)}`,()=>`Xtie ${R(names)} ${R(names)} ${R(cs)}`,()=>`ABS ${R(names)} ${R(['',R(cs)])}`,()=>'Und',()=>`ABS ${R([...names,...cs])} all`,()=>`New peer ${R(names)}`,()=>`Sch ${R(cs)} ${R(['Free','Indexed','Loopless','Exclusive','Contained'])}`,()=>`Nm ${R(names)} ${R(names)}`,()=>`Trv ${R(names)}`,()=>'Vw',()=>`Vt ${R(names)}`,()=>'Bck',()=>'Fwd'])();
 let r=x.exec(l);if(r.asking)x.exec(R(['y','n']));assert(x.s.next.P>=seen);seen=x.s.next.P;for(const c of x.all('C'))assert.equal(x.check(c.id,c.sch).length,0,l);for(const p of x.all('P'))assert.equal(x.ends(p.id).filter(t=>t.ctx==='C-2').length,1,l)}
console.log('ok');
require('./notes-test.js');
require('./vault-test.js'); require('./panels-test.js');

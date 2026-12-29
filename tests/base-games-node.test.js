// Juegos de la base (Ordená y ejecutá, Repartí en la base, La escoba): reglas, handlers, motores y banco de Studio.
const fs=require('fs'),path=require('path'),vm=require('vm');
const repo=process.argv[2]||path.resolve(__dirname,'..');
let total=0,failed=0;function ok(v,m){total++;if(!v){failed++;console.error('FAIL '+m)}}function eq(a,b,m){ok(JSON.stringify(a)===JSON.stringify(b),m+' expected='+JSON.stringify(b)+' actual='+JSON.stringify(a))}
global.window=global;
function load(f,extra){vm.runInThisContext(fs.readFileSync(path.join(repo,f),'utf8')+(extra||''),{filename:f});}
['js/runtime/missions/published-mission-spec.js','js/runtime/missions/safe-expression.js','js/runtime/missions/mission-handler-registry.js','js/runtime/missions/declarative-area-handler.js','js/runtime/missions/declarative-choice-handler.js','js/runtime/missions/penguin-colonies-handler.js',
 'js/runtime/minigames/base-games-logic.js','js/runtime/missions/base-games-handler.js','js/runtime/missions/mission-materializer.js','js/runtime/missions/mission-handlers-api.js','js/runtime/minigames/base-games-view.js',
 'js/curriculum/anep-curriculum-catalog.js'].forEach(f=>load(f));
load('js/nucleo/registro-misiones.js','\n;window.REGISTRO_MISIONES=REGISTRO_MISIONES;');
load('js/datos/taxonomia.js','\n;window.TAXONOMIA_CRIOS=TAXONOMIA_CRIOS;');
['js/banco/banco-misiones.js','js/misiones/matematica/geometria/areas/modulos-base.js','js/studio/missions/base-module-spec-catalog.js'].forEach(f=>load(f));
const L=window.CRIOS_BASE_GAMES_LOGIC,V=window.CRIOS_BASE_GAMES,B=window.CRIOS_BANCO_MISIONES;
const specs=window.CRIOS_STUDIO_BASE_MODULE_SPEC_CATALOG,runtime=window.CRIOS_RUNTIME_MISSION_HANDLERS,mat=runtime.createMissionMaterializer();
function rng(seed){let s=seed;return()=>{s=(s*1103515245+12345)%2147483648;return s/2147483648};}
['crios.game.sequence','crios.game.sort','crios.game.escoba','crios.game.greenhouse','crios.game.launcher'].forEach(h=>ok(runtime.has(h,'1.0.0'),h+' registered'));

// ---------- Misiones del banco ----------
const FMT={'crios.game.sequence':'ordenar','crios.game.sort':'repartir','crios.game.escoba':'escoba','crios.game.greenhouse':'invernadero','crios.game.launcher':'viveres'};
const games=B.list().filter(m=>FMT[m.handlerId]);
ok(games.filter(m=>m.handlerId==='crios.game.sequence').length>=3,'3+ Ordená missions');
ok(games.filter(m=>m.handlerId==='crios.game.sort').length>=3,'3+ Repartí missions');
ok(games.filter(m=>m.handlerId==='crios.game.escoba').length>=3,'3+ Escoba missions');
games.forEach(item=>{
  const id=item.missionId,f=FMT[item.handlerId],g=item.payload.game;
  eq(L.validar(f,g),[],id+' game data is valid');
  ok(typeof item.banco.fuente==='string'&&item.banco.fuente.length>10,id+' says where it comes from');
  const m=mat.materialize(specs.get(id),{});ok(m.success,id+' materializes '+(m.error?m.error.message:''));if(!m.success)return;
  eq(m.mission.tipoActividad,L.FORMATOS[f],id+' activity type');
  const reg=REGISTRO_MISIONES.obtener(id);
  let parity=true,shuffled=true;const firsts=new Set();
  for(let seed=1;seed<=40;seed++){
    const gen=m.mission.generar(rng(seed),1),cont=m.mission.contenido(gen);
    if(gen.expected!==L.esperado(f,g))parity=false;
    if(cont.game.kind!==L.KIND[f])parity=false;
    const l=reg.generar(rng(seed),1);if(JSON.stringify(reg.contenido(l))!==JSON.stringify(cont))parity=false;
    if(f==='invernadero'||f==='viveres'){firsts.add(seed%2);}
    else if(f!=='escoba'){const o=cont.game.order;if(o.every((v,i)=>v===i))shuffled=false;firsts.add(o[0]);}
    else{cont.game.rounds.forEach((r,i)=>{if(!L.hayEscoba(cont.game,r))parity=false;});firsts.add(cont.game.rounds[0].table[0].text);}
  }
  ok(parity,id+' Studio bank and game give the same content and every round can be won');
  if(f==='invernadero'||f==='viveres')return;
  ok(shuffled,id+' never shows the steps or items already in order');
  ok(firsts.size>=2,id+' the order varies between students');
});

// ---------- Validación (mensajes en castellano para el formulario del docente) ----------
const seq={steps:[{text:'a',why:'primero'},{text:'b',why:'segundo'},{text:'c',why:'tercero'}]};
eq(L.validar('ordenar',seq),[],'minimal sequence is valid');
ok(L.validar('ordenar',{steps:seq.steps.slice(0,2)}).length>0,'two steps are too few');
ok(L.validar('ordenar',{steps:[...seq.steps,{text:'A',why:'x'}]}).some(t=>/repite/.test(t)),'repeated step text');
ok(L.validar('ordenar',{steps:[{text:'a',why:''},...seq.steps.slice(1)]}).some(t=>/por qué/.test(t)),'missing why');
ok(L.validar('ordenar',{steps:[{text:'<b>',why:'x'},...seq.steps.slice(1)]}).length>0,'markup rejected');
const sort={bins:[{key:'a',label:'A',rule:'regla a'},{key:'b',label:'B',rule:'regla b'}],items:[{text:'1',bin:'a',why:'x'},{text:'2',bin:'b',why:'x'},{text:'3',bin:'a',why:'x'},{text:'4',bin:'b',why:'x'}]};
eq(L.validar('repartir',sort),[],'minimal sort is valid');
ok(L.validar('repartir',{...sort,items:sort.items.map(i=>({...i,bin:'a'}))}).some(t=>/ninguna cosa/.test(t)),'empty bin rejected');
ok(L.validar('repartir',{...sort,items:[...sort.items.slice(0,3),{text:'4',bin:'z',why:'x'}]}).some(t=>/qué módulo/.test(t)),'unknown bin rejected');
ok(L.validar('repartir',{...sort,bins:[...sort.bins,{key:'a',label:'C',rule:'r'}]}).length>0,'duplicated bin key rejected');
const esc={mode:'numero',target:'1',goalText:'1',rounds:[{hand:{text:'1/2',value:'1/2'},table:[{text:'1/4',value:'1/4'},{text:'1/4',value:'1/4'},{text:'1/3',value:'1/3'}]}]};
eq(L.validar('escoba',esc),[],'minimal escoba is valid');
ok(L.validar('escoba',{...esc,rounds:[{hand:esc.rounds[0].hand,table:[{text:'1/3',value:'1/3'},{text:'1/5',value:'1/5'},{text:'1/7',value:'1/7'}]}]}).some(t=>/ninguna combinación/.test(t)),'unwinnable round rejected');
ok(L.validar('escoba',{...esc,target:'uno'}).length>0,'non-numeric target rejected');
ok(L.validar('escoba',{...esc,mode:'otro'}).length>0,'unknown mode rejected');
// Lectura de números
eq(L.leerNumero('0,25'),[1,4],'0,25 is 1/4');eq(L.leerNumero('2/10'),[1,5],'2/10 simplifies');eq(L.leerNumero('−3'),[-3,1],'minus sign');eq(L.leerNumero('1/0'),null,'division by zero');eq(L.leerNumero('abc'),null,'text');

// ---------- Jugadas de La escoba y sus carteles ----------
const r0=esc.rounds[0];
ok(L.evaluarEscoba(esc,r0,[0,1]).ok,'1/2 + 1/4 + 1/4 = 1');
ok(/falta 1\/4/.test(L.evaluarEscoba(esc,r0,[0]).texto),'says what is missing');
ok(/te pasaste por 1\/3/.test(L.evaluarEscoba(esc,r0,[0,1,2]).texto),'says how much it went over');
ok(L.evaluarEscoba(esc,r0,[]).vacio,'empty play');
const ions={mode:'ion',target:'0',goalText:'0',rounds:[{hand:{text:'Ca²⁺',value:2,symbol:'Ca'},table:[{text:'Cl⁻',value:-1,symbol:'Cl'},{text:'F⁻',value:-1,symbol:'F'},{text:'Cl⁻',value:-1,symbol:'Cl'}]}]};
eq(L.evaluarEscoba(ions,ions.rounds[0],[0,2]).texto.slice(0,15),'Se formó CaCl₂:','forms CaCl₂ with subscript');
ok(/dos aniones distintos/.test(L.evaluarEscoba(ions,ions.rounds[0],[0,1]).texto),'mixed anions explained');
ok(/sobra carga positiva/.test(L.evaluarEscoba(ions,ions.rounds[0],[0]).texto),'positive charge left');
const vecs={mode:'vector',target:'0',goalText:'0',rounds:[{hand:{text:'(3; 4)',value:[3,4]},table:[{text:'(−3; 0)',value:[-3,0]},{text:'(0; −4)',value:[0,-4]},{text:'(−4; −3)',value:[-4,-3]}]}]};
ok(L.evaluarEscoba(vecs,vecs.rounds[0],[0,1]).ok,'vectors cancel');
ok(/en x sobra 1 N hacia la izquierda y en y sobra 1 N hacia arriba/.test(L.evaluarEscoba(vecs,vecs.rounds[0],[2]).texto),'trap (−4; −3) explained per component');
const ene={mode:'energia',target:'0',goalText:'x',rounds:[{hand:{text:'h = 5 m',value:200,label:'QUIETO'},table:[{text:'v = 8 m/s',value:128,kind:'ec'},{text:'72 J',value:72,kind:'calor'},{text:'v = 10 m/s',value:200,kind:'ec'}]}]};
ok(L.evaluarEscoba(ene,ene.rounds[0],[0,1]).ok,'128 + 72 = 200');ok(L.evaluarEscoba(ene,ene.rounds[0],[2]).ok,'no friction 200');
ok(/dos velocidades/.test(L.evaluarEscoba(ene,ene.rounds[0],[0,2]).texto),'two speeds explained');
ok(/Falta decir con qué velocidad/.test(L.evaluarEscoba(ene,ene.rounds[0],[1]).texto),'missing speed explained');
ok(/faltan 72 J/.test(L.evaluarEscoba(ene,ene.rounds[0],[0]).texto),'missing energy explained');

// ---------- Motores de la vista ----------
const sq=L.contenidoJuego('ordenar',seq,{instructions:'i',statement:'s'},{order:[2,0,1]});
let e=V.createEngine(sq);
eq(e.pending(),[2,0,1],'pending cards follow the shuffled order');
eq(e.run().type,'incomplete','cannot run an incomplete program');
e.add(0);e.add(2);e.add(1);
let r=e.run();eq([r.type,r.position,r.step.text],['wrong',1,'c'],'stops at the first misplaced step');
eq([e.state.locked,e.state.program],[1,[0]],'keeps the good steps locked');
ok(!e.remove(0),'locked steps cannot be removed');
e.add(1);e.add(2);eq(e.run().type,'won','right order wins');eq(V.total(sq),3,'total is the number of steps');
const so=L.contenidoJuego('repartir',sort,{instructions:'i',statement:'s'},{order:[3,2,1,0]});
e=V.createEngine(so);
e.put(0,'a');e.put(1,'a');e.put(2,'a');eq(e.check().type,'incomplete','cannot check with items left');
e.put(3,'b');r=e.check();eq([r.type,r.count,r.item.text,r.putIn],['wrong',1,'2','A'],'reports the misplaced item');
ok(e.state.locked[0]&&e.state.locked[2]&&e.state.locked[3]&&!e.state.locked[1],'good items stay locked');
ok(e.state.placed[1]===undefined,'misplaced item goes back to the table');
ok(!e.put(0,'b'),'locked item cannot move');
e.put(1,'b');eq(e.check().type,'won','all placed wins');
const es=L.contenidoJuego('escoba',{...esc,rounds:[esc.rounds[0],esc.rounds[0]]},{instructions:'i',statement:'s'},{tables:[[0,1,2],[2,1,0]]});
e=V.createEngine(es);
eq(e.play().type,'incomplete','must choose a card');
e.toggle(0);eq(e.play().type,'wrong','not enough');e.toggle(1);eq(e.play().type,'right','first round');
eq(e.state.round,1,'next round');e.toggle(1);e.toggle(2);eq(e.play().type,'won','last round wins');

// ---------- El invernadero ----------
const inv=B.get('bk-invernadero-sosa').payload.game;
const lv=inv.levels;
ok(!L.evaluarInvernadero(lv[0],lv[0].plans[0]).ok,'plan A does not fit the pipe');ok(L.evaluarInvernadero(lv[0],lv[0].plans[1]).ok,'plan B fits');
let ev=L.evaluarInvernadero(lv[1],{r0:0,c0:0,r1:1,c1:8});ok(!ev.ok&&/No alcanzó/.test(ev.titulo)&&/2 \+ 9|9 \+ 2/.test(ev.cuenta),'2x9 has the right area but not enough pipe');
ev=L.evaluarInvernadero(lv[1],{r0:0,c0:0,r1:2,c1:4});ok(!ev.ok&&/faltan 3 m²/.test(ev.texto),'3x5 is short by 3 m²');
ok(L.evaluarInvernadero(lv[3],{r0:0,c0:0,r1:3,c1:5}).aviso,'covering a rock is warned');
ok(L.evaluarInvernadero(lv[3],{r0:0,c0:0,r1:2,c1:7}).ok,'3x8 above the rocks works');
eq(L.areaMaxima(lv[4]),16,'largest with 16 m of pipe is 16 m²');ok(!L.evaluarInvernadero(lv[4],{r0:0,c0:0,r1:2,c1:4}).ok,'3x5 is not the largest');ok(L.evaluarInvernadero(lv[4],{r0:0,c0:0,r1:3,c1:3}).ok,'4x4 is the largest');
ok(L.validar('invernadero',{levels:[{name:'x',goal:'y',area:30,stock:10,rocks:[]}]}).some(t=>/no hay ninguna forma/.test(t)),'impossible level reported');
ok(L.validar('invernadero',{levels:[{...lv[0],plans:[lv[0].plans[1],lv[0].plans[1]]}]}).some(t=>/exactamente uno/.test(t)),'two good plans reported');
ok(L.validar('invernadero',{levels:[{name:'x',goal:'y',area:4,stock:8,rocks:[[9,0]]}]}).some(t=>/fuera del terreno/.test(t)),'rock outside the grid');
let ge=V.createEngine(L.contenidoJuego('invernadero',inv,{instructions:'i',statement:'s'},{}));
eq(ge.tap(0,0).type,'note','cannot draw on the plans level');ge.choosePlan(0);eq(ge.build().type,'wrong','plan A fails');ge.choosePlan(1);eq(ge.build().type,'level','plan B passes the level');ok(ge.next(),'next level');
ge.tap(6,11);eq(ge.tap(6,11).type,'note','rock cell');ge.tap(0,0);ge.tap(2,5);eq(ge.build().type,'level','3x6 passes level 2');eq(V.total(L.contenidoJuego('invernadero',inv,{instructions:'i',statement:'s'},{})),5,'total is the number of levels');
// ---------- Víveres ----------
const viv=B.get('bk-viveres-cumbre').payload.game;
ok(L.evaluarViveres(viv.levels[0],8).ok,'b = 8 reaches the hut at 8');ok(/Se quedó corta/.test(L.evaluarViveres(viv.levels[0],6).titulo),'short shot');
ok(L.evaluarViveres(viv.levels[2],10).ok,'drone at 5 needs b = 10');ok(/x = 4,5/.test(L.evaluarViveres(viv.levels[2],9).texto),'half values use a decimal comma');
ok(L.evaluarViveres(viv.levels[3],12).ok,'both at 6 needs 12');
ok(L.validar('viveres',{levels:[{name:'x',goal:'y',kind:'drone',target:8,crates:3}]}).length>0,'drone too far rejected');
let le=V.createEngine(L.contenidoJuego('viveres',viv,{instructions:'i',statement:'s'},{}));
eq(le.launch().type,'wrong','b = 4 misses');le.launch();eq(le.launch().type,'out','third miss runs out of crates');
le.setB(4);eq([le.state.b,le.state.used],[8,0],'new crates after running out');eq(le.launch().type,'level','b = 8 passes');ok(le.next(),'next level');
// Contenido escapado y sin datos de más
const content=L.contenidoJuego('ordenar',seq,{instructions:'i',statement:'s'},{order:[1,2,0]});
eq(Object.keys(content).sort(),['instructions','kind','order','statement','steps'],'sequence content keys');
console.log((failed?'FAIL':'PASS')+' base-games '+(total-failed)+'/'+total);process.exit(failed?1:0);

// Minijuego "Pingüinos a la colonia": handler, tanda sorteada, motor del juego y banco de Studio.
const fs=require('fs'),path=require('path'),vm=require('vm');
const repo=process.argv[2]||path.resolve(__dirname,'..');
let total=0,failed=0;function ok(v,m){total++;if(!v){failed++;console.error('FAIL '+m)}}function eq(a,b,m){ok(JSON.stringify(a)===JSON.stringify(b),m+' expected='+JSON.stringify(b)+' actual='+JSON.stringify(a))}
global.window=global;
function load(f,extra){vm.runInThisContext(fs.readFileSync(path.join(repo,f),'utf8')+(extra||''),{filename:f});}
['js/runtime/missions/published-mission-spec.js','js/runtime/missions/safe-expression.js','js/runtime/missions/mission-handler-registry.js','js/runtime/missions/declarative-area-handler.js','js/runtime/missions/declarative-choice-handler.js','js/runtime/missions/penguin-colonies-handler.js','js/runtime/missions/mission-materializer.js','js/runtime/missions/mission-handlers-api.js',
 'js/runtime/minigames/penguin-colonies-game.js','js/curriculum/anep-curriculum-catalog.js'].forEach(f=>load(f));
load('js/nucleo/registro-misiones.js','\n;window.REGISTRO_MISIONES=REGISTRO_MISIONES;');
load('js/datos/taxonomia.js','\n;window.TAXONOMIA_CRIOS=TAXONOMIA_CRIOS;');
['js/base/base-module-catalog.js','js/base/base-module-missions.js','js/base/subject-game-missions.js','js/misiones/matematica/geometria/areas/modulos-base.js',
 'js/studio/missions/base-module-spec-catalog.js','js/studio/missions/mission-bank-filter.js'].forEach(f=>load(f));
const G=window.CRIOS_SUBJECT_GAME_MISSIONS,T=window.TAXONOMIA_CRIOS,F=window.CRIOS_MISSION_BANK_FILTER,C=window.CRIOS_CURRICULUM,P=window.CRIOS_PENGUIN_COLONIES;
const specs=window.CRIOS_STUDIO_BASE_MODULE_SPEC_CATALOG,runtime=window.CRIOS_RUNTIME_MISSION_HANDLERS,mat=runtime.createMissionMaterializer();
ok(runtime.has('crios.game.penguin-colonies','1.0.0'),'minigame handler registered');
const items=G.list();ok(items.length>=3,'three games');
const levels=new Set(items.map(m=>F.describe(REGISTRO_MISIONES.obtener(m.missionId),T).nivel.id));
eq([...levels].sort(),['avanzado','inicial','intermedio'],'one game per level');
function rng(seed){let s=seed;return()=>{s=(s*1103515245+12345)%2147483648;return s/2147483648};}
items.forEach(item=>{
  const id=item.missionId,c=item.payload.metadata.classification,subject=T.materias[c.subject],g=item.payload.game;
  ok(Boolean(subject&&subject.temas[c.topic]&&subject.temas[c.topic].subtemas[c.subtopic]),id+' known subject, topic and content');
  const ref=C.getReference(item.curriculumId);ok(ref&&ref.unidadCurricular===subject.etiqueta,id+' reference matches the subject');
  const m=mat.materialize(specs.get(id),{});ok(m.success,id+' materializes '+(m.error?m.error.message:''));if(!m.success)return;
  eq([m.mission.tipoActividad,m.mission.unidad],['minijuego-clasificar','pingüinos'],id+' activity and unit');
  const reg=REGISTRO_MISIONES.obtener(id);ok(Boolean(reg),id+' in the Studio bank');
  let good=true,parity=true;const firsts=new Set();
  for(let seed=1;seed<=60;seed++){
    const gen=m.mission.generar(rng(seed),1),cont=m.mission.contenido(gen),round=gen.values.round;
    if(round.length!==g.roundSize||new Set(round).size!==round.length||gen.expected!==g.roundSize)good=false;
    if(!g.colonies.every(col=>cont.game.penguins.some(p=>p.colony===col.key)))good=false;
    if(cont.game.kind!=='penguin-colonies'||cont.game.mistakesAllowed!==g.mistakesAllowed)good=false;
    firsts.add(cont.game.penguins[0].text);
    const l=reg.generar(rng(seed),1);if(JSON.stringify(reg.contenido(l).game)!==JSON.stringify(cont.game))parity=false;
  }
  ok(good,id+' every round has the right size, no repeats and every colony');
  ok(parity,id+' Studio bank and game draw the same round');
  ok(firsts.size>=4,id+' rounds vary between students');
});
// Validación
const base=JSON.parse(JSON.stringify({missionId:'x-game',handlerId:'crios.game.penguin-colonies',handlerVersion:'1.0.0',payload:items[0].payload}));
ok(runtime.createPublishedMissionSpec(base).success,'valid spec accepted');
function bad(mut,label){const b=JSON.parse(JSON.stringify(base));mut(b.payload);const r=runtime.createPublishedMissionSpec(b);const res=r.success?mat.materialize(r.spec,{}):r;ok(!res.success,label+' rejected');}
bad(p=>{p.game.colonies=[p.game.colonies[0]];},'single colony');
bad(p=>{p.game.penguins[0].colony='otra';},'penguin with unknown colony');
bad(p=>{p.game.penguins[1].text=p.game.penguins[0].text.toUpperCase();},'repeated penguin');
bad(p=>{p.game.roundSize=999;},'round bigger than the list');
bad(p=>{p.game.laneSeconds=1;},'lane too fast');
bad(p=>{p.game.penguins[0].text='<b>x</b>';},'markup');
bad(p=>{p.game.penguins=p.game.penguins.filter(x=>x.colony!=='adjetivo');},'colony without penguins');
bad(p=>{p.game.lives=3;},'extra key');
// Motor del juego
const game={colonies:[{key:'a',label:'A'},{key:'b',label:'B'}],penguins:[{text:'1',colony:'a'},{text:'2',colony:'b'},{text:'3',colony:'a'},{text:'4',colony:'b'},{text:'5',colony:'a'}],mistakesAllowed:1,laneSeconds:5};
let e=P.createEngine(game);
eq(e.choose('a').type,'right','correct colony');eq(e.state.placed,1,'one placed');
eq(e.choose('a').type,'wrong','wrong colony');eq(e.state.mistakes,1,'mistake counted');eq(e.current().text,'3','wrong penguin goes back to the line');
eq(e.tick(5000,1).type,'lost','second mistake (missed) loses with 1 allowed');ok(e.state.over,'game over');
eq(e.choose('a').type,'ignored','no moves after losing');
e.reset();eq([e.state.placed,e.state.mistakes,e.state.over],[0,0,false],'reset');
ok(e.useFreeze(1000),'freeze used');eq(e.tick(4000,3000),null,'line stopped while frozen');eq(e.state.progress,0,'no progress while frozen');ok(!e.useFreeze(2000),'only one freeze at start');
e.tick(1000,7000);ok(e.state.progress>0,'moves again after the freeze');
ok(e.useCompass(),'compass used');ok(e.state.compassOn,'compass marks the colony');ok(!e.useCompass(),'only one compass');
['a','b','a','b'].forEach(k=>e.choose(k));eq(e.state.freezes,1,'four in a row earns a freeze');
const last=e.choose('a');eq(last.type,'won','all placed wins');eq(e.state.placed,5,'five placed');
ok(e.state.speed<1&&e.state.speed>=0.6,'line speeds up but has a limit');
const slow={...game,mistakesAllowed:3};e=P.createEngine(slow);e.tick(2500,1);ok(Math.abs(e.state.progress-0.5)<1e-9,'progress follows laneSeconds');
console.log((failed?'FAIL':'PASS')+' penguin-colonies '+(total-failed)+'/'+total);process.exit(failed?1:0);

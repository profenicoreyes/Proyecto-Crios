// Ejercicios de opción múltiple: handler nuevo, publicables, bien clasificados y en el banco de Studio.
const fs=require('fs'),path=require('path'),vm=require('vm');
const repo=process.argv[2]||path.resolve(__dirname,'..');
let total=0,failed=0;function ok(v,m){total++;if(!v){failed++;console.error('FAIL '+m)}}function eq(a,b,m){ok(JSON.stringify(a)===JSON.stringify(b),m+' expected='+JSON.stringify(b)+' actual='+JSON.stringify(a))}
global.window=global;
function load(f,extra){vm.runInThisContext(fs.readFileSync(path.join(repo,f),'utf8')+(extra||''),{filename:f});}
['js/runtime/missions/published-mission-spec.js','js/runtime/missions/safe-expression.js','js/runtime/missions/mission-handler-registry.js','js/runtime/missions/declarative-area-handler.js','js/runtime/missions/declarative-choice-handler.js','js/runtime/missions/mission-materializer.js','js/runtime/missions/mission-handlers-api.js',
 'js/curriculum/anep-curriculum-catalog.js'].forEach(f=>load(f));
load('js/nucleo/registro-misiones.js','\n;window.REGISTRO_MISIONES=REGISTRO_MISIONES;');
load('js/datos/taxonomia.js','\n;window.TAXONOMIA_CRIOS=TAXONOMIA_CRIOS;');
['js/misiones/matematica/geometria/areas/centro-energia.js','js/misiones/matematica/geometria/areas/invernadero.js','js/misiones/matematica/geometria/areas/banco-hielo.js','js/misiones/matematica/geometria/areas/hangar-perforacion.js',
 'js/base/base-module-catalog.js','js/base/base-layout-model.js','js/base/base-module-missions.js','js/base/subject-missions.js','js/base/subject-choice-missions.js','js/misiones/matematica/geometria/areas/modulos-base.js',
 'js/studio/missions/geometry-area-spec-catalog.js','js/studio/missions/base-module-spec-catalog.js','js/studio/missions/mission-bank-filter.js'].forEach(f=>load(f));
const S=window.CRIOS_SUBJECT_CHOICE_MISSIONS,T=window.TAXONOMIA_CRIOS,F=window.CRIOS_MISSION_BANK_FILTER,C=window.CRIOS_CURRICULUM;
const specs=window.CRIOS_STUDIO_BASE_MODULE_SPEC_CATALOG,runtime=window.CRIOS_RUNTIME_MISSION_HANDLERS;
ok(runtime.has('crios.choice.declarative','1.0.0'),'choice handler registered in the runtime');
ok(runtime.has('crios.geometry.declarative-area','1.0.0'),'area handler still registered');
const items=S.list(),ids=items.map(m=>m.missionId);
ok(ids.length>=10,'at least ten exercises: '+ids.length);
const subjects=new Set(items.map(m=>m.payload.metadata.classification.subject));
['historia','lengua','literatura','ingles','filosofia','ciudadania','artesVisuales','musica'].forEach(s=>ok(subjects.has(s),'covers '+s));
eq(REGISTRO_MISIONES.listar().length,12+window.CRIOS_SUBJECT_MISSIONS.list().length+ids.length,'bank has every exercise');
const levels=new Set(items.map(m=>F.describe(REGISTRO_MISIONES.obtener(m.missionId),T).nivel.id));
eq([...levels].sort(),['avanzado','inicial','intermedio'],'all three levels');
const stages=new Set(items.map(m=>F.describe(REGISTRO_MISIONES.obtener(m.missionId),T).etapas[0].id));
eq([...stages].sort(),['ebi','ems','primaria'],'primaria, media básica and bachillerato');
const mat=runtime.createMissionMaterializer();
const answerPositions=new Set();
items.forEach(item=>{
  const id=item.missionId,c=item.payload.metadata.classification,subject=T.materias[c.subject];
  ok(Boolean(subject&&subject.temas[c.topic]&&subject.temas[c.topic].subtemas[c.subtopic]),id+' known subject, topic and content');
  const ref=C.getReference(item.curriculumId);
  ok(ref&&ref.unidadCurricular===subject.etiqueta,id+' reference matches the subject');
  ok(ref&&subject.etapas.indexOf(ref.nivelCodigo==='EMS'?'ems':(ref.gradosSugeridos[0]<=6?'primaria':'ebi'))!==-1,id+' subject taught at that level');
  ok(item.payload.items.length>=3,id+' has at least three questions');
  item.payload.items.forEach((it,k)=>{answerPositions.add(it.correct);ok(it.options.length>=3,id+'#'+k+' has 3+ options');});
  const spec=specs.get(id);
  const m=mat.materialize(spec,{});ok(m.success,id+' materializes '+(m.error?m.error.message:''));if(!m.success)return;
  eq(m.mission.tipoActividad,'opcion-multiple',id+' activity type');eq(m.mission.unidad,'opción',id+' unit');
  const reg=REGISTRO_MISIONES.obtener(id);ok(reg&&reg.tipoActividad==='opcion-multiple',id+' in the Studio bank');
  const seen=new Set();let consistent=true;
  for(let seed=1;seed<=80;seed++){
    let s=seed;const rnd=()=>{s=(s*1103515245+12345)%2147483648;return s/2147483648};
    const g=m.mission.generar(rnd,1);const cont=m.mission.contenido(g);
    seen.add(g.values.item);
    const it=item.payload.items[g.values.item];
    if(g.expected!==it.correct||cont.options.length!==it.options.length||cont.question!==it.question||g.required.length!==0)consistent=false;
    let r=seed;const rr=()=>{r=(r*1103515245+12345)%2147483648;return r/2147483648};const l=reg.generar(rr,1);
    if(l.expected!==g.expected||reg.contenido(l).question!==cont.question)consistent=false;
  }
  ok(consistent,id+' runtime and bank agree, expected is the right option');
  eq(seen.size,item.payload.items.length,id+' every question can come up');
});
ok(answerPositions.size>=3,'correct answers are not always in the same position');
// Validación del handler
const base=JSON.parse(JSON.stringify({missionId:'x-test',handlerId:'crios.choice.declarative',handlerVersion:'1.0.0',payload:items[0].payload}));
const valid=runtime.createPublishedMissionSpec(base);ok(valid.success,'valid spec accepted');
function bad(mut,label){const b=JSON.parse(JSON.stringify(base));mut(b.payload);const r=runtime.createPublishedMissionSpec(b);const res=r.success?mat.materialize(r.spec,{}):r;ok(!res.success,label+' rejected');}
bad(p=>{p.items[0].correct=9;},'answer out of range');
bad(p=>{p.items[0].correct=0;},'answer zero');
bad(p=>{p.items[0].options=['a','A ','b'];},'duplicate options');
bad(p=>{p.items[0].options=['solo una'];},'single option');
bad(p=>{p.items[0].statement='<script>x</script>';},'markup in text');
bad(p=>{p.items=[];},'no questions');
bad(p=>{p.metadata.activity.type='respuesta-numerica-con-procedimiento';},'wrong activity type');
bad(p=>{p.extra=1;},'extra payload key');
console.log((failed?'FAIL':'PASS')+' subject-choice-missions '+(total-failed)+'/'+total);process.exit(failed?1:0);

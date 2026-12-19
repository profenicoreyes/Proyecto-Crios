// Ejercicios de otras asignaturas: publicables, con respuesta entera, bien clasificados y en el banco de Studio.
const fs=require('fs'),path=require('path'),vm=require('vm');
const repo=process.argv[2]||path.resolve(__dirname,'..');
let total=0,failed=0;function ok(v,m){total++;if(!v){failed++;console.error('FAIL '+m)}}function eq(a,b,m){ok(JSON.stringify(a)===JSON.stringify(b),m+' expected='+JSON.stringify(b)+' actual='+JSON.stringify(a))}
global.window=global;
function load(f,extra){vm.runInThisContext(fs.readFileSync(path.join(repo,f),'utf8')+(extra||''),{filename:f});}
['js/runtime/missions/published-mission-spec.js','js/runtime/missions/safe-expression.js','js/runtime/missions/mission-handler-registry.js','js/runtime/missions/declarative-area-handler.js','js/runtime/missions/mission-materializer.js','js/runtime/missions/mission-handlers-api.js',
 'js/curriculum/anep-curriculum-catalog.js'].forEach(f=>load(f));
load('js/nucleo/registro-misiones.js','\n;window.REGISTRO_MISIONES=REGISTRO_MISIONES;');
load('js/datos/taxonomia.js','\n;window.TAXONOMIA_CRIOS=TAXONOMIA_CRIOS;');
['js/misiones/matematica/geometria/areas/centro-energia.js','js/misiones/matematica/geometria/areas/invernadero.js','js/misiones/matematica/geometria/areas/banco-hielo.js','js/misiones/matematica/geometria/areas/hangar-perforacion.js',
 'js/base/base-module-catalog.js','js/base/base-layout-model.js','js/base/base-module-missions.js','js/base/subject-missions.js','js/misiones/matematica/geometria/areas/modulos-base.js',
 'js/studio/missions/geometry-area-spec-catalog.js','js/studio/missions/base-module-spec-catalog.js','js/studio/base/studio-base-editor-model.js','js/studio/missions/mission-bank-filter.js'].forEach(f=>load(f));
const S=window.CRIOS_SUBJECT_MISSIONS,T=window.TAXONOMIA_CRIOS,F=window.CRIOS_MISSION_BANK_FILTER,C=window.CRIOS_CURRICULUM;
const specs=window.CRIOS_STUDIO_BASE_MODULE_SPEC_CATALOG,geo=window.CRIOS_STUDIO_GEOMETRY_AREA_SPEC_CATALOG,runtime=window.CRIOS_RUNTIME_MISSION_HANDLERS;
const items=S.list(),ids=items.map(m=>m.missionId);
ok(ids.length>=15,'first batch has at least 15 exercises: '+ids.length);
eq(new Set(ids).size,ids.length,'unique ids');
eq(REGISTRO_MISIONES.listar().length,12+ids.length,'bank has the 12 area missions plus the new ones');
eq(specs.extend(geo).list().length,12+ids.length,'publishable catalog has them all');
const subjects=new Set(items.map(m=>m.payload.metadata.classification.subject));
ok(subjects.size>=9,'covers at least nine subjects: '+[...subjects].join(','));
ok(!subjects.has('matematica'),'batch is about other subjects');
const levels=new Set(items.map(m=>F.describe(REGISTRO_MISIONES.obtener(m.missionId),T).nivel.id));
eq([...levels].sort(),['avanzado','inicial','intermedio'],'all three difficulty levels');
const stages=new Set(items.map(m=>F.describe(REGISTRO_MISIONES.obtener(m.missionId),T).etapas[0].id));
ok(stages.has('ebi')&&stages.has('ems'),'media básica and bachillerato');
function numbers(raw){return (raw.match(/\d+(?:\.\d+)?/g)||[]).map(Number);}
function write(node,env){if(node.type==='number')return String(node.value);if(node.type==='variable')return String(env[node.name]);const o={add:'+',subtract:'-',multiply:'*',divide:'/'}[node.type];return '('+write(node.left,env)+o+write(node.right,env)+')';}
const mat=runtime.createMissionMaterializer();
items.forEach(item=>{
  const id=item.missionId,c=item.payload.metadata.classification;
  const subject=T.materias[c.subject];
  ok(Boolean(subject&&subject.temas[c.topic]&&subject.temas[c.topic].subtemas[c.subtopic]),id+' uses known subject, topic and content');
  ok(c.difficulty>=1&&c.difficulty<=6,id+' difficulty');
  const ref=C.getReference(item.curriculumId);
  ok(Boolean(ref),id+' curriculum reference exists');
  ok(ref&&subject&&(ref.unidadCurricular===subject.etiqueta||ref.unidadCurricular.indexOf('Educación técnica')===0),id+' reference matches the subject: '+(ref&&ref.unidadCurricular));
  ok(ref&&(subject.etapas.indexOf(ref.nivelCodigo==='EMS'?'ems':(ref.gradosSugeridos[0]<=6?'primaria':'ebi'))!==-1),id+' subject is taught at that level');
  ok(typeof item.payload.assessment.unit==='string'&&item.payload.assessment.unit!=='m2',id+' has its own unit');
  ok(!/[{}]/.test(item.payload.presentation.hint),id+' hint has no placeholders (shown as written)');
  const spec=specs.get(id);
  const m=mat.materialize(spec,{});ok(m.success,id+' materializes in the game runtime '+(m.error?m.error.code+' '+m.error.message:''));if(!m.success)return;
  ok(m.success&&m.mission.unidad===item.payload.assessment.unit,id+' runtime mission carries the unit');
  const reg=REGISTRO_MISIONES.obtener(id);
  ok(reg&&reg.unidad===item.payload.assessment.unit,id+' bank mission carries the unit');
  let allInt=true,allPos=true,filled=true,procedureOk=true,sameAsRuntime=true;
  for(let seed=1;seed<=60;seed++){
    let s=seed;const rnd=()=>{s=(s*1103515245+12345)%2147483648;return s/2147483648};
    const d=reg.generar(rnd,1);
    if(!Number.isInteger(d.expected))allInt=false;if(!(d.expected>0))allPos=false;
    const cont=reg.contenido(d);if(/[{}]/.test(cont.text+cont.question+cont.svg))filled=false;
    const env={};item.payload.generation.variables.forEach(x=>env[x.name]=d[x.name]);item.payload.generation.constants.forEach(x=>env[x.name]=x.value);item.payload.generation.derived.forEach(x=>env[x.name]=d[x.name]);
    const proc=write(item.payload.assessment.answerExpression,env);
    // eslint-disable-next-line no-new-func
    const value=Function('return '+proc)();
    const nums=numbers(proc);const needs=set=>set.every(r=>nums.some(n=>Math.abs(n-r)<1e-9));
    if(Math.abs(value-d.expected)>1e-9||!(needs(d.required)||d.alternatives.some(needs)))procedureOk=false;
    if(seed<=5){let r=seed;const rr=()=>{r=(r*1103515245+12345)%2147483648;return r/2147483648};const g=m.mission.generar(rr,1);let q=seed;const rq=()=>{q=(q*1103515245+12345)%2147483648;return q/2147483648};const l=reg.generar(rq,1);if(g.expected!==l.expected)sameAsRuntime=false;}
  }
  ok(allInt,id+' answers are integers');ok(allPos,id+' answers are positive');ok(filled,id+' statement and question fully filled');
  ok(procedureOk,id+' the natural procedure is accepted');ok(sameAsRuntime,id+' Studio bank and game agree on the answer');
});
// Un ejercicio puede ir a la base: el editor lo ubica en un módulo libre
const E=window.CRIOS_STUDIO_BASE_EDITOR_MODEL,catalog=window.CRIOS_BASE_MODULE_CATALOG;
const L=E.createDefaultLayout(['energy','fis-velocidad','geo-escala'],catalog);
eq(L.modules.length,3,'each exercise gets a module in the default base');
ok((()=>{try{window.CRIOS_BASE_LAYOUT_MODEL.validateBaseLayout(L,['energy','fis-velocidad','geo-escala']);return true}catch(e){return false}})(),'default base valid');
console.log((failed?'FAIL':'PASS')+' subject-missions '+(total-failed)+'/'+total);process.exit(failed?1:0);

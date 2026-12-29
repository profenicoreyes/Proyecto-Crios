// Banco de misiones por tema: cada misión es publicable, tiene ubicaciones válidas (asignatura, tema, grados) y respuestas enteras.
const fs=require('fs'),path=require('path'),vm=require('vm');
const repo=process.argv[2]||path.resolve(__dirname,'..');
let total=0,failed=0;function ok(v,m){total++;if(!v){failed++;console.error('FAIL '+m)}}function eq(a,b,m){ok(JSON.stringify(a)===JSON.stringify(b),m+' expected='+JSON.stringify(b)+' actual='+JSON.stringify(a))}
global.window=global;
function load(f,extra){vm.runInThisContext(fs.readFileSync(path.join(repo,f),'utf8')+(extra||''),{filename:f});}
['js/runtime/missions/published-mission-spec.js','js/runtime/missions/safe-expression.js','js/runtime/missions/mission-handler-registry.js','js/runtime/missions/declarative-area-handler.js','js/runtime/missions/declarative-choice-handler.js','js/runtime/missions/penguin-colonies-handler.js','js/runtime/minigames/base-games-logic.js','js/runtime/missions/base-games-handler.js','js/runtime/missions/mission-materializer.js','js/runtime/missions/mission-handlers-api.js',
 'js/curriculum/anep-curriculum-catalog.js','js/curriculum/anep-oferta-educativa.js'].forEach(f=>load(f));
load('js/nucleo/registro-misiones.js','\n;window.REGISTRO_MISIONES=REGISTRO_MISIONES;window.elegirAlAzar=elegirAlAzar;');
load('js/datos/taxonomia.js','\n;window.TAXONOMIA_CRIOS=TAXONOMIA_CRIOS;');
['js/banco/banco-misiones.js','js/misiones/matematica/geometria/areas/modulos-base.js','js/studio/missions/base-module-spec-catalog.js','js/studio/missions/studio-mission-spec-adapter.js'].forEach(f=>load(f));
const B=window.CRIOS_BANCO_MISIONES,O=window.CRIOS_ANEP_OFERTA,T=window.TAXONOMIA_CRIOS,C=window.CRIOS_CURRICULUM;
const specs=window.CRIOS_STUDIO_BASE_MODULE_SPEC_CATALOG,runtime=window.CRIOS_RUNTIME_MISSION_HANDLERS,mat=runtime.createMissionMaterializer();
const items=B.list();
ok(items.length>=9,'first batch has 9+ missions: '+items.length);
eq(new Set(items.map(m=>m.missionId)).size,items.length,'ids are unique');
function seeded(seed){let s=seed>>>0;return()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;};}
items.forEach(item=>{
  const id=item.missionId,b=item.banco,c=item.payload.metadata.classification;
  ok(b&&b.gancho&&b.icono&&b.personaje&&b.recompensa&&B.formatos[b.formato],id+' has the game card (hook, icon, character, reward, format)');
  ok(Array.isArray(b.ubicaciones)&&b.ubicaciones.length>0,id+' has placements');
  b.ubicaciones.forEach((u,k)=>{
    ok(Boolean(B.tema(u.materia,u.tema)),id+' placement '+k+' topic exists');
    u.grados.forEach(g=>{
      const info=O.gradoDe(u.nivel,g);ok(Boolean(info),id+' grade '+u.nivel+' '+g+' exists');
      if(info)ok(O.unidadesDe(info.tramo).some(unit=>unit.materias.indexOf(u.materia)!==-1),id+' '+u.materia+' is taught in '+u.nivel+' '+g);
    });
  });
  const subject=T.materias[c.subject];
  ok(Boolean(subject&&subject.temas[c.topic]&&subject.temas[c.topic].subtemas[c.subtopic]),id+' classification is in the taxonomy');
  const ref=C.getReference(item.curriculumId);ok(Boolean(ref),id+' curriculum reference exists');
  const first=b.ubicaciones[0];
  ok(ref&&ref.nivelCodigo===first.nivel&&first.grados.every(g=>ref.gradosSugeridos.indexOf(g)!==-1),id+' reference matches its first placement');
  const hint=(item.payload.presentation||{}).hint||'';ok(hint&&!/[{}]/.test(hint),id+' hint is plain text (the game shows it as is)');
  const spec=specs.get(id);
  const m=mat.materialize(spec,{});ok(m.success,id+' materializes '+(m.error?m.error.message:''));if(!m.success)return;
  const reg=REGISTRO_MISIONES.obtener(id);ok(reg&&reg.banco===b,id+' is in the Studio bank with its card');
  for(let s=1;s<=60;s++){
    const g=m.mission.generar(seeded(s),s);const content=m.mission.contenido(g);
    ok(Number.isInteger(g.expected)&&g.expected>0,id+' seed '+s+' answer is a positive integer: '+g.expected);
    ok(!/[{}]/.test(content.text+content.question),id+' seed '+s+' statement is complete');
    const sg=reg.generar(seeded(s),s);ok(sg.expected===g.expected||item.handlerId!=='crios.geometry.declarative-area',id+' Studio preview gives the same answer');
  }
});
// Varias listas: la bengala está en Matemática 9.º, Matemática 1.º EMS y Física 1.º EMS.
const bengala=B.get('bk-bengala-rescate').banco.ubicaciones.map(u=>u.materia+':'+u.tema+':'+u.nivel+u.grados.join(','));
eq(bengala,['matematica:funciones-cuadraticas:EBI9','matematica:funciones-cuadraticas:EMS1','fisica:movimiento:EMS1'],'bengala appears in three lists');
eq(B.temasDe('matematica').map(t=>t.id),['areas','funciones-cuadraticas','ecuaciones','fracciones'],'math topics');
// Cada tema tiene al menos una misión, y cada formato del banco se usa.
Object.keys(B.temas).forEach(mat=>B.temasDe(mat).forEach(t=>ok(items.some(m=>m.banco.ubicaciones.some(u=>u.materia===mat&&u.tema===t.id)),mat+' · '+t.id+' has missions')));
Object.keys(B.formatos).forEach(f=>ok(items.some(m=>m.banco.formato===f),'format '+f+' is used'));
// Una campaña con todo el lote pasa la validación de publicación de Studio.
const adapter=window.CRIOS_STUDIO_MISSION_SPEC_ADAPTER.createStudioMissionSpecAdapter({runtime,catalog:specs});
const pub=adapter.validateAndAdapt({misiones:items.map(m=>({id:m.missionId})),finalEvaluation:{responseType:'NUMERIC_WITH_PROCEDURE',rngPolicy:'SEEDED_SEQUENCE_V1',unit:'código',instruction:'Sumen los valores.',adjustments:[{name:'extra',operation:'add',values:[1,2]},{name:'menos',operation:'subtract',values:[1]}]}});
ok(pub.valid,'the whole batch publishes '+JSON.stringify(pub.issues));
eq(pub.manifest&&pub.manifest.missionCount,items.length,'manifest has every mission');
console.log((total-failed)+'/'+total+' passed');process.exit(failed?1:0);

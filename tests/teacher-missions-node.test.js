// Misiones que arma el docente (vacías o ajustadas del banco): validación, misión publicable y borrador de campaña.
const fs=require('fs'),path=require('path'),vm=require('vm');
const repo=process.argv[2]||path.resolve(__dirname,'..');
let total=0,failed=0;function ok(v,m){total++;if(!v){failed++;console.error('FAIL '+m)}}function eq(a,b,m){ok(JSON.stringify(a)===JSON.stringify(b),m+' expected='+JSON.stringify(b)+' actual='+JSON.stringify(a))}
global.window=global;
function load(f,extra){vm.runInThisContext(fs.readFileSync(path.join(repo,f),'utf8')+(extra||''),{filename:f});}
['js/runtime/missions/published-mission-spec.js','js/runtime/missions/safe-expression.js','js/runtime/missions/mission-handler-registry.js','js/runtime/missions/declarative-area-handler.js','js/runtime/missions/declarative-choice-handler.js','js/runtime/missions/penguin-colonies-handler.js',
 'js/runtime/minigames/base-games-logic.js','js/runtime/missions/base-games-handler.js','js/runtime/missions/mission-materializer.js','js/runtime/missions/mission-handlers-api.js','js/curriculum/anep-curriculum-catalog.js'].forEach(f=>load(f));
load('js/nucleo/registro-misiones.js','\n;window.REGISTRO_MISIONES=REGISTRO_MISIONES;');
load('js/datos/taxonomia.js');
['js/banco/banco-misiones.js','js/misiones/matematica/geometria/areas/modulos-base.js','js/studio/missions/base-module-spec-catalog.js','js/studio/missions/studio-mission-spec-adapter.js','js/servicios/campaign-validator.js','js/studio/missions/teacher-missions-model.js'].forEach(f=>load(f));
const T=window.CRIOS_TEACHER_MISSIONS,B=window.CRIOS_BANCO_MISIONES,runtime=window.CRIOS_RUNTIME_MISSION_HANDLERS,specs=window.CRIOS_STUDIO_BASE_MODULE_SPEC_CATALOG;
ok(T.referencias().length>10,'curriculum references are listed');
ok(T.contenidos('anep-ebi-biologia-t5-g8').some(c=>c.id==='biologia.ecosistemas.tramasTroficas'),'contents follow the reference subject (taxonomy is a global constant)');
// Vacías: no se pueden guardar sin datos, y dicen qué falta en castellano.
['ordenar','repartir','escoba'].forEach(f=>{
  const blank=T.vacia(f);const r=T.validar(blank);
  ok(!r.ok&&r.problemas.length>3,f+' blank mission is not saved');
  ok(r.problemas.every(p=>/^[A-ZÁÉÍÓÚ¿¡]/.test(p)),f+' problems are sentences');
  ok(r.problemas.some(p=>/título/.test(p))&&r.problemas.some(p=>/referencia/.test(p)),f+' asks for title and reference');
});
function fill(model){return Object.assign(model,{titulo:'Prueba del docente',referencia:'anep-ebi-biologia-t5-g8',contenido:'biologia.ecosistemas.biodiversidad',consigna:'Separá los animales.',pista:'Mirá si tienen plumas.'});}
const rep=fill(T.vacia('repartir'));
rep.juego.bins[0].label='Mamíferos';rep.juego.bins[0].rule='Tienen pelo.';rep.juego.bins[1].label='Aves';rep.juego.bins[1].rule='Tienen plumas.';
[['Foca','m1'],['Pingüino','m2'],['Ballena','m1'],['Petrel','m2']].forEach((x,i)=>Object.assign(rep.juego.items[i],{text:x[0],bin:x[1],why:'Por sus características.'}));
let built=T.armarMision(rep);ok(built.ok,'filled sort mission is saved '+JSON.stringify(built.problemas));
const mision=built.mision;
ok(/^docente-/.test(mision.id),'gets its own id');eq(mision.missionSpec.missionId,mision.id,'spec id matches');
eq(mision.tipoActividad,'minijuego-repartir','activity type');eq(mision.docente.modelo.titulo,'Prueba del docente','keeps the form model to edit later');
// Volver a editar conserva el id.
const again=T.desdeBorrador(mision);again.titulo='Otro título';const rebuilt=T.armarMision(again);ok(rebuilt.ok&&rebuilt.mision.id===mision.id&&rebuilt.mision.titulo==='Otro título','editing keeps the id');
// El borrador pasa el validador de campaña y la publicación con la misión del banco al lado.
const draft={id:'c1',nombre:'Campaña',escenario:'antartida',misiones:[JSON.parse(JSON.stringify(mision)),{id:'bk-escoba-del-1'}],finalEvaluation:null};
const v=window.CRIOS_CAMPAIGN_VALIDATOR.validarCampaignDraft({...draft,misiones:[draft.misiones[0]]},[{id:'antartida'}]);
ok(!v.errores.some(e=>/misión 1/.test(e)),'campaign validator accepts the teacher mission '+JSON.stringify(v.errores));
const adapter=window.CRIOS_STUDIO_MISSION_SPEC_ADAPTER.createStudioMissionSpecAdapter({runtime,catalog:specs});
const pub=adapter.validateAndAdapt({misiones:draft.misiones,finalEvaluation:{responseType:'NUMERIC_WITH_PROCEDURE',rngPolicy:'SEEDED_SEQUENCE_V1',unit:'código',instruction:'Sumen.',adjustments:[{name:'extra',operation:'add',values:[1,2]},{name:'menos',operation:'subtract',values:[1]}]}});
ok(pub.valid,'campaign with a teacher mission publishes '+JSON.stringify(pub.issues));
// Ajustar una misión del banco: copia propia, válida tal cual.
['bk-ordena-esclusa','bk-reparti-deposito','bk-escoba-compuestos','bk-escoba-trineo','bk-escoba-frena-trineo','bk-escoba-del-1'].forEach(id=>{
  const m=T.desdeBanco(B.get(id));ok(m&&m.origen===id&&/\(ajustada\)/.test(m.titulo),id+' adjust starts from the bank copy');
  const b=T.armarMision(m);ok(b.ok,id+' adjusted copy is valid as is '+JSON.stringify(b.problemas));
  if(b.ok)eq(b.mision.missionSpec.payload.game,B.get(id).payload.game,id+' adjusted copy keeps the same game');
});
ok(T.desdeBanco(B.get('bk-pinguinos-area-perimetro'))===null,'other formats cannot be adjusted here');
// La escoba armada desde cero, con iones: el texto de la carta sale del elemento y la carga.
const esc=fill(T.vacia('escoba'));esc.referencia='anep-ebi-quimica-t6-g9';esc.contenido='quimica.atomo.enlaces';
esc.juego=T.juegoVacio('escoba','ion');
esc.juego.rounds[0].hand={symbol:'Mg',value:2};esc.juego.rounds[0].table=[{symbol:'O',value:-2},{symbol:'Cl',value:-1},{symbol:'Na',value:1},{symbol:'Cl',value:-1}];
built=T.armarMision(esc);ok(built.ok,'ion escoba saved '+JSON.stringify(built.problemas));
if(built.ok){eq(built.mision.missionSpec.payload.game.rounds[0].hand.text,'Mg²⁺','ion card text');eq(built.mision.missionSpec.payload.game.goalText,'carga total 0','default goal text');}
const imposible=JSON.parse(JSON.stringify(esc));imposible.juego.rounds[0].table=[{symbol:'Na',value:1},{symbol:'K',value:1},{symbol:'Ca',value:2}];
ok(T.validar(imposible).problemas.some(p=>/ninguna combinación/.test(p)),'unwinnable hand is reported');

// El invernadero y Víveres: vacíos, ajustados y armados desde cero.
['bk-invernadero-sosa','bk-viveres-cumbre'].forEach(id=>{const b=T.armarMision(T.desdeBanco(B.get(id)));ok(b.ok,id+' adjusted copy is valid '+JSON.stringify(b.problemas));});
const inv=fill(T.vacia('invernadero'));inv.referencia='anep-ebi-matematica-t4-g5g6';inv.contenido='matematica.geometria.perimetros';
Object.assign(inv.juego.levels[0],{name:'Huerta',goal:'Armá 12 m² con 14 m de caño.'});
ok(T.armarMision(inv).ok,'blank greenhouse with one level saved '+JSON.stringify(T.validar(inv).problemas));
inv.juego.levels[0].stock=10;ok(T.validar(inv).problemas.some(p=>/no hay ninguna forma/.test(p)),'impossible greenhouse level reported');
const viv=fill(T.vacia('viveres'));viv.referencia='anep-ebi-matematica-t6-g9';viv.contenido='matematica.algebra.funcionesCuadraticas';
Object.assign(viv.juego.levels[0],{name:'Entrega',goal:'Llegá al refugio.'});ok(T.armarMision(viv).ok,'blank launcher saved');
// Ordená con pasos repetidos
const ord=fill(T.vacia('ordenar'));ord.juego.steps=[{text:'a',why:'x'},{text:'A',why:'y'},{text:'b',why:'z'}];
ok(T.validar(ord).problemas.some(p=>/repite/.test(p)),'repeated step reported');
console.log((failed?'FAIL':'PASS')+' teacher-missions '+(total-failed)+'/'+total);process.exit(failed?1:0);

// Misiones de los módulos nuevos: publicables, con respuesta entera, y en el banco de Studio.
const fs=require('fs'),path=require('path'),vm=require('vm');
const repo=process.argv[2]||path.resolve(__dirname,'..');
let total=0,failed=0;function ok(v,m){total++;if(!v){failed++;console.error('FAIL '+m)}}function eq(a,b,m){ok(JSON.stringify(a)===JSON.stringify(b),m+' expected='+JSON.stringify(b)+' actual='+JSON.stringify(a))}
global.window=global;
function load(f){vm.runInThisContext(fs.readFileSync(path.join(repo,f),'utf8'),{filename:f});}
['js/runtime/missions/published-mission-spec.js','js/runtime/missions/safe-expression.js','js/runtime/missions/mission-handler-registry.js','js/runtime/missions/declarative-area-handler.js','js/runtime/missions/mission-materializer.js','js/runtime/missions/mission-handlers-api.js',
 'js/curriculum/anep-curriculum-catalog.js','js/nucleo/registro-misiones.js','js/misiones/matematica/geometria/areas/centro-energia.js','js/misiones/matematica/geometria/areas/invernadero.js','js/misiones/matematica/geometria/areas/banco-hielo.js','js/misiones/matematica/geometria/areas/hangar-perforacion.js',
 'js/base/base-module-catalog.js','js/base/base-layout-model.js','js/base/base-module-missions.js','js/misiones/matematica/geometria/areas/modulos-base.js',
 'js/studio/missions/geometry-area-spec-catalog.js','js/studio/missions/base-module-spec-catalog.js','js/studio/base/studio-base-editor-model.js'].forEach(load);
const M=window.CRIOS_BASE_MODULE_MISSIONS,catalog=window.CRIOS_BASE_MODULE_CATALOG,specs=window.CRIOS_STUDIO_BASE_MODULE_SPEC_CATALOG,geo=window.CRIOS_STUDIO_GEOMETRY_AREA_SPEC_CATALOG,runtime=window.CRIOS_RUNTIME_MISSION_HANDLERS;
const ids=M.list().map(m=>m.missionId);
eq(ids.length,8,'eight new missions');
const covered=M.list().map(m=>m.moduleId).sort();
eq(covered,catalog.list().filter(m=>!m.legacyMissionId).map(m=>m.moduleId).sort(),'one mission for each module without content');
ids.forEach(id=>{ok(catalog.findByMissionId(id)&&catalog.findByMissionId(id).moduleId===M.get(id).moduleId,id+' maps to its module');});
ok(catalog.findByMissionId('energy').moduleId==='energia','original missions still map to their modules');
eq(specs.list().length,8,'spec catalog lists the new missions');
const both=specs.extend(geo);eq(both.list().length,12,'extended catalog has all twelve');eq(both.list().slice(0,4).map(s=>s.missionId),['energy','greenhouse','ice','hangar'],'original four first');
ok(both.get('ice').missionId==='ice'&&both.get('lab').missionId==='lab','extended get resolves both');
let threw=false;try{both.get('nope')}catch(e){threw=e.code==='MISSION_SPEC_NOT_FOUND'}ok(threw,'unknown mission rejected');
// Cada spec se materializa con todas las combinaciones de semilla y da respuesta entera
ids.forEach(id=>{
  const spec=specs.get(id);
  ok(runtime.has(spec.handlerId,spec.handlerVersion),id+' handler available');
  const reg=REGISTRO_MISIONES.obtener(id);ok(reg&&reg.titulo===spec.payload.metadata.title,id+' in the Studio bank');
  ok(reg.curriculum&&reg.curriculum.nivelCodigo!==undefined||reg.curriculum,id+' has a curriculum reference');
  let allInt=true,allPos=true,allMatch=true;
  for(let seed=1;seed<=60;seed++){
    let s=seed;const rnd=()=>{s=(s*1103515245+12345)%2147483648;return s/2147483648};
    const d=reg.generar(rnd,1);
    if(!Number.isInteger(d.expected))allInt=false;if(!(d.expected>0))allPos=false;
    const c=reg.contenido(d);if(/\{|\}/.test(c.text)||/\{|\}/.test(c.svg))allMatch=false;
    if(!d.required.every(n=>Number.isFinite(n)))allMatch=false;
  }
  ok(allInt,id+' answers are integers');ok(allPos,id+' answers are positive');ok(allMatch,id+' statements fully filled');
});
// La base por defecto pone cada misión nueva en su módulo
const E=window.CRIOS_STUDIO_BASE_EDITOR_MODEL;
const L=E.createDefaultLayout(['energy'].concat(ids),catalog);
eq(L.modules.length,9,'nine modules for nine missions');
ok(L.modules.every(m=>m.zones[0].exerciseIds.every(id=>catalog.findByMissionId(id).moduleId===m.moduleId)),'each mission in its own module');
ok((()=>{try{window.CRIOS_BASE_LAYOUT_MODEL.validateBaseLayout(L,['energy'].concat(ids));return true}catch(e){return false}})(),'default base valid');
const css=fs.readFileSync(path.join(repo,'css/crios.css'),'utf8');
M.list().forEach(m=>ok(css.includes('.'+m.payload.metadata.map.styleToken+'{'),m.missionId+' has a place on the map'));
console.log((failed?'FAIL':'PASS')+' base-module-missions '+(total-failed)+'/'+total);process.exit(failed?1:0);

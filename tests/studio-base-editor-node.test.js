// Editor de la base en Studio: siempre deja una base válida para la campaña.
const fs=require('fs'),path=require('path'),vm=require('vm');
const repo=process.argv[2]||path.resolve(__dirname,'..');
let total=0,failed=0;function ok(v,m){total++;if(!v){failed++;console.error('FAIL '+m)}}function eq(a,b,m){ok(JSON.stringify(a)===JSON.stringify(b),m+' expected='+JSON.stringify(b)+' actual='+JSON.stringify(a))}
const window={crypto:{randomUUID:()=>'00000000-0000-4000-8000-000000000001'}};const ctx={window,console,Object,Array,String,Number,Boolean,Math,JSON,RegExp,Error,Set,Map,Date};vm.createContext(ctx);
for(const f of ['js/base/base-layout-model.js','js/base/base-module-catalog.js','js/studio/base/studio-base-editor-model.js','js/studio/modelo/campaign-draft.js'])vm.runInContext(fs.readFileSync(path.join(repo,f),'utf8'),ctx);
const E=window.CRIOS_STUDIO_BASE_EDITOR_MODEL,catalog=window.CRIOS_BASE_MODULE_CATALOG,model=window.CRIOS_BASE_LAYOUT_MODEL,draft=window.CRIOS_CAMPAIGN_DRAFT;
const valid=(layout,ids)=>{try{model.validateBaseLayout(layout,ids);return true}catch(e){console.error(e.message);return false}};
const legacyIds=catalog.list().filter(m=>m.legacyMissionId).map(m=>m.legacyMissionId);
const ids=[legacyIds[0],'m-extra-1','m-extra-2'];
let L=E.createDefaultLayout(ids,catalog);
ok(valid(L,ids),'default layout valid');eq(L.modules.length,3,'one module per mission');
eq(L.modules[0].moduleId,catalog.findByLegacyMissionId(legacyIds[0]).moduleId,'original mission goes to its own module');
ok(L.modules.every(m=>catalog.get(m.moduleId)),'modules come from the catalog');
ok(E.createDefaultLayout([],catalog)===null,'no missions, no base');

// Mover a una zona nueva del mismo módulo: queda bloqueada detrás de la anterior
const first=L.modules[0];
L=E.placeMission(L,'m-extra-1',{newZoneIn:first.moduleId},catalog);
ok(valid(L,ids),'valid after new zone');eq(L.modules.length,2,'emptied module disappears');
eq(L.modules[0].zones.length,2,'module has two zones');eq(L.modules[0].zones[1].requires,[L.modules[0].zones[0].zoneId],'second zone opens after the first');
ok(L.modules[0].zones[1].title!==L.modules[0].zones[0].title,'zone titles differ');
// Abrir desde el inicio y volver a cerrar
L=E.editZone(L,L.modules[0].zones[1].zoneId,{open:true});eq(L.modules[0].zones[1].requires,[],'zone open from the start');
L=E.editZone(L,L.modules[0].zones[1].zoneId,{open:false});eq(L.modules[0].zones[1].requires.length,1,'zone closed again');
L=E.editZone(L,L.modules[0].zones[0].zoneId,{title:'  Paneles solares '});eq(L.modules[0].zones[0].title,'Paneles solares','zone renamed');
let threw=false;try{E.editZone(L,L.modules[0].zones[0].zoneId,{title:'  '})}catch(e){threw=true}ok(threw,'empty zone name rejected');
// Nuevo módulo
const unused=E.unusedCatalogModules(L,catalog);ok(unused.length===catalog.list().length-2,'unused modules listed');
L=E.placeMission(L,'m-extra-2',{newModule:unused[3].moduleId},catalog);ok(valid(L,ids),'valid after new module');ok(L.modules.some(m=>m.moduleId===unused[3].moduleId),'new module added');
threw=false;try{E.placeMission(L,'m-extra-2',{newModule:L.modules[0].moduleId},catalog)}catch(e){threw=true}ok(threw,'module already in the base rejected');
// Quitar la primera zona: la siguiente pasa a ser la inicial
const z0=L.modules[0].zones[0];
L=E.placeMission(L,z0.exerciseIds[0],{zoneId:L.modules[0].zones[1].zoneId},catalog);
ok(valid(L,ids),'valid after emptying the first zone');eq(L.modules[0].zones.length,1,'empty zone removed');eq(L.modules[0].zones[0].requires,[],'remaining zone is open');
// Orden de módulos
const before=L.modules.map(m=>m.moduleId);L=E.moveModule(L,before[1],-1);eq(L.modules.map(m=>m.moduleId),[before[1],before[0]].concat(before.slice(2)),'module moved up');
eq(E.locate(L,'m-extra-2').moduleId,unused[3].moduleId,'locate mission');
// Sincronizar con la campaña
let S=E.syncLayout(L,ids.concat(['m-new']));ok(valid(S,ids.concat(['m-new'])),'new mission placed automatically');eq(E.locate(S,'m-new').zoneId,S.modules[0].zones[0].zoneId,'new mission in the first zone');
S=E.syncLayout(S,['m-new']);ok(valid(S,['m-new']),'removed missions dropped');eq(S.modules.length,1,'only one module left');
ok(E.syncLayout(S,[])===null,'no missions left, no base');

// Borrador: guarda la base, la mantiene al agregar y quitar misiones
draft.nuevoBorrador();
['a1','a2','a3'].forEach(id=>draft.agregarMision({id}));
ok(draft.obtenerBaseLayout()===null,'new draft has no base');
let r=draft.establecerBaseLayout({schemaVersion:'1.0',modules:[]});ok(!r.ok,'invalid base rejected by the draft');
r=draft.establecerBaseLayout(E.createDefaultLayout(draft.obtenerMisiones(),catalog));ok(r.ok,'base saved in the draft');
draft.agregarMision({id:'a4'});ok(valid(draft.obtenerBaseLayout(),['a1','a2','a3','a4']),'adding a mission keeps the base valid');
draft.quitarMision('a1');ok(valid(draft.obtenerBaseLayout(),['a2','a3','a4']),'removing a mission keeps the base valid');
ok(draft.obtenerCampana().baseLayout,'base travels with the campaign (Mis campañas, publicar)');
['a2','a3','a4'].forEach(id=>draft.quitarMision(id));ok(draft.obtenerBaseLayout()===null,'removing every mission removes the base');
draft.agregarMision({id:'b1'});draft.establecerBaseLayout(E.createDefaultLayout(['b1'],catalog));r=draft.establecerBaseLayout(null);ok(r.ok&&!('baseLayout' in draft.obtenerCampana()),'base can be turned off');
const saved={id:'campaign-x',misiones:[{id:'c1'}],baseLayout:E.createDefaultLayout(['c1'],catalog)};ok(draft.cargarBorrador(saved).ok&&draft.obtenerBaseLayout(),'loading a saved campaign keeps its base');
console.log((failed?'FAIL':'PASS')+' studio-base-editor '+(total-failed)+'/'+total);process.exit(failed?1:0);

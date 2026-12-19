// Mapa del estudiante en grupos: solo su módulo, zonas que se desbloquean.
const fs=require('fs'),path=require('path'),vm=require('vm');
const repo=process.argv[2]||path.resolve(__dirname,'..');
let total=0,failed=0;function ok(v,m){total++;if(!v){failed++;console.error('FAIL '+m)}}function eq(a,b,m){ok(JSON.stringify(a)===JSON.stringify(b),m+' expected='+JSON.stringify(b)+' actual='+JSON.stringify(a))}
const window={};const ctx={window,console,Object,Array,String,Number,Boolean,Math,JSON,RegExp,Error,Set,Map,setTimeout};vm.createContext(ctx);
for(const f of ['js/base/base-layout-model.js','js/runtime/live-room/runtime-live-room-module-view.js'])vm.runInContext(fs.readFileSync(path.join(repo,f),'utf8'),ctx);
const V=window.CRIOS_RUNTIME_LIVE_ROOM_MODULE_VIEW,model=window.CRIOS_BASE_LAYOUT_MODEL;
const missionOrder=['m1','m2','m3','m4','m5'];
const baseLayout={schemaVersion:'1.0',modules:[
  {moduleId:'energia',title:'Centro de Energía',zones:[
    {zoneId:'energia.paneles',title:'Paneles',exerciseIds:['m1','m2'],requires:[]},
    {zoneId:'energia.baterias',title:'Baterías',exerciseIds:['m3'],requires:['energia.paneles']}]},
  {moduleId:'cocina',title:'Cocina',zones:[{zoneId:'cocina.despensa',title:'Despensa',exerciseIds:['m4','m5'],requires:[]}]}]};
const layout=V.resolveLayout(model,{missionOrder,baseLayout});
ok(layout&&layout.modules.length===2,'layout from the campaign tree');
ok(V.resolveLayout(model,{missionOrder,baseLayout:{schemaVersion:'1.0',modules:[]}})===null,'invalid tree gives no layout');
const legacy=V.resolveLayout(model,{missionOrder:['energy','greenhouse'],baseLayout:null,titles:{energy:'Energía'}});
eq(legacy.modules.map(m=>m.moduleId),['energy','greenhouse'],'legacy campaign: one module per mission');eq(legacy.modules[0].title,'Energía','legacy titles');

ok(V.computeView(model,layout,null,[])===null,'no group: map unchanged');
ok(V.computeView(model,layout,{groupId:'grupo-1',moduleId:''},[])===null,'group without module: map unchanged');
ok(V.computeView(model,layout,{groupId:'grupo-1',moduleId:'taller'},[])===null,'module not in this campaign: map unchanged');

let v=V.computeView(model,layout,{groupId:'grupo-1',label:'Grupo 1',moduleId:'energia',completedIds:[]},[]);
eq(v.missions,{m1:'OPEN',m2:'OPEN',m3:'LOCKED',m4:'HIDDEN',m5:'HIDDEN'},'only own module, second zone locked');
eq(v.zones.map(z=>z.status),['OPEN','LOCKED'],'zones');eq(v.moduleTitle,'Centro de Energía','module title');ok(!v.completed,'not completed');
v=V.computeView(model,layout,{groupId:'grupo-1',moduleId:'energia',completedIds:['m1']},[]);
eq(v.missions.m1,'COMPLETED','teammate solved counts');eq(v.missions.m3,'LOCKED','still locked');
v=V.computeView(model,layout,{groupId:'grupo-1',moduleId:'energia',completedIds:['m1']},['m2']);
eq(v.missions.m3,'OPEN','own local solve unlocks before the server answers');
v=V.computeView(model,layout,{groupId:'grupo-1',moduleId:'energia',completedIds:['m1','m2','m3']},[]);
ok(v.completed,'module completed');eq(v.zones.map(z=>z.status),['COMPLETED','COMPLETED'],'all zones done');
v=V.computeView(model,layout,{groupId:'grupo-2',moduleId:'cocina',completedIds:['m1']},[]);
eq(v.missions,{m1:'HIDDEN',m2:'HIDDEN',m3:'HIDDEN',m4:'OPEN',m5:'OPEN'},'other group sees only its module');
const src=fs.readFileSync(path.join(repo,'js/crios.js'),'utf8');
ok(src.includes("identity.recordSolved(missionId)"),'game reports solved missions to the group');
ok(src.includes('window.CRIOS_RUNTIME_BASE_SOURCE='),'game publishes the base source');
console.log((failed?'FAIL':'PASS')+' runtime-live-room-module-view '+(total-failed)+'/'+total);process.exit(failed?1:0);

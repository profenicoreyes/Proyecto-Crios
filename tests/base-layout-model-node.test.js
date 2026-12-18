const fs=require('fs'),path=require('path'),vm=require('vm');
const repo=process.argv[2]||path.resolve(__dirname,'..');
const context={window:{},console,Object,Array,String,Number,Boolean,Math,JSON,RegExp,Error,Set,Map};
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(repo,'js/base/base-layout-model.js'),'utf8'),context);
vm.runInContext(fs.readFileSync(path.join(repo,'js/base/base-module-catalog.js'),'utf8'),context);
const model=context.window.CRIOS_BASE_LAYOUT_MODEL;
const catalog=context.window.CRIOS_BASE_MODULE_CATALOG;
let total=0,failed=0;
function ok(value,message){total++;if(!value){failed++;console.error('FAIL '+message)}}
function eq(actual,expected,message){ok(JSON.stringify(actual)===JSON.stringify(expected),message+' expected='+JSON.stringify(expected)+' actual='+JSON.stringify(actual))}
function throws(fn,text,message){let error=null;try{fn()}catch(caught){error=caught}ok(Boolean(error)&&String(error.message).includes(text),message+(error?' got='+error.message:' (no error)'))}

const greenhouse={moduleId:'invernadero',title:'Invernadero',zones:[
  {zoneId:'vivero',title:'Vivero',exerciseIds:['g1','g2'],requires:[]},
  {zoneId:'estanque',title:'Estanque',exerciseIds:['g3'],requires:['vivero']},
  {zoneId:'semillas',title:'Depósito de semillas',exerciseIds:['g4','g5'],requires:['vivero']},
  {zoneId:'cierre',title:'Cierre',exerciseIds:['g6'],requires:['estanque','semillas']}
]};
const energy={moduleId:'energia',title:'Centro de Energía',zones:[{zoneId:'paneles',title:'Paneles',exerciseIds:['e1'],requires:[]}]};
const layoutInput={schemaVersion:'1.0',modules:[greenhouse,energy]};
const order=['g1','g2','g3','g4','g5','g6','e1'];

const layout=model.createBaseLayout(layoutInput,order);
ok(Object.isFrozen(layout)&&Object.isFrozen(layout.modules[0].zones[0].exerciseIds),'layout deeply frozen');
ok(layoutInput.modules!==layout.modules,'layout is a copy of the input');
eq(model.flattenExerciseOrder(layout),order,'flat order follows module, zone, exercise');

// Validation
throws(()=>model.createBaseLayout({schemaVersion:'2.0',modules:[energy]}),'schemaVersion','unsupported schema rejected');
throws(()=>model.createBaseLayout({schemaVersion:'1.0',modules:[]}),'al menos un módulo','empty layout rejected');
throws(()=>model.createBaseLayout({schemaVersion:'1.0',modules:[energy],extra:1}),'forma no permitida','extra layout keys rejected');
throws(()=>model.createBaseLayout({schemaVersion:'1.0',modules:[energy,energy]}),'moduleId duplicado','duplicate module rejected');
throws(()=>model.createBaseLayout({schemaVersion:'1.0',modules:[{moduleId:'m',title:'M',zones:[]}]}),'al menos una zona','module without zones rejected');
throws(()=>model.createBaseLayout({schemaVersion:'1.0',modules:[{moduleId:'m',title:'M',zones:[{zoneId:'z',title:'Z',exerciseIds:[],requires:[]}]}]}),'al menos un ejercicio','zone without exercises rejected');
throws(()=>model.createBaseLayout({schemaVersion:'1.0',modules:[{moduleId:'m',title:'M',zones:[{zoneId:'z',title:'Z',exerciseIds:['a'],requires:[]},{zoneId:'y',title:'Y',exerciseIds:['a'],requires:[]}]}]}),'más de una zona','exercise in two zones rejected');
throws(()=>model.createBaseLayout({schemaVersion:'1.0',modules:[energy,{moduleId:'m',title:'M',zones:[{zoneId:'paneles',title:'Z',exerciseIds:['b'],requires:[]}]}]}),'zoneId duplicado','zone ids unique across modules');
throws(()=>model.createBaseLayout({schemaVersion:'1.0',modules:[{moduleId:'m',title:'M',zones:[{zoneId:'z',title:'Z',exerciseIds:['a'],requires:['z']}]}]}),'sí misma','self requirement rejected');
throws(()=>model.createBaseLayout({schemaVersion:'1.0',modules:[energy,{moduleId:'m',title:'M',zones:[{zoneId:'z',title:'Z',exerciseIds:['a'],requires:['paneles']}]}]}),'otro módulo','cross-module requirement rejected');
throws(()=>model.createBaseLayout({schemaVersion:'1.0',modules:[{moduleId:'m',title:'M',zones:[{zoneId:'s',title:'S',exerciseIds:['c'],requires:[]},{zoneId:'z',title:'Z',exerciseIds:['a'],requires:['y']},{zoneId:'y',title:'Y',exerciseIds:['b'],requires:['z']}]}]}),'ciclo','cycle rejected');
throws(()=>model.createBaseLayout({schemaVersion:'1.0',modules:[{moduleId:'m',title:'M',zones:[{zoneId:'z',title:'Z',exerciseIds:['a'],requires:['y']},{zoneId:'y',title:'Y',exerciseIds:['b'],requires:['z']}]}]}),'ciclo','cycle without start rejected');
throws(()=>model.createBaseLayout({schemaVersion:'1.0',modules:[{moduleId:'m',title:'M',zones:[{zoneId:'z',title:'Z',exerciseIds:['a'],requires:['z2']}]}]}),'inexistente','unknown requirement rejected');
throws(()=>model.createBaseLayout({schemaVersion:'1.0',modules:[{moduleId:'bad id',title:'M',zones:[{zoneId:'z',title:'Z',exerciseIds:['a'],requires:[]}]}]}),'ID válido','invalid id rejected');
throws(()=>model.createBaseLayout({schemaVersion:'1.0',modules:[{moduleId:'m',title:' ',zones:[{zoneId:'z',title:'Z',exerciseIds:['a'],requires:[]}]}]}),'título','empty title rejected');
throws(()=>model.createBaseLayout(layoutInput,['g1','g2','g3','g4','g5','g6']),'no está publicado','unpublished exercise rejected');
throws(()=>model.createBaseLayout(layoutInput,order.concat(['x'])),'ninguna zona','published mission outside every zone rejected');

// Progress and unlocking
const start=model.computeModuleProgress(layout,'invernadero',[]);
eq(start.zones.map(z=>z.status),['OPEN','LOCKED','LOCKED','LOCKED'],'only the initial zone is open at the start');
eq(start.openExerciseIds,['g1','g2'],'open exercises are those of open zones');
ok(start.completed===false,'module not completed at start');
const half=model.computeModuleProgress(layout,'invernadero',['g1']);
eq(half.zones[0],{zoneId:'vivero',status:'OPEN',solvedCount:1,exerciseCount:2},'zone stays open until every exercise is solved');
const branch=model.computeModuleProgress(layout,'invernadero',['g1','g2']);
eq(branch.zones.map(z=>z.status),['COMPLETED','OPEN','OPEN','LOCKED'],'completing a zone opens both branches');
eq(branch.openExerciseIds,['g3','g4','g5'],'both branches can be worked in parallel');
const join=model.computeModuleProgress(layout,'invernadero',['g1','g2','g3']);
eq(join.zones.map(z=>z.status),['COMPLETED','COMPLETED','OPEN','LOCKED'],'a zone with two requirements waits for both');
const done=model.computeModuleProgress(layout,'invernadero',['g1','g2','g3','g4','g5','g6']);
ok(done.completed===true&&done.openExerciseIds.length===0,'module completes when every zone completes');
const early=model.computeModuleProgress(layout,'invernadero',['g6']);
eq(early.zones.map(z=>z.status),['OPEN','LOCKED','LOCKED','LOCKED'],'a solved exercise in a locked zone does not unlock it');
ok(model.isExerciseAvailable(layout,'invernadero','g1',[])===true,'exercise in open zone is available');
ok(model.isExerciseAvailable(layout,'invernadero','g3',[])===false,'exercise in locked zone is unavailable');
ok(model.isExerciseAvailable(layout,'invernadero','e1',[])===false,'exercise of another module is unavailable');
throws(()=>model.computeModuleProgress(layout,'nada',[]),'inexistente','unknown module rejected');

// Compatibility with campaigns published before layouts
const legacy=model.createLegacyBaseLayout(['energy','greenhouse'],{energy:'Centro de Energia'});
eq(legacy.modules.map(m=>[m.moduleId,m.title,m.zones.length,m.zones[0].exerciseIds]),[['energy','Centro de Energia',1,['energy']],['greenhouse','greenhouse',1,['greenhouse']]],'legacy: one module with one zone per mission');
const legacyContent={runtimeExecutionManifest:{missionOrder:['energy','ice']},missionSpecs:[{missionId:'energy',payload:{metadata:{title:'Centro de Energia'}}},{missionId:'ice',payload:{metadata:{title:'Banco de Hielo'}}}]};
eq(model.resolveBaseLayout(legacyContent).modules.map(m=>m.title),['Centro de Energia','Banco de Hielo'],'old publication resolves to a legacy layout');
const newContent={runtimeExecutionManifest:{missionOrder:order},missionSpecs:[],baseLayout:layoutInput};
eq(model.resolveBaseLayout(newContent).modules.map(m=>m.moduleId),['invernadero','energia'],'publication with baseLayout uses it');
throws(()=>model.resolveBaseLayout({runtimeExecutionManifest:{missionOrder:['g1']},baseLayout:layoutInput}),'no está publicado','published baseLayout must match missionOrder');

// Module catalog
ok(catalog.list().length===12,'catalog has 12 modules');
eq(catalog.list().slice(0,4).map(m=>m.legacyMissionId),['energy','greenhouse','ice','hangar'],'the first four modules map to the original missions');
ok(new Set(catalog.list().map(m=>m.moduleId)).size===12,'catalog module ids are unique');
ok(catalog.list().every(m=>m.suggestedZones.length>=3),'every module suggests zones');
ok(catalog.findByLegacyMissionId('ice').moduleId==='banco-hielo','legacy mission maps to its module');
ok(catalog.findByLegacyMissionId('nada')===null,'unknown legacy mission maps to nothing');
throws(()=>catalog.get('nada'),'desconocido','unknown catalog module rejected');
ok(Object.isFrozen(catalog.list()[0].suggestedZones[0]),'catalog is deeply frozen');

console.log((failed?'FAIL':'PASS')+' base-layout-model '+(total-failed)+'/'+total);
process.exit(failed?1:0);

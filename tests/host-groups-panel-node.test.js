// Panel de grupos de la consola: armado al azar y a mano, módulos, guardado y clases.
const fs=require('fs'),path=require('path'),vm=require('vm');
const repo=process.argv[2]||path.resolve(__dirname,'..');
let total=0,failed=0;function ok(v,m){total++;if(!v){failed++;console.error('FAIL '+m)}}function eq(a,b,m){ok(JSON.stringify(a)===JSON.stringify(b),m+' expected='+JSON.stringify(b)+' actual='+JSON.stringify(a))}
const window={};const ctx={window,console,Date,Object,Array,String,Number,Boolean,Math,JSON,RegExp,Error,Promise,Set,Map,setTimeout,clearTimeout};vm.createContext(ctx);
for(const f of ['js/base/base-layout-model.js','js/base/base-module-catalog.js','js/base/class-grouping-model.js','js/host/host-groups-panel.js'])vm.runInContext(fs.readFileSync(path.join(repo,f),'utf8'),ctx);
const P=window.CRIOS_HOST_GROUPS_PANEL,grouping=window.CRIOS_CLASS_GROUPING_MODEL,catalog=window.CRIOS_BASE_MODULE_CATALOG;
function seeded(seed){let s=seed;return()=>{s=(s*1103515245+12345)%2147483648;return s/2147483648}}
function roster(ids){return {participants:[{participantId:'host-1',role:'host',connected:true}].concat(ids.map(id=>({participantId:id,role:'player',connected:true})))}}
function fakeGroups(){
  const server={revision:0,groups:[],names:{},classNames:[]};const calls=[];
  return {server,calls,client:{
    getGroups:async()=>{calls.push('get');return {success:true,data:{groups:{revision:server.revision,groups:JSON.parse(JSON.stringify(server.groups))},names:server.names,classNames:server.classNames}}},
    setGroups:async(groups,rev)=>{calls.push('set');if(rev!==server.revision)return {success:false,error:{code:'GROUPS_REVISION_CONFLICT',message:'c'}};server.revision++;server.groups=JSON.parse(JSON.stringify(groups));return {success:true,data:{groups:{revision:server.revision,groups}}}},
    setClassList:async(names)=>{calls.push('class:'+names.length);server.classNames=names.slice();return {success:true,data:{classNames:names.slice()}}}
  }};
}
function fakeTeacher(){
  const items={};let t=0;const calls=[];
  return {items,calls,api:{
    list:async kind=>Object.values(items).filter(i=>i.kind===kind).map(i=>({itemId:i.itemId,title:i.title,updatedAt:i.updatedAt})),
    get:async(kind,id)=>JSON.parse(JSON.stringify(items[id])),
    save:async(kind,item)=>{calls.push(item);const id=item.itemId||'class-'+(++t);if(items[id]&&item.expectedUpdatedAt&&items[id].updatedAt!==item.expectedUpdatedAt){const e=new Error('c');e.code='CONFLICT';throw e}
      items[id]={kind,itemId:id,title:item.title,data:JSON.parse(JSON.stringify(item.data)),updatedAt:'u'+(++t)};return {kind,itemId:id,title:item.title,updatedAt:items[id].updatedAt}}
  }};
}
(async()=>{
  ok(P&&typeof P.createController==='function','panel exposed');
  let threw=false;try{P.createController({})}catch(e){threw=true}ok(threw,'requires dependencies');

  const g=fakeGroups();const teacher=fakeTeacher();let renders=0;
  const c=P.createController({groupsClient:g.client,grouping,catalog,teacherData:teacher.api,roomId:'room-1',random:seeded(7),onChange:()=>renders++});
  const ids=['a','b','c','d','e','f','g'];
  c.setRoster(roster(ids));
  eq(c.getState().players.length,7,'host excluded from players');
  const before=renders;c.setRoster(roster(ids));eq(renders,before,'same roster does not re-render');
  g.server.names={a:'Ana',b:'Beto',c:'Caro',d:'Dani',e:'Eli',f:'Fede',g:'Gabi'};
  await c.refresh();eq(c.getState().names.a,'Ana','names loaded');eq(c.nameOf('b'),'Beto','nameOf');

  let s=c.formRandom(3);
  eq(s.groups.map(x=>x.participantIds.length).sort(),[3,4],'7 students in groups of 3 -> sizes differ by at most one');
  ok(s.dirty,'random groups are unsaved');eq(c.unassigned(),[],'nobody left out');
  s=c.formRandom(1);eq(s.groups.length,7,'individual mode: one group per student');
  s=c.formRandom(3);

  // Sin módulos no se guarda nada raro; sorteo
  s=c.drawModules();
  const mods=s.groups.map(x=>x.moduleId);ok(mods.every(Boolean)&&new Set(mods).size===mods.length,'each group gets a different module');
  s=await c.save();ok(!s.dirty&&s.revision===1,'groups saved');eq(g.server.groups.length,2,'server has the groups');

  // Llega alguien tarde
  c.setRoster(roster(ids.concat(['h'])));eq(c.unassigned(),['h'],'late joiner detected');
  s=c.placeLateJoiners();eq(c.unassigned(),[],'late joiner placed');
  eq(s.groups.map(x=>x.participantIds.length).sort(),[4,4],'late joiner goes to the smallest group');
  ok(s.groups.every(x=>x.moduleId),'placing a late joiner keeps the modules');

  // Mover a mano y grupo vacío
  s=c.addGroup();eq(s.groups.length,3,'group added');
  s=await c.save();ok(s.error.includes('sin estudiantes'),'empty groups block saving');
  s=c.move('h','grupo-3');eq(s.groups[2].participantIds,['h'],'student moved by hand');
  ok(!s.groups[0].participantIds.includes('h')&&!s.groups[1].participantIds.includes('h'),'moved student left the old group');
  s=c.removeGroup('grupo-3');eq(c.unassigned(),['h'],'removing a group leaves its students without group');

  // Armado manual
  s=c.startManual(3);eq(s.groups.length,3,'manual: empty groups');eq(c.unassigned().length,8,'manual: everyone to place');

  // Demasiados grupos para los módulos
  const many=Array.from({length:14},(_,i)=>'p'+i);c.setRoster(roster(many));c.formRandom(1);
  s=c.drawModules();ok(s.error.includes('12 módulos')&&s.error.includes('2 o más'),'too many groups explains the minimum size: '+s.error);
  c.setRoster(roster(ids.concat(['h'])));

  // Conflicto de revisión
  c.formRandom(4);g.server.revision=5;
  s=await c.save();ok(s.error.includes('otra pestaña')&&s.revision===5&&!s.dirty,'conflict reloads the saved groups');

  // Clases
  s=await c.saveClass('');ok(s.error.includes('nombre'),'class needs a title');
  c.formRandom(4);
  s=await c.saveClass('3.º B');
  ok(!s.error,'class saved '+s.error);eq(s.classes.length,1,'class listed');
  const saved=teacher.items[s.currentClass.itemId];
  eq(saved.data.students.length,7,'students with names join the class list');
  eq(saved.data.teams.length,2,'teams saved by name');ok(saved.data.teams.flat().includes('Ana'),'teams use names');
  eq(g.server.classNames.length,7,'class list sent to the room');

  // Historial: al guardar grupos con módulos se anota una vez por sala
  c.drawModules();s=await c.save();
  let hist=teacher.items[s.currentClass.itemId].data.history;eq(hist.length,1,'history recorded');eq(hist[0].roomId,'room-1','history keyed by room');
  c.drawModules();s=await c.save();hist=teacher.items[s.currentClass.itemId].data.history;eq(hist.length,1,'second save in the same room replaces the entry');
  const counts=P.playCountsOf(P.normalizeClassData({history:[{roomId:'r1',modules:['energia','cocina']},{roomId:'r2',modules:['energia']}]}));
  eq(counts,{energia:2,cocina:1},'play counts from history');

  // Otra sala: abrir la clase y recuperar equipos
  const g2=fakeGroups();const c2=P.createController({groupsClient:g2.client,grouping,catalog,teacherData:teacher.api,roomId:'room-2',random:seeded(3)});
  await c2.loadClasses();eq(c2.getState().classes.length,1,'classes listed in a new room');
  s=await c2.selectClass(c2.getState().classes[0].itemId);
  ok(s.currentClass&&s.currentClass.title==='3.º B','class opened');eq(g2.server.classNames.length,7,'opening a class shares the list with the room');
  g2.server.names={x1:'ana',x2:'Beto',x3:'Caro',x4:'Zoe'};await c2.refresh();
  c2.setRoster(roster(['x1','x2','x3','x4']));
  s=c2.useSavedTeams();
  ok(!s.error,'saved teams used '+s.error);
  eq(c2.unassigned(),[],'new students are placed too');
  const teamOf=id=>s.groups.findIndex(gr=>gr.participantIds.includes(id));
  const firstTeam=teacher.items[s.currentClass.itemId].data.teams.map(t=>t.map(n=>n.toLowerCase()));
  const sameTeam=(a,b)=>firstTeam.some(t=>t.includes(a)&&t.includes(b));
  ok((teamOf('x1')===teamOf('x2'))===sameTeam('ana','beto'),'saved teams are matched by name, ignoring case');
  s=await c2.selectClass('');eq(g2.server.classNames,[],'no class clears the list');

  // Conflicto al guardar clase
  const t2=fakeTeacher();const c3=P.createController({groupsClient:fakeGroups().client,grouping,catalog,teacherData:t2.api,roomId:'room-3'});
  c3.setRoster(roster(['a']));await c3.saveClass('X');const id3=c3.getState().currentClass.itemId;t2.items[id3].updatedAt='other';
  s=await c3.saveClass('X');ok(s.error.includes('otra pestaña'),'class conflict explained');

  // Sin sesión
  const c4=P.createController({groupsClient:fakeGroups().client,grouping,catalog,roomId:'r'});
  s=await c4.saveClass('Y');ok(s.error.includes('Iniciá sesión'),'saving class needs sign-in');
  s=c4.useSavedTeams();ok(s.error.length>0,'no saved teams without class');

  // Campaña con árbol: se sortean sus módulos y se mide el avance de cada grupo
  {
    const layoutModel=window.CRIOS_BASE_LAYOUT_MODEL;
    const baseLayout={schemaVersion:'1.0',modules:[
      {moduleId:'energia',title:'Centro de Energía',zones:[{zoneId:'energia.z1',title:'Paneles',exerciseIds:['e1','e2'],requires:[]},{zoneId:'energia.z2',title:'Baterías',exerciseIds:['e3'],requires:['energia.z1']}]},
      {moduleId:'cocina',title:'Cocina',zones:[{zoneId:'cocina.z1',title:'Despensa',exerciseIds:['c1'],requires:[]}]}
    ]};
    const g5=fakeGroups();g5.server.progress={};
    const orig=g5.client.getGroups;g5.client.getGroups=async()=>{const r=await orig();r.data.progress=JSON.parse(JSON.stringify(g5.server.progress));return r};
    const t5=fakeTeacher();
    const c5=P.createController({groupsClient:g5.client,grouping,catalog,teacherData:t5.api,roomId:'room-5',room:{campaignId:'camp',publicationId:'pub',campaignName:'Base Sur'},baseLayout,layoutModel,random:seeded(5)});
    g5.server.names={a:'Ana',b:'Beto',c:'Caro',d:'Dani'};await c5.refresh();
    c5.setRoster(roster(['a','b','c','d']));c5.formRandom(1);
    s=c5.drawModules();ok(s.error.includes('esta campaña tiene 2 módulos')&&s.error.includes('Studio'),'too many groups for the campaign modules: '+s.error);
    c5.formRandom(2);s=c5.drawModules();
    ok(s.groups.every(gr=>['energia','cocina'].includes(gr.moduleId)),'modules come from the campaign tree');
    eq(c5.moduleTitle('energia'),'Centro de Energía','module title from the tree');
    s=await c5.save();
    const ge=s.groups.find(gr=>gr.moduleId==='energia'),gc=s.groups.find(gr=>gr.moduleId==='cocina');
    let pr=c5.groupProgress(ge);eq([pr.solved,pr.total,pr.completed],[0,3,false],'energy starts 0 of 3');
    g5.server.progress[ge.groupId]={moduleId:'energia',completedIds:['e1','e2']};
    g5.server.progress[gc.groupId]={moduleId:'cocina',completedIds:['c1']};
    await c5.refresh();
    pr=c5.groupProgress(ge);eq([pr.solved,pr.total,pr.completed],[2,3,false],'energy 2 of 3');eq(pr.zones.map(z=>z.status),['COMPLETED','OPEN'],'second zone unlocked');
    ok(c5.groupProgress(gc).completed,'kitchen done');ok(!c5.baseCompleted(),'base not complete yet');eq(Object.keys(t5.items).length,0,'no results saved yet');
    g5.server.progress[ge.groupId]={moduleId:'cocina-old',completedIds:['e1','e2','e3']};
    await c5.refresh();eq(c5.groupProgress(ge).solved,0,'progress of another module does not count');
    g5.server.progress[ge.groupId]={moduleId:'energia',completedIds:['e1','e2','e3']};
    await c5.refresh();
    ok(c5.baseCompleted(),'base complete when every group finished');
    const game=t5.items['game-room-5'];
    ok(game&&game.data.baseCompleted,'results saved automatically when the base is complete');
    eq(game.data.groups.length,2,'results have every group');ok(game.data.groups.every(gr=>gr.completed&&gr.members.length),'results with members and completion');
    ok(game.title.startsWith('Base Sur'),'results titled with the campaign');
    ok(c5.getState().message.includes('Base completa'),'teacher told the base is complete');
    await c5.refresh();eq(t5.calls.filter(i=>i.itemId==='game-room-5').length,1,'automatic save happens once');
    s=await c5.saveResults();ok(!s.error,'manual save again '+s.error);eq(Object.keys(t5.items).filter(k=>k.startsWith('game-')).length,1,'same game item updated, not duplicated');
    const c6=P.createController({groupsClient:fakeGroups().client,grouping,catalog,roomId:'r6'});
    s=await c6.saveResults();ok(s.error.includes('Iniciá sesión'),'results need sign-in');
  }

  console.log((failed?'FAIL':'PASS')+' host-groups-panel '+(total-failed)+'/'+total);process.exit(failed?1:0);
})().catch(e=>{console.error(e);process.exit(1)});

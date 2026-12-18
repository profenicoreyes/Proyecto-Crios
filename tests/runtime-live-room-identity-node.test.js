// Estudiante en la sala: elegir o escribir su nombre y ver su grupo y módulo.
const fs=require('fs'),path=require('path'),vm=require('vm');
const repo=process.argv[2]||path.resolve(__dirname,'..');
let total=0,failed=0;function ok(v,m){total++;if(!v){failed++;console.error('FAIL '+m)}}function eq(a,b,m){ok(JSON.stringify(a)===JSON.stringify(b),m+' expected='+JSON.stringify(b)+' actual='+JSON.stringify(a))}
const window={};const ctx={window,console,Date,Object,Array,String,Number,Boolean,Math,JSON,RegExp,Error,Promise,setTimeout,clearTimeout};vm.createContext(ctx);
for(const f of ['js/base/base-module-catalog.js','js/runtime/live-room/runtime-live-room-identity.js'])vm.runInContext(fs.readFileSync(path.join(repo,f),'utf8'),ctx);
const api=window.CRIOS_RUNTIME_LIVE_ROOM_IDENTITY;
(async()=>{
  ok(api&&typeof api.createIdentityController==='function','api exposed');
  const server={names:{other:'Beto'},classNames:['Ana','beto','Caro'],groups:{revision:0,groups:[]}};let failSet=false;const sent=[];
  const groupsClient={
    getGroups:async()=>({success:true,data:JSON.parse(JSON.stringify(server))}),
    setPlayerName:async n=>{sent.push(n);if(failSet)return {success:false,error:{code:'X',message:'x'}};server.names.me=n;return {success:true,data:{displayName:n}}}
  };
  let stored='Ana Vieja';const nameStore={get:()=>stored,set:v=>{stored=v}};
  const states=[];
  const c=api.createIdentityController({groupsClient,participantId:'me',catalog:window.CRIOS_BASE_MODULE_CATALOG,nameStore,onChange:s=>states.push(s)});
  eq(c.getState().suggestedName,'Ana Vieja','remembers the last name typed on this phone');
  let s=await c.refresh();
  eq(s.status,'NEEDS_NAME','asks for a name first');
  eq(s.availableNames,['Ana','Caro'],'names already taken by others are hidden, ignoring case');
  s=await c.submitName('  ');ok(s.error.length>0,'empty name rejected');eq(sent.length,0,'nothing sent for empty name');
  s=await c.submitName('<b>');ok(s.error.length>0,'markup rejected');
  failSet=true;s=await c.submitName('Ana');ok(s.error.includes('No se pudo'),'server failure explained');eq(s.status,'NEEDS_NAME','still asks for name');
  failSet=false;s=await c.submitName('Ana');
  eq(s.status,'READY','ready after name');eq(s.name,'Ana','name set');eq(stored,'Ana','name remembered');
  ok(s.group===null,'no group yet');
  server.groups={revision:1,groups:[{groupId:'grupo-2',moduleId:'invernadero',participantIds:['other','me']},{groupId:'grupo-1',moduleId:'',participantIds:['x']}]};
  s=await c.refresh();
  eq(s.group.label,'Grupo 2','group label');eq(s.group.moduleTitle,'Invernadero','module title from catalog');eq(s.group.members,['Beto'],'group mates by name');
  server.groups={revision:2,groups:[{groupId:'grupo-3',moduleId:'',participantIds:['me']}]};
  s=await c.refresh();eq(s.group.moduleTitle,'','group without module yet');
  s=c.changeName();eq(s.status,'NEEDS_NAME','student can change their name');
  s=await c.refresh();eq(s.status,'NEEDS_NAME','a refresh does not close the name card while changing it');
  s=await c.submitName('Ana María');eq(s.status,'READY','new name saved');eq(s.name,'Ana María','renamed');
  const before=states.length;await c.refresh();await c.refresh();ok(states.length-before<=1,'no re-render without changes');
  // Ejercicios resueltos: cuentan para el grupo; antes de tener grupo quedan en espera
  {
    const srv={names:{me:'Ana'},classNames:[],groups:{revision:0,groups:[]},progress:{}};const reported=[];let failReport=false;
    const gc={getGroups:async()=>({success:true,data:JSON.parse(JSON.stringify(srv))}),setPlayerName:async()=>({success:true}),
      reportProgress:async id=>{reported.push(id);if(failReport)return {success:false,error:{code:'TRANSPORT_FAILED'}};const g=srv.groups.groups[0];const e=srv.progress[g.groupId]||(srv.progress[g.groupId]={moduleId:g.moduleId,completedIds:[]});if(!e.completedIds.includes(id))e.completedIds.push(id);return {success:true,data:e}}};
    const pc=api.createIdentityController({groupsClient:gc,participantId:'me',nameStore:{get:()=>'',set:()=>{}}});
    await pc.refresh();
    ok(pc.recordSolved('energy'),'solved recorded');eq(reported.length,0,'nothing sent without group');eq(pc.pendingCount(),1,'kept pending');
    srv.groups={revision:1,groups:[{groupId:'grupo-1',moduleId:'energia',participantIds:['me']}]};
    await pc.refresh();await new Promise(r=>setTimeout(r,20));
    eq(reported,['energy'],'pending sent once the group exists');eq(pc.pendingCount(),0,'pending cleared');
    let st=pc.getState();eq(st.group.completedIds,['energy'],'group progress visible to the student');
    failReport=true;pc.recordSolved('greenhouse');await new Promise(r=>setTimeout(r,20));
    eq(pc.pendingCount(),1,'failed report stays pending');
    failReport=false;await pc.refresh();await new Promise(r=>setTimeout(r,20));
    eq(pc.pendingCount(),0,'retried on next refresh');eq(pc.getState().group.completedIds,['energy','greenhouse'],'both count');
    ok(!pc.recordSolved(''),'empty id ignored');
  }
  let threw=false;try{api.createIdentityController({groupsClient})}catch(e){threw=true}ok(threw,'participant required');
  // Lectura que falla no rompe el estado
  const bad=api.createIdentityController({groupsClient:{getGroups:async()=>({success:false,error:{code:'T',message:'t'}})},participantId:'me',nameStore});
  s=await bad.refresh();eq(s.status,'LOADING','failed read keeps waiting');
  console.log((failed?'FAIL':'PASS')+' runtime-live-room-identity '+(total-failed)+'/'+total);process.exit(failed?1:0);
})().catch(e=>{console.error(e);process.exit(1)});

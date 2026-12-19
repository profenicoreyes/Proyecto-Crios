// Cliente de grupos de la sala: envelope, credencial, reintentos y cableado desde el cliente LiveRoom.
const fs=require('fs'),path=require('path'),vm=require('vm');
const repo=process.argv[2]||path.resolve(__dirname,'..');
let total=0,failed=0;function ok(v,m){total++;if(!v){failed++;console.error('FAIL '+m)}}function eq(a,b,m){ok(JSON.stringify(a)===JSON.stringify(b),m+' expected='+JSON.stringify(b)+' actual='+JSON.stringify(a))}
function load(files,extra){const window={...(extra||{})};const ctx={window,console,Date,Object,Array,String,Number,Boolean,Math,JSON,RegExp,Error,Promise,AbortController,setTimeout,clearTimeout,encodeURIComponent};vm.createContext(ctx);for(const f of files)vm.runInContext(fs.readFileSync(path.join(repo,f),'utf8'),ctx);return window}
const token='t'.repeat(64);
const store={get:(r,p)=>r==='room-1'&&(p==='host-1'||p==='player-1')?token:'',set:()=>true,remove:()=>true};
function reply(req,data,error){return {ok:true,status:200,text:async()=>JSON.stringify({protocolVersion:'1.0',operation:req.operation,requestId:req.requestId,success:!error,data:error?null:data,error:error||null})}}
(async()=>{
  const w=load(['js/live-room/remote/live-room-groups-client.js']);
  const api=w.CRIOS_REMOTE_LIVE_ROOM_GROUPS_CLIENT;
  ok(api&&typeof api.createClient==='function','api exposed');
  eq(api.operations.SET_GROUPS,'setLiveRoomGroups','operation names');
  let threw=false;try{api.createClient({})}catch(e){threw=true}ok(threw,'missing options throw');

  const sent=[];let failNext=0;
  const fetchImpl=async(_u,init)=>{const env=JSON.parse(init.body);const req=env.liveRoomRequest;sent.push({init,req});
    if(failNext>0){failNext--;throw new Error('offline')}
    if(req.operation==='getLiveRoomGroups')return reply(req,{groups:{revision:2,groups:[{groupId:'grupo-1',moduleId:'energia',participantIds:['player-1']}],updatedAt:'x'},names:{'player-1':'Ana'}});
    if(req.operation==='setLiveRoomGroups'&&req.payload.expectedRevision!==2)return reply(req,null,{code:'GROUPS_REVISION_CONFLICT',message:'conflict',retryable:false});
    return reply(req,{ok:true});};
  const sleeps=[];let n=0;
  const c=api.createClient({endpoint:'https://x/exec',fetchImpl,credentialStore:store,roomId:'room-1',participantId:'player-1',sleep:async ms=>{sleeps.push(ms)},requestIdFactory:op=>'rq-'+op+'-'+(++n)});

  let r=await c.setPlayerName('  Ana \n  Pérez  ');
  ok(r.success,'set name success');
  eq(sent[0].req.payload.displayName,'Ana Pérez','name normalized');
  eq(sent[0].req.payload.capabilityToken,token,'capability sent');
  eq(Object.keys(JSON.parse(sent[0].init.body)),['liveRoomRequest'],'liveRoom envelope');
  eq(sent[0].init.headers['Content-Type'],'text/plain;charset=utf-8','simple request content type');
  eq(sent[0].init.method,'POST','post');
  ok(!JSON.stringify(r).includes(token),'result has no secret');

  sent.length=0;r=await c.setClassList(['Ana','Beto']);
  ok(r.success,'set class list');eq(sent[0].req.operation,'setLiveRoomClassList','class list operation');eq(sent[0].req.payload.names,['Ana','Beto'],'class names sent');
  sent.length=0;r=await c.reportProgress(' energy ');
  ok(r.success,'report progress');eq(sent[0].req.operation,'reportLiveRoomGroupProgress','progress operation');eq(sent[0].req.payload.itemId,'energy','item trimmed');
  r=await c.getGroups();
  ok(r.success,'get groups');eq(r.data.names['player-1'],'Ana','names returned');eq(r.data.groups.revision,2,'revision returned');

  r=await c.setGroups([{groupId:'grupo-1',moduleId:'',participantIds:['player-1']}],1);
  ok(!r.success&&r.error.code==='GROUPS_REVISION_CONFLICT','conflict propagated');eq(sleeps.length,0,'non-retryable not retried');

  sent.length=0;failNext=2;
  r=await c.setGroups([],2);
  ok(r.success,'retry recovers');eq(sent.length,3,'three attempts');
  eq(sent[0].req.requestId,sent[2].req.requestId,'retries reuse requestId');eq(sleeps,[1000,2000],'backoff delays');

  sent.length=0;sleeps.length=0;failNext=5;
  r=await c.getGroups();
  ok(!r.success&&r.error.code==='TRANSPORT_FAILED','read does not retry');eq(sent.length,1,'single read attempt');failNext=0;

  const noCred=api.createClient({endpoint:'https://x/exec',fetchImpl,credentialStore:store,roomId:'room-9',participantId:'player-1'});
  sent.length=0;r=await noCred.getGroups();
  ok(!r.success&&r.error.code==='CAPABILITY_STORAGE_UNAVAILABLE','no credential fails closed');eq(sent.length,0,'no network without credential');

  const bad=api.createClient({endpoint:'https://x/exec',fetchImpl:async(_u,init)=>{const req=JSON.parse(init.body).liveRoomRequest;return {text:async()=>JSON.stringify({requestId:'other',operation:req.operation,success:true})}},credentialStore:store,roomId:'room-1',participantId:'player-1'});
  r=await bad.getGroups();ok(!r.success&&r.error.code==='RESPONSE_INVALID','mismatched response rejected');

  // Cableado desde el cliente LiveRoom.
  const w2=load(['js/live-room/remote/live-room-contract.js','js/live-room/remote/live-room-groups-client.js','js/live-room/remote/live-room-client.js'],{sessionStorage:null,localStorage:null});
  const parent=w2.CRIOS_REMOTE_LIVE_ROOM_CLIENT.createClient({contract:w2.CRIOS_REMOTE_LIVE_ROOM_CONTRACT,endpoint:'https://y/exec',fetchImpl,credentialStore:store,timeoutMs:1234});
  const gc=parent.createGroupsClient({roomId:'room-1',participantId:'host-1'});
  ok(gc&&typeof gc.setGroups==='function','parent creates groups client');
  sent.length=0;await gc.getGroups();eq(sent[0].req.payload.participantId,'host-1','context participant used');
  ok(parent.createGroupsClient({roomId:'',participantId:'host-1'})===null,'invalid context returns null');
  const w3=load(['js/live-room/remote/live-room-contract.js','js/live-room/remote/live-room-client.js'],{sessionStorage:null,localStorage:null});
  const parent3=w3.CRIOS_REMOTE_LIVE_ROOM_CLIENT.createClient({contract:w3.CRIOS_REMOTE_LIVE_ROOM_CONTRACT,endpoint:'https://y/exec',fetchImpl,credentialStore:store});
  ok(parent3.createGroupsClient({roomId:'room-1',participantId:'host-1'})===null,'missing module fails closed');

  console.log((failed?'FAIL':'PASS')+' live-room-groups-client '+(total-failed)+'/'+total);process.exit(failed?1:0);
})().catch(e=>{console.error(e);process.exit(1)});

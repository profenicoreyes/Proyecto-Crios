'use strict';

const fs=require('fs'),path=require('path'),vm=require('vm'),crypto=require('crypto');

function displayValue(value){
  if(value==null)return '';
  if(value instanceof Date)return value.toISOString();
  const text=String(value);
  return text.startsWith("'")?text.slice(1):text;
}

class MockFinder{
  constructor(range,text){this.range=range;this.text=String(text);this.entire=false}
  matchEntireCell(value){this.entire=value;return this}
  findNext(){
    for(let row=0;row<this.range.numRows;row+=1){
      for(let column=0;column<this.range.numCols;column+=1){
        const realRow=this.range.row-1+row,realColumn=this.range.col-1+column;
        const value=displayValue(this.range.sheet.getCell(realRow,realColumn));
        if(this.entire?value===this.text:value.includes(this.text))return{getRow:()=>realRow+1,getColumn:()=>realColumn+1};
      }
    }
    return null;
  }
}

class MockRange{
  constructor(sheet,row,column,numRows=1,numCols=1){Object.assign(this,{sheet,row,col:column,numRows,numCols})}
  getDisplayValues(){
    const output=[];
    for(let row=0;row<this.numRows;row+=1){
      const values=[];
      for(let column=0;column<this.numCols;column+=1)values.push(displayValue(this.sheet.getCell(this.row-1+row,this.col-1+column)));
      output.push(values);
    }
    return output;
  }
  getDisplayValue(){return this.getDisplayValues()[0][0]}
  getValue(){return this.sheet.getCell(this.row-1,this.col-1)??''}
  setValues(values){
    if(values.length!==this.numRows)throw new Error('row mismatch');
    for(let row=0;row<this.numRows;row+=1){
      if(values[row].length!==this.numCols)throw new Error('column mismatch');
      for(let column=0;column<this.numCols;column+=1)this.sheet.setCell(this.row-1+row,this.col-1+column,values[row][column]);
    }
    return this;
  }
  setFontWeight(){return this}
  createTextFinder(text){return new MockFinder(this,text)}
}

class MockSheet{
  constructor(name){this.name=name;this.rows=[];this.frozen=0}
  getName(){return this.name}
  getCell(row,column){return(this.rows[row]||[])[column]}
  setCell(row,column,value){
    while(this.rows.length<=row)this.rows.push([]);
    while(this.rows[row].length<=column)this.rows[row].push('');
    this.rows[row][column]=value;
  }
  getLastRow(){
    let last=0;
    for(let row=0;row<this.rows.length;row+=1)if(this.rows[row].some(value=>value!==''&&value!=null))last=row+1;
    return last;
  }
  getRange(row,column,numRows=1,numCols=1){return new MockRange(this,row,column,numRows,numCols)}
  setFrozenRows(value){this.frozen=value}
  appendRow(values){const row=this.getLastRow();values.forEach((value,column)=>this.setCell(row,column,value))}
}

class MockBook{
  constructor(){this.sheets=new Map()}
  getSheetByName(name){return this.sheets.get(name)||null}
  insertSheet(name){const sheet=new MockSheet(name);this.sheets.set(name,sheet);return sheet}
}

function publication(campaignId,publicationId,missionOrder,missionSpecs){
  return{publication:{campaignId,publicationId,content:{runtimeExecutionManifest:{missionOrder:missionOrder.slice()},missionSpecs:(missionSpecs||missionOrder.map(missionId=>({missionId})))}}};
}

const repo=path.resolve(process.argv[2]||path.join(__dirname,'..'));
const book=new MockBook();
let now='2026-08-18T12:00:00.000Z',uuid=0,lockHeld=0,lockWaits=0,lockReleases=0;
const order=['energy','greenhouse','ice','hangar'];
const publications=new Map([
  ['pub-1',publication('campaign-1','pub-1',order)],
  ['pub-bad',publication('campaign-bad','pub-bad',['energy'],[{missionId:'other'}])],
  ['pub-formula',publication('=campaign','pub-formula',['=mission'])]
]);

global.SpreadsheetApp={getActiveSpreadsheet:()=>book};
global.LockService={getScriptLock:()=>({waitLock(){lockHeld+=1;lockWaits+=1},releaseLock(){lockHeld-=1;lockReleases+=1}})};
global.Utilities={
  DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},
  computeDigest(_algorithm,text){return Array.from(crypto.createHash('sha256').update(String(text),'utf8').digest()).map(value=>value>127?value-256:value)},
  getUuid(){uuid+=1;return`20000000-0000-4000-8000-${String(uuid).padStart(12,'0')}`}
};
global.ContentService={MimeType:{JSON:'json'},createTextOutput:text=>({text,setMimeType(){return this}})};
global.leerPublicacionVerificadaRemota=(_book,publicationId)=>publications.get(publicationId)||null;
global.esEnvelopePostPublicacionRemota=()=>false;
global.window=global;

for(const file of[
  'backend/google-apps-script/LiveRoomBackend.gs',
  'backend/google-apps-script/LiveRoomGameStateBackend.gs',
  'backend/google-apps-script/Code.gs'
])vm.runInThisContext(fs.readFileSync(path.join(repo,file),'utf8'),{filename:file});
global.ahoraIsoLiveRoomRemota=()=>now;

let total=0,failed=0;
function check(value,message){total+=1;if(!value){failed+=1;console.error('FAIL='+message)}}
function equal(actual,expected,message){check(JSON.stringify(actual)===JSON.stringify(expected),message+' actual='+JSON.stringify(actual)+' expected='+JSON.stringify(expected))}
function request(operation,requestId,payload){return{protocolVersion:'1.0',operation,requestId,payload}}
function token(seed){return`${seed}-`.padEnd(40,'x')}
function call(value){return procesarSolicitudLiveRoomRemota(value)}

equal(CRIOS_LIVE_ROOM_GAME_STATE_OPERATIONS,{GET:'getLiveRoomGameState',COMPLETE_MISSION:'completeLiveRoomMission'},'game-state operation set exact');
equal(CRIOS_LIVE_ROOM_GAME_STATE_HEADERS,['ROOM_ID','CAMPAIGN_ID','PUBLICATION_ID','SCHEMA_VERSION','REVISION','COMPLETED_MISSION_IDS_JSON','UPDATED_AT'],'state sheet headers exact');
equal(CRIOS_LIVE_ROOM_GAME_STATE_SCHEMA_VERSION,'1.0','state schema exact');
check(!Object.values(CRIOS_LIVE_ROOM_GAME_STATE_OPERATIONS).includes('putLiveRoomGameState'),'generic state replacement absent');
check(!Object.values(CRIOS_LIVE_ROOM_GAME_STATE_OPERATIONS).includes('resetLiveRoomProgress'),'progress reset absent');

const hostToken=token('host'),playerOneToken=token('player-one'),playerTwoToken=token('player-two');
const createRequest=request('createLiveRoom','create-1',{campaignId:'campaign-1',publicationId:'pub-1',participantId:'host-1',capabilityToken:hostToken});
let response=call(createRequest);
check(response.success,'room created through existing operation');
const roomId=response.data.room.roomId;

now='2026-08-18T12:01:00.000Z';
response=call(request('joinLiveRoom','join-1',{roomId,participantId:'player-1',capabilityToken:playerOneToken}));
check(response.success,'first player joined');
now='2026-08-18T12:02:00.000Z';
response=call(request('joinLiveRoom','join-2',{roomId,participantId:'player-2',capabilityToken:playerTwoToken}));
check(response.success,'second player joined');
const roomBeforeState={...leerLiveRoomRemota(book,roomId).room};
const playerOneBeforeState={...leerPresenciaLiveRoomRemota(book,roomId,'player-1').presence};
const requestSheet=book.getSheetByName('CRIOS_SALA_SOLICITUDES');
const requestsBeforeGet=requestSheet.getLastRow();

now='2026-08-18T12:02:30.000Z';
const hostGet=request('getLiveRoomGameState','state-get-host',{roomId,participantId:'host-1',capabilityToken:hostToken});
response=call(hostGet);
check(response.success,'host can read initial game state');
equal(response.data.gameState,{schemaVersion:'1.0',roomId,campaignId:'campaign-1',publicationId:'pub-1',revision:0,completedMissionIds:[],updatedAt:'2026-08-18T12:00:00.000Z'},'missing state row derives canonical revision zero');
equal(Object.keys(response.data),['gameState'],'get response contains only state');
check(!book.getSheetByName('CRIOS_SALA_ESTADO'),'state read does not create physical row');
equal(requestSheet.getLastRow(),requestsBeforeGet,'state read creates no idempotency record');
equal(leerLiveRoomRemota(book,roomId).room,roomBeforeState,'state read does not extend room activity');
equal(leerPresenciaLiveRoomRemota(book,roomId,'player-1').presence,playerOneBeforeState,'state read does not touch presence');
check(!JSON.stringify(response).includes(hostToken),'state read response omits capability');

response=call(request('getLiveRoomGameState','state-get-player',{roomId,participantId:'player-1',capabilityToken:playerOneToken}));
check(response.success&&response.data.gameState.revision===0,'player can read game state');
response=call(request('getLiveRoomGameState','state-get-wrong-cap',{roomId,participantId:'player-1',capabilityToken:token('wrong')}));
equal(response.error.code,'CAPABILITY_INVALID','state read requires matching capability');
response=call(request('getLiveRoomGameState','state-get-missing',{roomId,participantId:'missing',capabilityToken:token('missing')}));
equal(response.error.code,'PARTICIPANT_UNAVAILABLE','state read requires registered participant');
response=call(request('getLiveRoomGameState','state-get-public',{roomId}));
equal(response.error.code,'INVALID_REQUEST','room id alone cannot read state');
response=call(request('getLiveRoomGameState','state-get-extra',{roomId,participantId:'host-1',capabilityToken:hostToken,extra:true}));
equal(response.error.code,'INVALID_REQUEST','state get payload rejects extras');

response=JSON.parse(doPost({postData:{contents:JSON.stringify({liveRoomRequest:hostGet})}}).text);
check(response.success&&response.data.gameState.roomId===roomId,'Code.gs routes state operation through existing LiveRoom envelope');

now='2026-08-18T12:03:00.000Z';
response=call(request('completeLiveRoomMission','state-host-complete',{roomId,participantId:'host-1',capabilityToken:hostToken,missionId:'energy'}));
equal(response.error.code,'PLAYER_REQUIRED','host cannot complete mission');
check(!book.getSheetByName('CRIOS_SALA_ESTADO'),'rejected host command creates no state row');
response=call(request('completeLiveRoomMission','state-invalid-mission',{roomId,participantId:'player-1',capabilityToken:playerOneToken,missionId:'unknown'}));
equal(response.error.code,'MISSION_UNAVAILABLE','mission outside immutable publication rejected');
check(!book.getSheetByName('CRIOS_SALA_ESTADO'),'invalid mission creates no state row');
response=call(request('completeLiveRoomMission','state-cas-rejected',{roomId,participantId:'player-1',capabilityToken:playerOneToken,missionId:'energy',expectedRevision:0}));
equal(response.error.code,'INVALID_REQUEST','compare-and-swap field rejected');
response=call(request('completeLiveRoomMission','state-answer-rejected',{roomId,participantId:'player-1',capabilityToken:playerOneToken,missionId:'energy',answer:'42'}));
equal(response.error.code,'INVALID_REQUEST','answer data rejected');

now='2026-08-18T12:04:00.000Z';
const energyRequest=request('completeLiveRoomMission','state-energy',{roomId,participantId:'player-1',capabilityToken:playerOneToken,missionId:'energy'});
const requestsBeforeEnergy=requestSheet.getLastRow();
response=call(energyRequest);
check(response.success&&response.data.changed===true,'first completion changes shared state');
equal(response.data.gameState.completedMissionIds,['energy'],'first completion recorded');
equal(response.data.gameState.revision,1,'first completion increments revision once');
equal(response.data.gameState.updatedAt,now,'completion timestamp uses server clock');
equal(Object.keys(response.data).sort(),['changed','gameState'],'completion response shape exact');
check(!Object.prototype.hasOwnProperty.call(response.data.gameState,'participantId'),'state does not attribute completion to participant');
check(!JSON.stringify(response).includes(playerOneToken),'completion response omits capability');
equal(requestSheet.getLastRow(),requestsBeforeEnergy+1,'successful completion stores idempotency response');
equal(leerLiveRoomRemota(book,roomId).room,roomBeforeState,'completion does not extend room activity');
equal(leerPresenciaLiveRoomRemota(book,roomId,'player-1').presence,playerOneBeforeState,'completion does not touch presence');

const stateSheet=book.getSheetByName('CRIOS_SALA_ESTADO');
check(Boolean(stateSheet),'first changed completion creates separate state sheet');
equal(stateSheet.getRange(1,1,1,CRIOS_LIVE_ROOM_GAME_STATE_HEADERS.length).getDisplayValues()[0],CRIOS_LIVE_ROOM_GAME_STATE_HEADERS,'physical state headers exact');
equal(stateSheet.getLastRow(),2,'one state row stored for room');
check(!stateSheet.rows.flat().join('|').includes(playerOneToken),'state storage contains no capability plaintext');
equal(leerEstadoJuegoLiveRoomRemota(book,leerLiveRoomRemota(book,roomId).room,order).gameState,response.data.gameState,'stored state roundtrips canonically');

now='2026-08-18T12:05:00.000Z';
const duplicateRequest=request('completeLiveRoomMission','state-energy-duplicate',{roomId,participantId:'player-1',capabilityToken:playerOneToken,missionId:'energy'});
const requestsBeforeDuplicate=requestSheet.getLastRow();
response=call(duplicateRequest);
check(response.success&&response.data.changed===false,'new duplicate request is successful no-op');
equal(response.data.gameState.revision,1,'duplicate does not increment revision');
equal(response.data.gameState.updatedAt,'2026-08-18T12:04:00.000Z','duplicate does not change updatedAt');
equal(stateSheet.getLastRow(),2,'duplicate creates no additional state row');
equal(requestSheet.getLastRow(),requestsBeforeDuplicate+1,'successful no-op remains idempotently recorded');

now='2026-08-18T12:05:30.000Z';
const requestsBeforeReplay=requestSheet.getLastRow();
response=call(energyRequest);
check(response.success&&response.data.changed===true,'exact replay returns original completion response');
equal(response.data.gameState.updatedAt,'2026-08-18T12:04:00.000Z','replay preserves original response timestamp');
equal(requestSheet.getLastRow(),requestsBeforeReplay,'replay creates no request row');
response=call(request('completeLiveRoomMission','state-energy',{roomId,participantId:'player-1',capabilityToken:token('wrong-replay'),missionId:'energy'}));
equal(response.error.code,'CAPABILITY_INVALID','exact replay requires the current participant capability');
response=call(request('completeLiveRoomMission','state-energy',{roomId,participantId:'player-1',capabilityToken:playerOneToken,missionId:'greenhouse'}));
equal(response.error.code,'REQUEST_CONFLICT','request id reuse with different mission rejected');
response=call(request('completeLiveRoomMission','create-1',{roomId,participantId:'player-1',capabilityToken:playerOneToken,missionId:'greenhouse'}));
equal(response.error.code,'REQUEST_CONFLICT','state command conflicts with lifecycle request id reuse');

now='2026-08-18T12:03:30.000Z';
response=call(request('completeLiveRoomMission','state-greenhouse',{roomId,participantId:'player-2',capabilityToken:playerTwoToken,missionId:'greenhouse'}));
equal(response.data.gameState.completedMissionIds,['energy','greenhouse'],'second player completion unions with first');
equal(response.data.gameState.updatedAt,'2026-08-18T12:04:00.000Z','new revision cannot regress authoritative updatedAt when server time moves backwards');
equal(response.data.gameState.revision,2,'concurrent-style second command advances revision');
now='2026-08-18T12:07:00.000Z';
response=call(request('completeLiveRoomMission','state-hangar',{roomId,participantId:'player-2',capabilityToken:playerTwoToken,missionId:'hangar'}));
equal(response.data.gameState.completedMissionIds,['energy','greenhouse','hangar'],'out-of-order arrival accepted');
now='2026-08-18T12:08:00.000Z';
response=call(request('completeLiveRoomMission','state-ice',{roomId,participantId:'player-1',capabilityToken:playerOneToken,missionId:'ice'}));
equal(response.data.gameState.completedMissionIds,order,'stored completions follow publication order');
equal(response.data.gameState.revision,4,'revision equals unique completion count');
equal(stateSheet.getLastRow(),2,'all updates reuse one room state row');

now='2026-08-18T12:12:00.000Z';
response=call(request('getLiveRoomGameState','state-exact-boundary',{roomId,participantId:'host-1',capabilityToken:hostToken}));
check(response.success&&response.data.gameState.revision===4,'state remains readable at exact room expiry boundary');
equal(leerLiveRoomRemota(book,roomId).room.lastActivityAt,'2026-08-18T12:02:00.000Z','boundary state read still does not touch liveness');
now='2026-08-18T12:12:00.001Z';
response=call(request('getLiveRoomGameState','state-after-expiry',{roomId,participantId:'host-1',capabilityToken:hostToken}));
equal(response.error.code,'ROOM_EXPIRED','state read rejects expired room');
response=call(request('completeLiveRoomMission','state-write-after-expiry',{roomId,participantId:'player-1',capabilityToken:playerOneToken,missionId:'energy'}));
equal(response.error.code,'ROOM_EXPIRED','state command rejects expired room');
response=call(energyRequest);
equal(response.error.code,'ROOM_EXPIRED','exact completion replay cannot bypass room expiry');
equal(leerLiveRoomRemota(book,roomId).room.status,'expired','state access persists logical room expiry');

now='2026-08-18T13:00:00.000Z';
response=call(request('createLiveRoom','create-corruption',{campaignId:'campaign-1',publicationId:'pub-1',participantId:'host-corruption',capabilityToken:token('host-corruption')}));
const corruptionRoom=response.data.room.roomId;
now='2026-08-18T13:01:00.000Z';
response=call(request('joinLiveRoom','join-corruption',{roomId:corruptionRoom,participantId:'player-corruption',capabilityToken:token('player-corruption')}));
check(response.success,'corruption fixture player joined');
now='2026-08-18T13:02:00.000Z';
response=call(request('completeLiveRoomMission','complete-corruption',{roomId:corruptionRoom,participantId:'player-corruption',capabilityToken:token('player-corruption'),missionId:'energy'}));
check(response.success,'corruption fixture state created');
const corruptionRow=buscarFilaEstadoJuegoLiveRoomRemota(stateSheet,corruptionRoom);
stateSheet.setCell(corruptionRow-1,4,99);
response=call(request('getLiveRoomGameState','get-corruption',{roomId:corruptionRoom,participantId:'host-corruption',capabilityToken:token('host-corruption')}));
equal(response.error.code,'SERVER_ERROR','corrupt revision fails closed');
equal(response.error.retryable,true,'corrupt storage reports server failure');
equal(displayValue(stateSheet.getCell(corruptionRow-1,4)),'99','corrupt state is not silently overwritten');
stateSheet.setCell(corruptionRow-1,4,1);
stateSheet.rows.push(stateSheet.rows[corruptionRow-1].slice());
response=call(request('getLiveRoomGameState','get-duplicate-row',{roomId:corruptionRoom,participantId:'host-corruption',capabilityToken:token('host-corruption')}));
equal(response.error.code,'SERVER_ERROR','duplicate room state rows fail closed');
stateSheet.rows.pop();

publications.delete('pub-1');
response=call(request('getLiveRoomGameState','get-publication-missing',{roomId:corruptionRoom,participantId:'host-corruption',capabilityToken:token('host-corruption')}));
equal(response.error.code,'PUBLICATION_UNAVAILABLE','missing immutable publication blocks state access');
publications.set('pub-1',publication('campaign-1','pub-1',order));

now='2026-08-18T14:00:00.000Z';
response=call(request('createLiveRoom','create-bad-publication',{campaignId:'campaign-bad',publicationId:'pub-bad',participantId:'host-bad',capabilityToken:token('host-bad')}));
const badPublicationRoom=response.data.room.roomId;
response=call(request('getLiveRoomGameState','get-bad-publication',{roomId:badPublicationRoom,participantId:'host-bad',capabilityToken:token('host-bad')}));
equal(response.error.code,'PUBLICATION_UNAVAILABLE','manifest/spec mission mismatch blocks state access');

now='2026-08-18T15:00:00.000Z';
response=call(request('createLiveRoom','create-formula-state',{campaignId:'=campaign',publicationId:'pub-formula',participantId:'host-formula-state',capabilityToken:token('host-formula-state')}));
const formulaRoom=response.data.room.roomId;
now='2026-08-18T15:01:00.000Z';
response=call(request('joinLiveRoom','join-formula-state',{roomId:formulaRoom,participantId:'player-formula-state',capabilityToken:token('player-formula-state')}));
now='2026-08-18T15:02:00.000Z';
response=call(request('completeLiveRoomMission','complete-formula-state',{roomId:formulaRoom,participantId:'player-formula-state',capabilityToken:token('player-formula-state'),missionId:'=mission'}));
check(response.success,'formula-leading mission id completes safely');
equal(response.data.gameState.completedMissionIds,['=mission'],'formula-leading mission id roundtrips');
const formulaStateRow=buscarFilaEstadoJuegoLiveRoomRemota(stateSheet,formulaRoom);
equal(displayValue(stateSheet.getCell(formulaStateRow-1,1)),'=campaign','formula-leading campaign stored as text');
equal(displayValue(stateSheet.getCell(formulaStateRow-1,5)),'["=mission"]','mission JSON stored without formula execution');

vm.runInThisContext(fs.readFileSync(path.join(repo,'js/live-room/remote/live-room-game-state-contract.js'),'utf8'),{filename:'live-room-game-state-contract.js'});
const wireContract=global.CRIOS_REMOTE_LIVE_ROOM_GAME_STATE_CONTRACT;
const wireGet=wireContract.createGetLiveRoomGameStateRequest({roomId:formulaRoom,participantId:'host-formula-state',capabilityToken:token('host-formula-state')},'wire-get');
response=call(wireGet);
check(wireContract.validateResponse(response,wireGet).valid,'backend get response satisfies browser wire contract');
const wireComplete=wireContract.createCompleteLiveRoomMissionRequest({roomId:formulaRoom,participantId:'player-formula-state',capabilityToken:token('player-formula-state'),missionId:'=mission'},'wire-complete');
response=call(wireComplete);
check(response.data.changed===false&&wireContract.validateResponse(response,wireComplete).valid,'backend idempotent completion satisfies browser wire contract');
check(!requestSheet.rows.flat().join('|').includes(playerOneToken),'request storage contains no capability plaintext');

{
  const originalLockService=global.LockService;
  const requestRowsBefore=requestSheet.getLastRow();
  let busyReleases=0;
  global.LockService={getScriptLock:()=>({waitLock(){throw new Error('Lock timeout: another process was holding the lock for too long.')},releaseLock(){busyReleases+=1}})};
  const lockFreeState=call(request('getLiveRoomGameState','busy-lock-free-get',{roomId,participantId:'host-1',capabilityToken:hostToken}));
  check(!(lockFreeState&&lockFreeState.error&&lockFreeState.error.message===CRIOS_LIVE_ROOM_BUSY_MESSAGE),'state read is served while the lock is unavailable');
  for(const[operation,payload]of[
    ['completeLiveRoomMission',{roomId,participantId:'player-1',capabilityToken:playerOneToken,missionId:'energy'}]
  ]){
    let busy=null,thrown=null;
    try{busy=call(request(operation,'busy-'+operation,payload))}catch(error){thrown=error}
    check(thrown===null,operation+' lock timeout does not escape as an uncaught exception');
    equal(busy&&busy.success,false,operation+' lock timeout is a failure response');
    equal(busy&&busy.error&&busy.error.code,'SERVER_ERROR',operation+' lock timeout uses a contract error code');
    equal(busy&&busy.error&&busy.error.retryable,true,operation+' lock timeout is retryable');
    equal(busy&&busy.error&&busy.error.message,CRIOS_LIVE_ROOM_BUSY_MESSAGE,operation+' lock timeout reports busy');
  }
  equal(busyReleases,0,'unacquired state lock is never released');
  equal(requestSheet.getLastRow(),requestRowsBefore,'lock timeout writes no request rows');
  global.LockService=originalLockService;
}
check(lockHeld===0,'all state locks released');

// Verified mission order is cached per immutable publication, and state reads skip the lock.
{
  const store=new Map();
  let reads=0;
  const originalCache=global.CacheService,originalReader=global.leerPublicacionVerificadaRemota;
  global.CacheService={getScriptCache:()=>({get:key=>store.has(key)?store.get(key):null,put:(key,value)=>{store.set(key,value)}})};
  global.leerPublicacionVerificadaRemota=(book,publicationId)=>{reads+=1;return originalReader(book,publicationId)};
  now='2026-08-20T10:00:00.000Z';
  let created=call(request('createLiveRoom','cache-create',{campaignId:'campaign-1',publicationId:'pub-1',participantId:'host-cache',capabilityToken:token('host-cache')}));
  check(created.success,'cache room created');
  const cacheRoom=created.data.room.roomId;
  const readsAfterCreate=reads,waitsBefore=lockWaits;
  const first=call(request('getLiveRoomGameState','cache-get-1',{roomId:cacheRoom,participantId:'host-cache',capabilityToken:token('host-cache')}));
  const second=call(request('getLiveRoomGameState','cache-get-2',{roomId:cacheRoom,participantId:'host-cache',capabilityToken:token('host-cache')}));
  check(first.success&&second.success,'cached state reads succeed');
  equal(second.data.gameState,first.data.gameState,'cached state read returns the same state');
  equal(reads-readsAfterCreate,1,'publication verified once for repeated state reads');
  equal(lockWaits,waitsBefore,'state reads never wait for the script lock');
  // La caché también guarda las respuestas de crear e ingresar (reintentos): solo se miran las del orden de misiones.
  const missionKeys=()=>Array.from(store.keys()).filter(key=>!key.startsWith('CRIOS_LR_REQ_V1_'));
  equal(missionKeys().length,1,'one mission-order cache entry');
  const cached=JSON.parse(store.get(missionKeys()[0]));
  equal(cached.missionOrder,order,'cache stores the verified mission order');
  check(!missionKeys()[0].includes('pub-1'),'cache key is hashed');
  store.set(missionKeys()[0],'{not json');
  const recovered=call(request('getLiveRoomGameState','cache-get-3',{roomId:cacheRoom,participantId:'host-cache',capabilityToken:token('host-cache')}));
  check(recovered.success,'corrupt cache entry falls back to verification');
  equal(reads-readsAfterCreate,2,'corrupt cache entry triggers one fresh verification');
  store.set(missionKeys()[0],JSON.stringify({campaignId:'other',publicationId:'pub-1',missionOrder:['energy']}));
  const mismatched=call(request('getLiveRoomGameState','cache-get-4',{roomId:cacheRoom,participantId:'host-cache',capabilityToken:token('host-cache')}));
  equal(mismatched.data.gameState.campaignId,'campaign-1','mismatched cache entry is ignored');
  equal(reads-readsAfterCreate,3,'mismatched cache entry triggers fresh verification');
  global.CacheService={getScriptCache:()=>{throw new Error('cache down')}};
  const noCache=call(request('getLiveRoomGameState','cache-get-5',{roomId:cacheRoom,participantId:'host-cache',capabilityToken:token('host-cache')}));
  check(noCache.success,'state read works when the cache service fails');
  global.CacheService=originalCache;
  // Completing a mission verifies the publication and hashes before the lock, never inside it.
  const readerLockStates=[];
  const originalDigest=Utilities.computeDigest;
  let digestsInsideLock=0;
  global.leerPublicacionVerificadaRemota=(book,publicationId)=>{readerLockStates.push(lockHeld);return originalReader(book,publicationId)};
  Utilities.computeDigest=function(alg,text){if(lockHeld>0)digestsInsideLock+=1;return originalDigest.call(this,alg,text)};
  check(call(request('joinLiveRoom','cache-join',{roomId:cacheRoom,participantId:'player-cache',capabilityToken:token('player-cache')})).success,'cache player joined');
  const completed=call(request('completeLiveRoomMission','cache-complete',{roomId:cacheRoom,participantId:'player-cache',capabilityToken:token('player-cache'),missionId:'energy'}));
  check(completed.success&&completed.data.changed===true,'prepared completion succeeds');
  equal(completed.data.gameState.completedMissionIds,['energy'],'prepared completion stores the mission');
  equal(readerLockStates,[0],'completion verifies the publication once, outside the lock');
  equal(digestsInsideLock,0,'completion hashes are computed outside the lock');
  Utilities.computeDigest=originalDigest;
  global.leerPublicacionVerificadaRemota=originalReader;
}
equal(lockWaits,lockReleases,'state locks balanced');
check(CRIOS_LIVE_ROOM_OPERATIONS.GET_ROSTER==='getLiveRoomRoster','existing presence operation set preserved');
check(typeof procesarGetRosterLiveRoomRemota==='function','existing roster backend preserved');
check(!book.getSheetByName('CRIOS_SALA_ESTADO').rows.flat().join('|').includes('capabilityToken'),'state sheet contains no capability field');

// Daily cleanup removes rooms expired for more than 24 h, their presences and state, and old requests.
{
  const cleanBook=new MockBook();
  const originalSpreadsheet=global.SpreadsheetApp;
  global.SpreadsheetApp={getActiveSpreadsheet:()=>cleanBook};
  const mk=(id,campaign,pub,at)=>{now=at;const res=call(request('createLiveRoom','clean-create-'+id,{campaignId:campaign,publicationId:pub,participantId:'host-'+id,capabilityToken:token('host-'+id)}));check(res.success,'cleanup room '+id+' created');return res.data.room.roomId};
  const oldRoom=mk('old','campaign-1','pub-1','2026-09-01T10:00:00.000Z');
  check(call(request('joinLiveRoom','clean-join-old',{roomId:oldRoom,participantId:'p-old',capabilityToken:token('p-old')})).success,'old room player joined');
  check(call(request('completeLiveRoomMission','clean-complete-old',{roomId:oldRoom,participantId:'p-old',capabilityToken:token('p-old'),missionId:'energy'})).success,'old room progress stored');
  check(call(request('startLiveRoom','clean-start-old',{roomId:oldRoom,participantId:'host-old',capabilityToken:token('host-old')})).success,'old room started');
  const formulaRoom=mk('formula','=campaign','pub-formula','2026-09-02T09:00:00.000Z');
  const recentRoom=mk('recent','campaign-1','pub-1','2026-09-02T11:30:00.000Z');
  check(call(request('joinLiveRoom','clean-join-recent',{roomId:recentRoom,participantId:'p-recent',capabilityToken:token('p-recent')})).success,'recent room player joined');
  check(call(request('startLiveRoom','clean-start-recent',{roomId:recentRoom,participantId:'host-recent',capabilityToken:token('host-recent')})).success,'recent room started');
  const sheetRows=name=>{const sheet=cleanBook.getSheetByName(name);return sheet.getLastRow()<2?[]:sheet.getRange(2,1,sheet.getLastRow()-1,sheet.rows[0].length).getDisplayValues()};
  const roomsBefore=sheetRows('CRIOS_SALAS').length,requestsBefore=sheetRows('CRIOS_SALA_SOLICITUDES').length;
  equal(roomsBefore,3,'three rooms before cleanup');
  const summary=limpiarLiveRoomsVencidasRemota(cleanBook,'2026-09-02T12:00:00.000Z');
  equal(summary,{rooms:1,presences:2,gameStates:1,requests:4,starts:1},'cleanup removes only the room expired for more than a day and its rows');
  equal(sheetRows('CRIOS_SALAS').map(row=>row[0]),[formulaRoom,recentRoom],'recent and recently-expired rooms kept in order');
  check(!sheetRows('CRIOS_SALA_PRESENCIAS').some(row=>row[0]===oldRoom),'old room presences removed');
  equal(sheetRows('CRIOS_SALA_PRESENCIAS').length,3,'other presences kept');
  equal(sheetRows('CRIOS_SALA_ESTADO').length,0,'old room game state removed');
  equal(sheetRows('CRIOS_SALA_SOLICITUDES').length,requestsBefore-4,'only requests older than a day removed');
  equal(cleanBook.getSheetByName('CRIOS_SALAS').getCell(1,1),"'=campaign",'kept formula-like values stay escaped');
  // Nada se pierde: lo quitado queda en CRIOS_ARCHIVO_* con ARCHIVED_AT.
  const archived=sheetRows('CRIOS_ARCHIVO_CRIOS_SALAS');
  equal(archived.map(row=>[row[0],row[7]]),[[oldRoom,'2026-09-02T12:00:00.000Z']],'expired room archived with timestamp');
  equal(cleanBook.getSheetByName('CRIOS_ARCHIVO_CRIOS_SALAS').getRange(1,1,1,8).getDisplayValues()[0].slice(-2),['STATUS','ARCHIVED_AT'],'archive keeps original headers plus ARCHIVED_AT');
  equal(sheetRows('CRIOS_ARCHIVO_CRIOS_SALA_PRESENCIAS').map(row=>row[0]),[oldRoom,oldRoom],'removed presences archived');
  equal(sheetRows('CRIOS_ARCHIVO_CRIOS_SALA_ESTADO').length,1,'removed game state archived');
  equal(sheetRows('CRIOS_ARCHIVO_CRIOS_SALA_SOLICITUDES').length,4,'removed requests archived');
  equal(sheetRows('CRIOS_SALA_INICIOS').map(row=>row[0]),[recentRoom],'only the kept room start remains');
  equal(sheetRows('CRIOS_ARCHIVO_CRIOS_SALA_INICIOS').map(row=>row[0]),[oldRoom],'removed start archived');
  {
    const failBook=new MockBook();
    const salas=failBook.insertSheet('CRIOS_SALAS');
    salas.getRange(1,1,1,7).setValues([CRIOS_LIVE_ROOM_HEADERS.ROOMS.slice()]);
    salas.getRange(2,1,1,7).setValues([['r-old','c','p','2026-08-01T00:00:00.000Z','2026-08-01T00:00:00.000Z','2026-08-01T00:10:00.000Z','expired']]);
    const insert=failBook.insertSheet.bind(failBook);
    failBook.insertSheet=name=>{if(name.indexOf('CRIOS_ARCHIVO_')===0)throw new Error('quota');return insert(name)};
    let threw=false;try{limpiarLiveRoomsVencidasRemota(failBook,'2026-09-02T12:00:00.000Z')}catch(e){threw=true}
    check(threw&&salas.getCell(1,0)==='r-old','if archiving fails the original rows stay untouched');
  }
  equal(leerLiveRoomRemota(cleanBook,recentRoom).room.status,'active','kept room still readable');
  now='2026-09-02T11:35:00.000Z';
  check(call(request('heartbeatLiveRoom','clean-hb-recent',{roomId:recentRoom,participantId:'p-recent',capabilityToken:token('p-recent')})).success,'kept room still works after cleanup');
  equal(limpiarLiveRoomsVencidasRemota(cleanBook,'2026-09-02T12:00:00.000Z'),{rooms:0,presences:0,gameStates:0,requests:0,starts:0},'cleanup is idempotent');
  equal(limpiarLiveRoomsVencidasRemota(new MockBook(),'2026-09-02T12:00:00.000Z'),{rooms:0,presences:0,gameStates:0,requests:0,starts:0},'cleanup tolerates missing sheets');
  const originalLock=global.LockService;let tried=0,released=0;
  global.LockService={getScriptLock:()=>({tryLock(){tried+=1;return false},releaseLock(){released+=1}})};
  equal(limpiezaDiariaLiveRoom(),{skipped:true},'daily cleanup skips when the lock is busy');
  equal(released,0,'skipped cleanup releases nothing');
  global.LockService={getScriptLock:()=>({tryLock(){tried+=1;return true},releaseLock(){released+=1}})};
  const originalLog=console.log;console.log=()=>{};
  now='2026-09-05T12:00:00.000Z';
  const daily=limpiezaDiariaLiveRoom();
  console.log=originalLog;
  equal(daily.rooms,2,'daily cleanup removes rooms once they are a day past expiry');
  equal(released,1,'daily cleanup releases the lock');
  global.LockService=originalLock;
  const created=[],deleted=[];
  global.ScriptApp={
    getProjectTriggers:()=>[{getHandlerFunction:()=>'limpiezaDiariaLiveRoom',id:'old'},{getHandlerFunction:()=>'otherHandler',id:'other'}],
    deleteTrigger:trigger=>deleted.push(trigger.id),
    newTrigger:name=>{const spec={name};const builder={timeBased(){return builder},everyDays(days){spec.days=days;return builder},atHour(hour){spec.hour=hour;return builder},create(){created.push(spec)}};return builder}
  };
  instalarLimpiezaDiariaLiveRoom();
  equal(deleted,['old'],'installer replaces only the previous cleanup trigger');
  equal(created,[{name:'limpiezaDiariaLiveRoom',days:1,hour:3}],'installer schedules the cleanup daily at 3');
  delete global.ScriptApp;
  global.SpreadsheetApp=originalSpreadsheet;
}

console.log('LIVE_ROOM_GAME_STATE_BACKEND_TEST_STATUS='+(failed?'FAIL':'PASS'));
console.log('LIVE_ROOM_GAME_STATE_BACKEND_TEST_TOTAL='+total);
console.log('LIVE_ROOM_GAME_STATE_BACKEND_TEST_FAILED='+failed);
console.log('LIVE_ROOM_GAME_STATE_BACKEND_SERVER_AUTHORITY=true');
console.log('LIVE_ROOM_GAME_STATE_BACKEND_NO_LIVENESS_TOUCH=true');
console.log('LIVE_ROOM_GAME_STATE_BACKEND_NOT_DEPLOYED=true');
if(failed)process.exit(1);

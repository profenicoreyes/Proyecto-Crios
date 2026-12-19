const fs=require('fs'),path=require('path'),vm=require('vm');
const repo=process.argv[2]||path.resolve(__dirname,'..');
const context={window:{},console,Object,Array,String,Number,Boolean,Math,JSON,RegExp,Error,Set,Map};
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(repo,'js/base/class-grouping-model.js'),'utf8'),context);
const model=context.window.CRIOS_CLASS_GROUPING_MODEL;
let total=0,failed=0;
function ok(value,message){total++;if(!value){failed++;console.error('FAIL '+message)}}
function eq(actual,expected,message){ok(JSON.stringify(actual)===JSON.stringify(expected),message+' expected='+JSON.stringify(expected)+' actual='+JSON.stringify(actual))}
function throws(fn,text,message){let error=null;try{fn()}catch(caught){error=caught}ok(Boolean(error)&&String(error.message).includes(text),message+(error?' got='+error.message:' (no error)'));return error}
function seeded(seed){let s=seed>>>0;return()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;};}
const students=n=>Array.from({length:n},(_,i)=>'alumno-'+(i+1));

// Group sizes: leftovers spread, sizes differ by at most one
eq(model.groupSizesFor(12,4),[4,4,4],'12 in groups of 4');
eq(model.groupSizesFor(25,3),[4,3,3,3,3,3,3,3],'25 in groups of 3: 7 of 3 and 1 of 4');
eq(model.groupSizesFor(30,4),[5,5,4,4,4,4,4],'30 in groups of 4: 5 of 4 and 2 of 5');
eq(model.groupSizesFor(7,4),[4,3],'7 in groups of 4 does not make a group of 7');
eq(model.groupSizesFor(3,4),[3],'fewer students than the size make one group');
eq(model.groupSizesFor(5,1),[1,1,1,1,1],'size 1 makes individual groups');
eq(model.groupSizesFor(0,3),[],'no students, no groups');
for(let n=1;n<=40;n++)for(let s=1;s<=6;s++){const sizes=model.groupSizesFor(n,s);if(sizes.reduce((a,b)=>a+b,0)!==n||Math.max(...sizes)-Math.min(...sizes)>1||Math.max(...sizes)>s+1){ok(false,'balanced sizes for n='+n+' s='+s+' '+JSON.stringify(sizes));}}
ok(true,'sizes are balanced, sum to the class and never exceed size+1 for 1..40 students');

// Random groups
const random=model.formRandomGroups(students(25),3,seeded(7));
eq(random.map(g=>g.groupId),['grupo-1','grupo-2','grupo-3','grupo-4','grupo-5','grupo-6','grupo-7','grupo-8'],'groups get stable ids');
const placed=random.flatMap(g=>g.participantIds);
ok(placed.length===25&&new Set(placed).size===25,'every student is placed exactly once');
eq(model.formRandomGroups(students(25),3,seeded(7)),random,'same random source gives the same groups');
ok(JSON.stringify(model.formRandomGroups(students(25),3,seeded(8)))!==JSON.stringify(random),'different random source shuffles differently');
throws(()=>model.formRandomGroups(['a','a'],2),'repite','duplicate students rejected');
throws(()=>model.formRandomGroups(['a'],0),'groupSize','size 0 rejected');

// Manual groups
const connected=['a','b','c','d','e'];
const manual=[{groupId:'g1',participantIds:['a','b']},{groupId:'g2',participantIds:['c']}];
eq(model.validateManualGroups(manual,connected),{valid:false,unassignedParticipantIds:['d','e'],emptyGroupIds:[]},'unassigned students are reported');
eq(model.validateManualGroups([{groupId:'g1',participantIds:['a','b','c']},{groupId:'g2',participantIds:['d','e']}],connected).valid,true,'complete manual groups are valid');
eq(model.validateManualGroups([{groupId:'g1',participantIds:['a','b','c','d','e']},{groupId:'g2',participantIds:[]}],connected).emptyGroupIds,['g2'],'empty groups are reported');
throws(()=>model.validateManualGroups([{groupId:'g1',participantIds:['a']},{groupId:'g2',participantIds:['a']}],connected),'más de un grupo','student in two groups rejected');
throws(()=>model.validateManualGroups([{groupId:'g1',participantIds:['z']}],connected),'no está conectado','unknown student rejected');
throws(()=>model.validateManualGroups([{groupId:'g1',participantIds:[]},{groupId:'g1',participantIds:[]}],connected),'duplicado','duplicate group rejected');
const moved=model.moveParticipant(manual,'a','g2');
eq(moved,[{groupId:'g1',participantIds:['b']},{groupId:'g2',participantIds:['c','a']}],'teacher moves a student between groups');
eq(model.moveParticipant(manual,'d','g1')[0].participantIds,['a','b','d'],'teacher assigns an unassigned student');
throws(()=>model.moveParticipant(manual,'a','g9'),'inexistente','move to unknown group rejected');
ok(model.suggestGroupForLateJoiner(manual)==='g2','late student goes to the smallest group');

// Module draw: distinct, prefers modules not played yet
const modules=['energia','invernadero','banco-hielo','hangar','comunicaciones'];
const drawn=model.assignModules(['g1','g2','g3'],modules,{},seeded(3));
const values=Object.values(drawn);
ok(values.length===3&&new Set(values).size===3,'every group gets a different module');
ok(values.every(v=>modules.includes(v)),'drawn modules come from the catalog');
const fresh=model.assignModules(['g1','g2'],modules,{energia:2,invernadero:1,'banco-hielo':1},seeded(3));
ok(Object.values(fresh).every(v=>v==='hangar'||v==='comunicaciones'),'modules never played are drawn first');
const error=throws(()=>model.assignModules(['g1','g2','g3'],['energia','hangar']),'solo 2 módulos','more groups than modules rejected');
ok(error&&error.code==='GROUPING_NOT_ENOUGH_MODULES'&&error.metadata.missingModules===1,'error says how many modules are missing');
ok(model.minimumGroupSize(30,10)===3,'30 students and 10 modules need groups of 3');
ok(model.minimumGroupSize(30,12)===3,'30 students and 12 modules need groups of 3');
ok(model.minimumGroupSize(8,12)===1,'small class can play individually');
ok(model.groupCountFor(30,model.minimumGroupSize(30,7))<=7,'minimum size really fits the modules');

console.log((failed?'FAIL':'PASS')+' class-grouping-model '+(total-failed)+'/'+total);
process.exit(failed?1:0);

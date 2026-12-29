// Deterministic synthetic property-based checks. This file runs against npm run build output.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {compareSnapshots} from '../build/src/compare.js';
import {validateExpected,validateObservation} from '../build/src/validate.js';
import {buildReport,assertValidReportSchema,createInitialStages} from '../build/src/report.js';
import {buildContractReport,assertValidRecoveryContractReport,createContractStages} from '../build/src/contract-report.js';
import {STAGE_ORDER} from '../build/src/types.js';
import {CONTRACT_STAGE_ORDERS} from '../build/src/contract-types.js';

const seed = 0xf479a213;
let state = seed;
const next = () => {state ^= state<<13; state ^= state>>>17;state ^= state<<5; return state>>>0;};
const mod = n=>next()%n;
const pick = xs=>xs[mod(xs.length)];
const labels = ['a','b:c','a:b','c','क्','👩‍🔬','x\nq','a\u0000b','ü','001','x.y','Ω','空','v|w'];
const tok = () => pick(labels) + next().toString(36);
const ref = r => ({collection:r.collection,id:r.id});
const hash = b=>createHash('sha256').update(b).digest('hex');
const canon = v=>Array.isArray(v)?v.map(canon):v!==null&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canon(v[k])])):v;
const equal = (a,b)=>JSON.stringify(canon(a))===JSON.stringify(canon(b));
const rid = r=>JSON.stringify([r.collection,r.id]);
const relid = r=>JSON.stringify([r.from.collection,r.from.id,r.kind,r.to.collection,r.to.id]);
const shuffle = a=>{for(let i=a.length-1;i>0;i--){let j=mod(i+1);[a[i],a[j]]=[a[j],a[i]];}return a;};
const clone = x=>structuredClone(x);
const payload = ()=>({a:tok(),b:[mod(2)===1,null,next(),[tok()]],c:{p:mod(1000)-500,q:tok()}});
const create = () => {
  const records = Array.from({length:2+mod(3)},()=>({collection:pick(labels),id:tok(),fields:payload()}));
  const attachments = [{id:tok(),owner:ref(records[0]),bytes:Uint8Array.from({length:mod(9)},()=>mod(256))}];
  const relations = [{from:ref(records[0]),kind:tok(),to:ref(records[1])}];
  const obs = {records,attachments,relations};
  const exp = {records:clone(records),attachments:attachments.map(a=>({id:a.id,owner:clone(a.owner),size:a.bytes.length,sha256:hash(a.bytes)})),relations:clone(relations)};
  return {exp,obs};
};
const groups = (a,key)=>{const m=new Map();for(const item of a){const k=key(item); if(!m.has(k))m.set(k,[]);m.get(k).push(item);}return m;};

// Independent set/multiset reference, canonical JSON values + raw byte digests.
function reference(exp, obs) {
  const codes=[];
  const er=groups(exp.records,rid), or=groups(obs.records,rid);
  const ea=groups(exp.attachments,x=>x.id), oa=groups(obs.attachments,x=>x.id);
  const el=groups(exp.relations,relid), ol=groups(obs.relations,relid);
  const repeat=(code,count)=>{for(let i=0;i<count;i++)codes.push(code);};
  for(const [k,v] of or){repeat('DUPLICATE_RECORD',v.length-1);if(!er.has(k))codes.push('EXTRA_RECORD');}
  for(const [k,[v]] of er){const got=or.get(k); if(!got)codes.push('MISSING_RECORD'); else if(got.some(x=>!equal(v.fields,x.fields)))codes.push('FIELD_MISMATCH');}
  for(const [k,vs] of oa){repeat('DUPLICATE_ATTACHMENT',vs.length-1); if(!ea.has(k))codes.push('EXTRA_ATTACHMENT');for(const v of vs)if(!or.has(rid(v.owner)))codes.push('DANGLING_REFERENCE');}
  for(const [k,[v]] of ea){const vs=oa.get(k); if(!vs)codes.push('MISSING_ATTACHMENT');else if(vs.some(x=>rid(x.owner)!==rid(v.owner)||x.bytes.length!==v.size||hash(x.bytes)!==v.sha256))codes.push('ATTACHMENT_MISMATCH');}
  for(const [k,vs] of ol){repeat('DUPLICATE_RELATION',vs.length-1);if(!el.has(k))codes.push('EXTRA_RELATION');for(const v of vs)if(!or.has(rid(v.from))||!or.has(rid(v.to)))codes.push('DANGLING_REFERENCE');}
  for(const k of el.keys())if(!ol.has(k))codes.push('MISSING_RELATION');
  return codes.sort();
}
const mutateObs = o => {
  switch(mod(13)) {
    case 0: o.records.splice(mod(o.records.length||1),1); break;
    case 1: if(o.records.length)o.records[mod(o.records.length)].fields={different:tok()};break;
    case 2: if(o.records.length)o.records.push(clone(pick(o.records)));break;
    case 3: if(o.records.length){let r=clone(pick(o.records));r.fields={different:tok()};o.records.push(r);}break;
    case 4: o.records.push({collection:tok(),id:tok(),fields:payload()});break;
    case 5: o.attachments.pop();break;
    case 6: if(o.attachments.length)o.attachments[0].bytes=Uint8Array.of(1,2,3,mod(256));break;
    case 7: if(o.attachments.length)o.attachments.push(clone(pick(o.attachments)));break;
    case 8: if(o.attachments.length){let a=clone(pick(o.attachments));a.owner={collection:tok(),id:tok()};o.attachments.push(a);}break;
    case 9: o.relations.pop();break;
    case 10: if(o.relations.length)o.relations.push(clone(pick(o.relations)));break;
    case 11: if(o.records.length)o.relations.push({from:ref(pick(o.records)),kind:tok(),to:{collection:tok(),id:tok()}});break;
    case 12: if(o.records.length>=2)o.relations.push({from:ref(o.records[0]),kind:tok(),to:ref(o.records[1])});break;
  }
};
function comparison() {
  const {exp,obs}=create();const mutations=mod(5);
  for(let j=0;j<mutations;j++)mutateObs(obs);
  shuffle(obs.records);shuffle(obs.attachments);shuffle(obs.relations);
  const stage=pick(['source-before','target-after','target-reload','source-after']);
  const got=compareSnapshots(stage,exp,obs);
  assert.deepEqual(got.map(x=>x.code).sort(),reference(exp,obs));
  for(let j=0;j<got.length;j++){assert.deepEqual(Object.keys(got[j]).sort(),['code','ordinal','stage']);assert.equal(got[j].stage,stage);assert.equal(got[j].ordinal,j+1);}
}
function validation() {
  const {exp,obs}=create();
  const mode=mod(10), checkExpected=mod(2)===0;
  const x=checkExpected?exp:obs;
  let valid=true;
  switch(mode){
    case 0:break;
    case 1:x.records[0].fields={...x.records[0].fields,validNumeric:next(),nested:[false,0,'',null]};break;
    case 2:x.records[0].fields={bad:undefined};valid=false;break;
    case 3:x.records[0].id='';valid=false;break;
    case 4:x.attachments[0].owner={collection:tok(),id:tok()};valid=!checkExpected;break;
    case 5:x.records.push(clone(x.records[0]));valid=!checkExpected;break;
    case 6:x.relations[0].kind=42;valid=false;break;
    case 7:x.records[0].fields={nonfinite:Number.NaN};valid=false;break;
    case 8:if(checkExpected){x.attachments[0].sha256='X'.repeat(64);}else{x.attachments[0].bytes=[1,2,3];}valid=false;break;
    case 9:if(checkExpected){x.attachments[0].size=-1;}else{x.attachments[0].bytes=new Uint8Array(0);}valid=!checkExpected;break;
  }
  const r=checkExpected?validateExpected(x):validateObservation(x);
  assert.equal(r.ok,valid);
  if(valid){assert.notEqual(r.value,x);assert.equal(equal(r.value.records,x.records),true);assert.equal(equal(r.value.relations,x.relations),true);
    if(checkExpected)assert.equal(equal(r.value.attachments,x.attachments),true);
    else {assert.deepEqual([...r.value.attachments[0].bytes],[...x.attachments[0].bytes]);assert.notEqual(r.value.attachments[0].bytes,x.attachments[0].bytes);}}
}
const coverage = ()=>({expectedRecords:1+mod(1000),expectedAttachments:1+mod(100),expectedRelations:mod(2001)});
const env = ()=>({node:'v22.24.0',playwright:'1.66.0',browser:'160.0.8195.19',platform:pick(['linux','win32','darwin'])});
function report(contract) {
  const kind=contract?pick(['malformed-rejection','historical-import','duplicate-import']):null;
  const order=contract?CONTRACT_STAGE_ORDERS[kind]:STAGE_ORDER;
  const stages=contract?createContractStages(kind):createInitialStages();
  const findings=[];
  for(const n of order)stages.set(n,'PASS');
  let cleanup='OK';let wanted='PASS';
  const mode=mod(4);
  let failureIndexes=order.map((s,i)=>[s,i]).filter(([s])=>['source-before','target-before','target-after','target-reload','duplicate-after','duplicate-reload','source-after','artifact-integrity'].includes(s));
  if(mode===1){
    let [s,i]=pick(failureIndexes);
    stages.set(s,'FAIL');findings.push({stage:s,code:s==='artifact-integrity'?'ARTIFACT_CHANGED':'FIELD_MISMATCH',ordinal:1+mod(999)});
    for(let j=i+1;j<order.length-1;j++)stages.set(order[j],'NOT_RUN');
    wanted='FAIL';
  }else if(mode===2){
    let i=1+mod(order.length-2);
    // Every regular non-validation, non-cleanup stage permits TIMEOUT.
    stages.set(order[i],'UNVERIFIED');findings.push({stage:order[i],code:'TIMEOUT'});
    for(let j=i+1;j<order.length-1;j++)stages.set(order[j],'NOT_RUN');
    wanted='UNVERIFIED';
  }else if(mode===3){stages.set('cleanup','UNVERIFIED');findings.push({stage:'cleanup',code:'CLEANUP_FAILED'});cleanup='UNCERTAIN';wanted='UNVERIFIED';}
  const input={caseId:'synthetic-'+next().toString(36),stages,findings,coverage:coverage(),environment:env(),cleanup};
  const built=contract?buildContractReport({...input,kind,duplicatePolicy:kind==='duplicate-import'?pick(['reject','idempotent']):null}):buildReport(input);
  const validate=contract?assertValidRecoveryContractReport:assertValidReportSchema;
  assert.equal(built.verdict,wanted);validate(built);
  // Independently known inconsistent mutations; expect each variant to be rejected.
  const mode2=mod(7);
  if(mode2!==0){
    const bad=clone(built);
    switch(mode2){
      case 1:bad.coverage.expectedRecords=0;break;
      case 2:bad.stages[0].name='nonexistent';break;
      case 3:bad.findingCount++;break;
      case 4:bad.cleanup=cleanup==='OK'?'UNCERTAIN':'OK';break;
      case 5:bad.verdict=wanted==='PASS'?'FAIL':'PASS';break;
      case 6:bad.schemaVersion=2;break;
    }
    assert.throws(()=>validate(bad));
  }
}
const suites=[['comparison',500000,comparison],['validation',250000,validation],['phase-a report',125000,()=>report(false)],['phase-b report',125000,()=>report(true)]];
const digest=createHash('sha256'), summary=[];
const limit = process.env.SIM_LIMIT === undefined ? undefined : Number(process.env.SIM_LIMIT);
if (limit !== undefined && (!Number.isSafeInteger(limit) || limit < 1)) throw new Error('SIM_LIMIT must be a positive safe integer');
let total=0;
for(const [name,count,fn] of suites){
  const start=performance.now(),initial=state>>>0;
  const skip = limit === undefined ? count : Math.min(count,limit);
  for(let i=0;i<skip;i++){
    try{fn();}catch(e){console.error(JSON.stringify({name,caseIndex:i,seed,initial,prngState:state>>>0}));throw e;}
    digest.update(`${name}:${i}:${state>>>0}\n`);
  }
  total+=skip;summary.push({name,completed:skip,seconds:Number(((performance.now()-start)/1000).toFixed(3)),initialState:initial,finalState:state>>>0});
  console.log(JSON.stringify(summary.at(-1)));
}
console.log(JSON.stringify({seed:'0x'+seed.toString(16),totalCases:total,failures:0,sequenceSha256:digest.digest('hex'),node:process.version,platform:process.platform,arch:process.arch}));

import { types as utilTypes } from 'node:util';
import { LIMITS, SAFE_CASE_ID_REGEX } from './limits.js';
import { CONFIRMED_FAIL_CODES } from './report.js';
import { exactDataObject } from './contract-validate.js';
import { CONTRACT_STAGE_ORDERS, type ContractFinding, type ContractFindingCode, type ContractStageName, type ContractStageResult, type RecoveryContractReport } from './contract-types.js';
import type { CleanupStatus, CoverageSummary, EnvironmentInfo, FindingCode, StageStatus } from './types.js';

const confirmed = (code: ContractFindingCode): boolean => code === 'IMPORT_OUTCOME_MISMATCH' || CONFIRMED_FAIL_CODES.has(code as FindingCode);
const common = ['NETWORK_POLICY','TIMEOUT','INTERNAL_ERROR'];
const compare = ['MISSING_RECORD','EXTRA_RECORD','DUPLICATE_RECORD','FIELD_MISMATCH','MISSING_ATTACHMENT','EXTRA_ATTACHMENT','DUPLICATE_ATTACHMENT','ATTACHMENT_MISMATCH','DANGLING_REFERENCE','MISSING_RELATION','EXTRA_RELATION','DUPLICATE_RELATION'];
const codes: Record<ContractStageName,readonly string[]> = {
  validate:['INVALID_CONFIG'], 'source-pristine':['SOURCE_NOT_PRISTINE','INVALID_OBSERVATION',...common], seed:common, 'source-before':[...compare,'INVALID_OBSERVATION',...common], export:['EXPORT_FAILED',...common], 'target-pristine':['TARGET_NOT_PRISTINE','INVALID_OBSERVATION',...common], 'target-seed':common, 'target-before':[...compare,'INVALID_OBSERVATION',...common], import:['IMPORT_FAILED','IMPORT_OUTCOME_MISMATCH','ARTIFACT_CHANGED',...common], 'target-after':[...compare,'INVALID_OBSERVATION',...common], 'target-reload':[...compare,'INVALID_OBSERVATION',...common], 'duplicate-import':['IMPORT_FAILED','IMPORT_OUTCOME_MISMATCH','ARTIFACT_CHANGED',...common], 'duplicate-after':[...compare,'INVALID_OBSERVATION',...common], 'duplicate-reload':[...compare,'INVALID_OBSERVATION',...common], 'source-after':[...compare,'INVALID_OBSERVATION',...common], 'artifact-integrity':['ARTIFACT_CHANGED',...common], cleanup:['CLEANUP_FAILED'],
};
const halting = new Set<ContractStageName>(['validate','source-pristine','seed','source-before','export','target-pristine','target-seed','target-before']);
function order(kind: RecoveryContractReport['kind'], a:ContractFinding,b:ContractFinding):number {
  const names = CONTRACT_STAGE_ORDERS[kind];
  return names.indexOf(a.stage)-names.indexOf(b.stage) || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0) || (a.ordinal??0)-(b.ordinal??0);
}
export function createContractStages(kind:RecoveryContractReport['kind']):Map<ContractStageName,StageStatus> {
  return new Map(CONTRACT_STAGE_ORDERS[kind].map(name=>[name,'NOT_RUN']));
}
export function buildContractReport(input:{kind:RecoveryContractReport['kind']; duplicatePolicy:RecoveryContractReport['duplicatePolicy'];caseId:string;stages:ReadonlyMap<ContractStageName,StageStatus>;findings:readonly ContractFinding[];coverage:CoverageSummary;environment:EnvironmentInfo;cleanup:CleanupStatus}):RecoveryContractReport {
  const stages:ContractStageResult[] = CONTRACT_STAGE_ORDERS[input.kind].map(name=>({name,status:input.stages.get(name)??'NOT_RUN'}));
  const sorted = input.findings.map(f=>f.ordinal===undefined?{stage:f.stage,code:f.code}:{stage:f.stage,code:f.code,ordinal:f.ordinal}).sort((a,b)=>order(input.kind,a,b));
  const hasFail = stages.some(s=>s.status==='FAIL') || sorted.some(f=>confirmed(f.code));
  const verdict = hasFail?'FAIL':stages.every(s=>s.status==='PASS')&&sorted.length===0&&input.cleanup==='OK'&&input.environment.browser!==null?'PASS':'UNVERIFIED';
  return {schemaVersion:1,kind:input.kind,duplicatePolicy:input.duplicatePolicy,caseId:SAFE_CASE_ID_REGEX.test(input.caseId)?input.caseId:'invalid-case-id',verdict,stages,findings:sorted.slice(0,LIMITS.MAX_FINDINGS),findingCount:sorted.length,truncated:sorted.length>LIMITS.MAX_FINDINGS,coverage:{...input.coverage},environment:{...input.environment},cleanup:input.cleanup};
}
function array(raw:unknown,max:number,expected?:number):unknown[] {
  if (typeof raw!=='object'||raw===null||utilTypes.isProxy(raw)||!Array.isArray(raw)||Object.getPrototypeOf(raw)!==Array.prototype||raw.length>max||(expected!==undefined&&raw.length!==expected)) throw new Error('Invalid report array');
  if (Reflect.ownKeys(raw).length!==raw.length+1) throw new Error('Invalid report array keys');
  return Array.from({length:raw.length},(_,i)=>{const d=Object.getOwnPropertyDescriptor(raw,String(i));if(!d||!d.enumerable||!('value'in d))throw new Error('Invalid report array element');return d.value;});
}
const int=(n:unknown,min:number,max=Number.MAX_SAFE_INTEGER):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&!Object.is(n,-0)&&n>=min&&n<=max;
/** Runtime structural/domain validation only, not cryptographic provenance. */
export function assertValidRecoveryContractReport(raw:unknown):asserts raw is RecoveryContractReport {
  const r=exactDataObject(raw,['schemaVersion','kind','duplicatePolicy','caseId','verdict','stages','findings','findingCount','truncated','coverage','environment','cleanup']);
  const kind=r['kind'];
  if (r['schemaVersion']!==1||(kind!=='malformed-rejection'&&kind!=='historical-import'&&kind!=='duplicate-import'&&kind!=='invalid-contract')||typeof r['caseId']!=='string'||!SAFE_CASE_ID_REGEX.test(r['caseId'])) throw new Error('Invalid report header');
  if (kind==='duplicate-import' ? r['duplicatePolicy']!=='reject'&&r['duplicatePolicy']!=='idempotent' : r['duplicatePolicy']!==null) throw new Error('Invalid report policy');
  const names=CONTRACT_STAGE_ORDERS[kind];
  const stages=array(r['stages'],names.length,names.length).map((v,i)=>{const a=exactDataObject(v,['name','status']);const name=names[i]!;const status=a['status'];if(a['name']!==name||(status!=='PASS'&&status!=='FAIL'&&status!=='UNVERIFIED'&&status!=='NOT_RUN'))throw new Error('Invalid report stage');if(status==='FAIL'&&!codes[name].some(c=>confirmed(c as ContractFindingCode)))throw new Error('Invalid failed stage');return{name,status};});
  const lookup=new Map(stages.map(s=>[s.name,s.status]));
  const validate=lookup.get('validate'); const cleanup=lookup.get('cleanup');
  if (validate!=='PASS'&&validate!=='UNVERIFIED')throw new Error('Validation must execute');
  if ((r['cleanup']==='OK'?cleanup!=='PASS':r['cleanup']==='UNCERTAIN'?cleanup!=='UNVERIFIED':r['cleanup']==='NOT_RUN'?cleanup!=='NOT_RUN':true))throw new Error('Invalid cleanup state');
  const cov=exactDataObject(r['coverage'],['expectedRecords','expectedAttachments','expectedRelations']);
  const env=exactDataObject(r['environment'],['node','playwright','browser','platform']);
  if(!int(cov['expectedRecords'],0,LIMITS.MAX_RECORDS)||!int(cov['expectedAttachments'],0,LIMITS.MAX_ATTACHMENTS)||!int(cov['expectedRelations'],0,LIMITS.MAX_RELATIONS))throw new Error('Invalid coverage');
  for(const k of ['node','playwright','platform']) if(typeof env[k]!=='string'||!env[k]||String(env[k]).length>128)throw new Error('Invalid environment');
  if(env['browser']!==null&&(typeof env['browser']!=='string'||!env['browser']||env['browser'].length>128))throw new Error('Invalid browser');
  if(validate==='UNVERIFIED') {
    if(kind!=='invalid-contract'||stages.slice(1).some(s=>s.status!=='NOT_RUN')||env['browser']!==null||Object.values(cov).some(v=>v!==0))throw new Error('Invalid config report progression');
  } else {
    if(kind==='invalid-contract'||cleanup==='NOT_RUN'||cov['expectedRecords']<1||cov['expectedAttachments']<1)throw new Error('Invalid validated contract report');
    if(stages.slice(1,-1).every(s=>s.status==='NOT_RUN'))throw new Error('No attempted browser stage');
    let stopped=false;
    for(const s of stages.slice(1,-1)) {
      if(stopped&&s.status!=='NOT_RUN')throw new Error('Impossible stage progression');
      if(s.status==='NOT_RUN'||(halting.has(s.name)&&s.status!=='PASS'))stopped=true;
      if(s.name==='duplicate-import'&&s.status!=='NOT_RUN'&&(['import','target-after','target-reload'] as const).some(name=>lookup.get(name)!=='PASS'))throw new Error('Duplicate import requires verified initial recovery');
    }
  }
  const rawFindings=array(r['findings'],LIMITS.MAX_FINDINGS);
  const count=r['findingCount']; const truncated=r['truncated'];
  if(!int(count,0)||typeof truncated!=='boolean'||truncated!==(count>LIMITS.MAX_FINDINGS)||rawFindings.length!==Math.min(count,LIMITS.MAX_FINDINGS))throw new Error('Invalid findings bounds');
  const findings:ContractFinding[]=[];
  for(const f of rawFindings){const a=exactDataObject(f,['stage','code'],['ordinal']);const stage=a['stage'] as ContractStageName;const code=a['code'] as ContractFindingCode;const status=lookup.get(stage);if(!names.includes(stage)||typeof code!=='string'||!codes[stage].includes(code)||status==='PASS'||status==='NOT_RUN'||(confirmed(code)&&status!=='FAIL'))throw new Error('Finding contradicts stage');const item:ContractFinding={stage,code};if(Object.hasOwn(a,'ordinal')){if(!int(a['ordinal'],1))throw new Error('Invalid ordinal');item.ordinal=a['ordinal'];}const prior=findings.at(-1);if(prior&&(order(kind,prior,item)>0||(order(kind,prior,item)===0&&item.ordinal!==undefined)))throw new Error('Invalid finding ordering');findings.push(item);}
  if(!truncated)for(const s of stages){const related=findings.filter(f=>f.stage===s.name);if(s.status==='UNVERIFIED'&&!related.length||s.status==='FAIL'&&!related.some(f=>confirmed(f.code)))throw new Error('Missing stage finding');}
  // A timed-out or network-blocked in-flight operation must not be followed by another operation.
  for(const f of findings)if(f.code==='TIMEOUT'||f.code==='NETWORK_POLICY'||(f.code==='ARTIFACT_CHANGED'&&(f.stage==='import'||f.stage==='duplicate-import')))if(stages.slice(names.indexOf(f.stage)+1,-1).some(s=>s.status!=='NOT_RUN'))throw new Error('Stage ran after halted operation');
  const hasFail=stages.some(s=>s.status==='FAIL');const allPassed=stages.every(s=>s.status==='PASS');const verdict=hasFail?'FAIL':allPassed&&count===0&&r['cleanup']==='OK'?'PASS':'UNVERIFIED';
  if(r['verdict']!==verdict||(allPassed&&env['browser']===null))throw new Error('Invalid contract verdict');
  if(validate==='PASS'&&env['browser']===null&&(stages[1]?.status!=='UNVERIFIED'||stages.slice(2,-1).some(s=>s.status!=='NOT_RUN')))throw new Error('Browser evidence absent');
  if(kind==='invalid-contract'&&(count!==1||findings[0]?.stage!=='validate'||findings[0]?.code!=='INVALID_CONFIG'))throw new Error('Invalid config report findings');
}

import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { describe, it } from 'node:test';
import type { Browser, Download, Page } from 'playwright';
import { CONTRACT_STAGE_ORDERS, type DuplicatePolicy, type ImportOutcome, type RecoveryContractAdapter, type RecoveryContractConfig, type RecoveryContractKind } from '../../src/contract-types.js';
import { assertValidRecoveryContractReport } from '../../src/contract-report.js';
import { sha256Bytes } from '../../src/compare.js';
import { StageTimeoutError, runRecoveryContractInternal } from '../../src/runner.js';
import type { Expected, Observation } from '../../src/types.js';

const artifactBytes = new Uint8Array([0, 1, 2, 255]);
const expected: Expected = { records:[{collection:'notes',id:'n',fields:{value:'synthetic'}}], attachments:[{id:'a',owner:{collection:'notes',id:'n'},size:artifactBytes.length,sha256:sha256Bytes(artifactBytes)}], relations:[{from:{collection:'notes',id:'n'},kind:'self',to:{collection:'notes',id:'n'}}] };
const snapshot=():Observation=>({records:structuredClone(expected.records),attachments:[{id:'a',owner:{collection:'notes',id:'n'},bytes:new Uint8Array(artifactBytes)}],relations:structuredClone(expected.relations)});
const empty=():Observation=>({records:[],attachments:[],relations:[]});
const backup=()=>({bytes:new Uint8Array(artifactBytes),sha256:sha256Bytes(artifactBytes),fixtureVersion:'synthetic-v1'});

/** Controlled orchestration double only. Never counts as browser/E2E evidence. */
function setup(kind:RecoveryContractKind, options:{policy?:DuplicatePolicy; second?:ImportOutcome; first?:unknown; mutate?:boolean; error?:Error; artifactChange?:boolean; corruptSeed?:boolean}={}) {
  const pages=new Map<Page,Observation>(); let contexts=0,reloads=0,seeds=0,exports=0,imports=0;
  const seen:number[][]=[];
  const browser={version:()=> 'controlled-contract-double',newContext:async()=>{
    contexts++;
    const page={on() {},goto:async()=>null,reload:async()=>{reloads++;return null;},close:async()=>{}} as unknown as Page;
    pages.set(page,empty());
    return {route:async()=>{},routeWebSocket:async()=>{},on(){},newPage:async()=>page,close:async()=>{}};
  },close:async()=>{}} as unknown as Browser;
  const adapter:RecoveryContractAdapter={
    assertPristine:async p=>pages.get(p)!.records.length===0,
    seed:async p=>{seeds++;pages.set(p,options.corruptSeed?empty():snapshot());},
    inspect:async p=>structuredClone(pages.get(p)!),
    exportBackup:async()=>{exports++;return {failure:async()=>null,saveAs:async(path:string)=>writeFile(path,artifactBytes)} as unknown as Download;},
    attemptImport:async(p,path)=>{
      imports++;seen.push([...await readFile(path)]);
      if(kind!=='malformed-rejection'&&imports===1)pages.set(p,snapshot());
      if(options.mutate) {
        const mutated=snapshot();mutated.records[0]!.fields['value']='changed';
        if(kind==='malformed-rejection'||imports===2)pages.set(p,mutated);
      }
      if(options.artifactChange)await writeFile(path,'changed');
      if(options.error)throw options.error;
      if(imports===1&&Object.hasOwn(options,'first'))return options.first as ImportOutcome;
      return imports===2?(options.second??(options.policy==='reject'?'rejected':'accepted')):kind==='malformed-rejection'?'rejected':'accepted';
    },
  };
  const base={id:'controlled-b',origin:'http://127.0.0.1:4173',syntheticOnly:true as const,expected,adapter};
  const config:RecoveryContractConfig=kind==='duplicate-import'?{...base,kind,duplicatePolicy:options.policy??'reject'}:{...base,kind,backup:backup()};
  return {config,hooks:{launchBrowser:async()=>browser},counts:()=>({contexts,reloads,seeds,exports,imports}),seen};
}
const run=async (s:ReturnType<typeof setup>)=>{const r=await runRecoveryContractInternal(s.config,s.hooks);assertValidRecoveryContractReport(r);return r;};
const status=(r:Awaited<ReturnType<typeof run>>,stage:string)=>r.stages.find(s=>s.name===stage)?.status;

describe('Phase B controlled contract orchestration (not genuine browser tests)',()=>{
  it('explicit rejection preserves independently seeded pre-state and reload',async()=>{const s=setup('malformed-rejection');const r=await run(s);assert.equal(r.verdict,'PASS');assert.deepEqual(s.counts(),{contexts:1,reloads:1,seeds:1,exports:0,imports:1});assert.deepEqual(s.seen,[[...artifactBytes]]);assert.deepEqual(r.stages.map(s=>s.name),CONTRACT_STAGE_ORDERS['malformed-rejection']);});
  it('rejected partial write is confirmed FAIL and reload still inspected',async()=>{const s=setup('malformed-rejection',{mutate:true});const r=await run(s);assert.equal(r.verdict,'FAIL');assert.equal(status(r,'import'),'PASS');for(const stage of ['target-after','target-reload']) assert.ok(r.findings.some(f=>f.stage===stage&&f.code==='FIELD_MISMATCH'));assert.equal(s.counts().reloads,1);});
  it('acceptance cannot satisfy rejection policy even if no state changes',async()=>{const s=setup('malformed-rejection',{first:'accepted'});const r=await run(s);assert.equal(r.verdict,'FAIL');assert.equal(status(r,'target-after'),'PASS');assert.ok(r.findings.some(f=>f.stage==='import'&&f.code==='IMPORT_OUTCOME_MISMATCH'));});
  it('throw is not rejection; settled error still allows independent mutation evidence',async()=>{for(const mutate of [false,true]){const s=setup('malformed-rejection',{error:new Error('private sentinel'),mutate});const r=await run(s);assert.equal(r.verdict,mutate?'FAIL':'UNVERIFIED');assert.ok(r.findings.some(f=>f.stage==='import'&&f.code==='IMPORT_FAILED'));assert.equal(s.counts().reloads,1);assert.ok(!JSON.stringify(r).includes('private sentinel'));}});
  it('timeout halts before subsequent inspection or reload',async()=>{const s=setup('malformed-rejection',{error:new StageTimeoutError()});const r=await run(s);assert.equal(r.verdict,'UNVERIFIED');assert.equal(status(r,'target-after'),'NOT_RUN');assert.equal(status(r,'artifact-integrity'),'NOT_RUN');assert.equal(s.counts().reloads,0);});
  it('historical uses only fixed pinned backup and independent target state',async()=>{const s=setup('historical-import');const r=await run(s);assert.equal(r.verdict,'PASS');assert.deepEqual(s.counts(),{contexts:1,reloads:1,seeds:0,exports:0,imports:1});assert.deepEqual(s.seen,[[...artifactBytes]]);});
  it('invalid historical digest rejects before resource launch',async()=>{const s=setup('historical-import');if(s.config.kind!=='historical-import')throw new Error();s.config.backup={...s.config.backup,sha256:'0'.repeat(64)};const r=await run(s);assert.equal(r.kind,'invalid-contract');assert.equal(r.verdict,'UNVERIFIED');assert.equal(s.counts().contexts,0);assert.equal(r.environment.browser,null);});
  it('duplicate policies require same bytes, verified first restore and second reload',async()=>{for(const policy of ['reject','idempotent'] as const){const s=setup('duplicate-import',{policy});const r=await run(s);assert.equal(r.verdict,'PASS');assert.equal(r.duplicatePolicy,policy);assert.deepEqual(s.counts(),{contexts:2,reloads:2,seeds:1,exports:1,imports:2});assert.deepEqual(s.seen,[[...artifactBytes],[...artifactBytes]]);}});
  it('duplicate mismatch and confirmed partial mutation both preserved',async()=>{const s=setup('duplicate-import',{policy:'reject',second:'accepted',mutate:true});const r=await run(s);assert.equal(r.verdict,'FAIL');assert.ok(r.findings.some(f=>f.stage==='duplicate-import'&&f.code==='IMPORT_OUTCOME_MISMATCH'));assert.ok(r.findings.some(f=>f.stage==='duplicate-after'&&f.code==='FIELD_MISMATCH'));assert.equal(s.counts().reloads,2);});
  it('never invokes duplicate after failed initial outcome',async()=>{const s=setup('duplicate-import',{first:'rejected'});const r=await run(s);assert.equal(r.verdict,'FAIL');assert.equal(status(r,'duplicate-import'),'NOT_RUN');assert.equal(s.counts().imports,1);});
  it('artifact changed after first import blocks duplicate and reports confirmed artifact FAIL',async()=>{const s=setup('duplicate-import',{artifactChange:true});const r=await run(s);assert.equal(r.verdict,'FAIL');assert.ok(r.findings.some(f=>f.stage==='duplicate-import'&&f.code==='ARTIFACT_CHANGED'));assert.equal(s.counts().imports,1);});
  it('no import on incorrect pre-seed snapshot or malformed adapter result',async()=>{const s=setup('malformed-rejection',{corruptSeed:true});const r=await run(s);assert.equal(r.verdict,'FAIL');assert.equal(status(r,'import'),'NOT_RUN');assert.equal(s.counts().imports,0);const bad=setup('malformed-rejection',{first:true});assert.equal((await run(bad)).verdict,'UNVERIFIED');});
  it('config and report descriptor validation cannot invoke getters',async()=>{let n=0;const s=setup('malformed-rejection');Object.defineProperty(s.config,'origin',{get(){n++;return 'http://127.0.0.1:4173';},enumerable:true});const inv=await run(s);assert.equal(inv.verdict,'UNVERIFIED');assert.equal(n,0);const r=await run(setup('historical-import'));Object.defineProperty(r.stages,0,{get(){n++;return {name:'validate',status:'PASS'};},enumerable:true});assert.throws(()=>assertValidRecoveryContractReport(r));assert.equal(n,0);});
  it('rejects impossible report progression after pre-attempt artifact failure',async()=>{const good=await run(setup('duplicate-import'));const r=structuredClone(good);r.verdict='FAIL';r.stages.find(stage=>stage.name==='duplicate-import')!.status='FAIL';r.findings=[{stage:'duplicate-import',code:'ARTIFACT_CHANGED',ordinal:1}];r.findingCount=1;assert.throws(()=>assertValidRecoveryContractReport(r),/halted operation/);});
  it('post-comparison deadline keeps confirmed duplicate state mismatch and halts',async()=>{const s=setup('duplicate-import',{mutate:true});let armed=false,n=0;const inspect=s.config.adapter.inspect;s.config.adapter.inspect=async page=>{if(s.counts().imports===2)armed=true;return inspect(page);};const r=await runRecoveryContractInternal(s.config,{...s.hooks,stageTimeoutMs:100,now:()=>armed&&++n>=5?1000:0});assertValidRecoveryContractReport(r);assert.equal(r.verdict,'FAIL');assert.equal(status(r,'duplicate-after'),'FAIL');assert.ok(r.findings.some(f=>f.stage==='duplicate-after'&&f.code==='FIELD_MISMATCH'));assert.ok(r.findings.some(f=>f.stage==='duplicate-after'&&f.code==='TIMEOUT'));assert.equal(status(r,'duplicate-reload'),'NOT_RUN');});
  it('later hook error or timeout cannot erase explicit outcome mismatch',async()=>{for(const error of [new Error('controlled hook'),new StageTimeoutError()]){const s=setup('malformed-rejection',{first:'accepted'});const r=await runRecoveryContractInternal(s.config,{...s.hooks,afterImportHook:async()=>{throw error;}});assertValidRecoveryContractReport(r);assert.equal(r.verdict,'FAIL');assert.equal(status(r,'import'),'FAIL');assert.ok(r.findings.some(f=>f.stage==='import'&&f.code==='IMPORT_OUTCOME_MISMATCH'));assert.ok(r.findings.some(f=>f.stage==='import'&&f.code===(error instanceof StageTimeoutError?'TIMEOUT':'IMPORT_FAILED')));assert.equal(status(r,'target-after'),'NOT_RUN');}});
  it('report validator rejects PASS without browser, wrong policy or nonmatching stage order',async()=>{const good=await run(setup('duplicate-import',{policy:'idempotent'}));for(const edit of [(r:typeof good)=>{r.environment.browser=null;},(r:typeof good)=>{r.duplicatePolicy=null;},(r:typeof good)=>{r.stages.reverse();}]){const r=structuredClone(good);edit(r);assert.throws(()=>assertValidRecoveryContractReport(r));}});
});

describe('Phase B target-pristine verdict retention (controlled orchestration)', () => {
  for (const kind of ['malformed-rejection','historical-import','duplicate-import'] as const) {
    it(kind + ': explicit false is FAIL without invoking unavailable inspector', async () => {
      const s = setup(kind);
      const inspect = s.config.adapter.inspect;
      let targetInspectCalls = 0;
      let targetSeen = false;
      s.config.adapter.assertPristine = async () => {
        targetSeen = kind !== 'duplicate-import' || s.counts().contexts === 2;
        return !targetSeen;
      };
      s.config.adapter.inspect = async page => {
        if (!targetSeen) return inspect(page);
        targetInspectCalls++;
        throw new Error('controlled unavailable target inspector');
      };
      const r = await run(s);
      assert.equal(r.verdict, 'FAIL');
      assert.equal(status(r, 'target-pristine'), 'FAIL');
      assert.deepEqual(r.findings, [{stage:'target-pristine',code:'TARGET_NOT_PRISTINE',ordinal:1}]);
      assert.equal(status(r,'import'),'NOT_RUN');
      assert.equal(targetInspectCalls,0);
      assert.equal(s.counts().imports,0);
      assert.equal(s.counts().seeds,kind==='duplicate-import'?1:0);
      assert.equal(s.counts().reloads,0);
    });
  }
});

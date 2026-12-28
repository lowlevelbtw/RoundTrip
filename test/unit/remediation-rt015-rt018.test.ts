import assert from 'node:assert/strict';
import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer, request as httpRequest } from 'node:http';
import { connect, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  ArtifactTamperedError,
  verifyAndHashArtifact,
} from '../../src/artifacts.js';
import {
  STAGE_ORDER,
  assertValidReportSchema,
  buildReport,
  type StageName,
  type StageStatus,
} from '../../src/index.js';
import { createLoopbackGuardProxy } from '../../src/proxy.js';
import { createInitialStages } from '../../src/report.js';
import { validateExpected, validateObservation } from '../../src/validate.js';

describe('RT-015: Loopback guard proxy credentialed URL, hop-by-hop header stripping, and CONNECT blocking', () => {
  it('blocks credentialed URLs on allowed origin with 403 and zero upstream hits, and strips hop-by-hop headers', async () => {
    const receivedHeaders: Record<string, string | string[] | undefined>[] = [];
    const upstreamHits: string[] = [];
    const app = createServer((req, res) => {
      upstreamHits.push(req.url ?? '/');
      receivedHeaders.push({ ...req.headers });
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('ok');
    });
    await new Promise<void>((r) => app.listen(0, '127.0.0.1', r));
    const appPort = (app.address() as AddressInfo).port;
    const appOrigin = `http://127.0.0.1:${appPort}`;

    let violations = 0;
    const proxy = await createLoopbackGuardProxy(appOrigin, () => {
      violations += 1;
    });
    const proxyPort = Number(new URL(proxy.serverUrl).port);

    try {
      // 1. Credentialed URL must be blocked with 403 and 0 upstream hits
      const credStatus = await new Promise<number>((resolve, reject) => {
        const req = httpRequest(
          {
            hostname: '127.0.0.1',
            port: proxyPort,
            path: `http://user:pass@127.0.0.1:${appPort}/secret`,
            method: 'GET',
          },
          (res) => {
            res.resume();
            resolve(res.statusCode ?? 0);
          },
        );
        req.on('error', reject);
        req.end();
      });
      assert.equal(credStatus, 403);
      assert.equal(violations, 1);
      assert.deepEqual(upstreamHits, []);

      // 2. Valid request strips Proxy-Authorization, Proxy-Connection, and Connection-nominated hop headers
      const okStatus = await new Promise<number>((resolve, reject) => {
        const req = httpRequest(
          {
            hostname: '127.0.0.1',
            port: proxyPort,
            path: `${appOrigin}/allowed`,
            method: 'GET',
            headers: {
              connection: 'X-Custom-Hop, keep-alive',
              'x-custom-hop': 'should-be-stripped',
              'proxy-authorization': 'Basic Zm9vOmJhcg==',
              'proxy-connection': 'keep-alive',
              'x-app-header': 'preserved',
            },
          },
          (res) => {
            res.resume();
            resolve(res.statusCode ?? 0);
          },
        );
        req.on('error', reject);
        req.end();
      });
      assert.equal(okStatus, 200);
      assert.equal(upstreamHits.length, 1);
      assert.equal(receivedHeaders[0]?.['x-custom-hop'], undefined);
      assert.equal(receivedHeaders[0]?.['proxy-authorization'], undefined);
      assert.equal(receivedHeaders[0]?.['proxy-connection'], undefined);
      assert.equal(receivedHeaders[0]?.['x-app-header'], 'preserved');

      // 3. CONNECT tunnel is blocked with 403
      const connectResp = await new Promise<string>((resolve, reject) => {
        const sock = connect(proxyPort, '127.0.0.1', () => {
          sock.write('CONNECT example.com:443 HTTP/1.1\r\nHost: example.com:443\r\n\r\n');
        });
        let data = '';
        sock.on('data', (c) => {
          data += c.toString('utf8');
        });
        sock.on('close', () => resolve(data));
        sock.on('error', reject);
      });
      assert.ok(connectResp.startsWith('HTTP/1.1 403 Forbidden'));
      assert.equal(violations, 2);
    } finally {
      await proxy.close();
      await new Promise<void>((r) => app.close(() => r()));
    }
  });
});

describe('RT-016: O_NOFOLLOW + bounded chunked read artifact verification', () => {
  it('rejects symlinks and oversized artifacts via bounded handle reads', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'rt016-'));
    try {
      const realFile = join(dir, 'real.bin');
      const linkFile = join(dir, 'link.bin');
      await writeFile(realFile, Buffer.from('hello-roundtrip'));
      await symlink(realFile, linkFile);

      const ok = await verifyAndHashArtifact(realFile, 1024);
      assert.equal(ok.size, 15);
      assert.equal(ok.sha256.length, 64);

      await assert.rejects(
        () => verifyAndHashArtifact(linkFile, 1024),
        (err: unknown) => err instanceof ArtifactTamperedError,
      );

      await assert.rejects(
        () => verifyAndHashArtifact(realFile, 10),
        (err: unknown) => err instanceof ArtifactTamperedError,
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('RT-017: Normative stage progression, (stage, code) correspondence, and UNVERIFIED finding invariants', () => {
  it('rejects impossible stage progression (running stages after halting or NOT_RUN stages)', () => {
    const stages = createInitialStages();
    stages.set('validate', 'UNVERIFIED');
    stages.set('source-pristine', 'PASS');
    const rep = buildReport({
      caseId: 'rt017-prog-1',
      stages,
      findings: [{ stage: 'validate', code: 'INVALID_CONFIG', ordinal: 1 }],
      coverage: { expectedRecords: 0, expectedAttachments: 0, expectedRelations: 0 },
      environment: { node: process.version, playwright: '1.66.0', browser: null, platform: 'linux' },
      cleanup: 'NOT_RUN',
    });
    assert.throws(() => assertValidReportSchema(rep), /cannot run when validate/i);

    const stages2 = createInitialStages();
    stages2.set('validate', 'PASS');
    stages2.set('source-pristine', 'PASS');
    stages2.set('seed', 'PASS');
    stages2.set('source-before', 'PASS');
    stages2.set('export', 'UNVERIFIED');
    stages2.set('target-pristine', 'PASS');
    stages2.set('cleanup', 'PASS');
    const rep2 = buildReport({
      caseId: 'rt017-prog-2',
      stages: stages2,
      findings: [{ stage: 'export', code: 'EXPORT_FAILED', ordinal: 1 }],
      coverage: { expectedRecords: 1, expectedAttachments: 1, expectedRelations: 0 },
      environment: { node: process.version, playwright: '1.66.0', browser: '160.0', platform: 'linux' },
      cleanup: 'OK',
    });
    assert.throws(() => assertValidReportSchema(rep2), /cannot run after halting stage/i);
  });

  it('rejects impossible (stage, code) pairs and untruncated UNVERIFIED stages with no findings', () => {
    const stages = new Map<StageName, StageStatus>(STAGE_ORDER.map((s) => [s, 'PASS']));
    stages.set('export', 'UNVERIFIED');
    for (const s of ['target-pristine', 'import', 'target-after', 'target-reload', 'source-after', 'artifact-integrity'] as StageName[]) {
      stages.set(s, 'NOT_RUN');
    }
    const wrongCode = buildReport({
      caseId: 'rt017-wrong-code',
      stages,
      findings: [{ stage: 'export', code: 'INVALID_CONFIG', ordinal: 1 }],
      coverage: { expectedRecords: 1, expectedAttachments: 1, expectedRelations: 0 },
      environment: { node: process.version, playwright: '1.66.0', browser: '160.0', platform: 'linux' },
      cleanup: 'OK',
    });
    assert.throws(() => assertValidReportSchema(wrongCode), /invalid for stage/i);

    const missingFinding = buildReport({
      caseId: 'rt017-missing-finding',
      stages,
      findings: [],
      coverage: { expectedRecords: 1, expectedAttachments: 1, expectedRelations: 0 },
      environment: { node: process.version, playwright: '1.66.0', browser: '160.0', platform: 'linux' },
      cleanup: 'OK',
    });
    assert.throws(() => assertValidReportSchema(missingFinding), /missing a finding/i);
  });
});

describe('RT-018: Proxy-safe & subclass-safe array/Uint8Array validation without throwing', () => {
  it('rejects revoked Proxy arrays and Proxy-wrapped Uint8Array without throwing', () => {
    const revArr = Proxy.revocable([], {});
    revArr.revoke();

    const obsRes1 = validateObservation({
      records: revArr.proxy,
      attachments: [],
      relations: [],
    });
    assert.equal(obsRes1.ok, false);

    const obsRes2 = validateObservation({
      records: [{ collection: 'c', id: '1', fields: { nested: revArr.proxy } }],
      attachments: [],
      relations: [],
    });
    assert.equal(obsRes2.ok, false);

    const revBytes = Proxy.revocable(new Uint8Array([1, 2, 3]), {});
    revBytes.revoke();
    const obsRes3 = validateObservation({
      records: [{ collection: 'c', id: '1', fields: {} }],
      attachments: [{ id: 'a1', owner: { collection: 'c', id: '1' }, bytes: revBytes.proxy }],
      relations: [],
    });
    assert.equal(obsRes3.ok, false);

    const expRes = validateExpected({
      records: revArr.proxy,
      attachments: [],
      relations: [],
    });
    assert.equal(expRes.ok, false);

    class SubArray extends Array {}
    const sub = new SubArray();
    const subRes = validateObservation({
      records: sub,
      attachments: [],
      relations: [],
    });
    assert.equal(subRes.ok, false);
  });
});

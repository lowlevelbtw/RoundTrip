import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assertValidReportSchema,
  runRecovery,
  verdictToExitCode,
  type Expected,
} from '../src/index.js';
import { createFixtureAdapter } from './fixture-app/adapter.js';
import { startFixtureServer, type FixtureMode } from './fixture-app/server.js';

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(THIS_DIR, '..', '..');
const EXPECTED_JSON_PATH = join(REPO_ROOT, 'fixtures', 'expected', 'expected.json');
const ATTACHMENT_BIN_PATH = join(REPO_ROOT, 'fixtures', 'expected', 'attachment.bin');

const ALLOWED_MODES: ReadonlySet<string> = new Set([
  'healthy',
  'drop-record',
  'corrupt-attachment',
]);

async function main(): Promise<void> {
  const modeArg = process.argv[2] ?? 'healthy';
  if (!ALLOWED_MODES.has(modeArg)) {
    console.error(`Usage: node build/examples/run.js [healthy|drop-record|corrupt-attachment]`);
    process.exitCode = 2;
    return;
  }
  const mode = modeArg as FixtureMode;
  const expected = JSON.parse(await readFile(EXPECTED_JSON_PATH, 'utf8')) as Expected;
  const server = await startFixtureServer(mode);
  try {
    const report = await runRecovery({
      id: `example-${mode}`,
      origin: server.origin,
      syntheticOnly: true,
      expected,
      adapter: createFixtureAdapter({ attachmentFilePath: ATTACHMENT_BIN_PATH }),
    });
    assertValidReportSchema(report);
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    process.exitCode = verdictToExitCode(report.verdict);
  } finally {
    await server.close();
  }
}

main().catch((err: unknown) => {
  console.error('Example runner failed:', err instanceof Error ? err.message : String(err));
  process.exitCode = 2;
});

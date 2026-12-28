/* Runnable from an installed roundtrip-sdk tarball. This is a fixed synthetic fixture. */
import { readFile } from 'node:fs/promises';
import { runRecovery, assertValidReportSchema, verdictToExitCode } from 'roundtrip-sdk';
import { createFixtureAdapter } from '../build/examples/fixture-app/adapter.js';
import { startFixtureServer } from '../build/examples/fixture-app/server.js';
import { fileURLToPath } from 'node:url';

const modes = ['healthy', 'drop-record', 'corrupt-attachment'];
const mode = process.argv[2] ?? 'healthy';
if (!modes.includes(mode) || process.argv.length > 3) {
  console.error('Usage: node scripts/packed-example.mjs [healthy|drop-record|corrupt-attachment]');
  process.exitCode = 2;
} else {
  try {
    const expected = JSON.parse(await readFile(new URL('../fixtures/expected/expected.json', import.meta.url), 'utf8'));
    const attachmentFilePath = fileURLToPath(new URL('../fixtures/expected/attachment.bin', import.meta.url));
    const server = await startFixtureServer(mode);
    try {
      const report = await runRecovery({
        id: `example-${mode}`, origin: server.origin, syntheticOnly: true, expected,
        adapter: createFixtureAdapter({ attachmentFilePath }),
      });
      assertValidReportSchema(report);
      process.stdout.write(JSON.stringify(report) + '\n');
      process.exitCode = verdictToExitCode(report.verdict);
    } finally {
      await server.close();
    }
  } catch {
    console.error('Fixture execution failed; no verified recovery report.');
    process.exitCode = 2;
  }
}

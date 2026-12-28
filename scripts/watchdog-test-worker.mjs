// Fixed synthetic fixture used only by local tests. Not packed or executable from the CLI.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
const dir = process.env.ROUNDTRIP_TEST_WITNESS;
if (!dir) process.exit(2);
if (process.argv[2] === 'invalid') {
  process.stdout.write('{"verdict":"PASS"}\n'); process.exitCode = 0;
} else if (process.argv[2] === 'oversize') {
  process.stdout.write('x'.repeat(300 * 1024));
  setInterval(() => {}, 100); // Let the bounded stdout actually reach the supervisor.
} else {
  const child = spawn(process.execPath, [fileURLToPath(new URL('./watchdog-test-descendant.mjs', import.meta.url))], {
    shell: false, stdio: ['ignore', 'inherit', 'inherit'],
  });
  writeFileSync(join(dir, 'leader'), String(process.pid));
  if (child.pid) writeFileSync(join(dir, 'descendant'), String(child.pid));
  for (;;) { /* synchronous hang: no event loop timer can terminate this worker */ }
}

import { renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const dir = process.env.ROUNDTRIP_TEST_WITNESS;
if (!dir) process.exit(2);
let n = 0;
const heartbeat = join(dir, 'heartbeat');
const pending = join(dir, 'heartbeat.pending');
function beat() {
  // The watchdog may kill us at any instruction. Never truncate the last
  // completed witness; replace it atomically after the next write completes.
  writeFileSync(pending, String(++n));
  renameSync(pending, heartbeat);
}
beat();
setInterval(beat, 20);

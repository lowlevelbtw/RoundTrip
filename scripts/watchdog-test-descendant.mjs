import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
const dir = process.env.ROUNDTRIP_TEST_WITNESS;
if (!dir) process.exit(2);
let n = 0;
setInterval(() => { writeFileSync(join(dir, 'heartbeat'), String(++n)); }, 20);

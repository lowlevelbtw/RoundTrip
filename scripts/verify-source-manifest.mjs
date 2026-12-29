import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync, writeFileSync } from 'node:fs';

const manifest = 'evidence/current-source-manifest-v1.sha256';
const args = process.argv.slice(2);
if (args.length > 1 || (args.length === 1 && args[0] !== '--write')) {
  console.error('Usage: node scripts/verify-source-manifest.mjs [--write]');
  process.exit(1);
}
try {
  const roots = execFileSync('git', ['rev-parse', '--show-prefix'], { encoding: 'utf8' });
  if (roots.trim() !== '') throw new Error('Run from the checkout root');
  const paths = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
    .split('\0').filter(Boolean);
  if (new Set(paths).size !== paths.length) throw new Error('Duplicate tracked paths');
  if (!paths.includes(manifest)) throw new Error('Manifest must be tracked/staged');
  const checked = paths.filter(path => path !== manifest).sort();
  for (const path of checked) {
    if (!/^[A-Za-z0-9._/-]+$/.test(path) || path.split('/').some(part => part === '.' || part === '..' || !part)) {
      throw new Error('Unsupported manifest path');
    }
  }
  const expected = checked.map(path => {
    // Gitlinks are directories in a populated checkout and symlinks are never
    // regular files under lstat. Fail closed for either instead of hashing a target.
    if (!lstatSync(path).isFile()) throw new Error('Not a tracked regular file: ' + path);
    const hash = createHash('sha256').update(readFileSync(path)).digest('hex');
    return hash + '  ' + path + '\n';
  }).join('');
  if (!lstatSync(manifest).isFile()) throw new Error('Manifest is not a regular file');
  if (args[0] === '--write') {
    writeFileSync(manifest, expected, 'utf8');
    console.log('Wrote source manifest v1 for ' + checked.length + ' tracked files');
  } else {
    if (!readFileSync(manifest).equals(Buffer.from(expected, 'utf8'))) {
      throw new Error('Manifest path inventory or file hashes differ; review changes before regenerating');
    }
    console.log('Verified source manifest v1: ' + checked.length + ' tracked files, no mismatches');
  }
} catch (error) {
  console.error('Source manifest verification failed:', String(error.message));
  process.exitCode = 1;
}

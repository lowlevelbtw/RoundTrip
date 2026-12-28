import assert from 'node:assert/strict';
import { symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  cleanupOwnedWorkspace,
  createOwnedWorkspace,
  verifyAndHashArtifact,
} from '../../src/artifacts.js';
import { LIMITS } from '../../src/limits.js';

describe('Artifacts safety: owned workspace, symlink rejection, and size bounds (T20/T24)', () => {
  it('creates owned temp dir, verifies regular file, and cleans up safely', async () => {
    const ws = await createOwnedWorkspace();
    try {
      await writeFile(ws.artifactPath, new Uint8Array([1, 2, 3, 4]));
      const info = await verifyAndHashArtifact(ws.artifactPath);
      assert.equal(info.size, 4);
      assert.match(info.sha256, /^[0-9a-f]{64}$/);
    } finally {
      await cleanupOwnedWorkspace(ws);
    }
  });

  it('rejects empty 0-byte artifact', async () => {
    const ws = await createOwnedWorkspace();
    try {
      await writeFile(ws.artifactPath, new Uint8Array(0));
      await assert.rejects(() => verifyAndHashArtifact(ws.artifactPath), /empty/);
    } finally {
      await cleanupOwnedWorkspace(ws);
    }
  });

  it('rejects artifact exceeding maxBytes', async () => {
    const ws = await createOwnedWorkspace();
    try {
      await writeFile(ws.artifactPath, new Uint8Array(1024));
      await assert.rejects(() => verifyAndHashArtifact(ws.artifactPath, 512), /exceeds/);
    } finally {
      await cleanupOwnedWorkspace(ws);
    }
  });

  it('rejects symlink at artifactPath', async () => {
    const ws = await createOwnedWorkspace();
    try {
      const target = join(ws.dir, 'real.bin');
      await writeFile(target, new Uint8Array([9, 8, 7]));
      await symlink(target, ws.artifactPath);
      await assert.rejects(() => verifyAndHashArtifact(ws.artifactPath, LIMITS.MAX_BACKUP_BYTES), /symbolic link/);
    } finally {
      await cleanupOwnedWorkspace(ws);
    }
  });

  it('refuses to delete a directory not created by RoundTrip runner', async () => {
    await assert.rejects(
      () => cleanupOwnedWorkspace({ dir: tmpdir(), artifactPath: join(tmpdir(), 'backup.bin') }),
      /Refusing to remove/,
    );
  });
});

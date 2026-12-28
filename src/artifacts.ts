import { createHash } from 'node:crypto';
import { constants as fsConstants } from 'node:fs';
import { chmod, lstat, mkdtemp, open, rm, type FileHandle } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { LIMITS } from './limits.js';

export interface OwnedWorkspace {
  readonly dir: string;
  readonly artifactPath: string;
}

export interface VerifiedArtifact {
  readonly size: number;
  readonly sha256: string;
}

/**
 * Thrown when an artifact is proven missing (ENOENT), replaced by a symlink/non-file,
 * empty, oversized, or altered during verification (RT-007 / RT-016).
 * Unexpected OS/permission errors (e.g. EACCES, EIO) are NOT wrapped as ArtifactTamperedError.
 */
export class ArtifactTamperedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ArtifactTamperedError';
  }
}

const FIXED_ARTIFACT_FILENAME = 'backup.bin';
const ownedDirectories = new Set<string>();

export async function createOwnedWorkspace(): Promise<OwnedWorkspace> {
  const dir = await mkdtemp(join(tmpdir(), 'roundtrip-'));
  const resolvedDir = resolve(dir);
  try {
    await chmod(resolvedDir, 0o700);
  } catch {
    // Best-effort permissions on platforms where chmod is a no-op (e.g., Windows)
  }
  ownedDirectories.add(resolvedDir);
  return {
    dir: resolvedDir,
    artifactPath: join(resolvedDir, FIXED_ARTIFACT_FILENAME),
  };
}

function getErrnoCode(err: unknown): string | undefined {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const code = (err as { code?: unknown }).code;
    return typeof code === 'string' ? code : undefined;
  }
  return undefined;
}

/**
 * Verify and SHA-256 hash an artifact using O_NOFOLLOW + fstat + bounded chunked read
 * on the opened file handle to eliminate lstat/readFile TOCTOU races and unbounded reads (RT-016).
 */
export async function verifyAndHashArtifact(
  artifactPath: string,
  maxBytes: number = LIMITS.MAX_BACKUP_BYTES,
): Promise<VerifiedArtifact> {
  // Fast pre-check via lstat for platforms where O_NOFOLLOW is 0 (e.g., Windows)
  let lst;
  try {
    lst = await lstat(artifactPath);
  } catch (err) {
    if (getErrnoCode(err) === 'ENOENT') {
      throw new ArtifactTamperedError('Artifact file was removed');
    }
    throw err;
  }
  if (lst.isSymbolicLink()) {
    throw new ArtifactTamperedError('Artifact path must not be a symbolic link');
  }
  if (!lst.isFile()) {
    throw new ArtifactTamperedError('Artifact path must be a regular file');
  }

  const flags = fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW ?? 0);
  let fh: FileHandle;
  try {
    fh = await open(artifactPath, flags);
  } catch (err) {
    const code = getErrnoCode(err);
    if (code === 'ENOENT') {
      throw new ArtifactTamperedError('Artifact file was removed');
    }
    if (code === 'ELOOP') {
      throw new ArtifactTamperedError('Artifact path must not be a symbolic link');
    }
    throw err;
  }

  try {
    const st = await fh.stat();
    if (!st.isFile()) {
      throw new ArtifactTamperedError('Artifact path must be a regular file');
    }
    if (st.size <= 0) {
      throw new ArtifactTamperedError('Artifact file is empty');
    }
    if (st.size > maxBytes) {
      throw new ArtifactTamperedError(`Artifact file exceeds ${maxBytes} bytes`);
    }

    // Bounded chunked read directly from the verified file handle (never reads > maxBytes + 1)
    const hash = createHash('sha256');
    const chunk = Buffer.allocUnsafe(64 * 1024);
    let totalRead = 0;
    while (true) {
      const toRead = Math.min(chunk.byteLength, maxBytes - totalRead + 1);
      const { bytesRead } = await fh.read(chunk, 0, toRead, totalRead);
      if (bytesRead === 0) {
        break;
      }
      totalRead += bytesRead;
      if (totalRead > maxBytes) {
        throw new ArtifactTamperedError(`Artifact file exceeded ${maxBytes} bytes during read`);
      }
      hash.update(chunk.subarray(0, bytesRead));
    }

    if (totalRead !== st.size || totalRead <= 0) {
      throw new ArtifactTamperedError('Artifact size changed or became empty during read');
    }

    return { size: totalRead, sha256: hash.digest('hex') };
  } finally {
    await fh.close().catch(() => {});
  }
}

export async function cleanupOwnedWorkspace(workspace: OwnedWorkspace): Promise<void> {
  const resolvedDir = resolve(workspace.dir);
  if (!ownedDirectories.has(resolvedDir)) {
    throw new Error('Refusing to remove directory not created by RoundTrip runner');
  }
  await rm(resolvedDir, { recursive: true, force: false });
  ownedDirectories.delete(resolvedDir);
}

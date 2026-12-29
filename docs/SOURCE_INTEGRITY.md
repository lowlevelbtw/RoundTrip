# Source/evidence integrity manifest v1

[evidence/current-source-manifest-v1.sha256](../evidence/current-source-manifest-v1.sha256)
is the current repository inventory. It hashes the exact bytes of all
Git-tracked regular files, including source, configurations, original
handoff, synthetic fixtures, documentation, tests and preserved evidence,
excluding only itself (to avoid a self-referential digest). There is no
dependence on tarball inventory, untracked build outputs, node_modules or
browser downloads. Checksums prove byte identity within the scope, not
authenticity of authorship, semantic correctness or recovery guarantees.

From a regular Git checkout at repository root, before installing dependencies:

```sh
node scripts/verify-source-manifest.mjs
```

The verifier also compares the manifest's unique paths with `git ls-files`
and rejects omitted/extra entries, mismatched bytes, submodules/symlinks or
unsafe path names. The same command runs on both native CI platforms. The
repository's tracked bytes are not rewritten by Git line-ending conversion
(`.gitattributes` uses `* -text`).

To update the inventory for a change, stage intended new or removed files
first (do not stage generated outputs), regenerate from the actual working
tree, stage the new manifest, review the resulting diff and verify:

```sh
node scripts/verify-source-manifest.mjs --write
git add evidence/current-source-manifest-v1.sha256
node scripts/verify-source-manifest.mjs
```

The initial verification independently re-read every file of the previous
166-file source tree from immutable Git blobs and checked their exact
SHA-256 Git object identities. New and edited file hashes were computed
from their final content. The final complete inventory is checked on
checkout by the CI verifier; CI does not publish.

Historical `evidence/manifest.sha256` is unchanged: it describes the earlier
alpha.6 archive, not the current tree. The original v0.1 handoff retains its
own manifest under `docs/historical/roundtrip-handoff-v0.1`; earlier evidence
is not regenerated. A consumer package is separately validated during
`npm run test:consumer` for its own contents.

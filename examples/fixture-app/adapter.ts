import type { Download, Page } from 'playwright';
import type { Adapter, Observation } from '../../src/index.js';

export interface FixtureAdapterOptions {
  attachmentFilePath: string;
  skipNoteOnSeed?: boolean;
  emptyAttachmentOnSeed?: boolean;
}

/**
 * Explicit trusted application adapter for the RoundTrip synthetic fixture app.
 * - Seeds strictly through the app's real UI controls.
 * - Exports via the real Export button with download event subscribed before click.
 * - Imports via the real <input type="file"> and Import button, waiting for explicit persisted status.
 * - Inspects IndexedDB independently (never calling exporter or returning expected.json).
 */
export function createFixtureAdapter(options: FixtureAdapterOptions): Adapter {
  return {
    async assertPristine(page: Page): Promise<boolean> {
      await page.waitForSelector('#status[data-ready="true"]');
      const count = await page.evaluate(async () => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const req = indexedDB.open('roundtrip_fixture_db', 1);
          req.onupgradeneeded = () => {
            const d = req.result;
            if (!d.objectStoreNames.contains('records')) {
              d.createObjectStore('records', { keyPath: ['collection', 'id'] });
            }
            if (!d.objectStoreNames.contains('attachments')) {
              d.createObjectStore('attachments', { keyPath: 'id' });
            }
            if (!d.objectStoreNames.contains('relations')) {
              d.createObjectStore('relations', { autoIncrement: true });
            }
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
        try {
          const tx = db.transaction(['records', 'attachments', 'relations'], 'readonly');
          const countStore = (name: string) =>
            new Promise<number>((res, rej) => {
              const r = tx.objectStore(name).count();
              r.onsuccess = () => res(r.result);
              r.onerror = () => rej(r.error);
            });
          const [r, a, rel] = await Promise.all([
            countStore('records'),
            countStore('attachments'),
            countStore('relations'),
          ]);
          return r + a + rel;
        } finally {
          db.close();
        }
      });
      return count === 0;
    },

    async seed(page: Page): Promise<void> {
      await page.waitForSelector('#status[data-ready="true"]');

      // 1. Seed notebook via UI
      await page.fill('#nb-id', 'n-01');
      await page.fill('#nb-title', 'Synthetic notebook');
      await page.click('#add-notebook-btn');
      await page.waitForFunction(
        () => document.getElementById('status')?.textContent === 'notebook-added',
      );

      // 2. Seed note via UI (unless deliberate T04 variant omits it)
      if (!options.skipNoteOnSeed) {
        await page.fill('#note-id', 'note-001');
        await page.fill(
          '#note-fields-json',
          JSON.stringify({
            title: 'नमस्ते',
            text: 'cafe\u0301\n🧪',
            labels: ['a', 'b'],
            archived: false,
            count: 0,
            nullable: null,
            identifier: '00123',
          }),
        );
        await page.click('#add-note-btn');
        await page.waitForFunction(
          () => document.getElementById('status')?.textContent === 'note-added',
        );
      }

      // 3. Seed binary attachment via real <input type="file">
      await page.fill('#att-id', 'att-01');
      await page.fill('#att-owner-col', 'notes');
      await page.fill('#att-owner-id', 'note-001');
      if (!options.emptyAttachmentOnSeed) {
        await page.setInputFiles('#att-file', options.attachmentFilePath);
      }
      await page.click('#add-att-btn');
      await page.waitForFunction(
        () => document.getElementById('status')?.textContent === 'attachment-added',
      );

      // 4. Seed relation via UI
      await page.fill(
        '#rel-json',
        JSON.stringify({
          from: { collection: 'notes', id: 'note-001' },
          kind: 'belongs-to',
          to: { collection: 'notebooks', id: 'n-01' },
        }),
      );
      await page.click('#add-rel-btn');
      await page.waitForFunction(
        () => document.getElementById('status')?.textContent === 'relation-added',
      );
    },

    async inspect(page: Page): Promise<Observation> {
      await page.waitForSelector('#status[data-ready="true"]');
      const raw = await page.evaluate(async () => {
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const req = indexedDB.open('roundtrip_fixture_db', 1);
          req.onupgradeneeded = () => {
            const d = req.result;
            if (!d.objectStoreNames.contains('records')) {
              d.createObjectStore('records', { keyPath: ['collection', 'id'] });
            }
            if (!d.objectStoreNames.contains('attachments')) {
              d.createObjectStore('attachments', { keyPath: 'id' });
            }
            if (!d.objectStoreNames.contains('relations')) {
              d.createObjectStore('relations', { autoIncrement: true });
            }
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
        try {
          const tx = db.transaction(['records', 'attachments', 'relations'], 'readonly');
          const readStore = <T>(name: string) =>
            new Promise<T[]>((res, rej) => {
              const r = tx.objectStore(name).getAll();
              r.onsuccess = () => res(r.result as T[]);
              r.onerror = () => rej(r.error);
            });
          const [records, attachments, relations] = await Promise.all([
            readStore<{ collection: string; id: string; fields: Record<string, unknown> }>('records'),
            readStore<{ id: string; owner: { collection: string; id: string }; bytes: Uint8Array }>('attachments'),
            readStore<{ from: { collection: string; id: string }; kind: string; to: { collection: string; id: string } }>('relations'),
          ]);
          return {
            records,
            attachments: attachments.map((a) => ({
              id: a.id,
              owner: a.owner,
              bytesArray: Array.from(new Uint8Array(a.bytes)),
            })),
            relations,
          };
        } finally {
          db.close();
        }
      });

      return {
        records: raw.records as Observation['records'],
        attachments: raw.attachments.map((a) => ({
          id: a.id,
          owner: a.owner,
          bytes: new Uint8Array(a.bytesArray),
        })),
        relations: raw.relations,
      };
    },

    async exportBackup(page: Page): Promise<Download> {
      const downloadPromise = page.waitForEvent('download');
      await page.click('#export-btn');
      return downloadPromise;
    },

    async importBackup(page: Page, absolutePath: string): Promise<void> {
      await page.waitForSelector('#status[data-ready="true"]');
      await page.setInputFiles('#import-file', absolutePath);
      await page.click('#import-btn');
      await page.waitForFunction(
        () => document.getElementById('status')?.textContent === 'import-complete',
      );
    },
  };
}

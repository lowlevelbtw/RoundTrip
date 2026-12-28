import type { Page, Download } from 'playwright';
import { LIMITS, type Adapter, type Json, type Observation } from '../../src/index.js';

const ARRAY_KEYS = ['sources', 'packs', 'drafts', 'attempts', 'review', 'notebook'] as const;
const OTHER_COLLECTIONS = ['packs', 'drafts', 'attempts', 'review', 'notebook'] as const;

function plainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

/** Independently project only the actual source library; no ID remapping or export-derived oracle. */
export function projectSourceWorkspace(raw: unknown): Observation {
  if (!plainObject(raw) || !Array.isArray(raw['sources'])) throw new Error('Invalid workspace observation');
  for (const key of OTHER_COLLECTIONS) {
    const collection = raw[key];
    if (!Array.isArray(collection) || collection.length !== 0) {
      throw new Error('Unexpected nonfixture workspace data; source-only case is unverified');
    }
  }
  if (raw['session'] !== null) throw new Error('Unexpected active workspace session');
  const sources = raw['sources'];
  if (sources.length > LIMITS.MAX_ATTACHMENTS || sources.length > LIMITS.MAX_RECORDS) {
    throw new Error('Source count exceeds RoundTrip observation limits');
  }
  const records: Observation['records'] = [], attachments: Observation['attachments'] = [];
  let totalBytes = 0;
  for (const source of sources) {
    if (!plainObject(source) || typeof source['id'] !== 'string' || source['id'].length === 0 ||
      typeof source['name'] !== 'string' || typeof source['type'] !== 'string' ||
      typeof source['size'] !== 'number' || typeof source['hash'] !== 'string' || typeof source['data'] !== 'string') {
      throw new Error('Invalid source record');
    }
    const id = source['id'], data = source['data'];
    const fields = Object.fromEntries(Object.entries(source).filter(([key]) => key !== 'id' && key !== 'data'));
    if (data.length > 4 * Math.ceil(LIMITS.MAX_ATTACHMENT_BYTES / 3) ||
      data.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(data)) {
      throw new Error('Source bytes exceed limits or have invalid base64');
    }
    const buffer = Buffer.from(data, 'base64');
    if (buffer.toString('base64') !== data || buffer.length > LIMITS.MAX_ATTACHMENT_BYTES) {
      throw new Error('Source bytes are not canonical base64 or exceed limits');
    }
    totalBytes += buffer.length;
    if (totalBytes > LIMITS.MAX_TOTAL_ATTACHMENT_BYTES) throw new Error('Source bytes exceed aggregate limit');
    records.push({ collection: 'sources', id, fields: fields as Record<string, Json> });
    attachments.push({ id, owner: { collection: 'sources', id }, bytes: new Uint8Array(buffer) });
  }
  return { records, attachments, relations: [] };
}

async function ready(page: Page): Promise<void> {
  await page.waitForFunction(() => document.getElementById('storage-summary')?.textContent?.startsWith('Saved in this browser') === true);
}

async function observe(page: Page): Promise<Observation> {
  await ready(page);
  const raw = await page.evaluate((arrayKeys) => new Promise<Record<string, unknown>>((resolve, reject) => {
    // Read the app's actual persisted state, independently of its backup encoder.
    const request = indexedDB.open('exam-engine-workspace');
    request.onupgradeneeded = () => {
      request.transaction?.abort();
      reject(new Error('Expected existing RecallForge database'));
    };
    request.onerror = () => reject(new Error('Could not read RecallForge database'));
    request.onblocked = () => reject(new Error('Database open blocked'));
    request.onsuccess = () => {
      const db = request.result, result: Record<string, unknown> = Object.create(null);
      try {
        const tx = db.transaction('workspace', 'readonly');
        tx.oncomplete = () => { db.close(); resolve(result); };
        tx.onabort = tx.onerror = () => { db.close(); reject(new Error('Workspace read failed')); };
        for (const key of [...arrayKeys, 'session']) {
          const query = tx.objectStore('workspace').get(key);
          query.onsuccess = () => { result[key] = query.result; };
        }
      } catch {
        db.close();
        reject(new Error('Workspace unavailable'));
      }
    };
  }), ARRAY_KEYS);
  return projectSourceWorkspace(raw);
}

async function settings(page: Page): Promise<void> {
  await ready(page);
  await page.locator('[data-nav="settings"]').click();
  await page.locator('#backup-export-form').waitFor({ state: 'visible' });
}

async function replaceFromFileUI(page: Page, absolutePath: string): Promise<void> {
  await settings(page);
  await page.locator('#backup-input').setInputFiles(absolutePath);
  await page.locator('#backup-preview [data-restore="replace"]').click();
  const confirmation = page.getByRole('dialog', { name: 'Confirm action' });
  await confirmation.getByRole('button', { name: 'Continue', exact: true }).click();
  await page.waitForFunction(() => {
    const preview = document.getElementById('backup-preview');
    const status = document.getElementById('save-status');
    const file = document.getElementById('backup-input') as HTMLInputElement | null;
    return preview?.hidden === true && file?.value === '' &&
      status?.textContent?.startsWith('Backup restored:') === true && !status.classList.contains('error');
  });
}

export function createRecallForgeAdapter(seedFixtureAbsolutePath: string): Adapter {
  return {
    async assertPristine(page) {
      return (await observe(page)).records.length === 0;
    },
    async seed(page) {
      // Initial independently authored trusted literal fixture with stable IDs;
      // import via the actual app UI rather than writing IndexedDB directly.
      await replaceFromFileUI(page, seedFixtureAbsolutePath);
    },
    inspect: observe,
    async exportBackup(page): Promise<Download> {
      await settings(page);
      // Leave password fields empty for the app's supported plaintext mode.
      const download = page.waitForEvent('download');
      download.catch(() => {});
      await page.getByRole('button', { name: 'Download backup', exact: true }).click();
      return download;
    },
    importBackup: replaceFromFileUI,
  };
}

import type { Page } from 'playwright';
import type { Adapter } from '../../src/index.js';
import { createFixtureAdapter, type FixtureAdapterOptions } from './adapter.js';

/** Trusted example adapter: exercise actual file selection and visible terminal UI.
 * A timeout, page error or unrecognized status is never an application rejection. */
export interface FixtureContractAdapter extends Adapter {
  attemptImport(page: Page, absolutePath: string): Promise<'accepted' | 'rejected'>;
}

export function createFixtureContractAdapter(options: FixtureAdapterOptions): FixtureContractAdapter {
  const base = createFixtureAdapter(options);
  return {
    ...base,
    async attemptImport(page: Page, absolutePath: string): Promise<'accepted' | 'rejected'> {
      await page.waitForSelector('#status[data-ready="true"]');
      await page.setInputFiles('#import-file', absolutePath);
      await page.click('#import-btn');
      await page.waitForFunction(() => {
        const status = document.getElementById('status');
        return status?.getAttribute('data-ready') === 'true' &&
          ['import-complete', 'import-rejected', 'import-error'].includes(status.textContent ?? '');
      });
      const outcome = await page.locator('#status').textContent();
      if (outcome === 'import-complete') return 'accepted';
      if (outcome === 'import-rejected') return 'rejected';
      throw new Error('Fixture import did not report an accepted or rejected outcome');
    },
  };
}

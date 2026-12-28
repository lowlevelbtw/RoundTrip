// Real browser preflight: no fallback, altered sandbox flag or synthetic browser.
import { chromium } from 'playwright';
let browser;
try {
  browser = await chromium.launch({ headless: true, chromiumSandbox: true, timeout: 15_000 });
  const page = await browser.newPage();
  await page.goto('about:blank', {timeout: 5_000});
  console.log(JSON.stringify({kind:'browser-preflight', status:'PASS', browser:browser.version(), platform:process.platform, sandboxRequested:true}));
} catch (error) {
  // This diagnostic runs only the trusted synthetic CI process. Expose the real
  // launch error to avoid mistaking missing/blocked browser setup for test failures.
  console.error('Genuine sandboxed Chromium preflight failed:', error);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
}

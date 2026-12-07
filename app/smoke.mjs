// Headless smoke test: loads the app in installed Chrome, collects errors, screenshots, exercises inputs.
// Run: node smoke.mjs [url]
import { chromium } from 'playwright-core';
const url = process.argv[2] ?? 'http://localhost:4173/';
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
await page.goto(url);
await page.waitForFunction(() => /Updated in/.test(document.getElementById('status')?.textContent ?? ''), null, { timeout: 45000 })
  .catch(async () => { console.log('TIMEOUT status=', await page.evaluate(() => document.getElementById('status').textContent), errors); await page.screenshot({ path: 'smoke-fail.png' }); process.exit(1); });
const read = () => page.evaluate(() => ({
  status: document.getElementById('status').textContent,
  plot: document.getElementById('plotInfo').innerText.replace(/\n/g, ' | '),
  limits: document.getElementById('limits').innerText.replace(/\n/g, ' | '),
  a: document.querySelector('#card-tower [data-k=nums]').innerText.replace(/\n/g, ' '),
  aBadge: document.querySelector('#card-tower [data-k=badge]').textContent,
  b: document.querySelector('#card-slab [data-k=nums]').innerText.replace(/\n/g, ' '),
  bBadge: document.querySelector('#card-slab [data-k=badge]').textContent,
  fails: [...document.querySelectorAll('.checks .bad')].map((e) => e.parentElement.innerText),
}));
console.log('DEMO', JSON.stringify(await read(), null, 1));
await page.waitForTimeout(2500);
await page.screenshot({ path: 'smoke-demo.png' });
await page.fill('#roadWidth', '8'); await page.waitForTimeout(800);
console.log('ROAD 8m', JSON.stringify(await read(), null, 1));
await page.fill('#roadWidth', '30'); await page.waitForTimeout(800);
await page.check('input[name=type][value=office]'); await page.waitForTimeout(800);
console.log('OFFICE 30m', JSON.stringify(await read(), null, 1));
await page.check('input[name=book][value=low]'); await page.waitForTimeout(800);
await page.screenshot({ path: 'smoke-low.png' });
console.log('ERRORS', errors);
await browser.close();

// Compare the working tree with a trusted, local loops.js in the same browser.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, webkit } = require('playwright');

const root = path.join(__dirname, '..');
const baseline = process.argv[2];
assert(baseline && fs.statSync(baseline).isFile(), 'Supply a trusted local reference loops.js');
const trials = 15;
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

async function firstPlay(browser, reference) {
  const page = await browser.newPage({ serviceWorkers: 'block' });
  page.setDefaultTimeout(5000);
  try {
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== 'https://player.test') return route.abort();
      const file = reference && url.pathname === '/loops.js' ? baseline : path.join(root, url.pathname);
      return route.fulfill({ path: file });
    });
    await page.goto('https://player.test/index.html');
    await page.evaluate(() => {
      const level = document.getElementById('level');
      level.value = '0';
      level.dispatchEvent(new Event('input'));
      const original = AudioBufferSourceNode.prototype.start;
      let start;
      document.getElementById('toggle').addEventListener('click', () => { start = performance.now(); }, true);
      window.buffers = [];
      AudioBufferSourceNode.prototype.start = function (...args) {
        const value = original.apply(this, args);
        window.firstPlayMs ??= performance.now() - start;
        window.buffers.push(this.buffer);
        return value;
      };
    });
    await page.press('#toggle', 'Enter');
    await page.waitForFunction(() => window.buffers.length === 1);
    for (const value of ['1', '2']) await page.selectOption('#loop', value);
    return await page.evaluate(async () => {
      const audio = [];
      for (const buffer of window.buffers) {
        const bytes = buffer.getChannelData(0);
        const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
        audio.push([buffer.sampleRate, buffer.numberOfChannels, ...digest]);
      }
      return { ms: window.firstPlayMs, audio };
    });
  } finally {
    await page.close();
  }
}

async function check(engine) {
  const browser = await engine.launch({ headless: true });
  const reference = [];
  const current = [];
  try {
    let audio;
    for (let i = 0; i < trials; i++) {
      for (const original of i % 2 ? [false, true] : [true, false]) {
        const result = await firstPlay(browser, original);
        assert.equal(result.audio.length, 3);
        audio ??= result.audio;
        assert.deepEqual(result.audio, audio, 'Audio samples changed in ' + engine.name());
        (original ? reference : current).push(result.ms);
      }
    }
  } finally {
    await browser.close();
  }
  console.log(engine.name(), 'reference ms', median(reference), 'current ms', median(current), 'samples match');
  assert(median(current) <= median(reference) * 1.2, 'First playback slowed by over 20 percent');
}

(async () => {
  for (const engine of [chromium, webkit]) await check(engine);
})();

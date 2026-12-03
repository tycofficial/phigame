const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => {
      const request = window.requestAnimationFrame.bind(window);
      const cancel = window.cancelAnimationFrame.bind(window);
      const pending = new Set();
      let frames = 0;
      window.requestAnimationFrame = callback => {
        const id = request(time => {
          pending.delete(id);
          frames++;
          callback(time);
        });
        pending.add(id);
        return id;
      };
      window.cancelAnimationFrame = id => {
        pending.delete(id);
        cancel(id);
      };
      window.sampleFrames = async () => {
        const before = frames;
        for (let i = 0; i < 12; i++) await new Promise(request);
        return {frames: frames - before, pending: pending.size};
      };
    });
    await page.goto(process.argv[2]);
    await page.locator('#loading').waitFor({state: 'hidden'});
    const sample = () => page.evaluate(() => window.sampleFrames());
    const idle = async () => assert.deepEqual(await sample(), {frames: 0, pending: 0});
    const active = async () => {
      const result = await sample();
      assert.equal(result.pending, 1);
      assert.ok(result.frames >= 11 && result.frames <= 13, JSON.stringify(result));
    };
    const visibility = hidden => page.evaluate(value => {
      Object.defineProperty(document, 'hidden', {value, configurable: true});
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
    await active();
    await page.locator('#pause').click();
    await idle();
    await visibility(true);
    await visibility(false);
    await idle();
    await page.locator('#resume').click();
    await active();
    await page.locator('#settings').click();
    await idle();
    await page.locator('#closeSettings').click();
    await active();
    await visibility(true);
    await idle();
    await visibility(false);
    await visibility(false);
    await active();
    assert.deepEqual(errors, []);
    console.log('Pause, settings, backgrounding and repeated resume passed.');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });

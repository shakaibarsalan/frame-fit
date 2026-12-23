// Opens the demo page in Chrome with the sample face and looks at where the frame lands.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright-core';
import { serve } from './serve.js';

let server, browser, page;
const sent = [];

before(async () => {
  server = await serve();
  browser = await chromium.launch({ channel: 'chrome', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on('request', (request) => sent.push({ method: request.method(), url: request.url() }));
  page.on('pageerror', (error) => { throw error; });
  await page.goto(`http://localhost:${server.address().port}/`);
  await page.evaluate(() => {
    window.drawn = [];
    document.addEventListener('frame-fit:drawn', (event) => window.drawn.push(event.detail));
  });
});
after(async () => {
  await browser?.close();
  server?.close();
});
const latest = () => page.evaluate(() => window.drawn.at(-1));

test('puts every frame on the sample face in its real width', { timeout: 60_000 }, async () => {
  await page.click('[data-open]');
  await page.click('[data-do="sample"]');
  await page.waitForFunction(() => window.drawn.length > 0, null, { timeout: 45_000 });
  const frames = { Aviator: 140, Square: 134, Round: 129, 'Cat eye': 136 };
  for (const [name, width] of Object.entries(frames)) {
    await page.click(`.frame-fit__frame:has-text("${name}")`);
    await page.waitForFunction((wanted) => window.drawn.at(-1).frame === wanted, name, { timeout: 5_000 });
    const { face, spot } = await latest();
    const drawn = spot.width / Math.cos(face.turn) / face.pxPerMm;
    assert.ok(Math.abs(drawn - width) < 0.01, `${name} is drawn ${drawn} mm wide, expected ${width}`);
  }
  const { face, spot } = await latest();
  assert.ok(face.pupils > 52 && face.pupils < 76, `the eyes are ${face.pupils.toFixed(1)} mm apart`);
  assert.ok(Math.abs(face.roll) < 0.2 && Math.abs(face.turn) < 0.45);
  assert.ok(spot.x > 250 && spot.x < 550 && spot.y > 250 && spot.y < 600, `middle of the frame at ${spot.x}, ${spot.y}`);
  assert.notEqual(await page.textContent('.frame-fit__status'), '');
});

test('the camera view starts, says when there is no face, and stops when the window is closed', { timeout: 45_000 }, async () => {
  await page.click('[data-do="camera"]'); // Chrome's test camera shows a moving pattern, not a face
  await page.waitForSelector('.frame-fit__status[data-state="noFace"]', { timeout: 30_000 });
  const track = await page.evaluateHandle(() => document.querySelector('frame-fit').video.srcObject.getTracks()[0]);
  assert.equal(await track.evaluate((t) => t.readyState), 'live');
  await page.click('[data-do="close"]');
  await page.waitForFunction((t) => t.readyState === 'ended', track, { timeout: 2_000 });
});

test('sends nothing: every request only fetches files', () => {
  assert.deepEqual(sent.filter(({ method }) => method !== 'GET'), []);
  const hosts = new Set(sent.map(({ url }) => new URL(url)).filter((url) => url.protocol.startsWith('http')).map((url) => url.hostname));
  assert.deepEqual([...hosts].sort(), ['cdn.jsdelivr.net', 'localhost', 'storage.googleapis.com']);
});

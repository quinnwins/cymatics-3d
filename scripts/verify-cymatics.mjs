import assert from 'node:assert/strict';
import fs from 'node:fs';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const screenshot = 'qa_screenshots/cymatics-live-verified.png';
const playButton = '#btn-play-pause';

async function verifyStudio(page) {
  await page.waitForSelector(playButton, { visible: true });
  assert.equal(await page.evaluate(() => window.__audioEngine.getIsPlaying()), false, 'Unexpected autoplay');

  for (const playing of [true, false, true]) {
    await page.click(playButton);
    await page.waitForFunction(expected => {
      const audio = window.__audioEngine;
      const level = audio.getAudioBands().rms;
      return audio.getIsPlaying() === expected && (expected ? level > 0.001 : level === 0);
    }, { timeout: 15000 }, playing).catch(cause => {
      throw new Error(`Player did not reach ${playing ? 'audible playback' : 'a silent pause'} after clicking`, { cause });
    });
  }

  // Inspect the composited screenshot. WebGL can discard its drawing buffer
  // after presenting a frame, and a canvas can exist without showing anything.
  await page.mouse.move(0, 0);
  // Puppeteer returns early for base64 captures. Verify the file CI uploads.
  await page.screenshot({ path: screenshot });
  const png = fs.readFileSync(screenshot, 'base64');
  const litPixels = await page.evaluate(async data => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + data;
    await image.decode();
    const ctx = new OffscreenCanvas(64, 64).getContext('2d');
    const stage = document.querySelector('#center-viewport-overlay').getBoundingClientRect();
    ctx.drawImage(image, stage.x, stage.y, stage.width, stage.height, 0, 0, 64, 64);
    const pixels = ctx.getImageData(0, 0, 64, 64).data;
    let count = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) > 140) count++;
    }
    return count;
  }, png);
  assert.ok(litPixels > 100 && litPixels < 4000, 'Expected a visible 3D scene against a dark background');
  console.log('Play, pause, resume and visible scene verified. Screenshot saved to', screenshot);
}

// Optional online smoke check: node scripts/verify-cymatics.mjs --providers
async function verifyProviders(page) {
  await page.click('#tab-source-apple');
  await page.waitForSelector('.btn-apple-track-card', { visible: true });
  await page.type('#apple-search-input', 'Midnight City M83');
  await page.keyboard.press('Enter');
  const song = '.btn-apple-track-card[data-stream-id="apple-1674217008"]';
  await page.waitForSelector(song, { visible: true });
  await page.click(song);
  await page.waitForFunction(() => {
    const audio = window.__audioEngine;
    const clip = audio.getAudioElement();
    return audio.getMode() === 'apple-music' && audio.getActiveStreamingTrack()?.appleMusicId === '1674217008'
      && !clip.paused && clip.currentTime > 0.5 && new URL(clip.currentSrc).hostname.endsWith('.apple.com')
      && audio.getAudioBands().rms === 0;
  });
  await page.click(playButton);
  await page.waitForFunction(() => !window.__audioEngine.getIsPlaying());
  console.log('Apple Music search, preview progression and pause verified.');

  await page.click('#tab-source-spotify');
  const pick = '.btn-spotify-track-card';
  const id = await page.$eval(pick, button => button.dataset.track);
  await page.click(pick);
  const frame = await page.waitForFrame(f => f.url().split('?')[0] === 'https://open.spotify.com/embed/track/' + id);
  const play = 'button[aria-label="Play"]';
  const pause = 'button[aria-label="Pause"]';
  // The embedded page can show its button before its scripts have loaded.
  await frame.waitForFunction(() => document.readyState === 'complete');
  await Promise.all([
    page.waitForResponse(response => response.ok() && new URL(response.url()).hostname === 'p.scdn.co'
      && response.headers()['content-type']?.startsWith('audio/')),
    frame.locator(play).click(),
  ]);
  assert.equal(await page.evaluate(() => window.__audioEngine.getIsPlaying()), false, 'Unexpected parallel playback');
  await frame.locator(pause).click();
  await frame.waitForSelector(play, { visible: true });
  await page.click('#tab-source-crate');
  assert.equal(await page.$('#spotify-player iframe'), null, 'Spotify player still mounted after switching sources');
  console.log('Spotify embed, Spotify audio response, play and pause verified.');
}

const executablePath = [
  process.env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium', '/usr/bin/chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find(candidate => candidate && fs.existsSync(candidate));
if (!executablePath) throw new Error('Set CHROME_PATH to a Chrome or Chromium executable.');

fs.mkdirSync('qa_screenshots', { recursive: true });
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
let browser;
try {
  browser = await puppeteer.launch({
    executablePath, headless: true,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--lang=en-US'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.goto(server.resolvedUrls.local[0]);
  await verifyStudio(page);
  if (process.argv.includes('--showcase')) {
    const { recordShowcase } = await import('./record-showcase-video.mjs');
    await recordShowcase(page);
    await page.setViewport({ width: 1440, height: 900 });
  }
  if (process.argv.includes('--providers')) await verifyProviders(page);
  assert.deepEqual(errors, [], 'Browser errors: ' + errors.join('\n'));
} finally {
  await browser?.close();
  await server.close();
}

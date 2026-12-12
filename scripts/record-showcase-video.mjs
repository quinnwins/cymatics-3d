// Run with node scripts/verify-cymatics.mjs --showcase after npm run build.
// Capture the real browser scene and the locally generated soundtrack.
import assert from 'node:assert/strict';
import fs from 'node:fs';

export async function recordShowcase(page) {
  await page.setViewport({ width: 960, height: 600 });
  await page.keyboard.press('i');
  await page.waitForSelector('#immersive-exit-hud', { visible: true });
  const video = await page.evaluate(async () => {
    const audio = window.__audioEngine;
    if (audio.getMode() !== 'demo-track' || !audio.getIsPlaying()) throw new Error('Start a built-in track first.');
    const output = audio.ctx.createMediaStreamDestination();
    const stream = document.querySelector('#canvas-container canvas').captureStream(30);
    stream.addTrack(output.stream.getAudioTracks()[0]);
    audio.masterGain.connect(output);
    try {
      const recorder = new MediaRecorder(stream, { mimeType: 'video/webm', videoBitsPerSecond: 4500000 });
      const chunks = [];
      recorder.ondataavailable = ({ data }) => chunks.push(data);
      const finished = new Promise((resolve, reject) => {
        recorder.onerror = event => reject(event.error);
        recorder.onstop = resolve;
      });
      recorder.start();
      await new Promise(resolve => setTimeout(resolve, 12000));
      recorder.stop();
      await finished;
      return await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(',')[1]);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(new Blob(chunks));
      });
    } finally {
      audio.masterGain.disconnect(output);
      stream.getTracks().forEach(track => track.stop());
    }
  });
  const bytes = Buffer.from(video, 'base64');
  assert.ok(bytes.length > 0, 'No showcase recorded');
  fs.mkdirSync('showcase_video', { recursive: true });
  fs.writeFileSync('showcase_video/soundform.webm', bytes);
  console.log('Recorded showcase_video/soundform.webm');
  await page.keyboard.press('Escape');
}

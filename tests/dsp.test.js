const test = require('node:test');
const assert = require('node:assert/strict');
const dsp = require('../src/dsp.js');
const presets = require('../src/presets.js');

const shortest = { lowHz: 1500, highHz: 3200, seconds: 1.5 };

test('the three presets have independent, fully opaque 80 × 48 pixel art', () => {
  assert.deepEqual(presets.map(({ id }) => id), ['moonrise', 'signal-cat', 'orbit']);
  for (const { width, height, pixels } of presets) {
    assert.equal(width, 80);
    assert.equal(height, 48);
    assert.equal(pixels.length, width * height * 4);
    assert.ok(pixels.every((value, i) => i % 4 !== 3 || value === 255));
  }
  assert.equal(new Set(presets.map(({ pixels }) => Buffer.from(pixels).toString('base64'))).size, 3);
});

test('frequency bands are on 10 Hz bins and have a minimum 30 Hz separation', () => {
  const plan = dsp.makePlan(shortest);
  assert.equal(plan.frames, 15);
  assert.equal(plan.bands, 48);
  assert.equal(plan.frequencies[0], 3200);
  assert.equal(plan.frequencies.at(-1), 1500);
  for (let i = 1; i < plan.bands; i++) {
    assert.equal(plan.frequencies[i] % 10, 0);
    assert.ok(plan.frequencies[i - 1] - plan.frequencies[i] >= 30);
  }
  assert.throws(() => dsp.makePlan({ ...shortest, seconds: 12.1 }), RangeError);
  assert.throws(() => dsp.makePlan({ ...shortest, highHz: 1500 }), RangeError);
});

test('a transparent image contributes no brightness; tall images are centered on black', () => {
  const plan = dsp.makePlan(shortest);
  const image = { width: 1, height: 2, pixels: Uint8ClampedArray.of(255, 255, 255, 0, 255, 255, 255, 0) };
  assert.ok(dsp.sampleBrightness(image, plan).every((value) => value === 0));
  image.pixels[3] = 255;
  const grid = dsp.sampleBrightness(image, plan);
  assert.equal(grid[7], 1);
  assert.equal(grid[0], 0);
  assert.equal(grid.at(-1), 0);
});

test('WAV header, sample count and PCM peak match the format at the longest duration', () => {
  const plan = dsp.makePlan({ lowHz: 100, highHz: 8000, seconds: 12 });
  const grid = new Float32Array(plan.frames * plan.bands).fill(1);
  const { wav, toneGain } = dsp.encode(grid, plan);
  const header = new DataView(wav);
  assert.equal(Buffer.from(wav).toString('ascii', 0, 4), 'RIFF');
  assert.equal(Buffer.from(wav).toString('ascii', 8, 12), 'WAVE');
  assert.equal(header.getUint16(22, true), 1);
  assert.equal(header.getUint16(34, true), 16);
  assert.equal(wav.byteLength, 44 + 2 * 48000 * 12);
  const decoded = dsp.analyzeWav(wav, plan, toneGain);
  assert.equal(decoded.sampleRate, 48000);
  assert.equal(decoded.samples.length, 576000);
  assert.ok(decoded.samples.every((sample) => Math.abs(sample) <= 0.88002));
  assert.ok(dsp.measure(grid, decoded.magnitudes).max < 0.0001);
});

test('an isolated bright cell becomes one tone at the chosen time and frequency', () => {
  const plan = dsp.makePlan(shortest);
  const grid = new Float32Array(plan.frames * plan.bands);
  const band = 13;
  const frame = 7;
  const index = band * plan.frames + frame;
  grid[index] = 0.75;
  const { wav, toneGain } = dsp.encode(grid, plan);
  const { samples, magnitudes } = dsp.analyzeWav(wav, plan, toneGain);
  assert.ok(Math.abs(magnitudes[index] - 0.75) < 0.00002);
  assert.ok(magnitudes.every((value, i) => i === index || value < 0.00002));
  assert.ok(samples.slice(0, frame * dsp.FRAME_SIZE).every((value) => value === 0));
  assert.ok(samples.slice((frame + 1) * dsp.FRAME_SIZE).every((value) => value === 0));
  assert.ok(samples.slice(frame * dsp.FRAME_SIZE, (frame + 1) * dsp.FRAME_SIZE).some((value) => value !== 0));
});

test('silencing WAV bytes after encoding silences the reconstructed spectrogram', () => {
  const plan = dsp.makePlan(shortest);
  const grid = dsp.sampleBrightness(presets[1], plan);
  const { wav, toneGain } = dsp.encode(grid, plan);
  assert.ok(dsp.analyzeWav(wav, plan, toneGain).magnitudes.some((value) => value > 0.5));
  new Uint8Array(wav).fill(0, 44);
  const readback = dsp.analyzeWav(wav, plan, toneGain);
  assert.ok(readback.samples.every((sample) => sample === 0));
  assert.ok(readback.magnitudes.every((value) => value === 0));
});

test('invalid WAVs and mismatched plans are rejected', () => {
  const plan = dsp.makePlan(shortest);
  const grid = new Float32Array(plan.frames * plan.bands);
  const { wav, toneGain } = dsp.encode(grid, plan);
  assert.throws(() => dsp.readWav(wav.slice(0, -2)), /complete RIFF/);
  assert.throws(() => dsp.analyzeWav(wav, dsp.makePlan(), toneGain), /settings do not match/);
  const invalidChannels = new DataView(wav);
  invalidChannels.setUint16(22, 2, true);
  assert.throws(() => dsp.readWav(wav), /mono/);
});

for (const preset of presets) {
  test(preset.name + ' matches its resampled brightness grid at default settings', () => {
    const plan = dsp.makePlan();
    const grid = dsp.sampleBrightness(preset, plan);
    const { wav, toneGain } = dsp.encode(grid, plan);
    const { magnitudes } = dsp.analyzeWav(wav, plan, toneGain);
    const metrics = dsp.measure(grid, magnitudes);
    assert.ok(metrics.mae < 0.00002, 'MAE was ' + metrics.mae);
    assert.ok(metrics.max < 0.0001, 'Max was ' + metrics.max);
  });
}

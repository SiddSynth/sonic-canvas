(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SonicDSP = api;
})(globalThis, function () {
  'use strict';

  const SAMPLE_RATE = 48000;
  const FRAME_SIZE = 4800;
  const BIN_HZ = SAMPLE_RATE / FRAME_SIZE;
  const BANDS = 48;
  const IMAGE_ASPECT = 5 / 3;
  const TAU = 2 * Math.PI;
  const LIMITS = Object.freeze({
    lowHz: Object.freeze([100, 1500]),
    highHz: Object.freeze([3200, 8000]),
    seconds: Object.freeze([1.5, 12]),
  });
  const DEFAULTS = Object.freeze({ lowHz: 220, highHz: 4800, seconds: 6.4 });
  const hann = Float64Array.from({ length: FRAME_SIZE }, (_, i) => 0.5 - 0.5 * Math.cos(TAU * i / FRAME_SIZE));
  const hannPower = hann.reduce((sum, weight) => sum + weight * weight, 0);

  function makePlan(options = DEFAULTS) {
    for (const [key, [min, max]] of Object.entries(LIMITS)) {
      if (!Number.isFinite(options[key]) || options[key] < min || options[key] > max) {
        throw new RangeError(`${key} must be between ${min} and ${max}.`);
      }
    }
    const frames = Math.round(options.seconds * SAMPLE_RATE / FRAME_SIZE);
    const frequencies = Array.from({ length: BANDS }, (_, row) => {
      const hz = options.highHz - row * (options.highHz - options.lowHz) / (BANDS - 1);
      return Math.round(hz / BIN_HZ) * BIN_HZ;
    });
    return { frames, bands: BANDS, frequencies, seconds: frames * FRAME_SIZE / SAMPLE_RATE };
  }

  function fitImage(width, height) {
    const ratio = width / height;
    const w = Math.min(1, ratio / IMAGE_ASPECT);
    const h = Math.min(1, IMAGE_ASPECT / ratio);
    return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
  }

  function sampleBrightness(image, plan) {
    const { width, height, pixels } = image;
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 ||
        pixels.length !== width * height * 4) {
      throw new RangeError('The image must contain valid RGBA pixels.');
    }
    const fit = fitImage(width, height);
    const grid = new Float32Array(plan.frames * plan.bands);
    function luma(x, y) {
      const i = (y * width + x) * 4;
      return (0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2]) * pixels[i + 3] / (255 * 255);
    }
    for (let row = 0; row < plan.bands; row++) {
      const y = ((row + 0.5) / plan.bands - fit.y) / fit.h;
      if (y < 0 || y >= 1) continue;
      const py = Math.min(height - 1, Math.max(0, y * height - 0.5));
      const y0 = Math.floor(py);
      const y1 = Math.min(y0 + 1, height - 1);
      const fy = py - y0;
      for (let column = 0; column < plan.frames; column++) {
        const x = ((column + 0.5) / plan.frames - fit.x) / fit.w;
        if (x < 0 || x >= 1) continue;
        const px = Math.min(width - 1, Math.max(0, x * width - 0.5));
        const x0 = Math.floor(px);
        const x1 = Math.min(x0 + 1, width - 1);
        const fx = px - x0;
        const top = luma(x0, y0) * (1 - fx) + luma(x1, y0) * fx;
        const bottom = luma(x0, y1) * (1 - fx) + luma(x1, y1) * fx;
        grid[row * plan.frames + column] = top * (1 - fy) + bottom * fy;
      }
    }
    return grid;
  }

  function writeWav(samples, toneGain) {
    const wav = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(wav);
    function tag(offset, value) {
      for (let i = 0; i < 4; i++) view.setUint8(offset + i, value.charCodeAt(i));
    }
    tag(0, 'RIFF');
    view.setUint32(4, wav.byteLength - 8, true);
    tag(8, 'WAVE');
    tag(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, SAMPLE_RATE, true);
    view.setUint32(28, SAMPLE_RATE * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    tag(36, 'data');
    view.setUint32(40, samples.length * 2, true);
    for (let i = 0; i < samples.length; i++) {
      view.setInt16(44 + i * 2, Math.round(samples[i] * toneGain * 32768), true);
    }
    return wav;
  }

  function encode(grid, plan) {
    if (grid.length !== plan.frames * plan.bands) throw new RangeError('Brightness grid does not match the sound plan.');
    const mix = new Float64Array(plan.frames * FRAME_SIZE);
    for (let row = 0; row < plan.bands; row++) {
      // Stagger the phases so the partials do not all peak together.
      const phase = Math.PI * row * (row - 1) / plan.bands;
      const step = TAU * plan.frequencies[row] / SAMPLE_RATE;
      const tone = Float64Array.from(hann, (weight, i) => weight * Math.cos(step * i + phase));
      for (let column = 0; column < plan.frames; column++) {
        const level = grid[row * plan.frames + column];
        if (!Number.isFinite(level) || level < 0 || level > 1) throw new RangeError('Brightness must be between 0 and 1.');
        if (level === 0) continue;
        const start = column * FRAME_SIZE;
        for (let i = 0; i < FRAME_SIZE; i++) mix[start + i] += level * tone[i];
      }
    }
    const peak = mix.reduce((value, sample) => Math.max(value, Math.abs(sample)), 0);
    const toneGain = peak > 0 ? Math.min(0.12, 0.88 / peak) : 0.12;
    return { wav: writeWav(mix, toneGain), toneGain };
  }

  function readWav(wav) {
    const view = new DataView(wav);
    function tag(at) {
      return String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));
    }
    if (view.byteLength < 44 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE' ||
        view.getUint32(4, true) + 8 !== view.byteLength) {
      throw new Error('Expected a complete RIFF/WAVE file.');
    }
    let offset = 12;
    let sampleRate;
    let data;
    while (offset + 8 <= view.byteLength) {
      const id = tag(offset);
      const size = view.getUint32(offset + 4, true);
      const start = offset + 8;
      if (start + size > view.byteLength) throw new Error('Truncated WAV chunk.');
      if (id === 'fmt ') {
        if (size < 16 || view.getUint16(start, true) !== 1 || view.getUint16(start + 2, true) !== 1 ||
            view.getUint16(start + 14, true) !== 16 || view.getUint16(start + 12, true) !== 2) {
          throw new Error('Expected mono 16-bit PCM WAV audio.');
        }
        sampleRate = view.getUint32(start + 4, true);
      }
      if (id === 'data') data = { start, size };
      offset = start + size + (size % 2);
    }
    if (!sampleRate || !data || data.size === 0 || data.size % 2 !== 0) throw new Error('WAV format or samples missing.');
    const samples = Float32Array.from({ length: data.size / 2 }, (_, i) => view.getInt16(data.start + i * 2, true) / 32768);
    return { samples, sampleRate };
  }

  function analyzeWav(wav, plan, toneGain) {
    const { samples, sampleRate } = readWav(wav);
    if (sampleRate !== SAMPLE_RATE || samples.length !== plan.frames * FRAME_SIZE ||
        !Number.isFinite(toneGain) || toneGain <= 0) {
      throw new Error('The WAV and the encoder settings do not match.');
    }
    const magnitudes = new Float32Array(plan.frames * plan.bands);
    for (let row = 0; row < plan.bands; row++) {
      const step = TAU * plan.frequencies[row] / SAMPLE_RATE;
      const real = Float64Array.from(hann, (weight, i) => weight * Math.cos(step * i));
      const imag = Float64Array.from(hann, (weight, i) => weight * Math.sin(step * i));
      for (let column = 0; column < plan.frames; column++) {
        let re = 0;
        let im = 0;
        const start = column * FRAME_SIZE;
        for (let i = 0; i < FRAME_SIZE; i++) {
          const sample = samples[start + i];
          re += sample * real[i];
          im += sample * imag[i];
        }
        // The tone and the analysis each apply the Hann window, giving a Hann-squared response.
        magnitudes[row * plan.frames + column] = Math.min(1, 2 * Math.hypot(re, im) / (hannPower * toneGain));
      }
    }
    return { samples, sampleRate, magnitudes };
  }

  function measure(reference, result) {
    if (reference.length === 0 || reference.length !== result.length) throw new RangeError('Compare two equal, non-empty grids.');
    let absolute = 0;
    let square = 0;
    let max = 0;
    for (let i = 0; i < result.length; i++) {
      const error = Math.abs(reference[i] - result[i]);
      absolute += error;
      square += error * error;
      max = Math.max(max, error);
    }
    const mse = square / result.length;
    return { mae: absolute / result.length, rmse: Math.sqrt(mse), max, psnr: mse === 0 ? Infinity : -10 * Math.log10(mse) };
  }

  return { SAMPLE_RATE, FRAME_SIZE, BANDS, IMAGE_ASPECT, LIMITS, DEFAULTS, fitImage, makePlan, sampleBrightness, encode, readWav, analyzeWav, measure };
});

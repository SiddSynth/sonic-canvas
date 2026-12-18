const dsp = require('../src/dsp.js');
const presets = require('../src/presets.js');

function measure(name, plan, grid) {
  const { wav, toneGain } = dsp.encode(grid, plan);
  const { magnitudes } = dsp.analyzeWav(wav, plan, toneGain);
  const { mae, max, psnr } = dsp.measure(grid, magnitudes);
  console.log('| ' + [name, plan.frames + ' × ' + plan.bands, (mae * 100).toFixed(5) + '%',
    (max * 100).toFixed(5) + '%', psnr.toFixed(2) + ' dB'].join(' | ') + ' |');
}

console.log('| Input | Grid | Mean absolute error | Max absolute error | PSNR |');
console.log('| --- | --- | ---: | ---: | ---: |');
const plan = dsp.makePlan();
for (const preset of presets) measure(preset.name, plan, dsp.sampleBrightness(preset, plan));
const longest = dsp.makePlan({ lowHz: 100, highHz: 8000, seconds: 12 });
measure('Full white at 12 s', longest, new Float32Array(longest.frames * longest.bands).fill(1));

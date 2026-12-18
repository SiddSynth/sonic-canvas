(function () {
  'use strict';

  const dsp = window.SonicDSP;
  const presets = window.SonicPresets;
  const byId = (id) => document.getElementById(id);
  const source = byId('source');
  const spectrum = byId('spectrum');
  const wave = byId('wave');
  const audio = byId('audio');
  const play = byId('play');
  const seek = byId('seek');
  const download = byId('download');
  const upload = byId('upload');
  const dropZone = byId('drop-zone');
  const playhead = byId('playhead');
  const progress = byId('wave-progress');
  const settings = [
    { input: byId('low'), value: byId('low-value'), format: (hz) => hz + ' Hz' },
    { input: byId('high'), value: byId('high-value'), format: (hz) => hz + ' Hz' },
    { input: byId('duration'), value: byId('duration-value'), format: (seconds) => seconds.toFixed(1) + ' s' },
  ];

  let activeImage = presets[0];
  let renderTimer;
  let fileSelection = 0;
  let wavURL;
  let renderedSeconds = 0;
  let playFrame;

  function setStatus(message, error = false) {
    const status = byId('status');
    status.textContent = message;
    status.dataset.error = error;
  }

  const paletteStops = [
    [0, [16, 15, 15]], [.12, [56, 31, 28]], [.34, [116, 52, 37]],
    [.58, [199, 91, 43]], [.8, [239, 161, 66]], [1, [255, 234, 168]],
  ];
  const palette = Array.from({ length: 256 }, (_, index) => {
    const fraction = index / 255;
    const high = paletteStops.findIndex(([level]) => level >= fraction);
    if (high === 0) return paletteStops[0][1];
    const [from, rgbA] = paletteStops[high - 1];
    const [to, rgbB] = paletteStops[high];
    return rgbA.map((channel, i) => Math.round(channel + (rgbB[i] - channel) * (fraction - from) / (to - from)));
  });

  function bitmap(image) {
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.getContext('2d').putImageData(new ImageData(image.pixels, image.width, image.height), 0, 0);
    return canvas;
  }

  function drawSource(image) {
    source.width = image.id ? image.width : 960;
    source.height = image.id ? image.height : 576;
    source.classList.toggle('smooth', !image.id);
    const context = source.getContext('2d');
    const fit = dsp.fitImage(image.width, image.height);
    context.fillStyle = '#000';
    context.fillRect(0, 0, source.width, source.height);
    context.imageSmoothingEnabled = !image.id;
    context.drawImage(bitmap(image), fit.x * source.width, fit.y * source.height, fit.w * source.width, fit.h * source.height);
    source.setAttribute('aria-label', 'Source image preview of ' + image.name);
    byId('source-name').textContent = image.name;
    byId('source-info').textContent = (image.originalWidth || image.width) + ' × ' + (image.originalHeight || image.height) + ' px';
  }

  function formatFrequency(hz) {
    return hz >= 1000 ? (hz / 1000).toFixed(2).replace(/0+$/, '').replace(/\.$/, '') + ' kHz' : hz + ' Hz';
  }

  function drawSpectrum(magnitudes, plan) {
    spectrum.width = plan.frames;
    spectrum.height = plan.bands;
    const context = spectrum.getContext('2d');
    const image = context.createImageData(plan.frames, plan.bands);
    for (let i = 0; i < magnitudes.length; i++) {
      const [red, green, blue] = palette[Math.round(magnitudes[i] * 255)];
      image.data.set([red, green, blue, 255], i * 4);
    }
    context.putImageData(image, 0, 0);
    byId('freq-top').textContent = formatFrequency(plan.frequencies[0]);
    byId('freq-mid').textContent = formatFrequency(Math.round((plan.frequencies[23] + plan.frequencies[24]) / 2));
    byId('freq-bottom').textContent = formatFrequency(plan.frequencies.at(-1));
    byId('time-mid').textContent = (plan.seconds / 2).toFixed(2).replace(/0$/, '') + ' s';
    byId('time-end').textContent = plan.seconds.toFixed(1) + ' s';
    byId('band-info').textContent = plan.bands + ' bands';
    spectrum.setAttribute('aria-label',
      'WAV spectrogram, ' + plan.bands + ' bands from ' + plan.frequencies.at(-1) + ' to ' +
      plan.frequencies[0] + ' Hertz over ' + plan.seconds + ' seconds');
  }

  function drawWaveform(samples) {
    const context = wave.getContext('2d');
    const { width, height } = wave;
    context.clearRect(0, 0, width, height);
    context.fillStyle = '#56634f';
    context.fillRect(0, height / 2, width, 1);
    context.fillStyle = '#c5a46f';
    const segments = 200;
    for (let column = 0; column < segments; column++) {
      let maximum = 0;
      let minimum = 0;
      const end = Math.floor((column + 1) * samples.length / segments);
      for (let i = Math.floor(column * samples.length / segments); i < end; i++) {
        maximum = Math.max(maximum, samples[i]);
        minimum = Math.min(minimum, samples[i]);
      }
      context.fillRect(column * width / segments, height * (0.5 - maximum / 2), 2, Math.max(0, (maximum - minimum) * height / 2));
    }
  }

  function setTransportReady(ready) {
    play.disabled = !ready;
    seek.disabled = !ready;
    download.setAttribute('aria-disabled', String(!ready));
    if (ready) {
      download.href = wavURL;
      download.removeAttribute('tabindex');
    } else {
      download.removeAttribute('href');
      download.tabIndex = -1;
    }
  }

  function updatePosition() {
    const now = Math.min(renderedSeconds, audio.currentTime || 0);
    const fraction = renderedSeconds ? now / renderedSeconds : 0;
    seek.value = now;
    seek.setAttribute('aria-valuetext', now.toFixed(1) + ' of ' + renderedSeconds.toFixed(1) + ' seconds');
    progress.style.width = fraction * 100 + '%';
    progress.dataset.start = String(fraction === 0);
    playhead.style.left = Math.min(99.8, fraction * 100) + '%';
    playhead.hidden = fraction === 0;
    byId('clock').textContent = now.toFixed(1) + ' / ' + renderedSeconds.toFixed(1) + ' s';
  }

  function trackPlayback() {
    updatePosition();
    if (!audio.paused && !audio.ended) playFrame = requestAnimationFrame(trackPlayback);
  }

  function updatePlayButton() {
    const playing = !audio.paused && !audio.ended;
    play.dataset.playing = String(playing);
    byId('play-label').textContent = playing ? 'Pause' : 'Play';
    cancelAnimationFrame(playFrame);
    trackPlayback();
  }

  function queueEncode() {
    clearTimeout(renderTimer);
    audio.pause();
    setTransportReady(false);
    setStatus('Encoding and reading back the WAV…');
    renderTimer = setTimeout(() => {
      try {
        const [lowHz, highHz, seconds] = settings.map(({ input }) => input.valueAsNumber);
        const plan = dsp.makePlan({ lowHz, highHz, seconds });
        const grid = dsp.sampleBrightness(activeImage, plan);
        const { wav, toneGain } = dsp.encode(grid, plan);
        const { samples, magnitudes } = dsp.analyzeWav(wav, plan, toneGain);
        const result = dsp.measure(grid, magnitudes);
        drawSource(activeImage);
        drawSpectrum(magnitudes, plan);
        drawWaveform(samples);
        const oldURL = wavURL;
        wavURL = URL.createObjectURL(new Blob([wav], { type: 'audio/wav' }));
        audio.src = wavURL;
        if (oldURL) URL.revokeObjectURL(oldURL);
        renderedSeconds = plan.seconds;
        seek.max = renderedSeconds;
        const name = activeImage.name.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        download.download = 'sonic-canvas-' + (name || 'image') + '.wav';
        setTransportReady(true);
        updatePlayButton();
        byId('accuracy').textContent = 'Mean brightness error ' + (result.mae * 100).toFixed(4) + '%';
        setStatus('Ready · 48 kHz · 16-bit mono');
      } catch (error) {
        setStatus('Could not encode the image. Choose a preset or try another file.', true);
        console.error(error);
      }
    }, 30);
  }

  function selectImage(image) {
    activeImage = image;
    for (const button of byId('presets').children) {
      button.setAttribute('aria-pressed', String(button.dataset.preset === image.id));
    }
    queueEncode();
  }

  async function openImage(file) {
    if (!file) return;
    const selection = ++fileSelection;
    if (file.size > 20 * 1024 * 1024) {
      setStatus('Choose an image smaller than 20 MB.', true);
      return;
    }
    const url = URL.createObjectURL(file);
    const image = new Image();
    try {
      if (!/\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.name)) throw new Error('Unsupported image type.');
      image.src = url;
      await image.decode();
      if (selection !== fileSelection) return;
      if (image.naturalWidth * image.naturalHeight > 50000000) throw new RangeError('The image exceeds 50 megapixels.');
      const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      selectImage({
        name: file.name,
        width: canvas.width,
        height: canvas.height,
        originalWidth: image.naturalWidth,
        originalHeight: image.naturalHeight,
        pixels: context.getImageData(0, 0, canvas.width, canvas.height).data,
      });
    } catch (error) {
      if (selection === fileSelection) setStatus('Could not open that image. Try a PNG, JPEG, or WebP under 50 megapixels.', true);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  for (const preset of presets) {
    const button = document.createElement('button');
    const label = document.createElement('span');
    const thumbnail = bitmap(preset);
    thumbnail.setAttribute('aria-hidden', 'true');
    button.type = 'button';
    button.className = 'preset';
    button.dataset.preset = preset.id;
    label.textContent = preset.name;
    button.append(thumbnail, label);
    button.addEventListener('click', () => {
      fileSelection++;
      selectImage(preset);
    });
    byId('presets').append(button);
  }

  for (const { input, value, format } of settings) {
    const updateValue = () => {
      value.value = format(input.valueAsNumber);
      input.setAttribute('aria-valuetext', value.value);
    };
    updateValue();
    input.addEventListener('input', updateValue);
    input.addEventListener('change', queueEncode);
  }

  byId('upload-button').addEventListener('click', () => upload.click());
  upload.addEventListener('change', () => {
    openImage(upload.files[0]);
    upload.value = '';
  });
  dropZone.addEventListener('dragover', (event) => {
    event.preventDefault();
    dropZone.dataset.drop = 'true';
  });
  dropZone.addEventListener('dragleave', () => { delete dropZone.dataset.drop; });
  dropZone.addEventListener('drop', (event) => {
    event.preventDefault();
    delete dropZone.dataset.drop;
    openImage(event.dataTransfer.files[0]);
  });
  byId('open-help').addEventListener('click', () => byId('help').showModal());
  play.addEventListener('click', async () => {
    if (!audio.paused && !audio.ended) {
      audio.pause();
      return;
    }
    if (audio.ended) audio.currentTime = 0;
    const sourceAtClick = audio.src;
    try {
      await audio.play();
    } catch (error) {
      if (audio.src === sourceAtClick && error.name !== 'AbortError') {
        setStatus('Playback could not start. You can still download the WAV.', true);
      }
    }
  });
  seek.addEventListener('input', () => {
    if (!Number.isFinite(audio.duration)) return;
    audio.currentTime = seek.valueAsNumber;
    updatePosition();
  });
  for (const event of ['play', 'pause', 'ended']) audio.addEventListener(event, updatePlayButton);
  for (const event of ['timeupdate', 'seeked', 'loadedmetadata']) audio.addEventListener(event, updatePosition);
  selectImage(activeImage);
})();

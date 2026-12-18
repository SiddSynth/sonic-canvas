# Sonic Canvas

Sonic Canvas is a browser instrument that turns an image into audible tones. Upload a picture or choose one of three original pixel-art presets. Play or download the resulting WAV and compare the source with a spectrogram measured from the WAV samples.

![Sonic Canvas running with the Moonrise pixel-art preset and its reconstructed WAV spectrogram](docs/sonic-canvas.png)

## Run it

Open [index.html](index.html) in a recent browser. The app is a static site with no build step, package installation, API account, or network dependency. Files you upload are processed in the browser.

For a local HTTP server with Node.js 20 or newer, run `npm start` and open <http://127.0.0.1:4173>. On GitHub Pages, serve the root of the branch containing `index.html`. All app paths are relative.

1. Select **Moonrise**, **Signal Cat**, or **Orbit**, or use **Upload image**. You can also drop a supported image onto the source monitor.
2. Change the low frequency (100–1500 Hz), high frequency (3200–8000 Hz), or duration (1.5–12 seconds). Releasing a control commits the new settings and regenerates the WAV.
3. Select **Play**. The playback cursor follows the spectrogram, and the waveform strip seeks with the pointer or arrow keys. **Download WAV** saves the same PCM audio independently of playback.

## How the signal works

1. **Prepare the image.** Aspect-fit the image into a 5:3 field. The encoder applies the sRGB luma weights 0.2126, 0.7152, and 0.0722 to the RGB channels, composites alpha against black, and bilinearly samples 48 rows and one column per 100 ms. The default export is 64 × 48 cells over 6.4 seconds.
2. **Synthesize.** Each row corresponds to an audible frequency, with the highest at the top. Each column controls the amplitude of that row's sine tone in a 4,800-sample frame. The tones use a periodic Hann envelope, with no overlap between frames. Frequencies snap to 10 Hz bins and stay at least three bins apart. The encoder applies one clip-wide gain and writes 48 kHz mono 16-bit PCM in a RIFF/WAVE container. [Hann window reference](https://docs.scipy.org/doc/scipy/reference/generated/scipy.signal.windows.hann.html) · [WAVE format reference](https://www.mmsp.ece.mcgill.ca/Documents/AudioFormats/WAVE/WAVE.html)
3. **Read the audio back.** The analyzer parses the exported byte buffer and projects each frame onto the sine and cosine components of the selected frequencies. It normalizes the measured magnitudes using the window energy and the encoder's clip gain. The selected bin spacing prevents other windowed tones from contributing at the measured bins in this controlled setup. This readback powers the heatmap, and the decoded samples also power the transport waveform. The original brightness grid is used afterwards to calculate error.

`src/dsp.js` contains the encoder, WAV parser, analyzer, and error metrics. `src/presets.js` draws the presets into RGBA buffers with authored pixel coordinates and shapes. `src/app.js` connects those modules to Canvas 2D, file input, and native audio playback. The experiment uses deterministic signal processing.

## Verification

Run `npm test` for the automated DSP tests and `npm run measure` to regenerate the quality table.

| Input | Grid | Mean absolute error | Max absolute error | PSNR |
| --- | --- | ---: | ---: | ---: |
| Moonrise | 64 × 48 | 0.00019% | 0.00080% | 112.28 dB |
| Signal Cat | 64 × 48 | 0.00019% | 0.00088% | 112.21 dB |
| Orbit | 64 × 48 | 0.00018% | 0.00084% | 112.73 dB |
| Full white at 12 s | 120 × 48 | 0.00023% | 0.00117% | 108.23 dB |

The percentages measure error as a fraction of full-scale brightness on the **resampled grayscale grid**. PSNR uses a peak brightness of 1. These measurements use the generated PCM directly. The tests also check an isolated tone in its expected band and time slot, the WAV header and peak level, and the spectrogram going silent after the PCM bytes are zeroed.

Browser checks on Windows covered offline local opening in Chrome 159, playback, seeking, replay, all three presets, a PNG upload, corrupt-image recovery, frequency and duration changes, and an exported WAV that matched the encoder output byte for byte. Edge 159 also passed an HTTP serving and playback check. Chrome layouts were checked at 320, 390, 768, and 1440 CSS pixels, with a touch selection check in emulation. Physical phone and Safari testing are pending.

## Limitations

- The audio carries grayscale brightness. Color and fine detail are discarded. Width depends on clip length, and height is fixed at 48 frequency bands. Bilinear point sampling can alias fine patterns. Images with other aspect ratios are letterboxed or pillarboxed.
- The clean readback assumes the original sample rate, frame boundaries, frequency map, and clip gain. These settings stay in the generating session. The standalone WAV plays in standard audio players, and this app has no WAV import. Speaker-to-microphone recording, lossy transcoding, trimming, or gain changes can alter the measured pattern.
- PNG, JPEG, WebP, GIF, BMP, and AVIF decoding depend on browser support. Animated files are sampled as a still. Uploads are limited to 20 MiB and 50 megapixels, with decoded images resized to at most 1,600 pixels on their longest edge before encoding.
- Dense images produce many simultaneous tones. Start at a comfortable volume. The sound changes in 100 ms slices, which can be heard as a pulsing texture.

## Credits

Sonic Canvas and the three pixel-art presets were created for Day 18 of **30 Days of Curiosity** by Siddharth Sharma. DM Sans and IBM Plex Mono are bundled under their respective SIL Open Font Licenses. [DM Sans license](fonts/DM-Sans-OFL.txt) · [IBM Plex Mono license](fonts/IBM-Plex-Mono-OFL.txt)

# SoundForm 3D

[**Open SoundForm in your browser**](https://quinnwins.github.io/cymatics-3d/)

Press **Play** to watch the bass in *Cosmic Odyssey* bend a floating droplet. Turn off the droplet and particles to see where grains collect on the vibrating plate. Then switch to **Frequencies**, try a steady tone, and compare the shapes.

![SoundForm playing its built-in Cosmic Odyssey track in immersive view](./assets/soundform-showcase.gif)

[Music Studio](./assets/soundform-music-studio.png) · [Frequencies](./assets/soundform-frequency-lab.png) · [Immersive view](./assets/soundform-immersive-cymatics.png) · [Build checks](https://github.com/quinnwins/cymatics-3d/actions/workflows/validate.yml)

## Start listening

The app opens silently. Use **Music Studio** for songs, **Frequencies** for tones, or **Tour** for a guided introduction. On small screens, tap **Audio controls** or **Scene controls** to open one panel at a time.

| Sound source | How to use it | Drives the scene |
| --- | --- | --- |
| Tracks | Pick one of 15 locally generated loops. Search by title, style or tempo. | Yes |
| Open file | Choose an audio file or drop it into the studio. Drag the playhead to jump to a different part. Format support depends on the browser. | Yes |
| Microphone | Select **Microphone**, then **Start microphone** and allow access. Stop it from the player or switch sources. | Yes |
| Frequencies | Enter a pitch from 20 Hz to 20 kHz, pick a preset, mix harmonics or adjust the difference between the left and right channels. | Yes |
| Apple Music | Choose a suggestion or search the US catalog. Play a 30-second preview where available, or follow the link to the iTunes Store. | No |
| Spotify | Filter the picks or paste an `open.spotify.com` track, album or playlist link or a Spotify URI. Choose the item and press Play in Spotify’s player. **Search all of Spotify** opens Spotify. | No |

Apple Music and Spotify play separately from the animation. SoundForm keeps their audio out of the spectrum, the visualizer and downloads. Preview availability depends on the service and region. Spotify controls playback in its own embedded player. The standard setup uses public previews and requires no developer credentials. A host with MusicKit already configured can also offer previews from an authorized Apple Music library.

See [Apple’s preview terms](https://performance-partners.apple.com/search-api) and [Spotify’s widget terms](https://developer.spotify.com/personal/documentation/embeds/terms).

## Explore the scene

- Drag to rotate. Scroll or pinch to zoom. **Reset scene** restores the starting view without interrupting your track.
- Switch between sphere, cube and cylinder. Toggle particles, fluid droplet and sand plate independently. Try different palettes, camera positions or particle counts.
- Press **Space** to play or pause, **I** for immersive view and **Esc** to return. During the tour, use **←** and **→** to move between chapters. Focused controls keep their usual keyboard actions.
- Use the camera button to save a picture of the scene. The download menu saves settings or, in Voice studio, a snapshot of the acoustic readings. Voice downloads label the source as simulated or microphone input.

The labs are illustrations. Their animations and voice measurements cannot diagnose or treat a health condition.

## Privacy

Files and microphone audio stay in the browser. SoundForm doesn’t upload or record them. Scene downloads omit audio filenames and provider metadata. Microphone access requires permission and a secure connection or localhost.

Opening Apple Music contacts Apple for suggestions. Apple receives your searches and preview requests. Spotify’s player loads after you choose an item. Share-link tracking parameters are discarded. Both services can receive browser and network information and set cookies. The **?** in the sound library opens the privacy and usage notes.

## Run locally

Use Node.js 22 and a modern browser with Web Audio and WebGL 2. Desktop is the primary performance target. If 3D graphics are unavailable, the audio player still works.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). For a production build and browser checks, run the following from the repository root.

```sh
npm test
npm run build
node scripts/verify-cymatics.mjs
```

The browser check uses Chrome or Chromium. Set `CHROME_PATH` if needed. It clicks Play, Pause and Play again, checks audio levels, and inspects the rendered scene. Add `--providers` for an online check of both public preview players. Add `--showcase` to record the built-in track and 3D canvas to `showcase_video/soundform.webm`.

To release an update, run [Validate SoundForm](https://github.com/quinnwins/cymatics-3d/actions/workflows/validate.yml) on `main` and select **Publish the verified build from main to GitHub Pages**. Ordinary pushes run checks only.

## Cube averaging experiment

Open [the field trial](https://quinnwins.github.io/cymatics-3d/?view=field-average) to isolate the cube with a stationary camera and a one-second averaging window. Regular startup uses a live sphere with all three layers visible.

With **Cube**, **Particles** and **Nodes** selected, **Trap average** switches between live particles and a trailing window of 50 to 1,000 ms. The label reports how much history is actually available. The plate, droplet, other shapes and antinodes stay live. Dragging the camera does not change the sampled grid.

The experiment samples the normalized cube pressure envelope on a fixed 32 × 32 × 32 grid up to 30 times per second. It squares each sample before taking a time-weighted average at each position, so opposite signs cannot cancel. It keeps one second of observations. A gap over 200 ms restarts the estimate, with a live sample visible until the next observation. Longer windows can blur moving nodes.

A half-float 3D texture stores the mean square and its spatial gradient. Trilinear interpolation and a fixed `exp(-meanSquare / 0.020)` display curve make quiet regions glow. The finite grid, sampling rate and simplified mode shapes limit resolution. The model can display a pattern in silence. Its values are relative and have no calibration in pascals.

## Licenses

SoundForm code is available under the [MIT license](./LICENSE). [Inter](./public/inter-license.txt) uses the SIL Open Font License. The [iTunes Store badge](https://marketing.services.apple/itunes-identity-guidelines) belongs to Apple. Apple Music, iTunes and iTunes Store are trademarks of Apple Inc. Spotify is a trademark of Spotify AB.

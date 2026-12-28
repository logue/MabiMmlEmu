# Mabinogi Web MML Emulator

This project is a project to play Mabinogi's MML online with almost the same sound as the actual client's sound.

Please fork and replace it with your own MML.

See the [files directory according to the instructions](public/files/README.md) in the mmls directory for more information.

## Usage

If you're not sure, download the latest release and put the zipped MML file in the [files directory according to the instructions](public/files/README.md).

1. Clone this project.
2. Go project directory and type `pnpm install`.
3. Add your Zip archived MML files to `public/files` directory.
4. Modify `public/files/index.json`.
5. Type `pnpm dev`.

## Sound sources

The sound source can be switched in the Option tab.

- **SoundFont**: plays with [sf2synth.js](https://github.com/logue/sf2synth.js). This is the default.
- **FlMML**: converts the MML with [MabiMml2Flmml](src/MabiMml2Flmml.ts) and plays it with [flmml-on-html5](https://github.com/argentum384/flmml-on-html5). It needs no SoundFont, but MIDI and MLD files, tempo changes, lyrics and text events are not supported.

## Development

- `pnpm run typecheck` type-checks the TypeScript and `.astro` files.
- `pnpm run preview:worker` runs the site in a local Workers runtime with an empty local R2 bucket.
- `pnpm run test` runs the tests. Cloudflare (the Worker's R2 bucket, the static assets and the SoundFont) is mocked, so no network access or account is needed.

## Deploy

The site is deployed to Cloudflare Workers with the settings in [cloudflare.config.ts](cloudflare.config.ts).

1. Sign in with `pnpm exec cf auth login`.
2. Type `pnpm run deploy`.

Always deploy with this script. A plain `cf deploy` builds only the static site and leaves out the Worker.

### MML archives on R2

[src/worker.ts](src/worker.ts) serves `/files/` from `mabimml/files/` in the R2 bucket. Zip files uploaded there appear in the player without a new deploy, named after the file. `index.json` is not needed. When the folder has no zip files, the files in `public/files` are used.

```sh
pnpm exec wrangler r2 object put "logue-dev-assets/mabimml/files/My songs.zip" --file "My songs.zip" --remote
```

### Forks

To deploy your own fork, change `name`, `domains` and the bucket `name` in `cloudflare.config.ts` and `site` in `astro.config.ts`. The SoundFont is loaded from `assets.logue.dev`, which only accepts requests from the author's domains and localhost, so set `VITE_SOUNDFONT_URL` in `.env` to your own file.

## Limitation

Many of the sound sources added after 2014 (electric guitar, drums, etc.) cannot be played correctly. I think it's probably due to a problem with [sf2synth.js](https://github.com/logue/sf2synth.js) that I can't parse the global definition for each instrument in the SoundFont file, but I can't afford to fix it.

I would appreciate it if you could cooperate with the development of [sf2synth.js](https://github.com/logue/sf2synth.js).

## Related project

- [smfplayer.js](https://github.com/logue/smfplayer.js)
- [sf2synth.js](https://github.com/logue/sf2synth.js)
- [Reverb.js](https://github.com/logue/Reverb.js)
- [PSGConverter](https://github.com/logue/PSGConverter)

## License

&copy; 2006-2013, 2015, 2018, 2019, 2022, 2024 by Logue

[MIT](LICENSE)

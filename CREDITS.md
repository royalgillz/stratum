# Credits

Everything in STRATUM that someone else made, with its source and licence.

## Shipped in the app

| What | Used for | Source | Licence |
| --- | --- | --- | --- |
| ggwave 0.4.0, by Georgi Gerganov | Carries the 25-byte packets as sound. Vendored unmodified from the npm package in `public/vendor/ggwave/`, behind `src/audio/modem.ts`. The build rewrites two start-up helpers that built functions from strings as closures that do the same, so the pages run under their Content-Security-Policy; the vendored file stays as shipped (`vite.config.ts`) | https://github.com/ggerganov/ggwave | MIT ([copy](public/vendor/ggwave/LICENSE)) |
| Atkinson Hyperlegible, by the Braille Institute of America | The phone app's optional **Readable font** (Settings): Latin, regular and bold, as woff2 in `public/fonts/`. Off by default; the pages use the device's system fonts | https://www.brailleinstitute.org/freefont/ | SIL Open Font License 1.1, Copyright 2020 Braille Institute of America, Inc. ([copy](public/fonts/OFL.txt)) |
| BIP-39 English word list (2,048 words) | The six family words (`src/core/packet/wordlist.ts`) | https://github.com/bitcoin/bips/blob/master/bip-0039/english.txt | MIT, as recorded in the file header |
| BIP-39 Spanish word list (2,048 words) | Reading a family code typed in Spanish words (`src/core/familycode/wordlist-es.ts`); not offered until a Spanish translation is reviewed. Held in composed form (the source file is decomposed); SHA-256 of the source file 46846a5a0139d1e3cb77293e521c2865f7bcdb82c44e8d0a06a2cd0ecba48c0b | https://github.com/bitcoin/bips/blob/master/bip-0039/spanish.txt | MIT, as recorded in the file header |

## Data

| What | Used for | Source | Licence |
| --- | --- | --- | --- |
| ENF-WHU dataset, recorded around Wuhan University: 130 real 50 Hz grid recordings with mains references, plus recordings with no grid signal | Scoring the hum tracker and its tiers (REPLAY, `npm run score:enf`). The audio is fetched, not committed | https://github.com/ghua-ac/ENF-WHU-Dataset | MIT, copyright (c) 2023 HUA GUANG ([copy](data/ENF-WHU-LICENSE)) |
| GECCO Industrial Challenge 2018 water-quality dataset: Moritz, S., Rehbach, F., Chandrasekaran, S., Rebolledo, M. and Bartz-Beielstein, T. (2018). Data provided by Thueringer Fernwasserversorgung and the IMProvT research project | Scoring the water detector (REPLAY, `npm run score:gecco`). Committed unchanged in `data/gecco2018/` | https://zenodo.org/records/3884398, DOI 10.5281/zenodo.3884398 | CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ |

## Development tools (not shipped)

| What | Version | Source | Licence |
| --- | --- | --- | --- |
| TypeScript | 7.0.2 | https://github.com/microsoft/TypeScript | Apache-2.0 |
| Vite | 8.3.8 | https://github.com/vitejs/vite | MIT |
| Vitest | 5.1.0 | https://github.com/vitest-dev/vitest | MIT |
| Playwright (`@playwright/test`) | 1.65.1 | https://github.com/microsoft/playwright | Apache-2.0 |
| segno (made `public/qr-phone.svg` once, offline) | 1.6.6 | https://github.com/heuer/segno | BSD-3-Clause |

Their own dependencies are listed with versions in `package-lock.json`.

## Fonts, sounds and images

- Fonts: one, Atkinson Hyperlegible (above), offered as an option in the phone app. Everything else uses the device's system fonts.
- Sounds: none recorded. `public/voice/en/placeholder-tone.wav` (three short 1,780 Hz pips) was made for this project and stands in for every voice clip until recorded clips are bundled. The grid hum in judge mode and District 7 is synthesised in code, packets are ggwave tones made on the device, and spoken alerts use the phone's own voices.
- Images: the mark (strata bars with a hum wave), the app icons and the link preview image (`public/mark.svg`, `public/icon-*.png`, `public/apple-touch-icon.png`, `public/og.png`, drawn by `docs/media/src/mark.mjs`), the field build's plain neutral icons (`public/neutral-*.png`), the icon set, the home page's drawn thumbnails, explainer cards, charts, screenshots and device screenshots in `public/`, `src/` and `docs/` are original, made for this repository. `src/home/device-board.png` is a crop of the author's own device screenshot `docs/device/device-phone-family-board.png`.

## Published sources behind the numbers

Thresholds and model parameters (for example the WHO and UNICEF chart booklet behind Breath Count, NIOSH and OSHA values behind the surface trials) are cited one by one, with links, in [docs/params.md](docs/params.md). They are referenced, not copied.

## Everything else

All other code, text and media in this repository are original work by the author, released under the [MIT licence](LICENSE).

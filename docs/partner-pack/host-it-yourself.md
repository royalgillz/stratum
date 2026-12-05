# Host STRATUM yourself

This zip holds STRATUM's field build: the phone app, the staff board and the trainer demo, and nothing else (no
story pages, no evidence files). Inside: this `README.md`, `SHA256SUMS` and the `site` folder. It needs no server
code, no database and no accounts. Any web server that serves static files over https can host it.

## Check the zip first

1. Next to the zip is a file ending in `.sha256`. Compare it with the zip:
   - Windows (PowerShell): `Get-FileHash stratum-field-*.zip -Algorithm SHA256`
   - macOS: `shasum -a 256 stratum-field-*.zip`
   - Linux: `sha256sum -c stratum-field-*.zip.sha256`
2. The two values must be the same. If they differ, do not use the zip: get it again from the project's release page.
3. Inside the zip, `SHA256SUMS` lists every file with its own SHA-256. From the unzipped folder, `sha256sum -c
   SHA256SUMS` (Linux, or macOS with `shasum -a 256 -c SHA256SUMS`) checks each one.

## Put it on a server

1. Unzip. Upload the **contents** of the `site` folder to the root of your web server, so that `/src/phone/` opens the
   phone app. The pages use paths from the root: they do not work from a sub-folder.
2. Serve it over **https**. Browsers open the microphone and keep the offline copy only on a secure page.
3. No other setting is needed. Every page carries its own Content-Security-Policy, and nothing is fetched from any
   other address. If your server can add response headers, add `Content-Security-Policy: frame-ancestors 'self'`, so
   no other site can show STRATUM's pages inside its own (a page cannot set this for itself).

The addresses:

- Phone app: `https://<your-host>/src/phone/`
- Staff board, on a laptop: `https://<your-host>/src/board/`
- Trainer demo: `https://<your-host>/src/board/trainer.html`

## What your server sees

The app makes no network request while it runs. Your server still sees what every web server sees: the address of
each phone or laptop that loads a page, the time, and its browser, when the app is first opened and each time the
browser checks for a new copy (the file `sw.js`). Keep your server's access logs short, or turn them off, and say in
your own privacy notice who runs the server.

## Updating

Upload a newer zip's `site` folder over the old one. Phones keep running the copy they saved until the person taps
Update, or until every STRATUM tab has closed. Nothing updates without that.

## Limits

- No partner has tested STRATUM on its own phones yet. Before a pilot, read `docs/shelter-mode.md`, `docs/limits.md`
  and the partner pack (`docs/partner-pack/`) in the project's repository: this zip holds the app only.
- Do not rely on STRATUM for medical equipment or life-safety decisions.

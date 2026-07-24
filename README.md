# Qualicheck CMS — SOA Generator

Static dashboard shell (HTML/CSS/vanilla JS) with a working **Reporting → SOA
Generator** page. All other sidebar sections render a "Coming Soon" state.
No build step — deployable as-is to GitHub Pages.

```
index.html
css/styles.css
js/app.js            → sidebar + hash router
js/soa-generator.js  → form, preview, PDF/XLSX export
js/gsheet-api.js     → Apps Script API client (edit APPS_SCRIPT_URL here)
assets/              → placeholder logo, avatar, letterhead, signature
Code.gs              → Google Apps Script backend (paste into the Sheet)
```

## 1. Set up the Google Apps Script backend

1. Open the Google Sheet that has the `RAW DATA` tab and a `Partners` tab.
2. **Extensions → Apps Script**, delete the default `Code.gs` contents, and
   paste in this repo's `Code.gs`.
3. Adjust `CONFIG` at the top of `Code.gs` if your sheet/column layout ever
   changes (columns are currently mapped exactly per the brief: A, C, I, K,
   M, O, Q, S, U, W, Z).
3b. In the Apps Script editor's function dropdown (top toolbar), select
   **`setupSpreadsheet`** and click **▶ Run**. This creates the `RAW DATA`
   and `Partners` tabs if they don't exist yet, and writes the correct
   header label into each mapped column (A, C, I, K, M, O, Q, S, U, W, Z)
   — without touching any column that already has a header. Re-running it
   any time is safe. After the first run, a **Qualicheck SOA** menu also
   appears in the spreadsheet itself, so you can re-run setup from there
   without opening the script editor again.
4. **Deploy → New deployment**:
   - Type: **Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
5. Click **Deploy**, authorize the script, and copy the generated `/exec`
   URL.
6. Test it directly in a browser first:
   - `.../exec?action=partners`
   - `.../exec?action=soaData&partner=YAKAP&from=2026-01-01&to=2026-01-31`

Apps Script web apps deployed with "Anyone" access allow cross-origin `GET`
requests by default (no extra CORS headers needed for a simple `fetch()`
call like the one this app makes).

## 2. Wire up the frontend

Open `js/gsheet-api.js` and replace:

```js
const APPS_SCRIPT_URL = "https://script.google.com/macros/s/REPLACE_WITH_YOUR_DEPLOYMENT_ID/exec";
```

with the `/exec` URL from step 1.5.

## 3. (Optional) swap in real branding

The letterhead logo (`assets/clinic-logo-placeholder.svg`) and the signature
(`assets/signature-placeholder.svg`) are referenced as local files under
`assets/` for easy local preview. To use your real clinic logo and
signature:

1. Drop your PNG files into `assets/` (e.g. `assets/clinic-logo.png`,
   `assets/signature.png`).
2. In `index.html`, point `#docLogo`'s `src` at your logo file, and the
   `<img>` inside `.soa-signature-block` at your signature file.

If you'd rather not commit the images to the repo, push them anywhere
public (e.g. Google Drive with "Anyone with the link", or a separate
GitHub repo) and point `src` at the raw file URL instead — no other app
logic changes needed either way.

## 4. Deploy to GitHub Pages

1. Push this folder to a GitHub repo.
2. **Settings → Pages → Deploy from a branch**, pick `main` (or your default
   branch) and `/ (root)`.
3. GitHub Pages serves `index.html` at `https://<user>.github.io/<repo>/`.

No further build/bundle step is required — everything is loaded via CDN
(`Inter` font, `html2pdf.js`, `SheetJS`).

## Notes on the partner-matching logic

`Code.gs` keeps a `PARTNER_PATTERNS` array mapping partner name → regex,
mirroring the existing spreadsheet formulas (e.g. `OM` requires a `/OM`
prefix, `CGSP/OM` is an exact match). Any partner added to the `Partners`
sheet that **isn't** in that list automatically falls back to a plain
case-insensitive "contains" match on its own name — so most new partners
need zero code changes; only ones with special matching rules need an entry
added to `PARTNER_PATTERNS`.

## Notes on pagination, margins & orientation

"Download PDF" delegates to the browser's native print flow (`window.print()`,
same as Ctrl/Cmd+P), so the exported PDF is exactly the print-ready layout.
The line-item table flows continuously across pages — its header row repeats
on every page and each `<tr>` is marked `break-inside: avoid` — instead of
forcing a fixed number of rows per page, so long statements never get cut
mid-page or restart with an inconsistent gap. Page margins are set to
"Narrow" (0.5in on all sides, baked into `#soa-template`'s own padding, with
`@page { margin: 0 }` in the print stylesheet so the browser doesn't add its
own on top). The orientation toggle button next to "With Sign" flips the
preview/export between portrait and landscape by swapping an injected
`@page { size: A4 portrait|landscape }` rule at runtime
(`js/soa-generator.js`, `applyOrientation`).

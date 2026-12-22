# Edublogs Photo Album three-box contract

The school-year viewer release is `2026.12.21.6`.

Pin the immutable distribution commit `8508bbaf2110fa04ce53114fd4391fb34ddfd9f0`.
The distribution contains only the exact release tree from source commit
`eb980328b9618751d16bda86837b158112910e75` so the CDN can serve all files within its package size limit.

**Host requirement:** the Edublogs Photo Album Page uses the **Full Width** page template.

The permanent law is:

> **Edublogs provides the doorway. The repository owns the room.**

The three Edublogs boxes are intentionally tiny:

1. `HTML-BOX.html` contains one stable mount plus the small friendly unavailable/check-back-later sign.
2. `CSS-BOX.css` styles only that unavailable sign. It owns no Photo Album layout, breakout, theme or animation.
3. `JAVASCRIPT-BOX.js` injects one exact immutable repository bootstrap. It contains no Photo Album application logic, construction banner, loading experience, MutationObserver, diagnostics or repository-DOM selectors.

The immutable repository bootstrap then loads:

```text
releases/photo-album/2026.12.21.6/bootstrap.js
releases/photo-album/2026.12.21.6/assets/photo-album.css
releases/photo-album/2026.12.21.6/assets/photo-album.js
```

Page 109 keeps its existing HTML and fallback CSS. Use the checked-in JavaScript injector for this upgrade. It preloads the same immutable script while the host parser reaches the mount. An anonymous preconnect to the existing reader origin overlaps connection setup with that download. It sends no request for a manifest or photo. A single early check can start the viewer before footer completion. The DOMContentLoaded fallback and mount guard handle slower parsing and prevent a second launch. The shell uses a separate pin.

The album Worker serves these documents at https://hrv-photo-album.drminty17.workers.dev

- `/manifest.json` contains the current school year.
- `/years.json` lists published years and their manifest URLs.
- `/years/2025-2026/manifest.json` contains the approved archive and the selected version of each theme.

The album opens the current year by default. With zero photos the hero offers an archive link. A single photo is static. Two or more enable the carousel. The archive keeps its navigation and photo viewer in the selected year. The 60-photo grid preserves the full lightbox sequence. This release does not change the WordPress media library, the homepage ribbon or Drive.

Visible current-year views recheck the public manifest after 15 seconds when empty and 30 seconds when populated. Returning to the tab or reconnecting also refreshes the view. An unchanged manifest keeps the current view. Additions can wait for an open photo to close. A verified removal takes effect immediately. Historical years are never polled.

Page 109 uses the same animated themes. The carousel fits each complete gallery JPEG in its original colors. The viewer requests visible tiles immediately, uses lower priority for nearby tiles, and shows each photo as soon as it loads. On direct album links it aligns the gallery when the first row would be offscreen, preserving restored scroll positions. The current manifest authorizes the photos independently of the optional year menu.

The bootstrap starts a credential-free, no-store manifest request alongside the runtime. A delayed startup discards the early response. The same manifest parser checks all responses. Retry and withdrawal checks always issue fresh requests. Visible tiles decode synchronously. The current grid requests lossless 288 or 576 pixel crops only when they cover the actual device pixels. Larger images, missing variants, the hero and the lightbox keep using the approved gallery JPEG. Only matching images can be reused on this page within the current manifest check interval. The carousel waits for the incoming photo to decode before moving.

On suitable connections the viewer can prepare five nearby preview positions while the first screen loads. As soon as a visible photo is ready, it starts batches of at most ten low-priority requests roughly 60 ms apart. The limit is two screens with at most 20 positions per screen. Ordinary JPEG lookahead still waits for visible photos to finish and stops at one screen. The second screen accepts only protected current-year previews sized for this display. The viewer checks the next rows during continuous scrolling and raises the priority of approaching images without restarting their requests. It starts no new background requests when the page is hidden or the lightbox is open. It skips offline, data-saving, metered, cellular and slow connections when the browser reports those conditions.

Hard refresh the album, then scroll rapidly through all 50 Pumpkin Patch photos. Measure when the photos appear in captured frames, excluding the old page and loading placeholders. Record any gaps and compare the first pass with the return scroll. Load events and opacity alone cannot demonstrate that photos are visible.

Direct links to a current album can request groups of up to five previews alongside the live manifest. Only the automatic reader supports this optional path. The reader checks each group against the signed selection before and after image reads. The viewer matches the fresh manifest digest, album, order, photo ID and measured resolution before display. Temporary URLs are revoked after decoding. The opening groups can supply nearby tiles as well as visible ones. The viewer gives a slow layout up to 120 ms to report its size. A missing group falls back after 500 ms at most, subject to the original two-second freshness deadline. Blocked URLs and mismatches use the ordinary authorized tile path. Direct byte decoding and the compatibility decoder both enforce the same bounded lossless WebP checks. This release keeps the same styles, animation assets and full-size image path. No preview bytes are saved across visits.

The 198 viewer tests, TypeScript check and production build passed. All 24 CDN files matched the staged release byte for byte. To roll back this upgrade, restore the prior injector from source commit `bc6ecf56d533f65fb32009c4f48cce8c5076d0c7` with distribution commit `26c618150f5a356f636b70bd177cdc535dde26b1` and release `2026.12.21.5` in the JavaScript injector. Preserve the reader, shell, HTML, fallback CSS and album visibility.

## Historical verification for the August 18 candidate

The `2026.08.18.8` QA run completed successfully against the exact candidate release. It verified:

- all unit tests and the production build;
- no Photo Album-owned `prefers-reduced-motion` / reduced-effects branch;
- repository-owned Amadeus/viewport breakout;
- 1920x911 reference geometry with a 396px Current Memories region;
- four current album covers on one row at 292px each;
- View All with 144 synthetic/test memories and no horizontal overflow;
- Pumpkin Patch, Science Museum, Mushroom Exploration and Zinnia Garden gallery routes;
- governed NL Asset IDs on the four theme worlds;
- themed gallery propagation, return navigation and lightbox opening/closing;
- phone rendering at 390x844.

Automated evidence is committed under:

```text
qa/photo-album/visual-complete-2026-08-18-v8/
```

## Real-host review procedure

1. Confirm the Edublogs Photo Album Page template is **Full Width**.
2. For this Page 109 upgrade, compare the old injector, replace only that script with JAVASCRIPT-BOX.js and verify all other content is unchanged.
3. Save/update the page.
4. Open the public Photo Album in a signed-out browser and hard refresh once.
5. Confirm the repository application replaces the tiny puppy/unavailable sign.
6. At the normal wide desktop reference, confirm the Photo Album environment reaches the viewport edges beneath normal Edublogs navigation, Current Memories is compact, View All is obvious, and the four current album covers occupy one row.
7. Open Pumpkin Patch, Science Museum, Mushroom Exploration and Zinnia Garden; verify each gallery visually changes with its subject and keeps photographs unobscured.
8. Open a photo lightbox, navigate previous/next, close it, and confirm focus/page position recover correctly.
9. Check a phone viewport and confirm the application remains full-width while its internal composition deliberately recomposes.

Local/browser CI evidence does not substitute for this final Amadeus real-host check.

## Failure behavior

If the external bootstrap cannot start, the tiny Edublogs unavailable sign remains. The Edublogs boxes do not attempt to reconstruct a second Photo Album.

If repository bootstrap starts but the runtime fails, the immutable repository bootstrap preserves a simple repository-owned temporary-unavailable state.

## Motion ownership

The Photo Album owns its normal visual animation and Current Memories pause/play interaction. It does **not** own the HRV Reduced Effects policy or a `prefers-reduced-motion` implementation. Any future sitewide reduction control belongs to the global HRV shell.

## Rollback

Do not edit this immutable release in place.

Current recovery surfaces include:

- finished visual release: `2026.08.18.8` at immutable commit `a38a2eb2eb7a9f5e9300b4861bfeae721ec74eb6`;
- prior green visual release: `2026.08.18.6` at immutable commit `b8f8c51ca3f23f279360f23bdd956e39ca64eb23`;
- known-good V2 branch: `photo-album-home-v2-rebuild`;
- known-good V2 commit: `e2b966d193668d8373316760a3531b61eea9653b`;
- backup branch: `backup/photo-album-pre-visual-redesign-2026-08-17`;
- pre-autonomous-partial-redesign backup: `backup/photo-album-visual-redesign-v3-pre-autonomous-rebuild-2026-08-18`.

To roll the Edublogs doorway back, restore the previously preserved three boxes or repoint the tiny injector to the previous known-good immutable Photo Album release. Never use mutable `@main` or `latest` browser assets.

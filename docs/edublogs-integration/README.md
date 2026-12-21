# Edublogs Photo Album three-box contract

The school-year viewer release is `2026.12.21.4`.

Pin the immutable distribution commit `a520fb57363b38b9c9f99b9ce6cc34f063cea2c1`.
The distribution contains only the exact release tree from source commit
`2235bf72fdafe9b0265126d3f0ab3b70ba394d1b` so the CDN can serve all files within its package size limit.

**Host requirement:** the Edublogs Photo Album Page uses the **Full Width** page template.

The permanent law is:

> **Edublogs provides the doorway. The repository owns the room.**

The three Edublogs boxes are intentionally tiny:

1. `HTML-BOX.html` contains one stable mount plus the small friendly unavailable/check-back-later sign.
2. `CSS-BOX.css` styles only that unavailable sign. It owns no Photo Album layout, breakout, theme or animation.
3. `JAVASCRIPT-BOX.js` injects one exact immutable repository bootstrap. It contains no Photo Album application logic, construction banner, loading experience, MutationObserver, diagnostics or repository-DOM selectors.

The immutable repository bootstrap then loads:

```text
releases/photo-album/2026.12.21.4/bootstrap.js
releases/photo-album/2026.12.21.4/assets/photo-album.css
releases/photo-album/2026.12.21.4/assets/photo-album.js
```

Page 109 keeps its existing HTML and fallback CSS. Update only the commit and release ID in the JavaScript box. The shell uses a separate pin.

The album Worker serves these documents at https://hrv-photo-album.drminty17.workers.dev

- `/manifest.json` contains the current school year.
- `/years.json` lists published years and their manifest URLs.
- `/years/2025-2026/manifest.json` contains the approved archive and the selected version of each theme.

The album opens the current year by default. With zero photos the hero offers an archive link. A single photo is static. Two or more enable the carousel. The archive keeps its navigation and photo viewer in the selected year. The 60-photo grid preserves the full lightbox sequence. This release does not change the WordPress media library, the homepage ribbon or Drive.

Visible current-year views recheck the public manifest after 15 seconds when empty and 30 seconds when populated. Returning to the tab or reconnecting also refreshes the view. An unchanged manifest keeps the current view. Additions can wait for an open photo to close. A verified removal takes effect immediately. Historical years are never polled.

Page 109 uses the same animated themes. The carousel fits each complete gallery JPEG in its original colors. The viewer requests visible tiles immediately, uses lower priority for nearby tiles, and shows each photo as soon as it loads. On direct album links it aligns the gallery when the first row would be offscreen, preserving restored scroll positions. The current manifest authorizes the photos independently of the optional year menu.

The bootstrap starts a credential-free, no-store manifest request alongside the runtime. A delayed startup discards the early response. The same manifest parser checks all responses. Retry and withdrawal checks always issue fresh requests. Visible tiles decode synchronously. The current grid requests lossless 288 or 576 pixel crops only when they cover the actual device pixels. Larger images, missing variants, the hero and the lightbox keep using the approved gallery JPEG. Eligible connections can load the next screen at low priority after the visible rows settle. Only matching images can be reused on this page within the current manifest check interval. The carousel waits for the incoming photo to decode before moving. Measure actual screen pixels after a hard refresh, excluding the old page and loading placeholders. Load events and opacity alone cannot demonstrate that photos are visible.

Direct links to a current album can request groups of up to five previews alongside the live manifest. Only the automatic reader supports this optional path. The reader checks each group against the signed selection before and after image reads. The viewer matches the fresh manifest digest, album, order, photo ID and measured resolution before display. Temporary URLs are revoked after decoding. Slow groups, blocked URLs and mismatches fall back to the ordinary authorized tile path. This release keeps the same styles, animation assets and full-size image path. No preview bytes are saved across visits.

The 182 viewer tests, TypeScript check and production build passed. All 24 CDN files matched the staged release byte for byte. To roll back, restore only the commit `b8a185fd8cfef5e2aa73e7f2effd4c07d5bf00ab` and release `2026.12.21.3` in the JavaScript injector. Preserve the reader, shell, HTML, fallback CSS and album visibility.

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
2. Replace the current page HTML, CSS and JavaScript boxes with the three files in this directory.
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

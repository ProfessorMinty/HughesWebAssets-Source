# Photo Album motion and cover placement

## December 13, 2026

The viewer branch stages `2026.12.13.1` in the [release directory](../releases/photo-album/2026.12.13.1/). Publishing a reviewed artwork pack, selecting it for an album and changing the Edublogs loader are separate actions. This source change leaves each of those choices with its current owner.

## Creating a theme

The Album owner compiles the eight artwork slots, checks the approval, and versions the resulting recipe. Studio saves its exact theme ID and version. The viewer adds a local motion profile when [reading a ready catalog entry](../apps/photo-album/src/data/theme-catalog.ts). This leaves the approved recipe bytes and version unchanged and adds no setup step for the teacher.

- The [motion plan](../apps/photo-album/src/album-motion-plan.ts) assigns the original 50 stable IDs to 22 profiles. Album titles, display names, and externally supplied animation instructions have no effect on that choice.
- Every additional valid theme gets `glow`, a gently moving painted star and warm points of light. To give a future design a unique subject, map its stable ID to an existing or new tested profile in that file. The new ID already works while its special artwork is being prepared.
- Each profile names the underlying page atmosphere, sprite, path and particles. The Space folder uses a satellite because its frame already contains a rocket. Inside, the rocket flies across the header.
- A missing selection keeps the native album. An incomplete, duplicate, stale, unapproved or invalid selection falls back to the native Memory presentation. The reserved `memory` identifier stays outside the saved design catalog. The catalog still validates the owner's accessibility metadata independently of playback.
- The original `styles/album-actors.webp` is the source for 16 lossless motifs. Each theme requests only the motifs it uses. Keep the complete release manifest and all listed files together when serving the viewer. Theme-specific cover and page images still come from the approved catalog.
- When the sheet or its ordering changes, run `node tools/generate-album-actors.mjs` with Node 24 and Sharp 0.34.5 available. The generator verifies each pixel’s alpha and every visible color before writing each motif and keeps the original 313.5px framing in CSS. Commit the generated WebP files and CSS together. Pass `--check` for read-only verification of the existing motifs and stylesheet. Normal builds and tests do not need Sharp.

## Display and controls

The existing `photo-frame` slot belongs to the album folder on a current or archived year’s shelf. The representative photo sits underneath a known transparent cutout. The 38 known openings are keyed by asset ID in [theme-recipes.ts](../apps/photo-album/src/theme-recipes.ts). A different frame uses the centered cover treatment. Opening the folder removes its frame. The gallery, filtered View All and lightbox never receive that slot.

Decorations stay at the edges of the folder and around the open page. The new cutout trim and divider IDs render once per surface. A gallery can have a single lower scene below all the photos. Individual photos retain plain gutters and their full-size viewing action.

Every saved theme starts its decorations on the first render of the shelf and open album. CSS loops run continuously, including on mixed shelves with native artwork. Reapplying a theme keeps the existing elements and their animation phase. The viewer ignores legacy artwork settings and leaves site-wide effects policy to the global HRV shell. The Featured Memories carousel retains its own slideshow controls and clock.

## Verification and release boundary

Run `npm run check`. The saved-theme suite covers named assignments, a future ID, a renamed album, selection validity, mixed shelves, navigation and unframed photos. For visual review, serve the staged files together and test the standalone entry and classic bootstrap. Use synthetic data with a large album and verify the following on desktop and phone.

1. Check the shelf, header, return area, all-photos view, lightbox and a prior year.
2. Watch at least two complete loops, including a native folder beside a saved folder. Check the mobile leaf swing and moving star fields for a jump between cycles. The hero should still advance independently.
3. Open with a previous artwork pause saved in the browser. Check that decorations start on their own and that there is no album effects button on the shelf or inside the album.
4. Save a new ready theme, reopen it and undo. Compare the current and school-year manifests and verify that the original revision and photographs are preserved.

The local rehearsal used synthetic recipes for all 50 IDs and an additional theme, including an owner-side save, read-back and undo. It verifies the animation behavior. Availability of all final artwork packs in the live selector requires separate catalog approval and publication.

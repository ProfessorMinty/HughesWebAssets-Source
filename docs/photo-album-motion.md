# Photo Album motion and cover placement

## December 13, 2026

The viewer branch stages `2026.12.13.1` in the [release directory](../releases/photo-album/2026.12.13.1/). Publishing a reviewed artwork pack, selecting it for an album and changing the Edublogs loader are separate actions. This source change leaves each of those choices with its current owner.

## Creating a theme

The Album owner compiles the eight artwork slots, checks the approval, and versions the resulting recipe. Studio saves its exact theme ID and version. The viewer adds a local motion profile when [reading a ready catalog entry](../apps/photo-album/src/data/theme-catalog.ts). This leaves the approved recipe bytes and version unchanged and adds no setup step for the teacher.

- The [motion plan](../apps/photo-album/src/album-motion-plan.ts) assigns the original 50 stable IDs to 22 profiles. Album titles, display names, and externally supplied animation instructions have no effect on that choice.
- Every additional valid theme gets `glow`, a gently moving painted star and warm points of light. To give a future design a unique subject, map its stable ID to an existing or new tested profile in that file. The new ID already works while its special artwork is being prepared.
- Each profile names the underlying page atmosphere, sprite, path and particles. The Space folder uses a satellite because its frame already contains a rocket. Inside, the rocket flies across the header.
- A missing selection keeps the native album. An incomplete, duplicate, stale, unapproved or invalid selection falls back to the native Memory presentation. The reserved `memory` identifier stays outside the saved design catalog. The viewer expects the owner’s stable reduced-motion fallback.
- The 16 motifs in `styles/album-actors.webp` are an original image-generated sheet for this viewer. Vite emits a single hashed WebP alongside its CSS. Preserve all files listed in [release.json](../releases/photo-album/2026.12.13.1/release.json) when serving the viewer. Theme-specific cover and page images still come from the approved catalog.

## Display and controls

The existing `photo-frame` slot belongs to the album folder on a current or archived year’s shelf. The representative photo sits underneath a known transparent cutout. The 38 known openings are keyed by asset ID in [theme-recipes.ts](../apps/photo-album/src/theme-recipes.ts). A different frame uses the centered cover treatment. Opening the folder removes its frame. The gallery, filtered View All and lightbox never receive that slot.

Decorations stay at the edges of the folder and around the open page. The new cutout trim and divider IDs render once per surface. A gallery can have a single lower scene below all the photos. Individual photos retain plain gutters and their full-size viewing action.

**Pause artwork** and **Play artwork** control album decorations. On a shelf with both saved and older native themes the choice also applies to the existing animated art. The initial state follows the operating system preference. An explicit choice persists on HTTPS when browser storage is available. Otherwise the mounted application keeps it across routes. The Featured Memories carousel retains its own controls and clock.

## Verification and release boundary

Run `npm run check`. The saved-theme suite covers named assignments, a future ID, a renamed album, selection validity, mixed shelves, navigation and unframed photos. For visual review, serve the staged files together and test the standalone entry and classic bootstrap. Use synthetic data with a large album and verify the following on desktop and phone.

1. Check the shelf, header, return area, all-photos view, lightbox and a prior year.
2. Stop and restart the artwork, including a native folder beside a saved folder. Check that the hero still advances independently.
3. Open with reduced motion, opt in to movement, then reopen and verify the saved preference.
4. Save a new ready theme, reopen it and undo. Compare the current and school-year manifests and verify that the original revision and photographs are preserved.

The local rehearsal used synthetic recipes for all 50 IDs and an additional theme, including an owner-side save, read-back and undo. It verifies the animation behavior. Availability of all final artwork packs in the live selector requires separate catalog approval and publication.

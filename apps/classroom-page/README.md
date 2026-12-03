# Classroom Page builds

The editable visitor source for each approved revision lives at `pages/<page-uuid>/revisions/<revision>/source.json`. Private notes, original pasted HTML and research prompts stay in Studio.

The standalone Node 24 builder validates that source and writes an immutable release containing `source.json`, `index.html`, `story.html` and `release.json`. The manifest identifies the source Page, its host, revision and artifact hashes. The HTML includes the complete classroom presentation, native keyboard-operated exhibit interactions and a collapsed sources panel drawn from the material used on that Page. The installed Edublogs loader mounts the exact fragment in `story.html`.

From the repository root:

```sh
node apps/classroom-page/build/build.mjs apps/classroom-page/pages/<page-uuid>/revisions/<revision>/source.json <revision> releases/classroom-page/<page-uuid>/studio-r<revision> <host-uuid>
```

Supply the lowercase UUID of the installed host that was reviewed in the private preview. Omit that argument when the host has the same identity as the draft. Repeating a build verifies matching output. A different revision belongs in its own release directory. Open `index.html` to inspect the result without a Studio login. External images and embedded videos use the source addresses in the approved document.

The committed builder includes its validation dependency and runs without package installation. Its maintained source starts at the Studio release’s `src/modules/page-drafts/creator-source-build.ts`, `creator-public-render.ts` and `creator-content.ts`. The complete transitive application input set, packager and dependency lock are recorded with their Git blob and SHA-256 hashes in `build/provenance.json`. Studio packages it with `node tools/classroom-page-builder/package.mjs <destination/build.mjs>`.

## Explicit native Posts and museum presentation

The logical renderer name remains `classroom-page`. New native Posts carry `page.nativeKind: "post"` in public source and `nativeKind: "post"` in their release manifest. Their fixed Edublogs host remains a native Post. Studio verifies the native ID and actual canonical permalink, preserves the host body, and records that verified identity in `native-host.json` beside a selected immutable release. The standalone builder does not invent or verify that host identity.

Version 2 visitor sources without `experience` retain their exact renderer bytes. Museum presentation opts into `data.schemaVersion: "3.0"` with `experience.version: 1`, explicit decorative tokens, optional opening moment, and heading-bound station layout choices. Version 3 manifests are also explicit. Educational content, licensed images, source credits and text remain structured content; decorative symbols cannot substitute for educational visuals. No arbitrary script allowance is introduced.

Museum motion consumes the shared site-shell contract `html[data-hrv-effects="full"|"reduced"]`. Full is the default; the renderer has no local preference, storage or control. The shared shell owns the persistent choice. The matching shell release, actual native host, accessibility, responsive behavior and creative quality must be accepted together before the museum publication gate is opened. Native Post acceptance also includes permalink, index, excerpt, feed, unavailable and restore behavior. These gates are independent of the still-deferred AI provider decision.

## Rich version 4 content

The December 3 candidate is packaged from application checkpoint `f71a5ed1308a5a901f145bfe0c2314f818c4fba9`. Visitor `data.schemaVersion: "4.0"` supports sourced raster visuals with editable numbered annotations, typed tabs/reveals/comparison panels, and optional `experience.version: 2` presentation. Version 2 presentation adds heading-bound twelve-column compositions, explicit reading surfaces and motifs, typography/density choices, validated contrasting colors, and credited raster decorations. Phone layouts recompose the assigned blocks to full-width rows. Content stays structured and is rendered exactly once in its own station.

The renderer places the selected original raster image on the page; annotations refer to that image. It does not generate an SVG, canvas or CSS drawing to satisfy an educational visual requirement. The older `diagram` block is only a preserved ordered process list. It is not a substitute for a researched educational image.

Media metadata in public source is not independent proof of admission. The private handoff importer must verify the actual allowed raster bytes before publication. Public credits retain original creator/source/license information; private permission correspondence is projected out by the application before this builder receives visitor source. The standalone builder validates the visitor contract and immutable artifact output, but does not fetch images, research a subject, inspect accounts or approve rights.

Rich publication remains gated until the compatible Source candidate, actual media delivery, shared shell and distinct native Page/Post host checks have passed. Publishing this builder to a candidate branch does not open those application gates.

Run the offline compatibility verification:

```sh
node apps/classroom-page/verify-build.mjs
```

It rebuilds the existing approved Page source at revision 2 byte for byte, retains the three exact legacy fixture release digests captured before the rich update, and validates rich Page/Post fixtures. It verifies artifact hashes, retries unchanged outputs, rejects altered immutable output, and rejects unsupported versions, SVG substitutions, cross-station placement and duplicate section identities through the standalone binary. The six fixture cases explicitly identify their synthetic nature. This verifies implementation capability, not live AI research, visual approval, public installation or deployment. Builder provenance is recorded in `build/provenance.json`.

## Synthetic browser verification

The read-only `classroom-page-renderer-ci.yml` workflow runs that byte verification and then `node apps/classroom-page/browser-smoke.mjs` using the existing pinned CI browser. There is no package installation, deployment, public selector change, model request or signed-in browser session. The smoke script uses a new temporary profile and serves only the synthetic fixtures over local HTTP; its content security policy and request interception exclude outside resources.

The prepared browser suite checks legacy and rich Page/native Post fixtures at desktop and mobile sizes: eight cases. It exercises labelled comparison controls and disclosures, opens source credits, checks readable content for horizontal overflow and verifies explicit Full/Reduced Effects. Rich cases also decode a known synthetic PNG, exercise annotations and all three panel types, verify a native radio choice by keyboard, and check that Reduced Effects stops raster ornaments. An operating-system Reduced Motion preference does not silently change the owner-selected Full default. It saves full-page Full and Reduced screenshots, browser version, source commit and artifact hashes in `artifacts/classroom-page-browser`. Set `CLASSROOM_CHROME_PATH` for a local installed Chrome and optionally `CLASSROOM_BROWSER_OUTPUT` for a different evidence directory.

`fixtures/synthetic-raster.json` contains a small PNG test swatch, its exact hash and dimensions. The smoke server maps only the known fixture image URL to those local bytes; it does not alter canonical release artifacts or contact the example source domain. The swatch proves image transport/decoding and annotation geometry only. It is deliberately not a classroom diagram, a scientific source, an image selection approval or evidence of production media admission.

Those screenshots require visual review. Passing synthetic checks does not establish the original prompt's full creative quality, fresh research, real educational image selection, complete assistive-technology acceptance, installation of the shared shell or Edublogs host/feed behavior. The publication gates remain closed until their separate acceptance records exist.

The first expanded [CI run](https://github.com/ProfessorMinty/HughesWebAssets-Source/actions/runs/47176413517) at candidate `fc48356f4fbea5baca658ed2ccfd58a377a4c575` passed the offline suite and four legacy browser cases, then failed while checking the first rich Page's Reduced Effects. Rich markup adds atmosphere art after the two ambient layers, so an inherited `i:last-child` selector no longer identifies the second layer. The rich renderer and browser harness now address that layer by `i:nth-of-type(2)`; legacy renderer bytes are preserved. The harness also checks that this layer actually animates in Full Effects. Focused application tests and the six offline cases pass after the correction; a new browser run is still required. See `build/provenance.json` for the recorded verification state.

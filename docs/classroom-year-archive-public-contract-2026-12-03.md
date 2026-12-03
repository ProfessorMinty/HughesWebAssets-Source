# Successor school-year archives: public contract candidate

Status: Source implementation candidate. No native Page, CDN object, Hub selection, live source branch, application dependency or deployment was changed by this work.

The remote parent was checked read-only against PR 26 before editing: `feature/lanternworks-independent-source-2026-11-20`, commit `644d88f0efc50f9930ca6905087c0ed5033de010`, based on `692f4fa0ba477624c298e0e01aff0321fdb189c4`. The local private v2 compiler matched the remote Git blob `8e666845fe39bc4b3c8a042dce8f919cab02e762`.

## What this closes

The previous v2 compiler already froze the complete year, including content outside the visible galleries. Its manifest, renderer and installation record deliberately described a private candidate with no numeric native Page. The existing `hub.publish-archive` command could link a registered route, but could not register a newly created archive route.

This candidate adds an explicit public wrapper around the unchanged private content contract. It binds one complete frozen year to one distinct native Full Width Page, builds hash-addressed browser artifacts, generates the exact tiny native doorway, verifies saved native content and delivered bytes, and produces the narrow typed archive-link command. It also gives that command an optional successor archive-route registration payload. It does not substitute an archive URL for verified publication.

## Contracts and ownership

| Contract | Responsibility |
| --- | --- |
| Existing `hrv-year-archive-source/2.0` | Immutable complete year, original membership, resolved destination identities and exact source hashes. It remains a private candidate with a null native Page. |
| Existing runtime `2.0` | Preserved complete collection and reusable rendering/search/filter behavior. Its private flags remain unchanged. |
| `hrv-year-archive-publication/1.0.0` | Source snapshot, exact private runtime payload, native year/Page identity, and four immutable browser artifacts. Its digest is the publication identity. |
| `hrv-year-archive-native-binding/1.0.0` | Comparison of an authenticated native readback against the exact native identity and generated doorway. Draft and published receipts are distinct. |
| `hrv-year-archive-delivery/1.0.0` | Byte/hash/size comparison for the bootstrap, renderer, styles, host compatibility and publication JSON. |
| `hrv-year-archive-public-installation/1.0.0` | Local package handoff, explicitly `prepared-not-installed`, with no source/native/delivery mutation and no fabricated ready-to-publish commands. |

The pure functions do not authenticate callers, perform HTTP reads, publish files or grant authority. Readbacks must come from the owning authenticated server/native helper; a caller-created JSON receipt is not a bearer credential or approval. The application must retain receipts in its protected storage and re-observe source, native Page and delivery immediately before activation.

The reserved host must be a native `page`, a direct child of Hub Page 17, with the exact slug `archive-YYYY-YYYY`, the exact `/hub/archive-YYYY-YYYY/` route and `page_fullwidth.php`. Production Hub 17, review Hub 2589, legacy archive 2627 and private helpers 2680/2689/2691 are protected. Existing route refs, paths and numeric Page IDs cannot be overwritten or borrowed.

The Source-owned public renderer provides the application UI, scoped styles, full viewport breakout and host compatibility. The native doorway contains only the fallback mount, fallback CSS and immutable bootstrap injection. The normal site navigation remains visible. Only ancestors of the verified archive mount and its own native title/footer receive reversible host markers.

Native block serialization matches the proven Lanternworks `src/modules/page-drafts/doorway-markup.ts` contract: one Gutenberg Custom HTML block containing `<style data-wp-block-html="css">`, then `<script data-wp-block-html="js">`, then the HTML field. Readback permits the editor's field reordering and boundary whitespace while requiring those exact field markers and exact field contents. Unmarked executable HTML, missing/duplicated fields and extra content fail verification.

## Exact build and publication flow

1. Read the current owning Hub source and route documents at an exact Git commit, then freeze the complete outgoing year before any rollover operations clear its visible galleries.
2. Reserve or recover a distinct native draft Page through the authenticated helper. Read back its numeric identity, type, parent, slug, Full Width template and status. A proposed number or address is insufficient.
3. Build the public package from those exact inputs and reservation metadata. The resulting `INSTALLATION.json` remains `prepared-not-installed`.
4. Stage only the package's `delivery/` files under `hrv/classroom-year-archives/`, using their exact recorded content types and immutable caching. The separate `review/` input files are private review evidence, not delivery objects.
5. Install the generated three blocks on that owned native draft and read back its exact raw content. `verifyYearArchiveNativeBinding` accepts only the exact identity and doorway. A draft receipt permits preview, not a published archive link.
6. Verify the public delivery bytes with `verifyYearArchiveDelivery`. Inspect the actual native preview, then publish the owned Page, re-read it, and verify signed-out rendering. Confirm complete membership, every destination, layout, keyboard/search/filter behavior and the shared effects preference.
7. Re-read the live Source commit and exact input documents. `assertYearArchiveSourceLock` rejects either a changed commit or changed input bytes. Pass the published native binding and matching delivery receipt to `yearArchivePublicationCommand`.
8. Include that command after the source-locked rollover command in the same reviewed Hub proposal. Apply source and registry atomically, then activate the selected Hub channel through its existing lease, approval, conditional selection and readback mechanisms.

The output directory is content-addressed and refuses different bytes at an existing path. Public artifact URLs are hash-addressed; the native injector points to one exact immutable publication and bootstrap. There is no `main`, `latest` or mutable runtime URL.

Local package command:

```bash
node tools/build-classroom-year-archive-publication.mjs \
  --year YYYY-YYYY \
  --source-revision EXACT_COMMIT_SHA \
  --native-page authenticated-native-reservation.json \
  --hub-source exact-hub-source.json \
  --routes exact-routes.json
```

This command prepares and verifies local files. It neither creates the native Page nor proves that a supplied reservation file was obtained through an authenticated live read.

## Narrow typed route extension

`hub.publish-archive` retains the old `archiveId`, `schoolYear`, `routeRef` payload. Existing link-only commands remain valid, including the protected legacy archive's existing route.

An optional `route` is allowed only when the reviewed control manifest declares it. It must identify a successor year from 2026–2027 onward, match all archive/year IDs, use the exact year slug/path, identify a distinct published archive Page under Hub 17, and contain only the allowed route fields. Existing refs/Page IDs and occupied paths fail. The existing command-envelope source and registry hash checks remain mandatory.

The sequence remains: choose the general Hub video when needed; set outgoing TWWL to Coming Soon; clear the two current-year gallery placements; roll to the next year with its first Exploration; then register/link the verified outgoing archive. This changes placement and relationships, not historic catalog membership or destination URLs.

Do not loosen `school-year-release.ts` in Lanternworks until its publisher actually consumes these bound native/delivery receipts. The changed control manifest requires a separately reviewed compatible application pin and owning live Source control update. This Source candidate does not perform either.

## Preservation and compatibility

The original 2025–2026 archive and Page 2627 remain on their v1 contract. All existing release directories remain untouched. Private v2 renderer/CSS/package source is preserved; the v2 compiler's only compatibility adjustment replaces filesystem schema loading with equivalent JSON module imports, allowing its pure contract to be consumed without a runtime filesystem dependency.

For the existing baseline inputs and source revision `692f4fa0ba477624c298e0e01aff0321fdb189c4`, the private artifact identity remains exactly `sha256:8b8b8f7a8eabe3d01fe5227cce8a44c5c934c7a65d8622f050f942a699f4faf8`.

Hub composition restore remains distinct from destination visibility. Restoring the previous Hub must not silently delete or unpublish an already created archive Page. The app's existing A→B→A composition restore should retain its independently recorded native archive binding and publication evidence.

## Validation and the remaining app slice

Run:

```bash
node --test tools/test-classroom-year-archive-v2.mjs tools/test-classroom-year-archive-publication.mjs
node tools/test-classroom-explorations-hub-v2.mjs
```

Coverage includes complete offscreen/outgoing membership, private/legacy compatibility, exact native identity, missing/mismatched doorway, stale source and input bytes, route/ID/path collisions, old-control compatibility, deterministic immutable files, tampered delivery, real bootstrap execution with verified test responses, fallback on mismatch, duplicate mounting, scoped host changes and teardown.

Local verification on December 3: all 17 archive tests passed (the existing seven private tests and ten public tests), the existing Hub v2 transaction suite passed, and the scoped whitespace check passed. A byte inventory confirmed that all 312 existing release artifacts, the private v2 renderer/CSS/package, canonical Hub source and route registry remained unchanged. The public typography regression check also preserves the original 16px-relative sizes inside an Edublogs fixture whose root font is 10px. Review caught and corrected the leading-decimal CSS conversion and native block serialization issues before this verification. The actual three-field readback and protected helper Page 2691 are covered explicitly.

The native IDs in automated tests are fixtures. These tests are engineering evidence; real Edublogs/viewport/CDN acceptance is still required.

The next app slice is concrete: protected archive reservation/publication records and idempotent retries; authenticated helper support for an archive kind; exact byte staging and native/public readback; saved proposal-to-archive binding; publisher-side validation at both release handoff and activation; and a Years workspace that can create the first next-year Exploration without changing the current Hub or asking the teacher to find a numeric Page ID. Preserve separate review/production channels and reconcile uncertain writes before retrying.

Hub theme selection remains separate. This candidate introduces no default-theme change, invented approved palette list or broader Hub renderer redesign.

# R-099 findings from the e2e run (tester)

Tests: `e2e/ui/r099.test.ts` (15 tests, fake Google SDK, no network). All pass.

## F-1 (P3, UI) Lightbox ignores an arrow key pressed during the slide animation
Steps: Photos > By Place (or any view), open a photo, press ArrowRight, and press ArrowRight again within about 0.5 s.
Expected: the second press moves to the next photo. Actual: it is dropped; the URL keeps the first photo (`?p=...`).
Seen between Beijing and the first No Location photo in By Place. The test waits 600 ms between presses. Likely not specific to R-099; not checked in By Date.

## F-2 (P3, data) Nearby points get different city sections
Two points about 50 m apart in central Paris resolve to "Paris" and "Paris 04 Hôtel-de-Ville" from the offline place data, so one neighbourhood becomes two city sections under France (48.8561,2.3515 vs 48.8566,2.3522).
Not a code error; the offline gazetteer is fine-grained. Owner may want nearby arrondissement-like names merged. The test uses points that resolve to one name.

## B-012 still open
`e2e/ui/photos.test.ts` "Escape clears the selection after the day tick was clicked (B-012)" fails (known, failing on purpose).

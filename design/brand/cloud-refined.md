# Cloud Home mark: cloud drive at home (R-072, round 2)

The owner denied variants A and B (plan/APPROVALS.md A-003) and asked: "Follow Apple SF Symbol style. I hope the brand can present cloud drive at home." This file replaces the earlier A/B notes. `cloud-a.svg`, `cloud-b.svg` and the A/B favicon/dark files are the denied directions and are still in the folder; they should be removed with `git rm` once the owner picks C or D (this session had no shell, so nothing was deleted).

The base is unchanged: the report-site cloud (same path, three lobes and a flat base, 1024 grid) on the brand-blue squircle tile. The two new variants add the "home" half of the idea using SF Symbols rules (`sf-symbols.md`, `icons.md`): one stroke weight per glyph, round caps and joins, simple geometry, optical balance, and a form that survives in a single colour.

## Variants

| | Idea | Style | Files |
|---|---|---|---|
| **C, Hearth** | A house sits inside the cloud: the drive is the cloud, home is what it holds. Reads like `cloud` + `house` composed as a symbol. | Outline. Cloud 46 u stroke, house 34 u (inner glyph lighter, as SF composed symbols do). Round caps and joins. | `cloud-c.svg`, `cloud-c-dark.svg`, `cloud-c-favicon.svg` |
| **D, Roofline** | The cloud is the house: a roof chevron over a solid cloud body, with an arched doorway cut through the cloud's base. A cloud wearing a roof is a home. | Filled body plus one 56 u stroke for the roof, same round terminals. The door is a true knock-out (SVG mask), so it works on any background. | `cloud-d.svg`, `cloud-d-dark.svg`, `cloud-d-favicon.svg` |

Units are viewBox units on the 1024 tile. Favicons are heavier and simplified: C becomes a solid white cloud with a solid blue house cut into it (no outline, no gradient, no filter); D uses an 84 u roof stroke and a wider 72 u door. Both are flat #1668e0 with white, about 5.4:1, above the 3:1 graphic-object floor.

## Light, dark, monochrome

- Light: blue tile #4aa8ff to #0a58d0, white glyph (D body gets a #fff to #dcebff gradient), one soft shadow under the glyph.
- Dark: graphite tile #3a3a3c to #1c1c1e, glyph in blue #6cb8ff to #2a7af0 (same pairing the old B-dark used). Blue on graphite is above 4.5:1 at its darkest stop.
- Monochrome: both glyphs are one colour with no inner fill tricks (D's door is a cut, C's house is a stroke), so they work as a template glyph in the product's `currentColor` icon slot or a one-colour print. Strip the tile and gradients, keep the glyph paths.

## Recommendation

D at small sizes (favicon, tab, 16 to 24 px): the roof and door read as one bold silhouette, and "home" is visible even at 16 px. C at large sizes (logo, sign-in, OG image): it is the more explicit "cloud with a house in it" and the house detail needs about 48 px to resolve. If one mark must serve every size, choose D. Unrendered caveat below applies to both.

## Rules (carried over)

- No text in the mark; the wordmark "Cloud Home" is set in the system font.
- OS app icon: supply a full-bleed square and let the system mask it (`app-icons.md`); replace the tile path with a plain rect. Clear space: about 12% of the tile.
- Minimum 16 px using the favicon file. Do not add a second brand colour.
- When several SVGs are inlined on one page, `id`s must be unique. The ids here are prefixed per file (`c-`, `cd-`, `d-`, `dd-`, `df-`).

## Not yet done

- (Superseded by "Round 3" at the end of this file: files were rendered and the corner replaced.) Not rendered: there was no shell in this session, so there are no PNG previews. Check each SVG at 16, 32 and 256 px in a browser, `rsvg-convert` or `qlmanage -t -s 256 file.svg`. Likely tuning points: the house/roof proportions in C, and the door width in D at 16 px.
- Corner curve is the same cubic approximation of a continuous corner used before; review before shipping an OS icon.
- Applying the chosen mark to `manager-site/` (LOGO constant, favicon) is for the frontend. `design/brand/README.md` still lists the old A-001 directions and should be marked superseded.

# Round 3 (A-004 denied): squircle fix and variants E, F, G

Owner feedback: the tile corners were near-circular, "a home inside a cloud is not bad", look at Apple Weather (translucent cloud over a sun), C can stay as a candidate, show more. This round supersedes the "Not yet done" notes above about the corner curve and rendering.

## Corner fix (all variants, including C)

The old tile path was a near-circle. Every tile now uses a continuous-corner squircle on the 1024 grid: radius 229 (22.37%, the standard app-icon ratio) with 60% corner smoothing (the Figma/iOS construction). The same path is in every file. For an OS icon, supply a plain square and let the system mask it (`app-icons.md`).

## Variants

| | Idea | Files |
|---|---|---|
| **C, Hearth** (kept) | Outline cloud with a house inside. Unchanged except for the new tile. | `cloud-c*.svg` |
| **E, Daybreak** | A warm sun behind the upper-right shoulder of a frosted glass cloud; a deep-blue house sits inside the cloud like an etched glyph. The most literal "home inside a cloud" and the most Weather-like. | `cloud-e.svg`, `cloud-e-dark.svg`, `cloud-e-favicon.svg`, `cloud-e-mono.svg` |
| **F, Rooftop sun** | A white house with the sun as its halo, partly behind a wide glass cloud: the roof rises out of the cloud into the light. | `cloud-f*.svg` (same four suffixes) |
| **G, Lamplight** | The house itself is the warm light (amber, soft glow) behind a glass cloud, on a deeper blue or graphite tile. No separate sun: home is the sun. | `cloud-g*.svg` |

Glass: the cloud is a white fill fading from 78% to 38% opacity (light) or 36% to 12% (dark), over a frosted copy of what is behind it (background, sun and house blurred 16 u and clipped to the cloud), with a 5 u edge highlight brightest at the top, and one soft drop shadow. All geometry is original: the cloud path is the report-site cloud, the sun a plain gradient disc (#ffd870 to #ff8a3d).

Favicons (16 to 32 px) are flat, with no glass or blur. E: white cloud, house cut in tile blue, yellow sun. F and G: tile, sun or amber house, white cloud with a tile-coloured keyline. Mono files are one colour (#000): E keeps the sun with a gap around the cloud and the house knocked out; F and G show the roof rising from the cloud and drop the sun and glow.

## Rendered check

All files were rendered in headless Edge and viewed as one sheet at 300 px, with favicons at 128, 32 and 16 px. The corner now matches an iOS icon. At 16 px C and E stay readable (cloud plus house or sun). F and G reduce to a roof over a white cloud: readable, but the sun and glow are lost. In F and G the frosted band where the house meets the cloud is a little busy and the cloud reads as a dome because the roof covers its top lobe; that is the next tuning point. Not checked: the system's own Liquid Glass masking and tinted/clear appearance.

## Recommendation

E for app icon and sign-in (clearest cloud, house and sun; holds up small), C if the owner wants no warm colour. F and G add a second brand hue (amber); if one is chosen, add it to `system.md` for brand moments only.

# Round 4 (A-009 denied): variants H and I

Owner feedback: G is close; mix C and G. The house is not filled with colour, only a border line, and a bit smaller; no amber sun; the translucent cloud works very well. Try once a cloud whose shape is itself a house, referring to the house glyph of Apple's family apps (original artwork only). Keep the 22.37% squircle tile.

| | Idea | Files |
|---|---|---|
| **H, Outline** (C + G) | G's layout and glass cloud, C's outline house. A 30 u white (dark: #d6e9ff) stroked house, about 30% smaller than G's, sits behind the frosted cloud: roof and walls rise out of the glass and fade into it. No fill, no sun, no amber; only a faint white light behind the house so the glass has something to frost. Deep blue tile (light) or graphite (dark). | `cloud-h.svg`, `cloud-h-dark.svg`, `cloud-h-favicon.svg`, `cloud-h-mono.svg` |
| **I, House cloud** (one try) | The cloud silhouette is the house: pitched roof with a softly rounded apex, two round cloud lobes as shoulders where the eaves would be, a flat base, an arched doorway knocked out of the base. One translucent shape, like H. It follows the idea of the Home-app glyph (rounded pentagon house, arched door), not its drawing. | `cloud-i*.svg` (same four suffixes) |

Favicons are flat (no glass, blur or gradient), #1668e0 with white (about 5.4:1, above the 3:1 graphic floor). H: white outlined house above a white cloud with a tile-coloured keyline. I: solid white house-cloud with the door cut through. Mono files are #000 only: H shows the roof outline with a gap around the cloud; I is one shape with the door as a true hole (even-odd), so it works as a template glyph.

## Rendered check (viewed)

Rendered in headless Edge and viewed at 300 px (light, dark, mono, favicon) and at 256, 32 and 16 px.
- H: reads as a house resting in a cloud at 256 and 32 px. At 16 px it is a white cloud with a small roof chevron above it: legible, the walls are lost. The frosted band where the walls enter the cloud is slightly busy in light; first thing to tune if H is chosen (raise the cloud 20 u or shorten the walls).
- I: the first pass was a tent shape and read as a hill; a steeper roof, larger lobes and the arched door fixed that. At 256 and 32 px it reads as a house made of cloud. At 16 px the door is about 2 px and disappears; the silhouette (pitched roof plus two lobes) still says house and cloud. If chosen, widen the favicon door.
- Not checked: the system's own Liquid Glass masking and tinted/clear appearance.

## apple-design review

Checked against `app-icons.md`, `icons.md`, `color.md`, `dark-mode.md`. Findings and changes: (1) H's house was too tall and narrow, reading as a lid on the cloud; widened and shortened it. (2) I's first version failed the "simple, recognisable" test of `icons.md` (tent, no cloud cue); redrawn with larger lobes and a door. (3) Dark variants use a pale blue stroke and glass over graphite, no pure white, per `dark-mode.md`. (4) One brand hue (blue); amber removed, per `branding.md`. (5) No text in the mark.

## Recommendation

H is the safer successor to G (the owner's stated direction); I is the bolder, simpler shape and holds up better small. After the choice, `git rm` the unchosen variants.

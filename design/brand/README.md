# Cloud Home brand directions (R-072 step 1)

> **Superseded.** The owner denied directions A/B/C and asked for the existing report-site cloud icon refined instead. See `cloud-refined.md` and `cloud-a.svg`, `cloud-a-favicon.svg`, `cloud-b.svg`, `cloud-b-dark.svg`. The text below is kept only until the refined cloud is approved, then the `direction-*` folders and this file should be removed.

Three candidate directions. Nothing is applied anywhere yet; `design/system.md` and the mockups are unchanged.

| | Direction | Idea | Colour added to system.md |
|---|---|---|---|
| A | `direction-a/` Hearth | house silhouette with a round window | none (existing blue) |
| B | `direction-b/` Roofbox | amber roof over a teal device with a status light | teal + amber (brand moments only) |
| C | `direction-c/` Open Ring | graphite ring, open, with a blue dot | none (neutrals + existing blue) |

Compare them in `index.html` (open the file directly in a browser; no server, no network). It shows light and dark, 16/32/64/180px, one-colour and app-icon variants, and a phone-width frame; resize the window to check the narrow layout.

## Per-direction files

`mark.svg`, `mark-dark.svg`, `mark-mono.svg`, `wordmark.svg`, `wordmark-dark.svg`, `app-icon.svg`, `app-icon-dark.svg`, `README.md` (rationale in English and 简体中文, tokens, clear space). The mono mark is #000; recolour with a CSS mask or `filter` for one-colour use on any background.

## Known limits

- The wordmark SVGs use live text in the system font stack (SF on Apple platforms, PingFang fallbacks), not outlined paths, because no font tooling was available in this session. Before the chosen direction ships, outline the text so it renders identically everywhere.
- App icons are unmasked 1024px squares with a flat gradient; no custom highlights or shadows, per `app-icons.md` (the system adds them). The tinted/clear appearance is derived by the system from the dark icon.
- PNG previews `previews/dir-{a,b,c}.png` (for the report site, each at most 300KB) are not rendered yet: export them from `index.html` once a renderer is available.
- Product name stays Latin ("Cloud Home") in all three languages; no Chinese wordmark is designed.

## Round 4 (R-072, A-012)

`cloud-j*.svg`: cloud centred, smaller outline house offset to the upper right behind the translucent cloud (placement after a cloud-and-sun composition, whole group optically centred). `cloud-k*.svg`: smaller house inside a centred translucent cloud. Each has light, `-dark` and `-favicon`. Favicon J enlarges the roof; favicon K uses a filled house (the outline is lost at 16 px). H and I stay until the owner picks (A-012).

## Round 5 (R-072, A-013)

Owner note on A-012: keep J's idea (translucent cloud centred, small house), but the house sits centred inside the cloud, smaller relative to it, and propose more than three ideas. All five new variants (`cloud-{l,m,n,o,p}.svg`, each with `-dark` and `-favicon`) use the same cloud (scale 1.2, bounding box centred on the tile, nudged 6 u up) and the same house centre, (512, 522) on the 1024 canvas. That point is deliberately between the cloud's bounding-box centre (y 512) and its mass centroid (about 34 u lower, measured by rasterising the path), because the cloud is flat-bottomed and heavy low; centring on the box alone looked high, centring on the mass looked sunk. The house is 210 u wide, about a third of the cloud's 700 u. The generator is not kept in the repo; the SVGs are the source.

| | Idea | How the house meets the glass |
|---|---|---|
| **L, Frosted** | Outline house behind the glass, J's idea moved to the middle | Deep-blue (dark: pale) stroke seen through the frosted cloud; softest, weakest at small sizes |
| **M, Cut-out** | Solid house silhouette with an arched door | House is knocked out of the glass, so the tile colour shows through; door stays glass. Highest contrast, reads at 16 px |
| **N, Engraved** | Outline house with one round window | Outline cut into the glass as a groove (the glass casts a soft inner shadow into it); window is a hole |
| **O, Inked** | Outline house with chimney and door | Drawn on top of the glass in tile blue (dark: pale), crisp. Chimney breaks the symmetry on purpose and is the first thing lost at 16 px |
| **P, Roof and doorway** | Roof chevron over an arched doorway, no walls | Two strokes on top of the glass; the most abstract and the smallest ink |

Favicons are flat (tile #1668e0 and a white cloud with a tile keyline; the house is drawn in the tile colour). `cloud-round5-sheet.png` shows J and K for reference and L to P at 256 px (light, dark, favicon), then 32 px and 16 px enlarged without smoothing, rendered in headless Edge.

Rendered check (viewed): all five are centred and read as a house in a cloud at 256 px. At 32 px M, N and P read clearly; L is a ghost in the light version; O's chimney becomes a speck. At 16 px only the flat favicons are legible: M (solid house with a door) is clearest, N and P next, L and O weakest. Not checked: the system's own Liquid Glass masking and tinted/clear appearance, and real devices.

apple-design review (`app-icons.md`, `icons.md`, `dark-mode.md`, own judgment where noted). Findings and changes: (1) first pass had the cloud too small in the tile (about 64% wide), so the house dropped below legibility; cloud scaled from 1.1 to 1.2. (2) L's behind-glass house was almost invisible in light; stroke widened to 38 u, frost blur cut from 7 to 3, colour darkened. It stays the faintest: that is the nature of the idea, not a bug. (3) N and L looked alike in light, so N got the round window and a wider groove to make it a different idea. (4) Dark variants keep pale-blue or white-ish marks over graphite, no pure white and no extra hue. (5) No text; one brand hue. (6) Judgment: a house engraved into glass (M, N) keeps the translucency the owner values, because the glass stays one shape; marks drawn on top (O, P) read more like a UI glyph than an icon.

Recommendation: N (outline, as the owner asked, engraved so it stays part of the glass, with a window that gives it a face); M if legibility at 16 px matters most. J to O are not removed; the owner's choice decides which files are deleted.

## Round 6 (R-072, A-014)

Owner note on A-013: keep J, M and a mix; use J's layout (cloud centred, house to the upper right) with a more realistic house taken from M (solid) or O (outline with chimney and door). N rejected. All four variants (`cloud-{q,r,s,t}.svg`, each with `-dark` and `-favicon`) use J's cloud placement and one shared house: pitched roof with eaves overhang, chimney, a door and a four-pane window, body proportion about 5:3, scaled 1.3 and set so most of it clears the cloud. The cloud stays translucent. Comparison with J, M, O: `cloud-round6-sheet.png`. The generator is not kept; the SVGs are the source.

| | House | Meets the glass |
|---|---|---|
| **Q** | Solid (M's silhouette) with door and window holes | Behind the glass; frosted where they overlap |
| **R** | Outline (O's drawing, thinner stroke) | Behind the glass, like J; most detail, weakest small |
| **S** | Solid, door and window in tile colour | In front of the glass with a soft lift shadow; crispest |
| **T** | Solid, knocked out of the glass (M's mechanism) | Where it overlaps the cloud the house becomes a clear window; small slivers where the blur meets the cut |

Favicons are flat: cloud and house in white with a tile-colour halo between them (Q, T: cloud in front; S: house in front; R: thick-stroke outline). 16 px check: S and Q read as a house on a cloud; T and R lose the window and show a roof on a cloud.

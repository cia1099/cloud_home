<!-- Generated from manager-site/src/build/setup/ by `bun run build:wiki`. Edit the source, not this file. -->

# HEIC and AVIF photos: nothing to install

*Works today.* Approved by [A-008](https://report.cia1099.cloudns.ch/decisions/#A-008).

iPhone photos are HEIC by default. The box decodes HEIC and AVIF itself, so these photos get thumbnails and show up in Photos. There is no program to install, no key and no file to edit.

## What it is for

- Dimensions, the date taken (HEIC) and thumbnails for HEIC and AVIF images, in every size including the large one in the lightbox.
- The decoder is part of the program (pure Rust, no system library), so it is updated together with Cloud Home and needs no setup. Its licences are permissive (MIT, Apache-2.0, Zlib).
- Photos older than the feature are read again by the startup backfill, so they appear without re-uploading.

## Check it works

### 1. Upload a HEIC photo

Upload a photo straight from an iPhone, then open Photos in the web app. It shows a thumbnail and sits at its date taken. Opening it shows the large picture.

## If it fails

**A photo still shows a placeholder with a download button**

Only corrupt files keep the placeholder, and files over 200 megapixels are refused. The original is untouched and can be downloaded.

**The photo exists but is missing in Photos**

Photos shows images only, from every folder, never the trash. Check the file is not in the trash and has a picture extension.

Back to [Setup](Setup).

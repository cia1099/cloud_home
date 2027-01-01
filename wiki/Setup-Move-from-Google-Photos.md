<!-- Generated from manager-site/src/build/setup/ by `bun run build:wiki`. Edit the source, not this file. -->

# Moving from Google Photos

*Built, only partly tested with a real account.* Approved by [R-121](https://report.cia1099.cloudns.ch/requirements/#R-121).

> **Needs version 0.7.0 or newer. Not tried with a real export.** The import needs version 0.7.0 or newer; 0.6.0 does not have it, so update the box before you start. It was built from published descriptions of Takeout and tested with made-up data only, not with a real export from Google. Check the summary, and keep your export and your photos at Google until you have looked through the result.

Export your library with Google Takeout, unzip it and drop the folders onto Photos. Dates, places, albums and favorites come along.

## 1. Export with Google Takeout

### 1. Ask for Google Photos only

On [takeout.google.com](https://takeout.google.com), deselect everything, select **Google Photos** and create the export. Google says when it is ready, which can take hours or days.

### 2. Download and unzip every file

Download **all** parts to one computer and unzip **each** of them. A photo and its data can be in different parts, so none may be missing. You get folders such as `Takeout`, `Takeout 2` and so on.

## 2. Import

### 1. Drop all the folders onto Photos together

Open Cloud Home in a browser on that computer, go to **Photos** and drag all the Takeout folders onto the page at once. Dropped onto **Files**, they are ordinary folders. Without dragging: **Settings**, **Photos**, **Choose Folder…** takes one folder that holds them all.

### 2. Read the start sheet, then Import

It counts photos, videos, albums, favorites and what is already in Cloud Home, and warns when parts of the export seem to be missing. Nothing is sent before you press **Import**.

### 3. Keep the tab open

A large library takes hours. Keep the tab open and the computer awake. If the network, the drive or the box goes away, the import waits and goes on by itself. Albums and favorites are added at the end.

### 4. Stopped? Drop the same folders again

After a closed tab, a restart or **Stop Import**, add the same folders again. What is already there is not sent, and albums and favorites are completed. Nothing is added twice.

### 5. Check the summary, then delete

**Show Summary** lists what was imported, what failed, which photos came without Google’s data and which files were left out. Keep the Takeout folders until you have checked.

## What to know

- Photos go into `Photos/`, and into year and month folders when that setting is on, by the date from Google’s data. The time is shown as the clock of the computer you import from.
- Videos are stored next to the photos. They show in Drive, not in Photos, and are not put into albums.
- Edited copies are imported next to the originals, and archived photos like all others. Photos in Google’s Trash are left out. Descriptions are not imported.
- A photo without Google’s data keeps its own date, even if you import again later. The motion part of a live photo usually has none; it takes the date of its photo.
- “Already there” means the same name and size anywhere below `Photos/`. Photos elsewhere in Drive are not compared.
- A photo you removed from an imported album comes back into it when the import runs again.
- An album that already exists under the same name gets the photos; no second album is made.

## If it fails

**It asks you to unzip first**

You dropped the zip files themselves. Unzip each of them and drop the folders.

**It says there is no Google data**

The data files are missing from what you dropped. Unzip every part and drop all the folders together; do not import first and fix later, the dates would not change.

**Some items failed**

The summary lists them with the reason. **Retry Failed** tries just those.

Back to [Setup](Setup).

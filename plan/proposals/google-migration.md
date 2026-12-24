# Proposal: migrate Google Drive and Google Photos into Cloud Home

> **Status: PUBLISHED as report `2026-12-25-0050-google-migration-proposal`
> (https://report.cia1099.cloudns.ch/reports/2026-12-25-0050-google-migration-proposal/), waiting for the owner's answers.**
> The 6 open questions are filed as Q-R120-manager-1..3 and Q-R121-manager-1..3 (`plan/questions/`), answerable on
> the site's Decisions page. R-120 and R-121 are reserved, proposed numbers; they are not in SPEC.md until approved.
> Written 2026-12-16 from a planning session with the owner. Cloud Home facts re-checked against the code on
> `agent/manager` on 2026-12-25 (no upload-code commits since 5510c84); two corrections are marked "(corrected 2026-12-25)".

Final goal: once the open questions are answered, the manager writes a how-to guide on the report site
(a `/setup/` page plus the wiki) and opens R-items for whichever product changes the owner approves.

---

## Part 1: Google Drive

### Owner's starting ideas
1. Sync Drive to the local PC with Google Drive for desktop.
2. Upload the synced folder through the Cloud Home API.
3. Or drag the whole synced folder onto the Cloud Home web app.
4. Keep the exact folder layout and nesting.

**Idea 4 already works.** Dropping a folder, or using the folder picker, walks the whole tree and recreates
every nested folder (`ui/src/upload/collect.ts`, `ui/src/upload/UploadProvider.tsx`).

### Problems found
On the Google side:
- Google Docs, Sheets and Slides sync only as `.gdoc` / `.gsheet` / `.gslides` link files with no content.
  Getting the content needs **Google Takeout**, which exports them as docx / xlsx / pptx.
- Drive for desktop's default **"Stream files"** mode keeps placeholders, not real local copies.
  Switch to **"Mirror files"** and wait until it says it's fully synced.
- "Shared with me" files and Shared drives are not in My Drive. Add them to My Drive first, or they won't be copied.

On the Cloud Home side (as of commit 5510c84, re-checked 2026-12-25):
- **No resume.** Name conflicts are auto-renamed, so dropping the same folder again creates `My Drive(1)`
  and uploads everything a second time.
- **Empty folders are dropped.** The folder walk only collects files.
- **Original modified dates are lost.** Every file gets the upload time. The UI never sends `file.lastModified`,
  and the box never sets a stored file's modified time. (The browser reads `lastModified` in one place only: a drop
  onto Photos with "organize by month" on picks the `Photos/YYYY/MM` folder from it.)
- **Files over 4 GB fail** because of `MAX_UPLOAD_SIZE_MB=4096`; there is no chunked upload.
  The queue runs only 2 uploads at a time (`MAX_CONCURRENT` in `ui/src/upload/model.ts`), and the tab must stay open.

### Plan
1. **Get a complete local copy.** Use Drive for desktop in Mirror mode, or Takeout. For Docs/Sheets/Slides,
   request a Takeout export containing only those types. Unzip every archive into the **same** folder
   (Takeout splits one tree across several zips), then merge the result into the mirror.
   Measure the total size and the file count, and list files over 4 GB (`du -sh`, `find . -size +4G`).
2. **Make the web upload safe for a migration** (a proposed R-item that changes the existing upload,
   no second upload path):
   - When a dropped folder already exists in the destination, merge into it instead of renaming it to `(1)`.
     Skip any file that already exists there with the same name and size, so the import can be resumed.
   - Create empty folders.
   - Keep each file's original modified time: the UI sends `lastModified` and the backend stores it.
   - Decide how files over 4 GB are handled: raise the limit, or list them for manual handling.
3. **Run it.** Drag `My Drive` onto the Files page and keep the tab open. If it stops, drag it again and
   only the missing files upload. Afterwards, compare file counts and total size.

The API script (idea 2) is **not recommended**: it would be a second upload code path for a one-time job.
Reconsider it only if the Drive is very large (hundreds of GB or 100k+ files) and an unattended run is wanted.

---

## Part 2: Google Photos

Google Takeout is the **only** bulk way out. Drive for desktop stopped syncing Photos in 2019, and since
March 2025 the Google Photos API only lets apps read photos they uploaded themselves.

### Takeout quirks and their effect on Cloud Home
| Takeout behaviour | Effect if the export is uploaded as-is |
|---|---|
| `Photos from YYYY/` folders, **plus a folder per album with a second copy of each photo** | Every album photo is stored twice (the Duplicates view finds them; cleanup is manual) |
| A `.json` file next to every photo holding the date taken, GPS, description and favourite flag | Dropped onto Photos, the JSON files are skipped ("Other files were skipped"); dropped in Files they clutter the folders. Either way Cloud Home ignores what's in them |
| A drop onto Photos keeps the dropped folder's subfolders (corrected 2026-12-25: new detail) | An as-is Takeout folder lands as `Photos/Takeout/Google Photos/…` (or under `Photos/YYYY/MM/`), album folders included |
| Photos with no EXIF date (screenshots, WhatsApp/scanned images, dates edited in Google) | The timeline falls back to the modified time of the copy on the box, which is written during the upload, so they all pile up on the **upload day** (corrected 2026-12-25: was "export day") |
| GPS stored only in the JSON, not in the photo | The photo is missing from Map and Places |
| `-edited` copies next to originals | Both versions appear in Photos |
| Live Photos (HEIC + MOV), Pixel motion photos, videos | **Photos mode is images only**, so videos appear only in Drive mode |
| Locked Folder isn't exported; Storage-saver photos are already compressed | The originals can't be recovered; move items out of Locked Folder before exporting |

Cloud Home already has: manual albums, favourites, GPS/places from EXIF, a `Photos` folder with an optional
`YYYY/MM` layout, SHA-256 duplicate detection, and HEIC decoding (see `spec/backend.md`, the Photos section).

### Option A: tidy the export locally, then upload (no product change)
Unzip all archives into one folder. Run Google Photos Takeout Helper (GPTH) or `exiftool` to copy dates and
GPS from the JSON files into the photos, drop the album copies and JSON files, and sort into year/month folders.
Then drag the result into `Photos/`.
**What you lose:** albums, favourites and descriptions.

### Option B (recommended): a "Google Photos import" in the web app (new R-item)
The owner drops the unzipped Takeout folder onto Photos, and the browser:
- pairs each photo with its JSON and uploads each photo **once** (album copies are matched to it), skipping the JSON files;
- sends the date taken and GPS from the JSON with the upload. The backend needs one small addition to accept
  these and store them as the photo's date (a new `taken_source` value) and location;
- recreates **albums** and **favourites** through the existing album and favourites APIs;
- files photos under `Photos/` using the existing month-folder setting;
- can be resumed, using the same skip-existing logic as Drive Plan step 2;
- ends with a summary: photos, albums and favourites imported, plus anything skipped or failed.

---

## Open questions for the owner
Filed as Q-R120-manager-1, -2, -3 (questions 1-3) and Q-R121-manager-1, -2, -3 (questions 4-6).
1. **Drive size:** roughly how many GB and files? Any single file over 4 GB?
2. **Google Docs/Sheets/Slides:** are there any worth keeping? If not, Takeout isn't needed for Drive.
3. **Drive Plan step 2** (merge/resume, empty folders, modified dates): make it an R-item, or write only a how-to
   for today's behaviour and accept the risk of duplicates?
4. **Photos albums and favourites:** do they matter? Yes → Option B. No → Option A.
5. **Videos:** how much of Google Photos is video? Should Photos mode start showing videos (a separate requirement)?
6. **Photos size:** roughly how many GB? One Takeout request can export both Drive and Photos.

## Next step once answered
Brief the manager with this file plus the answers. The manager writes the how-to on the report site
(`/setup/` + wiki) and opens the approved R-items. Product changes from Drive Plan step 2 and Option B share the
merge/skip-existing logic, so they should be specified together.

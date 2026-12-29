# Shared folders: browse and download (R-123)

Mockup: `design/mockups/shared-folder.html` (open from disk; *Review* at the bottom left switches screen, state, language, appearance; direct links such as `#public/d2?state=busy&lang=zh-Hant&theme=dark&bare=1`). Strings: `glossary.md` section M. The app shell in the mockup is only a sketch; the real shell stays as it is.

One component, `SharedFolderView`, serves both places. It gets a data source (list, file URLs, small-picture URL, archive URL), a link builder and the text under the title; nothing else differs.

| | Public link | Shared with You |
|---|---|---|
| Route | `/s/:token/:folderId?` | `/shared/with/:shareId/:folderId?` (the Shared item stays current) |
| Around it | top bar: logo, "Cloud Home", language switch; background wash of the sign-in page | app shell; breadcrumb in the toolbar, starting with *Shared with You* |
| Under the title | `sf.shared_by_folder` · files · size | `sf.from` · files · size |

A link to a single file keeps today's page, minus the *View only* chip.

## 1. The page

- **Header.** Folder icon 76 px (56 phone), `h1` = name of the folder **shown** (32 px, 28 phone; over 48 characters 24 / 20), then `{who} · {n} files · {size}` from `file_count` and `total_bytes`. No-break space between number and unit. Names wrap and are never cut here.
- **Button** (primary, `lg`; full width under the header on phone). In the shared folder itself: **Download All**. In a subfolder: **Download This Folder**. It always saves exactly what the title and the count describe.
- **Breadcrumb** only in a subfolder on the public page: shared folder > ... > current, from `path`. Nothing above the shared folder is shown or hinted at. Phone: one 44 px link, chevron + parent name. It sticks under the top bar; header and list scroll together.
- **List.** Column 860 px, `--surface` card, radius 20. Columns: icon 32, name, Date Modified 128, Size 92, download 44. Row 56 px. Phone: 64 px, date · size under the name, no column header. Name on one line with ellipsis, extension always visible, full name in `title`. Folders have no size. Order: folders first, then files, by name (natural order), the same comparator as My Files. No sort, view or search control.
- **Open.** The whole row is the name link. Folder: navigates (a real link, so Back, Forward and open in new tab work). Previewable file: opens `Preview` through `?preview=<id>` as `FilesPage` does, so Back closes it. Other file: downloads, with the toast `preview.downloading`.
- **Previous / next** use the existing `galleryOf`: files of the same kind in this folder, in list order, as in My Files. Images show the same **strip** of small pictures as the Drive preview (same component, sizes, marker, keys and `preview.strip` label; one image: no strip), on public links and in Shared with You. It holds only the images of the folder shown, never of its subfolders. On a public link `MediaSource` gives small pictures addressed by the share token. While a small picture loads its slot is the quiet square of `photos-spec.md` 8.1: white at 12 %, inner hairline white at 30 %, no shimmer. A small picture that is refused or fails is the image glyph on a grey square, still a button. No Share button.
- **Download per row.** File: the file. Folder: the format dialog (section 2), then its archive. Always visible, never hover only.
- **No selection here.** Deviation from interaction rule 8: visitors expect one click to open, and nothing can be done with a selection (no move, delete, or archive of picked items). It applies to both places so the view behaves the same.

## 2. Downloads

**Format.** Every folder download asks for the format with the dialog of My Files (`DownloadDialog`: ZIP, preselected, or tar.gz; *Cancel* / *Download*; bottom sheet on phone), on public links and in Shared with You alike:

| Pressed | Question |
|---|---|
| **Download All**, **Download This Folder**, a folder row's download button | once; the summary line is `download.summary.one` |
| *Download* with several items selected in Shared with You, at least one a folder | once for all folders; the summary line is `sf.each_own`. Each folder becomes its own archive, the files are saved next to them as they are |
| Files only (one or several), or a file's own button | no question, the download starts |

Esc, *Cancel* and a click outside close the dialog, nothing starts, and focus returns to the button that opened it. The dialog closes as soon as *Download* is pressed; what follows shows on the page. (The working and failed states of the same dialog in My Files and Photos, `app-spec.md` 6, do not occur here: the browser itself saves the file.)

**Downloads that can be refused**

- **After *Download* in the dialog** the main button shows a spinner and `sf.preparing` and is disabled for about 3 s, or until an error answer arrives. This stops a double click from using both archive slots. Then the toast `sf.started`, the same for both formats.
- **A refused download must never leave the page or save a JSON file.** Suggested: load the URL in a hidden same-origin `iframe`; an attachment downloads, an error answer fires `load` and its body carries the error code. Do not collect a folder in a Blob. Check Safari on iPhone; if it fails there, tell the manager (see Gaps).
- **429:** amber notice under the top bar or breadcrumb (`role="alert"`, clock icon, `sf.busy`, close button). It stays until closed or until the next attempt starts. No automatic retry; the button is usable at once. Trying again asks for the format again.

## 3. States

| State | What is shown |
|---|---|
| Loading, first time | Folder icon, skeleton title and 6 skeleton rows, button disabled. |
| Loading a subfolder | Title at once (the name is known from the row); skeleton rows only after 200 ms. |
| Empty | `sf.empty.*` in the list card, `sf.count.none`, button disabled. A folder that holds only empty subfolders lists them; the button is disabled too (`file_count` = 0). |
| Load error | `LoadError` in the list card with Try Again; title and breadcrumb stay when known. Offline and drive missing use its existing variants. |
| Link gone, on arrival or while browsing | Any answer that says the share is gone replaces the page with the existing `public.gone.*` state; it also closes an open preview and stops playback. Language switch stays. |
| Share ended (Shared with You) | `sf.ended.*` with the button *Shared with You*. Also on the event `share.revoked` for this share. |
| Subfolder gone, share still valid | On 404 for a subfolder, ask for the shared folder. If that works: `sf.folder_gone.*` with a button to it. If not: link gone. |
| File gone on open or download | Toast `sf.item_gone`, list reloads. |
| 1000+ items | `VirtualRows`; nothing else changes. |
| Files added later | List reloads silently when the tab becomes visible again; keep rows and scroll position, no skeleton. |

## 4. Shared with You list, Shared by You, Share dialog

- **Folder row:** the name is a link to the folder view; double-click on the row opens it too (rule 8; add it for files as well). It has a **Download** button like files (one archive, format asked).
- **Unread dot** clears once the folder has loaded (`POST /shares/:id/seen`), also when opened by address. A download clears it too, as today.
- **Selection bar:** *Download* is enabled for any selection. With a folder in it the format is asked once (section 2); each folder then becomes one entry `{name}.zip` or `{name}.tar.gz` in the list given to `useSaveFiles`, next to the files. Files alone start directly. Nothing is merged into a bigger archive, because the items can come from different people.
- **Shared by You:** the chip *Downloads on / View only* is gone. Left: expiry, opened count, names.
- **Share dialog:** the *Allow downloads* row is gone. For a folder, `share.folder_note` stands directly under the title (13.5 px, `--text-2`, folder icon 18 px in `--accent`), for both audiences. Nothing is shown for a file.

## 5. Accessibility and responsive

- **Focus.** Entering a folder: `h1` (`tabindex="-1"`, no ring), top of page, `document.title` = folder name. Going back: the row that was opened, scroll restored. Closing the preview: its row. Gone states: their `h1`. Not on first load.
- **Keyboard.** Tab reaches name, then download, per row. Up / Down / Home / End move between names (scroll first, then focus, because of virtual rows). Enter opens. Esc closes the preview.
- **Screen reader.** `VirtualRows` without `selection` renders `role="list"` / `listitem` with `aria-posinset` and `aria-setsize` (no ticks, no marquee). Row buttons: "Download: {name}" or `sf.download_folder_label`; folder buttons and the main button have `aria-haspopup="dialog"`. Main button name: label, folder name, size. A file that only downloads has the hidden word "Download" before its name.
- **Targets** 44 px on phone and coarse pointers. **Focus ring** 3 px inside the row.
- **Contrast** (light / dark): secondary text 5.1 / 6.6 on the card, 4.6 or better on the light background wash, notice text 6.2 / 9.7, white on the button 4.7. Reduced motion: no list fade, no shimmer. Reduced transparency: solid bars.
- **Widths:** checked at 320, 390, 834 and 1280 px in three languages, no sideways scrolling.

`VirtualRows` changes: `selection` becomes optional, and a `header` slot scrolls with the rows (measure its height for the visible range).

## 6. Gaps for the backend

1. The UI must tell "share gone" from "this item is gone". Two error codes would replace the second request in section 3.
2. 429 needs its own error code; `RATE_LIMITED` already reads "Too many attempts".
3. If hidden-frame downloads fail in Safari on iPhone: a small check endpoint "can an archive start now?".

<!-- Generated from manager-site/src/build/setup/ by `bun run build:wiki`. Edit the source, not this file. -->

# Moving from Google Drive

*Works today.* Approved by [R-120](https://report.cia1099.cloudns.ch/requirements/#R-120).

> **Part of the next version, not v0.6.0.** Merging into folders, skipping files that are already there and continuing after a stop arrive with the next version. In v0.6.0, adding the same folder again makes a second copy of everything. Update the box before you start.

Copy your Drive to a computer, then drop the folder onto Cloud Home. If it stops, drop the same folder again: only what is missing is sent.

## 1. Get a complete copy onto a computer

### 1. Put shared files into My Drive

Files under **Shared with me** and on shared drives are not part of My Drive. Add the ones you want to keep to **My Drive** first, or they are not copied.

### 2. Mirror, not Stream

Install Google Drive for desktop and, in its settings, choose **Mirror files** for My Drive. The default, **Stream files**, keeps only placeholders on the computer. Wait until it says everything is synced.

### 3. Google Docs, Sheets and Slides

These arrive as small `.gdoc`, `.gsheet` and `.gslides` link files with no content in them. They can be left out: delete them from the copy. If you need what is in them, export those types with Google Takeout (it gives `.docx`, `.xlsx` and `.pptx`), unzip every Takeout file and put the documents into the copy.

## 2. Drop it onto Cloud Home

### 1. Drag the folder onto Files

Open Cloud Home in a browser on that computer, go to **Files** and drag the **My Drive** folder from the computer onto the page. (**Upload**, then **Upload Folder**, does the same, but the browser does not report empty folders that way.) Dates are kept.

### 2. Keep the tab open

A large Drive takes hours. Keep the tab open and the computer awake. If the network, the drive or the box goes away, the upload waits and goes on by itself.

### 3. Stopped? Add the same folder again

After a closed tab, a restart or *Cancel*, drag the same folder onto the same place again. Folders are merged, files that are already there are not sent again.

### 4. Check, then delete

The panel says how many files were uploaded, already there, failed and too large. Keep the copy on the computer, and your files at Google, until you have checked.

## What to know

- “Already there” means the same name and the same size. A file you changed without changing its size counts as already there and is not sent.
- A file with the same name but another size never replaces anything: it is stored under a numbered name, such as `budget(1).xlsx`.
- System files the computer writes by itself are left out: `.DS_Store`, `Thumbs.db`, `desktop.ini`, `Icon` and the `.tmp.drivedownload` and `.tmp.driveupload` folders.
- Files over the upload limit (4 GB unless you changed `MAX_UPLOAD_SIZE_MB`) are named and left out; the rest goes on.

## If it fails

**It says the drive is full**

Make room on the drive, then press **Try Again** in the upload panel.

**Some files failed**

**Details** lists them with the reason. **Retry Failed** tries just those. A file that cannot be read is usually one that was moved or is not fully downloaded on the computer.

Back to [Setup](Setup).

# Homework Checker — handoff for Claude Code

**Owner:** M. Lucki, Science Department (high school physics teacher, not a developer: explain changes in plain language).
**Current version:** 1.8 (2026-12-16: live progress on the Homework Checker tab while the bookmark works; checkboxes to add/ignore several unmatched students at once; start a class straight from an assignment; every PDF page gets its own picture in the strip under the tile. 1.7 added the OnCampus bookmark). Built in Claude Cowork; this file is the handoff.

## What it is
A single HTML page the teacher opens on his school Windows 11 laptop (Chrome/Edge). He downloads an assignment's
"Download all files" zip from **OnCampus** (the school's LMS / gradebook), drops it on the page, and gets:
- a large preview grid of every student's submission (images, PDFs, HEIC iPad photos), roster order, missing students in red;
- a full-screen viewer (click a tile; ←/→ moves between students, Esc closes);
- a score per student (turned in = full points, missing = 0 by default; Full / Half / 0 buttons or type to override; edited scores get a gold outline);
- a scores column in roster order that goes into the OnCampus gradebook via an AutoHotkey script.

It replaced a workflow of collecting homework in Google Classroom just for the class-wide preview.

## Hard requirements: do not break these
1. **Student privacy.** Student files, names and scores must never leave the browser. No network calls, no analytics, no
   CDN loads at runtime, no uploading. Never put real student data in the repo, tests, commits or screenshots. Test only with the fake zips.
2. **Works offline from a double-clicked file** (`file://`). That's why the libraries are inlined (see Build). The page is also in a
   public GitHub repo (LuckiPhysics/projects), which is fine only because it contains no data.
3. **One self-contained `index.html`** is the deliverable. Keep it that way.
4. **Footer** must stay: "Created by M. Lucki - Science Department. Built by Claude. AMDG" plus the version line.
5. **Bump `APP_VERSION` and `APP_DATE`** (top of the main `<script>` in `src/index.src.html`) with every change he'll use.
6. Users are students on **iPads**. Submissions are mostly photos (JPEG/PNG, sometimes HEIC) and PDFs.

## Files
```
homework-checker/
  CLAUDE.md              this handoff
  index.html             BUILT OUTPUT (~2.9 MB, libraries inlined). Don't edit by hand; edit the source and rebuild.
  src/index.src.html     the real source (~700 lines: HTML + CSS + JS in one file)
  src/bookmarklet.js     the "Check Homework" bookmark; build.js puts it in the install dialog as a javascript: link
  build.js               inlines the libraries into the source -> index.html
  package.json           pinned libs: jszip 3.10.1, pdfjs-dist 3.11.174, heic2any 0.0.4
  PasteScoresF3.ahk      AutoHotkey v2 script that types scores into the OnCampus gradebook
  tests/make_fake_zips.py  makes FAKE zips (invented students) in tests/out/
  tests/smoke.js         Playwright smoke test against the built index.html
```

## Build and test
```
npm install
npm run build                       # writes index.html
python tests/make_fake_zips.py      # needs: pip install pillow reportlab pillow-heif
npm test                            # needs Playwright + Chromium
```
`build.js` swaps three placeholder `<script src=...>` tags (two cdnjs URLs and `HEIC2ANY`) for inlined code, and runs the
pdf.js worker from a `<script type="text/plain">` through a blob URL. Keep those placeholders in the source exactly as they are,
or the build throws. During editing, the source page loads the libraries from cdnjs. HEIC won't work there until it's built.

## OnCampus zip format (learned the hard way)
- One folder per student: **`LastFirst_#######`**, i.e. last name then first name with no space or comma, an underscore, and
  **exactly 7 digits**. The number is an OnCampus-generated ID (not the school student ID) and is stable across assignments.
- Files inside are whatever the student uploaded (pdf, jpg, png, HEIC, sometimes several).
- **Paths use backslashes** (`DoeJane_1234567\IMG_1234.jpg`). Always split on `/` or `\` (`split()` helper).
- iPad photo names like `IMG_1234567.jpg` look like student folders. The `CAMERA` regex excludes IMG/DSC/PXL/Scan/Screenshot/etc.,
  and the 7-digit rule is strict. Both bugs happened in real use; keep the guards.

## How matching works (`matchFolder`, `nameParts`, `studentFolders`, `prettyName`)
Priority: (1) saved `idMap[oncampusId]` → roster name; (2) exact normalized match of last+first (also nickname in parentheses,
first word of first name); (3) loose match (last name prefix + first-name prefix). Normalization strips accents and every non-letter.
If nothing matches, the file or folder goes to the **unmatched panel**: each file is its own row with clickable thumbnails, a dropdown
(free students, students who already have files where picking adds to them, and "+ Add [name] to this class"), and Ignore.
Assigning remembers the ID in `idMap`. Files with no student info are never grouped together (that was a real bug).
**Bulk (v1.8):** each unmatched row has a checkbox (`picked` Set); "Add checked students to this class" adds each under `newNameFor(u)`
(`prettyName` of the folder) in alphabetical order (`addToClass`) and assigns it (`assignUnm`); rows with no student name are skipped.
"Ignore checked" drops them. **No roster is no longer a blocker:** `loadZip` loads anyway (everyone unmatched) and opens `#ncDlg`
("New class from this assignment"), which makes a class from every named folder, saves the IDs and switches to it. The same dialog is offered
in the panel when nothing matched (probably a different class). The roster dialog no longer pops up on first run when opened by the bookmark.

**Rosters:** made with "Build from an assignment zip…" (reads folder names, makes "Last, First" by splitting before the last capital
letter, saves the IDs on Save) or by pasting names. **Roster order = paste order into the gradebook**, so order matters a lot.

**Tile strip (v1.8):** one small picture per photo and one per PDF page (`addMini` in `render`, page thumbnails drawn by `pdfThumb` at
120px on a low-priority queue that waits for the main preview queue). Clicking one calls `previewInto(holder, f, W, null, page)`.
The strip shows only when there are 2+ pictures.

## Storage (localStorage, wrapped in try/catch via `store`)
`hc.rosters` {class: [names]}, `hc.idmap` {id: name}, `hc.settings`, `hc.lastBackup`. One browser and one origin only.
Export/Import backup (JSON, `app: 'homework-checker'`) is in the Rosters dialog. Import merges and asks before replacing a class with the same name.
Homework files are never stored; blob URLs are revoked on the next load.

## Gradebook hand-off (page ↔ AutoHotkey)
- **Send to gradebook ▸** copies `##HWC-SCORES##\n` + one score per line. The always-running AHK script (`OnClipboardChange`)
  sees the marker, puts the plain scores back on the clipboard, shows a prompt, waits for his click on the first score box, then types
  each score and presses Down. A blank line still presses Down so rows never shift (his old F2 script skipped blanks, which misaligns rows).
- F3 types whatever is on the clipboard. Esc cancels a paste in progress (`#HotIf pasting`).
- A web page can't launch the script, which is why it works through the clipboard. He runs it from his Startup folder.
- Not yet verified on his machine: whether OnCampus wants Down or Tab between cells (there's a comment in the script).

## OnCampus bookmark ("Check Homework", v1.7)
- Installed by dragging the button in the **OnCampus bookmark…** dialog to the bookmarks bar. Run it on the assignment-grading page.
- "Download all files" is a same-origin GET to `/podium/DropBox/DBDownload.aspx?aid=..&s=..&sid=..` (attachment zip). The `aid` is NOT the
  number in the grading-page URL, so the bookmark doesn't build the URL: it hooks navigation (Navigation API), window.open, iframes,
  fetch and XHR, clicks More ▸ Download all files itself (or asks him to), catches the URL, cancels the real download and fetches it.
- It opens `https://luckiphysics.github.io/projects/homework-checker/?oncampus=<time>` in a tab named `hwchecker`. The page pings
  `hc-ready` to its opener; the bookmark answers with `{type:'hc-zip', name, blob}` via postMessage. The page accepts only from
  `https://*.myschoolapp.com`. No network calls from the checker. Rosters on the github.io copy are separate (Export/Import).
- A zip that arrives with no roster loads anyway and offers to start a class from it (`pendingZip` is now unused but harmless).
- **Progress (v1.8):** OnCampus can take a minute or more to build the zip before sending a byte, and the checker tab takes focus, so the
  teacher thought it had broken. The bookmark now forwards every status line to the checker as `{type:'hc-status', text}` (once it has
  seen `hc-ready`), with a running clock while OnCampus packs the zip. The checker shows it in `#dropStatus` (`busy()`), and `loadZip`
  shows "Opening files… n of N" for any zip, dragged or sent. Messages starting "Could not" / "Stopped" show as errors (no spinner).
- `npm test` covers it with a fake OnCampus page (location, iframe and manual-click variants), all network blocked.
- Not yet verified on the real OnCampus site as of 2026-12-04.

## Known limits / ideas not done
- Possible: show "late" status (the zip has no late info, so it would need another source), a per-student comment field,
  remembering scores per assignment, keyboard score entry in the viewer (number keys).
- The pdf.js worker may fall back to a "fake worker" on `file://` (slower but works).
- Rosters don't sync between computers (use Export/Import).

## Working with him
- He uses GitHub Desktop; he commits and pushes himself unless he asks you to.
- Keep explanations short and non-technical. Tell him what changed and anything he needs to do once (e.g., re-run the AHK script).
- School colors maroon `#7a1f2b` and gold `#c9a227`, used as subtle accents only.

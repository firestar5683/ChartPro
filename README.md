# ChartPro

ChartPro is a Windows and macOS editor for chord charts. Import a chart, place chords above lyrics, arrange sections, transpose and export band and acoustic copies to PDF or Word.

[Download ChartPro for Windows](https://github.com/firestar5683/ChartPro/releases/latest/download/ChartPro-Setup.exe) · Windows 10 or 11 x64

Run ChartPro-Setup.exe to install for your Windows account in %LOCALAPPDATA%\Programs\ChartPro by default. The installer has no Authenticode publisher certificate, so SmartScreen may warn on first download. Use Ctrl for Command and Alt for Option. Save legacy .doc files as .docx before importing them on Windows.

[Download ChartPro for Mac](https://github.com/firestar5683/ChartPro/releases/latest/download/ChartPro.zip) · Apple silicon and Intel · macOS 15 or later

Unzip the download and copy ChartPro.app into Applications before opening it. If you received a copy on a USB drive, copy the app onto the Mac first. This build is ad hoc signed and has no Apple notarization. macOS may block the first launch.

ChartPro starts empty. No music, account, or sign-in data ships with it. Import, editing, local search and export work offline.

## Updates

On Windows, choose **Help → Check for Updates…**. ChartPro also checks at launch and hourly. It verifies a signed version and installer checksum before offering to install and restart.

On Mac, choose **Check for Updates…** in the ChartPro menu. ChartPro uses [Sparkle](https://sparkle-project.org/) to check GitHub Releases in the background about once an hour while running. It downloads verified updates and normally installs them when you quit. The app may ask for confirmation if it needs permission to replace itself. Updates leave the documents folder alone.

Update checks send ordinary HTTPS requests to GitHub. System profiling is disabled. Charts and SongSelect credentials are kept out of the update request.

## Your charts folder

Choose a charts folder on first launch or skip it. The choice is local to this computer. Open **Library** to search saved charts and files in the folder and its subfolders. Reopening Library refreshes the list. Change or disconnect the folder at any time. Opening a source file starts an in-memory draft. **Save** (⌘S) or a successful **Export** saves the project and its original lead sheet. **Open in Word** creates a Word file only. Saved projects autosave within 30 seconds of a change and before switching charts or quitting. Use **Saved charts** to resume an edit.

Word import works with .docx and .doc charts that have bar lines above lyrics and section labels like 1. or Chorus 1. It also recognizes many text-based PDFs in that layout. Check the inferred key, cues and spacing, especially with custom tabs, alternate endings, tables or unusual fonts. The originals stay unchanged.

## Use

1. Choose **Search SongSelect**. ChartPro checks your session first. If prompted, sign in on CCLI’s form inside the app. Enter a title and pick a result once search is enabled. ChartPro selects **Keep me signed in** when available. Clear it on a shared computer. The app reuses its browser session and never stores your password. CCLI controls when sign-in expires. When both PDFs are available, the app uses the lead sheet for timing and matches the chord chart’s lyric lines. It can use either sheet alone. **Lead Sheet** shows the original PDF stored beside your project in Documents/ChartPro/Songs. It stays in the original key. **Harmonies** opens the matching SongSelect vocal sheet when listed. The first view needs online access. Save or export after viewing to keep the vocal PDF offline. For older charts with a CCLI number, opening Lead Sheet checks for a vocal arrangement. Check the PDF if the section labels disagree. **Import** opens saved files, ChordPro, or a lead PDF with a matching chord PDF or ChordPro file.
2. Choose **Transpose to** or use − and + to move the band key by one semitone. Choose a capo to preview the acoustic shapes. The section editor follows the visible key. Click the **Original key** value only to fix an incorrectly detected original key. Check the meter, BPM and bar lines. Turn on **Show Non-Chord Tones** for the original chord extensions. Clear **Show Sus Chords** to simplify suspended chords in the preview and exports. Clear **Show Inversions** to hide slash bass notes. Chords you type yourself bypass these filters and still transpose.
3. Enable **Custom order**. Drag copies from the source sections into the order. Rearrange sections by dragging them on the preview or in the sidebar. Removed sections move to **Unused**. Identical copies share one entry. Drag an unused section into the active list or onto the chart where you want it. Use the pencil to rename an individual copy. Click a section, then click any chord to highlight its measure. Type a replacement or apply a marking. Drag a chord horizontally to align it with the lyrics underneath. Drag up to append a chord to the preceding line or down to prepend it to the next line. Moving chords leaves lyrics and pickup spaces in place. Drag a word sideways to move it and all following words on that line. Click to edit or select lyrics. Hold Option to drag while editing. The first chord of a measure carries its bar line and cues. Later chords move individually. Press Escape during a drag to cancel. Click line numbers to select or deselect them. Drag or Shift-click for a range. Choose **New section from selection** to move consecutive lines into a named section in place. Use **Bold line** for chords and lyrics together. For smaller changes, click a chord and choose **Bold measure**, or select lyrics and choose **Bold text**. Shift-click to select a range. Command-click or Ctrl-click on Windows to select individual measures, words and notes. Use ⌘B, ⌘I and ⌘U to toggle bold, italics and underline. Click without Shift to start a new selection. Click a chord, choose **+ Note** and type a cue above the measure. Drag a cue freely or snap it to a measure center. Hold Option while dragging to disable snapping. Click a cue to format, edit or remove it. Choose **Repeat section** or select consecutive lines for **Repeat lines**. Drag either bold repeat sign to its new first or last measure.
4. Choose **Listen** and select a YouTube recording. Playback and loop controls stay below the chart. The video opens in a separate window you can move or minimize. Choose **Dock** to attach the video at the bottom right. **Pop Out** restores its previous size and position. Both keep playback and loop settings intact. Drag the playhead to seek, choose **Repeat** for the whole recording, or choose **Loop A–B** to loop the next 15 seconds. Drag either handle to adjust the loop or use the arrow keys for one-second changes. Seeking outside the loop turns it off. Choose **Results** for a different recording or **Open in browser** if YouTube blocks embedding. SongSelect search, downloading and listening require internet access. Click **Tap Tempo** beside Listen, then keep clicking or press Space on each beat. The BPM updates after two taps. Click the metronome icon to start or stop a steady click. **Apply Subdivision** doubles the click rate in 4/4 and triples it in 6/8. The printed BPM follows the click. The BPM field holds the base tempo, and the switch is saved with the chart. Both tempo tools work offline. Click the **Piano** icon beside the metronome to open a two-octave keyboard below the chart. Click the keys to check notes without changing the chart.
5. Export PDF, DOCX or both. With Acoustic Version checked, Export writes both arrangements for every format you select. Band edits carry over to Acoustic, including chord extensions, cues and spacing. Editing a line in Acoustic makes that line independent for the selected shape key. Adding or removing lines makes the section independent. Reset to Band restores the section for that key. Section order stays shared. Open in Word creates a separate editable copy of the visible version. Later Word edits do not sync back.

Files live in `~/Documents/ChartPro/Songs` and `Exports`. Importing a .chart starts a separate draft. Re-exporting keeps previous versions. Keep the private library, licensed charts and recordings separate from the code.

**Rhythmic markings** at the bottom right opens an offline copy of the notation guide in a separate panel.

## Planning Center Services (preview)

ChartPro includes its public OAuth client ID and uses PKCE. Each user signs in with their own Planning Center account and authorizes Services access. No personal token or client secret is needed.

1. Open a chart and choose **Add To Planning Center** beside Export. On Windows, sign in through your browser. Windows protects the saved session using your Windows user account. On Mac, sign in through macOS. ChartPro stores the session in Keychain. If macOS needs permission after an update, select **Restore Planning Center** to request access. **Disconnect this Mac** removes the local session.
2. Choose a matching song and arrangement or create new ones. Matching checks CCLI number and title. Verify the destination before uploading.
3. Review the concert key and choose **Upload PDFs**. Acoustic Version adds a second PDF under the same key. Matching filenames start unchecked. Uploading another copy leaves the old file in place.

Save and Export remain local. Uploads require internet and song editing permissions. If a step fails, completed changes remain in Services. Check the destination before retrying.

## Review

The SongSelect connection uses the controls on the SongSelect website. Changes to the website or your subscription can affect downloads. Saved files still work offline.

The current importer targets SongSelect’s text-based lead PDFs at standard note size and single-column chord sheets. Lead PDF recognition uses printed text, staff geometry and chord positions. Scans, other engraving layouts, unusual meter glyphs, multiple endings, pickups, beat subdivisions, split words and repeated staves can require correction. ChordPro often lacks bar boundaries. Build cues and dynamics are manual. Check each new arrangement before use.

Short charts stay on one page. The layout keeps the two-page limit by balancing sections, tightening space and joining short lines, then using repeat cues for matching content and emphasis. It blocks export if the chart still cannot fit. Word pagination can vary with fonts, printer settings and subsequent edits. Use PDF for fixed print layout.

## Build and check

On Windows x64 with Python 3.10+ and curl, run `python windows/build.py`. The build verifies pinned Electron, fflate and Inno Setup downloads and writes .build/windows/ChartPro-Setup.exe. Run windows/test.py only on a disposable Windows runner because it installs the app and registers the callback protocol.

On Mac, run `./build.sh` with Xcode Command Line Tools and Python 3 installed. The build fetches a pinned Sparkle release and verifies its SHA-256 checksum. Outputs are `.build/ChartPro.app` and `.build/ChartPro.zip`. Run `node tests.mjs` with a recent Node.js release. For an end-to-end check, run the compiled ChartPro executable with `--verify` and one absolute source path, or a matching pair, from a scratch directory. This writes both versions and formats below that directory.

The app bundles Mozilla PDF.js 5.4.624 from pdfjs-dist under Apache 2.0 with automatic image descriptions disabled. See vendor/pdfjs-LICENSE. No external runtime, browser extension or private service credentials are bundled.


## Release builds

Pushing to `main` in the upstream repository starts the Publish ChartPro workflow. It builds and tests the installed Windows app, checks both Mac architectures, and uses the repository secret `SPARKLE_PRIVATE_KEY` to sign the Mac archive, feed and Windows update manifest. Only a successful run publishes a release. Its version follows the workflow run number, starting at 1.0.0. Keep the workflow file and its version sequence intact so installed apps see increasing build numbers.

The app trusts the public key in Info.plist. Keep the matching private key in Keychain and the release secret. Never add a private key to the repository. A fork needs its own signing key, bundle identifier, release feed and workflow configuration. Sparkle's license is included in the built app.

The offline piano uses excerpts of [Salamander Grand Piano V2](https://github.com/Tonejs/audio/tree/master/salamander) by Alexander Holm, licensed under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). The recordings are trimmed, level adjusted, faded and encoded as AAC. Adjacent notes shift playback by one semitone.

### Reading an arrangement

**Suggested order** shows a draft before replacing a custom order. It uses numbered returns, whole-section repeat marks and recognizable D.S. or D.C. directions. Check partial repeats, alternate endings and jumps within sections against the lead sheet. Applying the suggestion leaves the source list intact. Undo restores the previous order.

**Highest melody note** estimates the tenor pitch one octave below the highest full-size treble note on staves with lyrics. It follows the band key even in the capo view. Click the pitch to correct it in the original key. **View highest note** highlights a matching note in the original PDF when available. Use **Automatic** to restore the estimate. Check accidentals, optional notes and arrangements sung in a different octave.

**Squeeze** (⇥⇤) pairs adjacent lyric lines across all sections of the same kind. If a pair is too wide in one verse, it stays separate in the other verses too. Click again to restore the original lines.

**Give Choruses Extra Space** adds one blank line between a chorus and its neighbors by default. This also applies when the chorus is squeezed. Adjacent squeezed sections share a smaller base gap. Turn it off to save space. Suggested order checks page counts for each selected version before you apply it. Sections stay on one page. The preview shows overflow in red and blocks export if either requested version exceeds two pages or a section is too tall. Use the page buttons to jump, choose **Both** for a spread, or drag the sidebar divider. Double-click the divider to reset.

## Build Presentation

Choose **File → Build Presentation**. Use the open chart offline, select a service, or choose **Search Planning Center Songs**. Search by title and choose the arrangement, key and attachment to add a song without a service. The picker prefers the band Word chart. You can select another DOCX or text-based PDF. ChartPro detects responsive readings from speaker labels, headings and bold responses. Override **Auto detect** if needed.

Review Slides shows the line breaks used for both exports. Amber marks slides over two lines. You can still export them. Use **<>** to split the selected phrase and its matches in later numbered sections. Use **+** to add a blank slide or the trash can to remove one. Change the speaker beside any reading slide. A blank line in an editing box starts another slide. Speaker labels appear once per change. Choose **Export ProPresenter** (.pro) or **Export PowerPoint** (.pptx). Each item saves as a separate widescreen presentation in Documents/ChartPro/Exports. PowerPoint slides inherit a black layout with editable white text. Use Design → Format Background → Apply to All to change it. Install CMG Sans on the projection computer. With **Open in ProPresenter** checked, confirm the playlist in ProPresenter’s import dialog. On Windows, associate .pro files with ProPresenter first.

## Print folders

Use **File → Accounts** to check or disconnect SongSelect and Planning Center on this computer. Both builders group plans by service type and reopen the last type you chose. Check **Show Past Services** to see the previous month. **Load Earlier** adds another month. **File → Build Folders** lists upcoming Services plans. Choose one or more, then optionally check **Also print acoustic** beside each plan. Review PDFs to adjust included items or choose another attachment. The cover includes the full order and scheduled times. The music uses the plan’s PDF attachments. Acoustic folders reuse the band copy wherever there is no acoustic sheet.

**Build Print PDFs** opens a separate PDF per service and one additional PDF for all selected acoustic versions. Each file is saved in Exports. Print collated copies, double-sided, flipping on the long edge. Leave blank pages enabled. Use ordinary page order and one page per side. Each cover starts a fresh sheet. Two consecutive single-page pieces share a spread. A lone single page goes on the right. Each two-page piece starts on the left. Files longer than two pages need a shorter attachment.

Folder assembly uses pdf-lib 1.17.1 under the MIT license in vendor/pdf-lib-LICENSE.

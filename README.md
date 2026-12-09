# Claude UI Annotator

A small Chrome extension for exactly one job: click on parts of a UI that need
to change, jot a note, and export everything (URL, path, selector, HTML, and
a cropped screenshot) as a markdown report you can hand to Claude/Claude Code.

## Screenshots

Shown on an example shop page (all names and prices are made up).

| | |
|---|---|
| ![The popup](docs/images/popup.png) | ![Annotate mode, with the element under the pointer outlined](docs/images/select-element.png) |
| The popup: start annotating, export or clear | Annotate mode: the element under the pointer is outlined |
| ![The note box](docs/images/add-note.png) | ![Extension loaded in Chrome](docs/images/extension-loaded.png) |
| Type a note and save the annotation | Load it unpacked from `chrome://extensions` |

## Why this exists

Built because existing tools each fell short on one of:
- surviving scroll/page navigation without losing annotations
- working with any agent (Claude Code, Claude.ai, etc.), not just one vendor
- capturing full element context (HTML/selector), not just a raw CSS selector

This one keeps annotations in the extension's local storage (not page memory),
so they persist as you scroll and click through multiple pages in the same
site, and you export the whole batch whenever you're done.

## Install (unpacked, local dev extension)

1. Open `chrome://extensions`
2. Turn on **Developer mode** (top-right toggle)
3. Click **Load unpacked**
4. Select this folder (`claude-ui-annotator/`)
5. Pin the extension icon to your toolbar for easy access

## Usage

1. Navigate to the page you want to give feedback on
2. Click the extension icon → **Start annotating this page**, or press
   **Ctrl+Shift+U** (**Cmd+Shift+U** on Mac) on the page itself
3. A pill in the top-right corner confirms annotate mode is on, and the
   toolbar icon shows an "ON" badge
4. Hover to highlight elements (orange outline), click one to annotate
5. Type your note in the box that appears, click **Save annotation**
   (or press **Enter** — use **Shift+Enter** for a newline)
6. Keep clicking more elements — on this page or after navigating to others in
   the same site. Annotations accumulate across pages.
7. Press **Esc**, click the icon again, or use the hotkey to pause
   highlight/click capture (doesn't clear anything)
8. When done, open the popup → **Export all (markdown + screenshots)**
9. Files land in `Downloads/claude-ui-annotations/export-<timestamp>/`
   (change the subfolder name in the popup's **Downloads subfolder** field if
   you want a different destination):
   - `report.md` — one section per annotation with page/URL/path, selector,
     truncated outer HTML, your note, and a screenshot reference
   - `prompt.txt` — a ready-to-paste prompt for Claude/Claude Code that
     references report.md and the screenshots folder
   - `screenshots/annotation-N.png` — cropped screenshot per annotation

To change the keyboard shortcut, click **Change keyboard shortcut…** in the
popup (opens `chrome://extensions/shortcuts`).

Hand the whole `export-<timestamp>` folder to Claude Code (or drag `report.md`,
`prompt.txt`, and the screenshots into Claude.ai) — paste the contents of
`prompt.txt` as your message.

## Notes / limitations

- Screenshot cropping uses the current viewport, so if an element is partly
  off-screen the crop is clamped to what's visible — scroll it fully into
  view before clicking for the cleanest crop.
- Doesn't work on Chrome's internal pages (`chrome://...`) or the Web Store,
  same as most extensions.
- Element HTML is truncated at ~3000 characters to keep storage/export sane;
  bump the `limit` in `content.js` (`truncatedOuterHTML`) if you need more.
- Everything stays local — no network calls, no external services.

## License

Released under the [MIT License](LICENSE). Use is also subject to the Omnissa Flings License Agreement.

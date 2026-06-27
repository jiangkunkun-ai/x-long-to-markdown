# Repository Guidelines

## Project Structure & Module Organization

This repository is a Chrome extension for saving X content as Markdown. Core files live at the repo root:

- `manifest.json`: extension manifest and permissions
- `popup.html`, `popup.css`, `popup.js`: popup UI, settings, and save workflow
- `content.js`: extracts longform articles, posts, and comments from X pages
- `background.js`: service worker for cross-origin image fetching
- `markdown.js`: shared Markdown rendering helper
- `Readability.js`, `turndown*.js`: bundled third-party parsing/conversion libraries
- `icons/`: extension icons

There is no dedicated `src/` or `tests/` directory in the current layout. Keep changes scoped to the existing module boundaries.

## Build, Test, and Development Commands

This project does not use a package-based build system.

- Load locally: open `chrome://extensions/`, enable Developer Mode, then choose `Load unpacked` and select this repository.
- Syntax check JS:
  - `node --check popup.js`
  - `node --check content.js`
  - `node --check background.js`
- Update icons if needed:
  - `powershell -ExecutionPolicy Bypass -File .\make-icons.ps1`

## Coding Style & Naming Conventions

- Use 2-space indentation in HTML, CSS, and JavaScript.
- Prefer small, single-purpose functions in the existing plain-JS style.
- Keep filenames lowercase and flat at the repository root unless adding assets.
- Reuse existing naming patterns such as `extractStatusPost`, `getMarkdownFilename`, and `saveSettings`.
- Avoid compatibility layers unless explicitly required.

## Testing Guidelines

There is no automated test suite yet. Validate changes by:

1. Reloading the extension in Chrome
2. Testing both longform and post-save flows on `x.com`
3. Verifying Markdown output, image download behavior, and folder handling

When adding new logic, favor manual checks on real X pages and run `node --check` on edited JS files.

## Commit & Pull Request Guidelines

Recent history uses short, task-focused commit messages, often in Chinese, for example: `修改README文件内容`. Follow that style: concise, specific, and scoped to one change.

For pull requests, include:

- a brief summary of user-visible behavior changes
- affected files/modules
- manual test steps and results
- screenshots for popup UI changes

## Security & Configuration Tips

- Keep permissions in `manifest.json` minimal.
- Do not introduce network calls outside the current X/media fetch flow without review.
- Preserve existing save-path, cache, and download behavior unless the change explicitly targets them.

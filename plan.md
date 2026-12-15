# Portfolio Site Plan

Notion-style page editor for editing and publishing my portfolio site.

## Settled decisions

### Stack
- **TypeScript + React + Bun**.
- Tiptap is framework-agnostic; React has the most examples/docs. Bun for dev tooling only — deploy is static files, runtime-agnostic.
- WASM considered and rejected: no compute bottleneck in this project (editor is JS, storage is JSON.parse, publishing is fetch). Snappiness comes from architecture, not language.

### Hosting
- GitHub Pages, static only. No backend.
- Pages rebuilds only from the default branch, so nothing goes live until merged.

### Content model
- Repo is the database.
- One JSON file per page (`pages/home.json`, etc.).
- Each page stores **Tiptap's native doc JSON** (nested ProseMirror doc: `{type:"doc", content:[...]}`). No custom block schema, no translation layer.
- The renderer walks the doc tree and renders it; `/page` is a custom node within the doc holding a page reference.
- JSON fits the block model; Markdown fights nested blocks and `/page` links.

### Routing
- **Flat slug routes**: home = `/`, every page = `/{slug}` (e.g. `/about`, `/projects`).
- **User site at root**: repo is `ericle85.github.io` → base path `/`, no prefix.
- **SPA with client-side routing**: URL change → fetch `pages/{slug}.json` → render.
- **Deep links / refresh**: GitHub Pages has no SPA fallback, so ship a `404.html` that is the SPA shell — it loads, reads the pathname, fetches the right JSON. Zero-backend pattern.

### Navigation & discovery
- **No sidebar.** Navigation is purely link-based: the homepage is the hub and links to pages; pages link to subpages via `/page` nodes.
- **Breadcrumbs at the top of each page** (`Home / Projects / Project A`) for up-navigation.
- **Manifest** (`pages/index.json`): flat registry `{slug, title, parent}`. The `parent` pointer exists ONLY to compute the breadcrumb chain — no tree is ever rendered.
- **Viewing needs no auth**: manifest + page JSON are public static files; visitors browse without a token.
- `/page` appends a manifest entry and inserts a reference node.

### Content source
- **Runtime fetch** of `pages/*.json` — editor and viewer share one source. No build step.
- **Upgrade path**: if SEO ever matters, a GitHub Action renders JSON → HTML per page on merge. Content model unchanged, so it's a clean migration, not a rewrite.

### Editing
- Edit mode in the browser, page becomes a Notion-like block editor.
- Slash commands: `/page` creates a new blank page and inserts an autolinking reference; link text can be renamed later. Other block types (headings, text, etc.) follow the same pattern.

### Publishing
- Single "Publish" button. Flow:
  1. Create a branch off main's current SHA (e.g. `edit/home-2024-12-12`).
  2. Commit each changed page JSON to that branch.
  3. Open a PR via the GitHub API.
- The PR is the review gate: I review and merge in GitHub's UI, then Pages rebuilds.

### Branch strategy
- One branch per publish session. Each PR is one editing session; easy to review or revert individually.

## Performance principles (Linear-snappy)
- Optimistic UI: edits instant in memory, publish syncs in background, errors surfaced only on failure.
- Local-first: all editing in ProseMirror/Tiptap state; GitHub API only hit on publish.
- Prefetch: hover/focus a `/page` link → prefetch that page's JSON.
- Keyboard-first: `/` commands, `Cmd+S` publish, arrow navigation.
- Minimal re-renders: isolate editor state, memoize page lists.

## Known edge cases (accepted)
- Editing the same page twice before merging the first PR: the second publish branches off main, so the first unmerged edit is lost in the diff. Fine for a solo site. Possible mitigation later: branch off the open PR's branch if one exists.

## Editor
- **Decision: Tiptap** (free MIT core). We add the Notion-like pieces ourselves on top.
- Key insight: don't invent a custom block schema. Store whatever the editor serializes (Tiptap doc JSON) as the page JSON. `/page` becomes a custom node storing a page reference; the publish flow creates the new page file from it.
- Rejected alternatives:
  - **BlockNote**: free, slash menu + drag handle built in — the lazy path, but less control. Revisit only if DIY drag handle/slash menu proves painful.
  - **Plate**: ProseMirror-based, open-source Notion-style example.
- Verified (Dec 2025, with receipts):
  - Correction (Dec 14): a free drag handle now exists — `@tiptap/extension-drag-handle` + `@tiptap/extension-drag-handle-react`, MIT, v3.35.2 (matches our Tiptap). Nested targets (list items), floating-ui positioning, node-range drop selection. Catch: hard-imports `@tiptap/extension-node-range`, `-collaboration`, `y-tiptap` as peers, so adopting it costs 4 packages. Not adopted: hand-rolled handle (zero deps, tested) covers top-level reordering. Revisit if list-item dragging or bubble menu is wanted.
  - Slash commands: free. `@tiptap/suggestion` (MIT, npm 3.35.2) + the free public slash-commands example — but it's an experiment: no published package, copy the source and make your own extension. Documented supported route is building on `@tiptap/suggestion` yourself.
  - Notion-like template: PAID. Requires Start plan subscription for production use, Tiptap Terms + Pro License, private packages via CLI. The drag handle (`move-node-button`) and slash menu (`slash-dropdown-menu`) live in that paid template. Free Simple Editor template has only formatting buttons, image upload, link popover, lists — no slash menu, no drag handle.
- Decision: build on free Tiptap core + `@tiptap/suggestion`, hand-roll the drag handle (or copy the experiment source). No subscription needed.
- Slash-menu wiring gotchas (verify before refactoring):
  - `registerSlashMenu` **prepends** the suggestion plugin (`handlePlugins` returns `[plugin, ...plugins]`). Appending loses to StarterKit's input-rules plugin, which claims Enter first via ProseMirror's `someProp` first-truthy handler, so Enter never reaches the menu.
  - The edit-mode Escape handler in `App.tsx` is a **capture-phase** `window` keydown listener. Tiptap's suggestion `onExit` fires synchronously inside PM's bubble-phase keydown, so a bubble-phase listener would see the menu already closed and exit editing on the same Escape that should only close the menu.

### Custom pieces to build on Tiptap
1. Slash menu on `@tiptap/suggestion` (text, heading, list, quote, `/page`, ...).
2. Drag handle for block reordering (hand-rolled, or copy experiment source).
3. `/page` custom node: stores page reference, renders as autolink, renameable.
4. Edit mode toggle + publish button UI.
5. Page management: list/create/rename pages, resolve `/page` refs to page JSON.

### Auth (decided)
- **Fine-grained PAT**: scoped to this one repo, `contents:write` only, with an expiration date (~90 days). Expiration is the key defense — a stolen expired token is worthless.
- Stored in **sessionStorage** (gone when tab closes) rather than localStorage.
- Device flow rejected as security-neutral: both routes end with a token in the browser; device flow only avoids a client secret a static site can't hide anyway.
- Note: rainbow/dictionary attacks don't apply — this project stores no passwords; GitHub is the identity provider. Attack surface = what you store.

## Security principles (defense in depth)
1. **Safe renderer**: Tiptap output rendered through its schema, never raw HTML injection (`dangerouslySetInnerHTML` on untrusted block content is banned). Primary XSS → token-theft vector.
2. **CSP meta tag** on the site to limit script sources.
3. **Minimal token scope**: contents:write on one repo only.
4. **Token expiration**: ~90 days, re-issue when expired.
5. **PR gate**: nothing goes live without manual review — limits blast radius of any stolen token or bad edit.

## Next steps
1. ✅ Scaffold project (Dec 13): Vite + React + TS + Tiptap 3 + Bun. `pages/index.json` manifest, one Tiptap doc JSON per page, flat-slug router with 404.html SPA fallback, breadcrumbs, view/edit toggle (✏️ button, Esc exits). Scripts: `bun dev`, `bun run build`, `bun test`, `bun run typecheck`.
2. ✅ In-memory editing (Dec 13): in-memory store keeps edits across navigation; slash menu on `@tiptap/suggestion` (text, H1–H3, bullet/numbered list, quote, divider, `/page`); `/page` atom node — creates a page in memory (`untitled-N`, title "Untitled") and inserts an autolinking reference, click navigates; breadcrumbs update live via store subscription. All in memory: refresh loses unsaved edits until the publish flow lands. 11 tests incl. happy-dom editor smoke tests.
3. Publish flow increment: PAT input → sessionStorage; branch + commit + PR via GitHub API. Add the CSP meta tag here too (inject at build time so Vite dev isn't broken by the inline react-refresh script).
4. Create the fine-grained PAT (GitHub settings → Developer settings), scoped + expiring (~90 days).
5. ✅ Drag handle for block reordering (Dec 14): hand-rolled in `src/components/drag-handle.ts` — a fixed ⋮⋮ grip appears left of the hovered top-level block in edit mode, mousedown starts a drag, a greyed-out text ghost follows the cursor, a drop-indicator line shows the target slot, mouseup moves the block via a ProseMirror delete+insert transaction (`moveBlock`, cursor lands in the moved block). Registered only in edit mode from `PageEditor`. Gotcha found and handled: StarterKit's TrailingNode plugin appends a trailing paragraph whenever a transaction ends the doc on a non-paragraph, so `moveBlock` sets the `skipTrailingNode` meta to keep reordering from adding junk blocks (typing in a last heading still appends one — existing Tiptap behavior, left alone). 6 tests in `drag-handle.test.ts` + E2E-verified over CDP. 6.5 Merge: dragging a block out from between two same-type lists merges them back into one (`moveBlockMergingLists`, one transaction; keeps the first list's start number; plain `moveBlock` behavior when no lists are separated). Gotcha: deleting all top-level content in one step leaves an empty paragraph (doc is `block+`), so the merge uses `replaceWith` with the merged list instead. E2E trace `traces/merge-olist.json` replays split-then-merge over CDP.
6. Decide deploy mechanism (deferred): GitHub Action that builds `dist/` and deploys to Pages on push to main (Pages only rebuilds the default branch; `dist/` is gitignored).
7. ✅ E2E harness (Dec 14): `bun run site <cmd>` — sandboxed content CLI (`reset`, `new`, `rm`, `title`, `doc`, `block add`, `render`, `check`) plus `serve` (serves `dist/` with sandbox pages streamed in) and `run <url> <steps...>` driving headless Chromium over CDP with zero new deps (`click`, `type`, `press`, `shot`, `waitfor`, `wait`, `eval`); `run --video <out.mp4>` records the page via CDP screencast and encodes with ffmpeg (system binary, not a repo dep). All mutations go to `.sandbox/pages` (seeded from `pages/`), so real content is never touched. Steps are one quoted string each; selectors with spaces need `>` combinators (`li>p`). Used to reproduce and verify the Enter-in-list-item bug: Enter on a `/page` list item used to fall through Tiptap's `splitListItem` (its empty-item guard rejects simple lists) into `liftEmptyBlock`, ejecting the item's paragraph and leaving no new bullet; `ListItem` now overrides Enter to split out a fresh list item when the item holds other content, or an empty item that follows another item (fix in `src/components/blocks/list.ts`, regression tests in `src/components/editor.test.ts`). The `/page` slash action also used to park the caret's paragraph inside the same `<li>` as the page link, so that line rendered without a bullet marker (markers are per-item); it now moves the caret paragraph into its own sibling list item (fix in `src/components/slash-menu.ts`).
8. ✅ Text-block indentation (Dec 14): Tab / Shift-Tab now indent and outdent regular text blocks, but only when the block above is another text block or a list — the first block, or one under a heading/divider/subpage, refuses to indent. Implemented as an `indent` attribute on `Text` (rendered as `margin-left`), not nested content: ProseMirror forbids mixing inline and block content in one node, so a paragraph can't hold child blocks. `indentText`/`outdentText` in `src/components/indent.ts` bump/decrement the attribute via `setNodeMarkup`; the editor's Tab handler (`App.tsx`) routes Tab to them for paragraphs and leaves list items to Tiptap's sink/lift. Same ±1 rule as lists: Tab only indents when the block sits at most level with the block above (list above counts as level 0), so a block can never end up more than one level deeper than its neighbor — no runaway indents; Shift-Tab decrements freely. `ListItem`'s Enter override now skips `splitListItem` when the caret sits in a non-leading child block of an item (e.g. the `/page` caret paragraph) so Enter splits that paragraph instead of the list item. 8 tests in `indent.test.ts`; existing `editor.test.ts` assertions updated because paragraphs now serialize an `indent: 0` attribute.
9. ✅ Block selection rectangle (Dec 14): `src/components/selection-rect.ts` — mousedown outside the editor (page background, not on a block/handle) starts a drag; past a 5px threshold a fixed blue rectangle follows the cursor and intersecting top-level blocks get a `.selected-block` highlight, matching Notion. On mouseup the intersected blocks become a real ProseMirror TextSelection spanning them, so Delete/Backspace removes the selection and typing replaces it. `posOfIndex` is now exported from `drag-handle.ts`. Registered alongside the drag handle in `App.tsx` (edit mode only). Gotcha: `.focus()` in the chain throws under happy-dom (`requestAnimationFrame` undefined) — tests use `editor.commands.setTextSelection` directly; gotcha: drag-handle and slash-menu keep their own mousedown handlers, selection rect ignores mousedown inside `.ProseMirror`/`.drag-handle`. 4 tests in `selection-rect.test.ts` (happy-dom, fake `getBoundingClientRect`s).

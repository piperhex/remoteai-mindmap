# Remote AI mind map

This repository maintains Remote AI's editor based on
[Mind Elixir](https://github.com/SSShooter/mind-elixir-core/tree/b11fafc73e53381f94ed735d611697b472c699f7).
Applications install the prebuilt npm archive from [GitHub Releases](https://github.com/piperhex/remoteai-mindmap/releases).
The optional source checkout in [Remote AI](https://github.com/piperhex/remoteai) is for editor maintenance.

## Install

```sh
npm install https://github.com/piperhex/remoteai-mindmap/releases/download/mindmap-v6.5.3/remoteai-mind-elixir-6.5.3.tgz
```

Desktop and Web use Vite to resolve the external script URL.

```js
import { browserDocument } from '@remoteai/mind-elixir/browser.js';
import scriptUrl from '@remoteai/mind-elixir/runtime.js?url';

const html = browserDocument(scriptUrl);
```

Android and iOS load the self-contained document in a WebView.

```js
import { mindMapHTML } from '@remoteai/mind-elixir/document.js';

const source = { html: mindMapHTML };
```

## Files and sheets

The library shows a preview of each independent workbook. Create a file with the first card, or select
an existing file to open it. Use the options button, right-click or long-press to rename, duplicate or
delete a file. Back returns to the library. Switching sheets stays within the current file.

With file exchange enabled, use **Import file** in the library or the editor, or drop a single
`.rmind` or `.xmind` file on either view. The host creates a new file and keeps the previous one.
The library card menu and the editor's export dialog both save a complete `.rmind` file, including
all sheets, the selected sheet, styles, tasks, images and original attachments.

Select a branch and use the plus below it to add the next sibling. The outer plus adds a child.
In an organization chart, the child is below and the next sibling is on the right.

The plus button next to the sheet tabs creates a blank sheet, a logic chart, a two-sided map or an
organization chart. Use the same menu to import an outline or append the sheets of another file.
Confirm the sheet list to insert the whole set in one undo step. The editor reads unencrypted Xmind
archives containing modern JSON or legacy XML and prefers JSON when both are present.
Right-click or long-press a topic or sheet to see its commands. The zoom menu includes the full shortcut list.
The inspector controls branch routing, topic styles, slide settings and the canvas for the current sheet.
Undo and redo span changes to all sheets. Switching a sheet by itself does not add an edit.

Drag the central topic to move the whole sheet in the viewport. Double-click or double-tap a topic's
picture to open it, or its title to edit the text. The topic menu gives access to all pictures on the
topic and can remove individual pictures. The attachment bar lists other files and recordings.

Drag a branch to empty space to float it with its descendants. Drag it again to reposition it.
To reconnect it, move along the connectors until the blue line marks the desired gap, including before
the first or after the last sibling. Release on a highlighted topic to make the branch its child.
Press Escape before releasing to cancel a drag. The same placement gestures work with touch.

Use the tab menu to make an immediate duplicate or copy a sheet and paste it after another one.
The menu can also save that sheet as an independent Xmind file. The Xmind export options offer the whole
workbook and the current sheet. Xmind exports include topics, notes, labels, links, progress markers, relationships and
compatible groupings. A separate section of the file metadata preserves extra editor settings when the
content is unchanged. Other editors may ignore or remove it. Xmind omits attachments. PNG exports
the visible diagram, including offscreen branches. Markdown exports the active sheet's outline.

The outline supports filtering, drag and drop, and keyboard editing. Select a row and press Enter to
create a sibling or Tab and Shift+Tab to change its depth. Task schedules allow a finish-to-start
predecessor. Moving a deadline later can shift dependent tasks. Use the Gantt view to drag the progress
and duration handles, or adjust them with the arrow keys.

## Host integration

To display the library, respond to `ready` with a `library` message from the shared `librarySession`.
Give each opened file a fresh editor instance and set `state.library` to receive a local preview
with the `back` message. If a final text edit could not be saved before navigation, the host can send
`confirmLeave`. The editor sets `discard: true` on `back` only after the user explicitly confirms leaving.
The ordinary single-workbook entry remains compatible with older hosts.

In a two-pane host, send `{ type: 'fileSidebar', sidebar: { expanded, label } }` after the initial
`render` and whenever the layout or translated button label changes. The leading button posts
`toggleFileSidebar` without leaving the document. Omit `sidebar` to restore Back in a single-pane view.
A host with a sidebar can send `closeFile` to use the regular save checks and preview before leaving.

The optional `fileExchange` field on `library` and `render` contains `maxRmindBytes` and `nativeDrop`.
Before a host sidebar switches files or reads the current document, send `finishEditing` with an integer
`token`. The editor commits its inline input, then sends `mapFileReply` with the same token. Proceed only
if `accept` is true and the host saved the edit. A modal or presentation blocks the request.

The host handles `importMap`, `dropMap`, `exportRmind` and the existing `importXmind` action for appending.
Hosts with native drop handling forward `mapDrag` and `nativeMapDrop` with a browser File or a
`file: { name, size, token }` descriptor. In the latter case `dropMap.file` returns the single-use
integer token after the editor finishes any inline edit. The host must check the token before reading.
Keep filesystem paths, original bytes and the RMIND codec in the host. Send `readXmind` to decode Xmind
in the editor. Match `mapFileReply` with the request token and validate the returned document before saving.
For appends, send `previewSheets`, wait for confirmation and send `appendSheets` with the validated sheets
and active root ID. The editor remaps topic IDs and cross-sheet references before posting one edit.

The editor posts `ready` when the runtime starts. Respond with `render` containing the host labels, appearance,
sync state and either the original `tree` or a `book` with `sheets` and a separate `active` root ID.
The editor posts `edit` with a complete workbook on changes and `activate` on navigation. Persist navigation
locally. Send state updates without a document unless an external change requires replacing it. Include
`attachment: true` on a host attachment update so it participates in the existing undo history.

The Remote AI shared package provides `mind-map/editorSession.ts` and `mind-map/bridge.ts` for host
integrations. Validate the sending frame and message fields. The host owns persistence, recording, the file
picker, downloads, thumbnail lookup, clipboard writes and confirmed HTTP(S) links. Supply the matching
`client.mindMap` labels from `@remoteai/i18n`. The editor runs without a network connection.

Set `state.imagePreview` when the host handles `viewImage` requests. Resolve the topic ID, file hash
and name against the stored document before showing the original. The separate `preview` request asks
only for the inline picture. Its response can carry a small image data URL or a browser-local Blob.
Increment `state.imageRefresh` to retry missing previews. The editor releases Blob URLs as topics leave
the sheet. Keep file bytes and local paths outside the workbook.

## Develop independently

```sh
npm ci
npm run check
```

Edit the host integration in `editor/` and the vendored library in `src/`. The check validates shared
file hashes, builds into `dist/package`, packs the npm archive and installs it offline in a clean directory
to test both document formats.

## Update shared inputs

The build uses a pinned snapshot of the scrollbar mixin, sheet settings validator, thumbnail helper and model types.
To refresh it, point the following command at a checkout of
[remoteai-shared](https://github.com/piperhex/remoteai-shared) on the intended published commit.
The exporter reads Git objects at HEAD and records their hashes in `vendor/source-lock.json`.

```sh
npm run sync:shared -- /path/to/remoteai-shared
npm run check
```

## Release

Update the package and lockfile version, run `npm run check` and push the verified commit.
Push the matching `mindmap-v<version>` tag to build and publish the npm archive and `SHA256SUMS`
on GitHub. Use a new version for every release. Update the pinned URL and lockfile separately in
each application. The parent gitlink has no effect on installed versions.

Mind Elixir, viselect, fflate and KaTeX retain their MIT notices in both generated documents.
The [shared snapshot](vendor/shared/LICENSE) is licensed under Apache 2.0.

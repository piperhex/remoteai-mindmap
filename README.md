# Remote AI mind map

This repository maintains Remote AI's editor based on
[Mind Elixir](https://github.com/SSShooter/mind-elixir-core/tree/b11fafc73e53381f94ed735d611697b472c699f7).
Applications install the prebuilt npm archive from [GitHub Releases](https://github.com/piperhex/remoteai-mindmap/releases).
The optional source checkout in [Remote AI](https://github.com/piperhex/remoteai) is for editor maintenance.

## Install

```sh
npm install https://github.com/piperhex/remoteai-mindmap/releases/download/mindmap-v6.0.3/remoteai-mind-elixir-6.0.3.tgz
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

## Develop independently

```sh
npm ci
npm run check
```

Edit the host integration in `editor/` and the vendored library in `src/`. The check validates shared
file hashes, builds into `dist/package`, packs the npm archive and installs it offline in a clean directory
to test both document formats.

## Update shared inputs

The build uses a pinned snapshot of the scrollbar mixin, thumbnail helper and its model types.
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

Mind Elixir and the bundled viselect code retain their [MIT](LICENSE) [licenses](src/viselect/LICENSE).
The [shared snapshot](vendor/shared/LICENSE) is licensed under Apache 2.0.

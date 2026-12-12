# Remote AI mind map

This repository maintains Remote AI's editor based on
[Mind Elixir](https://github.com/SSShooter/mind-elixir-core/tree/b11fafc73e53381f94ed735d611697b472c699f7).
It lives at `packages/mind-elixir` in [Remote AI](https://github.com/piperhex/remoteai).
The npm workspace name remains `@remoteai/mind-elixir`.

## Develop independently

```sh
npm ci
npm run build
npm run check
```

Edit the host integration in `editor/` and the vendored library in `src/`. Commit the generated files
with their sources. The check validates shared file hashes, rebuilds in memory, compares the outputs
and tests both document formats.

| Consumers | Files | How the editor loads |
| --- | --- | --- |
| Desktop and Web, including phones | `browser.js`, `runtime.js` | The host supplies the bundled script URL to `browserDocument`. |
| Android and iOS | `document.js` | The app passes the self-contained `mindMapHTML` to its WebView. |

## Update shared inputs

The build uses a pinned snapshot of the scrollbar mixin, thumbnail helper and its model types.
To refresh it, point the following command at a checkout of
[remoteai-shared](https://github.com/piperhex/remoteai-shared) on the intended published commit.
The exporter reads Git objects at HEAD and records their hashes in `vendor/source-lock.json`.

```sh
npm run sync:shared -- /path/to/remoteai-shared
npm run build
npm run check
```

Push the verified editor commit before updating the parent gitlink. Desktop reads the checkout directly.
When generated assets change, refresh the Web and Native snapshots with the parent commands
`npm run export:web` and `npm run export:native` and validate each consumer.

Mind Elixir and the bundled viselect code retain their [MIT](LICENSE) [licenses](src/viselect/LICENSE).
The [shared snapshot](vendor/shared/LICENSE) is licensed under Apache 2.0.

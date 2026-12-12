# Agent Notes

- Keep these instructions in English. This is the independent Remote AI mind map editor.
- Preserve the public browser and WebView entry points and host messaging contract. Hosts supply translated
  labels through the editor bridge. Keep app-specific storage, synchronization and file access in the hosts.
- Keep scripts under `scripts/`. Refresh `vendor/` with `npm run sync:shared -- /path/to/remoteai-shared`
  and generate the release package under `dist/` with `npm run build`. Never edit these outputs by hand.
- Run `npm run check` before committing. Validate UI changes in desktop local and remote modes, desktop and
  mobile Web, and the native WebView. Follow the parent project's screenshot and browser test rules.
- Publish versioned npm archives and checksums from matching `mindmap-v<version>` tags. Keep releases immutable.
  Consumers pin the GitHub Release URL and commit their npm lockfiles. The parent checkout is optional.
- Commit and push verified changes here before updating the parent gitlink. Preserve unrelated changes,
  avoid force pushes and abort conflicting merges.

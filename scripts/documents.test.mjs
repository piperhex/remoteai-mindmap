import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { browserDocument } from '@remoteai/mind-elixir/browser.js';
import { mindMapHTML } from '@remoteai/mind-elixir/document.js';

test('the native WebView document embeds the complete runtime for offline use', () => {
  const runtime = readFileSync(new URL(import.meta.resolve('@remoteai/mind-elixir/runtime.js')), 'utf8');
  const script = runtime.slice(runtime.indexOf('\n') + 1);
  assert.ok(mindMapHTML.includes('<script>' + script + '</script>'));
  assert.doesNotMatch(mindMapHTML, /<script src=|__SCRIPT__|__ORIGIN__/);
  assert.match(mindMapHTML, /script-src 'unsafe-inline'/);
});

test('desktop and Web load one external script with the resolved asset origin', t => {
  globalThis.document = { baseURI: 'https://example.org/app/' };
  t.after(() => { delete globalThis.document; });
  const html = browserDocument('./runtime.js?v=1&lang=en');
  assert.ok(html.includes('script-src https://example.org;'));
  assert.ok(html.includes('<script src="https://example.org/app/runtime.js?v=1&amp;lang=en"></script>'));
  assert.equal(html.match(/<script/g)?.length, 1);
  assert.doesNotMatch(html, /script-src 'unsafe-inline'|__SCRIPT__|__ORIGIN__/);
});

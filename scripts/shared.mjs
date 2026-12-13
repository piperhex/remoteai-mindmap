import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const repository = 'https://github.com/piperhex/remoteai-shared.git';
const files = ['LICENSE', 'chat/mindMapLimits.ts', 'chat/threadScrollbar.less', 'mind-map/model.ts',
  'mind-map/sheetOptions.ts', 'mind-map/thumbnail.ts'];
const vendor = new URL('../vendor/shared/', import.meta.url);
const manifest = new URL('../vendor/source-lock.json', import.meta.url);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

function sync(cwd) {
  if (!cwd) throw new Error('Pass the path to a remoteai-shared checkout.');
  const git = (...args) => execFileSync('git', args, { cwd });
  const origin = git('remote', 'get-url', 'origin').toString().trim();
  assert.match(origin, /^(https:\/\/github\.com\/|git@github\.com:)piperhex\/remoteai-shared(\.git)?$/);
  const revision = git('rev-parse', 'HEAD').toString().trim();
  // Read the same committed bytes on every platform, regardless of checkout line endings or local edits.
  const sources = files.map(file => {
    const bytes = git('cat-file', 'blob', revision + ':' + file);
    return [file, file === 'LICENSE' ? bytes.toString().trimEnd() + '\n' : bytes];
  });
  const hashes = {};
  for (const [file, bytes] of sources) {
    const target = new URL(file, vendor);
    mkdirSync(new URL('.', target), { recursive: true });
    writeFileSync(target, bytes);
    hashes[file] = hash(bytes);
  }
  writeFileSync(manifest, JSON.stringify({ repository, revision, files: hashes }, null, 2) + '\n');
}

if (process.argv[2] === '--sync') sync(process.argv[3]);
const lock = JSON.parse(readFileSync(manifest, 'utf8'));
assert.equal(lock.repository, repository);
assert.match(lock.revision, /^[a-f0-9]{40}$/);
assert.deepEqual(Object.keys(lock.files).sort(), files);
for (const file of files) {
  assert.equal(hash(readFileSync(new URL(file, vendor))), lock.files[file], 'Changed shared snapshot: ' + file);
}

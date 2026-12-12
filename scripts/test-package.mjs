import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const archive = resolve('dist', 'remoteai-mind-elixir-' + version + '.tgz');
const cwd = mkdtempSync(join(tmpdir(), 'remoteai-mindmap-'));
const run = args => execFileSync(process.execPath, args, { cwd, stdio: 'inherit' });
try {
  writeFileSync(join(cwd, 'package.json'), '{"private":true}');
  copyFileSync('scripts/documents.test.mjs', join(cwd, 'documents.test.mjs'));
  run([process.env.npm_execpath, 'install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund', archive]);
  run(['--test', 'documents.test.mjs']);
} finally {
  rmSync(cwd, { recursive: true, force: true });
}

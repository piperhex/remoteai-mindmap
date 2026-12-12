import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const npm = process.env.npm_execpath;
if (!npm) throw new Error('Run npm run pack:release.');
const result = execFileSync(process.execPath, [npm, 'pack', './dist/package', '--pack-destination', 'dist', '--json'],
  { encoding: 'utf8' });
const [{ filename }] = JSON.parse(result);
const checksum = createHash('sha256').update(readFileSync('dist/' + filename)).digest('hex');
writeFileSync('dist/SHA256SUMS', checksum + '  ' + filename + '\n');
console.log('Packed', filename, checksum);

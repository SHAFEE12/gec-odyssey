import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const files = readdirSync(new URL('../tests/', import.meta.url)).filter(f => f.endsWith('.test.ts')).sort();
let failures = 0;
for (const file of files) {
  const result = spawnSync(process.execPath, ['--import', 'tsx', `tests/${file}`], {
    cwd: new URL('../', import.meta.url), encoding: 'utf8', timeout: 90_000, maxBuffer: 8 * 1024 * 1024,
  });
  const ok = result.status === 0 && !result.error;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${file}`);
  if (!ok) {
    failures++;
    console.error(result.error?.message ?? '', result.stdout, result.stderr);
  }
}
console.log(`${files.length - failures}/${files.length} test files passed`);
process.exitCode = failures ? 1 : 0;

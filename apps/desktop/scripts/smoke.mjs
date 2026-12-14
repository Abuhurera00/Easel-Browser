// Launches the built app headlessly-ish and checks that the shell UI loads.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const electronPath = require('electron');
const args = ['.'];
if (process.platform === 'linux') args.push('--no-sandbox');

const child = spawn(electronPath, args, {
  env: { ...process.env, EASEL_SMOKE_TEST: '1' },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let output = '';
child.stdout.on('data', (chunk) => (output += chunk));
child.stderr.on('data', (chunk) => (output += chunk));

const timer = setTimeout(() => {
  console.error('Smoke test timed out.\n' + output);
  child.kill();
  process.exit(1);
}, 60_000);

child.on('exit', (code) => {
  clearTimeout(timer);
  if (code === 0 && output.includes('EASEL_SMOKE_OK')) {
    console.log('Smoke test passed: window loaded.');
    process.exit(0);
  }
  console.error(`Smoke test failed (exit ${code}).\n` + output);
  process.exit(1);
});

import { spawn } from 'node:child_process';

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

const serverProc = spawn(npmCmd, ['run', 'dev:server'], {
  stdio: 'inherit',
  shell: isWin,
  env: { ...process.env },
});

const clientProc = spawn(npmCmd, ['run', 'dev'], {
  stdio: 'inherit',
  shell: isWin,
  env: { ...process.env },
});

const shutdown = () => {
  try {
    serverProc.kill('SIGTERM');
    clientProc.kill('SIGTERM');
  } catch {
    // ignore cleanup error
  }
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

serverProc.on('exit', (code) => {
  if (code && code !== 0) shutdown();
});
clientProc.on('exit', (code) => {
  if (code && code !== 0) shutdown();
});

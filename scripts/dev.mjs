import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const root = process.cwd();
const backendExe = resolve(root, 'backend', 'atm_server.exe');

if (!existsSync(backendExe)) {
  console.error('[Error] backend/atm_server.exe not found. Compile backend/src/main.cpp first.');
  process.exit(1);
}

console.log('[Smart ATM] Starting C++14 Backend Engine on http://127.0.0.1:8080 ...');
const cppProc = spawn(backendExe, ['--port', '8080'], {
  stdio: 'inherit',
  windowsHide: false,
});

cppProc.on('error', (err) => {
  console.error('[C++ Backend Error]', err);
});

const viteCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
console.log('[Smart ATM] Starting Vite 3D Frontend on http://localhost:5173 ...');
const viteProc = spawn(viteCmd, ['run', 'dev:frontend'], {
  stdio: 'inherit',
  shell: true,
});

const shutdown = () => {
  try { cppProc.kill(); } catch {}
  try { viteProc.kill(); } catch {}
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

viteProc.on('exit', (code) => {
  try { cppProc.kill(); } catch {}
  process.exit(code ?? 0);
});

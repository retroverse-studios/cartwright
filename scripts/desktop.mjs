// Runs the desktop app (Tauri):
//   node scripts/desktop.mjs dev     opens the app with live reload
//   node scripts/desktop.mjs build   makes the installer for this computer
//   node scripts/desktop.mjs clean   removes stray macOS metadata files
//
// Why "clean": on drives formatted as exFAT or FAT, macOS writes a "._name"
// file beside every file. Tauri reads every file in src-tauri/capabilities as
// JSON and stops on those, so they are removed before each build.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, platform, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const mode = process.argv[2] ?? 'dev';

function clean(dir) {
  let removed = 0;
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (name === 'target' || name === 'node_modules') continue;
    if (name.startsWith('._')) {
      rmSync(path, { force: true });
      removed++;
    } else if (statSync(path).isDirectory()) {
      removed += clean(path);
    }
  }
  return removed;
}

function cleanAll() {
  let removed = clean(join(root, 'src-tauri'));
  try {
    removed += clean(join(root, 'dist'));
  } catch {
    // dist/ does not exist until the first build.
  }
  if (removed) console.log(`Removed ${removed} macOS metadata file${removed === 1 ? '' : 's'}.`);
}

if (mode === 'clean') {
  cleanAll();
  process.exit(0);
}
if (mode !== 'dev' && mode !== 'build') {
  console.error('Use: node scripts/desktop.mjs dev | build | clean');
  process.exit(1);
}

cleanAll();
const env = { ...process.env };
// Rust's build folder is large and full of small files. On an external drive
// it is slow and collects metadata files, so keep it on the main disk.
if (platform() === 'darwin' && root.startsWith('/Volumes/') && !env.CARGO_TARGET_DIR) {
  env.CARGO_TARGET_DIR = join(homedir(), 'Library', 'Caches', 'cartwright-tauri-target');
  console.log(`Building in ${env.CARGO_TARGET_DIR}`);
}
// A release build signs its update files with Cartwright's own key. Use the
// key if this computer has it; otherwise build without update files, which is
// fine for trying the app out.
const extra = [];
let tempConfig = '';
if (mode === 'build' && !env.TAURI_SIGNING_PRIVATE_KEY) {
  const key = join(homedir(), '.certs', 'cartwright-updater.key');
  const password = join(homedir(), '.certs', 'cartwright-updater.password');
  if (existsSync(key) && existsSync(password)) {
    env.TAURI_SIGNING_PRIVATE_KEY = readFileSync(key, 'utf8').trim();
    env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD = readFileSync(password, 'utf8').trim();
  } else {
    console.log('No update-signing key on this computer: building without update files.');
    // Write a temp config file rather than inline JSON so Windows cmd.exe never strips quotes.
    tempConfig = join(tmpdir(), `cartwright-no-updater-${process.pid}.json`);
    writeFileSync(tempConfig, JSON.stringify({ bundle: { createUpdaterArtifacts: false } }));
    extra.push('--config', tempConfig);
  }
}
const result = spawnSync('npx', ['tauri', mode, ...extra, ...process.argv.slice(3)], { cwd: root, env, stdio: 'inherit', shell: platform() === 'win32' });
if (tempConfig) rmSync(tempConfig, { force: true });
process.exit(result.status ?? 1);

// Checks that package.json, src-tauri/tauri.conf.json, src-tauri/Cargo.toml
// and an optional git tag (GITHUB_REF_NAME or CLI arg) all agree on the version.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const tauri = JSON.parse(readFileSync(join(root, 'src-tauri', 'tauri.conf.json'), 'utf8')).version;
const cargoToml = readFileSync(join(root, 'src-tauri', 'Cargo.toml'), 'utf8');
const cargo = /^version\s*=\s*"([^"]+)"/m.exec(cargoToml)?.[1] ?? '';

const found = [
  ['package.json', pkg],
  ['src-tauri/tauri.conf.json', tauri],
  ['src-tauri/Cargo.toml', cargo],
];

const tagArg = process.argv[2] ?? (process.env.GITHUB_REF_NAME?.startsWith('v') ? process.env.GITHUB_REF_NAME : '');
if (tagArg) found.push(['git tag', tagArg.replace(/^v/, '')]);

const versions = new Set(found.map(([, v]) => v));
if (versions.size !== 1 || !pkg) {
  console.error('Version mismatch across manifests:');
  for (const [where, version] of found) console.error(`  ${where}: ${version || '(missing)'}`);
  process.exit(1);
}
console.log(`Versions match: ${pkg}`);

// Collects the licence of every package that ends up inside the built app
// into public/third-party-licenses.txt, so the app carries the notices its
// licences ask for. Runs before `npm run dev` and `npm run build`.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));

// Everything reachable from the app's runtime dependencies, plus Svelte,
// whose runtime is compiled into the app.
// `dasm` is a test-only dependency of 6502.ts (VcsRunner.js) that Vite tree-shakes out.
const SKIP = new Set(['dasm']);
const top = [...Object.keys(read(join(root, 'package.json')).dependencies ?? {}), 'svelte'];
const seen = new Map();

function resolvePackageDir(name, from) {
  let cur = resolve(from);
  for (;;) {
    const candidate = join(cur, 'node_modules', name);
    if (existsSync(join(candidate, 'package.json'))) return candidate;
    const parent = dirname(cur);
    if (parent === cur) return null;
    cur = parent;
  }
}

function visit(name, from) {
  if (SKIP.has(name)) return;
  const dir = resolvePackageDir(name, from);
  if (!dir || seen.has(dir)) return;
  const pkg = read(join(dir, 'package.json'));
  seen.set(dir, pkg);
  for (const dep of Object.keys(pkg.dependencies ?? {})) visit(dep, dir);
}
for (const name of top) visit(name, root);

const sections = [...seen.entries()]
  .sort((a, b) => a[1].name.localeCompare(b[1].name))
  .map(([dir, pkg]) => {
    const file = readdirSync(dir).find((f) => /^(licen[sc]e|copying)(\.|$)/i.test(f));
    const text = file ? readFileSync(join(dir, file), 'utf8').trim() : '(This package ships no licence file; see its repository.)';
    const repo = typeof pkg.repository === 'string' ? pkg.repository : (pkg.repository?.url ?? '');
    return [
      '='.repeat(78),
      `${pkg.name} ${pkg.version}`,
      `Licence: ${typeof pkg.license === 'string' ? pkg.license : 'see below'}`,
      repo ? `Source: ${repo.replace(/^git\+/, '').replace(/\.git$/, '')}` : '',
      '='.repeat(78),
      '',
      text,
      '',
    ]
      .filter((line, i) => line !== '' || i > 4)
      .join('\n');
  });

/** Lists Rust crates statically linked into the Tauri desktop app from Cargo.lock (+ cargo metadata when available). */
function rustSection() {
  const lockPath = join(root, 'src-tauri', 'Cargo.lock');
  if (!existsSync(lockPath)) return '';
  const lock = readFileSync(lockPath, 'utf8');
  const crates = new Map();
  for (const block of lock.split('[[package]]').slice(1)) {
    const name = /^name\s*=\s*"([^"]+)"/m.exec(block)?.[1];
    const version = /^version\s*=\s*"([^"]+)"/m.exec(block)?.[1];
    const source = /^source\s*=\s*"([^"]+)"/m.exec(block)?.[1];
    if (!name || !version || !source) continue; // skip workspace crate itself
    crates.set(`${name}@${version}`, { name, version, license: '', repo: '' });
  }
  // Enrich with SPDX licences when cargo is installed locally.
  const meta = spawnSync('cargo', ['metadata', '--manifest-path', join(root, 'src-tauri', 'Cargo.toml'), '--format-version', '1', '--locked', '--offline', '--no-deps'], {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  if (meta.status === 0 && meta.stdout) {
    try {
      const parsed = JSON.parse(meta.stdout);
      for (const p of parsed.packages ?? []) {
        const entry = crates.get(`${p.name}@${p.version}`);
        if (entry) {
          entry.license = p.license || '';
          entry.repo = p.repository || '';
        }
      }
    } catch {
      // Fall back to Cargo.lock list.
    }
  }
  const lines = [...crates.values()]
    .sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version))
    .map((c) => `  - ${c.name} ${c.version}${c.license ? ` (${c.license})` : ''}${c.repo ? ` — ${c.repo}` : ''}`);
  return [
    '='.repeat(78),
    `Desktop app (Tauri) — ${lines.length} Rust crates from src-tauri/Cargo.lock`,
    '='.repeat(78),
    '',
    'The desktop app statically links the Rust crates below (primarily MIT / Apache-2.0).',
    'Full crate metadata and licences are available on https://crates.io/crates/<name>/<version>.',
    '',
    ...lines,
    '',
  ].join('\n');
}

const header = `Cartwright - licences of the software inside

Cartwright itself is free software under the GNU General Public License,
version 3. Source code: https://github.com/retroverse-studios/cartwright

The batari-basic package contains batari Basic (compiler under the GPL v2,
its 2600 assembly routines under CC0) and the DASM assembler (GPL v2),
both compiled to JavaScript.

The packages below are included in the app. Each is listed with its licence.

`;

mkdirSync(join(root, 'public'), { recursive: true });
writeFileSync(join(root, 'public', 'third-party-licenses.txt'), header + sections.join('\n') + '\n' + rustSection());
console.log(`Wrote licences for ${sections.length} npm packages and desktop Rust crates.`);

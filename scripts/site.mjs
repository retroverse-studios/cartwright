// Assembles what GitHub Pages publishes into _site/:
//   _site/                 the landing page (from site/)
//   _site/app/             the app itself (from dist/, built by `npm run build`)
//   _site/downloads.json   the newest desktop installers, for the download buttons
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pickDownloads } from '../site/downloads.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, '_site');
if (!existsSync(join(root, 'dist', 'index.html'))) {
  console.error('dist/ is missing. Run `npm run build` first.');
  process.exit(1);
}

// Skip the "._name" metadata files macOS writes on some external drives.
const filter = (source) => !/(^|[\\/])\._[^\\/]*$/.test(source);

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
cpSync(join(root, 'site'), out, { recursive: true, filter });
cpSync(join(root, 'dist'), join(out, 'app'), { recursive: true, filter });
cpSync(join(root, 'public', 'favicon.svg'), join(out, 'favicon.svg'));
// The download buttons link straight to the installers of the newest release.
// Asking GitHub here, once, means the page does not have to.
const repo = process.env.GITHUB_REPOSITORY || 'retroverse-studios/cartwright';
const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
let downloads = { version: null, files: {} };
try {
  const response = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'site-build', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  if (response.ok) downloads = pickDownloads(await response.json());
  else if (response.status !== 404) {
    const msg = `Could not read the newest release (${response.status}).`;
    if (process.env.CI) {
      console.error(msg);
      process.exit(1);
    }
    console.warn(`${msg} The page will ask GitHub itself.`);
  }
} catch (error) {
  const msg = `Could not read the newest release (${error.message}).`;
  if (process.env.CI) {
    console.error(msg);
    process.exit(1);
  }
  console.warn(`${msg} The page will ask GitHub itself.`);
}
writeFileSync(join(out, 'downloads.json'), JSON.stringify(downloads, null, 2));
console.log(downloads.version ? `Downloads: version ${downloads.version}, ${Object.keys(downloads.files).length} installers.` : 'Downloads: no release yet.');

// Tell GitHub Pages to serve the files as they are.
writeFileSync(join(out, '.nojekyll'), '');
console.log('Site assembled in _site/');

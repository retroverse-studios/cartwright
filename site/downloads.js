// Which file to offer for which computer. Used twice: when the site is built
// (scripts/site.mjs writes downloads.json from the newest release) and in the
// page itself (to pick the button for the visitor's computer).

/** The downloads on offer, in the order the page lists them. */
export const PLATFORMS = [
  { id: 'mac-arm', os: 'mac', label: 'macOS', detail: 'Apple silicon (M1 and later)', match: /_aarch64\.dmg$/ },
  { id: 'mac-intel', os: 'mac', label: 'macOS', detail: 'Intel', match: /_x64\.dmg$/ },
  { id: 'windows', os: 'windows', label: 'Windows', detail: '10 and 11, 64-bit', match: /_x64-setup\.exe$/ },
  { id: 'linux-appimage', os: 'linux', label: 'Linux', detail: 'AppImage, runs on most systems', match: /_amd64\.AppImage$/ },
  { id: 'linux-deb', os: 'linux', label: 'Linux', detail: '.deb for Debian and Ubuntu', match: /_amd64\.deb$/ },
];

/**
 * @typedef {{ name: string, url: string, bytes: number }} DownloadFile
 * @typedef {{ version: string | null, files: Record<string, DownloadFile> }} Downloads
 */

/**
 * Turns GitHub's description of a release into the short list the page needs.
 * Returns { version: null, files: {} } when there is nothing to offer.
 * @param {any} release
 * @returns {Downloads}
 */
export function pickDownloads(release) {
  /** @type {Downloads} */
  const empty = { version: null, files: {} };
  if (!release || release.draft || !Array.isArray(release.assets)) return empty;
  /** @type {Record<string, DownloadFile>} */
  const files = {};
  for (const platform of PLATFORMS) {
    const asset = release.assets.find((/** @type {{ name: string }} */ a) => platform.match.test(a.name));
    if (asset) files[platform.id] = { name: asset.name, url: asset.browser_download_url, bytes: asset.size };
  }
  if (Object.keys(files).length === 0) return empty;
  return { version: String(release.tag_name ?? '').replace(/^v/, ''), files };
}

/**
 * Guesses the visitor's computer: 'mac-arm', 'mac-intel', 'windows',
 * 'linux-appimage', or null for phones, tablets and anything unknown.
 * `arch` is what the browser reports when asked ("arm" or "x86"), if it does.
 * @param {any} nav
 * @param {string} [arch]
 * @returns {string | null}
 */
export function detectPlatform(nav, arch) {
  const ua = String(nav?.userAgent ?? '');
  const platform = String(nav?.userAgentData?.platform ?? nav?.platform ?? '');
  if (/Android|iPhone|iPad|iPod/i.test(ua) || nav?.userAgentData?.mobile) return null;
  // An iPad pretends to be a Mac, but a Mac has no touch screen.
  if (/Mac/i.test(platform) && (nav?.maxTouchPoints ?? 0) > 1) return null;
  if (/Mac/i.test(platform) || /Macintosh|Mac OS X/i.test(ua)) return arch === 'x86' ? 'mac-intel' : 'mac-arm';
  if (/Win/i.test(platform) || /Windows/i.test(ua)) return 'windows';
  if (/Linux/i.test(platform) || /Linux|X11/i.test(ua)) {
    // Only x86_64/amd64 Linux builds are released; do not offer them to ARM64 Linux devices.
    if (arch === 'arm' || /aarch64|arm64|armv/i.test(`${ua} ${platform}`)) return null;
    return 'linux-appimage';
  }
  return null;
}

/**
 * "3.7 MB"
 * @param {number} bytes
 */
export function megabytes(bytes) {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return '';
  const mb = bytes / 1_000_000;
  return `${Math.round(mb * 10) >= 100 ? Math.round(mb) : mb.toFixed(1)} MB`;
}

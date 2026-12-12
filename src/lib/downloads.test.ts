// The landing page's download buttons: the right file for the right computer.
import { describe, expect, it } from 'vitest';
// A plain script shared with the landing page.
import { PLATFORMS, detectPlatform, megabytes, pickDownloads } from '../../site/downloads.js';

// The files the release pipeline really attaches (names from a sibling app).
const names = [
  'Cartwright_0.2.0_aarch64.dmg',
  'Cartwright_0.2.0_amd64.AppImage',
  'Cartwright_0.2.0_amd64.AppImage.sig',
  'Cartwright_0.2.0_amd64.deb',
  'Cartwright_0.2.0_amd64.deb.sig',
  'Cartwright_0.2.0_x64-setup.exe',
  'Cartwright_0.2.0_x64-setup.exe.sig',
  'Cartwright_0.2.0_x64.dmg',
  'Cartwright_0.2.0_x64_en-US.msi',
  'Cartwright_aarch64.app.tar.gz',
  'Cartwright_x64.app.tar.gz',
  'latest.json',
];
const release = {
  tag_name: 'v0.2.0',
  draft: false,
  assets: names.map((name, i) => ({ name, size: 1000 + i, browser_download_url: `https://example.test/download/v0.2.0/${name}` })),
};

describe('choosing the files to offer', () => {
  it('finds one installer for each platform and skips signatures and update files', () => {
    const picked = pickDownloads(release);
    expect(picked.version).toBe('0.2.0');
    expect(Object.keys(picked.files).sort()).toEqual(PLATFORMS.map((p) => p.id).sort());
    expect(picked.files['mac-arm'].name).toBe('Cartwright_0.2.0_aarch64.dmg');
    expect(picked.files['mac-intel'].name).toBe('Cartwright_0.2.0_x64.dmg');
    expect(picked.files.windows.name).toBe('Cartwright_0.2.0_x64-setup.exe');
    expect(picked.files['linux-appimage'].name).toBe('Cartwright_0.2.0_amd64.AppImage');
    expect(picked.files['linux-deb'].name).toBe('Cartwright_0.2.0_amd64.deb');
    expect(picked.files.windows.url).toContain('/download/v0.2.0/');
  });

  it('offers nothing when there is no release, a draft, or no installers', () => {
    expect(pickDownloads(null)).toEqual({ version: null, files: {} });
    expect(pickDownloads({ message: 'Not Found' })).toEqual({ version: null, files: {} });
    expect(pickDownloads({ ...release, draft: true }).version).toBeNull();
    expect(pickDownloads({ tag_name: 'v1', assets: [{ name: 'latest.json' }] }).version).toBeNull();
  });
});

describe("guessing the visitor's computer", () => {
  const mac = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15', platform: 'MacIntel', maxTouchPoints: 0 };

  it('assumes Apple silicon on a Mac unless the browser says Intel', () => {
    expect(detectPlatform(mac)).toBe('mac-arm');
    expect(detectPlatform(mac, 'arm')).toBe('mac-arm');
    expect(detectPlatform(mac, 'x86')).toBe('mac-intel');
  });

  it('knows Windows and Linux, and skips x86_64 builds on Linux ARM64', () => {
    expect(detectPlatform({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', platform: 'Win32' })).toBe('windows');
    expect(detectPlatform({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64)', platform: 'Linux x86_64' })).toBe('linux-appimage');
    expect(detectPlatform({ userAgent: 'Mozilla/5.0 (X11; Linux aarch64)', platform: 'Linux aarch64' })).toBeNull();
    expect(detectPlatform({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64)', platform: 'Linux' }, 'arm')).toBeNull();
  });

  it('offers no desktop download to phones and tablets', () => {
    expect(detectPlatform({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', platform: 'iPhone' })).toBeNull();
    expect(detectPlatform({ userAgent: 'Mozilla/5.0 (Linux; Android 15; Pixel 9)', platform: 'Linux armv81' })).toBeNull();
    // An iPad reports itself as a Mac with a touch screen.
    expect(detectPlatform({ ...mac, maxTouchPoints: 5 })).toBeNull();
    expect(detectPlatform({})).toBeNull();
  });
});

describe('file sizes', () => {
  it('are short and handle boundary and invalid inputs', () => {
    expect(megabytes(3_706_000)).toBe('3.7 MB');
    expect(megabytes(9_960_000)).toBe('10 MB');
    expect(megabytes(83_479_032)).toBe('83 MB');
    expect(megabytes(Number.NaN)).toBe('');
  });
});

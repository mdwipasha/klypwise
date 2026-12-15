import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ThemeProvider, useTheme } from '../ui/ThemeProvider';
import { SemanticTokenSet, TOKENS_DARK, TOKENS_LIGHT_RESERVED } from '../ui/tokens';

function srgbToLinear(channel: number): number {
  const s = channel / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function assertWcagAaTokenSet(name: string, set: SemanticTokenSet) {
  const surfaces: Array<[keyof SemanticTokenSet, string]> = [
    ['bg', set.bg],
    ['sidebar', set.sidebar],
    ['surface', set.surface],
    ['raised', set.raised],
  ];
  const foregrounds: Array<[keyof SemanticTokenSet, string]> = [
    ['text', set.text],
    ['textMuted', set.textMuted],
    ['accent', set.accent],
    ['danger', set.danger],
    ['warning', set.warning],
    ['info', set.info],
  ];

  for (const [fgKey, fgHex] of foregrounds) {
    for (const [bgKey, bgHex] of surfaces) {
      const ratio = contrastRatio(fgHex, bgHex);
      expect(
        ratio,
        `${name}: ${fgKey} (${fgHex}) on ${bgKey} (${bgHex}) contrast ${ratio.toFixed(2)} must be >= 4.5`
      ).toBeGreaterThanOrEqual(4.5);
    }
  }

  const onAccentRatio = contrastRatio(set.onAccent, set.accent);
  expect(
    onAccentRatio,
    `${name}: onAccent (${set.onAccent}) on accent (${set.accent}) contrast ${onAccentRatio.toFixed(2)} must be >= 4.5`
  ).toBeGreaterThanOrEqual(4.5);
}

describe('M2.0 design foundations', () => {
  it('verifies WCAG 2.1 AA contrast ratios (>= 4.5:1) for dark and reserved light token sets', () => {
    assertWcagAaTokenSet('dark', TOKENS_DARK);
    assertWcagAaTokenSet('light-reserved', TOKENS_LIGHT_RESERVED);
  });

  it('verifies bundled UI woff2 fonts, SHA256SUMS.txt, and THIRD_PARTY_NOTICES coverage', () => {
    const desktopDir = path.resolve(__dirname, '../..');
    const repoRoot = path.resolve(desktopDir, '../..');
    const fontsDir = path.join(desktopDir, 'src/assets/fonts');
    const sumsPath = path.join(fontsDir, 'SHA256SUMS.txt');
    const noticesText = fs.readFileSync(path.join(repoRoot, 'THIRD_PARTY_NOTICES.md'), 'utf8');

    expect(fs.existsSync(sumsPath)).toBe(true);
    const lines = fs
      .readFileSync(sumsPath, 'utf8')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const expectedFiles = [
      'Inter-Regular.woff2',
      'Inter-Medium.woff2',
      'Inter-SemiBold.woff2',
      'Inter-OFL.txt',
      'JetBrainsMono-Regular.woff2',
      'JetBrainsMono-Medium.woff2',
      'JetBrainsMono-OFL.txt',
    ];
    expect(lines.length).toBe(expectedFiles.length);

    const sumMap = new Map<string, string>();
    for (const line of lines) {
      const match = line.match(/^([0-9a-f]{64})\s+(.+)$/);
      expect(match, `Malformed checksum line: ${line}`).toBeTruthy();
      sumMap.set(match![2]!, match![1]!);
    }

    for (const file of expectedFiles) {
      const fullPath = path.join(fontsDir, file);
      expect(fs.existsSync(fullPath), `Missing UI font asset: ${file}`).toBe(true);
      const actualSha = createHash('sha256').update(fs.readFileSync(fullPath)).digest('hex');
      expect(sumMap.get(file), `SHA-256 mismatch for ${file}`).toBe(actualSha);
      expect(noticesText).toContain(file);
      if (file.endsWith('.woff2')) {
        expect(noticesText).toContain(actualSha);
      }
    }
  });

  it('enforces zero raw hex colors across apps/desktop/src/ui, shell, and commands modules', () => {
    const srcRoot = path.resolve(__dirname, '..');
    const scanDirs = ['ui', 'shell', 'commands'];
    const rawHexRe = /#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/;

    for (const dir of scanDirs) {
      const fullDir = path.join(srcRoot, dir);
      if (!fs.existsSync(fullDir)) continue;
      const walk = (d: string) => {
        for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
          const p = path.join(d, entry.name);
          if (entry.isDirectory()) {
            walk(p);
          } else if (/\.(ts|tsx|css)$/.test(entry.name) && entry.name !== 'tokens.ts') {
            const content = fs.readFileSync(p, 'utf8');
            expect(
              rawHexRe.test(content),
              `Raw hex literal found in ${path.relative(srcRoot, p)}; use kw-* tokens instead`
            ).toBe(false);
          }
        }
      };
      walk(fullDir);
    }
  });

  it('scans stylesheets, index.html, and built dist CSS/HTML/assets for external http(s) font or style URLs', () => {
    const desktopDir = path.resolve(__dirname, '../..');
    const sourceAssetPaths = [
      path.join(desktopDir, 'index.html'),
      path.join(desktopDir, 'src/index.css'),
      path.join(desktopDir, 'src/styles/tokens.css'),
    ];
    for (const p of sourceAssetPaths) {
      const raw = fs.readFileSync(p, 'utf8');
      expect(raw, `${p} must contain zero external http(s) URLs`).not.toMatch(/https?:\/\//i);
    }

    const distDir = path.join(desktopDir, 'dist');
    if (fs.existsSync(distDir)) {
      const distHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
      expect(distHtml).not.toMatch(/https?:\/\//i);

      const assetsDir = path.join(distDir, 'assets');
      if (fs.existsSync(assetsDir)) {
        for (const file of fs.readdirSync(assetsDir)) {
          if (file.endsWith('.css')) {
            const cssText = fs.readFileSync(path.join(assetsDir, file), 'utf8');
            expect(cssText, `Built CSS ${file} must not reference http(s) URLs`).not.toMatch(
              /https?:\/\//i
            );
          }
          if (file.endsWith('.js')) {
            const jsText = fs.readFileSync(path.join(assetsDir, file), 'utf8');
            expect(jsText).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com/i);
          }
        }
      }
    }
  });

  it('ThemeProvider applies data-theme="dark" and tracks prefers-reduced-motion', () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })) as unknown as typeof window.matchMedia;

    let observedTheme = '';
    let observedReduced = false;
    function Probe() {
      const ctx = useTheme();
      observedTheme = ctx.theme;
      observedReduced = ctx.reducedMotion;
      return <span data-testid="theme-probe">{ctx.theme}</span>;
    }

    try {
      render(
        <ThemeProvider>
          <Probe />
        </ThemeProvider>
      );
      expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
      expect(observedTheme).toBe('dark');
      expect(observedReduced).toBe(true);
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });
});

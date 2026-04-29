import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// ── About-dropdown metadata, resolved at config time ──
//
//  - APP_VERSION: the `version` field from package.json (e.g. "1.0",
//    "1.2"). Bump with `npm version patch|minor|major`.
//  - APP_UPDATED: "Month YYYY" of HEAD's commit date so the dropdown
//    shows when the running build was last touched.
//
// The git call is wrapped in try/catch so a tarball build (no .git
// dir) degrades to today's date rather than failing.
function git(cmd: string, fallback = ''): string {
  try {
    return execSync(`git ${cmd}`, { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return fallback;
  }
}

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8'));
const version = String(pkg.version ?? '0.0');

const isoDate = git('log -1 --format=%cI', new Date().toISOString());
const updated = (() => {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return 'unreleased';
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
})();

export default defineConfig({
  base: '/metaballer/',
  plugins: [preact()],
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __APP_UPDATED__: JSON.stringify(updated),
  },
  server: {
    port: 5173,
  },
});

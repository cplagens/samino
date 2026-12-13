import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** All files below `dir`, as paths relative to `root`, with forward slashes. */
function listFiles(dir: string, root = dir): string[] {
  return readdirSync(dir).flatMap((name: string) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? listFiles(path, root) : [relative(root, path).split('\\').join('/')];
  });
}

/**
 * Writes `sw.js` after the build: the service worker template with the list of every built file
 * (precached for offline use) and a version derived from their contents, so every change to the
 * app produces a new service worker and installed copies update themselves.
 */
function serviceWorker(): Plugin {
  let outDir = 'dist';
  return {
    name: 'samino-service-worker',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    writeBundle() {
      const files = listFiles(outDir).filter((f) => f !== 'sw.js' && !f.endsWith('.map')).sort();
      const template = readFileSync('sw/sw.template.js', 'utf8');
      const hash = createHash('sha256').update(template);
      for (const file of files) hash.update(file).update(readFileSync(join(outDir, file)));
      const version = hash.digest('hex').slice(0, 12);
      const sw = template
        .replace('__VERSION__', version)
        .replace('__FILES__', JSON.stringify(['./', ...files.map((f) => `./${f}`)], null, 2));
      writeFileSync(join(outDir, 'sw.js'), sw);
    },
  };
}

/**
 * Hosts of the opt-in sync providers. The built app may connect only to the providers this build
 * offers (client id set); a build without sync connects nowhere.
 */
const SYNC_HOSTS: Record<string, string[]> = {
  VITE_GOOGLE_CLIENT_ID: ['https://www.googleapis.com'],
  // Sign-in, Graph, and the pre-authenticated download URLs of personal OneDrive.
  VITE_ONEDRIVE_CLIENT_ID: ['https://login.microsoftonline.com', 'https://graph.microsoft.com', 'https://*.1drv.com'],
};

/**
 * Strict Content Security Policy for the built app: only its own files, and the sync provider
 * hosts when sync is offered. No other server.
 */
function csp(env: Record<string, string>): string {
  const sync = Object.entries(SYNC_HOSTS).flatMap(([key, hosts]) => (env[key] ? hosts : []));
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    ["connect-src 'self'", ...sync].join(' '),
    "manifest-src 'self'",
    "worker-src 'self'",
    "base-uri 'self'",
    "form-action 'none'",
  ].join('; ');
}

function contentSecurityPolicy(): Plugin {
  let policy = '';
  return {
    name: 'samino-csp',
    apply: 'build',
    configResolved(config) {
      policy = csp(loadEnv(config.mode, typeof config.envDir === 'string' ? config.envDir : config.root, 'VITE_'));
    },
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' },
    ],
  };
}

const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    // Short commit id of the build (set by GitHub Actions), so the Help tab shows which build runs.
    __APP_BUILD__: JSON.stringify(process.env.GITHUB_SHA?.slice(0, 7) ?? 'dev'),
  },
  // Relative paths: the app works at any address (e.g. https://user.github.io/samino/).
  base: './',
  plugins: [svelte(), contentSecurityPolicy(), serviceWorker()],
  build: {
    target: 'es2022',
    sourcemap: false,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});

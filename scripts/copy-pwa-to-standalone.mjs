import { copyFile, mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const projectRoot = process.cwd();
const configuredDistDir = process.env.NEXT_DIST_DIR || '.next';

if (
  path.isAbsolute(configuredDistDir) ||
  configuredDistDir.split(/[\\/]+/u).includes('..')
) {
  throw new Error('NEXT_DIST_DIR must stay inside the project workspace.');
}

const publicDir = path.join(projectRoot, 'public');
const standalonePublicDir = path.join(
  projectRoot,
  configuredDistDir,
  'standalone',
  'public',
);
const serviceWorkerPath = path.join(publicDir, 'sw.js');
const serviceWorker = await readFile(serviceWorkerPath, 'utf8');

const referencedAssets = new Set();

for (const match of serviceWorker.matchAll(/["']\.\/(workbox-[a-f0-9]+)(?:\.js)?["']/giu)) {
  referencedAssets.add(`${match[1]}.js`);
}

for (const match of serviceWorker.matchAll(
  /importScripts\(\s*["']\/(worker-[a-f0-9]+\.js)["']\s*\)/giu,
)) {
  referencedAssets.add(match[1]);
}

const workboxAssets = [...referencedAssets].filter((name) =>
  /^workbox-[a-f0-9]+\.js$/u.test(name),
);
const customWorkerAssets = [...referencedAssets].filter((name) =>
  /^worker-[a-f0-9]+\.js$/u.test(name),
);

if (workboxAssets.length !== 1 || customWorkerAssets.length !== 1) {
  throw new Error(
    'The generated service worker must reference exactly one Workbox runtime and one custom worker.',
  );
}

const assets = ['sw.js', 'manifest.json', ...referencedAssets];

await mkdir(standalonePublicDir, { recursive: true });

for (const asset of assets) {
  if (path.basename(asset) !== asset) {
    throw new Error(`Unsafe PWA asset name: ${asset}`);
  }

  await copyFile(
    path.join(publicDir, asset),
    path.join(standalonePublicDir, asset),
  );
}

console.log(
  `Copied ${assets.length} verified PWA assets to ${path.relative(projectRoot, standalonePublicDir)}.`,
);

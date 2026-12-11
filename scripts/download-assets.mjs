import { mkdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const MODELS_DIR = path.join(ROOT_DIR, 'public', 'models');
const AUDIO_DIR = path.join(ROOT_DIR, 'public', 'audio');
const MANIFEST_PATH = path.join(MODELS_DIR, 'manifest.json');

const ASSETS = [
  {
    filename: 'saran.glb',
    label: 'King Saran (Hero Rigged Humanoid)',
    urls: [
      'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/Soldier.glb',
      'https://raw.githubusercontent.com/mrdoob/three.js/master/examples/models/gltf/Soldier.glb',
      'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/Xbot.glb',
    ],
  },
  {
    filename: 'kaelen.glb',
    label: 'Kaelen the Revolutionary (Boss Rigged Humanoid)',
    urls: [
      'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/Xbot.glb',
      'https://raw.githubusercontent.com/mrdoob/three.js/master/examples/models/gltf/Xbot.glb',
      'https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/models/gltf/RobotExpressive/RobotExpressive.glb',
    ],
  },
  {
    filename: 'tree.glb',
    label: 'Low-Poly Spirit Island Tree',
    urls: [
      'https://raw.githubusercontent.com/t0n1n3/sample-app/master/tree.glb',
    ],
  },
  {
    filename: 'rock.glb',
    label: 'Low-Poly Island Rock',
    urls: [],
  },
];

async function fileExistsAndValid(filePath) {
  try {
    const info = await stat(filePath);
    return info.isFile() && info.size > 128;
  } catch {
    return false;
  }
}

function isValidGltfOrGlbBuffer(buf) {
  if (!buf || buf.byteLength < 64) return false;
  const view = new Uint8Array(buf);

  if (view[0] === 0x67 && view[1] === 0x6c && view[2] === 0x54 && view[3] === 0x46) {
    return true;
  }

  const text = new TextDecoder('utf-8', { fatal: false }).decode(
    view.slice(0, Math.min(view.length, 4096)),
  );
  if (text.trimStart().startsWith('{') && text.includes('"asset"')) {
    try {
      const json = JSON.parse(new TextDecoder('utf-8', { fatal: false }).decode(view));
      const hasExternalBin =
        Array.isArray(json.buffers) &&
        json.buffers.some((b) => typeof b.uri === 'string' && !b.uri.startsWith('data:'));
      return !hasExternalBin;
    } catch {
      return false;
    }
  }

  return false;
}

async function downloadWithFallback(asset) {
  const destPath = path.join(MODELS_DIR, asset.filename);

  if (await fileExistsAndValid(destPath)) {
    console.log(`[assets] ✓ ${asset.filename} already exists — skipping.`);
    return true;
  }

  for (const url of asset.urls) {
    try {
      console.log(`[assets] ↓ Downloading ${asset.label} from ${url}...`);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timeout);

      if (!res.ok) {
        console.warn(`[assets]   HTTP ${res.status} from ${url}`);
        continue;
      }

      const buf = await res.arrayBuffer();
      if (!isValidGltfOrGlbBuffer(buf)) {
        console.warn(`[assets]   Downloaded payload from ${url} was not a valid GLB/glTF.`);
        continue;
      }

      await writeFile(destPath, Buffer.from(buf));
      const kb = (buf.byteLength / 1024).toFixed(1);
      console.log(`[assets] ✓ Saved ${asset.filename} (${kb} KB)`);
      return true;
    } catch (err) {
      console.warn(`[assets]   Failed ${url}: ${err?.message || err}`);
    }
  }

  console.warn(`[assets] ! Using procedural anime mesh for ${asset.filename}.`);
  return false;
}

async function main() {
  await mkdir(MODELS_DIR, { recursive: true });
  await mkdir(AUDIO_DIR, { recursive: true });

  const available = [];
  for (const asset of ASSETS) {
    const ok = await downloadWithFallback(asset);
    if (ok) available.push(`/models/${asset.filename}`);
  }

  // Also preserve any manually dropped optional models (e.g. tree_of_life.glb)
  if (await fileExistsAndValid(path.join(MODELS_DIR, 'tree_of_life.glb'))) {
    available.push('/models/tree_of_life.glb');
  }

  await writeFile(MANIFEST_PATH, JSON.stringify({ available }, null, 2));
  console.log(`[assets] Asset setup finished (${available.length} GLB models in manifest).`);
}

main().catch((err) => {
  console.warn('[assets] Non-fatal asset setup error:', err?.message || err);
  process.exit(0);
});

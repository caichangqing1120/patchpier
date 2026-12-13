#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { copyFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '../node_modules/esbuild/lib/main.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AGY_SIDECAR = path.join(ROOT, 'plugins/antigravity/sidecars/patchpier');

function syntaxCheck(file, label) {
  const res = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (res.status !== 0) {
    throw new Error(`${label} failed node --check:\n${res.stderr || 'unknown error'}`);
  }
}

async function main() {
  const agyCoreOut = path.join(AGY_SIDECAR, 'core.bundle.mjs');
  const agyWebOut = path.join(AGY_SIDECAR, 'web/app.js');
  const agyCssOut = path.join(AGY_SIDECAR, 'web/styles.css');

  await build({
    entryPoints: [path.join(AGY_SIDECAR, 'web/agy-entry.mjs')],
    bundle: true,
    platform: 'browser',
    format: 'iife',
    target: 'es2020',
    outfile: agyWebOut,
    logLevel: 'warning',
    absWorkingDir: ROOT,
  });

  await copyFile(path.join(ROOT, 'packages/ui/styles.css'), agyCssOut);

  await build({
    entryPoints: [path.join(ROOT, 'packages/core/index.mjs')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    outfile: agyCoreOut,
    logLevel: 'warning',
    absWorkingDir: ROOT,
  });

  syntaxCheck(agyCoreOut, 'core.bundle.mjs');
  syntaxCheck(path.join(AGY_SIDECAR, 'main.mjs'), 'Antigravity sidecar');
  syntaxCheck(agyWebOut, 'Antigravity panel');

  console.log('Built PatchPier Antigravity plugin successfully:');
  console.log(`  core -> ${agyCoreOut}`);
  console.log(`  web  -> ${agyWebOut}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

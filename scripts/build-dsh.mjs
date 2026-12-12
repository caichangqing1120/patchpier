#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { build } from '../node_modules/esbuild/lib/main.js';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DSH_SRC = path.join(ROOT, 'packages/dsh-plugin/src');
const BUNDLE_DIR = path.join(ROOT, 'packages/dsh-plugin/bundle');
const CLIENT_ID = 'dsh-github-issues';

function wrapClient(body) {
  return `window.__ModuleLoader__.load({
  id: '${CLIENT_ID}',
  factory(require) {
    const module = { exports: {} };
    const exports = module.exports;
    (function (module, exports, require) {
${body}
    })(module, exports, require);
    return module.exports;
  },
});
`;
}

function syntaxCheck(file, label) {
  const res = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (res.status !== 0) {
    throw new Error(`${label} failed node --check:\n${res.stderr || 'unknown error'}`);
  }
}

async function main() {
  const hostOut = path.join(BUNDLE_DIR, 'host.js');
  const clientOut = path.join(BUNDLE_DIR, 'client.js');
  const agyCoreOut = path.join(ROOT, 'packages/agy-plugin/sidecars/github_issues/core.bundle.mjs');
  const agyWebOut = path.join(ROOT, 'packages/agy-plugin/sidecars/github_issues/web/app.js');

  await build({
    entryPoints: [path.join(ROOT, 'packages/agy-plugin/sidecars/github_issues/web/agy-entry.mjs')],
    bundle: true,
    platform: 'browser',
    format: 'iife',
    target: 'es2020',
    outfile: agyWebOut,
    logLevel: 'warning',
    absWorkingDir: ROOT,
  });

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

  await build({
    entryPoints: [path.join(DSH_SRC, 'host.mjs')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    outfile: hostOut,
    logLevel: 'warning',
    absWorkingDir: ROOT,
  });

  const tmp = await mkdtemp(path.join(tmpdir(), 'dsh-ghip-'));
  try {
    const clientBody = path.join(tmp, 'client-body.cjs');
    await build({
      entryPoints: [path.join(DSH_SRC, 'client.jsx')],
      bundle: true,
      platform: 'browser',
      format: 'cjs',
      target: 'es2020',
      external: ['react', 'react-dom'],
      loader: { '.css': 'text' },
      outfile: clientBody,
      logLevel: 'warning',
      absWorkingDir: ROOT,
      jsx: 'transform',
      jsxFactory: 'React.createElement',
      jsxFragment: 'React.Fragment',
      define: { 'process.env.NODE_ENV': '"production"' },
    });
    const body = await readFile(clientBody, 'utf8');
    await writeFile(clientOut, wrapClient(body), 'utf8');
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }

  syntaxCheck(agyCoreOut, 'core.bundle.mjs');
  syntaxCheck(path.join(path.dirname(agyCoreOut), 'main.mjs'), 'AGY sidecar');
  syntaxCheck(path.join(path.dirname(agyCoreOut), 'web/app.js'), 'AGY panel');
  syntaxCheck(hostOut, 'host.js');
  syntaxCheck(clientOut, 'client.js');

  // Verify host.js exports apply & inject
  const hostMod = await import(`${pathToFileURL(hostOut).href}?v=${Date.now()}`);
  if (typeof hostMod.apply !== 'function' || !Array.isArray(hostMod.inject)) {
    throw new Error('host.js must export apply() and inject[]');
  }
  const clientSrc = await readFile(clientOut, 'utf8');
  if (!clientSrc.includes('inject') || !clientSrc.includes('"slots"')) {
    throw new Error('client.js must export inject = ["slots"]');
  }

  console.log(`Built ${CLIENT_ID} & agy core bundle successfully:`);
  console.log(`  agy core  -> ${agyCoreOut}`);
  console.log(`  host.js   -> ${hostOut}`);
  console.log(`  client.js -> ${clientOut}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

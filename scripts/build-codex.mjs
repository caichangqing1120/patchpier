import { build } from '../node_modules/esbuild/lib/main.js';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../packages/codex-plugin/', import.meta.url));
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url)));
const ui = { displayName: 'PatchPier', shortDescription: 'From issue to shipped.', logo: './assets/logo.svg' };
const metadata = { name: pkg.name, version: pkg.version, description: pkg.description, skills: './skills/' };
const mcp = { mcpServers: { [pkg.name]: { type: 'stdio', command: 'node', args: ['${PLUGIN_ROOT}/dist/server.mjs'], cwd: '${PLUGIN_ROOT}' } } };
await mkdir(join(root, '.codex-plugin'), { recursive: true });
await mkdir(join(root, 'skills/github-issue-workflow'), { recursive: true });
await copyFile(join(root, '../agy-plugin/skills/github-issue-workflow/SKILL.md'), join(root, 'skills/github-issue-workflow/SKILL.md'));
for (const [file, data] of Object.entries({
  'plugin.json': { ...metadata, extensions: { 'com.openai': { interface: ui } }, mcpServers: './mcp.json' },
  '.codex-plugin/plugin.json': { ...metadata, interface: ui, mcpServers: './.mcp.json' },
  'mcp.json': mcp, '.mcp.json': mcp,
})) await writeFile(join(root, file), JSON.stringify(data, null, 2) + '\n');
const server = join(root, 'dist/server.mjs');
const common = { absWorkingDir: root, bundle: true, minify: true, legalComments: 'none' };
await build({ ...common, entryPoints: ['src/server.mjs'], platform: 'node', target: 'node20', format: 'esm', outfile: server,
  banner: { js: `import {createRequire} from 'node:module';const require=createRequire(import.meta.url);` } });
const panel = await build({ ...common, entryPoints: ['src/ui/app.js'], platform: 'browser', format: 'iife', write: false, target: 'es2020' });
const script = panel.outputFiles[0].text;
const html = await readFile(join(root, 'src/ui/index.html'), 'utf8');
const css = await build({ ...common, entryPoints: ['src/ui/styles.css'], write: false });
await writeFile(join(root, 'dist/panel.html'), html.replace('/*css*/', () => css.outputFiles[0].text)
  .replace('/*script*/', () => script.replace(/<\/script/gi, '<\\/script')));
execFileSync(process.execPath, ['--check', server]);
execFileSync(process.execPath, ['--check'], { input: script });
console.log('PatchPier Codex: manifests, server and inline panel built and checked.');

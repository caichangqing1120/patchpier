import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

export function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' } }).trim();
}

export function repository(dir, origin = 'a/b') {
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'config', 'user.name', 'tester');
  git(dir, 'config', 'user.email', ['tester', 'users.noreply.github.com'].join('@'));
  git(dir, 'commit', '-qm', 'test: fixture', '--allow-empty');
  git(dir, 'tag', 'v1.2.9');
  git(dir, 'remote', 'add', 'origin', `https://github.com/${origin}.git`);
  git(dir, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  return realpathSync(dir);
}

export function fixture(context, local = false) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'pier-')));
  const env = { HOME: home, PATH: `${home}:${process.env.PATH}`, PATCHPIER_STATE_PATH: join(home, 'state.json'),
    GH_CONFIG_DIR: home, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', MOCK_HOME: home };
  const before = { ...process.env };
  if (local) Object.assign(process.env, env);
  context.after(() => {
    if (local) for (const key of Object.keys(env)) {
      if (before[key] === undefined) delete process.env[key];
      else process.env[key] = before[key];
    }
    rmSync(home, { recursive: true, force: true });
  });
  writeFileSync(join(home, 'calls'), '');
  writeFileSync(join(home, 'gh'), `#!/usr/bin/env node
const fs = require('node:fs');
const dir = process.env.MOCK_HOME + '/';
const args = process.argv.slice(2);
fs.appendFileSync(dir+'calls',JSON.stringify(args)+'\\n');
const data = JSON.parse(fs.readFileSync(dir+'mock'));
const endpoint = args.find(arg => arg.startsWith('repos/') || arg.startsWith('user') || arg.startsWith('search/'))?.split('?')[0];
const key = args.includes('POST') ? 'post' : args[0] === 'api' ? endpoint : args[1];
if(key==='merge'){
  data['repos/a/b/pulls/'+args[2]].merged=true;
  fs.writeFileSync(dir+'mock',JSON.stringify(data));
}
const query = args.find(arg => arg.startsWith('q='));
const page = args.find(arg => arg.startsWith('page=')) || 'page=1';
const result = data[query + ' ' + page] ?? data[key] ?? {error:'HTTP 404: '+key};
if(result.error){console.error(result.error);process.exit(1)}
console.log(typeof result === 'string' ? result : JSON.stringify(result));`, { mode: 0o755 });
  const repo = { full_name: 'a/b', permissions: { push: true }, default_branch: 'main' };
  const item = { number: 1, state: 'open', title: '[Bug] 故障', user: { login: 'other' } };
  const data = { user: 'tester', 'user/repos': [[repo]], 'repos/a/b': repo, 'repos/a/b/issues/1': item,
    'repos/a/b/issues': [item], 'repos/a/b/issues/1/comments': [[]], 'repos/a/b/pulls': [[]],
    post: { html_url: 'https://github.com/a/b/issues/1#issuecomment-1' }, close: '', merge: '', reopen: '' };
  const set = patch => {
    if (Object.hasOwn(patch, 'user')) writeFileSync(join(home, 'hosts.yml'), JSON.stringify(patch.user));
    writeFileSync(join(home, 'mock'), JSON.stringify(Object.assign(data, patch)));
  };
  set({ user: data.user });
  const calls = () => readFileSync(join(home, 'calls'), 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line));
  return { home, env, calls, set, repo, item };
}

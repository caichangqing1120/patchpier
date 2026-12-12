import { App, applyHostStyleVariables, applyDocumentTheme } from '@modelcontextprotocol/ext-apps';
import { mountPanel } from '../../../agy-plugin/sidecars/github_issues/web/panel.mjs';
import { canMessage, sendPrompt } from './message.js';

const app = new App({ name: 'patchpier', version: '1.0.0' }, {});
const root = document.querySelector('main');
function theme(context) {
  if (context?.theme) applyDocumentTheme(context.theme);
  if (context?.styles?.variables) applyHostStyleVariables(context.styles.variables);
}
app.onhostcontextchanged = theme;
app.connect().then(() => {
  theme(app.getHostContext());
  const dispose = mountPanel(root, {
    async api(path, payload) {
      const response = await app.callServerTool({ name: 'ghip' + path.replace(/[/-]/g, '_'), arguments: payload });
      if (response.isError) throw new Error(response.content[0]?.text || 'PatchPier 请求失败');
      return response.structuredContent || JSON.parse(response.content[0].text);
    },
    link: url => app.openLink({ url }),
    preview: (push, task) => !canMessage(app.getHostCapabilities()) || (push && app.getHostContext()?.threadId !== task.sessionId),
    send: (prepared, copy) => sendPrompt(app, prepared.message || prepared.prompt, prepared.message ? 'active' : 'new', copy),
  });
  app.onteardown = async () => { dispose(); return {}; };
}).catch(error => { root.textContent = error.message; });

export function canMessage(capabilities) {
  const extension = capabilities?.extensions?.['openai/message'] ?? capabilities?.experimental?.['openai/message'];
  return !!(extension || capabilities?.message?.text);
}

export async function sendPrompt(app, text, target, copy) {
  try {
    const capabilities = app.getHostCapabilities();
    if (canMessage(capabilities)) {
      const hasOpenAiMessage = !!(capabilities?.extensions?.['openai/message'] ?? capabilities?.experimental?.['openai/message']);
      const payload = { role: 'user', content: [{ type: 'text', text }] };
      if (hasOpenAiMessage && target) payload._meta = { 'openai/message': { target } };
      const response = await app.sendMessage(payload);
      const meta = response?._meta?.['openai/message'];
      if (!response?.isError && response?.ok !== false) {
        return { delivered: true, sessionId: meta?.threadId || meta?.conversationId || response?.threadId || response?.sessionId || '' };
      }
    }
  } catch (error) {
    console.warn('PatchPier: host message rejected', error.message);
  }
  await copy(text);
  return { delivered: false, error: '已提供完整 Prompt，尚未发送' };
}

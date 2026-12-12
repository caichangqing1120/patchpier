/**
 * Motty (t8y2/motty) author reply style templates & agent prompt builders.
 *
 * Style distilled from t8y2's actual GitHub issue & PR replies:
 * - Direct opening verdict with short commit SHA, target release version, and explicit close notice
 * - High signal-to-noise technical summary (根因 + 修复 / 实现方式), zero filler pleasantries
 * - Honest scope & verification caveats (note untested OS/GUI paths plainly)
 * - Closing verification ask: verify after upgrading to <version>, open a new issue referencing #<num> if it persists
 * - Concise English appreciation + commit SHA for merged external PRs
 */

export const MOTTY_STYLE_GUIDE = `回复风格严格遵循 t8y2/motty 作者规范：
1. 开头第一句直奔结论，不写客套寒暄：
   - Bug 修复：\`已在 <short_sha> 中修复，将包含在 <next_version> 中，本 Issue 将关闭。\`（若无版本号则省略“将包含在 ... 中，”）
   - 功能/增强：\`已在 <short_sha> 中实现，将包含在 <next_version> 中，本 Issue 将关闭。\`
   - PR 合并（英文 PR）：\`Thanks for the contribution! Merged in <short_sha>, will be released in the next version.\`
   - PR 合并（中文 PR）：\`感谢贡献！已在 <short_sha> 中合并，将包含在下个版本（<next_version>）中。\`
2. 正文克制、客观、技术密度高：
   - Bug 用「**根因**：...」+「**修复**：...」两段说清本质与改动范围；
   - 功能用「**实现方式**：」分点列出用户可见入口、默认行为与明确不改动/不支持的边界；
   - 若某平台或原生 GUI 路径尚未实测，如实写明（例如“修复已编译并通过单测，尚未在原生 Windows 窗口中复验”）。
3. 结尾统一引导升级复验与新建 Issue 引用：
   - \`请在 <next_version> 发布并升级后复验；如果仍然存在，请新建 Issue 并引用本 Issue（#<number>）。\``;

export function inferIssueCategory(item) {
  if (item?.kind === 'pr') return 'pr';
  const labels = (item?.labels || []).map((l) => String(l.name || '').toLowerCase());
  const title = String(item?.title || '').toLowerCase();
  if (
    labels.some((l) => l.includes('bug') || l.includes('fix') || l.includes('defect')) ||
    title.includes('[bug]') ||
    title.includes('修复') ||
    title.includes('报错') ||
    title.includes('卡死') ||
    title.includes('闪退')
  ) {
    return 'bug';
  }
  if (
    labels.some((l) => l.includes('question') || l.includes('help')) ||
    title.includes('[question]')
  ) {
    return 'question';
  }
  return 'feature';
}

export function buildMottyReplyDraft({
  item,
  template,
  shortSha = '<commit>',
  nextVersion = '',
  rootCause = '',
  fixSummary = '',
  implementation = '',
  unverifiedNote = '',
}) {
  const num = item?.number ?? '';
  const kind = template || inferIssueCategory(item);
  const sha = shortSha || '<commit>';
  const verClause = nextVersion ? `，将包含在 ${nextVersion} 中` : '';
  const verifyLead = nextVersion ? `请在 ${nextVersion} 发布并升级后复验` : '请在新版本发布并升级后复验';

  if (kind === 'pr' || kind === 'pr-en') {
    const verTail = nextVersion ? ` (${nextVersion})` : '';
    return `Thanks for the contribution! Merged in ${sha}, will be released in the next version${verTail}.`;
  }

  if (kind === 'pr-zh') {
    const verTail = nextVersion ? `（${nextVersion}）` : '';
    return `感谢贡献！已在 ${sha} 中合并，将包含在下个版本${verTail}中发布。`;
  }

  if (kind === 'need-info' || kind === 'question') {
    return [
      `收到，${rootCause || '这里需要先区分具体触发路径以便准确定位。'}`,
      '',
      '麻烦先确认并补充以下信息：',
      '',
      '1. 触发时的具体操作步骤与完整报错/现象；',
      '2. 当前版本与操作系统/环境信息；',
      '3. 是否稳定复现，以及最小复现配置或日志片段。',
      '',
      '补充材料中涉及的密码、密钥或敏感信息请先脱敏，不要直接发在 Issue 中。',
    ].join('\n');
  }

  if (kind === 'bug') {
    const lines = [
      `已在 ${sha} 中修复${verClause}，本 Issue 将关闭。`,
      '',
      `**根因**：${rootCause || '（请简述 1-2 句技术根因）'}`,
      '',
      `**修复**：${fixSummary || '（请说明具体修复方式与覆盖范围）'}${unverifiedNote ? ` ${unverifiedNote}` : ''}`,
      '',
      `${verifyLead}；如果仍然存在，请新建 Issue 并引用本 Issue（#${num}）。`,
    ];
    return lines.join('\n');
  }

  // feature / enhancement
  const lines = [
    `已在 ${sha} 中实现${verClause}，本 Issue 将关闭。`,
    '',
    '**实现方式**：',
    implementation
      ? implementation
      : '- （简述用户可见的新功能入口、交互与默认行为）\n- （说明边界条件与保持不变的既有行为）',
  ];
  if (unverifiedNote) {
    lines.push('', `验证说明：${unverifiedNote}`);
  }
  lines.push('', `${verifyLead}；如仍存在问题，请新建 Issue 并引用本 Issue（#${num}）。`);
  return lines.join('\n');
}

function formatCommentsBlock(comments) {
  if (!Array.isArray(comments) || comments.length === 0) return '（无评论）';
  return comments
    .slice(-10)
    .map((c, idx) => {
      const body = String(c.body || '').trim().slice(0, 1500);
      return `### 评论 ${idx + 1} (@${c.author} · ${c.createdAt || ''})\n${body}`;
    })
    .join('\n\n');
}

export function buildSolvePrompt({ repo, detail, localPath = '', gitInfo = {}, targetVersion = '' }) {
  const isPr = detail.kind === 'pr';
  const labels = (detail.labels || []).map((l) => l.name).join(', ') || '无';
  const versionHint = targetVersion || gitInfo.nextVersion || '';
  const body = String(detail.body || '').trim().slice(0, 6000) || '（正文为空）';

  const prExtra = isPr
    ? [
        `- 分支：\`${detail.headRef || '?'}\` → \`${detail.baseRef || '?'}\``,
        `- 改动规模：+${detail.additions || 0} / -${detail.deletions || 0}（${detail.changedFiles || 0} 个文件）`,
        detail.files?.length
          ? `- 涉及文件：\n${detail.files.slice(0, 25).map((f) => `  - \`${f.filename}\` (${f.status}, +${f.additions}/-${f.deletions})`).join('\n')}`
          : '',
      ].filter(Boolean).join('\n')
    : '';

  const headerLine = isPr
    ? `请帮我审阅并处理 GitHub PR \`${repo}#${detail.number}\`：${detail.title}`
    : `请帮我分析并解决 GitHub Issue \`${repo}#${detail.number}\`：${detail.title}`;

  const taskSteps = isPr
    ? `## 处理要求
1. 结合仓库代码与 PR 改动，检查设计合理性、边界条件、潜在回归与测试覆盖；如有必要直接在本地补齐修复或测试。
2. 运行与改动相关的聚焦单测与静态检查（\`gofmt\` / \`go vet\` / \`npm test\` 等按仓库约定）。
3. **本阶段不要执行 \`git push\`、不要合并 PR、不要在 GitHub 发评论**。
4. 完成后按以下结构向我汇报，等待我审核并点击「推送并回复」（发送 \`push & reply\`）：
   - 改动与审查结论（列出已修改/审查文件）
   - 已验证部分
   - 未验证部分（如实写明）
   - 清理情况（如有临时文件）
   - 待你决定（例如建议的合并方式、提交信息 \`Refs: #${detail.number}\`、拟发布的回复草稿）`
    : `## 处理要求
1. 先定位根因或梳理实现方案，再按仓库现有架构与规范完成代码修改及对应测试。
2. 运行受影响模块的聚焦测试与格式化/静态检查，确保变更干净、不引入无关改动。
3. **本阶段不要执行 \`git push\`、不要在 GitHub 发评论、不要关闭 Issue**。
4. 完成后按以下结构向我汇报，等待我审核并点击「推送并回复」（发送 \`push & reply\`）：
   - 根因与修改说明（附改动文件列表）
   - 已验证部分
   - 未验证部分（如实写明未实测的平台或 GUI 路径）
   - 清理情况（如有临时文件/进程）
   - 待你决定（例如提交信息 \`Refs: #${detail.number}\`${versionHint ? `、目标版本 ${versionHint}` : ''}、拟发布的 Motty 风格回复草稿）`;

  const pushReplyContract = `## 后续收到 \`push & reply\` 时的执行契约
当我后续向本会话发送 \`push & reply\`（或点击面板「推送并回复」按钮）时，请按顺序自动完成：
1. 检查 \`git status\` 与 \`git diff\`，按仓库规范（优先遵循仓库 \`AGENTS.md\`）提交并推送改动，提交信息引用 \`#${detail.number}\`（如 \`Refs: #${detail.number}\`）；若是 PR 则按确认方式合并或推送分支。
2. 获取本次推送后的短提交哈希（\`git rev-parse --short=8 HEAD\`）${versionHint ? `，目标版本默认为 \`${versionHint}\`` : ''}。
3. 使用 \`gh\` 在 \`${repo}#${detail.number}\` 下发表回复评论，并自动关闭该 ${isPr ? 'PR（或确认已合并）' : 'Issue（`gh issue close ' + detail.number + ' --repo ' + repo + ' --reason completed`）'}。
4. ${MOTTY_STYLE_GUIDE}`;

  return [
    headerLine,
    '',
    '## 基本信息',
    `- 仓库：\`${repo}\`${localPath ? `（本地目录：\`${localPath}\`）` : ''}`,
    `- 链接：${detail.url}`,
    `- 状态：${detail.state} · 作者：@${detail.author?.login || 'unknown'} · 标签：${labels}`,
    versionHint ? `- 预计目标版本：\`${versionHint}\`（当前最新 tag：\`${gitInfo.latestTag || '未知'}\`）` : '',
    prExtra,
    '',
    '## 原文内容',
    body,
    '',
    '## 已有评论',
    formatCommentsBlock(detail.comments),
    '',
    taskSteps,
    '',
    pushReplyContract,
  ].filter((line) => line !== undefined && line !== null).join('\n');
}

export function findUnfilledPlaceholders(body) {
  const text = String(body || '');
  const patterns = [
    /<commit>/i,
    /<short_sha>/i,
    /<next_version>/i,
    /（请简述[^）]*）/,
    /（请说明[^）]*）/,
    /（简述[^）]*）/,
    /（说明[^）]*）/,
  ];
  const hits = [];
  for (const re of patterns) {
    const m = text.match(re);
    if (m) hits.push(m[0]);
  }
  return hits;
}

export function buildVerifyPrompt({ repo, detail, localPath = '', gitInfo = {}, relatedCommits = [], targetVersion = '' }) {
  const isPr = detail.kind === 'pr';
  const labels = (detail.labels || []).map((l) => l.name).join(', ') || '无';
  const versionHint = targetVersion || gitInfo.nextVersion || '';
  const body = String(detail.body || '').trim().slice(0, 6000) || '（正文为空）';
  const commitHint = relatedCommits.length > 0
    ? relatedCommits.map((c) => `  - \`${c.sha}\` (${c.date}) ${c.subject}`).join('\n')
    : '  - （本地 `git log` 未检索到直接包含 `#' + detail.number + '` 的提交）';

  return [
    `请帮我**只读核查** GitHub ${isPr ? 'PR' : 'Issue'} \`${repo}#${detail.number}\` 是否已经在当前代码库中真正解决：${detail.title}`,
    '',
    '## 基本信息',
    `- 仓库：\`${repo}\`${localPath ? `（本地目录：\`${localPath}\`）` : ''}`,
    `- 链接：${detail.url}`,
    `- 状态：${detail.state} · 作者：@${detail.author?.login || 'unknown'} · 标签：${labels}`,
    versionHint ? `- 预计下个版本：\`${versionHint}\`` : '',
    '- 本地关联提交初筛：',
    commitHint,
    '',
    '## 原文内容',
    body,
    '',
    '## 已有评论',
    formatCommentsBlock(detail.comments),
    '',
    '## 核查要求（只读，不要擅自改代码或关闭 Issue）',
    '1. 实际阅读仓库源码、测试与 `git log`，对照原文里的每一条需求与 Acceptance / 验收条件逐项核对，**不要只看最新 commit 标题猜测**。',
    '2. 明确给出结论：**已完全解决 / 部分解决 / 尚未解决**。',
    '3. 按以下格式汇报：',
    '   - **逐项核对结果**：每项标注「已实现 / 部分实现 / 未实现」，并给出真实文件路径、关键符号或对应 commit SHA（若有）。',
    '   - **缺口或未验证部分**：如实列出尚未实现的功能、未覆盖的测试或未在真机/目标平台复验的路径。',
    '   - **建议下一步**：',
    '     - 若**已完全解决**：直接起草一条符合 `t8y2/motty` 风格的回复草稿（附真实 commit SHA），等我发 `push & reply` 或点击关闭；',
    '     - 若**未完全解决**：列出剩余工作清单，等我确认后再开始修改代码。',
    '',
    `## 后续若我确认已解决并发送 \`push & reply\`\n1. 仅在我明确确认后，才执行回复与关闭 \`${repo}#${detail.number}\`。\n2. ${MOTTY_STYLE_GUIDE}`,
  ].filter(Boolean).join('\n');
}

export function buildPushAndReplyMessage({ repo, kind = 'issue', number, targetVersion = '', extraNote = '' }) {
  const isPr = kind === 'pr';
  const verPart = targetVersion ? `目标版本为 ${targetVersion}，` : '';
  const closeHint = isPr
    ? `合并/收尾 PR \`${repo}#${number}\` 并发表回复评论`
    : `回复 \`${repo}#${number}\` 并自动关闭该 Issue（\`gh issue close ${number} --repo ${repo} --reason completed\`）`;

  const lines = [
    'push & reply',
    '',
    `请执行提交、推送（如尚未推送），获取短 commit SHA，${verPart}按 Motty 作者风格（开头直接写「已在 <sha> 中修复/实现...本 Issue 将关闭」+ 根因/修复或实现方式 + 升级复验提示，无客套废话）${closeHint}。`,
  ];
  if (extraNote && extraNote.trim()) {
    lines.push('', `补充要求：${extraNote.trim()}`);
  }
  return lines.join('\n');
}

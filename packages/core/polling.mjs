export function isRateLimitError(error) {
  return /rate limit|频率受限|HTTP 429\b|too many requests/i.test(error?.message || error || '');
}

export function shouldPollTask(task) {
  if (task.historical) return false;
  if (task.status === 'running' || task.status === 'pushing') return true;
  return task.status === 'pr_submitted' && Date.now() - (Date.parse(task.updatedAt) || 0) >= 120_000;
}

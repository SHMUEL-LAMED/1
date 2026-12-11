export async function dispatchGalleryWorkflow(env, workflow) {
  const token = env.GITHUB_VIDEO_DISPATCH_TOKEN;
  if (!token) return false;
  try {
    const response = await fetch(`https://api.github.com/repos/SHMUEL-LAMED/1/actions/workflows/${workflow}/dispatches`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'simchas-gallery-worker', 'Content-Type': 'application/json' },
      body: JSON.stringify({ ref: 'main' }),
      signal: AbortSignal.timeout(10000)
    });
    return response.ok;
  } catch { return false; }
}

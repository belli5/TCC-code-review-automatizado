export function github({ token, owner, repo, apiUrl = 'https://api.github.com', fetchImpl = fetch }) {
  const base = `/repos/${owner}/${repo}`;

  async function request(method, path, body) {
    const headers = {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'risk-triage',
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body) headers['Content-Type'] = 'application/json';
    const response = await fetchImpl(`${apiUrl}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
    if (!response.ok) {
      const error = new Error(`GitHub ${method} ${path}: HTTP ${response.status} ${(await response.text()).slice(0, 300)}`);
      error.status = response.status;
      throw error;
    }
    return response.status === 204 ? null : response.json();
  }

  async function paginate(path, key) {
    const items = [];
    for (let page = 1; ; page++) {
      const separator = path.includes('?') ? '&' : '?';
      const data = await request('GET', `${path}${separator}per_page=100&page=${page}`);
      const batch = key ? data[key] : data;
      items.push(...batch);
      if (batch.length < 100) return items;
    }
  }

  return {
    getPull: (number) => request('GET', `${base}/pulls/${number}`),
    listCheckRuns: (sha) => paginate(`${base}/commits/${sha}/check-runs`, 'check_runs'),
    listFiles: (number) => paginate(`${base}/pulls/${number}/files`),
    listComments: (number) => paginate(`${base}/issues/${number}/comments`),
    createComment: (number, body) => request('POST', `${base}/issues/${number}/comments`, { body }),
    updateComment: (id, body) => request('PATCH', `${base}/issues/comments/${id}`, { body }),
    deleteComment: (id) => request('DELETE', `${base}/issues/comments/${id}`),
    addLabels: (number, labels) => request('POST', `${base}/issues/${number}/labels`, { labels }),
    async removeLabel(number, label) {
      try {
        await request('DELETE', `${base}/issues/${number}/labels/${encodeURIComponent(label)}`);
      } catch (error) {
        if (error.status !== 404) throw error;
      }
    },
    setStatus: (sha, { state, description, context, targetUrl }) =>
      request('POST', `${base}/statuses/${sha}`, {
        state,
        context,
        description: description.slice(0, 140),
        target_url: targetUrl,
      }),
  };
}

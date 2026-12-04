// Port of Mise/Publish/GitHubPublisher.swift + the URL logic of PublishSettings.swift.
// Writes files into a GitHub repo with the Contents API; GitHub Pages serves them over HTTPS.
// api.github.com allows CORS with an Authorization header, so this runs straight from the web app.

export class GitHubError extends Error {
  constructor(status, message, repoName) {
    super(GitHubError.describe(status, message, repoName));
    this.status = status;
  }
  static describe(status, message, repoName) {
    switch (status) {
      case 401: return 'GitHub rejected the token. Check it in Settings.';
      case 403: return `The token can't write to this repo (needs Contents: read & write). ${message}`;
      case 404: return `Repo "${repoName}" not found, or the token can't see it.`;
      case 0: return `Couldn't reach GitHub. ${message}`;
      default: return `GitHub error ${status}: ${message}`;
    }
  }
}

/** Base64 of raw bytes (Uint8Array) or of a string's UTF-8 bytes. */
export function toBase64(data) {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export class GitHubPublisher {
  constructor({ owner, repo, branch = 'main', token, fetch: f = globalThis.fetch.bind(globalThis) }) {
    Object.assign(this, { owner, repo, branch: branch || 'main', token, fetch: f });
  }

  async call(method, path, { query, body } = {}) {
    const url = new URL('https://api.github.com' + path);
    for (const [k, v] of Object.entries(query || {})) url.searchParams.set(k, v);
    const headers = {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${this.token}`,
      'X-GitHub-Api-Version': '2022-11-28',
    };
    const init = { method, headers, cache: 'no-store' }; // a cached GET would hand back a stale sha → 409 on PUT
    if (body) {
      init.body = JSON.stringify(body);
      headers['Content-Type'] = 'application/json';
    }
    let resp;
    try {
      resp = await this.fetch(url.href, init);
    } catch (err) {
      throw new GitHubError(0, err.message || String(err), this.repoName);
    }
    let json = {};
    try { json = await resp.json(); } catch { /* empty body */ }
    return [resp.status, json && typeof json === 'object' ? json : {}];
  }

  get repoName() { return `${this.owner}/${this.repo}`; }

  fail(status, json) {
    return new GitHubError(status, json.message || '', this.repoName);
  }

  contentsPath(path) {
    return `/repos/${this.owner}/${this.repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}`;
  }

  async sha(path) {
    const [status, json] = await this.call('GET', this.contentsPath(path), { query: { ref: this.branch } });
    if (status === 404) return null;
    if (status !== 200) throw this.fail(status, json);
    return json.sha ?? null;
  }

  /** Creates or replaces one file. `data` is a string (UTF-8) or Uint8Array. */
  async put(path, data, message) {
    const body = { message, content: toBase64(data), branch: this.branch };
    const sha = await this.sha(path);
    if (sha) body.sha = sha;
    const [status, json] = await this.call('PUT', this.contentsPath(path), { body });
    if (status !== 200 && status !== 201) throw this.fail(status, json);
  }

  /**
   * Writes several files in ONE commit (Git Data API). Every commit starts a GitHub Pages
   * build, and builds run one after another, so one commit for the photo and the page is
   * live roughly twice as fast as two. `files` is { path: string | Uint8Array }.
   */
  async putFiles(files, message) {
    const repo = `/repos/${this.owner}/${this.repo}`;
    const head = `heads/${this.branch.split('/').map(encodeURIComponent).join('/')}`;
    const tree = [];
    for (const [path, data] of Object.entries(files)) {
      const [s, blob] = await this.call('POST', `${repo}/git/blobs`, { body: { content: toBase64(data), encoding: 'base64' } });
      if (s !== 201) throw this.fail(s, blob);
      tree.push({ path, mode: '100644', type: 'blob', sha: blob.sha });
    }
    for (let attempt = 0; ; attempt++) {
      const [s1, ref] = await this.call('GET', `${repo}/git/ref/${head}`);
      if (s1 === 404 || s1 === 409) {
        // Empty repo or no such branch yet: the Contents API creates it, one file at a time.
        for (const [path, data] of Object.entries(files)) await this.put(path, data, message);
        return;
      }
      if (s1 !== 200) throw this.fail(s1, ref);
      const parent = ref.object.sha;
      const [s2, commit] = await this.call('GET', `${repo}/git/commits/${parent}`);
      if (s2 !== 200) throw this.fail(s2, commit);
      const [s3, newTree] = await this.call('POST', `${repo}/git/trees`, { body: { base_tree: commit.tree.sha, tree } });
      if (s3 !== 201) throw this.fail(s3, newTree);
      const [s4, newCommit] = await this.call('POST', `${repo}/git/commits`, { body: { message, tree: newTree.sha, parents: [parent] } });
      if (s4 !== 201) throw this.fail(s4, newCommit);
      const [s5, moved] = await this.call('PATCH', `${repo}/git/refs/${head}`, { body: { sha: newCommit.sha } });
      if (s5 === 200) return;
      if (s5 === 422 && attempt < 2) continue; // the branch moved meanwhile (another publish): redo on top of it
      throw this.fail(s5, moved);
    }
  }

  async delete(path, message) {
    const sha = await this.sha(path);
    if (!sha) return;
    const [status, json] = await this.call('DELETE', this.contentsPath(path), { body: { message, sha, branch: this.branch } });
    if (status !== 200) throw this.fail(status, json);
  }

  /** Checks the token and repo, adds robots.txt + .nojekyll, and tries to switch Pages on. */
  async setUp() {
    const log = [];
    const [status, repoJSON] = await this.call('GET', `/repos/${this.owner}/${this.repo}`);
    if (status !== 200) throw this.fail(status, repoJSON);
    log.push(`✓ Connected to ${this.repoName}`);
    if (repoJSON.private === true) log.push('⚠︎ Repo is private: GitHub Pages needs a public repo on the free plan.');
    if (!(await this.sha('robots.txt'))) {
      await this.put('robots.txt', 'User-agent: *\nDisallow: /\n', 'Keep recipe pages out of search engines');
      log.push('✓ Added robots.txt (no indexing)');
    }
    if (!(await this.sha('.nojekyll'))) {
      await this.put('.nojekyll', '', 'Serve files as-is');
      log.push('✓ Added .nojekyll');
    }
    const [pStatus] = await this.call('GET', `/repos/${this.owner}/${this.repo}/pages`);
    if (pStatus === 200) {
      log.push('✓ GitHub Pages is on');
    } else {
      const [cStatus] = await this.call('POST', `/repos/${this.owner}/${this.repo}/pages`,
        { body: { source: { branch: this.branch, path: '/' } } });
      if (cStatus === 201 || cStatus === 409) log.push('✓ Turned on GitHub Pages (first deploy takes a minute)');
      else log.push(`⚠︎ Couldn't turn on Pages automatically. In the repo: Settings → Pages → Deploy from branch → ${this.branch} / root.`);
    }
    return log;
  }
}

/** Public site root, always ending in "/". */
export function siteBase({ owner, repo, customBase }) {
  owner = (owner || '').trim(); repo = (repo || '').trim(); customBase = (customBase || '').trim();
  let base;
  if (customBase) base = customBase.startsWith('http') ? customBase : `https://${customBase}`;
  else if (repo.toLowerCase() === `${owner.toLowerCase()}.github.io`) base = `https://${owner.toLowerCase()}.github.io/`;
  else base = `https://${owner.toLowerCase()}.github.io/${repo}/`;
  return base.endsWith('/') ? base : base + '/';
}

/** When the app itself is served from GitHub Pages, guess owner and repo from its own address. */
export function guessRepoFromLocation(loc) {
  const m = /^([a-z0-9-]+)\.github\.io$/i.exec(loc.hostname || '');
  if (!m) return null;
  const owner = m[1];
  const first = (loc.pathname || '/').split('/').filter(Boolean)[0];
  // https://owner.github.io/app/ is the user site; https://owner.github.io/recipes/app/ is a project site.
  if (!first || first === 'app') return { owner, repo: `${owner}.github.io` };
  return { owner, repo: first };
}

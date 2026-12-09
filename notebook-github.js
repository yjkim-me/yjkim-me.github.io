/* GitHub is the authenticated write boundary. No token is persisted or logged. */
(() => {
  'use strict';
  const CONFIG = Object.freeze({ owner: 'yjkim-me', ownerId: 113889625, repository: 'yjkim-me.github.io', branch: 'main', path: 'notebook-published.json' });
  function encode(text) {
    const bytes = new TextEncoder().encode(text);
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 8192) binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
    return btoa(binary);
  }
  function decode(text) { return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(text.replace(/\s/g, '')), char => char.charCodeAt(0))); }
  function failure(message, code) { const error = new Error(message); error.code = code; return error; }
  function publicSnapshot(value) {
    return { version: value.version, topics: value.topics, map: value.map ?? null, drafts: {} };
  }
  function create(fetcher = window.fetch.bind(window), config = CONFIG) {
    const repository = '/repos/' + encodeURIComponent(config.owner) + '/' + encodeURIComponent(config.repository);
    const path = repository + '/contents/' + config.path.split('/').map(encodeURIComponent).join('/');
    let token = null;
    let ownerVerified = false;

    async function request(path, { method = 'GET', body, credential = token, raw = false, object = false } = {}) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      try {
        const headers = { Accept: raw ? 'application/vnd.github.raw+json' : object ? 'application/vnd.github.object+json' : 'application/vnd.github+json' };
        if (credential) headers.Authorization = 'Bearer ' + credential;
        if (body) headers['Content-Type'] = 'application/json';
        const response = await fetcher('https://api.github.com' + path, { method, headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', signal: controller.signal });
        if (!response.ok) {
          if (response.status === 401) throw failure('GitHub authentication expired or the token is invalid. Sign in again.', 401);
          if (response.status === 403) throw failure('GitHub denied this request. Check token permissions or the API rate limit.', 403);
          if (response.status === 409 || response.status === 422) throw failure('The online notebook changed or GitHub rejected the update. Load the latest version before trying again.', 409);
          if (response.status === 404) throw failure('The notebook or repository is not available to this account.', 404);
          throw failure('GitHub is unavailable (HTTP ' + response.status + '). Your edits have not been confirmed online.', response.status);
        }
        return await (raw ? response.text() : response.json());
      } catch (error) {
        if (error.code) throw error;
        throw failure('Could not reach GitHub. Keep this page open or export your unsynced edits, then retry.', 'network');
      } finally { clearTimeout(timeout); }
    }

    async function assertOwner(credential) {
      const user = await request('/user', { credential });
      if (user.id !== config.ownerId || user.login?.toLowerCase() !== config.owner.toLowerCase()) throw failure('Only ' + config.owner + ' can edit this notebook. Use a token from that account.', 'owner');
      const repo = await request(repository, { credential });
      if (repo.owner?.id !== config.ownerId || repo.owner?.type !== 'User' || repo.private || repo.archived || !repo.permissions?.admin) throw failure('Repository ownership or administrator permissions could not be verified.', 'owner');
      // Refuse owner-only mode if another human has direct write access.
      // Actual writes remain protected by GitHub repository permissions.
      for (let page = 1; page <= 100; page++) {
        const collaborators = await request(repository + '/collaborators?affiliation=direct&per_page=100&page=' + page, { credential });
        if (!Array.isArray(collaborators)) throw failure('Could not verify repository access.', 'owner');
        if (collaborators.some(person => person.id !== config.ownerId && (person.permissions?.push || person.permissions?.maintain || person.permissions?.admin))) throw failure('This repository grants another account write access. Remove that access in GitHub before enabling owner-only notebook editing.', 'owner');
        if (collaborators.length < 100) return user;
      }
      throw failure('Could not complete the repository access check.', 'owner');
    }

    async function read() {
      let file;
      try { file = await request(path + '?ref=' + encodeURIComponent(config.branch), { object: true }); }
      catch (error) {
        if (error.code === 404) return { snapshot: { version: 1, topics: {}, drafts: {}, map: null }, sha: null, missing: true };
        throw error;
      }
      if (!file.sha || file.type !== 'file') throw failure('The published notebook is not a regular file.', 'format');
      let text;
      if (file.encoding === 'base64') text = decode(file.content);
      else text = await request(path + '?ref=' + encodeURIComponent(config.branch), { raw: true });
      try { return { snapshot: JSON.parse(text), sha: file.sha, missing: false }; }
      catch { throw failure('The online notebook is not valid JSON. Its contents have not been overwritten.', 'format'); }
    }

    return {
      read,
      signedIn: () => ownerVerified,
      async signIn(value) {
        token = null; ownerVerified = false;
        const credential = value.trim();
        if (!/^github_pat_[A-Za-z0-9_]+$/.test(credential)) throw failure('Use a fine-grained GitHub personal access token for this repository.', 'token');
        await assertOwner(credential);
        token = credential; ownerVerified = true;
      },
      signOut() { token = null; ownerVerified = false; },
      async save(snapshot, sha) {
        if (!ownerVerified || !token) throw failure('Sign in as the owner before saving.', 401);
        // Recheck the account and repository permissions before every write.
        await assertOwner(token);
        const text = JSON.stringify(publicSnapshot(snapshot), null, 2) + '\n';
        if (new TextEncoder().encode(text).length > 4000000) throw failure('This notebook exceeds the 4 MB online limit. Export a backup before splitting it into smaller notebooks.', 'size');
        const body = { message: 'Update research notebook', branch: config.branch, content: encode(text) };
        if (sha) body.sha = sha;
        const result = await request(path, { method: 'PUT', body });
        if (!result.content?.sha) throw failure('GitHub did not confirm the saved version. Reload to check before retrying.', 'network');
        return { sha: result.content.sha, commitUrl: result.commit?.html_url };
      }
    };
  }
  window.NotebookGitHub = { create, config: CONFIG, publicSnapshot, encode, decode };
})();

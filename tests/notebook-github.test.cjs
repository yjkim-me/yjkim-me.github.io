const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const context = { window: {}, TextEncoder, TextDecoder, Uint8Array, btoa, atob, AbortController, setTimeout, clearTimeout };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../notebook-github.js'), 'utf8'), context);
const api = context.window.NotebookGitHub;
const token = 'github_pat_test_fixture_only';
const blank = () => ({ version: 1, topics: {}, map: null, drafts: {} });
const response = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body, text: async () => body });
function server(options = {}) {
  let snapshot = blank();
  let sha = 'revision-1';
  const calls = [];
  const fetch = async (url, request) => {
    calls.push({ url, request });
    assert.ok(url.startsWith('https://api.github.com/'));
    assert.ok(!url.includes(token));
    assert.equal(request.credentials, 'omit');
    assert.equal(request.redirect, 'error');
    if (url.endsWith('/user')) return response({ id: options.userId || api.config.ownerId, login: api.config.owner });
    if (url.includes('/collaborators?')) return response(options.collaborators || []);
    if (url.endsWith('/yjkim-me.github.io')) return response({ owner: { id: api.config.ownerId, type: 'User' }, permissions: { admin: true }, private: false, ...options.repo });
    if (request.method === 'PUT') {
      if (options.writeStatus) return response({}, options.writeStatus);
      const body = JSON.parse(request.body);
      if (body.sha !== sha) return response({}, 409);
      snapshot = JSON.parse(api.decode(body.content));
      sha = 'revision-' + (Number(sha.split('-')[1]) + 1);
      return response({ content: { sha }, commit: { html_url: 'https://github.com/example/commit/verified' } });
    }
    return response({ sha, type: 'file', encoding: 'base64', content: api.encode(JSON.stringify(snapshot)) });
  };
  return { fetch, calls, get snapshot() { return snapshot; } };
}

test('public reads need no credential; signed-out clients cannot write', async () => {
  const backend = server();
  const client = api.create(backend.fetch);
  assert.equal((await client.read()).sha, 'revision-1');
  assert.equal(backend.calls[0].request.headers.Authorization, undefined);
  await assert.rejects(client.save(blank(), 'revision-1'), { code: 401 });
  assert.equal(backend.calls.length, 1);
});

test('only the fixed owner identity can unlock editing', async () => {
  const backend = server({ userId: 999 });
  const client = api.create(backend.fetch);
  await assert.rejects(client.signIn(token), { code: 'owner' });
  assert.equal(client.signedIn(), false);
  await assert.rejects(client.save(blank(), 'revision-1'), { code: 401 });
  assert.equal(backend.calls.length, 1);
});

test('repositories with another writer or changed ownership fail closed', async () => {
  for (const options of [
    { collaborators: [{ id: 555, permissions: { push: true } }] },
    { repo: { owner: { id: 999, type: 'User' } } },
    { repo: { private: true } },
    { repo: { permissions: { admin: false } } }
  ]) {
    const client = api.create(server(options).fetch);
    await assert.rejects(client.signIn(token), { code: 'owner' });
    assert.equal(client.signedIn(), false);
  }
});

test('owner saves Korean notes, map and paper comments for a second computer; drafts never upload', async () => {
  const backend = server();
  const owner = api.create(backend.fetch);
  await owner.signIn(token);
  const snapshot = blank();
  snapshot.topics.perception = { notes: [{ id: 'n1', body: '물체의 자세 🦾\n다음 질문' }], papers: [{ id: 'p1', title: 'My reading', comments: [{ id: 'c1', body: '실험 아이디어' }] }] };
  snapshot.map = [{ id: 'perception', x: 100, y: 250 }];
  snapshot.drafts = { 'perception:thoughts': { kind: 'note', values: { body: 'Unfinished private draft' } } };
  const saved = await owner.save(snapshot, 'revision-1');
  assert.equal(saved.sha, 'revision-2');
  assert.deepEqual(backend.snapshot.drafts, {});
  const write = backend.calls.find(call => call.request.method === 'PUT');
  assert.equal(JSON.parse(write.request.body).branch, 'main');
  assert.equal(write.request.headers.Authorization, 'Bearer ' + token);
  assert.ok(!api.decode(JSON.parse(write.request.body).content).includes(token));
  const secondComputer = api.create(backend.fetch);
  const fetched = await secondComputer.read();
  assert.equal(fetched.snapshot.topics.perception.notes[0].body, snapshot.topics.perception.notes[0].body);
  assert.equal(fetched.snapshot.topics.perception.papers[0].comments[0].body, '실험 아이디어');
  assert.equal(fetched.snapshot.map[0].y, 250);
  assert.equal(secondComputer.signedIn(), false);
});

test('a stale computer cannot replace a newer online revision', async () => {
  const backend = server();
  const a = api.create(backend.fetch), b = api.create(backend.fetch);
  await a.signIn(token); await b.signIn(token);
  const old = await b.read();
  const current = { ...blank(), topics: { perception: { notes: [{ id: 'n', body: 'Newer content' }], papers: [] } } };
  await a.save(current, old.sha);
  await assert.rejects(b.save(blank(), old.sha), { code: 409 });
  assert.equal(backend.snapshot.topics.perception.notes[0].body, 'Newer content');
});

test('sign-out removes authentication and every subsequent write is denied', async () => {
  const backend = server();
  const client = api.create(backend.fetch);
  await client.signIn(token);
  client.signOut();
  await assert.rejects(client.save(blank(), 'revision-1'), { code: 401 });
  await client.read();
  assert.equal(backend.calls.at(-1).request.headers.Authorization, undefined);
});

test('permission failures and network uncertainty never claim a successful save', async () => {
  const client = api.create(server({ writeStatus: 403 }).fetch);
  await client.signIn(token);
  await assert.rejects(client.save(blank(), 'revision-1'), { code: 403 });
  const offline = api.create(async () => { throw new Error('network detail must not leak'); });
  await assert.rejects(offline.read(), error => error.code === 'network' && !error.message.includes('detail'));
});

test('UTF-8 base64 survives Korean, emoji and multiline content', () => {
  const text = '생각과 질문\n🦾 é 3D representation';
  assert.equal(api.decode(api.encode(text)), text);
});

test('large notebooks use object metadata followed by a raw content read', async () => {
  const accepts = [];
  const client = api.create(async (url, request) => {
    accepts.push(request.headers.Accept);
    if (request.headers.Accept === 'application/vnd.github.object+json') return response({ sha: 'large-file', type: 'file', encoding: 'none' });
    return response(JSON.stringify(blank()));
  });
  assert.equal((await client.read()).sha, 'large-file');
  assert.deepEqual(accepts, ['application/vnd.github.object+json', 'application/vnd.github.raw+json']);
});

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const context = { window: {}, URL, crypto: require('node:crypto').webcrypto };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../notebook-storage.js'), 'utf8'), context);
const { create, key } = context.window.NotebookStorage;
const base = [{ id: 'perception', notes: [], papers: [] }, { id: 'planning', notes: [], papers: [] }];
const memory = () => {
  const values = new Map();
  return { getItem: k => values.get(k) || null, setItem: (k, v) => values.set(k, v) };
};

test('remote replacement refreshes saved writing while preserving local unfinished drafts', () => {
  const book = create(base, memory());
  book.setDraft('perception', 'thoughts', { kind: 'note', values: { body: 'Unfinished' } });
  book.save('perception', 'notes', { body: 'Old saved text' });
  const remote = { version: 1, topics: { perception: { notes: [{ id: 'remote-1', body: 'From another computer' }], papers: [] } }, drafts: {}, map: null };
  book.replaceSaved(remote);
  assert.equal(book.list('perception', 'notes').length, 1);
  assert.equal(book.list('perception', 'notes')[0].body, 'From another computer');
  assert.equal(book.draft('perception', 'thoughts').values.body, 'Unfinished');
  const before = book.export();
  assert.throws(() => book.replaceSaved({ version: 99 }));
  assert.equal(book.export(), before);
});

test('notes and per-paper comments survive reload and stay in their topic', () => {
  const storage = memory();
  const book = create(base, storage);
  const note = book.save('perception', 'notes', { title: 'Idea', body: '한글 메모\nSecond line' }).entry;
  const paper = book.save('perception', 'papers', { title: 'Paper', url: 'https://example.org/paper', comments: [{ id: 'comment-1', body: 'A question' }, { id: 'comment-2', body: 'Another thought' }] }).entry;
  book.save('perception', 'notes', { ...note, body: 'Edited' });
  paper.comments[0].body = 'Edited comment';
  book.save('perception', 'papers', paper);
  const reloaded = create(base, storage);
  assert.equal(reloaded.list('perception', 'notes').length, 1);
  assert.equal(reloaded.list('perception', 'notes')[0].body, 'Edited');
  assert.equal(reloaded.list('perception', 'papers')[0].comments[0].body, 'Edited comment');
  assert.equal(reloaded.list('perception', 'papers')[0].comments[1].body, 'Another thought');
  assert.equal(reloaded.list('planning', 'papers').length, 0);
});

test('drafts persist independently by topic and tab, and commit clears only its draft', () => {
  const storage = memory();
  const book = create(base, storage);
  book.setDraft('perception', 'thoughts', { kind: 'note', values: { body: 'Unfinished' } });
  book.setDraft('perception', 'papers', { kind: 'paper', values: { title: 'Reading' } });
  const reloaded = create(base, storage);
  assert.equal(reloaded.draft('perception', 'thoughts').values.body, 'Unfinished');
  reloaded.save('perception', 'notes', { body: 'Finished' }, 'thoughts');
  assert.equal(reloaded.draft('perception', 'thoughts'), null);
  assert.equal(reloaded.draft('perception', 'papers').values.title, 'Reading');
});

test('published entries receive local overrides without changing the source', () => {
  const source = [{ id: 'perception', notes: [], papers: [{ title: 'Published paper', url: 'https://example.org/p', comments: [] }] }];
  const storage = memory();
  const book = create(source, storage);
  const paper = book.list('perception', 'papers')[0];
  paper.comments.push({ id: 'c1', body: 'My private comment' });
  book.save('perception', 'papers', paper);
  assert.equal(source[0].papers[0].comments.length, 0);
  assert.equal(create(source, storage).list('perception', 'papers').length, 1);
  assert.equal(create(source, storage).list('perception', 'papers')[0].comments.length, 1);
});

test('removal and undo preserve the full entry', () => {
  const book = create(base, memory());
  const note = book.save('perception', 'notes', { body: 'Keep this' }).entry;
  const removed = book.save('perception', 'notes', { ...note, deleted: true }).entry;
  assert.equal(book.list('perception', 'notes').length, 0);
  book.save('perception', 'notes', { ...removed, deleted: false });
  assert.equal(book.list('perception', 'notes')[0].body, 'Keep this');
});

test('storage failure keeps writing in memory and provides an export', () => {
  const book = create(base, { getItem: () => null, setItem: () => { throw new Error('quota'); } });
  assert.equal(book.save('perception', 'notes', { body: 'Do not lose me' }).persisted, false);
  assert.match(book.error(), /Could not save/);
  assert.equal(book.list('perception', 'notes')[0].body, 'Do not lose me');
  assert.match(book.export(), /Do not lose me/);
});

test('corrupt stored data is retained for recovery and never overwritten', () => {
  const storage = memory();
  storage.setItem(key, '{broken');
  const book = create(base, storage);
  book.save('perception', 'notes', { body: 'Temporary' });
  assert.equal(storage.getItem(key), '{broken');
  assert.equal(book.recovery(), '{broken');
  assert.match(book.error(), /will not be overwritten/);
});

test('backup restores entries and drafts; identical import does not duplicate', () => {
  const original = create(base, memory());
  original.save('planning', 'papers', { title: 'Paper', comments: [{ id: 'c1', body: 'Comment' }] });
  original.setDraft('perception', 'thoughts', { kind: 'note', values: { body: 'Draft' } });
  const restored = create(base, memory());
  assert.equal(restored.import(original.export()).count, 1);
  assert.equal(restored.import(original.export()).count, 0);
  assert.equal(restored.list('planning', 'papers')[0].comments[0].body, 'Comment');
  assert.equal(restored.draft('perception', 'thoughts').values.body, 'Draft');
});

test('import preserves conflicting current writing and rejects invalid input atomically', () => {
  const book = create(base, memory());
  const note = book.save('perception', 'notes', { body: 'Original' }).entry;
  const backup = book.export();
  book.save('perception', 'notes', { ...note, body: 'New version' });
  book.import(backup);
  assert.equal(book.list('perception', 'notes').length, 2);
  assert.equal(book.list('perception', 'notes')[0].body, 'New version');
  const before = book.export();
  assert.throws(() => book.import(JSON.stringify({ version: 1, topics: { perception: { papers: [{ id: 'unsafe', url: 'javascript:alert(1)' }] } } })), /http/);
  assert.throws(() => book.import('{not JSON'));
  assert.equal(book.export(), before);
});

const graph = [
  { id: 'root', title: 'Robot Manipulation', group: 'root', x: 560, y: 355, width: 252, notes: [], papers: [] },
  { id: 'perception', title: 'Perception', parent: 'root', group: 'perception', x: 320, y: 205, width: 222, notes: [], papers: [] }
];

test('custom map topics, positions, drafts and their writing survive reload and backup', () => {
  const storage = memory();
  const book = create(graph, storage);
  const nodes = book.allMap();
  nodes[1].x = 400;
  nodes[1].title = 'Visual perception';
  nodes.push({ id: 'new-topic', title: 'Grasping', parent: 'perception', group: 'perception', x: 800, y: 700, width: 240 });
  book.saveMap(nodes);
  book.save('new-topic', 'notes', { body: 'My grasping idea' });
  book.setDraft('new-topic', 'map', { kind: 'topic', values: { title: 'Grasp planning', parent: 'perception', group: 'motion' } });
  const reloaded = create(graph, storage);
  assert.equal(reloaded.map()[1].x, 400);
  assert.equal(reloaded.map()[1].title, 'Visual perception');
  assert.equal(reloaded.list('new-topic', 'notes')[0].body, 'My grasping idea');
  assert.equal(reloaded.draft('new-topic', 'map').values.title, 'Grasp planning');
  const restored = create(graph, memory());
  restored.import(reloaded.export());
  assert.equal(restored.map().length, 3);
  assert.equal(restored.list('new-topic', 'notes')[0].body, 'My grasping idea');
});

test('archived topics keep notes and can be restored', () => {
  const storage = memory();
  const book = create(graph, storage);
  book.save('perception', 'notes', { body: 'Keep me' });
  book.saveMap(book.allMap().map(node => node.id === 'perception' ? { ...node, deleted: true } : node));
  assert.equal(book.map().length, 1);
  const reloaded = create(graph, storage);
  reloaded.saveMap(reloaded.allMap().map(node => ({ ...node, deleted: false })));
  assert.equal(reloaded.map().length, 2);
  assert.equal(reloaded.list('perception', 'notes')[0].body, 'Keep me');
});

test('map edits reject cycles, missing roots and archived parents without changing state', () => {
  const book = create(graph, memory());
  const nodes = book.allMap();
  nodes.push({ id: 'child', title: 'Child', parent: 'perception', group: 'perception', x: 900, y: 500, width: 240 });
  book.saveMap(nodes);
  const before = book.export();
  assert.throws(() => book.saveMap(nodes.map(node => node.id === 'perception' ? { ...node, parent: 'child' } : node)), /descendant/);
  assert.throws(() => book.saveMap(nodes.slice(1)), /central topic/);
  assert.throws(() => book.saveMap(nodes.map(node => node.id === 'perception' ? { ...node, deleted: true } : node)), /parent topic/);
  assert.equal(book.export(), before);
});

test('a stale tab cannot overwrite writing saved by another tab', () => {
  const storage = memory();
  const first = create(base, storage);
  const second = create(base, storage);
  first.save('perception', 'notes', { body: 'First tab' });
  const result = second.save('planning', 'notes', { body: 'Second tab' });
  assert.equal(result.persisted, false);
  assert.match(second.error(), /another tab/);
  assert.equal(create(base, storage).list('perception', 'notes')[0].body, 'First tab');
  assert.match(second.export(), /Second tab/);
});

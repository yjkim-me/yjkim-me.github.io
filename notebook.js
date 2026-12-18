(() => {
  'use strict';
  let topics = window.NOTEBOOK_DATA;
  if (!Array.isArray(topics) || !topics.length) return;
  let byId = new Map(topics.map(topic => [topic.id, topic]));
  const viewport = document.getElementById('map-viewport');
  const canvas = document.getElementById('map-canvas');
  const sizer = document.getElementById('map-sizer');
  const panel = document.getElementById('note-panel');
  const content = document.getElementById('note-content');
  const workspace = document.querySelector('.notebook-workspace');
  const mapHelp = document.getElementById('map-help');
  const exploreHelp = mapHelp.textContent;
  // Keep saved writing and its editor available for when the notebook has content.
  const notesEnabled = false;
  let browserStorage;
  try { browserStorage = window.localStorage; } catch { /* Local-file access can be restricted. */ }
  const baseTopics = topics;
  const notebook = window.NotebookStorage.create(topics, browserStorage, 'yeonjae-notebook-online-v1');
  const cloud = window.NotebookGitHub.create();
  let remoteSha = null;
  let remoteSnapshot = null;
  let remoteLoaded = false;
  let uploadBusy = false;
  let dirty = false;
  let syncTimer;
  let pendingMemory = null;
  const pendingPrefix = 'yeonjae-notebook-pending-v1-';
  const pendingKey = pendingPrefix + window.NotebookStorage.uid();
  let accessBusy = false;
  let syncFailed = false;
  let lastOwnerView = false;
  const canEdit = () => cloud.signedIn() && remoteLoaded;
  // The token is never passed to the notebook store or backup exporter.
  for (const method of ['save', 'saveMap', 'import', 'setDraft']) {
    const original = notebook[method].bind(notebook);
    notebook[method] = (...args) => {
      if (!canEdit()) throw new Error('Sign in as the owner to edit this notebook.');
      const result = original(...args);
      if (method !== 'setDraft') queueOnlineSave();
      return result;
    };
  }
  topics = notebook.map();
  byId = new Map(topics.map(topic => [topic.id, topic]));
  const thoughtsTab = document.getElementById('thoughts-tab');
  const papersTab = document.getElementById('papers-tab');
  const groups = { root: 'The big picture', perception: 'Perception', motion: 'Motion planning', learning: 'Learning & policies', contact: 'Contact & assembly' };
  const buttons = new Map();
  const edges = new Map();
  let selected = topics[0];
  let view = 'thoughts';
  let scale = 1;
  let manualZoom = false;
  let editingMap = false;
  let mapWidth = 1120;
  let mapHeight = 770;
  let suppressClick = null;

  function element(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function topicFromHash() {
    let id;
    try { id = decodeURIComponent(location.hash.slice(1)); } catch { return topics[0]; }
    return byId.get(id) || topics[0];
  }

  function safeLink(value) {
    if (!value) return null;
    try {
      const url = new URL(value, location.href);
      return ['https:', 'http:'].includes(url.protocol) ? url.href : null;
    } catch { return null; }
  }

  function emptyNote(title, text) {
    const box = element('div', 'empty-note');
    box.append(element('h3', '', title), element('p', '', text));
    return box;
  }

  function action(label, handler, className = '') {
    const button = element('button', 'notebook-action ' + className, label);
    button.type = 'button';
    button.addEventListener('click', handler);
    return button;
  }

  function report(message, undo) {
    const status = document.getElementById('editor-status');
    status.replaceChildren(document.createTextNode(notebook.error() || message));
    status.classList.toggle('storage-error', Boolean(notebook.error()));
    if (undo) status.append(action('Undo', undo));
  }

  function openEditor(kind, entry, paperId) {
    if (!canEdit()) return;
    if (notebook.draft(selected.id, view)) {
      report('Save or discard the open draft before starting another.');
      content.querySelector('form input, form textarea')?.focus();
      return;
    }
    const values = {};
    const fields = kind === 'note' ? ['title', 'body'] : kind === 'paper' ? ['title', 'url', 'year', 'summary'] : ['body'];
    fields.forEach(field => { values[field] = String(entry?.[field] || ''); });
    notebook.setDraft(selected.id, view, { kind, id: entry?.id, paperId, values });
    renderContent();
    content.querySelector('form input, form textarea')?.focus();
    report('Draft kept in this browser. Use Save when ready.');
  }

  function removeEntry(kind, entry, paper) {
    const topic = selected.id;
    let saved;
    if (paper) {
      saved = notebook.save(topic, 'papers', { ...paper, comments: paper.comments.map(comment => comment.id === entry.id ? { ...comment, deleted: true } : comment) });
    } else saved = notebook.save(topic, kind, { ...entry, deleted: true });
    renderContent();
    report('Removed. You can undo this change.', () => {
      if (paper) {
        const current = notebook.list(topic, 'papers').find(item => item.id === saved.entry.id);
        if (current) notebook.save(topic, 'papers', { ...current, comments: current.comments.map(comment => comment.id === entry.id ? { ...comment, deleted: false } : comment) });
      } else notebook.save(topic, kind, { ...saved.entry, deleted: false });
      renderContent();
      report('Restored; syncing online.');
    });
  }

  function renderEditor(draft, host = content) {
    const topicId = selected.id;
    const tab = view;
    const form = element('form', 'notebook-editor');
    const names = { note: 'thought', paper: 'paper', comment: 'comment' };
    form.append(element('h3', '', (draft.id ? 'Edit ' : 'Add ') + names[draft.kind]));
    const inputs = {};
    function field(key, label, { multiline = false, required = false, type = 'text', placeholder = '' } = {}) {
      const wrapper = element('label', 'editor-field', label);
      const input = element(multiline ? 'textarea' : 'input');
      if (!multiline) input.type = type;
      else input.rows = key === 'body' ? 5 : 3;
      input.name = key;
      input.value = draft.values[key] || '';
      input.required = required;
      input.maxLength = multiline ? 100000 : 2000;
      input.placeholder = placeholder;
      wrapper.append(input);
      form.append(wrapper);
      inputs[key] = input;
    }
    if (draft.kind === 'note') {
      field('title', 'Title (optional)');
      field('body', 'Your thought or question', { multiline: true, required: true, placeholder: 'What are you thinking about?' });
    } else if (draft.kind === 'paper') {
      field('title', 'Paper title', { required: true });
      field('url', 'Paper link (optional)', { type: 'url', placeholder: 'https://…' });
      field('year', 'Publication year (optional)');
      inputs.year.pattern = '[0-9]{4}';
      inputs.year.maxLength = 4;
      field('summary', 'Key idea (optional)', { multiline: true });
      if (!draft.id) field('comment', 'Your first comment (optional)', { multiline: true });
    } else field('body', 'Your comment', { multiline: true, required: true, placeholder: 'A takeaway, a question, or an idea to try…' });
    const error = element('p', 'editor-error');
    error.setAttribute('role', 'alert');
    const controls = element('div', 'entry-actions');
    const save = element('button', 'notebook-action primary', 'Save ' + names[draft.kind]);
    save.type = 'submit';
    controls.append(save, action('Discard draft', () => {
      const old = notebook.draft(topicId, tab);
      notebook.setDraft(topicId, tab, null);
      renderContent();
      report('Draft discarded.', () => {
        if (notebook.draft(topicId, tab)) { report('Save or discard the current draft before restoring this one.'); return; }
        notebook.setDraft(topicId, tab, old);
        renderContent();
        report('Draft restored.');
      });
    }));
    form.append(error, controls);
    form.addEventListener('input', () => {
      Object.entries(inputs).forEach(([key, input]) => { draft.values[key] = input.value; });
      notebook.setDraft(topicId, tab, draft);
      report('Draft kept in this browser.');
      error.textContent = '';
    });
    form.addEventListener('submit', event => {
      event.preventDefault();
      const values = Object.fromEntries(Object.entries(inputs).map(([key, input]) => [key, input.value.trim()]));
      if ((draft.kind === 'paper' && !values.title) || (draft.kind !== 'paper' && !values.body)) { error.textContent = 'Please add some text before saving.'; return; }
      if (values.url && (!/^https?:\/\//i.test(values.url) || !safeLink(values.url))) { error.textContent = 'Use a full http:// or https:// paper link.'; return; }
      try {
        if (draft.kind === 'note') {
          const existing = notebook.list(topicId, 'notes').find(note => note.id === draft.id);
          notebook.save(topicId, 'notes', { ...existing, ...values, id: draft.id, date: new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date()) }, tab);
        } else if (draft.kind === 'paper') {
          const existing = notebook.list(topicId, 'papers').find(paper => paper.id === draft.id);
          const comments = existing?.comments || [];
          if (values.comment) comments.push({ id: window.NotebookStorage.uid(), body: values.comment, createdAt: new Date().toISOString() });
          notebook.save(topicId, 'papers', { ...existing, ...values, id: draft.id, comments }, tab);
        } else {
          const paper = notebook.list(topicId, 'papers').find(paper => paper.id === draft.paperId);
          if (!paper) { error.textContent = 'This paper is no longer available. Your draft has been kept.'; return; }
          const comments = paper.comments || [];
          const existing = comments.find(comment => comment.id === draft.id);
          const comment = { ...existing, id: draft.id || window.NotebookStorage.uid(), body: values.body, createdAt: existing?.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString(), deleted: false };
          const index = comments.findIndex(item => item.id === comment.id);
          if (index < 0) comments.push(comment); else comments[index] = comment;
          notebook.save(topicId, 'papers', { ...paper, comments }, tab);
        }
        renderContent();
        report('Saved changes queued for online publication.');
      } catch (reason) { error.textContent = reason.message; }
    });
    host.append(form);
  }

  function renderThoughts() {
    const notes = notebook.list(selected.id, 'notes');
    const draft = canEdit() ? notebook.draft(selected.id, view) : null;
    if (draft) renderEditor(draft);
    else if (canEdit()) content.append(action('Add thought', () => openEditor('note'), 'primary add-entry'));
    notes.forEach(note => {
      const article = element('article', 'note-entry');
      article.append(element('h3', '', note.title || 'Untitled note'));
      if (note.date) {
        const time = element('time', '', note.date);
        time.dateTime = note.date;
        article.append(time);
      }
      article.append(element('p', '', note.body || ''));
      const controls = element('div', 'entry-actions');
      controls.append(action('Edit thought', () => openEditor('note', note)), action('Remove thought', () => removeEntry('notes', note)));
      if (canEdit()) article.append(controls);
      content.append(article);
    });
    if (selected.questions?.length) {
      content.append(element('h3', '', 'Questions to explore'), element('p', 'starter-label', 'Starter prompts · a place to begin'));
      const list = element('ul', 'question-list');
      selected.questions.forEach(question => list.append(element('li', '', question)));
      content.append(list);
    }
    if (!notes.length && !draft) content.append(emptyNote('Room for a thought', canEdit() ? 'Add an observation, an idea, or a question. Saving publishes it to the notebook.' : 'Notes will appear here as this topic develops.'));
  }

  function renderPapers() {
    const papers = notebook.list(selected.id, 'papers');
    const draft = canEdit() ? notebook.draft(selected.id, view) : null;
    if (draft && draft.kind === 'paper') renderEditor(draft);
    else if (!draft && canEdit()) content.append(action('Add paper', () => openEditor('paper'), 'primary add-entry'));
    papers.forEach(paper => {
      const article = element('article', 'note-entry');
      const heading = element('h3');
      const url = safeLink(paper.url);
      if (url) {
        const link = element('a', '', paper.title || 'Untitled paper');
        link.href = url;
        heading.append(link);
      } else heading.textContent = paper.title || 'Untitled paper';
      article.append(heading);
      if (paper.year) article.append(element('span', 'paper-year', String(paper.year)));
      [['summary', 'Key idea'], ['takeaway', 'My takeaway'], ['questions', 'Open questions']].forEach(([key, label]) => {
        if (!paper[key]) return;
        const paragraph = element('p', 'paper-field');
        paragraph.append(element('strong', '', label), document.createTextNode(paper[key]));
        article.append(paragraph);
      });
      const controls = element('div', 'entry-actions');
      controls.append(action('Edit paper', () => openEditor('paper', paper)), action('Remove paper', () => removeEntry('papers', paper)));
      if (canEdit()) article.append(controls);
      const thread = element('section', 'paper-comments');
      thread.setAttribute('aria-label', 'Comments on ' + paper.title);
      thread.append(element('h4', '', 'My comments'));
      const comments = (paper.comments || []).filter(comment => !comment.deleted);
      comments.forEach(comment => {
        const item = element('div', 'paper-comment');
        if (comment.createdAt) {
          const time = element('time', '', new Date(comment.createdAt).toLocaleDateString());
          time.dateTime = comment.createdAt;
          item.append(time);
        }
        item.append(element('p', '', comment.body));
        const actions = element('div', 'entry-actions');
        actions.append(action('Edit comment', () => openEditor('comment', comment, paper.id)), action('Remove comment', () => removeEntry('papers', comment, paper)));
        if (canEdit()) item.append(actions);
        thread.append(item);
      });
      if (!comments.length) thread.append(element('p', 'comment-empty', 'What stands out? Leave a takeaway or a question.'));
      if (draft?.kind === 'comment' && draft.paperId === paper.id) renderEditor(draft, thread);
      else if (canEdit()) thread.append(action('Add comment', () => openEditor('comment', null, paper.id)));
      article.append(thread);
      content.append(article);
    });
    if (!papers.length && !draft) content.append(emptyNote('The reading list starts here', canEdit() ? 'Add a paper and collect your comments beneath it.' : 'No paper notes have been published for this topic yet.'));
    if (draft?.kind === 'comment' && !papers.some(paper => paper.id === draft.paperId)) {
      content.append(element('p', '', 'The paper for this draft was removed. Restore the paper to save the comment.'));
      renderEditor(draft);
    }
  }

  function renderContent() {
    document.getElementById('edit-map').hidden = !canEdit();
    panel.hidden = !editingMap && !notesEnabled;
    workspace.classList.toggle('map-only', panel.hidden);
    if (panel.hidden) {
      content.replaceChildren();
      return;
    }
    panel.dataset.group = selected.group;
    document.getElementById('note-category').textContent = groups[selected.group] || 'Research notes';
    document.getElementById('note-title').textContent = selected.title;
    document.getElementById('note-intro').textContent = selected.intro || '';
    document.querySelector('.note-related').hidden = editingMap;
    document.querySelector('.note-tabs').hidden = editingMap;
    if (editingMap) { content.replaceChildren(); renderMapEditor(); return; }
    renderRelatedTopics();
    thoughtsTab.setAttribute('aria-pressed', String(view === 'thoughts'));
    papersTab.setAttribute('aria-pressed', String(view === 'papers'));
    content.replaceChildren();
    document.getElementById('paper-count').textContent = notebook.list(selected.id, 'papers').length;
    if (view === 'thoughts') renderThoughts();
    else renderPapers();
  }

  function centerTopic(topic) {
    viewport.scrollLeft = topic.x * scale - viewport.clientWidth / 2;
    viewport.scrollTop = topic.y * scale - viewport.clientHeight / 2;
  }

  function refreshMap(id = selected.id) {
    topics = notebook.map();
    byId = new Map(topics.map(topic => [topic.id, topic]));
    selected = byId.get(id) || topics[0];
    drawMap();
    selectTopic(selected.id, { navigate: true });
  }

  function persistPositions() {
    const positions = new Map(topics.map(topic => [topic.id, { x: topic.x, y: topic.y }]));
    notebook.saveMap(notebook.allMap().map(topic => ({ ...topic, ...positions.get(topic.id) })));
    report('Topic position queued for online publication.');
  }

  function isDescendant(id, ancestor) {
    let node = byId.get(id);
    while (node?.parent) {
      if (node.parent === ancestor) return true;
      node = byId.get(node.parent);
    }
    return false;
  }

  function addChild() {
    const parent = selected;
    let position;
    for (const radius of [220, 370, 540, 750, 1000]) {
      for (let step = 0; step < 16; step++) {
        const angle = Math.atan2(parent.y - topics[0].y, parent.x - topics[0].x) + step * Math.PI / 8;
        const candidate = { x: Math.round(parent.x + Math.cos(angle) * radius), y: Math.round(parent.y + Math.sin(angle) * radius) };
        if (candidate.x < 140 || candidate.y < 85) continue;
        if (topics.every(topic => Math.abs(topic.x - candidate.x) > (topic.width + 240) / 2 + 30 || Math.abs(topic.y - candidate.y) > 145)) { position = candidate; break; }
      }
      if (position) break;
    }
    position ||= { x: Math.min(9600, mapWidth + 150), y: parent.y };
    const topic = { id: window.NotebookStorage.uid(), title: 'New topic', subtitle: '', intro: '', parent: parent.id, group: parent.group === 'root' ? 'perception' : parent.group, ...position, width: 240, rotation: 0, questions: [], related: [] };
    try {
      notebook.saveMap([...notebook.allMap(), topic]);
      refreshMap(topic.id);
      selectTopic(topic.id, { navigate: true, center: true });
      const input = content.querySelector('input[name="title"]');
      input?.focus(); input?.select();
      report('Topic added. Give it a name and save, or drag it into place.');
    } catch (error) { report(error.message); }
  }

  function renderMapEditor() {
    const topic = selected;
    const draft = notebook.draft(topic.id, 'map');
    const values = { ...topic, ...draft?.values };
    const form = element('form', 'notebook-editor topic-editor');
    form.append(element('h3', '', 'Edit topic'), element('p', 'map-edit-instructions', 'Drag a node to move it. Use arrow keys for small adjustments.'));
    const inputs = {};
    function field(key, label, tag = 'input') {
      const wrapper = element('label', 'editor-field', label);
      const input = element(tag);
      input.name = key;
      input.setAttribute('aria-label', label);
      if (tag === 'input') input.type = 'text';
      if (tag === 'textarea') input.rows = 3;
      input.value = values[key] || '';
      wrapper.append(input); form.append(wrapper); inputs[key] = input;
      return input;
    }
    const title = field('title', 'Topic name'); title.required = true; title.maxLength = 100;
    field('subtitle', 'Short label (optional)').maxLength = 150;
    field('intro', 'Topic description (optional)', 'textarea').maxLength = 10000;
    if (topic.parent) {
      const parent = field('parent', 'Connect to', 'select');
      topics.filter(candidate => candidate.id !== topic.id && !isDescendant(candidate.id, topic.id)).forEach(candidate => {
        const option = element('option', '', candidate.title); option.value = candidate.id; parent.append(option);
      });
      parent.value = values.parent;
      const color = field('group', 'Branch color', 'select');
      [['perception', 'Green'], ['motion', 'Blue'], ['learning', 'Purple'], ['contact', 'Orange']].forEach(([value, label]) => {
        const option = element('option', '', label); option.value = value; color.append(option);
      });
      color.value = values.group === 'root' ? 'perception' : values.group;
    }
    const error = element('p', 'editor-error'); error.setAttribute('role', 'alert');
    const controls = element('div', 'entry-actions');
    const save = element('button', 'notebook-action primary', 'Save topic'); save.type = 'submit';
    controls.append(save, action('Add child topic', addChild), action('Discard changes', () => {
      notebook.setDraft(topic.id, 'map', null);
      renderContent();
      report('Topic fields restored to the saved version.');
    }));
    if (topic.parent) {
      const archive = action('Archive topic', () => {
        notebook.saveMap(notebook.allMap().map(node => node.id === topic.id ? { ...node, deleted: true } : node));
        refreshMap(topic.parent);
        report('Topic archived. Its notes are kept; restore it below.');
      });
      if (topics.some(node => node.parent === topic.id)) {
        archive.disabled = true;
        archive.title = 'Move or archive child topics first.';
      }
      controls.append(archive);
      if (archive.disabled) form.append(element('p', 'map-edit-instructions', 'To archive this topic, move or archive its children first.'));
    }
    form.append(error, controls);
    function keepDraft() {
      const values = Object.fromEntries(Object.entries(inputs).map(([key, input]) => [key, input.value]));
      notebook.setDraft(topic.id, 'map', { kind: 'topic', values });
      report('Topic draft kept. Use Save topic to update the map.');
      error.textContent = '';
    }
    form.addEventListener('input', keepDraft);
    form.addEventListener('change', keepDraft);
    form.addEventListener('submit', event => {
      event.preventDefault();
      const values = Object.fromEntries(Object.entries(inputs).map(([key, input]) => [key, input.value.trim()]));
      if (!values.title) { error.textContent = 'Please give the topic a name.'; return; }
      try {
        notebook.saveMap(notebook.allMap().map(node => node.id === topic.id ? { ...node, ...values } : node), topic.id);
        refreshMap(topic.id);
        report('Topic changes queued for online publication.');
      } catch (reason) { error.textContent = reason.message; }
    });
    content.append(form);
    const archived = notebook.allMap().filter(node => node.deleted);
    if (archived.length) {
      const details = element('details', 'archived-topics');
      details.append(element('summary', '', 'Archived topics (' + archived.length + ')'));
      archived.forEach(node => details.append(action('Restore ' + node.title, () => {
        const all = notebook.allMap();
        const restore = new Set([node.id]);
        let parent = node.parent;
        while (parent) { restore.add(parent); parent = all.find(item => item.id === parent)?.parent; }
        notebook.saveMap(all.map(item => restore.has(item.id) ? { ...item, deleted: false } : item));
        refreshMap(node.id); centerTopic(selected);
        report('Topic and its notes restored.');
      })));
      content.append(details);
    }
  }

  function renderRelatedTopics() {
    const related = document.getElementById('related-topics');
    related.replaceChildren();
    const connections = new Set([...(selected.related || []), selected.parent, ...topics.filter(topic => topic.parent === selected.id).map(topic => topic.id)]);
    [...connections].filter(id => id && byId.has(id)).forEach(id => {
      const button = element('button', '', byId.get(id).title);
      button.type = 'button';
      button.addEventListener('click', () => selectTopic(id, { navigate: true, focus: true, center: true }));
      related.append(button);
    });
  }

  function selectTopic(id, { navigate = false, focus = false, center = false } = {}) {
    selected = byId.get(id) || topics[0];
    buttons.forEach((button, key) => button.setAttribute('aria-pressed', String(key === selected.id)));
    edges.forEach((edge, key) => edge.classList.toggle('is-active', key === selected.id || byId.get(key).parent === selected.id));
    renderContent();
    if (navigate && location.hash !== '#' + selected.id) {
      // Hash navigation keeps topic links shareable without scrolling to a node.
      try { history.pushState(null, '', '#' + selected.id); } catch { /* Local-file previews may restrict history. */ }
    }
    if (center) centerTopic(selected);
    if (focus && !panel.hidden) {
      document.getElementById('note-title').focus({ preventScroll: true });
      if (window.matchMedia('(max-width: 1050px)').matches) panel.scrollIntoView({ behavior: 'instant', block: 'start' });
    }
  }

  function drawMap() {
    document.getElementById('map-nodes').replaceChildren();
    buttons.clear();
    topics.forEach(topic => {
    const branch = topic.parent === 'robot-manipulation';
    const kind = !topic.parent ? 'is-root' : branch ? 'is-branch' : 'is-leaf';
    const button = element('button', `map-node ${kind}`);
    button.type = 'button';
    button.dataset.group = topic.group;
    button.dataset.topic = topic.id;
    button.style.left = topic.x + 'px';
    button.style.top = topic.y + 'px';
    button.style.width = topic.width + 'px';
    button.style.setProperty('--rotation', (topic.rotation || 0) + 'deg');
    button.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-label', topic.title);
    button.append(element('span', 'node-title', topic.title), element('span', 'node-subtitle', topic.subtitle));
    button.addEventListener('click', () => {
      if (suppressClick === topic.id) { suppressClick = null; return; }
      selectTopic(topic.id, { navigate: true, focus: notesEnabled && !editingMap });
    });
    button.addEventListener('keydown', event => {
      if (!editingMap || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      const step = event.shiftKey ? 30 : 10;
      const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
      const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
      topic.x = Math.max(topic.width / 2 + 16, Math.min(9600, topic.x + dx));
      topic.y = Math.max(75, Math.min(9600, topic.y + dy));
      button.style.left = topic.x + 'px'; button.style.top = topic.y + 'px';
      drawEdges(); resizeCanvas(); persistPositions();
    });
    document.getElementById('map-nodes').append(button);
    buttons.set(topic.id, button);
    });
    resizeCanvas();
    drawEdges();
  }

  function drawEdges() {
    document.querySelectorAll('.map-edge').forEach(edge => edge.remove());
    edges.clear();
  // Curves stop at each node's edge. Their slight asymmetry keeps the map hand-drawn.
  topics.filter(topic => topic.parent).forEach(topic => {
    const parent = byId.get(topic.parent);
    if (!parent) return;
    const parentButton = buttons.get(parent.id);
    const childButton = buttons.get(topic.id);
    const dx = topic.x - parent.x;
    const dy = topic.y - parent.y;
    const distance = Math.max(1, Math.hypot(dx, dy));
    const ux = dx / distance;
    const uy = dy / distance;
    function edgeRadius(button, node) {
      const rx = node.width / 2 + 7;
      const ry = button.offsetHeight / 2 + 9;
      // Ellipse for circled nodes; rectangle for uncircled labels.
      if (button.classList.contains('is-leaf')) return Math.min(rx / Math.abs(ux || .001), ry / Math.abs(uy || .001));
      return 1 / Math.sqrt((ux / rx) ** 2 + (uy / ry) ** 2);
    }
    const startRadius = Math.min(distance * .4, edgeRadius(parentButton, parent));
    const endRadius = Math.min(distance * .4, edgeRadius(childButton, topic));
    const sx = parent.x + ux * startRadius;
    const sy = parent.y + uy * startRadius;
    const ex = topic.x - ux * endRadius;
    const ey = topic.y - uy * endRadius;
    const bend = topic.parent === 'robot-manipulation' ? 25 : 15;
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', `M ${sx} ${sy} C ${sx + (ex - sx) * .4 - uy * bend} ${sy + (ey - sy) * .15 + ux * bend}, ${sx + (ex - sx) * .65 - uy * bend} ${sy + (ey - sy) * .85 + ux * bend}, ${ex} ${ey}`);
    path.setAttribute('class', 'map-edge' + (topic.id === selected.id || topic.parent === selected.id ? ' is-active' : ''));
    path.setAttribute('marker-end', 'url(#map-arrow)');
    path.dataset.group = topic.group;
    document.getElementById('map-connections').append(path);
    edges.set(topic.id, path);
  });
  }

  function resizeCanvas() {
    mapWidth = Math.max(1120, ...topics.map(topic => topic.x + topic.width / 2 + 50));
    mapHeight = Math.max(770, ...topics.map(topic => topic.y + 120));
    canvas.style.width = mapWidth + 'px'; canvas.style.height = mapHeight + 'px';
    document.getElementById('map-connections').setAttribute('viewBox', `0 0 ${mapWidth} ${mapHeight}`);
    sizer.style.width = mapWidth * scale + 'px'; sizer.style.height = mapHeight * scale + 'px';
    const root = topics[0];
    const gripper = document.querySelector('.gripper-doodle');
    gripper.style.left = root.x - 30 + 'px'; gripper.style.top = root.y - 136 + 'px';
  }

  function setScale(next, reset = false) {
    const middleX = (viewport.scrollLeft + viewport.clientWidth / 2) / scale;
    const middleY = (viewport.scrollTop + viewport.clientHeight / 2) / scale;
    scale = Math.min(1.5, Math.max(.72, next));
    canvas.style.transform = `scale(${scale})`;
    sizer.style.width = mapWidth * scale + 'px';
    sizer.style.height = mapHeight * scale + 'px';
    document.getElementById('zoom-value').textContent = Math.round(scale * 100) + '%';
    document.getElementById('zoom-out').disabled = scale <= .72;
    document.getElementById('zoom-in').disabled = scale >= 1.5;
    if (reset) centerTopic(topics[0]);
    else {
      viewport.scrollLeft = middleX * scale - viewport.clientWidth / 2;
      viewport.scrollTop = middleY * scale - viewport.clientHeight / 2;
    }
  }
  function fitMap() {
    manualZoom = false;
    setScale(Math.min(1, viewport.clientWidth / mapWidth, viewport.clientHeight / mapHeight), true);
  }
  document.getElementById('zoom-in').addEventListener('click', () => { manualZoom = true; setScale(scale + .15); });
  document.getElementById('zoom-out').addEventListener('click', () => { manualZoom = true; setScale(scale - .15); });
  document.getElementById('zoom-fit').addEventListener('click', fitMap);
  document.getElementById('edit-map').addEventListener('click', () => {
    if (!canEdit()) return;
    editingMap = !editingMap;
    document.querySelector('.map-paper').classList.toggle('is-editing', editingMap);
    const button = document.getElementById('edit-map');
    button.textContent = editingMap ? 'Done editing' : 'Edit map';
    button.setAttribute('aria-pressed', String(editingMap));
    mapHelp.textContent = editingMap ? 'Drag nodes to move. Select a topic to edit its details.' : exploreHelp;
    renderContent();
  });
  thoughtsTab.addEventListener('click', () => { view = 'thoughts'; renderContent(); });
  papersTab.addEventListener('click', () => { view = 'papers'; renderContent(); });
  document.getElementById('back-to-map').addEventListener('click', () => {
    centerTopic(selected);
    viewport.scrollIntoView({ behavior: 'instant', block: 'center' });
    buttons.get(selected.id).focus({ preventScroll: true });
  });
  window.addEventListener('hashchange', () => selectTopic(topicFromHash().id, { center: true }));
  window.addEventListener('popstate', () => selectTopic(topicFromHash().id, { center: true }));
  new ResizeObserver(() => { if (!manualZoom) { fitMap(); centerTopic(selected); } }).observe(viewport);

  // Mouse dragging supplements native scroll and touch panning; controls remain clickable.
  let drag = null;
  let nodeDrag = null;
  viewport.addEventListener('pointerdown', event => {
    const nodeButton = event.target.closest('.map-node');
    if (editingMap && nodeButton && event.button === 0) {
      const topic = byId.get(nodeButton.dataset.topic);
      selectTopic(topic.id);
      suppressClick = null;
      nodeDrag = { topic, x: event.clientX, y: event.clientY, startX: topic.x, startY: topic.y, left: viewport.scrollLeft, top: viewport.scrollTop, moved: false };
      viewport.setPointerCapture(event.pointerId);
      event.preventDefault();
      return;
    }
    if (event.pointerType !== 'mouse' || event.button !== 0 || event.target.closest('button')) return;
    drag = { x: event.clientX, y: event.clientY, left: viewport.scrollLeft, top: viewport.scrollTop };
    viewport.setPointerCapture(event.pointerId);
    viewport.classList.add('is-panning');
    event.preventDefault();
  });
  viewport.addEventListener('pointermove', event => {
    if (nodeDrag) {
      const { topic, x, y, startX, startY, left, top } = nodeDrag;
      const dx = event.clientX - x + viewport.scrollLeft - left;
      const dy = event.clientY - y + viewport.scrollTop - top;
      if (Math.abs(dx) + Math.abs(dy) > 4) nodeDrag.moved = true;
      if (!nodeDrag.moved) return;
      topic.x = Math.max(topic.width / 2 + 16, Math.min(9600, startX + dx / scale));
      topic.y = Math.max(75, Math.min(9600, startY + dy / scale));
      const button = buttons.get(topic.id);
      button.style.left = topic.x + 'px'; button.style.top = topic.y + 'px';
      resizeCanvas(); drawEdges();
      return;
    }
    if (!drag) return;
    viewport.scrollLeft = drag.left - (event.clientX - drag.x);
    viewport.scrollTop = drag.top - (event.clientY - drag.y);
  });
  function stopDrag(event) {
    if (nodeDrag) {
      if (event.type === 'pointercancel') {
        nodeDrag.topic.x = nodeDrag.startX; nodeDrag.topic.y = nodeDrag.startY;
        const button = buttons.get(nodeDrag.topic.id);
        button.style.left = nodeDrag.startX + 'px'; button.style.top = nodeDrag.startY + 'px';
        resizeCanvas(); drawEdges();
      } else if (nodeDrag.moved) {
        suppressClick = nodeDrag.topic.id;
        persistPositions();
        setTimeout(() => { suppressClick = null; }, 0);
      }
      nodeDrag = null;
    }
    drag = null; viewport.classList.remove('is-panning');
  }
  viewport.addEventListener('pointerup', stopDrag);
  viewport.addEventListener('pointercancel', stopDrag);
  viewport.addEventListener('lostpointercapture', stopDrag);
  function download(text, filename) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const link = element('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function cloudStatus(message, failed = false) {
    const status = document.getElementById('cloud-status');
    status.textContent = message;
    status.classList.toggle('storage-error', failed);
  }
  function publicState() { return window.NotebookGitHub.publicSnapshot(notebook.snapshot()); }
  function pendingCopies() {
    const copies = new Map();
    try {
      for (let i = 0; i < (browserStorage?.length || 0); i++) {
        const key = browserStorage.key(i);
        if (!key?.startsWith(pendingPrefix)) continue;
        try {
          const value = JSON.parse(browserStorage.getItem(key));
          notebook.validate(value.snapshot);
          copies.set(key, { ...value, key });
        } catch { /* Leave unreadable recovery data untouched. */ }
      }
    } catch { /* Memory still retains this page's edits. */ }
    if (pendingMemory) copies.set(pendingKey, { ...pendingMemory, key: pendingKey });
    return [...copies.values()].sort((a, b) => a.savedAt.localeCompare(b.savedAt));
  }
  function keepPending() {
    pendingMemory = { snapshot: notebook.snapshot(), baseSha: remoteSha, savedAt: new Date().toISOString() };
    try { browserStorage?.setItem(pendingKey, JSON.stringify(pendingMemory)); } catch { /* Export remains available. */ }
  }
  function clearPending(key = pendingKey) {
    if (key === pendingKey) pendingMemory = null;
    try { browserStorage?.removeItem(key); } catch { /* A redundant recovery copy is safe. */ }
  }
  function hasLegacyNotebook() {
    try {
      const value = JSON.parse(browserStorage?.getItem(window.NotebookStorage.key) || 'null');
      return Boolean(value && (value.map || Object.keys(value.topics || {}).length || Object.keys(value.drafts || {}).length));
    } catch { return false; }
  }
  function updateAccess() {
    const owner = canEdit();
    document.getElementById('access-label').hidden = !owner;
    document.getElementById('access-label').textContent = 'Owner editing · saved changes are public';
    document.getElementById('owner-signin').hidden = cloud.signedIn();
    document.getElementById('owner-signout').hidden = !cloud.signedIn();
    document.getElementById('owner-signout').disabled = uploadBusy || accessBusy;
    document.getElementById('owner-signin').disabled = accessBusy;
    document.getElementById('reload-online').disabled = uploadBusy || accessBusy;
    document.getElementById('retry-sync').hidden = !owner || !dirty || !syncFailed;
    document.getElementById('retry-sync').disabled = uploadBusy;
    document.getElementById('owner-storage').hidden = !owner;
    document.getElementById('import-local').hidden = !owner || !hasLegacyNotebook();
    document.getElementById('export-local').hidden = owner || !hasLegacyNotebook();
    document.getElementById('local-migration').hidden = owner || !hasLegacyNotebook();
    const recover = document.getElementById('recover-pending');
    recover.hidden = !owner || !pendingCopies().length || dirty;
    document.getElementById('export-unsynced').hidden = !dirty && !pendingCopies().length;
    if (!owner && editingMap) {
      editingMap = false;
      document.querySelector('.map-paper').classList.remove('is-editing');
      document.getElementById('edit-map').textContent = 'Edit map';
      document.getElementById('edit-map').setAttribute('aria-pressed', 'false');
      mapHelp.textContent = exploreHelp;
    }
    if (lastOwnerView !== owner) renderContent();
    lastOwnerView = owner;
  }
  function queueOnlineSave() {
    dirty = true;
    keepPending();
    clearTimeout(syncTimer);
    if (!syncFailed) {
      cloudStatus('Saving online… Keep this page open until saved.');
      syncTimer = setTimeout(flushOnlineSave, 650);
    }
    // Do not rerender the editor here: its submit handler is still running.
  }
  async function flushOnlineSave() {
    if (uploadBusy || accessBusy || !canEdit() || !dirty) return;
    uploadBusy = true;
    syncFailed = false;
    updateAccess();
    cloudStatus('Saving online…');
    const snapshot = publicState();
    try {
      const result = await cloud.save(snapshot, remoteSha);
      remoteSha = result.sha;
      remoteSnapshot = snapshot;
      dirty = JSON.stringify(publicState()) !== JSON.stringify(snapshot);
      if (dirty) keepPending();
      else clearPending();
      cloudStatus(dirty ? 'Saving your next change…' : 'Saved online · available on all your computers.');
    } catch (error) {
      syncFailed = true;
      keepPending();
      cloudStatus(error.message + (error.code === 409 ? ' Export a backup or load latest, then recover your unsynced edits.' : ' Your edits are still here; export a backup or retry.'), true);
      if (error.code === 401 || error.code === 'owner') cloud.signOut();
    } finally {
      uploadBusy = false;
      updateAccess();
      if (dirty && !syncFailed && canEdit()) syncTimer = setTimeout(flushOnlineSave, 100);
    }
  }
  async function loadOnline(initial = false) {
    if (uploadBusy) return;
    clearTimeout(syncTimer);
    if (dirty) keepPending();
    accessBusy = true;
    remoteLoaded = false;
    updateAccess();
    workspace.inert = true;
    cloudStatus('Loading the online notebook…');
    try {
      const result = await cloud.read();
      const snapshot = notebook.validate(window.NotebookGitHub.publicSnapshot(result.snapshot));
      notebook.replaceSaved(snapshot);
      remoteSha = result.sha;
      remoteSnapshot = snapshot;
      remoteLoaded = true;
      dirty = false;
      syncFailed = false;
      // A timed-out write may actually have succeeded. Recognize it without overwriting.
      for (const copy of pendingCopies()) {
        if (JSON.stringify(window.NotebookGitHub.publicSnapshot(notebook.validate(copy.snapshot))) === JSON.stringify(window.NotebookGitHub.publicSnapshot(snapshot))) clearPending(copy.key);
      }
      cloudStatus(cloud.signedIn() ? (pendingCopies().length ? 'Latest version loaded. Unsynced edits are available under Recover unsynced edits.' : 'Connected to GitHub · changes publish when you save.') : '');
    } catch (error) {
      if (error.code === 401) cloud.signOut();
      if (initial) {
        try {
          const response = await fetch('notebook-published.json', { cache: 'no-store', credentials: 'omit' });
          if (!response.ok) throw new Error('No bundled copy');
          notebook.replaceSaved(window.NotebookGitHub.publicSnapshot(await response.json()));
        } catch { notebook.replaceSaved({ version: 1, topics: {}, map: null, drafts: {} }); }
      }
      cloudStatus('Live version unavailable. Showing a read-only copy. ' + error.message, true);
    } finally {
      accessBusy = false;
      workspace.inert = false;
      workspace.hidden = false;
      refreshMap();
      fitMap();
      centerTopic(selected);
      updateAccess();
    }
  }
  function initializeOnline() {
    const form = document.getElementById('owner-form');
    const input = document.getElementById('owner-token');
    const error = document.getElementById('signin-error');
    document.getElementById('owner-signin').addEventListener('click', () => {
      form.hidden = false; error.textContent = ''; input.focus();
    });
    document.getElementById('cancel-signin').addEventListener('click', () => { input.value = ''; form.hidden = true; });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (accessBusy || uploadBusy) return;
      if (location.origin !== 'https://yjkim-me.github.io' && !['127.0.0.1', 'localhost'].includes(location.hostname)) {
        input.value = ''; error.textContent = 'Open https://yjkim-me.github.io/notebook.html to sign in securely.'; return;
      }
      const credential = input.value;
      input.value = '';
      error.textContent = '';
      accessBusy = true;
      form.querySelector('button[type="submit"]').disabled = true;
      updateAccess();
      try {
        await cloud.signIn(credential);
        form.hidden = true;
        await loadOnline();
      } catch (failure) { error.textContent = failure.message; }
      finally { accessBusy = false; form.querySelector('button[type="submit"]').disabled = false; updateAccess(); }
    });
    document.getElementById('owner-signout').addEventListener('click', () => {
      if (uploadBusy || accessBusy) return;
      clearTimeout(syncTimer);
      if (dirty) keepPending();
      cloud.signOut();
      dirty = false;
      if (remoteSnapshot) notebook.replaceSaved(remoteSnapshot);
      refreshMap(); updateAccess();
      cloudStatus('Signed out. Your token has been cleared.');
    });
    document.getElementById('retry-sync').addEventListener('click', flushOnlineSave);
    document.getElementById('export-local').addEventListener('click', () => {
      try {
        const raw = browserStorage?.getItem(window.NotebookStorage.key);
        if (raw) download(raw, 'notebook-local-backup.json');
      } catch { cloudStatus('Could not read the earlier local notebook.', true); }
    });
    document.getElementById('export-unsynced').addEventListener('click', () => {
      const copy = pendingCopies()[0];
      if (copy) download(JSON.stringify(copy.snapshot, null, 2), 'notebook-unsynced-' + Date.now() + '.json');
    });
    document.getElementById('reload-online').addEventListener('click', () => loadOnline());
    document.getElementById('recover-pending').addEventListener('click', () => {
      if (!canEdit() || dirty) return;
      const copy = pendingCopies()[0];
      if (!copy) return;
      try {
        if (copy.baseSha === remoteSha) {
          notebook.replaceSaved(copy.snapshot, false);
          // Restore local drafts too; the network serializer always excludes them.
          notebook.import(JSON.stringify(copy.snapshot));
        } else notebook.import(JSON.stringify(copy.snapshot));
        // Import creates a new durable pending copy before removing the old one.
        if (copy.key !== pendingKey) clearPending(copy.key);
        refreshMap(); updateAccess();
        report(copy.baseSha === remoteSha ? 'Recovered edits; syncing online.' : 'Recovered writing as needed without replacing newer entries. Existing map settings were kept; compare your backup to restore positions.');
      } catch (failure) { report('Recovery failed: ' + failure.message); }
    });
    document.getElementById('import-local').addEventListener('click', () => {
      if (!canEdit()) return;
      try {
        const raw = browserStorage?.getItem(window.NotebookStorage.key);
        if (!raw) return;
        const result = notebook.import(raw);
        refreshMap(); report('Local notebook imported; ' + result.count + ' entries added. Saved writing is syncing online; unfinished drafts stay local.');
      } catch (failure) { report('Local import failed: ' + failure.message); }
    });
    window.addEventListener('beforeunload', event => {
      if (dirty || uploadBusy) { event.preventDefault(); event.returnValue = ''; }
    });
    // Never show cached, unsynced owner edits in the public reading view.
    workspace.hidden = true;
    loadOnline(true);
  }
  document.getElementById('export-notebook').addEventListener('click', () => {
    download(notebook.export(), 'research-notebook-' + new Date().toISOString().slice(0, 10) + '.json');
    report('Backup download prepared, including drafts.');
  });
  const importInput = document.getElementById('import-notebook-file');
  document.getElementById('import-notebook').addEventListener('click', () => importInput.click());
  importInput.addEventListener('change', async () => {
    const file = importInput.files[0];
    if (!file) return;
    try {
      if (file.size > 5000000) throw new Error('Choose a notebook backup smaller than 5 MB.');
      const result = notebook.import(await file.text());
      refreshMap();
      report('Backup imported. ' + result.count + ' entries added. Existing writing was kept.');
    } catch (error) { report('Import failed: ' + error.message); }
    finally { importInput.value = ''; }
  });
  if (notebook.recovery()) document.getElementById('notebook-backups').append(action('Export recovery copy', () => download(notebook.recovery(), 'notebook-recovery.json')));
  drawMap();
  fitMap();
  selectTopic(topicFromHash().id, { center: true });
  report('');
  initializeOnline();
})();

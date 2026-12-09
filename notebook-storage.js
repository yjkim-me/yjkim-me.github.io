/* Validated notebook state, local drafts and backups. Network writes live in notebook-github.js. */
(() => {
  'use strict';
  const KEY = 'yeonjae-notebook-v1';
  const clone = value => JSON.parse(JSON.stringify(value));
  const blank = () => ({ version: 1, topics: {}, drafts: {}, map: null });
  const timestamp = () => new Date().toISOString();
  const uid = () => 'local-' + (globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2));
  function publicId(kind, record, index) {
    if (record.id) return record.id;
    const text = [record.url, record.title, record.date, index].join('|');
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
    return 'published-' + kind + '-' + (hash >>> 0).toString(36);
  }

  function create(baseTopics, storage, key = KEY) {
    const known = new Map(baseTopics.map(topic => [topic.id, topic]));
    let state = blank();
    let error = '';
    let recoveryRaw = null;
    let locked = false;
    let lastRaw = null;
    const validId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,160}$/.test(value) && !['__proto__', 'prototype', 'constructor'].includes(value);
    function text(value, name, max = 100000) {
      if (value === undefined) return '';
      if (typeof value !== 'string' || value.length > max) throw new Error('Invalid ' + name + '.');
      return value;
    }
    function record(value, kind) {
      if (!value || !validId(value.id)) throw new Error('Invalid entry ID.');
      const result = { id: value.id };
      for (const field of ['title', 'body', 'date', 'url', 'year', 'summary', 'takeaway', 'questions', 'createdAt', 'updatedAt']) {
        if (value[field] !== undefined) result[field] = text(value[field], field);
      }
      if (result.url && !/^https?:\/\/\S+$/i.test(result.url)) throw new Error('Paper links must use http:// or https://.');
      if (result.url) { try { new URL(result.url); } catch { throw new Error('Invalid paper link.'); } }
      if (value.deleted !== undefined) {
        if (typeof value.deleted !== 'boolean') throw new Error('Invalid deletion marker.');
        result.deleted = value.deleted;
      }
      if (kind === 'papers') {
        if (value.comments !== undefined && !Array.isArray(value.comments)) throw new Error('Invalid comments.');
        const comments = value.comments || [];
        if (comments.length > 5000) throw new Error('Too many comments.');
        result.comments = comments.map(comment => record(comment, 'comments'));
        if (new Set(result.comments.map(comment => comment.id)).size !== result.comments.length) throw new Error('Duplicate comment IDs.');
      }
      return result;
    }
    function cleanMap(value) {
      if (value === null || value === undefined) return null;
      if (!Array.isArray(value) || !value.length || value.length > 500) throw new Error('A map must contain 1–500 topics.');
      const rootId = baseTopics[0].id;
      const result = value.map(node => {
        if (!node || !validId(node.id)) throw new Error('Invalid topic ID.');
        const clean = { id: node.id, title: text(node.title, 'topic name', 100).trim(), subtitle: text(node.subtitle, 'topic label', 150), intro: text(node.intro, 'topic description', 10000) };
        if (!clean.title) throw new Error('Every topic needs a name.');
        if (!['root', 'perception', 'motion', 'learning', 'contact'].includes(node.group)) throw new Error('Invalid topic color.');
        clean.group = node.group;
        for (const field of ['x', 'y', 'width']) {
          if (typeof node[field] !== 'number' || !Number.isFinite(node[field]) || node[field] < 0 || node[field] > 10000) throw new Error('Invalid topic position.');
          clean[field] = node[field];
        }
        if (clean.width < 160 || clean.width > 360) throw new Error('Invalid topic width.');
        clean.rotation = typeof node.rotation === 'number' && Number.isFinite(node.rotation) ? Math.max(-10, Math.min(10, node.rotation)) : 0;
        clean.deleted = node.deleted === true;
        if (node.parent) { if (!validId(node.parent)) throw new Error('Invalid parent topic.'); clean.parent = node.parent; }
        clean.questions = Array.isArray(node.questions) ? node.questions.map(question => text(question, 'question', 10000)) : [];
        clean.related = Array.isArray(node.related) ? node.related.filter(validId) : [];
        return clean;
      });
      const nodes = new Map(result.map(node => [node.id, node]));
      if (nodes.size !== result.length) throw new Error('Duplicate topic IDs.');
      const root = nodes.get(rootId);
      if (!root || root.deleted || root.parent) throw new Error('Keep the central topic on the map.');
      result.forEach(node => {
        if (node.id !== rootId && (!node.parent || !nodes.has(node.parent))) throw new Error('Every topic must connect to a parent.');
        if (!node.deleted && node.parent && nodes.get(node.parent).deleted) throw new Error('Restore the parent topic first.');
        const seen = new Set([node.id]);
        let parent = node.parent;
        while (parent) {
          if (seen.has(parent)) throw new Error('A topic cannot connect to its own descendant.');
          seen.add(parent);
          parent = nodes.get(parent)?.parent;
        }
      });
      return result;
    }
    const knowsTopic = (id, snapshot = state) => known.has(id) || snapshot.map?.some(node => node.id === id);
    function validate(value) {
      if (!value || value.version !== 1 || !value.topics || typeof value.topics !== 'object' || Array.isArray(value.topics)) throw new Error('This is not a supported notebook backup.');
      const result = blank();
      result.map = cleanMap(value.map);
      for (const [id, topic] of Object.entries(value.topics)) {
        if (!knowsTopic(id, result) || !topic || typeof topic !== 'object') throw new Error('The backup contains an unknown topic.');
        result.topics[id] = {};
        for (const kind of ['notes', 'papers']) {
          const records = topic[kind] || [];
          if (!Array.isArray(records) || records.length > 5000) throw new Error('Invalid notebook entries.');
          result.topics[id][kind] = records.map(entry => record(entry, kind));
          if (new Set(records.map(entry => entry.id)).size !== records.length) throw new Error('Duplicate entry IDs.');
        }
      }
      if (value.drafts !== undefined && (!value.drafts || typeof value.drafts !== 'object' || Array.isArray(value.drafts))) throw new Error('Invalid drafts.');
      for (const [key, draft] of Object.entries(value.drafts || {})) {
        const [topic, tab] = key.split(':');
        if (!knowsTopic(topic, result) || !['thoughts', 'papers', 'map'].includes(tab) || key !== topic + ':' + tab) throw new Error('Invalid draft topic.');
        if (!draft || !['note', 'paper', 'comment', 'topic'].includes(draft.kind) || !draft.values || typeof draft.values !== 'object') throw new Error('Invalid draft.');
        const clean = { kind: draft.kind, values: {} };
        for (const field of ['id', 'paperId']) if (draft[field]) { if (!validId(draft[field])) throw new Error('Invalid draft ID.'); clean[field] = draft[field]; }
        for (const field of ['title', 'body', 'url', 'year', 'summary', 'comment', 'subtitle', 'intro', 'parent', 'group']) if (draft.values[field] !== undefined) clean.values[field] = text(draft.values[field], field);
        result.drafts[key] = clean;
      }
      return result;
    }
    try {
      const raw = storage?.getItem(key);
      lastRaw = raw || null;
      if (raw) {
        try { state = validate(JSON.parse(raw)); }
        catch { recoveryRaw = raw; locked = true; error = 'Saved notebook data could not be read. It will not be overwritten. Export a recovery copy before closing.'; }
      }
      if (!storage) error = 'Browser storage is unavailable. Export a backup before closing; changes are temporary.';
    } catch { error = 'Browser storage is unavailable. Export a backup before closing; changes are temporary.'; }

    function write(next) {
      state = next;
      if (locked) return false;
      try {
        if (!storage) throw new Error('No storage');
        if ((storage.getItem(key) || null) !== lastRaw) {
          error = 'This notebook changed in another tab. Export your current changes, then reload before editing again.';
          return false;
        }
        const raw = JSON.stringify(state);
        storage.setItem(key, raw);
        lastRaw = raw;
        error = '';
        return true;
      } catch {
        error = 'Could not save in this browser. Your changes are still here; export a backup before closing.';
        return false;
      }
    }
    function list(topic, kind) {
      const base = known.get(topic)?.[kind] || [];
      const merged = new Map(base.map((entry, index) => {
        const result = clone(entry);
        result.id = publicId(kind, entry, index);
        if (kind === 'papers') result.comments = (result.comments || []).map((comment, i) => ({ ...comment, id: publicId('comment', comment, i) }));
        return [result.id, result];
      }));
      (state.topics[topic]?.[kind] || []).forEach(entry => merged.set(entry.id, clone(entry)));
      return [...merged.values()].filter(entry => !entry.deleted);
    }
    return {
      list,
      snapshot: () => clone(state),
      validate: value => validate(clone(value)),
      replaceSaved(value, keepDrafts = true) {
        const next = validate(clone(value));
        // Cloud snapshots never contain private, unfinished editor drafts.
        next.drafts = keepDrafts ? Object.fromEntries(Object.entries(clone(state.drafts)).filter(([key]) => knowsTopic(key.split(':')[0], next))) : {};
        const clean = validate(next);
        return write(clean);
      },
      allMap: () => clone(state.map || baseTopics),
      map: () => clone(state.map || baseTopics).filter(node => !node.deleted).sort((a, b) => a.id === baseTopics[0].id ? -1 : b.id === baseTopics[0].id ? 1 : 0),
      saveMap(nodes, clearTopic) {
        const next = clone(state);
        next.map = cleanMap(nodes);
        if (clearTopic) delete next.drafts[clearTopic + ':map'];
        return write(next);
      },
      error: () => error,
      recovery: () => recoveryRaw,
      draft: (topic, tab) => clone(state.drafts[topic + ':' + tab] || null),
      setDraft(topic, tab, draft) {
        const next = clone(state);
        if (draft) next.drafts[topic + ':' + tab] = clone(draft);
        else delete next.drafts[topic + ':' + tab];
        return write(next);
      },
      save(topic, kind, entry, clearTab) {
        if (!knowsTopic(topic) || !['notes', 'papers'].includes(kind)) throw new Error('Unknown notebook section.');
        const now = timestamp();
        const clean = record({ ...entry, id: entry.id || uid(), createdAt: entry.createdAt || now, updatedAt: now }, kind);
        const next = clone(state);
        next.topics[topic] ||= { notes: [], papers: [] };
        const entries = next.topics[topic][kind];
        const index = entries.findIndex(value => value.id === clean.id);
        if (index < 0) entries.push(clean); else entries[index] = clean;
        if (clearTab) delete next.drafts[topic + ':' + clearTab];
        return { entry: clone(clean), persisted: write(next) };
      },
      export: () => JSON.stringify(state, null, 2),
      import(raw) {
        if (raw.length > 5000000) throw new Error('This backup is too large (maximum 5 MB).');
        const incoming = validate(JSON.parse(raw));
        const next = clone(state);
        if (incoming.map) {
          if (!next.map) next.map = incoming.map;
          else {
            const ids = new Set(next.map.map(node => node.id));
            next.map = cleanMap([...next.map, ...incoming.map.filter(node => !ids.has(node.id))]);
          }
        }
        let count = 0;
        for (const [topic, value] of Object.entries(incoming.topics)) {
          next.topics[topic] ||= { notes: [], papers: [] };
          for (const kind of ['notes', 'papers']) {
            for (const entry of value[kind]) {
              const entries = next.topics[topic][kind];
              const existing = entries.find(item => item.id === entry.id);
              if (!existing) { entries.push(entry); count++; }
              else if (JSON.stringify(existing) !== JSON.stringify(entry)) {
                // Keep both versions instead of silently overwriting current writing.
                if (entry.deleted) continue;
                const copy = { ...entry, id: uid(), title: (entry.title || 'Entry') + ' (imported copy)' };
                entries.push(copy); count++;
              }
            }
          }
        }
        for (const [key, draft] of Object.entries(incoming.drafts)) {
          if (!next.drafts[key]) next.drafts[key] = draft;
          else if (JSON.stringify(next.drafts[key]) !== JSON.stringify(draft)) throw new Error('A backup draft conflicts with an open draft. Save or discard the open draft, then import again. Nothing was imported.');
        }
        return { count, persisted: write(next) };
      }
    };
  }
  window.NotebookStorage = { create, uid, key: KEY };
})();

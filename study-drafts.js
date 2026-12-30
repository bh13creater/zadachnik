/* Full run metadata and individual answers have separate keys so tabs can edit different tasks. */
(function (root) {
  'use strict';

  function store(storage, studentId) {
    const prefix = studentId ? `invariant-draft:${studentId}:` : '';
    const slot = kind => `${prefix}mk_run_${kind}`;
    const homeworkKey = draftId => `${prefix}mk_hwa_${draftId}`;
    const answerKey = (draftId, id) => `${prefix}mk_answer_${draftId}_${id}`;
    function read(key, fallback = null) {
      try { return JSON.parse(storage.getItem(key)) ?? fallback; }
      catch { return fallback; }
    }
    function active(kind) {
      const run = read(slot(kind));
      const current = kind === 'hw' && run?.draftId ? read(homeworkKey(run.draftId), run) : run;
      return current?.cloudAssignmentId ? null : current;
    }
    function homework(draftId) {
      const record = read(homeworkKey(draftId));
      return record?.cloudAssignmentId && !studentId ? null : record;
    }
    // Only call after /me has confirmed ownership of this assignment.
    function assignedLegacy(hash, assignmentId) {
      const draftId = `${hash}_${assignmentId}`;
      const record = read(homeworkKey(draftId));
      if (!record || record.cloudAssignmentId !== assignmentId || record.draftId !== draftId) return null;
      return restoreAnswers(record);
    }
    function practiceHistory(records) {
      const personal = new Set();
      try {
        for (let i = 0; i < storage.length; i++) {
          const key = storage.key(i);
          if (!/^mk_hwa_[a-f0-9]+_[a-f0-9-]{36}$/.test(key)) continue;
          const item = read(key);
          if (item?.cloudAssignmentId && item.code) personal.add(item.code);
        }
      } catch { return []; }
      return records.filter(item => !personal.has(item.code));
    }
    function save(run) {
      const { persistError, unsaved, ...record } = run;
      if (run.kind === 'hw') {
        storage.setItem(homeworkKey(run.draftId), JSON.stringify(record));
        if (!run.cloudAssignmentId) storage.setItem(slot(run.kind), JSON.stringify({draftId:run.draftId,kind:run.kind,ids:run.ids,done:run.done}));
      } else storage.setItem(slot(run.kind), JSON.stringify(record));
    }
    function write(run, id, value) {
      storage.setItem(answerKey(run.draftId, id), value);
    }
    function restoreAnswers(run) {
      if (!run.draftId || run.done) return run;
      for (const id of run.ids) {
        const value = storage.getItem(answerKey(run.draftId, id));
        if (value !== null) run.answers[id] = value;
      }
      return run;
    }
    function detach(run) {
      if (read(slot(run.kind))?.draftId === run.draftId) storage.removeItem(slot(run.kind));
    }
    function discardTest(run) {
      detach(run);
      discardAnswers(run);
    }
    function discardAnswers(run) {
      for (const id of run.ids) storage.removeItem(answerKey(run.draftId, id));
    }
    return {
      active, save, write, restoreAnswers, detach, discardTest, discardAnswers,
      homework, assignedLegacy, practiceHistory,
      legacyHomework: code => read('mk_hwp', {})[code],
      answerKey: (run, id) => answerKey(run.draftId, id),
    };
  }

  const api = { store };
  root.OgeDrafts = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window === 'undefined' ? globalThis : window);

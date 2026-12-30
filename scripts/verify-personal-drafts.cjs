const assert = require('node:assert/strict');
const { store } = require('../study-drafts.js');
const values = new Map();
const storage = {
  get length() { return values.size; },
  key: i => [...values.keys()][i],
  getItem: key => values.get(key) ?? null,
  setItem: (key, value) => values.set(key, value),
  removeItem: key => values.delete(key),
};
const practice = store(storage);
const pupil = store(storage, 'first');
const peer = store(storage, 'second');
const open = { kind: 'hw', ids: [7], answers: {}, draftId: 'original' };
const assignment = '247a3a37-a611-40f3-b36b-15fa0e735433';
const personal = { ...open, draftId: 'abc_' + assignment, cloudAssignmentId: assignment };
practice.save(open);
pupil.save(personal);
pupil.write(personal, 7, '42');
assert.deepEqual(practice.active('hw'), open);
assert.equal(practice.homework(personal.draftId), null);
assert.equal(peer.homework(personal.draftId), null);
assert.equal(peer.restoreAnswers({ ...personal, answers: {} }).answers[7], undefined);
assert.equal(pupil.restoreAnswers(pupil.homework(personal.draftId)).answers[7], '42');
assert.ok(pupil.answerKey(personal, 7).startsWith('invariant-draft:first:'));

// A pre-upgrade personal homework may still be the shared "resume" target.
// Preserve it on disk, but never offer it from anonymous practice or its history.
const previous = { ...personal, code: 'RES-existing', done: true };
storage.setItem('mk_hwa_' + previous.draftId, JSON.stringify(previous));
storage.setItem('mk_run_hw', JSON.stringify({ draftId: previous.draftId }));
assert.equal(practice.active('hw'), null);
assert.equal(practice.homework(previous.draftId), null);
assert.deepEqual(practice.practiceHistory([{code:'RES-public'}, {code:previous.code}]), [{code:'RES-public'}]);
assert.equal(practice.assignedLegacy('abc', assignment).code, previous.code);
assert.equal(practice.assignedLegacy('abc', 'other'), null);
assert.equal(JSON.parse(storage.getItem('mk_hwa_' + previous.draftId)).code, previous.code);
console.log('PASS: personal drafts and pre-upgrade submissions stay out of public practice.');

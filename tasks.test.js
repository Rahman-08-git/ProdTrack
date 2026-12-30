import test from 'node:test';
import assert from 'node:assert/strict';
import { manualTaskGroups } from './tasks.js';

const past = '2026-12-29';
const today = '2026-12-30';
const current = { id: 'current', text: 'Prep', done: true };

test('a past day without tasks offers today’s tasks without copying them', () => {
    const tasks = { [today]: [current] };
    assert.deepEqual(manualTaskGroups(tasks, past, today), [{ label: 'Today', tasks: [current] }]);
    assert.equal(tasks[past], undefined);
});

test('keep historical links first and distinguish same-name tasks by ID', () => {
    const original = { id: 'old', text: 'Prep' };
    const tasks = { [past]: [original], [today]: [original, current] };
    assert.deepEqual(manualTaskGroups(tasks, past, today), [
        { label: past, tasks: [original] }, { label: 'Today', tasks: [current] }
    ]);
    assert.equal(manualTaskGroups(tasks, today, today).length, 1);
    assert.deepEqual(manualTaskGroups(tasks, '2027-01-01', today), []);
});

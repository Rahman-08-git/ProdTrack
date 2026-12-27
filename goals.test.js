import test from 'node:test';
import assert from 'node:assert/strict';
import { monday, consistency, weekProgress } from './goals.js';
import { summarize, mergeSettings } from './rewards.js';

const start = '2026-12-28';
const friday = '2027-01-01';
const sunday = '2027-01-03';
const next = '2027-01-04';
function sample() {
    return {
        sessions: [
            { date: friday, duration: 3600, type: 'manual', taskId: 'a' },
            { date: friday, duration: 1800, type: 'stopwatch', taskId: 'a' },
            { date: next, duration: 3600, type: 'manual', taskId: 'c' }
        ],
        tasks: { [friday]: [{ id: 'a', done: true }, { id: 'b', done: true }] },
        settings: {
            goals: {
                code: { week: start, kind: 'time', target: 7200 },
                read: { week: start, kind: 'tasks', target: 2 }
            },
            goalLinks: { a: { goal: 'code' }, b: { goal: 'read' } },
            dayPlans: { [start]: { minimum: 30, success: 60, stretch: 90, rest: [6,0] } },
            rewards: { rules: { [start]: { seconds: 1800, cents: 150, bonus: 100, stretch: 5400 } } }
        }
    };
}

test('Monday to Sunday goals ignore future and unrelated sessions across year end', () => {
    const data = sample();
    assert.equal(monday(sunday), start);
    assert.equal(monday(next), next);
    const week = weekProgress(data, start, friday);
    assert.equal(week.days, 1);
    assert.equal(week.total, 5400);
    assert.equal(week.goals[0].pace, 1800);
    assert.equal(week.goals[1].value, 1);
    assert.equal(weekProgress(data, next, next).goals.length, 0);
    assert.equal(weekProgress(data, start, start).total, 0);
});

test('session edits, task completion and relinking recompute progress', () => {
    const data = sample();
    data.sessions[0].duration = 60;
    data.tasks[friday][1].done = false;
    const goals = () => weekProgress(data, start, friday).goals.map(g => g.value);
    assert.deepEqual(goals(), [1860, 0]);
    data.settings.goalLinks.a.goal = 'read';
    assert.deepEqual(goals(), [0, 1]);
});

test('streak pauses on planned weekends, incomplete today does not break it', () => {
    const data = sample();
    assert.equal(consistency(data, friday).level, 3);
    assert.equal(consistency(data, sunday).streak, 1);
    assert.equal(consistency(data, next).streak, 2);
    assert.equal(consistency(data, next).level, 2);
    data.settings.dayPlans[next] = { minimum: 120, success: 240, stretch: 360, rest: [] };
    assert.equal(consistency(data, next).streak, 1);
    assert.equal(consistency(data, '2027-01-05').streak, 0);
});

test('a minimum day preserves consistency independently of wallet eligibility', () => {
    const data = sample();
    Object.assign(data.settings.rewards.rules[start], { lock: true, unlock: 3600 });
    data.sessions.shift();
    assert.equal(consistency(data, friday).level, 1);
    assert.equal(summarize(data, friday).locked, true);
    data.sessions[0].duration = 3600;
    assert.equal(summarize(data, friday).locked, false);
});

test('one bonus per day and one active wish without double spending', () => {
    const data = sample();
    data.settings.wishes = { x: { cost: 400 }, y: { cost: 900 } };
    const state = () => summarize(data, friday);
    assert.equal(state().available, 550);
    data.settings.saving = { id: 'x' };
    assert.equal(state().available, 150);
    data.settings.saving.id = 'y';
    assert.equal(state().reserved, 550);
    assert.equal(state().available, 0);
    data.settings.wishes.y.deleted = true;
    assert.equal(state().available, 550);
    data.settings.rewards.purchases = { p: { day: friday, cents: 400 } };
    assert.equal(state().available, 150);
});

test('import cannot resurrect removed wishes or overwrite newer goal assignments', () => {
    const a = { wishes: { x: { updated: 4, deleted: true } }, saving: { updated: 4, id: null },
        goalLinks: { a: { goal: 'read', updated: 5 } } };
    const b = { wishes: { x: { cost: 700, updated: 1 } }, saving: { id: 'x', updated: 2 },
        goalLinks: { a: { goal: 'code', updated: 3 } } };
    assert.deepEqual(mergeSettings(a,b), a);
    assert.deepEqual(mergeSettings(b,a), a);
});

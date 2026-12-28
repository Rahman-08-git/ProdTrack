import test from 'node:test';
import assert from 'node:assert/strict';
import { summarize, mergeSettings, shiftDay } from './rewards.js';
import { loadData, saveData } from './storage.js';

const day = '2026-01-01';
const tomorrow = shiftDay(day, 1);
function fixture() {
    const rule = { seconds: 3600, cents: 125, lock: true, unit: '$', updated: 1 };
    return {
        tasks: { [day]: [{ id: 'a', done: false }] },
        sessions: [{ date: day, type: 'stopwatch', duration: 7200, taskId: 'a' }],
        settings: { rewards: { rules: { [day]: rule }, purchases: {}, wins: {} } }
    };
}

test('four manual hours at 50 per hour earn 200 with a spending lock and no duplicate credit', () => {
    const data = fixture();
    Object.assign(data.settings.rewards.rules[day], { cents: 5000, unit: '₹', unlock: 7200 });
    data.sessions = [1, 3].map(hours => ({ date: day, duration: hours * 3600, type: 'manual', taskId: 'a' }));
    const before = structuredClone(data);
    const result = summarize(data, day);
    assert.equal(result.earned, 20000);
    assert.equal(result.balance, 20000);
    assert.equal(result.locked, true);
    assert.deepEqual(result.history, [{ day, cents: 20000 }]);
    assert.deepEqual(data, before);
    data.tasks[day][0].done = true;
    assert.equal(summarize(data, day).locked, false);
    data.settings.rewards.purchases.p = { day, cents: 5000, item: 'Book' };
    assert.equal(summarize(data, tomorrow).balance, 15000);
    assert.equal(summarize(data, tomorrow).balance, 15000);
    assert.equal(summarize(data, tomorrow).locked, true);
});

test('manual and timed work both earn, but unassigned time cannot fulfill the task requirement', () => {
    const data = fixture();
    data.sessions.push({ date: day, type: 'manual', duration: 3600 });
    assert.equal(summarize(data, day).balance, 375);
    assert.equal(summarize(data, day).locked, true);
    data.tasks[day][0].done = true;
    assert.equal(summarize(data, day).locked, false);
    data.sessions[0].timerSeconds = 599;
    assert.equal(summarize(data, day).balance, 125);
    assert.equal(summarize(data, day).locked, true);
});

test('midnight relocks the wallet and a missed day breaks the streak', () => {
    const data = fixture();
    data.settings.rewards.wins[day] = true;
    assert.equal(summarize(data, tomorrow).locked, true);
    assert.equal(summarize(data, tomorrow).streak, 1);
    assert.equal(summarize(data, shiftDay(day, 2)).streak, 0);
    assert.equal(summarize(data, tomorrow).balance, 250);
});

test('rate changes preserve prior earnings and reimport never duplicates spending', () => {
    const data = fixture();
    data.sessions[0].duration += 1800;
    data.sessions.push({ date: tomorrow, type: 'manual', duration: 5400 });
    const incoming = { rewards: { rules: { [tomorrow]: { seconds: 3600, cents: 200, lock: false, updated: 2 } },
        purchases: { one: { day, cents: 100 } } } };
    data.settings = mergeSettings(mergeSettings(data.settings, incoming), incoming);
    assert.equal(summarize(data, day).balance, 150);
    assert.equal(summarize(data, tomorrow).balance, 350);
});

test('legacy data survives adding rewards, saving locally and merging older settings', () => {
    let raw = JSON.stringify({ ...fixture(), settings: { pomodoroDuration: 900 } });
    globalThis.localStorage = { getItem: () => raw, setItem: (_, value) => { raw = value; } };
    const legacy = loadData();
    assert.equal(summarize(legacy, day), null);
    const settings = mergeSettings(fixture().settings, legacy.settings);
    saveData({ ...legacy, settings });
    assert.deepEqual(loadData(), { ...legacy, settings });
});

test('recovery copies keep original local and cloud records across reloads', async () => {
    const { backupBeforeRewards } = await import('./storage.js');
    const store = new Map([['prodtrack_data', 'original']]);
    globalThis.localStorage = {
        getItem: key => store.get(key) ?? null,
        setItem: (key, value) => store.set(key, value)
    };
    backupBeforeRewards('local');
    backupBeforeRewards('user', fixture());
    saveData({ sessions: [] });
    backupBeforeRewards('local');
    backupBeforeRewards('user', { sessions: [] });
    assert.equal(store.get('prodtrack_data_before_rewards_local'), 'original');
    assert.deepEqual(JSON.parse(store.get('prodtrack_data_before_rewards_user')), fixture());
});

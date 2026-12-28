import { getDateStr } from './utils.js';

export function shiftDay(day, offset) {
    const date = new Date(day + 'T12:00:00');
    date.setDate(date.getDate() + offset);
    return getDateStr(date);
}

export function mergeSettings(a = {}, b = {}) {
    const settings = { ...a, ...b };
    for (const key of ['dayPlans', 'goals', 'goalLinks', 'wishes']) {
        if (!a[key] && !b[key]) continue;
        settings[key] = { ...a[key] };
        for (const [id, entry] of Object.entries(b[key] || {})) {
            if (!settings[key][id] || entry.updated >= settings[key][id].updated)
                settings[key][id] = entry;
        }
    }
    if (a.saving && b.saving && a.saving.updated > b.saving.updated) settings.saving = a.saving;
    if (!a.rewards && !b.rewards) return settings;
    const left = a.rewards || {};
    const right = b.rewards || {};
    const rules = { ...left.rules };
    for (const [day, rule] of Object.entries(right.rules || {})) {
        if (!rules[day] || rule.updated >= rules[day].updated) rules[day] = rule;
    }
    settings.rewards = { rules, purchases: { ...left.purchases, ...right.purchases },
        wins: { ...left.wins, ...right.wins } };
    return settings;
}

export function summarize({ sessions, tasks, settings }, today) {
    const { rules = {}, purchases = {}, wins = {} } = settings.rewards || {};
    const dates = Object.keys(rules).filter(d => d <= today).sort().reverse();
    const rule = rules[dates[0]];
    if (!rule) return null;

    const daily = new Map([[today, 0]]);
    const byTask = new Map();
    for (const s of sessions) {
        if (s.date > today || s.date < dates.at(-1)) continue;
        const timed = ['pomodoro', 'stopwatch'].includes(s.type);
        const seconds = Math.max(0, Number(s.duration) || 0);
        const plan = rules[dates.find(d => d <= s.date)];
        // Manual entries count directly. Keep the original timer cap for edited sessions.
        const credit = plan.lock && timed ? Math.min(seconds, s.timerSeconds ?? seconds) : seconds;
        daily.set(s.date, (daily.get(s.date) || 0) + credit);
        if (s.date === today && s.taskId)
            byTask.set(s.taskId, (byTask.get(s.taskId) || 0) + credit);
    }

    const history = [];
    let balance = 0, earned = 0;
    for (const [day, seconds] of daily) {
        const plan = rules[dates.find(d => d <= day)];
        const cents = Math.floor(seconds / plan.seconds) * plan.cents +
            (seconds >= plan.stretch ? plan.bonus || 0 : 0);
        if (day === today) earned = cents;
        if (cents) history.push({ day, cents });
        balance += cents;
    }
    for (const purchase of Object.values(purchases)) {
        balance -= purchase.cents;
        history.push({ ...purchase, cents: -purchase.cents });
    }
    const seconds = daily.get(today);
    const minimum = Math.min(600, rule.seconds);
    const finished = (tasks[today] || []).some(t => t.done && byTask.get(t.id) >= minimum);
    const unlock = rule.lock ? rule.unlock || rule.seconds : rule.seconds;
    const won = seconds >= unlock && (!rule.lock || finished || !!wins[today]);
    let streak = won ? 1 : 0;
    for (let d = shiftDay(today, -1); wins[d]; d = shiftDay(d, -1)) streak++;
    const wishes = Object.entries(settings.wishes || {}).filter(([,w]) => !w.deleted);
    const active = wishes.find(([id]) => id === settings.saving?.id);
    const reserved = active ? Math.min(active[1].cost, Math.max(0, balance)) : 0;
    return { balance, earned, rule, seconds, minimum, finished, won, streak, unlock,
        wishes, active, reserved, available: balance - reserved,
        locked: rule.lock && !won, history: history.sort((a,b) => b.day.localeCompare(a.day)) };
}

import { shiftDay } from './rewards.js';

export const defaults = { minimum: 30, success: 240, stretch: 360, rest: [] };
export const weekday = day => new Date(day + 'T12:00:00').getDay();
export const monday = day => shiftDay(day, -((weekday(day) + 6) % 7));

export function dayPlan(settings, day) {
    const plans = settings.dayPlans || {};
    const effective = Object.keys(plans).filter(d => d <= day).sort().pop();
    return plans[effective] || defaults;
}

export function consistency(data, today) {
    const totals = new Map();
    for (const { date, duration } of data.sessions) {
        if (date <= today) totals.set(date, (totals.get(date) || 0) + Number(duration));
    }
    const plan = dayPlan(data.settings, today);
    const seconds = totals.get(today) || 0;
    const level = ['minimum', 'success', 'stretch'].filter(k => seconds >= plan[k] * 60).length;
    let streak = 0;
    // At most six consecutive planned rest days between workdays.
    for (let d = today, i = 0; i < (totals.size + 2) * 7; d = shiftDay(d, -1), i++) {
        const target = dayPlan(data.settings, d);
        if (target.rest.includes(weekday(d))) continue;
        if (totals.get(d) >= target.minimum * 60) streak++;
        else if (d !== today) break;
    }
    return { plan, seconds, level, streak, resting: plan.rest.includes(weekday(today)) };
}

export function weekProgress(data, start, today) {
    const end = shiftDay(start, 6);
    const inWeek = day => day >= start && day <= end && day <= today;
    const tasks = Object.entries(data.tasks).filter(([d]) => inWeek(d)).flatMap(([,list]) => list);
    const linked = id => data.settings.goalLinks?.[id]?.goal;
    let total = 0;
    const times = new Map();
    for (const session of data.sessions) {
        if (!inWeek(session.date)) continue;
        const goal = linked(session.taskId);
        total += Number(session.duration);
        times.set(goal, (times.get(goal) || 0) + Number(session.duration));
    }
    let days = 0;
    for (let d = today > start ? today : start; d <= end; d = shiftDay(d, 1)) {
        if (!dayPlan(data.settings, d).rest.includes(weekday(d))) days++;
    }
    const goals = Object.entries(data.settings.goals || {})
        .filter(([,g]) => !g.deleted && g.week === start)
        .map(([id, g]) => {
            const linkedTasks = tasks.filter(t => linked(t.id) === id);
            const value = g.kind === 'time' ? times.get(id) || 0 : linkedTasks.filter(t => t.done).length;
            const remaining = Math.max(0, g.target - value);
            return { ...g, id, value, remaining, pace: days ? Math.ceil(remaining / days) : null };
        });
    return { goals, tasks, total, days };
}

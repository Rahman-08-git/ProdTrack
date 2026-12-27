import { consistency, monday, weekProgress } from './goals.js';
import { shiftDay } from './rewards.js';
import { formatDuration, formatHoursMinutes, generateId, getTodayStr } from './utils.js';

const el = id => document.getElementById(id);
const node = (tag, text) => {
    const item = document.createElement(tag);
    item.textContent = text;
    return item;
};
const keys = ['minimum', 'success', 'stretch'];
const labels = ['Minimum', 'Successful', 'Exceptional'];
const dateText = day => new Date(day + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
let read, persist, selectedWeek, editing, editingWeek, weekSeconds = 0;

function record(key, id, fields) {
    const records = read().settings[key] ??= {};
    records[id] = { ...fields, updated: Date.now() };
    persist();
    renderGoals();
}

export function setupGoals(getData, save) {
    read = getData;
    persist = save;
    document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
    el('see-goals').onclick = () => {
        selectedWeek = null;
        el('nav-goals').click();
        renderGoals();
    };
    for (const [id, offset] of [['prior-week', -7], ['this-week', 0], ['next-week', 7]]) {
        el(id).onclick = () => {
            const current = monday(getTodayStr());
            selectedWeek = offset ? shiftDay(selectedWeek || current, offset) : null;
            if (selectedWeek === current) selectedWeek = null;
            renderGoals();
        };
    }

    const form = el('goal-form');
    const fields = form.elements;
    fields.kind.onchange = () => {
        const hours = fields.kind.value === 'time';
        fields.targetValue.step = fields.targetValue.min = hours ? '0.01' : '1';
        fields.targetValue.max = hours ? '168' : '10000';
    };
    el('add-goal').onclick = () => openGoal();
    form.onsubmit = event => {
        event.preventDefault();
        const title = fields.namedItem('title').value.trim();
        if (!title) return fields.namedItem('title').focus();
        const kind = fields.kind.value;
        const target = Math.round(fields.targetValue.valueAsNumber * (kind === 'time' ? 3600 : 1));
        record('goals', editing || generateId(), { title, kind, target, week: editingWeek });
        el('goal-dialog').close();
    };
    el('delete-goal').onclick = () => {
        if (!editing || !confirm('Remove this goal? Tasks and sessions will stay intact.')) return;
        record('goals', editing, { deleted: true });
        el('goal-dialog').close();
    };

    const daily = el('daily-form');
    for (const index of [1,2,3,4,5,6,0]) {
        const label = node('label', '');
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.value = index;
        label.append(box, ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][index]);
        el('rest-days').append(label);
    }
    const days = [...el('rest-days').querySelectorAll('input')];
    el('edit-day').onclick = el('day-settings').onclick = () => {
        const { plan } = consistency(read(), getTodayStr());
        keys.forEach(k => daily.elements[k].value = plan[k]);
        days.forEach(box => box.checked = plan.rest.includes(Number(box.value)));
        el('daily-error').textContent = '';
        el('daily-dialog').showModal();
    };
    daily.onsubmit = event => {
        event.preventDefault();
        const [minimum, success, stretch] = keys.map(k => daily.elements[k].valueAsNumber);
        const rest = days.filter(box => box.checked).map(box => Number(box.value));
        if (minimum >= success || success >= stretch || rest.length === 7) {
            el('daily-error').textContent = 'Use increasing targets and leave at least one workday.';
            return;
        }
        record('dayPlans', getTodayStr(), { minimum, success, stretch, rest });
        el('daily-dialog').close();
    };
}

function openGoal(goal) {
    editing = goal?.id;
    editingWeek = selectedWeek || monday(getTodayStr());
    el('goal-heading').textContent = (goal ? 'Edit goal' : 'New goal') + ' · ' + dateText(editingWeek);
    const fields = el('goal-form').elements;
    fields.namedItem('title').value = goal?.title || '';
    fields.kind.value = goal?.kind || 'time';
    fields.kind.onchange();
    fields.targetValue.value = goal ? goal.target / (goal.kind === 'time' ? 3600 : 1) : 5;
    el('delete-goal').hidden = !editing;
    el('goal-dialog').showModal();
}

function options(select, goals, value) {
    select.replaceChildren(new Option('No weekly goal', ''));
    for (const goal of goals) select.add(new Option(goal.title, goal.id));
    select.value = goals.some(g => g.id === value) ? value : '';
}

function taskSelect(id, text, goals) {
    const select = document.createElement('select');
    select.setAttribute('aria-label', 'Weekly goal for ' + text);
    options(select, goals, read().settings.goalLinks?.[id]?.goal);
    select.onchange = () => record('goalLinks', id, { goal: select.value });
    return select;
}

function drawList(container, goals, preview) {
    container.replaceChildren();
    if (!goals.length) {
        container.append(node('p', 'Set a target in hours or completed tasks, then link the tasks that count.'));
        return;
    }
    for (const goal of goals) {
        const row = document.createElement('div');
        row.className = 'goal-row';
        const heading = node('div', '');
        heading.className = 'split';
        const fmt = n => goal.kind === 'time' ? formatDuration(Math.floor(n / 60) * 60) +
            (n % 60 ? ' ' + n % 60 + 's' : '') : n;
        heading.append(node('strong', goal.title), node('span', fmt(goal.value) + ' / ' + fmt(goal.target) +
            (goal.kind === 'tasks' ? ' tasks' : '')));
        const bar = document.createElement('progress');
        bar.max = goal.target;
        bar.value = goal.value;
        bar.setAttribute('aria-label', goal.title);
        const footer = node('div', '');
        footer.className = 'split';
        const unit = goal.kind === 'tasks' ? ' tasks' : '';
        const pace = goal.pace ? ' · ' + fmt(goal.pace) + (goal.kind === 'tasks' && goal.pace === 1 ? ' task' : unit) + ' per workday' : '';
        footer.append(node('p', goal.remaining ? fmt(goal.remaining) + unit + ' left' + pace : 'Goal reached'));
        if (!preview) {
            const edit = node('button', 'Edit');
            edit.className = 'text-action';
            edit.onclick = () => openGoal(goal);
            footer.append(edit);
        }
        row.append(heading, bar, footer);
        container.append(row);
    }
}

export function liveWeek(elapsed) {
    el('stat-week').textContent = formatHoursMinutes(weekSeconds + elapsed);
}

export function renderGoals(newId) {
    const data = read();
    const today = getTodayStr();
    const current = monday(today);
    const picker = el('task-goal');
    if (newId && picker.value && data.settings.goals?.[picker.value]?.week === current) {
        const links = data.settings.goalLinks ??= {};
        links[newId] = { goal: picker.value, updated: Date.now() };
        picker.value = '';
    }
    const week = weekProgress(data, current, today);
    weekSeconds = week.total;
    liveWeek(0);
    drawList(el('week-preview'), week.goals.slice(0, 3), true);
    options(picker, week.goals, picker.value);
    picker.hidden = !week.goals.length;
    document.querySelectorAll('#task-list .task-item').forEach(li => {
        li.querySelector('select')?.remove();
        if (week.goals.length) li.querySelector('.task-delete').before(
            taskSelect(li.dataset.id, li.querySelector('.task-text').textContent, week.goals));
    });
    const start = selectedWeek || current;
    const view = selectedWeek ? weekProgress(data, start, today) : week;
    const totals = el('week-totals');
    totals.replaceChildren();
    for (const kind of ['time', 'tasks']) {
        const group = view.goals.filter(g => g.kind === kind);
        if (!group.length) continue;
        const sum = field => group.reduce((total, goal) => total + goal[field], 0);
        const fmt = kind === 'time' ? formatDuration : String;
        const line = node('div', '');
        line.append(node('span', kind === 'time' ? 'Linked time' : 'Completed tasks'),
            node('strong', fmt(sum('value')) + ' / ' + fmt(sum('target'))));
        totals.append(line);
    }
    el('this-week').textContent = (start === current ? 'This week · ' : '') +
        dateText(start) + ' – ' + dateText(shiftDay(start, 6)) + ', ' + shiftDay(start, 6).slice(0,4);
    drawList(el('week-list'), view.goals, false);
    const list = el('week-tasks');
    list.replaceChildren();
    if (!view.tasks.length) list.append(node('p', 'No tasks this week yet.'));
    for (const task of view.tasks) {
        const row = node('label', '');
        row.className = 'split';
        row.append(node('span', (task.done ? '✓ ' : '') + task.text), taskSelect(task.id, task.text, view.goals));
        list.append(row);
    }

    const { plan, level, seconds, streak, resting } = consistency(data, today);
    el('streak').textContent = streak + '-day streak';
    el('milestones').replaceChildren(...keys.map((key, i) => {
        const segment = node('div', '');
        const bar = document.createElement('progress');
        const prior = i ? plan[keys[i - 1]] * 60 : 0;
        bar.max = plan[key] * 60 - prior;
        bar.value = Math.max(0, seconds - prior);
        bar.setAttribute('aria-label', labels[i]);
        segment.append(bar, node('span', (level > i ? '✓ ' : '') + labels[i]), node('strong', formatDuration(plan[key] * 60)));
        return segment;
    }));
    el('day-status').textContent = resting ? 'Rest day · Streak paused' : level === 3 ? 'Exceptional day reached' :
        formatDuration(Math.ceil((plan[keys[level]] * 60 - seconds) / 60) * 60) +
        ' to your ' + labels[level].toLowerCase() + ' day';
}

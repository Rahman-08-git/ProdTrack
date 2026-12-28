import { formatDuration, generateId, getTodayStr } from './utils.js';
import { shiftDay, summarize } from './rewards.js';
import { dayPlan } from './goals.js';

const el = id => document.getElementById(id);
const plan = el('reward-plan').elements;
const purchase = el('purchase').elements;
let read, persist;

export function setupRewards(getData, save, refresh) {
    read = getData;
    persist = save;
    let day = getTodayStr();
    function rollover() {
        if (day === getTodayStr()) return;
        day = getTodayStr();
        if (el('manual-date').value === shiftDay(day, -1)) el('manual-date').value = day;
        refresh();
        fillPlan();
    }
    setInterval(rollover, 15000);
    document.addEventListener('visibilitychange', rollover);

    el('nav-wallet').onclick = el('reward-open').onclick = () => {
        renderRewards();
        fillPlan();
        el('wallet-message').textContent = '';
        el('wallet').showModal();
    };
    el('reward-plan').onsubmit = event => {
        event.preventDefault();
        const seconds = plan.hours.valueAsNumber * 3600 + plan.minutes.valueAsNumber * 60;
        const message = el('wallet-message');
        if (!seconds || seconds > 86400 || !plan.unit.value.trim()) {
            message.textContent = 'Choose 1 minute to 24 hours and enter a currency.';
            return;
        }
        const today = getTodayStr();
        const current = summarize(read(), today);
        const start = current ? shiftDay(today, 1) : today;
        const tiers = dayPlan(read().settings, start);
        const rewards = read().settings.rewards ??= { rules: {}, purchases: {}, wins: {} };
        rewards.rules[start] = {
            seconds, cents: Math.round(plan.amount.valueAsNumber * 100),
            unit: current?.rule.unit ?? plan.unit.value.trim(),
            lock: plan.lock.checked, updated: Date.now(),
            useSuccess: plan.useSuccess.checked,
            unlock: plan.useSuccess.checked ? Math.max(seconds, tiers.success * 60) : seconds,
            stretch: tiers.stretch * 60,
            bonus: Math.round((plan.bonus.valueAsNumber || 0) * 100)
        };
        renderRewards();
        persist();
        fillPlan();
        message.textContent = current ? 'Saved for tomorrow.' : 'Started with today’s sessions.';
    };
    el('purchase').onsubmit = event => {
        event.preventDefault();
        const day = getTodayStr();
        const state = summarize(read(), day);
        const cents = Math.round(purchase.cost.valueAsNumber * 100);
        const item = purchase.namedItem('item').value.trim();
        if (!state || state.locked || !item || cents < 1 || cents > state.available) {
            el('wallet-message').textContent = 'Check the purchase name and available balance.';
            renderRewards();
            return;
        }
        read().settings.rewards.purchases[generateId()] = { day, item, cents };
        event.target.reset();
        persist();
        renderRewards();
        el('wallet-message').textContent = 'Spending recorded.';
    };
    el('wish-form').onsubmit = event => {
        event.preventDefault();
        const form = event.target;
        const title = form.elements.namedItem('title').value.trim();
        if (!title) return form.elements.namedItem('title').focus();
        const cost = Math.round(form.elements.price.valueAsNumber * 100);
        const wishes = read().settings.wishes ??= {};
        wishes[generateId()] = { title, cost, updated: Date.now() };
        form.reset();
        persist();
        renderRewards();
        el('wallet-message').textContent = 'Added. Select Save toward this to reserve funds.';
    };
}

function wishAction(id, action) {
    const day = getTodayStr();
    const state = summarize(read(), day);
    const settings = read().settings;
    const wish = settings.wishes?.[id];
    if (!state || !wish || wish.deleted) return;
    const selected = state.active?.[0] === id;
    const updated = Date.now();
    if (action === 'buy') {
        if (!selected || state.locked || state.reserved < wish.cost) return renderRewards();
        if (!confirm('Record the purchase of ' + wish.title + ' and deduct it from the wallet?')) return;
        settings.rewards.purchases[generateId()] = { day, item: wish.title, cents: wish.cost };
    }
    if (action === 'remove' && !confirm('Remove this wish and release any reserved funds?')) return;
    if (action === 'buy' || action === 'remove') settings.wishes[id] = { deleted: true, updated };
    if (selected || action === 'save') settings.saving = { id: action === 'save' ? id : null, updated };
    persist();
    renderRewards();
    el('wallet-message').textContent = action === 'buy' ? 'Purchase recorded.' : '';
}

function drawWishes(state, money) {
    const { wishes, active, reserved, available, locked } = state;
    const list = el('wishes');
    list.replaceChildren();
    el('saving-summary').textContent = active
        ? money(reserved) + ' reserved for ' + active[1].title + ' · ' + money(available) + ' unreserved'
        : 'Free spending · No funds reserved';
    for (const [id, wish] of wishes) {
        const selected = id === active?.[0];
        const row = document.createElement('div');
        const title = document.createElement('strong');
        title.textContent = wish.title + ' · ' + (selected ? money(reserved) + ' / ' : '') + money(wish.cost);
        row.append(title);
        function button(label, action) {
            const b = document.createElement('button');
            b.className = 'btn btn-secondary btn-sm';
            b.textContent = label;
            b.onclick = () => wishAction(id, action);
            row.append(b);
        }
        if (selected) {
            const bar = document.createElement('progress');
            bar.max = wish.cost;
            bar.value = reserved;
            bar.setAttribute('aria-label', wish.title);
            row.append(bar);
            const status = document.createElement('p');
            const remaining = wish.cost - reserved;
            status.textContent = remaining ? money(remaining) + ' left · ' +
                Math.ceil(remaining / state.rule.cents) + ' regular reward blocks' :
                locked ? 'Fully funded. Unlock your wallet to log the purchase.' : 'Fully funded';
            row.append(status);
            if (!remaining && !locked) button('Log purchase', 'buy');
            button('Stop saving', 'stop');
        } else button('Save toward this', 'save');
        button('Remove', 'remove');
        list.append(row);
    }
}

function fillPlan() {
    const today = getTodayStr();
    const current = summarize(read(), today);
    const tiers = dayPlan(read().settings, current ? shiftDay(today, 1) : today);
    el('tier-info').textContent = 'Saving this plan sets the successful day target to ' +
        formatDuration(tiers.success * 60) + ' and the bonus threshold to ' + formatDuration(tiers.stretch * 60) +
        '. Only eligible reward time counts. The bonus pays once per day.';
    plan.unit.readOnly = !!current;
    el('plan-label').textContent = current ? 'Tomorrow’s plan' : 'Choose your daily reward';
    el('plan-save').textContent = current ? 'Save for tomorrow' : 'Start today';
    if (!current) return;
    const rule = read().settings.rewards.rules[shiftDay(today, 1)] || current.rule;
    plan.hours.value = Math.floor(rule.seconds / 3600);
    plan.minutes.value = rule.seconds % 3600 / 60;
    plan.amount.value = rule.cents / 100;
    plan.unit.value = rule.unit;
    plan.lock.checked = rule.lock;
    plan.useSuccess.checked = !!rule.useSuccess;
    plan.bonus.value = (rule.bonus || 0) / 100;
}

export function renderRewards() {
    const today = getTodayStr();
    const state = summarize(read(), today);
    if (!state) return;
    const { rule, seconds, won, locked, finished, minimum, balance, history, available, active, reserved } = state;
    const rewards = read().settings.rewards;
    if (won && !rewards.wins[today]) {
        rewards.wins[today] = true;
        persist();
    }
    const money = cents => rule.unit + ' ' + (cents / 100).toFixed(2);
    const earned = state.earned;
    const left = rule.seconds - seconds % rule.seconds;
    const next = formatDuration(Math.ceil(left / 60) * 60) + ' to next ' + money(rule.cents);
    const note = locked ? [
        seconds < state.unlock ? 'Log ' + formatDuration(Math.ceil((state.unlock - seconds) / 60) * 60) + ' more' : '',
        !finished ? 'Complete a task with at least ' + formatDuration(minimum) + ' logged' : ''
    ].filter(Boolean).join(' · ') : next;
    el('reward-title').textContent = money(earned) + ' earned today';
    el('reward-note').textContent = active ? active[1].title + ' · ' + money(reserved) + ' / ' + money(active[1].cost) : note;
    el('reward-progress').hidden = false;
    el('reward-progress').max = active ? active[1].cost : rule.seconds;
    el('reward-progress').value = active ? reserved : seconds % rule.seconds || (seconds ? rule.seconds : 0);
    el('reward-progress').setAttribute('aria-label', active ? active[1].title : 'Next reward');
    el('reward-open').textContent = (locked ? 'Locked · ' : 'Wallet · ') + money(balance);
    el('wallet-summary').hidden = false;
    el('wallet-total').textContent = money(balance) + (locked ? ' locked' : ' balance');
    el('wallet-status').textContent = formatDuration(seconds) + ' logged today · ' + money(earned) +
        ' earned at ' + money(rule.cents) + ' per ' + formatDuration(rule.seconds) + '. ' +
        (locked ? 'To unlock spending: ' : '') + note +
        (rule.bonus ? ' · ' + money(rule.bonus) + ' bonus at ' + formatDuration(rule.stretch) : '') +
        ' · ' + state.streak + '-day reward streak';
    drawWishes(state, money);
    el('purchase').hidden = locked || available <= 0;
    purchase.cost.max = (available / 100).toFixed(2);
    el('ledger').replaceChildren(...history.map(entry => {
        const row = document.createElement('p');
        row.textContent = entry.day + ' · ' + (entry.item || 'Earned') +
            (entry.cents < 0 ? ' − ' : ' + ') + money(Math.abs(entry.cents));
        return row;
    }));
    if (!history.length) el('ledger').textContent = 'No rewards earned yet.';
}

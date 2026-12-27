import { formatDuration, generateId, getTodayStr } from './utils.js';
import { shiftDay, summarize } from './rewards.js';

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

    el('reward-open').onclick = () => {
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
        const rewards = read().settings.rewards ??= { rules: {}, purchases: {}, wins: {} };
        rewards.rules[start] = {
            seconds, cents: Math.round(plan.amount.valueAsNumber * 100),
            unit: current?.rule.unit ?? plan.unit.value.trim(),
            lock: plan.lock.checked, updated: Date.now()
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
        if (!state || state.locked || !item || cents < 1 || cents > state.balance) {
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
}

function fillPlan() {
    const today = getTodayStr();
    const current = summarize(read(), today);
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
}

export function renderRewards() {
    const today = getTodayStr();
    const state = summarize(read(), today);
    if (!state) return;
    const { rule, seconds, won, locked, finished, minimum, streak, balance, history } = state;
    const rewards = read().settings.rewards;
    if (won && !rewards.wins[today]) {
        rewards.wins[today] = true;
        persist();
    }
    const money = cents => rule.unit + ' ' + (cents / 100).toFixed(2);
    const earned = Math.floor(seconds / rule.seconds) * rule.cents;
    const left = rule.seconds - seconds % rule.seconds;
    const next = formatDuration(Math.ceil(left / 60) * 60) + ' to next ' + money(rule.cents);
    const note = locked && !finished
        ? 'Time a task for ' + formatDuration(minimum) + ' and mark it done. ' + (earned ? '' : next)
        : next;
    el('reward-title').textContent = (won ? 'Goal met' : 'Daily goal') + ' · ' +
        money(earned) + ' earned today · ' + streak + '-day streak';
    el('reward-note').textContent = note;
    el('reward-progress').hidden = false;
    el('reward-progress').max = rule.seconds;
    el('reward-progress').value = seconds % rule.seconds || (seconds ? rule.seconds : 0);
    el('reward-open').textContent = (locked ? 'Locked · ' : 'Wallet · ') + money(balance);
    el('wallet-summary').hidden = false;
    el('wallet-total').textContent = money(balance) + (locked ? ' locked' : ' balance');
    el('wallet-status').textContent = 'Today: ' + money(rule.cents) + ' per ' +
        formatDuration(rule.seconds) + (rule.lock ? ' on timer. ' : ' logged. ') + note;
    el('purchase').hidden = locked || balance <= 0;
    purchase.cost.max = (balance / 100).toFixed(2);
    el('ledger').replaceChildren(...history.map(entry => {
        const row = document.createElement('p');
        row.textContent = entry.day + ' · ' + (entry.item || 'Earned') +
            (entry.cents < 0 ? ' − ' : ' + ') + money(Math.abs(entry.cents));
        return row;
    }));
    if (!history.length) el('ledger').textContent = 'No rewards earned yet.';
}

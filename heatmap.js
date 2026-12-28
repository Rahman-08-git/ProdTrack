// ===== Heatmap Module =====
import { getMonthName, getDaysInMonth, getFirstDayOfMonth, getSecondsForDate, getDateStr, formatDuration } from './utils.js';

let currentYear, currentMonth;
let sessions = [];

export function initHeatmap(sessionData) {
    sessions = sessionData;
    const now = new Date();
    currentYear = now.getFullYear();
    currentMonth = now.getMonth();

    document.getElementById('heatmap-prev').addEventListener('click', () => {
        currentMonth--;
        if (currentMonth < 0) {
            currentMonth = 11;
            currentYear--;
        }
        render();
    });

    document.getElementById('heatmap-next').addEventListener('click', () => {
        currentMonth++;
        if (currentMonth > 11) {
            currentMonth = 0;
            currentYear++;
        }
        render();
    });

    render();
}

export function updateHeatmap(sessionData) {
    sessions = sessionData;
    render();
}

function render() {
    const label = document.getElementById('heatmap-month-label');
    label.textContent = `${getMonthName(currentMonth)} ${currentYear}`;

    const container = document.getElementById('heatmap-container');
    container.innerHTML = '';

    const daysInMonth = getDaysInMonth(currentYear, currentMonth);
    const firstDay = getFirstDayOfMonth(currentYear, currentMonth);

    // Day labels row
    const dayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    dayLabels.forEach(d => {
        const el = document.createElement('div');
        el.className = 'heatmap-day-label';
        el.textContent = d;
        container.appendChild(el);
    });

    // Empty cells before first day
    for (let i = 0; i < firstDay; i++) {
        const el = document.createElement('div');
        el.className = 'heatmap-cell empty';
        container.appendChild(el);
    }

    // Day cells
    const today = new Date();
    for (let day = 1; day <= daysInMonth; day++) {
        const date = new Date(currentYear, currentMonth, day);
        const dateStr = getDateStr(date);
        const seconds = getSecondsForDate(sessions, dateStr);
        const minutes = Math.floor(seconds / 60);

        const el = document.createElement('div');
        el.className = 'heatmap-cell';

        // Heat level: 0=none, 1=<30m, 2=<1h, 3=<2h, 4=2h+
        let level = 0;
        if (seconds > 0) level = 1;
        if (minutes >= 30) level = 2;
        if (minutes >= 60) level = 3;
        if (minutes >= 120) level = 4;

        el.style.background = `var(--heat-${level})`;

        el.style.color = level >= 3 ? '#080808' : level ? '#fff' : '#bdbdbd';
        const number = document.createElement('span');
        number.textContent = day;
        el.append(number);
        const duration = seconds < 60 ? seconds + 's' : formatDuration(seconds);
        if (seconds > 0) {
            const total = document.createElement('strong');
            total.textContent = duration;
            el.append(total);
        }
        const isToday = date.toDateString() === today.toDateString();
        if (isToday) el.setAttribute('aria-current', 'date');
        el.title = (isToday ? 'Today' : dateStr) + ' · ' + (seconds ? duration : 'No activity');

        container.appendChild(el);
    }
}

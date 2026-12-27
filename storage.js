// ===== Storage Module =====
// localStorage is used as an offline cache.
// Firestore is the primary source of truth for authenticated users.

import { mergeSettings } from './rewards.js';
const STORAGE_KEY = 'prodtrack_data';

// Keep the original browser records and first server snapshot separately.
export function backupBeforeRewards(source, records) {
    try {
        const key = STORAGE_KEY + '_before_rewards_' + source;
        if (localStorage.getItem(key) !== null) return;
        const raw = records ? JSON.stringify(records) : localStorage.getItem(STORAGE_KEY);
        if (raw) localStorage.setItem(key, raw);
    } catch (error) {
        console.warn('Could not store recovery copy', error);
    }
}

function getDefaultData() {
    return {
        tasks: {},      // { "2026-02-21": [{ id, text, done, createdAt }] }
        sessions: [],   // [{ date, duration (seconds), type: "pomodoro"|"stopwatch", timestamp }]
        settings: {
            pomodoroDuration: 25 * 60  // seconds
        }
    };
}

/**
 * Load data from localStorage (offline cache).
 */
export function loadData() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return getDefaultData();
        const data = JSON.parse(raw);
        // Ensure all keys exist
        return {
            tasks: data.tasks || {},
            sessions: data.sessions || [],
            settings: { ...getDefaultData().settings, ...(data.settings || {}) }
        };
    } catch {
        return getDefaultData();
    }
}

/**
 * Save data to localStorage (offline cache).
 */
export function saveData(data) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (e) {
        console.error('Failed to save data:', e);
    }
}

/**
 * Get the default/empty data shape.
 */
export function getEmptyData() {
    return getDefaultData();
}

export function exportData(data) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `prodtrack-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
}

export function importData(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const imported = JSON.parse(e.target.result);
                // Merge: combine tasks and sessions, take latest settings
                const current = loadData();

                // Merge tasks by date
                const mergedTasks = { ...current.tasks };
                for (const date of Object.keys(imported.tasks || {})) {
                    if (!mergedTasks[date]) {
                        mergedTasks[date] = imported.tasks[date];
                    } else {
                        const existingIds = new Set(mergedTasks[date].map(t => t.id));
                        for (const task of imported.tasks[date]) {
                            if (!existingIds.has(task.id)) {
                                mergedTasks[date].push(task);
                            }
                        }
                    }
                }

                // Merge sessions (avoid duplicates by timestamp)
                const existingTimestamps = new Set(current.sessions.map(s => s.timestamp));
                const mergedSessions = [...current.sessions];
                for (const session of (imported.sessions || [])) {
                    if (!existingTimestamps.has(session.timestamp)) {
                        mergedSessions.push(session);
                    }
                }

                const mergedData = {
                    tasks: mergedTasks,
                    sessions: mergedSessions,
                    settings: mergeSettings(current.settings, imported.settings)
                };

                saveData(mergedData);
                resolve(mergedData);
            } catch {
                reject(new Error('Invalid file format'));
            }
        };
        reader.onerror = () => reject(new Error('Failed to read file'));
        reader.readAsText(file);
    });
}

import { useSyncExternalStore } from 'react';

const KEY = 'larusa:visited';

interface State {
    selectedId: string;
    visited: string[];
}

function readVisited(): string[] {
    try {
        const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
        return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
    } catch {
        return [];
    }
}

let state: State = { selectedId: 'pod', visited: readVisited() };
const listeners = new Set<() => void>();

export function select(id: string) {
    const visited = state.visited.includes(id) ? state.visited : [...state.visited, id];
    state = { selectedId: id, visited };
    try {
        localStorage.setItem(KEY, JSON.stringify(visited));
    } catch {
        // Penyimpanan diblokir: progres hanya berlaku selama halaman terbuka.
    }
    listeners.forEach((listener) => listener());
}

export function resetProgress() {
    state = { ...state, visited: [] };
    try {
        localStorage.removeItem(KEY);
    } catch {
        // Lihat select().
    }
    listeners.forEach((listener) => listener());
}

export function useSelection(): State {
    return useSyncExternalStore(
        (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        () => state,
    );
}

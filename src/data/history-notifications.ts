const stores = new WeakMap<object, ReturnType<typeof create>>();
function create() { let revision = 0; const listeners = new Set<() => void>(); return { getSnapshot: () => revision, subscribe: (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; }, emit: () => { revision++; for (const f of listeners)
        f(); } }; }
export function historyNotifications(db: object) { let value = stores.get(db); if (!value) {
    value = create();
    stores.set(db, value);
} return value; }

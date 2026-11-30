/**
 * Tiny in-memory TTL cache for expensive read-only admin queries.
 * Per server instance; entries expire after ttlMs and in-flight calls are shared so a burst runs one query.
 */
type Entry<T> = { at: number; value?: T; pending?: Promise<T> };

export function ttlCached<I, T>(ttlMs: number, fn: (opts: I) => Promise<T>, keyOf: (opts: I) => string, now: () => number = Date.now) {
  const store = new Map<string, Entry<T>>();
  return async (opts: I): Promise<T> => {
    const key = keyOf(opts);
    const hit = store.get(key);
    if (hit?.pending) return hit.pending;
    if (hit && "value" in hit && now() - hit.at < ttlMs) return hit.value as T;
    const pending = fn(opts).then(
      value => { store.set(key, { at: now(), value }); return value; },
      error => { store.delete(key); throw error; },
    );
    store.set(key, { at: hit?.at ?? now(), pending });
    return pending;
  };
}

/** Wraps a tRPC query handler `({ input }) => ...` with a per-input TTL cache, created once at definition time. */
export function ttlQuery<I, T>(ttlMs: number, handler: (opts: { input: I }) => Promise<T>) {
  const cached = ttlCached<I, T>(ttlMs, input => handler({ input }), input => JSON.stringify(input ?? null));
  return ({ input }: { input: I }) => cached(input);
}

export interface CachedContextOptions<TContext> {
  ttlMs: number;
  now?: () => number;
  loader: (
    selectedFirmId: string | undefined,
    operational: boolean,
  ) => Promise<TContext>;
}

/**
 * Deduplicates concurrent context resolutions and caches results briefly
 * per firm/operational key, preventing stale writes across cache clears.
 */
export function createContextCache<TContext>({
  ttlMs,
  now = () => Date.now(),
  loader,
}: CachedContextOptions<TContext>) {
  const resolved = new Map<string, { value: TContext; expiresAt: number }>();
  const inFlight = new Map<string, Promise<TContext>>();
  let generation = 0;

  const keyFor = (selectedFirmId: string | undefined, operational: boolean) =>
    `${selectedFirmId ?? ""}::${operational ? "op" : "any"}`;

  function clear(): void {
    generation += 1;
    resolved.clear();
    inFlight.clear();
  }

  async function resolve(
    selectedFirmId: string | undefined,
    operational = true,
  ): Promise<TContext> {
    const key = keyFor(selectedFirmId, operational);
    const cached = resolved.get(key);
    const currentTime = now();
    if (cached && cached.expiresAt > currentTime) {
      return cached.value;
    }
    resolved.delete(key);

    const pending = inFlight.get(key);
    if (pending) return pending;

    const startGeneration = generation;
    const promise = loader(selectedFirmId, operational)
      .then((value) => {
        if (generation === startGeneration) {
          resolved.set(key, { value, expiresAt: now() + ttlMs });
        }
        return value;
      })
      .finally(() => {
        if (generation === startGeneration && inFlight.get(key) === promise) {
          inFlight.delete(key);
        }
      });

    inFlight.set(key, promise);
    return promise;
  }

  return { resolve, clear };
}

/**
 * Lightweight, privacy-friendly global community counter for Atlas Civil.
 * Uses a public CORS-enabled Cloudflare counter endpoint with graceful offline fallback.
 * - `explorers`: increments once per unique browser (deduped via localStorage)
 * - `conquests`: increments whenever any player conquers a city (solo or AI VS)
 */

const API_BASE = 'https://countapi.mileshilliard.com/api/v1';
const KEY_EXPLORERS = 'atlas_civil_kr_taehyeonglim_explorers_v1';
const KEY_CONQUESTS = 'atlas_civil_kr_taehyeonglim_conquests_v1';
const VISITED_FLAG = 'atlas_civil_counted_explorer_v1';

export interface CommunityStats {
  explorers: number | null;
  conquests: number | null;
  loaded: boolean;
}

type Listener = (stats: CommunityStats) => void;

class CommunityStatsService {
  private stats: CommunityStats = {
    explorers: null,
    conquests: null,
    loaded: false,
  };
  private listeners = new Set<Listener>();
  private initialized = false;

  public getStats(): CommunityStats {
    return { ...this.stats };
  }

  public subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    if (this.stats.loaded) {
      fn(this.getStats());
    }
    return () => {
      this.listeners.delete(fn);
    };
  }

  private notify(): void {
    const snap = this.getStats();
    for (const fn of this.listeners) {
      try {
        fn(snap);
      } catch {
        // ignore listener errors
      }
    }
  }

  private async fetchCount(action: 'hit' | 'get', key: string): Promise<number | null> {
    try {
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), 4500);
      const res = await fetch(`${API_BASE}/${action}/${key}`, {
        method: 'GET',
        signal: ctrl.signal,
      });
      window.clearTimeout(timer);
      if (!res.ok) return null;
      const data = (await res.json()) as { value?: string | number };
      const num = Number(data?.value);
      return Number.isFinite(num) && num >= 0 ? num : null;
    } catch {
      return null;
    }
  }

  /**
   * Call once on app startup. Counts this browser at most once via localStorage,
   * and fetches the latest global explorer + conquest totals.
   */
  public async init(): Promise<CommunityStats> {
    if (this.initialized) return this.getStats();
    this.initialized = true;

    let alreadyCounted = false;
    try {
      alreadyCounted = window.localStorage.getItem(VISITED_FLAG) === '1';
    } catch {
      // ignore storage errors
    }

    // Avoid inflating counts during localhost dev / automated test runs
    const isLocal =
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';

    const explorerAction: 'hit' | 'get' = !alreadyCounted && !isLocal ? 'hit' : 'get';

    const [explorers, conquests] = await Promise.all([
      this.fetchCount(explorerAction, KEY_EXPLORERS),
      this.fetchCount('get', KEY_CONQUESTS),
    ]);

    if (explorerAction === 'hit' && explorers !== null) {
      try {
        window.localStorage.setItem(VISITED_FLAG, '1');
      } catch {
        // ignore
      }
    }

    this.stats = {
      explorers,
      conquests: conquests ?? (explorers !== null ? 0 : null),
      loaded: true,
    };
    this.notify();
    return this.getStats();
  }

  /**
   * Increments the global conquered-city counter whenever a player captures a city.
   */
  public async recordCityConquest(): Promise<void> {
    const isLocal =
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';
    if (isLocal) return;

    const next = await this.fetchCount('hit', KEY_CONQUESTS);
    if (next !== null) {
      this.stats = {
        ...this.stats,
        conquests: next,
        loaded: true,
      };
      this.notify();
    }
  }
}

export const communityStats = new CommunityStatsService();

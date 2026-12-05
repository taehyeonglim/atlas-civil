import { TechId } from './seaRoutes';

const GAME_SAVE_KEY = 'atlas_civil_game_v1';
const DEX_SAVE_KEY = 'atlas_civil_dex_v1';

export interface SavedGameState {
  version: 1;
  playerName: string;
  empireColorId: string;
  capitalId: string;
  turn: number;
  ep: number;
  gold: number;
  stars: number;
  ownedCityIds: string[];
  unlockedTechs: TechId[];
  masteredProvinces: string[];
  quizCorrectCount: number;
  quizTotalCount: number;
  updatedAt: string;
}

export interface PermanentPokedex {
  version: 1;
  discoveredCityIds: string[];
  solvedQuizCityIds: string[];
  masteredProvinces: string[];
}

export function loadSavedGame(): SavedGameState | null {
  try {
    const raw = window.localStorage.getItem(GAME_SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedGameState;
    if (parsed.version !== 1 || !parsed.capitalId || !Array.isArray(parsed.ownedCityIds)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveGameToStorage(state: SavedGameState): void {
  try {
    window.localStorage.setItem(GAME_SAVE_KEY, JSON.stringify(state));
  } catch (err) {
    console.warn('Failed to save game to localStorage:', err);
  }
}

export function clearSavedGame(): void {
  try {
    window.localStorage.removeItem(GAME_SAVE_KEY);
  } catch {
    // ignore
  }
}

export function loadPokedex(): PermanentPokedex {
  try {
    const raw = window.localStorage.getItem(DEX_SAVE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PermanentPokedex;
      if (parsed.version === 1 && Array.isArray(parsed.discoveredCityIds)) {
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  return {
    version: 1,
    discoveredCityIds: [],
    solvedQuizCityIds: [],
    masteredProvinces: [],
  };
}

export function savePokedex(dex: PermanentPokedex): void {
  try {
    window.localStorage.setItem(DEX_SAVE_KEY, JSON.stringify(dex));
  } catch (err) {
    console.warn('Failed to save pokedex to localStorage:', err);
  }
}

export interface ExportBundle {
  app: 'atlas-civil';
  exportedAt: string;
  game: SavedGameState | null;
  pokedex: PermanentPokedex;
}

export function exportSaveAsJson(game: SavedGameState | null, pokedex: PermanentPokedex): void {
  const bundle: ExportBundle = {
    app: 'atlas-civil',
    exportedAt: new Date().toISOString(),
    game,
    pokedex,
  };
  const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `atlas-civil-save-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function parseImportedSave(jsonText: string): ExportBundle | null {
  try {
    const parsed = JSON.parse(jsonText) as ExportBundle;
    if (parsed.app !== 'atlas-civil' || !parsed.pokedex) return null;
    return parsed;
  } catch {
    return null;
  }
}

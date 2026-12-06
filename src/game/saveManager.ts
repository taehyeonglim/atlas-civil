import { TechId } from './seaRoutes';

const GAME_SAVE_KEY = 'atlas_civil_game_v1';
const VS_SAVE_KEY = 'atlas_civil_vs_v1';
const DEX_SAVE_KEY = 'atlas_civil_dex_v1';

export type VsDifficulty = 'turtle' | 'tiger' | 'eagle' | 'dragon';

export interface SavedVsState {
  version: 1;
  playerName: string;
  empireColorId: string;
  aiColorId: string;
  difficulty: VsDifficulty;
  targetCities: number; // 30 | 50 | 85
  playerCapitalId: string;
  aiCapitalId: string;
  turn: number;
  ep: number;
  gold: number;
  stars: number;
  aiEp: number;
  playerCityIds: string[];
  aiCityIds: string[];
  unlockedTechs: TechId[];
  aiUnlockedTechs: TechId[];
  quizCorrectCount: number;
  quizTotalCount: number;
  duelsWon: number;
  defensesWon: number;
  winner: 'player' | 'ai' | null;
  winReason: 'target_cities' | 'capital_capture' | null;
  // v2.0 gameplay upgrades (optional for backward compatibility with existing saves)
  treasureCityIds?: string[];
  fortifiedCities?: Record<string, number>;
  aiFortifiedCities?: Record<string, number>;
  aiFrozenTurns?: number;
  expressCooldown?: number;
  freezeCooldown?: number;
  telegraphedTargetId?: string | null;
  quizStreak?: number;
  claimedProvinces?: string[];
  lastAiLine?: string;
  updatedAt: string;
}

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

export function loadSavedVsGame(): SavedVsState | null {
  try {
    const raw = window.localStorage.getItem(VS_SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedVsState;
    if (
      parsed.version !== 1 ||
      !parsed.playerCapitalId ||
      !parsed.aiCapitalId ||
      !Array.isArray(parsed.playerCityIds) ||
      !Array.isArray(parsed.aiCityIds)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveVsGameToStorage(state: SavedVsState): void {
  try {
    window.localStorage.setItem(VS_SAVE_KEY, JSON.stringify(state));
  } catch (err) {
    console.warn('Failed to save VS game to localStorage:', err);
  }
}

export function clearSavedVsGame(): void {
  try {
    window.localStorage.removeItem(VS_SAVE_KEY);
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

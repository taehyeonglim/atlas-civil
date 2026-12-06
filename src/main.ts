import './style.css';
import { soundEngine } from './audio/soundEngine';
import { loadCityMedia } from './data/cityMedia';
import { getCityTrait } from './data/cityTraits';
import { ConquestOutcome, GameEngine } from './game/gameState';
import { HexMapScene } from './scene/HexMapScene';
import { HexMapPayload } from './types';
import { GameModals } from './ui/gameModals';
import { AppMode, CivHud } from './ui/hud';

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('map-canvas') as HTMLCanvasElement;
  const hudRoot = document.getElementById('hud-root') as HTMLElement;
  const loadingOverlay = document.getElementById('loading-overlay') as HTMLElement;

  const labelLayer = document.createElement('div');
  labelLayer.id = 'label-layer';
  document.getElementById('app')?.appendChild(labelLayer);

  let appMode: AppMode = 'game';
  let scene!: HexMapScene;
  let engine!: GameEngine;
  let modals!: GameModals;
  let hud!: CivHud;

  const syncAll = () => {
    if (!engine) return;
    const state = engine.getState();
    hud.updateGameBar(state, engine.getTurnYields(), engine.getPokedex(), {
      availableTechCount: engine.getAvailableTechCount(),
      needsNextTurn: engine.needsNextTurnForEp(),
      missionHint: engine.getSmartMissionHint(),
    });
    hud.refreshInspector();

    scene.syncGameVisuals({
      appMode,
      visibilityMap: engine.getCityVisibilityMap(),
      capitalId: state?.capitalId ?? null,
      empireColor: engine.getEmpireColor(),
      unlockedTechs: state?.unlockedTechs ?? [],
    });
  };

  const openShowcaseById = (cityId: string) => {
    const city = engine?.cityMap.get(cityId);
    if (!city) return;
    const navPool =
      appMode === 'game' && engine.getState()
        ? engine.getState()!.ownedCityIds
        : engine.cities.map((c) => c.id);
    modals.openCityShowcaseModal(city, navPool);
  };

  const handleCityAction = (cityId: string) => {
    if (appMode === 'atlas' || !engine.getState()) {
      scene.flyToCity(cityId);
      openShowcaseById(cityId);
      return;
    }
    const vis = engine.getCityVisibilityMap().get(cityId);
    const city = engine.cityMap.get(cityId);
    if (!city) return;

    if (vis === 'frontier' || vis === 'locked_sea') {
      modals.openConquestModal(city);
    } else if (vis === 'owned') {
      scene.flyToCity(cityId);
      openShowcaseById(cityId);
    }
  };

  const handleConquestComplete = (outcome: ConquestOutcome) => {
    syncAll();
    if (outcome.isNationalVictory || outcome.newlyMasteredProvince) {
      soundEngine.playMasterFanfare();
    } else {
      soundEngine.playConquer();
    }
    const tr = getCityTrait(outcome.city.id);
    modals.showToast(
      `${tr.emoji} ${outcome.city.name} 내 땅이 되었어요!`,
      `${tr.nickname}${outcome.bonusGold > 0 ? ` · 보너스 💰+${outcome.bonusGold} ⭐+${outcome.bonusStars}` : ''}`,
      'success'
    );

    if (outcome.newlyMasteredProvince) {
      modals.showToast(
        `🏅 ${outcome.newlyMasteredProvince} 마스터 달성!`,
        `도 전체 통일 선물 ⚡+35 💰+35 ⭐+5! 매 턴 수입도 늘어났어요!`,
        'gold'
      );
    }

    if (outcome.isNationalVictory) {
      modals.showToast(
        `👑 대한민국 167개 시·군 모두 통일!`,
        `축하해요! 대한민국 모든 도시를 정복한 최고의 지리 박사가 되었어요!`,
        'gold'
      );
    }
  };

  hud = new CivHud(hudRoot, {
    onAppModeChange: (mode) => {
      appMode = mode;
      soundEngine.playClick();
      soundEngine.setMode(mode);
      syncAll();
    },
    onNextTurn: () => {
      const y = engine.nextTurn();
      soundEngine.playNextTurn();
      syncAll();
      modals.showToast(
        `▶️ ${engine.getState()?.turn ?? 1}턴이 시작되었어요!`,
        `내 도시들에서 ⚡개척력 +${y.epPerTurn}, 💰황금 +${y.goldPerTurn}을 모았어요.`,
        'info'
      );
    },
    onOpenTech: () => modals.openTechModal(),
    onOpenPokedex: () => modals.openPokedexModal(),
    onOpenStartMenu: () => {
      soundEngine.playModalOpen();
      modals.openStartModal(true);
    },
    onOpenHelp: () => modals.openHelpModal(),
    onRequestConquerCity: (cityId) => handleCityAction(cityId),
    onOpenCityShowcase: (cityId) => openShowcaseById(cityId),
    onViewModeChange: (mode) => {
      soundEngine.playClick();
      scene.setViewMode(mode);
    },
    onZoomIn: () => {
      soundEngine.playZoom(true);
      scene.zoomByStep(0.72);
    },
    onZoomOut: () => {
      soundEngine.playZoom(false);
      scene.zoomByStep(1.38);
    },
    onGoCapital: () => {
      soundEngine.playClick();
      const capId = engine?.getState()?.capitalId;
      if (capId) scene.flyToCity(capId, 32);
      else scene.resetCamera();
    },
    onToggleEmpireLens: (enabled) => {
      soundEngine.playClick();
      scene.setEmpireLens(enabled);
    },
    onToggleBorders: (visible) => {
      soundEngine.playClick();
      scene.setBordersVisible(visible);
    },
    onToggleGrid: (visible) => {
      soundEngine.playClick();
      scene.setGridVisible(visible);
    },
    onToggleFoliage: (visible) => {
      soundEngine.playClick();
      scene.setFoliageVisible(visible);
    },
    onToggleLabels: (visible) => {
      soundEngine.playClick();
      scene.setLabelsVisible(visible);
    },
    onResetCamera: () => {
      soundEngine.playClick();
      scene.resetCamera();
    },
    onSelectCityFromSearch: (cityId) => {
      soundEngine.playClick();
      scene.flyToCity(cityId, 32);
    },
    resolveCity: (cityId) => scene.getCity(cityId),
    resolveCityTerrainSummary: (cityId) => scene.getCityTerrainSummary(cityId),
    resolveCityVisibility: (cityId) =>
      cityId && engine ? engine.getCityVisibilityMap().get(cityId) ?? 'fogged' : 'owned',
  });

  let lastSelectedOwnedCityId: string | null = null;

  scene = new HexMapScene(canvas, labelLayer, {
    onHoverTile: (tile) => {
      hud.setHoveredTile(tile);
      if (tile?.c) soundEngine.playHover();
    },
    onSelectTile: (tile) => {
      hud.setSelectedTile(tile);
      if (!tile?.c || !engine) {
        lastSelectedOwnedCityId = null;
        return;
      }

      if (appMode === 'game' && engine.getState()) {
        const vis = engine.getCityVisibilityMap().get(tile.c);
        if (vis === 'frontier' || vis === 'locked_sea') {
          lastSelectedOwnedCityId = null;
          const city = engine.cityMap.get(tile.c);
          if (city) modals.openConquestModal(city);
        } else if (vis === 'owned') {
          // Clicking an owned city's center hex OR re-clicking the same owned city opens its photo showcase
          if (tile.cc === 1 || lastSelectedOwnedCityId === tile.c) {
            openShowcaseById(tile.c);
          }
          lastSelectedOwnedCityId = tile.c;
        }
      } else if (appMode === 'atlas' && tile.cc === 1) {
        openShowcaseById(tile.c);
      }
    },
    onCityBannerClick: (cityId) => handleCityAction(cityId),
  });

  // Clear stale 3D hover ring whenever cursor enters interactive HUD panels
  hudRoot
    .querySelectorAll('.civ-topbar, .mission-bar, .map-remote, .civ-legend, .civ-inspector')
    .forEach((panel) => {
      panel.addEventListener('pointerenter', () => scene.clearHover());
    });

  try {
    const [res] = await Promise.all([
      fetch('./data/korea-hex-map.json'),
      loadCityMedia(),
    ]);
    if (!res.ok) {
      throw new Error(`Failed to load map data: HTTP ${res.status}`);
    }
    const payload = (await res.json()) as HexMapPayload;
    scene.loadMap(payload);
    hud.setData(payload.meta, payload.cities);

    engine = new GameEngine(payload);
    modals = new GameModals(engine, {
      onStartOrResume: (capitalId) => {
        appMode = 'game';
        hud.setAppMode('game');
        syncAll();
        scene.flyToCity(capitalId, 34);
      },
      onGameStateChanged: () => syncAll(),
      onConquestComplete: (outcome) => handleConquestComplete(outcome),
      onFlyToCity: (cityId) => scene.flyToCity(cityId, 32),
      resolveCityTerrainSummary: (cityId) => scene.getCityTerrainSummary(cityId),
    });

    syncAll();
    modals.openStartModal(Boolean(engine.getState()));

    // Safety net: if OS Smart Zoom or browser pinch ever changes visualViewport.scale,
    // counter-scale HUD and modal overlays so quiz popups & city cards stay fixed size.
    const syncUiScaleLock = () => {
      const vv = window.visualViewport;
      if (!vv) return;
      const modalOverlay = document.getElementById('game-modal-overlay');
      const layers = [hudRoot, modalOverlay].filter(Boolean) as HTMLElement[];

      if (Math.abs(vv.scale - 1) < 0.005) {
        for (const el of layers) {
          el.style.transform = '';
          el.style.width = '';
          el.style.height = '';
        }
      } else {
        const inv = 1 / vv.scale;
        for (const el of layers) {
          el.style.width = `${vv.width * vv.scale}px`;
          el.style.height = `${vv.height * vv.scale}px`;
          el.style.transform = `translate3d(${vv.offsetLeft}px, ${vv.offsetTop}px, 0) scale(${inv})`;
        }
      }
    };

    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', syncUiScaleLock);
      window.visualViewport.addEventListener('scroll', syncUiScaleLock);
    }
  } catch (err) {
    console.error(err);
    const sub = loadingOverlay.querySelector('.loading-subtitle');
    if (sub) {
      sub.textContent = '지도를 불러오지 못했어요. 새로고침해 주세요!';
    }
    return;
  }

  loadingOverlay.classList.add('hidden');
  window.setTimeout(() => loadingOverlay.remove(), 450);
}

void bootstrap();

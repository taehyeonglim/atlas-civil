import './style.css';
import { soundEngine } from './audio/soundEngine';
import { loadCityMedia } from './data/cityMedia';
import { getCityTrait } from './data/cityTraits';
import { communityStats } from './game/communityStats';
import { ConquestOutcome, GameEngine } from './game/gameState';
import { VsConquestOutcome, VsEngine } from './game/vsEngine';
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
  let vsEngine!: VsEngine;
  let modals!: GameModals;
  let hud!: CivHud;

  const syncAll = () => {
    if (!engine || !vsEngine) return;

    if (appMode === 'vs') {
      const vsState = vsEngine.getState();
      const general = vsEngine.getGeneral();
      hud.updateVsBar(vsState, vsEngine.getTurnYields(), engine.getPokedex(), {
        general,
        playerColor: vsEngine.getPlayerEmpireColor(),
        aiColor: vsEngine.getAiEmpireColor(),
        availableTechCount: vsEngine.getAvailableTechCount(),
        availableTacticsCount: vsEngine.getAvailableTacticsCount(),
        needsNextTurn: vsEngine.needsNextTurnForEp(),
        missionHint: vsEngine.getSmartMissionHint(),
      });
      hud.refreshInspector();

      scene.syncGameVisuals({
        appMode: 'vs',
        visibilityMap: vsEngine.getCityVisibilityMap(),
        capitalId: vsState?.playerCapitalId ?? null,
        empireColor: vsEngine.getPlayerEmpireColor(),
        unlockedTechs: vsState?.unlockedTechs ?? [],
        aiCapitalId: vsState?.aiCapitalId ?? null,
        aiEmpireColor: vsEngine.getAiEmpireColor(),
        aiGeneralEmoji: general.emoji,
        treasureCityIds: vsState?.treasureCityIds ?? [],
        fortifiedCityIds: vsState?.fortifiedCities ?? {},
        aiFortifiedCityIds: vsState?.aiFortifiedCities ?? {},
        telegraphedCityId: vsState?.telegraphedTargetId ?? null,
      });
      return;
    }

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
      appMode === 'vs' && vsEngine.getState()
        ? vsEngine.getState()!.playerCityIds
        : appMode === 'game' && engine.getState()
          ? engine.getState()!.ownedCityIds
          : engine.cities.map((c) => c.id);
    modals.openCityShowcaseModal(city, navPool);
  };

  const handleCityAction = (cityId: string) => {
    if (appMode === 'atlas') {
      scene.flyToCity(cityId);
      openShowcaseById(cityId);
      return;
    }

    const city = engine.cityMap.get(cityId);
    if (!city) return;

    if (appMode === 'vs') {
      if (!vsEngine.getState()) {
        modals.openVsSetupModal(true);
        return;
      }
      const vis = vsEngine.getCityVisibilityMap().get(cityId);
      const isTreasure = vsEngine.getState()?.treasureCityIds?.includes(cityId) ?? false;
      if (vis === 'ai_frontier') {
        modals.openVsDuelModal(city);
      } else if (vis === 'frontier' || vis === 'locked_sea') {
        modals.openVsNeutralConquestModal(city);
      } else if (vis === 'owned') {
        scene.flyToCity(cityId);
        openShowcaseById(cityId);
      } else if (vis === 'ai_owned') {
        scene.flyToCity(cityId, 34);
        const gen = vsEngine.getGeneral();
        modals.showToast(
          `${gen.emoji} ${city.shortName}은(는) ${gen.name}의 땅이에요`,
          `내 영토를 옆까지 넓히면 ⚔️ 지리 결투로 빼앗을 수 있어요!`,
          'info'
        );
      } else if (isTreasure) {
        scene.flyToCity(cityId, 36);
        modals.showToast(
          `🎁 ${city.shortName} 보물 유적 발견!`,
          `내 영토를 옆 도시까지 연결하면 AI보다 먼저 점령해 보물을 얻을 수 있어요!`,
          'gold'
        );
      }
      return;
    }

    if (!engine.getState()) {
      scene.flyToCity(cityId);
      openShowcaseById(cityId);
      return;
    }

    const vis = engine.getCityVisibilityMap().get(cityId);
    if (vis === 'frontier' || vis === 'locked_sea') {
      modals.openConquestModal(city);
    } else if (vis === 'owned') {
      scene.flyToCity(cityId);
      openShowcaseById(cityId);
    }
  };

  const handleVsConquestComplete = (outcome: VsConquestOutcome) => {
    void communityStats.recordCityConquest();
    syncAll();
    if (outcome.winner === 'player' || outcome.wasAiCapital || outcome.newlyMasteredProvince) {
      soundEngine.playMasterFanfare();
    } else if (outcome.treasureRewardText) {
      soundEngine.playTreasureFanfare();
    } else {
      soundEngine.playConquer();
    }
    const tr = getCityTrait(outcome.city.id);
    modals.showToast(
      outcome.wasAiOwned
        ? `⚔️ ${tr.emoji} ${outcome.city.name} 탈환 대성공!`
        : `${tr.emoji} ${outcome.city.name} 내 땅이 되었어요!`,
      `${tr.nickname}${outcome.bonusGold > 0 ? ` · 보너스 💰+${outcome.bonusGold} ⭐+${outcome.bonusStars}` : ''}`,
      outcome.wasAiOwned ? 'gold' : 'success'
    );

    if (outcome.treasureRewardText) {
      modals.showToast('🎁 보물 거점 선점 성공!', outcome.treasureRewardText, 'gold');
    }

    if (outcome.comboFeverTriggered) {
      soundEngine.playComboFever();
      modals.showToast(
        `🔥 ${outcome.comboStreak}연속 지리 박사 피버!`,
        `연속 정답 보너스 ⚡개척력 +10 · ⭐별 +3 즉시 충전!`,
        'gold'
      );
    }

    if (outcome.newlyMasteredProvince) {
      modals.showToast(
        `🏅 ${outcome.newlyMasteredProvince} 선점 통일 달성!`,
        `최초 통일 대박 보너스 ⚡+30 · 💰+35 · ⭐+5!`,
        'gold'
      );
    }

    if (outcome.winner) {
      window.setTimeout(() => modals.openVsResultModal(), 450);
    }
  };

  const handleConquestComplete = (outcome: ConquestOutcome) => {
    void communityStats.recordCityConquest();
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

  let turnLock = false;

  hud = new CivHud(hudRoot, {
    onAppModeChange: (mode) => {
      appMode = mode;
      soundEngine.playClick();
      soundEngine.setMode(mode);
      syncAll();
      if (mode === 'vs' && !vsEngine.getState()) {
        modals.openVsSetupModal(true);
      }
    },
    onNextTurn: () => {
      if (turnLock) return;
      if (appMode === 'vs') {
        const res = vsEngine.nextTurn();
        if (!res) return;
        soundEngine.playNextTurn();
        syncAll();

        const gen = vsEngine.getGeneral();
        const expandedNames = res.aiExpandedCities.map((c) => c.shortName).join(' · ');
        modals.showToast(
          `▶️ ${vsEngine.getState()?.turn ?? 1}턴 · ⚡+${res.playerYields.epPerTurn} 💰+${res.playerYields.goldPerTurn}`,
          res.aiWasFrozen
            ? `❄️ 봉화대 교란 성공! ${gen.emoji} ${gen.name}이(가) 이번 턴은 움직이지 못했어요!`
            : res.aiClaimedTreasure
              ? `🎁 ${gen.emoji} ${gen.name}이(가) ${res.aiClaimedTreasure.shortName} 보물을 먼저 가져갔어요!`
              : expandedNames
                ? `${gen.emoji} ${gen.name}이(가) ${expandedNames}으로 영토를 넓혔어요!`
                : `${gen.emoji} ${gen.name}이(가) 다음 진격을 준비하고 있어요!`,
          res.aiWasFrozen ? 'success' : 'info'
        );

        if (res.telegraphedCity) {
          soundEngine.playBattleHorn();
          modals.showToast(
            `⚠️ 공격 예고! ${res.telegraphedCity.shortName}`,
            `다음 턴 ${gen.name}이(가) 노리고 있어요! [⚡ 전술 카드]에서 🛡️성벽을 쌓거나 선제 반격해 보세요!`,
            'gold'
          );
        }

        if (res.winner) {
          turnLock = true;
          window.setTimeout(() => {
            turnLock = false;
            if (appMode === 'vs') modals.openVsResultModal();
          }, 420);
        } else if (res.pendingChallenge) {
          const ch = res.pendingChallenge;
          turnLock = true;
          scene.flyToCity(ch.targetCity.id, 34);
          window.setTimeout(() => {
            turnLock = false;
            if (appMode === 'vs' && vsEngine.getState() && !vsEngine.getState()?.winner) {
              modals.openVsDefenseModal(ch, () => syncAll());
            }
          }, 380);
        }
        return;
      }

      const y = engine.nextTurn();
      soundEngine.playNextTurn();
      syncAll();
      modals.showToast(
        `▶️ ${engine.getState()?.turn ?? 1}턴이 시작되었어요!`,
        `내 도시들에서 ⚡개척력 +${y.epPerTurn}, 💰황금 +${y.goldPerTurn}을 모았어요.`,
        'info'
      );
    },
    onOpenTech: () => modals.openTechModal(appMode === 'vs'),
    onOpenPokedex: () => modals.openPokedexModal(),
    onOpenStartMenu: () => {
      soundEngine.playModalOpen();
      modals.openStartModal(true);
    },
    onOpenVsMenu: () => {
      soundEngine.playModalOpen();
      modals.openVsSetupModal(true);
    },
    onOpenVsTactics: () => {
      modals.openVsTacticsModal();
    },
    onGoAiCapital: () => {
      soundEngine.playClick();
      const aiCapId = vsEngine?.getState()?.aiCapitalId;
      if (aiCapId) scene.flyToCity(aiCapId, 34);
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
      const capId =
        appMode === 'vs'
          ? vsEngine?.getState()?.playerCapitalId
          : engine?.getState()?.capitalId;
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
    resolveCityVisibility: (cityId) => {
      if (!cityId || !engine) return 'owned';
      if (appMode === 'vs' && vsEngine) {
        return vsEngine.getCityVisibilityMap().get(cityId) ?? 'fogged';
      }
      return engine.getCityVisibilityMap().get(cityId) ?? 'fogged';
    },
    isTreasureCity: (cityId) =>
      Boolean(cityId && vsEngine?.getState()?.treasureCityIds?.includes(cityId)),
  });

  let lastSelectedOwnedCityId: string | null = null;

  scene = new HexMapScene(canvas, labelLayer, {
    onHoverTile: (tile) => {
      hud.setHoveredTile(tile);
      if (tile?.c) soundEngine.playHover();
    },
    onSelectTile: (tile, isProgrammatic) => {
      hud.setSelectedTile(tile);
      if (isProgrammatic || !tile?.c || !engine) {
        lastSelectedOwnedCityId = tile?.c ?? null;
        return;
      }

      if (appMode === 'vs' && vsEngine.getState()) {
        const vis = vsEngine.getCityVisibilityMap().get(tile.c);
        const city = engine.cityMap.get(tile.c);
        if (vis === 'ai_frontier' && city) {
          lastSelectedOwnedCityId = null;
          modals.openVsDuelModal(city);
        } else if ((vis === 'frontier' || vis === 'locked_sea') && city) {
          lastSelectedOwnedCityId = null;
          modals.openVsNeutralConquestModal(city);
        } else if (vis === 'owned') {
          if (tile.cc === 1 || lastSelectedOwnedCityId === tile.c) {
            openShowcaseById(tile.c);
          }
          lastSelectedOwnedCityId = tile.c;
        }
      } else if (appMode === 'game' && engine.getState()) {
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
    vsEngine = new VsEngine(engine);
    modals = new GameModals(engine, vsEngine, {
      onStartOrResume: (capitalId) => {
        appMode = 'game';
        hud.setAppMode('game');
        syncAll();
        scene.flyToCity(capitalId, 34);
      },
      onVsStartOrResume: (playerCapitalId) => {
        appMode = 'vs';
        hud.setAppMode('vs');
        soundEngine.setMode('vs');
        syncAll();
        scene.flyToCity(playerCapitalId, 38);
      },
      onGameStateChanged: () => syncAll(),
      onConquestComplete: (outcome) => handleConquestComplete(outcome),
      onVsConquestComplete: (outcome) => handleVsConquestComplete(outcome),
      onFlyToCity: (cityId) => scene.flyToCity(cityId, 32),
      resolveCityTerrainSummary: (cityId) => scene.getCityTerrainSummary(cityId),
    });

    syncAll();
    void communityStats.init();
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

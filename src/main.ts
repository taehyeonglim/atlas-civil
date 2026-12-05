import './style.css';
import { HexMapScene } from './scene/HexMapScene';
import { HexMapPayload } from './types';
import { CivHud } from './ui/hud';

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('map-canvas') as HTMLCanvasElement;
  const hudRoot = document.getElementById('hud-root') as HTMLElement;
  const loadingOverlay = document.getElementById('loading-overlay') as HTMLElement;

  const labelLayer = document.createElement('div');
  labelLayer.id = 'label-layer';
  document.getElementById('app')?.appendChild(labelLayer);

  let scene!: HexMapScene;

  const hud = new CivHud(hudRoot, {
    onViewModeChange: (mode) => scene.setViewMode(mode),
    onToggleEmpireLens: (enabled) => scene.setEmpireLens(enabled),
    onToggleBorders: (visible) => scene.setBordersVisible(visible),
    onToggleGrid: (visible) => scene.setGridVisible(visible),
    onToggleFoliage: (visible) => scene.setFoliageVisible(visible),
    onToggleLabels: (visible) => scene.setLabelsVisible(visible),
    onResetCamera: () => scene.resetCamera(),
    onSelectCityFromSearch: (cityId) => scene.flyToCity(cityId),
    resolveCity: (cityId) => scene.getCity(cityId),
    resolveCityTerrainSummary: (cityId) => scene.getCityTerrainSummary(cityId),
  });

  scene = new HexMapScene(canvas, labelLayer, {
    onHoverTile: (tile) => hud.setHoveredTile(tile),
    onSelectTile: (tile) => hud.setSelectedTile(tile),
  });

  try {
    const res = await fetch('./data/korea-hex-map.json');
    if (!res.ok) {
      throw new Error(`Failed to load map data: HTTP ${res.status}`);
    }
    const payload = (await res.json()) as HexMapPayload;
    scene.loadMap(payload);
    hud.setData(payload.meta, payload.cities);
  } catch (err) {
    console.error(err);
    const sub = loadingOverlay.querySelector('.loading-subtitle');
    if (sub) {
      sub.textContent = '지형 데이터를 불러오지 못했습니다. 새로고침 후 다시 시도해 주세요.';
    }
    return;
  }

  loadingOverlay.classList.add('hidden');
  window.setTimeout(() => loadingOverlay.remove(), 450);
}

void bootstrap();

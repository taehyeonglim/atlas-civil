import { soundEngine } from '../audio/soundEngine';
import { FALLBACK_MEDIA_URL, getCityMedia, getPrimaryCityPhoto } from '../data/cityMedia';
import { getCityTrait } from '../data/cityTraits';
import { ConquestOutcome, GameEngine } from '../game/gameState';
import { generateCityQuiz } from '../game/quizEngine';
import { exportSaveAsJson, parseImportedSave } from '../game/saveManager';
import {
  EMPIRE_COLOR_PRESETS,
  RECOMMENDED_STARTERS,
  TECH_TREE,
  TechId,
} from '../game/seaRoutes';
import { CityMeta, TerrainType } from '../types';

export interface ModalCallbacks {
  onStartOrResume: (capitalId: string) => void;
  onGameStateChanged: () => void;
  onConquestComplete: (outcome: ConquestOutcome) => void;
  onFlyToCity: (cityId: string) => void;
  resolveCityTerrainSummary: (cityId: string) => Record<TerrainType, number>;
}

export class GameModals {
  private overlay: HTMLDivElement;
  private toastContainer: HTMLDivElement;
  private engine: GameEngine;
  private callbacks: ModalCallbacks;
  private activeKeyHandler: ((e: KeyboardEvent) => void) | null = null;

  constructor(engine: GameEngine, callbacks: ModalCallbacks) {
    this.engine = engine;
    this.callbacks = callbacks;

    this.overlay = document.createElement('div');
    this.overlay.id = 'game-modal-overlay';
    this.overlay.className = 'modal-overlay hidden';
    this.overlay.addEventListener('click', (e) => {
      if (e.target === this.overlay && this.engine.getState()) {
        this.close();
      }
    });
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !this.overlay.classList.contains('hidden') && this.engine.getState()) {
        this.close();
      }
    });
    document.body.appendChild(this.overlay);

    this.toastContainer = document.createElement('div');
    this.toastContainer.id = 'toast-container';
    document.body.appendChild(this.toastContainer);
  }

  private clearKeyHandler(): void {
    if (this.activeKeyHandler) {
      window.removeEventListener('keydown', this.activeKeyHandler);
      this.activeKeyHandler = null;
    }
  }

  public close(): void {
    this.clearKeyHandler();
    soundEngine.setDucked(false);
    this.overlay.classList.add('hidden');
    this.overlay.innerHTML = '';
  }

  public showToast(
    title: string,
    body: string,
    variant: 'info' | 'success' | 'gold' = 'info'
  ): void {
    const el = document.createElement('div');
    el.className = `civ-toast civ-toast--${variant}`;
    el.innerHTML = `<div class="civ-toast-title">${title}</div><div class="civ-toast-body">${body}</div>`;
    this.toastContainer.appendChild(el);
    window.setTimeout(() => {
      el.classList.add('fade-out');
      window.setTimeout(() => el.remove(), 350);
    }, 3400);
  }

  public openHelpModal(): void {
    this.clearKeyHandler();
    soundEngine.setDucked(true);
    soundEngine.playModalOpen();
    this.overlay.innerHTML = `
      <div class="modal-card modal-card--wide">
        <div class="modal-header">
          <div>
            <div class="modal-kicker">❓ 30초 만에 배우는 놀이 방법</div>
            <h2 class="modal-title">우리 땅 문명 탐험대, 이렇게 놀아요!</h2>
          </div>
          <button class="modal-close" type="button" aria-label="닫기">✕</button>
        </div>

        <div class="help-steps">
          <div class="help-step-card">
            <div class="help-step-num">1️⃣</div>
            <div class="help-step-title">반짝이는 이웃 도시 누르기</div>
            <p>내 땅 옆에 파랗게 빛나는 <strong>🧭 이웃 도시</strong>를 클릭해 보세요! 아직 안 가본 구름 안개 지역은 가까운 도시를 정복할수록 환하게 열려요.</p>
          </div>
          <div class="help-step-card">
            <div class="help-step-num">2️⃣</div>
            <div class="help-step-title">지리 퀴즈 풀고 반값 정복!</div>
            <p>잘 모르는 도시여도 괜찮아요! <strong>📖 지리 이야기 힌트</strong>를 먼저 읽고 정답을 맞혀도 <strong>⚡ 개척력 반값(50% 할인)</strong>으로 내 땅이 돼요.</p>
          </div>
          <div class="help-step-card">
            <div class="help-step-num">3️⃣</div>
            <div class="help-step-title">다음 턴 · 기술 · 지리 도감!</div>
            <p>개척력이 부족하면 <strong>▶️ 다음 턴</strong>을 눌러 에너지를 모아요. 황금으로 <strong>⛵ 배·⛰️ 터널</strong> 기술을 배우면 제주도와 울릉도·독도까지 갈 수 있어요!</p>
          </div>
        </div>

        <div class="hint-card">
          <div class="hint-card-title">🕹️ 지도 움직이는 방법</div>
          <p>마우스로 지도를 끌어서 움직이고, 왼쪽의 <strong>➕ 확대 · ➖ 축소 · 🏠 내 수도</strong> 리모컨 버튼을 눌러도 편하게 볼 수 있어요! 게임 기록은 브라우저에 자동으로 저장돼요.</p>
        </div>

        <div class="modal-footer">
          <button id="btn-close-help" class="game-btn game-btn--primary" type="button">알겠어요! 탐험 계속하기 🚀</button>
        </div>
      </div>
    `;
    this.overlay.classList.remove('hidden');
    this.overlay.querySelector('.modal-close')?.addEventListener('click', () => this.close());
    this.overlay.querySelector('#btn-close-help')?.addEventListener('click', () => this.close());
  }

  public openStartModal(allowDismiss = false): void {
    this.clearKeyHandler();
    const saved = this.engine.getState();
    let selectedColorId = saved?.empireColorId || EMPIRE_COLOR_PRESETS[0].id;
    let selectedCapitalId = saved?.capitalId || '서울특별시_서울특별시';

    const capitalMeta = this.engine.cityMap.get(selectedCapitalId);
    const capitalLabel = capitalMeta
      ? `${getCityTrait(capitalMeta.id).emoji} ${capitalMeta.province === capitalMeta.name ? capitalMeta.name : `${capitalMeta.province} ${capitalMeta.name}`}`
      : '🏯 서울특별시';

    this.overlay.innerHTML = `
      <div class="modal-card modal-card--wide">
        <div class="modal-header">
          <div>
            <div class="modal-kicker">🏰 한국 지리 3D 문명 탐험 게임</div>
            <h2 class="modal-title">우리 땅 문명 탐험대를 시작해요!</h2>
          </div>
          ${allowDismiss && saved ? '<button class="modal-close" type="button" aria-label="닫기">✕</button>' : ''}
        </div>

        ${
          saved
            ? `
          <div class="resume-banner">
            <div>
              <div class="resume-title">▶️ 하던 게임 이어서 하기</div>
              <div class="resume-meta">
                <strong>${saved.playerName}</strong> · ${saved.turn}턴 · 내 땅 ${saved.ownedCityIds.length}/${this.engine.cities.length}곳 · ⭐ 별 ${saved.stars}점
              </div>
            </div>
            <button id="btn-resume-game" class="game-btn game-btn--gold" type="button">이어하기 ▶️</button>
          </div>
        `
            : ''
        }

        <div class="start-section">
          <div class="section-label">1. 탐험가 이름과 내 나라 색깔 고르기</div>
          <div class="start-row">
            <input id="input-player-name" class="modal-input" type="text" maxlength="14" value="${saved?.playerName || '지리 탐험가'}" placeholder="내 이름을 적어 보세요" />
            <div class="color-picker" id="empire-color-picker">
              ${EMPIRE_COLOR_PRESETS.map(
                (p) => `
                <button type="button" class="color-chip ${p.id === selectedColorId ? 'active' : ''}" data-color="${p.id}" title="${p.name}">
                  <span style="background:${p.fill};border-color:${p.border}"></span>
                  ${p.name}
                </button>
              `
              ).join('')}
            </div>
          </div>
        </div>

        <div class="start-section">
          <div class="section-label">2. 처음 출발할 수도 고르기 (우리 동네를 검색해 보세요!)</div>
          <div class="starter-selected">고른 수도: <strong id="selected-capital-label">${capitalLabel}</strong></div>
          <div class="starter-search-wrap">
            <input id="starter-city-search" class="modal-input" type="search" placeholder="도시 이름으로 찾기 (예: 강릉, 경주, 성남, 해남, 제주...)" autocomplete="off" />
            <div id="starter-search-results" class="starter-search-results"></div>
          </div>
          <div class="starter-grid">
            ${RECOMMENDED_STARTERS.map((id) => {
              const c = this.engine.cityMap.get(id);
              if (!c) return '';
              const tr = getCityTrait(id);
              return `
                <button type="button" class="starter-pill ${id === selectedCapitalId ? 'active' : ''}" data-city="${id}">
                  <span>${tr.emoji}</span> ${c.shortName}
                </button>
              `;
            }).join('')}
          </div>
        </div>

        <div class="modal-footer modal-footer--split">
          <details class="advanced-save-box">
            <summary>⚙️ 기록 파일 관리 (다른 컴퓨터로 옮길 때)</summary>
            <div class="save-io-group">
              <button id="btn-export-save" class="civ-btn" type="button">📤 기록 파일 저장</button>
              <label class="civ-btn file-btn">
                📥 기록 파일 열기
                <input id="input-import-save" type="file" accept="application/json" hidden />
              </label>
            </div>
          </details>
          <button id="btn-start-new" class="game-btn game-btn--primary" type="button">🏰 이 도시에서 출발하기!</button>
        </div>
      </div>
    `;

    this.overlay.classList.remove('hidden');

    this.overlay.querySelector('.modal-close')?.addEventListener('click', () => this.close());

    this.overlay.querySelector('#btn-resume-game')?.addEventListener('click', () => {
      if (saved) {
        this.close();
        this.callbacks.onStartOrResume(saved.capitalId);
      }
    });

    const selectedLabelEl = this.overlay.querySelector('#selected-capital-label') as HTMLElement;
    const setCapital = (cityId: string) => {
      selectedCapitalId = cityId;
      const c = this.engine.cityMap.get(cityId);
      if (c) {
        const tr = getCityTrait(cityId);
        selectedLabelEl.textContent = `${tr.emoji} ${c.province === c.name ? c.name : `${c.province} ${c.name}`} — ${tr.nickname}`;
      }
      this.overlay.querySelectorAll('.starter-pill').forEach((btn) => {
        btn.classList.toggle('active', (btn as HTMLElement).dataset.city === cityId);
      });
    };

    this.overlay.querySelectorAll('.color-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedColorId = (btn as HTMLElement).dataset.color || 'gold';
        this.overlay.querySelectorAll('.color-chip').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    this.overlay.querySelectorAll('.starter-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = (btn as HTMLElement).dataset.city;
        if (id) setCapital(id);
      });
    });

    const searchInput = this.overlay.querySelector('#starter-city-search') as HTMLInputElement;
    const searchRes = this.overlay.querySelector('#starter-search-results') as HTMLDivElement;
    searchInput.addEventListener('input', () => {
      const q = searchInput.value.trim();
      if (!q) {
        searchRes.innerHTML = '';
        searchRes.classList.remove('open');
        return;
      }
      const matches = this.engine.cities
        .filter((c) => c.name.includes(q) || c.shortName.includes(q) || c.province.includes(q))
        .slice(0, 6);
      if (matches.length === 0) {
        searchRes.innerHTML = '';
        searchRes.classList.remove('open');
        return;
      }
      searchRes.innerHTML = matches
        .map((c) => {
          const tr = getCityTrait(c.id);
          return `<button type="button" class="search-item" data-city="${c.id}"><span>${tr.emoji}</span><span class="search-name">${c.name}</span><span class="search-prov">${c.province}</span></button>`;
        })
        .join('');
      searchRes.classList.add('open');
      searchRes.querySelectorAll('.search-item').forEach((el) => {
        el.addEventListener('click', () => {
          const cid = (el as HTMLElement).dataset.city;
          if (cid) {
            setCapital(cid);
            searchInput.value = '';
            searchRes.innerHTML = '';
            searchRes.classList.remove('open');
          }
        });
      });
    });

    this.overlay.querySelector('#btn-export-save')?.addEventListener('click', () => {
      exportSaveAsJson(this.engine.getState(), this.engine.getPokedex());
      this.showToast('📤 기록 파일 저장 완료!', '내 컴퓨터에 탐험 기록 파일이 저장되었어요.', 'info');
    });

    const importInput = this.overlay.querySelector('#input-import-save') as HTMLInputElement;
    importInput.addEventListener('change', async () => {
      const file = importInput.files?.[0];
      if (!file) return;
      const text = await file.text();
      const bundle = parseImportedSave(text);
      if (!bundle) {
        this.showToast('불러오기 실패', '올바른 탐험 기록 파일이 아니에요.', 'info');
        return;
      }
      this.engine.restoreImportedBundle(bundle.game, bundle.pokedex);
      this.callbacks.onGameStateChanged();
      this.showToast('📥 기록 불러오기 성공!', '저장해 둔 탐험 기록을 복원했어요.', 'success');
      if (bundle.game) {
        this.close();
        this.callbacks.onStartOrResume(bundle.game.capitalId);
      }
    });

    this.overlay.querySelector('#btn-start-new')?.addEventListener('click', () => {
      const nameInput = this.overlay.querySelector('#input-player-name') as HTMLInputElement;
      const st = this.engine.startNewGame(nameInput.value, selectedColorId, selectedCapitalId);
      soundEngine.playConquer();
      this.close();
      this.callbacks.onStartOrResume(st.capitalId);
      const tr = getCityTrait(selectedCapitalId);
      this.showToast(
        `${tr.emoji} 새 탐험이 시작되었어요!`,
        `주변에 파랗게 빛나는 🧭 이웃 도시를 눌러 첫 퀴즈에 도전해 보세요!`,
        'gold'
      );
    });
  }

  public openConquestModal(city: CityMeta): void {
    this.clearKeyHandler();
    const state = this.engine.getState();
    if (!state) return;
    soundEngine.setDucked(true);
    soundEngine.playModalOpen();

    const trait = getCityTrait(city.id);
    const cost = this.engine.getConquestCost(city.id);
    const cityFullName =
      city.province === city.name ? city.name : `${city.province} ${city.name}`;

    if (cost.lockedByTech) {
      const tech = TECH_TREE.find((t) => t.id === cost.lockedByTech);
      this.overlay.innerHTML = `
        <div class="modal-card">
          <div class="modal-header">
            <div>
              <div class="modal-kicker">⛵ 바다 건너 섬 탐험 안내</div>
              <h2 class="modal-title">${trait.emoji} ${cityFullName}</h2>
            </div>
            <button class="modal-close" type="button" aria-label="닫기">✕</button>
          </div>
          <p class="modal-lead">
            <strong>${city.name}</strong>은(는) 배를 타고 바다를 건너야 갈 수 있어요!<br/>
            먼저 <strong>${tech?.emoji} ${tech?.name}</strong> 기술을 배우면 멋진 바닷길이 열려요.
          </p>
          <div class="hint-card">
            <div class="hint-card-title">💡 미리 알아두는 지리 상식</div>
            <p>${tech?.geoLesson || ''}</p>
          </div>
          <div class="modal-footer">
            <button id="btn-goto-tech" class="game-btn game-btn--gold" type="button">🔬 기술 연구소 열기</button>
          </div>
        </div>
      `;
      this.overlay.classList.remove('hidden');
      this.overlay.querySelector('.modal-close')?.addEventListener('click', () => this.close());
      this.overlay.querySelector('#btn-goto-tech')?.addEventListener('click', () => {
        this.openTechModal();
      });
      return;
    }

    const quiz = generateCityQuiz(city, this.engine.cities);
    let usedHint = false;
    let answered = false;
    let isCorrectAnswer = false;

    const renderActionFooter = () => {
      const st = this.engine.getState();
      if (!st) return '';
      if (!answered) {
        return `<div class="quiz-foot-tip">정답을 맞히면 개척력이 <strong>${cost.baseEp}⚡ → ${cost.quizEp}⚡ (반값 할인!)</strong>으로 줄어들어요!</div>`;
      }
      const neededEp = isCorrectAnswer ? cost.quizEp : cost.baseEp;
      const canAfford = st.ep >= neededEp;
      const canConvert = st.gold >= 15;

      return `
        <div class="conquest-actions">
          ${
            canAfford
              ? `<button id="btn-confirm-conquer" class="game-btn game-btn--primary" type="button">
                  🚩 ${isCorrectAnswer ? '반값 할인으로 내 땅 만들기!' : '일반 개척으로 내 땅 만들기'} (-${neededEp} ⚡)
                </button>`
              : `<div class="ep-shortage">
                  <span>⚡ 개척력이 ${neededEp - st.ep} 부족해요 (지금 ${st.ep}⚡)</span>
                  ${
                    canConvert
                      ? '<button id="btn-gold-boost" class="game-btn game-btn--gold" type="button">💰 황금 15 → ⚡ 개척력 +15 바꾸기</button>'
                      : '<button id="btn-close-need-turn" class="civ-btn" type="button">닫고 [다음 턴]에서 모으기</button>'
                  }
                </div>`
          }
        </div>
      `;
    };

    const bindFooterEvents = () => {
      this.overlay.querySelector('#btn-confirm-conquer')?.addEventListener('click', () => {
        const mode = isCorrectAnswer
          ? usedHint
            ? 'quiz_with_hint'
            : 'quiz_no_hint'
          : 'normal';
        const outcome = this.engine.conquerCity(city.id, mode);
        if (outcome) {
          this.close();
          this.callbacks.onConquestComplete(outcome);
        }
      });

      this.overlay.querySelector('#btn-gold-boost')?.addEventListener('click', () => {
        if (this.engine.convertGoldToEp(15, 15)) {
          soundEngine.playGoldConvert();
          this.callbacks.onGameStateChanged();
          const foot = this.overlay.querySelector('#quiz-footer') as HTMLElement;
          foot.innerHTML = renderActionFooter();
          bindFooterEvents();
        }
      });

      this.overlay.querySelector('#btn-close-need-turn')?.addEventListener('click', () => {
        this.close();
      });
    };

    this.overlay.innerHTML = `
      <div class="modal-card">
        <div class="modal-header">
          <div>
            <div class="modal-kicker">🧭 이웃 도시 탐험 & 지리 퀴즈</div>
            <h2 class="modal-title">${cityFullName}</h2>
          </div>
          <button class="modal-close" type="button" aria-label="닫기">✕</button>
        </div>

        <div class="cost-strip">
          <span>기본 필요: <strong>⚡ ${cost.baseEp}</strong></span>
          <span>퀴즈 맞히면: <strong class="text-mint">⚡ ${cost.quizEp} (반값!)</strong></span>
          <span>내 개척력: <strong>⚡ ${state.ep}</strong></span>
        </div>

        ${
          cost.hasMountainPenalty
            ? '<div class="mountain-warn">⛰️ 높은 산이 많은 지역이에요! <strong>산악 터널 기술</strong>을 배우면 개척력이 훨씬 적게 들어요.</div>'
            : ''
        }

        <div class="hint-toggle-row">
          <button id="btn-show-hint" class="civ-btn hint-cta-btn" type="button">📖 모르겠어요! 지리 이야기 먼저 읽고 풀기</button>
          <span class="hint-note">힌트 없이 맞히면 💰 황금 +15 보너스!</span>
        </div>

        <div id="hint-card-box" class="hint-card hidden">
          <div class="hint-card-title">${trait.emoji} ${city.name} — ${trait.nickname}</div>
          <div class="hint-specialty">✨ 대표 키워드: ${trait.specialty}</div>
          <p>${trait.story}</p>
        </div>

        <div class="quiz-prompt">${quiz.prompt}</div>

        <div class="quiz-options" id="quiz-options">
          ${quiz.options
            .map(
              (opt, idx) => `
            <button type="button" class="quiz-option" data-idx="${idx}">
              <span class="quiz-num">${idx + 1}</span>
              <div class="quiz-opt-body">
                <div class="quiz-opt-main">${opt.label}</div>
                <div class="quiz-opt-sub">${opt.sublabel}</div>
              </div>
            </button>
          `
            )
            .join('')}
        </div>

        <div id="quiz-feedback" class="quiz-feedback hidden"></div>
        <div id="quiz-footer" class="modal-footer">${renderActionFooter()}</div>
      </div>
    `;

    this.overlay.classList.remove('hidden');
    this.overlay.querySelector('.modal-close')?.addEventListener('click', () => this.close());

    const hintBtn = this.overlay.querySelector('#btn-show-hint') as HTMLButtonElement;
    const hintBox = this.overlay.querySelector('#hint-card-box') as HTMLDivElement;
    hintBtn.addEventListener('click', () => {
      usedHint = true;
      soundEngine.playHint();
      hintBox.classList.remove('hidden');
      hintBtn.disabled = true;
      hintBtn.textContent = '📖 지리 이야기를 읽었어요! 이제 정답을 골라 보세요';
    });

    const feedbackEl = this.overlay.querySelector('#quiz-feedback') as HTMLDivElement;
    const footerEl = this.overlay.querySelector('#quiz-footer') as HTMLDivElement;

    const pickOption = (idx: number) => {
      if (answered) return;
      answered = true;
      const picked = quiz.options[idx];
      if (!picked) return;
      isCorrectAnswer = picked.isCorrect;
      if (isCorrectAnswer) soundEngine.playQuizCorrect();
      else soundEngine.playQuizWrong();

      this.overlay.querySelectorAll('.quiz-option').forEach((b, i) => {
        (b as HTMLButtonElement).disabled = true;
        if (quiz.options[i].isCorrect) b.classList.add('correct');
        else if (i === idx) b.classList.add('wrong');
      });

      hintBox.classList.remove('hidden');
      feedbackEl.classList.remove('hidden');
      feedbackEl.className = `quiz-feedback ${isCorrectAnswer ? 'quiz-feedback--ok' : 'quiz-feedback--miss'}`;
      feedbackEl.innerHTML = isCorrectAnswer
        ? `<strong>🎉 정답이에요! (${usedHint ? '💰 황금 +8 · ⭐ 별 +2' : '노힌트 대성공! 💰 황금 +15 · ⭐ 별 +3'})</strong><p>${quiz.explanation}</p>`
        : `<strong>💡 아쉽지만 좋은 공부였어요!</strong><p>${quiz.explanation}</p>`;

      footerEl.innerHTML = renderActionFooter();
      bindFooterEvents();
    };

    this.overlay.querySelectorAll('.quiz-option').forEach((btn) => {
      btn.addEventListener('click', () => {
        pickOption(Number((btn as HTMLElement).dataset.idx));
      });
    });

    // Keyboard 1 / 2 / 3 quick answer support
    this.activeKeyHandler = (e: KeyboardEvent) => {
      if (answered) return;
      if (e.key === '1' || e.key === '2' || e.key === '3') {
        pickOption(Number(e.key) - 1);
      }
    };
    window.addEventListener('keydown', this.activeKeyHandler);
  }

  public openTechModal(): void {
    this.clearKeyHandler();
    const state = this.engine.getState();
    if (!state) return;
    soundEngine.setDucked(true);
    soundEngine.playModalOpen();

    const renderBody = () => {
      const st = this.engine.getState()!;
      return `
        <div class="modal-card modal-card--wide">
          <div class="modal-header">
            <div>
              <div class="modal-kicker">🔬 지리 · 교통 발명품 연구소</div>
              <h2 class="modal-title">내가 모은 황금: 💰 ${st.gold}</h2>
            </div>
            <button class="modal-close" type="button" aria-label="닫기">✕</button>
          </div>

          <div class="tech-grid">
            ${TECH_TREE.map((tech) => {
              const unlocked = this.engine.hasTech(tech.id);
              const reqMet = !tech.requires || this.engine.hasTech(tech.requires);
              const canBuy = !unlocked && reqMet && st.gold >= tech.costGold;
              const reqDef = tech.requires
                ? TECH_TREE.find((t) => t.id === tech.requires)
                : null;

              return `
                <div class="tech-card ${unlocked ? 'tech-card--done' : ''}">
                  <div class="tech-card-top">
                    <span class="tech-emoji">${tech.emoji}</span>
                    <div>
                      <div class="tech-name">${tech.name}</div>
                      <div class="tech-sub">${tech.subtitle}</div>
                    </div>
                  </div>
                  <div class="tech-effect">✨ ${tech.effectSummary}</div>
                  <p class="tech-lesson">${tech.geoLesson}</p>
                  <div class="tech-action">
                    ${
                      unlocked
                        ? '<span class="tech-done-badge">✓ 이미 배웠어요!</span>'
                        : !reqMet
                          ? `<span class="tech-lock-badge">🔒 먼저 '${reqDef?.name}'을 배워야 해요</span>`
                          : `<button type="button" class="game-btn ${canBuy ? 'game-btn--gold' : ''}" data-tech="${tech.id}" ${canBuy ? '' : 'disabled'}>
                              💰 황금 ${tech.costGold}으로 배우기
                            </button>`
                    }
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    };

    const mount = () => {
      this.overlay.innerHTML = renderBody();
      this.overlay.classList.remove('hidden');
      this.overlay.querySelector('.modal-close')?.addEventListener('click', () => this.close());
      this.overlay.querySelectorAll('[data-tech]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const tid = (btn as HTMLElement).dataset.tech as TechId;
          if (this.engine.unlockTech(tid)) {
            const def = TECH_TREE.find((t) => t.id === tid);
            soundEngine.playTechUnlock();
            this.callbacks.onGameStateChanged();
            this.showToast(`${def?.emoji} ${def?.name} 완성!`, def?.effectSummary || '', 'gold');
            mount();
          }
        });
      });
    };

    mount();
  }

  public openPokedexModal(): void {
    this.clearKeyHandler();
    soundEngine.setDucked(true);
    soundEngine.playModalOpen();
    const dex = this.engine.getPokedex();
    const discovered = new Set(dex.discoveredCityIds);
    const mastered = new Set(dex.masteredProvinces);
    const provinces = Array.from(this.engine.provincesMap.keys());
    let activeProv = 'ALL';

    const mount = () => {
      const filtered =
        activeProv === 'ALL'
          ? this.engine.cities
          : this.engine.cities.filter((c) => c.province === activeProv);

      const pct = Math.round((discovered.size / this.engine.cities.length) * 100);

      this.overlay.innerHTML = `
        <div class="modal-card modal-card--xl">
          <div class="modal-header">
            <div>
              <div class="modal-kicker">📖 대한민국 지리 도감 & 시·도 마스터 배지</div>
              <h2 class="modal-title">모은 도시 카드: ${discovered.size} / ${this.engine.cities.length}곳 (${pct}%)</h2>
            </div>
            <button class="modal-close" type="button" aria-label="닫기">✕</button>
          </div>

          <div class="dex-progress-bar">
            <div class="dex-progress-fill" style="width:${pct}%"></div>
          </div>

          <div class="badge-shelf">
            ${provinces
              .map((p) => {
                const isDone = mastered.has(p);
                const shortP = p.replace(/(특별자치도|특별자치시|특별시|광역시|도)$/, '');
                return `<span class="prov-badge ${isDone ? 'prov-badge--done' : ''}" title="${p}">${isDone ? '🏅' : '🔒'} ${shortP}</span>`;
              })
              .join('')}
          </div>

          <div class="dex-tabs">
            <button type="button" class="civ-btn ${activeProv === 'ALL' ? 'active' : ''}" data-prov="ALL">전체 (${this.engine.cities.length})</button>
            ${provinces
              .map((p) => {
                const cnt = this.engine.provincesMap.get(p)?.length || 0;
                const shortP = p.replace(/(특별자치도|특별자치시|특별시|광역시|도)$/, '');
                return `<button type="button" class="civ-btn ${activeProv === p ? 'active' : ''}" data-prov="${p}">${shortP} (${cnt})</button>`;
              })
              .join('')}
          </div>

          <div class="dex-grid">
            ${filtered
              .map((c) => {
                const isFound = discovered.has(c.id);
                const tr = getCityTrait(c.id);
                if (!isFound) {
                  return `
                    <div class="dex-card dex-card--locked">
                      <div class="dex-emoji">❓</div>
                      <div class="dex-name">${c.shortName}</div>
                      <div class="dex-prov">${c.province}</div>
                      <div class="dex-story">아직 안 가본 도시예요! 지도에서 개척해 카드를 열어 보세요.</div>
                    </div>
                  `;
                }
                return `
                  <div class="dex-card dex-card--clickable" data-showcase="${c.id}">
                    <div class="dex-thumb-wrap">
                      <img
                        class="dex-thumb"
                        src="${getPrimaryCityPhoto(c.id)?.url || FALLBACK_MEDIA_URL}"
                        alt="${c.name}"
                        loading="lazy"
                        onerror="this.onerror=null;this.src='${FALLBACK_MEDIA_URL}'"
                      />
                      <span class="dex-thumb-badge">${tr.emoji} ${getCityMedia(c.id).length}장</span>
                    </div>
                    <div class="dex-card-head">
                      <div>
                        <div class="dex-name">${c.name}</div>
                        <div class="dex-prov">${c.province}</div>
                      </div>
                      <button type="button" class="dex-fly-btn" data-fly="${c.id}" title="지도에서 위치 보기">📍</button>
                    </div>
                    <div class="dex-nick">${tr.nickname}</div>
                    <div class="dex-spec">✨ ${tr.specialty}</div>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>
      `;

      this.overlay.classList.remove('hidden');
      this.overlay.querySelector('.modal-close')?.addEventListener('click', () => this.close());
      this.overlay.querySelectorAll('[data-prov]').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeProv = (btn as HTMLElement).dataset.prov || 'ALL';
          mount();
        });
      });
      this.overlay.querySelectorAll('[data-fly]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const cid = (btn as HTMLElement).dataset.fly;
          if (cid) {
            this.close();
            this.callbacks.onFlyToCity(cid);
          }
        });
      });
      this.overlay.querySelectorAll('[data-showcase]').forEach((card) => {
        card.addEventListener('click', () => {
          const cid = (card as HTMLElement).dataset.showcase;
          const city = cid ? this.engine.cityMap.get(cid) : undefined;
          if (city) {
            this.openCityShowcaseModal(city);
          }
        });
      });
    };

    mount();
  }

  /**
   * Photo-first City Showcase Modal ('도시 사진관') shown when re-clicking
   * a conquered city, opening from the bottom-right city card, or clicking a Pokedex card.
   */
  public openCityShowcaseModal(city: CityMeta, navPoolIds?: string[]): void {
    this.clearKeyHandler();
    soundEngine.setDucked(true);
    soundEngine.playModalOpen();

    const trait = getCityTrait(city.id);
    const mediaList = getCityMedia(city.id);
    const items =
      mediaList.length > 0
        ? mediaList
        : [
            {
              url: FALLBACK_MEDIA_URL,
              title: `${city.name} 풍경`,
              caption: trait.story,
              credit: 'Atlas Civil Educational Illustration',
              license: 'AI 교육 일러스트',
            },
          ];

    const summary = this.callbacks.resolveCityTerrainSummary(city.id);
    const totalLand = Math.max(
      1,
      summary.MOUNTAIN + summary.HILLS + summary.PLAINS + summary.GRASSLAND
    );
    const pctMtn = Math.round((summary.MOUNTAIN / totalLand) * 100);
    const pctHill = Math.round((summary.HILLS / totalLand) * 100);
    const pctFlat = Math.max(0, 100 - pctMtn - pctHill);

    const specTags = trait.specialty
      .split('·')
      .map((s) => s.trim())
      .filter(Boolean);

    const bonusText =
      trait.bonusKind === 'ep'
        ? `⚡ 개척력 +${trait.bonusAmount} / 턴`
        : `💰 황금 +${trait.bonusAmount} / 턴`;

    const pool =
      navPoolIds && navPoolIds.length > 1
        ? navPoolIds
        : this.engine.getState()?.ownedCityIds || this.engine.cities.map((c) => c.id);
    const curPoolIdx = pool.indexOf(city.id);
    const hasNav = pool.length > 1 && curPoolIdx >= 0;
    const prevCityId = hasNav ? pool[(curPoolIdx - 1 + pool.length) % pool.length] : null;
    const nextCityId = hasNav ? pool[(curPoolIdx + 1) % pool.length] : null;
    const prevCity = prevCityId ? this.engine.cityMap.get(prevCityId) : null;
    const nextCity = nextCityId ? this.engine.cityMap.get(nextCityId) : null;

    const fullTitle =
      city.province === city.name ? city.name : `${city.province} ${city.name}`;

    let activeIdx = 0;

    const render = () => {
      const cur = items[activeIdx];
      this.overlay.innerHTML = `
        <div class="modal-card modal-card--wide showcase-modal">
          <div class="modal-header showcase-header">
            <div class="showcase-title-group">
              <span class="showcase-emoji">${trait.emoji}</span>
              <div>
                <div class="modal-kicker">🖼️ 도시 사진관 · ${city.province}</div>
                <h2 class="modal-title">${fullTitle}</h2>
              </div>
            </div>
            <button class="modal-close" type="button" aria-label="닫기">✕</button>
          </div>

          <div class="photo-stage">
            <img
              id="showcase-hero-img"
              class="photo-hero"
              src="${cur.url}"
              alt="${cur.title}"
              onerror="this.onerror=null;this.src='${FALLBACK_MEDIA_URL}'"
            />
            <div class="photo-overlay-top">
              <span class="photo-tag">📸 ${cur.title}</span>
              <span class="photo-counter">${activeIdx + 1} / ${items.length}</span>
            </div>
            ${
              items.length > 1
                ? `
              <button id="btn-photo-prev" class="photo-nav photo-nav--prev" type="button" aria-label="이전 사진">◀</button>
              <button id="btn-photo-next" class="photo-nav photo-nav--next" type="button" aria-label="다음 사진">▶</button>
            `
                : ''
            }
            <div class="photo-caption-bar">${cur.caption}</div>
          </div>

          ${
            items.length > 1
              ? `
            <div class="photo-filmstrip">
              ${items
                .map(
                  (it, i) => `
                <button type="button" class="film-thumb ${i === activeIdx ? 'active' : ''}" data-photo-idx="${i}">
                  <img src="${it.url}" alt="${it.title}" onerror="this.onerror=null;this.src='${FALLBACK_MEDIA_URL}'" />
                  <span>${it.title}</span>
                </button>
              `
                )
                .join('')}
            </div>
          `
              : ''
          }

          <div class="showcase-nickname">✨ "${trait.nickname}"</div>
          <p class="showcase-story">${trait.story}</p>

          <div class="showcase-infographic">
            <div class="info-tile">
              <div class="info-tile-label">🎁 대표 자랑거리</div>
              <div class="spec-chip-list">
                ${specTags.map((t) => `<span class="spec-chip">#${t}</span>`).join('')}
              </div>
            </div>
            <div class="info-tile">
              <div class="info-tile-label">⛰️ 땅의 생김새 (${city.tileCount}칸)</div>
              <div class="terrain-bar" title="높은 산 ${pctMtn}% · 언덕 ${pctHill}% · 들판 ${pctFlat}%">
                ${pctMtn > 0 ? `<span class="tbar-mtn" style="width:${pctMtn}%"></span>` : ''}
                ${pctHill > 0 ? `<span class="tbar-hill" style="width:${pctHill}%"></span>` : ''}
                ${pctFlat > 0 ? `<span class="tbar-flat" style="width:${pctFlat}%"></span>` : ''}
              </div>
              <div class="terrain-bar-legend">
                <span>산 ${pctMtn}%</span>
                <span>언덕 ${pctHill}%</span>
                <span>들판 ${pctFlat}%</span>
              </div>
            </div>
            <div class="info-tile">
              <div class="info-tile-label">🌟 내 도시 보너스</div>
              <div class="info-bonus-val">${bonusText}</div>
            </div>
          </div>

          <div class="photo-credit">
            📷 출처: ${cur.credit} (${cur.license})
            ${
              cur.sourceUrl
                ? ` · <a href="${cur.sourceUrl}" target="_blank" rel="noopener noreferrer">원본 정보 보기</a>`
                : ''
            }
          </div>

          <div class="modal-footer modal-footer--split">
            <div class="showcase-city-nav">
              ${
                prevCity
                  ? `<button id="btn-prev-city" class="civ-btn" type="button">◀ ${prevCity.shortName}</button>`
                  : ''
              }
              ${
                nextCity
                  ? `<button id="btn-next-city" class="civ-btn" type="button">${nextCity.shortName} ▶</button>`
                  : ''
              }
            </div>
            <button id="btn-showcase-close" class="game-btn game-btn--primary" type="button">🗺️ 지도로 돌아가기</button>
          </div>
        </div>
      `;

      this.overlay.classList.remove('hidden');
      this.overlay.querySelector('.modal-close')?.addEventListener('click', () => this.close());
      this.overlay.querySelector('#btn-showcase-close')?.addEventListener('click', () => this.close());

      this.overlay.querySelector('#btn-photo-prev')?.addEventListener('click', () => {
        soundEngine.playClick();
        activeIdx = (activeIdx - 1 + items.length) % items.length;
        render();
      });
      this.overlay.querySelector('#btn-photo-next')?.addEventListener('click', () => {
        soundEngine.playClick();
        activeIdx = (activeIdx + 1) % items.length;
        render();
      });
      this.overlay.querySelectorAll('[data-photo-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          soundEngine.playClick();
          activeIdx = Number((btn as HTMLElement).dataset.photoIdx);
          render();
        });
      });

      this.overlay.querySelector('#btn-prev-city')?.addEventListener('click', () => {
        if (prevCity) {
          this.callbacks.onFlyToCity(prevCity.id);
          this.openCityShowcaseModal(prevCity, pool);
        }
      });
      this.overlay.querySelector('#btn-next-city')?.addEventListener('click', () => {
        if (nextCity) {
          this.callbacks.onFlyToCity(nextCity.id);
          this.openCityShowcaseModal(nextCity, pool);
        }
      });
    };

    render();

    this.activeKeyHandler = (e: KeyboardEvent) => {
      if (items.length <= 1) return;
      if (e.key === 'ArrowLeft') {
        soundEngine.playClick();
        activeIdx = (activeIdx - 1 + items.length) % items.length;
        render();
      } else if (e.key === 'ArrowRight') {
        soundEngine.playClick();
        activeIdx = (activeIdx + 1) % items.length;
        render();
      }
    };
    window.addEventListener('keydown', this.activeKeyHandler);
  }
}

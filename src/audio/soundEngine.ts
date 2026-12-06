const AUDIO_STORAGE_KEY = 'atlas_civil_audio_v1';

export interface AudioSettings {
  bgmEnabled: boolean;
  sfxEnabled: boolean;
  bgmVolume: number; // 0.0 ~ 1.0
  sfxVolume: number; // 0.0 ~ 1.0
}

const DEFAULT_SETTINGS: AudioSettings = {
  bgmEnabled: true,
  sfxEnabled: true,
  bgmVolume: 0.55,
  sfxVolume: 0.75,
};

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// 8 chords x 2 bars = 16-bar uplifting C-major pentatonic (평조) progression
const CHORD_PROGRESSION: number[][] = [
  [48, 55, 60, 64, 67], // Cmaj9
  [47, 55, 59, 62, 64], // G6/B
  [45, 52, 57, 60, 64], // Am7
  [41, 48, 53, 57, 60], // Fmaj7
  [40, 48, 55, 60, 64], // C/E
  [38, 45, 50, 57, 60], // Dm7
  [41, 48, 53, 55, 60], // Fadd9
  [43, 50, 55, 59, 62], // G
];

// Gayageum plucked arpeggio patterns (index into chord tones, -1 = rest)
const GAYA_PATTERN_A = [0, 2, 3, 4, 2, 3, 4, -1, 1, 2, 4, 3, 2, -1, 3, 2];
const GAYA_PATTERN_B = [0, 3, 2, 4, -1, 3, 2, 1, 0, 2, 4, -1, 3, 2, 1, -1];

// 16-bar Korean pentatonic (C5=72, D5=74, E5=76, G5=79, A5=81, C6=84) flute melody
// Each entry: [eighthStepIn128, midiNote, durationInEighths]
const FLUTE_MELODY: ReadonlyArray<[number, number, number]> = [
  // Bars 5-8 (steps 32..63)
  [32, 76, 3], [35, 79, 1], [36, 81, 2], [38, 79, 2],
  [40, 76, 3], [43, 74, 1], [44, 72, 4],
  [48, 74, 2], [50, 76, 2], [52, 79, 3], [55, 76, 1],
  [56, 74, 2], [58, 72, 2], [60, 74, 4],
  // Bars 9-12 (steps 64..95)
  [64, 79, 3], [67, 81, 1], [68, 84, 3], [71, 81, 1],
  [72, 79, 2], [74, 76, 2], [76, 74, 4],
  [80, 72, 2], [82, 74, 2], [84, 76, 2], [86, 79, 2],
  [88, 81, 3], [91, 79, 1], [92, 76, 4],
  // Bars 13-16 (steps 96..127)
  [96, 81, 2], [98, 79, 2], [100, 76, 2], [102, 74, 2],
  [104, 72, 3], [107, 74, 1], [108, 76, 4],
  [112, 79, 2], [114, 76, 2], [116, 74, 2], [118, 76, 2],
  [120, 74, 4], [124, 72, 4],
];

const FLUTE_MAP = new Map<number, [number, number]>(
  FLUTE_MELODY.map(([step, note, dur]) => [step, [note, dur]])
);

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterComp: DynamicsCompressorNode | null = null;
  private bgmGain: GainNode | null = null;
  private bgmDuckGain: GainNode | null = null;
  private bgmDuckFilter: BiquadFilterNode | null = null;
  private bgmReverbSend: GainNode | null = null;
  private sfxGain: GainNode | null = null;

  private settings: AudioSettings;
  private isUnlocked = false;
  private isDucked = false;
  private mode: 'game' | 'vs' | 'atlas' = 'game';

  private seqTimer: number | null = null;
  private nextNoteTime = 0;
  private currentStep = 0;
  private loopCount = 0;
  private lastHoverAt = 0;

  private readonly eighthSec = 60 / 92 / 2;

  constructor() {
    this.settings = this.loadSettings();

    const unlockHandler = () => {
      this.unlock();
    };
    window.addEventListener('pointerdown', unlockHandler, { passive: true });
    window.addEventListener('keydown', unlockHandler, { passive: true });
    window.addEventListener('touchstart', unlockHandler, { passive: true });

    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) {
        void this.ctx.suspend();
      } else if (this.isUnlocked) {
        void this.ctx.resume();
      }
    });
  }

  private loadSettings(): AudioSettings {
    try {
      const raw = window.localStorage.getItem(AUDIO_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AudioSettings>;
        return {
          bgmEnabled: typeof parsed.bgmEnabled === 'boolean' ? parsed.bgmEnabled : DEFAULT_SETTINGS.bgmEnabled,
          sfxEnabled: typeof parsed.sfxEnabled === 'boolean' ? parsed.sfxEnabled : DEFAULT_SETTINGS.sfxEnabled,
          bgmVolume: typeof parsed.bgmVolume === 'number' ? Math.max(0, Math.min(1, parsed.bgmVolume)) : DEFAULT_SETTINGS.bgmVolume,
          sfxVolume: typeof parsed.sfxVolume === 'number' ? Math.max(0, Math.min(1, parsed.sfxVolume)) : DEFAULT_SETTINGS.sfxVolume,
        };
      }
    } catch {
      // ignore storage errors
    }
    return { ...DEFAULT_SETTINGS };
  }

  private saveSettings(): void {
    try {
      window.localStorage.setItem(AUDIO_STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // ignore
    }
  }

  public getSettings(): AudioSettings {
    return { ...this.settings };
  }

  public updateSettings(partial: Partial<AudioSettings>): AudioSettings {
    this.settings = { ...this.settings, ...partial };
    this.saveSettings();
    this.applyMixerGains();
    if (this.settings.bgmEnabled && this.isUnlocked) {
      this.startSequencer();
    } else if (!this.settings.bgmEnabled) {
      this.stopSequencer();
    }
    return this.getSettings();
  }

  public setMode(mode: 'game' | 'vs' | 'atlas'): void {
    this.mode = mode;
  }

  public setDucked(ducked: boolean): void {
    this.isDucked = ducked;
    if (!this.ctx || !this.bgmDuckGain || !this.bgmDuckFilter) return;
    const now = this.ctx.currentTime;
    this.bgmDuckGain.gain.setTargetAtTime(ducked ? 0.42 : 1.0, now, 0.14);
    this.bgmDuckFilter.frequency.setTargetAtTime(ducked ? 1200 : 18000, now, 0.14);
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    // Master dynamics compressor prevents clipping during big fanfares
    this.masterComp = ctx.createDynamicsCompressor();
    this.masterComp.threshold.value = -14;
    this.masterComp.knee.value = 18;
    this.masterComp.ratio.value = 4;
    this.masterComp.attack.value = 0.006;
    this.masterComp.release.value = 0.2;
    this.masterComp.connect(ctx.destination);

    // BGM bus: voices -> duckFilter -> duckGain -> bgmGain -> (dry + delay reverb) -> masterComp
    this.bgmDuckFilter = ctx.createBiquadFilter();
    this.bgmDuckFilter.type = 'lowpass';
    this.bgmDuckFilter.frequency.value = this.isDucked ? 1200 : 18000;

    this.bgmDuckGain = ctx.createGain();
    this.bgmDuckGain.gain.value = this.isDucked ? 0.42 : 1.0;

    this.bgmGain = ctx.createGain();
    this.bgmDuckFilter.connect(this.bgmDuckGain);
    this.bgmDuckGain.connect(this.bgmGain);
    this.bgmGain.connect(this.masterComp);

    // Warm airy delay-reverb send for acoustic Korean instruments
    const delay = ctx.createDelay(1.0);
    delay.delayTime.value = 0.26;
    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 2100;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.24;
    const wetGain = ctx.createGain();
    wetGain.gain.value = 0.22;

    this.bgmReverbSend = ctx.createGain();
    this.bgmReverbSend.gain.value = 1.0;
    this.bgmGain.connect(this.bgmReverbSend);
    this.bgmReverbSend.connect(delay);
    delay.connect(delayFilter);
    delayFilter.connect(feedback);
    feedback.connect(delay);
    delayFilter.connect(wetGain);
    wetGain.connect(this.masterComp);

    // SFX bus
    this.sfxGain = ctx.createGain();
    this.sfxGain.connect(this.masterComp);

    this.applyMixerGains();
    return ctx;
  }

  private applyMixerGains(): void {
    if (!this.ctx || !this.bgmGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const bgmTarget = this.settings.bgmEnabled ? this.settings.bgmVolume * 0.42 : 0;
    const sfxTarget = this.settings.sfxEnabled ? this.settings.sfxVolume * 0.72 : 0;
    this.bgmGain.gain.setTargetAtTime(bgmTarget, now, 0.06);
    this.sfxGain.gain.setTargetAtTime(sfxTarget, now, 0.03);
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    if (!this.isUnlocked) {
      this.isUnlocked = true;
      if (this.settings.bgmEnabled) {
        this.startSequencer();
      }
    }
  }

  private startSequencer(): void {
    if (this.seqTimer !== null || !this.ctx) return;
    this.nextNoteTime = this.ctx.currentTime + 0.12;
    this.seqTimer = window.setInterval(() => this.scheduleLookahead(), 110);
  }

  private stopSequencer(): void {
    if (this.seqTimer !== null) {
      window.clearInterval(this.seqTimer);
      this.seqTimer = null;
    }
  }

  private scheduleLookahead(): void {
    if (!this.ctx || !this.settings.bgmEnabled || this.ctx.state !== 'running') return;
    const horizon = this.ctx.currentTime + 0.28;
    while (this.nextNoteTime < horizon) {
      this.scheduleStep(this.currentStep, this.nextNoteTime);
      this.nextNoteTime += this.eighthSec;
      this.currentStep = (this.currentStep + 1) % 128;
      if (this.currentStep === 0) this.loopCount++;
    }
  }

  private scheduleStep(step: number, time: number): void {
    const chordIndex = Math.floor(step / 16) % CHORD_PROGRESSION.length;
    const stepInChord = step % 16;
    const chord = CHORD_PROGRESSION[chordIndex];

    // 1. Warm orchestral strings pad every 2 bars (16 eighth-notes)
    if (stepInChord === 0) {
      this.playPadChord(chord, time, this.eighthSec * 15.5);
    }

    // 2. Gayageum plucked arpeggio
    const pattern = (chordIndex + this.loopCount) % 2 === 0 ? GAYA_PATTERN_A : GAYA_PATTERN_B;
    const noteSlot = pattern[stepInChord];
    if (noteSlot >= 0) {
      const midi = chord[noteSlot % chord.length] + (stepInChord >= 8 && noteSlot >= 3 ? 12 : 0);
      const grace = stepInChord === 0 || stepInChord === 8;
      this.playGayageum(midi, time, grace);
    }

    // 3. Daegeum / bamboo flute lead melody (enters gracefully on bars 5-16, or every loop after 1st)
    const fluteEntry = FLUTE_MAP.get(step);
    if (fluteEntry) {
      const [midi, durSteps] = fluteEntry;
      // Subtle octave variation on alternate loops for freshness
      const note = this.loopCount % 2 === 1 && step >= 64 && step < 96 ? midi : midi;
      this.playFlute(note, time, durSteps * this.eighthSec * 0.94);
    }

    // 4. Gentle Janggu / wood rhythm in Conquest Game Mode
    if (this.mode === 'game') {
      const beatInBar = step % 8;
      if (beatInBar === 0) {
        this.playSoftDrum(time, 0.14);
      } else if (beatInBar === 3 || beatInBar === 6) {
        this.playWoodTap(time, beatInBar === 3 ? 0.055 : 0.04);
      }
    }
  }

  private playPadChord(midiNotes: number[], time: number, duration: number): void {
    if (!this.ctx || !this.bgmDuckFilter) return;
    const ctx = this.ctx;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 820;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.048, time + 0.75);
    env.gain.setValueAtTime(0.045, time + duration - 0.9);
    env.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    filter.connect(env);
    env.connect(this.bgmDuckFilter);

    for (const m of midiNotes.slice(0, 4)) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(midiToFreq(m), time);
      osc.detune.value = (m % 2 === 0 ? 1 : -1) * 5;
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + duration + 0.05);
    }
  }

  private playGayageum(midi: number, time: number, withGrace: boolean): void {
    if (!this.ctx || !this.bgmDuckFilter) return;
    const ctx = this.ctx;
    const freq = midiToFreq(midi);

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    if (withGrace) {
      osc.frequency.setValueAtTime(freq * 0.97, time);
      osc.frequency.exponentialRampToValueAtTime(freq, time + 0.045);
    } else {
      osc.frequency.setValueAtTime(freq, time);
    }

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2800, time);
    filter.frequency.exponentialRampToValueAtTime(520, time + 0.55);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.11, time + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.72);

    osc.connect(filter);
    filter.connect(env);
    env.connect(this.bgmDuckFilter);

    osc.start(time);
    osc.stop(time + 0.76);
  }

  private playFlute(midi: number, time: number, duration: number): void {
    if (!this.ctx || !this.bgmDuckFilter) return;
    const ctx = this.ctx;
    const freq = midiToFreq(midi);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);

    // Gentle bamboo flute vibrato
    const vib = ctx.createOscillator();
    const vibGain = ctx.createGain();
    vib.frequency.value = 5.2;
    vibGain.gain.setValueAtTime(0, time);
    vibGain.gain.linearRampToValueAtTime(3.2, time + 0.25);
    vib.connect(vibGain);
    vibGain.connect(osc.frequency);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.085, time + 0.11);
    env.gain.setValueAtTime(0.078, time + Math.max(0.12, duration - 0.18));
    env.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    osc.connect(env);
    env.connect(this.bgmDuckFilter);

    osc.start(time);
    vib.start(time);
    osc.stop(time + duration + 0.04);
    vib.stop(time + duration + 0.04);
  }

  private playSoftDrum(time: number, gainPeak: number): void {
    if (!this.ctx || !this.bgmDuckFilter) return;
    const ctx = this.ctx;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(118, time);
    osc.frequency.exponentialRampToValueAtTime(54, time + 0.14);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(gainPeak, time + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.22);

    osc.connect(env);
    env.connect(this.bgmDuckFilter);
    osc.start(time);
    osc.stop(time + 0.25);
  }

  private playWoodTap(time: number, gainPeak: number): void {
    if (!this.ctx || !this.bgmDuckFilter) return;
    const ctx = this.ctx;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(760, time);
    osc.frequency.exponentialRampToValueAtTime(420, time + 0.045);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(gainPeak, time + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.06);

    osc.connect(env);
    env.connect(this.bgmDuckFilter);
    osc.start(time);
    osc.stop(time + 0.07);
  }

  // =========================================================
  // 11 Tactile, Kid-Friendly Sound Effects (SFX)
  // =========================================================

  private playSfxTone(
    freq: number,
    startOffset: number,
    duration: number,
    volume: number,
    type: OscillatorType = 'triangle',
    endFreq?: number
  ): void {
    if (!this.settings.sfxEnabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain || ctx.state !== 'running') return;

    const t = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, t + duration);
    }

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(volume, t + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(t);
    osc.stop(t + duration + 0.03);
  }

  public playHover(): void {
    const now = performance.now();
    if (now - this.lastHoverAt < 65) return;
    this.lastHoverAt = now;
    const jitter = 0.96 + Math.random() * 0.08;
    this.playSfxTone(520 * jitter, 0, 0.055, 0.055, 'sine', 420 * jitter);
  }

  public playClick(): void {
    this.playSfxTone(660, 0, 0.06, 0.14, 'triangle', 880);
  }

  public playZoom(zoomIn: boolean): void {
    if (zoomIn) {
      this.playSfxTone(392, 0, 0.1, 0.1, 'sine', 523.25);
    } else {
      this.playSfxTone(523.25, 0, 0.1, 0.1, 'sine', 392);
    }
  }

  public playModalOpen(): void {
    this.playSfxTone(523.25, 0, 0.14, 0.11, 'triangle');
    this.playSfxTone(659.25, 0.045, 0.16, 0.11, 'triangle');
    this.playSfxTone(783.99, 0.09, 0.22, 0.12, 'sine');
  }

  public playHint(): void {
    this.playSfxTone(659.25, 0, 0.14, 0.13, 'sine');
    this.playSfxTone(880, 0.06, 0.18, 0.13, 'sine');
    this.playSfxTone(1108.73, 0.12, 0.28, 0.12, 'triangle');
  }

  public playQuizCorrect(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      this.playSfxTone(f, idx * 0.075, 0.3, 0.16, idx === 3 ? 'sine' : 'triangle');
    });
  }

  public playQuizWrong(): void {
    // Gentle, warm encouraging two-note marimba (no harsh buzzer!)
    this.playSfxTone(349.23, 0, 0.16, 0.13, 'triangle', 330);
    this.playSfxTone(293.66, 0.14, 0.24, 0.12, 'sine', 261.63);
  }

  public playGoldConvert(): void {
    this.playSfxTone(987.77, 0, 0.12, 0.14, 'sine');
    this.playSfxTone(1318.51, 0.07, 0.26, 0.15, 'sine');
  }

  public playConquer(): void {
    // Warm Civilization flag-plant horn chord + drum hit
    this.playSfxTone(130.81, 0, 0.22, 0.22, 'sine', 65.41);
    const fanfare = [392.0, 523.25, 659.25, 783.99];
    fanfare.forEach((f, idx) => {
      this.playSfxTone(f, idx * 0.07, 0.45, 0.15, 'triangle');
    });
    this.playSfxTone(1046.5, 0.26, 0.55, 0.14, 'sine');
  }

  public playNextTurn(): void {
    const notes = [523.25, 587.33, 659.25, 783.99];
    notes.forEach((f, idx) => {
      this.playSfxTone(f, idx * 0.055, 0.22, 0.12, 'sine');
    });
  }

  public playTechUnlock(): void {
    const chord = [349.23, 523.25, 659.25, 880.0, 1046.5];
    chord.forEach((f, idx) => {
      this.playSfxTone(f, idx * 0.08, 0.5, 0.15, idx % 2 === 0 ? 'triangle' : 'sine');
    });
  }

  public playBattleHorn(): void {
    // Crisp Korean drum + brassy duel horn for border clashes
    this.playSfxTone(146.83, 0, 0.24, 0.22, 'sine', 73.42);
    this.playSfxTone(293.66, 0.04, 0.26, 0.16, 'sawtooth', 329.63);
    this.playSfxTone(440.0, 0.14, 0.36, 0.16, 'triangle');
  }

  public playDefenseWin(): void {
    // Bright shield chime for defending a player city
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      this.playSfxTone(f, idx * 0.055, 0.28, 0.15, 'sine');
    });
  }

  public playTreasureFanfare(): void {
    // Sparkling treasure chest discovery arpeggio
    const notes = [587.33, 739.99, 880.0, 1174.66, 1479.98];
    notes.forEach((f, idx) => {
      this.playSfxTone(f, idx * 0.055, 0.34, 0.15, idx % 2 === 0 ? 'triangle' : 'sine');
    });
  }

  public playTacticCast(): void {
    // Crisp tactical card activation chime
    this.playSfxTone(392.0, 0, 0.14, 0.16, 'triangle', 523.25);
    this.playSfxTone(659.25, 0.07, 0.28, 0.16, 'sine', 783.99);
  }

  public playComboFever(): void {
    // Energetic 3-streak combo fever chord!
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((f, idx) => {
      this.playSfxTone(f, idx * 0.045, 0.36, 0.17, 'triangle');
    });
  }

  public playMasterFanfare(): void {
    // Royal Korean pentatonic 3-step celebration
    const seq: Array<[number, number, number]> = [
      [523.25, 0, 0.22],
      [659.25, 0.1, 0.22],
      [783.99, 0.2, 0.24],
      [880.0, 0.34, 0.24],
      [1046.5, 0.48, 0.65],
      [783.99, 0.48, 0.65],
      [523.25, 0.48, 0.65],
    ];
    for (const [f, off, dur] of seq) {
      this.playSfxTone(f, off, dur, 0.16, 'triangle');
    }
  }
}

export const soundEngine = new SoundEngine();

import { SkipAudioEngine } from './audio';
import {
  DebugFrameTelemetry,
  DebugInputTelemetry,
  GameState,
  HudSnapshot,
  InputEventPayload,
  MissReason,
  SkipQuality,
  TimingSnapshot,
} from './types';

const BEST_SCORE_KEY = 'skipline_best_score';
const TUTORIAL_DONE_KEY = 'skipline_tutorial_done';

const RING_START_SCALE = 3.2;
const RING_SCALE_SLOPE = RING_START_SCALE - 1.0; // 2.2

interface Ripple {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  speed: number;
  color: string;
  lineWidth: number;
}

interface Droplet {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  life: number;
  maxLife: number;
  isBubble: boolean;
  color: string;
}

interface FloatingLabel {
  active: boolean;
  x: number;
  y: number;
  text: string;
  alpha: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
}

interface TrailPoint {
  x: number;
  y: number;
  alpha: number;
}

interface Star {
  xRatio: number;
  yRatio: number;
  size: number;
  baseAlpha: number;
  phase: number;
  speed: number;
}

export class SkiplineEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private audio: SkipAudioEngine;
  private onHudChange: (snapshot: HudSnapshot) => void;

  private width = 800;
  private height = 600;
  private dpr = 1;

  // Authoritative single-rAF game clock
  private rafId: number | null = null;
  private frameCount = 0;
  private lastRafNowMs = 0;
  private clockMs = 0;
  private ambientTime = 0;

  // Optional diagnostics (?debug=1)
  private debugEnabled = false;
  private debugEventSeq = 0;
  private debugLastEmitMs = 0;
  private onDebugFrame?: (frame: DebugFrameTelemetry) => void;
  private onDebugEvent?: (event: DebugInputTelemetry) => void;

  // Single-path state & stats
  private state: GameState = 'TITLE_MENU';
  private reducedMotion = false;
  private score = 0;
  private bestScore = 0;
  private isNewBest = false;
  private perfectCount = 0;
  private streakPerfect = 0;
  private lastQuality: SkipQuality | null = null;
  private missReason: MissReason = '';
  private missDetail = '';
  private tutorialDone = false;

  // Camera & visual juice
  private cameraX = 0;
  private targetCameraX = 0;
  private visualHitstopTimer = 0;
  private shakeTimer = 0;
  private shakeMagnitude = 0;

  // Authoritative arc state
  private launchX = 0;
  private launchY = 0;
  private targetX = 0;
  private targetY = 0;
  private arcHeight = 110;
  private arcStartClockMs = 0;
  private arcDurationMs = 1400;
  private lastChosenIntervalMs: number | null = null;
  private intervalHistoryMs: number[] = [];
  private currentTiming: TimingSnapshot | null = null;

  // Stone state
  private stoneX = 0;
  private stoneY = 0;
  private stoneRotation = 0;
  private stoneScaleX = 1;
  private stoneScaleY = 1;
  private stoneSquashTimer = 0;

  // Sinking transition before GAME_OVER
  private sinking = false;
  private sinkTimer = 0;
  private sinkDuration = 0.62;
  private sinkVy = 0;
  private missedRingRadius: number | null = null;

  // Ambient title-screen demo stone
  private demoLaunchX = 0;
  private demoTargetX = 240;
  private demoY = 0;
  private demoStartClockMs = 0;
  private demoDurationMs = 1150;

  // Pooled visual effects
  private ripples: Ripple[] = [];
  private droplets: Droplet[] = [];
  private labels: FloatingLabel[] = [];
  private trail: TrailPoint[] = [];
  private stars: Star[] = [];

  private lastTutorialSweetSpot = false;

  constructor(
    canvas: HTMLCanvasElement,
    audio: SkipAudioEngine,
    onHudChange: (snapshot: HudSnapshot) => void
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) {
      throw new Error('Could not acquire 2D canvas context');
    }
    this.ctx = context;
    this.audio = audio;
    this.onHudChange = onHudChange;

    this.loadPersistence();
    this.initPools();
    this.initStars();
    this.checkReducedMotion();
    this.resize();
    this.resetDemoArc();
    this.emitHud();
  }

  private loadPersistence(): void {
    try {
      const savedBest = Number(localStorage.getItem(BEST_SCORE_KEY) || '0');
      this.bestScore = Number.isFinite(savedBest) && savedBest > 0 ? Math.floor(savedBest) : 0;
      this.tutorialDone = localStorage.getItem(TUTORIAL_DONE_KEY) === 'true';
    } catch {
      this.bestScore = 0;
      this.tutorialDone = false;
    }
  }

  private saveBestScore(value: number): void {
    try {
      localStorage.setItem(BEST_SCORE_KEY, String(value));
    } catch {
      // Ignore storage errors
    }
  }

  private saveTutorialDone(): void {
    this.tutorialDone = true;
    try {
      localStorage.setItem(TUTORIAL_DONE_KEY, 'true');
    } catch {
      // Ignore storage errors
    }
  }

  private initPools(): void {
    for (let i = 0; i < 48; i++) {
      this.ripples.push({
        active: false,
        x: 0,
        y: 0,
        radius: 0,
        maxRadius: 100,
        alpha: 0,
        speed: 80,
        color: '#5eead4',
        lineWidth: 2,
      });
    }
    for (let i = 0; i < 90; i++) {
      this.droplets.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 2,
        alpha: 0,
        life: 0,
        maxLife: 0.5,
        isBubble: false,
        color: '#a5f3fc',
      });
    }
    for (let i = 0; i < 8; i++) {
      this.labels.push({
        active: false,
        x: 0,
        y: 0,
        text: '',
        alpha: 0,
        vy: -30,
        life: 0,
        maxLife: 0.85,
        color: '#fcd34d',
      });
    }
  }

  private initStars(): void {
    this.stars = [];
    for (let i = 0; i < 56; i++) {
      const rawX = (Math.sin(i * 127.1) * 43758.5453) % 1;
      const rawY = (Math.sin(i * 311.7) * 29431.173) % 1;
      this.stars.push({
        xRatio: Math.abs(rawX),
        yRatio: Math.abs(rawY) * 0.44 + 0.03,
        size: i % 5 === 0 ? 1.8 : i % 2 === 0 ? 1.25 : 0.85,
        baseAlpha: 0.25 + (i % 4) * 0.16,
        phase: i * 1.13,
        speed: 0.8 + (i % 5) * 0.35,
      });
    }
  }

  public setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
  }

  private checkReducedMotion(): void {
    if (typeof window !== 'undefined' && window.matchMedia) {
      this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
  }

  public resize(): void {
    const parent = this.canvas.parentElement;
    const rect = parent ? parent.getBoundingClientRect() : this.canvas.getBoundingClientRect();
    const w = rect.width || window.innerWidth;
    const h = rect.height || window.innerHeight;
    this.width = Math.max(1, Math.round(w));
    this.height = Math.max(1, Math.round(h));
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;

    if (this.state === 'PLAYING') {
      this.targetCameraX = (this.launchX + this.targetX) * 0.5 - this.width * 0.5;
      this.cameraX = this.targetCameraX;
    }
  }

  /**
   * Maps screen client coordinates into logical game canvas coordinates (0..width, 0..height),
   * accounting for CSS transforms/scaling, viewport offset, and DPR.
   */
  public clientToGamePoint(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const renderedW = Math.max(1, rect.width);
    const renderedH = Math.max(1, rect.height);
    const clampedX = Math.min(Math.max(clientX - rect.left, 0), renderedW);
    const clampedY = Math.min(Math.max(clientY - rect.top, 0), renderedH);
    return {
      x: (clampedX / renderedW) * this.width,
      y: (clampedY / renderedH) * this.height,
    };
  }

  private getWaterLineY(): number {
    return this.height < 640 ? this.height * 0.58 : this.height * 0.60;
  }

  private getHopSpan(): number {
    return Math.min(Math.max(this.width * 0.43, 155), 340);
  }

  private getTargetRadius(): number {
    return Math.min(Math.max(this.width * 0.042, 24), 32);
  }

  private getTimingWindowsMs(skipIndex: number): { earlyMs: number; lateMs: number; perfectMs: number } {
    // Generous opening hit tolerance so first tap near the ring reliably registers
    if (skipIndex === 0) {
      return { earlyMs: 380, lateMs: 460, perfectMs: 120 };
    }
    if (!this.tutorialDone && skipIndex === 1) {
      return { earlyMs: 310, lateMs: 390, perfectMs: 100 };
    }
    const earlyMs = Math.max(150, 265 - skipIndex * 2.6);
    const lateMs = Math.max(180, 315 - skipIndex * 3.0);
    const perfectMs = Math.max(48, 82 - skipIndex * 0.8);
    return { earlyMs, lateMs, perfectMs };
  }

  private getIntervalBoundsMs(skipIndex: number): { minMs: number; maxMs: number } {
    if (skipIndex === 0) {
      return { minMs: 1100, maxMs: 1720 };
    }
    const chainFactor = 1 - Math.exp(-skipIndex * 0.045);
    const minMs = Math.round(980 - 90 * chainFactor);
    const maxMs = Math.round(1800 - 360 * chainFactor);
    return { minMs, maxMs };
  }

  /**
   * Samples an irregular randomized ripple interval before each new arc starts,
   * bounded within a fair range (roughly 900-1800ms, gently tightening with chain).
   */
  private sampleArcIntervalMs(skipIndex: number): number {
    const { minMs, maxMs } = this.getIntervalBoundsMs(skipIndex);
    const span = Math.max(1, maxMs - minMs);
    let chosen = minMs + Math.round(Math.random() * span);

    if (this.lastChosenIntervalMs !== null && span >= 280) {
      for (let attempt = 0; attempt < 6; attempt++) {
        if (Math.abs(chosen - this.lastChosenIntervalMs) >= 140) break;
        chosen = minMs + Math.round(Math.random() * span);
      }
      if (Math.abs(chosen - this.lastChosenIntervalMs) < 140) {
        const mid = (minMs + maxMs) * 0.5;
        chosen =
          this.lastChosenIntervalMs < mid
            ? Math.round(mid + 120 + Math.random() * Math.max(0, maxMs - mid - 120))
            : Math.round(minMs + Math.random() * Math.max(0, mid - 120 - minMs));
      }
    }

    this.lastChosenIntervalMs = chosen;
    this.intervalHistoryMs.push(chosen);
    if (this.intervalHistoryMs.length > 10) {
      this.intervalHistoryMs.shift();
    }

    if (this.debugEnabled) {
      console.log('[SKIPLINE:DEBUG] arc_interval', {
        skipIndex,
        chosenIntervalMs: chosen,
        boundsMs: [minMs, maxMs],
        intervalHistoryMs: [...this.intervalHistoryMs],
      });
    }

    return chosen;
  }

  private computeArcHeight(skipIndex: number, durationMs: number): number {
    const baseH = Math.min(Math.max(this.height * 0.17, 76), 138);
    const ratio = durationMs / 1100;
    const bounceScale = Math.max(0.68, Math.min(1.16, ratio));
    return baseH * bounceScale * (skipIndex === 0 ? 1.06 : 1);
  }

  /**
   * Authoritative timing & ring calculation shared identically by rendering and hit evaluation.
   */
  public computeTimingAt(clockMs: number): TimingSnapshot {
    const durationMs = Math.max(100, this.arcDurationMs);
    const elapsedMs = Math.max(0, clockMs - this.arcStartClockMs);
    const progress = elapsedMs / durationMs;
    const deltaMs = elapsedMs - durationMs;
    const targetRadius = this.getTargetRadius();
    const windows = this.getTimingWindowsMs(this.score);

    const ringScale = RING_START_SCALE - progress * RING_SCALE_SLOPE;
    const ringRadius = Math.max(4, targetRadius * ringScale);
    const hitMaxScale = 1.0 + (windows.earlyMs / durationMs) * RING_SCALE_SLOPE;
    const hitMinScale = 1.0 - (windows.lateMs / durationMs) * RING_SCALE_SLOPE;

    const inHitWindow = ringScale <= hitMaxScale && ringScale >= hitMinScale;
    const inPerfectBand = inHitWindow && Math.abs(deltaMs) <= windows.perfectMs;
    const isExpired = ringScale < hitMinScale;

    return {
      clockMs,
      arcStartClockMs: this.arcStartClockMs,
      arcDurationMs: durationMs,
      arcElapsedMs: elapsedMs,
      progress,
      deltaMs,
      targetRadius,
      ringScale,
      ringRadius,
      hitMaxScale,
      hitMinScale,
      inHitWindow,
      inPerfectBand,
      isExpired,
    };
  }

  public setDebugHooks(
    enabled: boolean,
    onFrame?: (frame: DebugFrameTelemetry) => void,
    onEvent?: (event: DebugInputTelemetry) => void
  ): void {
    this.debugEnabled = enabled;
    this.onDebugFrame = onFrame;
    this.onDebugEvent = onEvent;
    if (enabled) {
      this.onDebugFrame?.(this.buildDebugFrameSnapshot());
    }
  }

  public getDebugFrameSnapshot(): DebugFrameTelemetry {
    return this.buildDebugFrameSnapshot();
  }

  private buildDebugFrameSnapshot(timingOverride?: TimingSnapshot): DebugFrameTelemetry {
    const timing = timingOverride ?? this.computeTimingAt(this.clockMs);
    const windows = this.getTimingWindowsMs(this.score);
    const rippleScreenX = this.targetX - this.cameraX;
    const rippleScreenY = this.targetY;
    const minRadiusPx = Math.max(4, timing.targetRadius * timing.hitMinScale);
    const maxRadiusPx = Math.max(4, timing.targetRadius * timing.hitMaxScale);

    return {
      frameCount: this.frameCount,
      clockMs: Number(this.clockMs.toFixed(2)),
      rafNowMs: Number(this.lastRafNowMs.toFixed(2)),
      state: this.state,
      sinking: this.sinking,
      score: this.score,
      arcElapsedMs: Number(timing.arcElapsedMs.toFixed(2)),
      arcDurationMs: Number(timing.arcDurationMs.toFixed(2)),
      chosenIntervalMs: Math.round(this.arcDurationMs),
      intervalHistoryMs: [...this.intervalHistoryMs],
      ringCenterScreen: {
        x: Number(rippleScreenX.toFixed(1)),
        y: Number(rippleScreenY.toFixed(1)),
      },
      ringRadius: Number(timing.ringRadius.toFixed(2)),
      ringScale: Number(timing.ringScale.toFixed(3)),
      rippleCenterScreen: {
        x: Number(rippleScreenX.toFixed(1)),
        y: Number(rippleScreenY.toFixed(1)),
      },
      rippleRadius: Number(timing.targetRadius.toFixed(2)),
      hitRangeScale: [
        Number(timing.hitMinScale.toFixed(3)),
        Number(timing.hitMaxScale.toFixed(3)),
      ],
      hitRangeRadiusPx: [Number(minRadiusPx.toFixed(1)), Number(maxRadiusPx.toFixed(1))],
      hitRangeTimeMs: [Number((-windows.earlyMs).toFixed(1)), Number(windows.lateMs.toFixed(1))],
      inHitWindow: timing.inHitWindow,
      viewport: { width: this.width, height: this.height, dpr: this.dpr },
    };
  }

  public recordDebugInputTrace(params: {
    eventType: string;
    eventTarget?: string;
    handlerStatus: 'HANDLER FIRED' | 'NO HANDLER';
    dedupStatus: string;
    clientX?: number;
    clientY?: number;
    result: string;
    stateBefore?: GameState;
    stateAfter?: GameState;
    scoreBefore?: number;
    scoreAfter?: number;
    timing?: TimingSnapshot;
  }): void {
    if (!this.debugEnabled) return;

    const timing = params.timing ?? this.computeTimingAt(this.clockMs);
    const frame = this.buildDebugFrameSnapshot(timing);
    const hasClient = typeof params.clientX === 'number' && typeof params.clientY === 'number';
    const clientPoint = hasClient
      ? { x: Number(params.clientX!.toFixed(1)), y: Number(params.clientY!.toFixed(1)) }
      : null;
    const gamePointRaw = hasClient ? this.clientToGamePoint(params.clientX!, params.clientY!) : null;
    const gamePoint = gamePointRaw
      ? { x: Number(gamePointRaw.x.toFixed(1)), y: Number(gamePointRaw.y.toFixed(1)) }
      : null;
    const tapToRippleDistPx = gamePointRaw
      ? Number(
          Math.hypot(
            gamePointRaw.x - frame.rippleCenterScreen.x,
            gamePointRaw.y - frame.rippleCenterScreen.y
          ).toFixed(1)
        )
      : null;
    const ringToRippleDeltaPx = Number((timing.ringRadius - timing.targetRadius).toFixed(2));
    const hitThresholdRange = `scale[${frame.hitRangeScale[0]}..${frame.hitRangeScale[1]}] r[${frame.hitRangeRadiusPx[0]}..${frame.hitRangeRadiusPx[1]}px] dt[${frame.hitRangeTimeMs[0]}..+${frame.hitRangeTimeMs[1]}ms]`;

    const trace: DebugInputTelemetry = {
      seq: ++this.debugEventSeq,
      frameCount: this.frameCount,
      clockMs: Number(timing.clockMs.toFixed(2)),
      eventType: params.eventType,
      eventTarget: params.eventTarget,
      handlerStatus: params.handlerStatus,
      dedupStatus: params.dedupStatus,
      clientPoint,
      gamePoint,
      ringCenterScreen: frame.ringCenterScreen,
      ringRadius: frame.ringRadius,
      ringScale: frame.ringScale,
      rippleCenterScreen: frame.rippleCenterScreen,
      rippleRadius: frame.rippleRadius,
      tapToRippleDistPx,
      ringToRippleDeltaPx,
      hitThresholdRange,
      result: params.result,
      stateBefore: params.stateBefore ?? this.state,
      stateAfter: params.stateAfter ?? this.state,
      scoreBefore: params.scoreBefore ?? this.score,
      scoreAfter: params.scoreAfter ?? this.score,
      chosenIntervalMs: Math.round(this.arcDurationMs),
      intervalHistoryMs: [...this.intervalHistoryMs],
    };

    console.log('[SKIPLINE:DEBUG]', trace);
    this.onDebugEvent?.(trace);
    this.onDebugFrame?.(frame);
  }

  public getState(): GameState {
    return this.state;
  }

  public start(): void {
    if (this.rafId !== null) return;
    this.lastRafNowMs = performance.now();
    const tick = (now: number) => {
      this.frameCount += 1;
      const rawDt = (now - this.lastRafNowMs) / 1000;
      this.lastRafNowMs = now;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);

      if (this.state !== 'PAUSED') {
        this.clockMs += dt * 1000;
        this.ambientTime += dt;
        this.update(dt);
      }

      this.render();

      if (this.debugEnabled && now - this.debugLastEmitMs >= 65) {
        this.debugLastEmitMs = now;
        this.onDebugFrame?.(this.buildDebugFrameSnapshot());
      }

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private transitionToState(nextState: GameState): void {
    const prevState = this.state;
    this.state = nextState;
    if (this.debugEnabled && prevState !== nextState) {
      console.log('[SKIPLINE:DEBUG] state_transition', {
        frameCount: this.frameCount,
        clockMs: Number(this.clockMs.toFixed(2)),
        from: prevState,
        to: nextState,
        score: this.score,
        missReason: this.missReason,
      });
    }
    this.emitHud();
  }

  public startRun(): void {
    this.audio.unlock();
    this.audio.playStart();

    this.score = 0;
    this.isNewBest = false;
    this.perfectCount = 0;
    this.streakPerfect = 0;
    this.lastQuality = null;
    this.missReason = '';
    this.missDetail = '';
    this.sinking = false;
    this.sinkTimer = 0;
    this.missedRingRadius = null;
    this.visualHitstopTimer = 0;
    this.shakeTimer = 0;
    this.trail = [];
    this.clearEffects();

    const waterY = this.getWaterLineY();
    const hopSpan = this.getHopSpan();
    this.cameraX = 0;
    this.targetCameraX = 0;
    this.launchX = this.width * 0.5 - hopSpan * 0.52;
    this.launchY = waterY + 26;
    this.targetX = this.launchX + hopSpan;
    this.targetY = waterY + 34;

    this.intervalHistoryMs = [];
    this.lastChosenIntervalMs = null;
    this.arcStartClockMs = this.clockMs;
    this.arcDurationMs = this.sampleArcIntervalMs(0);
    this.arcHeight = this.computeArcHeight(0, this.arcDurationMs);
    this.currentTiming = this.computeTimingAt(this.clockMs);

    this.stoneX = this.launchX;
    this.stoneY = this.launchY;
    this.stoneRotation = -0.18;
    this.stoneScaleX = 1;
    this.stoneScaleY = 1;
    this.lastTutorialSweetSpot = false;

    this.spawnRipple(this.launchX, this.launchY, '#7dd3fc', 42, 1.5);
    this.transitionToState('PLAYING');
  }

  public togglePause(): void {
    if (this.state === 'PLAYING' && !this.sinking) {
      this.transitionToState('PAUSED');
    } else if (this.state === 'PAUSED') {
      this.lastRafNowMs = performance.now();
      this.transitionToState('PLAYING');
    }
  }

  public returnToTitle(): void {
    this.sinking = false;
    this.missedRingRadius = null;
    this.currentTiming = null;
    this.intervalHistoryMs = [];
    this.lastChosenIntervalMs = null;
    this.trail = [];
    this.clearEffects();
    this.resetDemoArc();
    this.transitionToState('TITLE_MENU');
  }

  /**
   * Single authoritative input entry point for pointerdown, touchstart, click fallback, and Space/Enter.
   */
  public handleInput(payload: InputEventPayload): void {
    this.audio.unlock();
    const stateBefore = this.state;
    const scoreBefore = this.score;
    const eventLabel = payload.rawEventType ?? payload.source;

    if (this.state === 'TITLE_MENU' || this.state === 'GAME_OVER') {
      this.startRun();
      this.recordDebugInputTrace({
        eventType: eventLabel,
        eventTarget: payload.eventTarget,
        handlerStatus: 'HANDLER FIRED',
        dedupStatus: 'ACCEPTED',
        clientX: payload.clientX,
        clientY: payload.clientY,
        result: 'START_RUN',
        stateBefore,
        stateAfter: this.state,
        scoreBefore,
        scoreAfter: this.score,
      });
      return;
    }

    if (this.state === 'PAUSED') {
      this.togglePause();
      this.recordDebugInputTrace({
        eventType: eventLabel,
        eventTarget: payload.eventTarget,
        handlerStatus: 'HANDLER FIRED',
        dedupStatus: 'ACCEPTED',
        clientX: payload.clientX,
        clientY: payload.clientY,
        result: 'RESUME',
        stateBefore,
        stateAfter: this.state,
        scoreBefore,
        scoreAfter: this.score,
      });
      return;
    }

    if (this.state !== 'PLAYING' || this.sinking) {
      this.recordDebugInputTrace({
        eventType: eventLabel,
        eventTarget: payload.eventTarget,
        handlerStatus: 'NO HANDLER',
        dedupStatus: this.sinking ? 'IGNORED_SINKING' : 'IGNORED_STATE',
        clientX: payload.clientX,
        clientY: payload.clientY,
        result: 'IGNORED',
        stateBefore,
        stateAfter: this.state,
        scoreBefore,
        scoreAfter: this.score,
      });
      return;
    }

    // Map client coordinates into logical canvas space & spawn subtle tap indicator on water
    let tapCanvasPoint: { x: number; y: number } | null = null;
    if (typeof payload.clientX === 'number' && typeof payload.clientY === 'number') {
      tapCanvasPoint = this.clientToGamePoint(payload.clientX, payload.clientY);
      this.spawnRipple(
        tapCanvasPoint.x + this.cameraX,
        tapCanvasPoint.y,
        'rgba(186, 230, 253, 0.45)',
        24,
        1.1
      );
    }

    // Evaluate against the exact authoritative clock + intra-frame offset capped to <= 32ms
    const intraFrameMs = Math.min(Math.max(performance.now() - this.lastRafNowMs, 0), 32);
    const evalClockMs = this.clockMs + intraFrameMs;
    const timing = this.computeTimingAt(evalClockMs);

    // Ignore accidental ultra-early double-tap right at arc launch (< 110ms)
    if (timing.arcElapsedMs < 110) {
      this.recordDebugInputTrace({
        eventType: eventLabel,
        eventTarget: payload.eventTarget,
        handlerStatus: 'HANDLER FIRED',
        dedupStatus: 'ACCEPTED_LAUNCH_DEBOUNCE',
        clientX: payload.clientX,
        clientY: payload.clientY,
        result: 'DEBOUNCED_LAUNCH',
        stateBefore,
        stateAfter: this.state,
        scoreBefore,
        scoreAfter: this.score,
        timing,
      });
      return;
    }

    let result = '';
    if (timing.inHitWindow) {
      result = timing.inPerfectBand ? 'HIT_PERFECT' : 'HIT_GOOD';
      this.resolveSkipHit(timing);
    } else if (timing.ringScale > timing.hitMaxScale) {
      result = 'MISS_TOO_EARLY';
      this.resolveMiss('Too early', timing);
    } else {
      result = 'MISS_TOO_LATE';
      this.resolveMiss('Too late', timing);
    }

    this.recordDebugInputTrace({
      eventType: eventLabel,
      eventTarget: payload.eventTarget,
      handlerStatus: 'HANDLER FIRED',
      dedupStatus: 'ACCEPTED',
      clientX: payload.clientX,
      clientY: payload.clientY,
      result,
      stateBefore,
      stateAfter: this.state,
      scoreBefore,
      scoreAfter: this.score,
      timing,
    });
  }

  private resolveSkipHit(timing: TimingSnapshot): void {
    const isPerfect = timing.inPerfectBand;

    this.score += 1;
    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      this.isNewBest = true;
      this.saveBestScore(this.bestScore);
    }

    if (isPerfect) {
      this.perfectCount += 1;
      this.streakPerfect += 1;
      this.lastQuality = 'perfect';
    } else {
      this.streakPerfect = 0;
      this.lastQuality = 'good';
    }

    if (!this.tutorialDone && this.score >= 2) {
      this.saveTutorialDone();
    }

    this.audio.playSkip(this.score, isPerfect);

    if (!this.reducedMotion) {
      this.visualHitstopTimer = isPerfect ? 0.036 : 0.022;
      if (isPerfect) {
        this.shakeTimer = 0.14;
        this.shakeMagnitude = 2.6;
      }
    }

    const impactX = this.targetX;
    const impactY = this.targetY;

    if (isPerfect) {
      this.spawnRipple(impactX, impactY, '#fcd34d', 98, 2.4);
      this.spawnRipple(impactX, impactY, '#5eead4', 64, 1.8);
      this.spawnSplashDroplets(impactX, impactY, 16, true);
      const labelText = this.streakPerfect >= 3 ? `PERFECT ×${this.streakPerfect}` : 'PERFECT';
      this.spawnLabel(impactX, impactY - 28, labelText, '#fcd34d');
    } else {
      this.spawnRipple(impactX, impactY, '#5eead4', 76, 2.0);
      this.spawnRipple(impactX, impactY, '#bae6fd', 46, 1.3);
      this.spawnSplashDroplets(impactX, impactY, 10, false);
    }

    this.stoneScaleX = 1.35;
    this.stoneScaleY = 0.65;
    this.stoneSquashTimer = 0.14;

    const waterY = this.getWaterLineY();
    const hopSpan = this.getHopSpan() * (0.94 + Math.random() * 0.12);
    this.launchX = impactX;
    this.launchY = impactY;
    this.targetX = impactX + hopSpan;
    this.targetY = waterY + 22 + Math.sin(this.score * 1.7) * 12 + 10;

    this.targetCameraX = (this.launchX + this.targetX) * 0.5 - this.width * 0.5;

    // Anchor next arc cleanly to the evaluation timestamp and sample its irregular interval before launch
    this.arcStartClockMs = Math.max(this.clockMs, timing.clockMs);
    this.arcDurationMs = this.sampleArcIntervalMs(this.score);
    this.arcHeight = this.computeArcHeight(this.score, this.arcDurationMs);
    this.currentTiming = this.computeTimingAt(this.clockMs);
    this.lastTutorialSweetSpot = false;

    this.emitHud();
  }

  private resolveMiss(reason: MissReason, timing: TimingSnapshot): void {
    if (this.sinking) return;
    this.sinking = true;
    this.sinkTimer = 0;
    this.missReason = reason;
    this.missDetail =
      reason === 'Too early'
        ? 'Tapped before the outer ring reached the ripple.'
        : 'Outer ring passed the ripple before your tap.';
    this.streakPerfect = 0;
    this.missedRingRadius = timing.ringRadius;
    this.sinkVy = reason === 'Too early' ? 280 : 120;

    this.audio.playSink();

    if (!this.reducedMotion) {
      this.visualHitstopTimer = 0.04;
      this.shakeTimer = 0.24;
      this.shakeMagnitude = 5.0;
    }

    const splashX = this.stoneX;
    const splashY = Math.max(this.stoneY, this.targetY);
    this.spawnRipple(splashX, splashY, '#fb7185', 74, 2.2);
    this.spawnRipple(splashX, splashY, '#94a3b8', 48, 1.5);
    this.spawnSplashDroplets(splashX, splashY, 14, false, '#cbd5e1');
    this.spawnSinkBubbles(splashX, splashY + 8);
    this.spawnLabel(
      splashX,
      splashY - 28,
      reason === 'Too early' ? 'Too early!' : 'Too late!',
      '#fda4af'
    );

    this.emitHud();
  }

  private resetDemoArc(): void {
    const waterY = this.getWaterLineY();
    const hopSpan = this.getHopSpan();
    this.demoLaunchX = this.cameraX + this.width * 0.24;
    this.demoTargetX = this.demoLaunchX + hopSpan;
    this.demoY = waterY + 36;
    this.demoStartClockMs = this.clockMs;
    this.demoDurationMs = 1150;
  }

  private clearEffects(): void {
    for (const r of this.ripples) r.active = false;
    for (const d of this.droplets) d.active = false;
    for (const l of this.labels) l.active = false;
  }

  private spawnRipple(
    x: number,
    y: number,
    color: string,
    maxRadius: number,
    lineWidth: number
  ): void {
    const slot = this.ripples.find((r) => !r.active);
    if (!slot) return;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.radius = 6;
    slot.maxRadius = maxRadius;
    slot.alpha = 0.9;
    slot.speed = maxRadius * 1.2;
    slot.color = color;
    slot.lineWidth = lineWidth;
  }

  private spawnSplashDroplets(
    x: number,
    y: number,
    count: number,
    isPerfect: boolean,
    overrideColor?: string
  ): void {
    let spawned = 0;
    for (const d of this.droplets) {
      if (d.active) continue;
      const angle = -Math.PI * (0.18 + Math.random() * 0.64);
      const speed = (isPerfect ? 150 : 105) + Math.random() * 120;
      d.active = true;
      d.x = x + (Math.random() - 0.5) * 10;
      d.y = y;
      d.vx = Math.cos(angle) * speed * 0.65;
      d.vy = Math.sin(angle) * speed;
      d.size = isPerfect ? 2.2 + Math.random() * 2.2 : 1.8 + Math.random() * 1.8;
      d.alpha = 0.95;
      d.life = 0;
      d.maxLife = 0.38 + Math.random() * 0.24;
      d.isBubble = false;
      d.color = overrideColor || (isPerfect && spawned % 2 === 0 ? '#fde68a' : '#a5f3fc');
      spawned++;
      if (spawned >= count) break;
    }
  }

  private spawnSinkBubbles(x: number, y: number): void {
    let spawned = 0;
    for (const d of this.droplets) {
      if (d.active) continue;
      d.active = true;
      d.x = x + (Math.random() - 0.5) * 18;
      d.y = y + Math.random() * 16;
      d.vx = (Math.random() - 0.5) * 14;
      d.vy = -(28 + Math.random() * 26);
      d.size = 2.2 + Math.random() * 2.5;
      d.alpha = 0.78;
      d.life = 0;
      d.maxLife = 0.55 + Math.random() * 0.25;
      d.isBubble = true;
      d.color = '#93c5fd';
      spawned++;
      if (spawned >= 8) break;
    }
  }

  private spawnLabel(x: number, y: number, text: string, color: string): void {
    const slot = this.labels.find((l) => !l.active);
    if (!slot) return;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.text = text;
    slot.alpha = 1;
    slot.vy = -34;
    slot.life = 0;
    slot.maxLife = 0.82;
    slot.color = color;
  }

  private update(dt: number): void {
    if (this.visualHitstopTimer > 0) {
      this.visualHitstopTimer = Math.max(0, this.visualHitstopTimer - dt);
    }

    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
    }

    if (this.state === 'PLAYING' || this.state === 'GAME_OVER') {
      const camLerp = 1 - Math.exp(-6.5 * dt);
      this.cameraX += (this.targetCameraX - this.cameraX) * camLerp;
    } else if (this.state === 'TITLE_MENU') {
      if (!this.reducedMotion) {
        this.cameraX += 26 * dt;
      }
      this.updateTitleDemo();
    }

    if (this.state === 'PLAYING') {
      if (this.sinking) {
        this.updateSinking(dt);
      } else {
        this.updateActiveArc(dt);
      }
    }

    if (this.stoneSquashTimer > 0) {
      this.stoneSquashTimer = Math.max(0, this.stoneSquashTimer - dt);
      const t = 1 - this.stoneSquashTimer / 0.14;
      this.stoneScaleX = 1.35 + (1 - 1.35) * t;
      this.stoneScaleY = 0.65 + (1 - 0.65) * t;
    }

    this.updateEffects(dt);
  }

  private updateTitleDemo(): void {
    const elapsed = this.clockMs - this.demoStartClockMs;
    if (elapsed >= this.demoDurationMs) {
      this.spawnRipple(this.demoTargetX, this.demoY, '#5eead4', 66, 1.6);
      this.spawnSplashDroplets(this.demoTargetX, this.demoY, 6, false);
      const hopSpan = this.getHopSpan();
      this.demoLaunchX = this.demoTargetX;
      this.demoTargetX = this.demoLaunchX + hopSpan;
      this.demoStartClockMs = this.clockMs;
      if (this.demoLaunchX - this.cameraX > this.width * 0.9) {
        this.demoLaunchX = this.cameraX + this.width * 0.18;
        this.demoTargetX = this.demoLaunchX + hopSpan;
      }
    }
  }

  private updateActiveArc(dt: number): void {
    const timing = this.computeTimingAt(this.clockMs);
    this.currentTiming = timing;

    if (timing.isExpired) {
      const stateBefore = this.state;
      const scoreBefore = this.score;
      this.resolveMiss('Too late', timing);
      this.recordDebugInputTrace({
        eventType: 'rAF_TIMEOUT',
        handlerStatus: 'HANDLER FIRED',
        dedupStatus: 'N/A (ARC_EXPIRED)',
        result: 'MISS_TOO_LATE_EXPIRED',
        stateBefore,
        stateAfter: this.state,
        scoreBefore,
        scoreAfter: this.score,
        timing,
      });
      return;
    }

    const rawT = timing.progress;
    const t = Math.min(rawT, 1.0);

    this.stoneX = this.launchX + (this.targetX - this.launchX) * t;
    const baseLinearY = this.launchY + (this.targetY - this.launchY) * t;
    const parabola = 4 * this.arcHeight * t * (1 - t);
    this.stoneY = baseLinearY - parabola;

    if (rawT > 1.0) {
      const overshoot = rawT - 1.0;
      this.stoneX += overshoot * 50;
      this.stoneY = this.targetY + overshoot * 12;
    }

    if (!this.reducedMotion) {
      this.stoneRotation += dt * 7.5;
    }

    this.trail.push({ x: this.stoneX, y: this.stoneY, alpha: 0.55 });
    if (this.trail.length > 16) {
      this.trail.shift();
    }

    if (!this.tutorialDone && this.score < 2) {
      const inSweetSpot = timing.inHitWindow;
      if (inSweetSpot !== this.lastTutorialSweetSpot) {
        this.lastTutorialSweetSpot = inSweetSpot;
        this.emitHud();
      }
    }
  }

  private updateSinking(dt: number): void {
    this.sinkTimer += dt;
    this.stoneX += 36 * dt;
    this.sinkVy += 340 * dt;
    this.stoneY += this.sinkVy * dt * 0.35;
    this.stoneRotation += 2.2 * dt;

    if (this.sinkTimer >= this.sinkDuration) {
      this.sinking = false;
      this.transitionToState('GAME_OVER');
    }
  }

  private updateEffects(dt: number): void {
    for (const r of this.ripples) {
      if (!r.active) continue;
      r.radius += r.speed * dt;
      const lifeRatio = r.radius / r.maxRadius;
      r.alpha = Math.max(0, 1 - lifeRatio);
      if (r.radius >= r.maxRadius) {
        r.active = false;
      }
    }

    for (const d of this.droplets) {
      if (!d.active) continue;
      d.life += dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      if (!d.isBubble) {
        d.vy += 420 * dt;
      }
      d.alpha = Math.max(0, 1 - d.life / d.maxLife);
      if (d.life >= d.maxLife) {
        d.active = false;
      }
    }

    for (const l of this.labels) {
      if (!l.active) continue;
      l.life += dt;
      l.y += l.vy * dt;
      l.vy *= 0.94;
      l.alpha = Math.max(0, 1 - Math.pow(l.life / l.maxLife, 1.4));
      if (l.life >= l.maxLife) {
        l.active = false;
      }
    }

    for (let i = this.trail.length - 1; i >= 0; i--) {
      this.trail[i].alpha -= dt * 2.4;
      if (this.trail[i].alpha <= 0) {
        this.trail.splice(i, 1);
      }
    }
  }

  private render(): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTimer > 0 && !this.reducedMotion) {
      const decay = this.shakeTimer / 0.24;
      shakeX = (Math.random() - 0.5) * 2 * this.shakeMagnitude * decay;
      shakeY = (Math.random() - 0.5) * 2 * this.shakeMagnitude * decay;
    }

    const waterY = this.getWaterLineY();

    // 1. Moonlit Sky Gradient
    const skyGrad = ctx.createLinearGradient(0, 0, 0, waterY);
    skyGrad.addColorStop(0, '#050b15');
    skyGrad.addColorStop(0.55, '#0b182d');
    skyGrad.addColorStop(1, '#152b48');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, this.width, waterY + 2);

    // 2. Stars
    for (const star of this.stars) {
      const twinkle = this.reducedMotion
        ? 1
        : 0.72 + 0.28 * Math.sin(this.ambientTime * star.speed + star.phase);
      const sx =
        (((star.xRatio * this.width - this.cameraX * 0.03) % this.width) + this.width) % this.width;
      const sy = star.yRatio * this.height;
      if (sy > waterY - 24) continue;
      ctx.fillStyle = `rgba(226, 238, 255, ${(star.baseAlpha * twinkle).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, star.size, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Full Moon & Halo
    const moonX = this.width * 0.76 - ((this.cameraX * 0.015) % 80);
    const moonY = Math.max(78, waterY * 0.28);
    const moonRadius = Math.min(Math.max(this.width * 0.045, 22), 34);

    const haloGrad = ctx.createRadialGradient(
      moonX,
      moonY,
      moonRadius * 0.6,
      moonX,
      moonY,
      moonRadius * 4.5
    );
    haloGrad.addColorStop(0, 'rgba(203, 229, 255, 0.28)');
    haloGrad.addColorStop(0.45, 'rgba(125, 211, 252, 0.07)');
    haloGrad.addColorStop(1, 'rgba(11, 24, 45, 0)');
    ctx.fillStyle = haloGrad;
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonRadius * 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#eef6ff';
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonRadius, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(148, 178, 212, 0.16)';
    ctx.beginPath();
    ctx.arc(moonX - moonRadius * 0.26, moonY - moonRadius * 0.14, moonRadius * 0.24, 0, Math.PI * 2);
    ctx.arc(moonX + moonRadius * 0.3, moonY + moonRadius * 0.22, moonRadius * 0.16, 0, Math.PI * 2);
    ctx.fill();

    // 4. Distant Parallax Mountain & Pine Shoreline
    this.renderShoreline(ctx, waterY);

    // 5. Moonlit Lake Surface
    const lakeGrad = ctx.createLinearGradient(0, waterY, 0, this.height);
    lakeGrad.addColorStop(0, '#0f233b');
    lakeGrad.addColorStop(0.28, '#091729');
    lakeGrad.addColorStop(1, '#040a14');
    ctx.fillStyle = lakeGrad;
    ctx.fillRect(0, waterY, this.width, this.height - waterY);

    ctx.strokeStyle = 'rgba(165, 220, 255, 0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, waterY);
    ctx.lineTo(this.width, waterY);
    ctx.stroke();

    const shimmerCount = 15;
    for (let i = 0; i < shimmerCount; i++) {
      const progress = i / shimmerCount;
      const ry = waterY + 8 + Math.pow(progress, 1.35) * (this.height - waterY - 18);
      const sway = this.reducedMotion
        ? 0
        : Math.sin(this.ambientTime * 1.9 + i * 1.1) * (4 + progress * 10);
      const bandWidth = moonRadius * (1.5 - progress * 0.55) + Math.sin(i * 2.1) * 8;
      const alpha =
        (0.16 - progress * 0.12) *
        (this.reducedMotion ? 1 : 0.75 + 0.25 * Math.sin(this.ambientTime * 2.4 + i));
      ctx.fillStyle = `rgba(214, 236, 255, ${Math.max(0.02, alpha).toFixed(3)})`;
      ctx.beginPath();
      ctx.roundRect(moonX - bandWidth * 0.5 + sway, ry, bandWidth, 2 + progress * 1.5, 2);
      ctx.fill();
    }

    ctx.strokeStyle = 'rgba(148, 197, 235, 0.06)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 8; i++) {
      const wy = waterY + 22 + i * ((this.height - waterY - 30) / 8);
      const wx =
        ((((i * 193 - this.cameraX * (0.45 + i * 0.06)) % (this.width + 180)) +
          this.width +
          180) %
          (this.width + 180)) -
        90;
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.lineTo(wx + 70 + (i % 3) * 30, wy);
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(-this.cameraX + shakeX, shakeY);

    // 6. Active Target Ripple & Shrinking Timing Ring
    if (this.state === 'PLAYING' && !this.sinking && this.currentTiming) {
      this.renderTargetAndTimingRing(ctx, this.currentTiming);
    } else if (this.sinking && this.missedRingRadius !== null) {
      this.renderMissRingFlash(ctx, this.missedRingRadius);
    }

    // 7. Expanding Splash Ripples
    for (const r of this.ripples) {
      if (!r.active) continue;
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = r.alpha * 0.75;
      ctx.lineWidth = r.lineWidth;
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, r.radius, r.radius * 0.44, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // 8. Title Screen Ambient Stone
    if (this.state === 'TITLE_MENU') {
      const t = Math.min(1, Math.max(0, (this.clockMs - this.demoStartClockMs) / this.demoDurationMs));
      const dx = this.demoLaunchX + (this.demoTargetX - this.demoLaunchX) * t;
      const dy = this.demoY - 4 * 82 * t * (1 - t);
      this.renderStoneShadow(ctx, dx, this.demoY, dy);
      this.renderStone(ctx, dx, dy, t * Math.PI * 2.5, 1, 1, 0.88);
    }

    // 9. Gameplay Stone, Trail, & Shadow
    if (this.state === 'PLAYING' || (this.state === 'GAME_OVER' && this.missReason !== '')) {
      if (this.trail.length > 1 && !this.sinking) {
        for (let i = 0; i < this.trail.length - 1; i++) {
          const p = this.trail[i];
          const next = this.trail[i + 1];
          ctx.strokeStyle = `rgba(94, 234, 212, ${(p.alpha * 0.35).toFixed(3)})`;
          ctx.lineWidth = 1.5 + (i / this.trail.length) * 2.5;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(next.x, next.y);
          ctx.stroke();
        }
      }

      if (this.sinking || this.state === 'GAME_OVER') {
        const sinkAlpha = Math.max(0, 1 - this.sinkTimer / this.sinkDuration);
        this.renderStone(ctx, this.stoneX, this.stoneY, this.stoneRotation, 1, 1, sinkAlpha * 0.75);
      } else {
        const t = Math.min(1, this.currentTiming ? this.currentTiming.progress : 0);
        const shadowY = this.launchY + (this.targetY - this.launchY) * t;
        this.renderStoneShadow(ctx, this.stoneX, shadowY, this.stoneY);
        this.renderStone(
          ctx,
          this.stoneX,
          this.stoneY,
          this.stoneRotation,
          this.stoneScaleX,
          this.stoneScaleY,
          1
        );
      }
    }

    // 10. Water Droplets & Sink Bubbles
    for (const d of this.droplets) {
      if (!d.active) continue;
      ctx.globalAlpha = d.alpha;
      if (d.isBubble) {
        ctx.strokeStyle = d.color;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.size, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = d.color;
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    // 11. Floating Feedback Labels
    for (const l of this.labels) {
      if (!l.active) continue;
      ctx.globalAlpha = l.alpha;
      ctx.font = '600 14px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = l.color;
      ctx.fillText(l.text, l.x, l.y);
    }
    ctx.globalAlpha = 1;

    ctx.restore();
    ctx.restore();
  }

  private renderShoreline(ctx: CanvasRenderingContext2D, waterY: number): void {
    const ridgeOffset = -(this.cameraX * 0.08) % 600;
    ctx.fillStyle = '#0c1c33';
    ctx.beginPath();
    ctx.moveTo(0, waterY);
    for (let x = -600; x <= this.width + 600; x += 75) {
      const wx = x + ridgeOffset;
      const peak =
        Math.sin((x - ridgeOffset) * 0.008) * 18 +
        Math.cos((x - ridgeOffset) * 0.021) * 11 +
        26;
      ctx.lineTo(wx, waterY - Math.max(8, peak));
    }
    ctx.lineTo(this.width, waterY);
    ctx.closePath();
    ctx.fill();

    const treeSpan = 420;
    const treeShift = -(this.cameraX * 0.16);
    const startTile = Math.floor(-treeShift / treeSpan) - 1;
    const endTile = startTile + Math.ceil(this.width / treeSpan) + 3;

    ctx.fillStyle = '#071222';
    ctx.beginPath();
    ctx.moveTo(0, waterY + 1);
    for (let tile = startTile; tile <= endTile; tile++) {
      const baseX = tile * treeSpan + treeShift;
      for (let i = 0; i < 14; i++) {
        const tx = baseX + i * 30;
        const h = 10 + ((Math.abs(Math.sin(tile * 17 + i * 3.7)) * 22) | 0);
        ctx.lineTo(tx, waterY - 2);
        ctx.lineTo(tx + 9, waterY - h);
        ctx.lineTo(tx + 18, waterY - 2);
      }
    }
    ctx.lineTo(this.width, waterY + 1);
    ctx.closePath();
    ctx.fill();
  }

  private renderTargetAndTimingRing(ctx: CanvasRenderingContext2D, timing: TimingSnapshot): void {
    const { targetRadius, ringRadius, hitMaxScale, progress, inHitWindow, inPerfectBand } = timing;

    // Subtle outer entry threshold halo so the hit zone is visibly readable
    ctx.save();
    ctx.strokeStyle = 'rgba(94, 234, 212, 0.14)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.ellipse(
      this.targetX,
      this.targetY,
      targetRadius * hitMaxScale,
      targetRadius * hitMaxScale * 0.45,
      0,
      0,
      Math.PI * 2
    );
    ctx.stroke();
    ctx.restore();

    // Glowing target pool on water
    const glowGrad = ctx.createRadialGradient(
      this.targetX,
      this.targetY,
      2,
      this.targetX,
      this.targetY,
      targetRadius * 1.9
    );
    glowGrad.addColorStop(
      0,
      inPerfectBand
        ? 'rgba(252, 211, 77, 0.38)'
        : inHitWindow
          ? 'rgba(94, 234, 212, 0.36)'
          : 'rgba(94, 234, 212, 0.24)'
    );
    glowGrad.addColorStop(0.55, 'rgba(94, 234, 212, 0.08)');
    glowGrad.addColorStop(1, 'rgba(94, 234, 212, 0)');
    ctx.fillStyle = glowGrad;
    ctx.beginPath();
    ctx.ellipse(
      this.targetX,
      this.targetY,
      targetRadius * 1.9,
      targetRadius * 1.9 * 0.45,
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();

    // Inner stationary target ripple ring
    ctx.strokeStyle = inPerfectBand
      ? '#fcd34d'
      : inHitWindow
        ? '#5eead4'
        : 'rgba(165, 243, 252, 0.78)';
    ctx.lineWidth = inHitWindow ? 2.8 : 2.0;
    ctx.beginPath();
    ctx.ellipse(this.targetX, this.targetY, targetRadius, targetRadius * 0.45, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Center water bead
    ctx.fillStyle = inPerfectBand ? '#fde68a' : '#5eead4';
    ctx.beginPath();
    ctx.ellipse(this.targetX, this.targetY, 4.5, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Shrinking outer timing ring driven by the exact shared TimingSnapshot
    const ringAlpha = Math.min(1, 0.38 + progress * 0.65);
    ctx.save();
    ctx.globalAlpha = ringAlpha;
    ctx.strokeStyle = inPerfectBand
      ? '#fcd34d'
      : inHitWindow
        ? '#5eead4'
        : 'rgba(224, 242, 254, 0.85)';
    ctx.lineWidth = inHitWindow ? 2.9 : 1.9;
    ctx.beginPath();
    ctx.ellipse(this.targetX, this.targetY, ringRadius, ringRadius * 0.45, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private renderMissRingFlash(ctx: CanvasRenderingContext2D, missedRadius: number): void {
    const fade = Math.max(0, 1 - this.sinkTimer / this.sinkDuration);
    const targetRadius = this.getTargetRadius();
    ctx.save();
    ctx.globalAlpha = fade * 0.85;
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.65)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(this.targetX, this.targetY, targetRadius, targetRadius * 0.45, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#fb7185';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(this.targetX, this.targetY, missedRadius, missedRadius * 0.45, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private renderStoneShadow(
    ctx: CanvasRenderingContext2D,
    x: number,
    waterSurfaceY: number,
    stoneY: number
  ): void {
    const heightAbove = Math.max(0, waterSurfaceY - stoneY);
    const proximity = Math.max(0.25, 1 - heightAbove / 140);
    ctx.fillStyle = `rgba(3, 8, 16, ${(0.45 * proximity).toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(x, waterSurfaceY + 2, 10 * proximity + 3, 4 * proximity + 1.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  private renderStone(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    rotation: number,
    scaleX: number,
    scaleY: number,
    alpha: number
  ): void {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.rotate(rotation);
    ctx.scale(scaleX, scaleY);

    ctx.fillStyle = '#94a3b8';
    ctx.beginPath();
    ctx.ellipse(0, 0, 12.5, 5.2, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.ellipse(0, 1.5, 11.2, 3.2, 0, 0, Math.PI);
    ctx.fill();

    ctx.fillStyle = '#f1f5f9';
    ctx.beginPath();
    ctx.ellipse(-2.5, -2.0, 6.2, 1.7, -0.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private emitHud(): void {
    const showTutorialHint =
      this.state === 'PLAYING' && !this.sinking && !this.tutorialDone && this.score < 2;
    const tutorialSweetSpot =
      showTutorialHint && (this.currentTiming?.inHitWindow ?? this.computeTimingAt(this.clockMs).inHitWindow);

    this.onHudChange({
      state: this.state,
      score: this.score,
      bestScore: this.bestScore,
      perfectCount: this.perfectCount,
      streakPerfect: this.streakPerfect,
      showTutorialHint,
      tutorialSweetSpot,
      lastQuality: this.lastQuality,
      missReason: this.missReason,
      missDetail: this.missDetail,
      isNewBest: this.isNewBest,
    });
  }
}

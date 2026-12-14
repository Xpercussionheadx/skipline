export type GameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export type SkipQuality = 'perfect' | 'good';

export type MissReason = 'Too early' | 'Too late' | '';

export type InputSource = 'pointer' | 'touch' | 'click' | 'keyboard';

export interface InputEventPayload {
  source: InputSource;
  rawEventType?: string;
  clientX?: number;
  clientY?: number;
  eventTarget?: string;
}

export interface TimingSnapshot {
  clockMs: number;
  arcStartClockMs: number;
  arcDurationMs: number;
  arcElapsedMs: number;
  progress: number;
  deltaMs: number;
  targetRadius: number;
  ringScale: number;
  ringRadius: number;
  hitMaxScale: number;
  hitMinScale: number;
  inHitWindow: boolean;
  inPerfectBand: boolean;
  isExpired: boolean;
}

export interface HudSnapshot {
  state: GameState;
  score: number;
  bestScore: number;
  perfectCount: number;
  streakPerfect: number;
  showTutorialHint: boolean;
  tutorialSweetSpot: boolean;
  lastQuality: SkipQuality | null;
  missReason: MissReason;
  missDetail: string;
  isNewBest: boolean;
}

export interface DebugPoint {
  x: number;
  y: number;
}

export interface DebugFrameTelemetry {
  frameCount: number;
  clockMs: number;
  rafNowMs: number;
  state: GameState;
  sinking: boolean;
  score: number;
  arcElapsedMs: number;
  arcDurationMs: number;
  chosenIntervalMs: number;
  intervalHistoryMs: number[];
  ringCenterScreen: DebugPoint;
  ringRadius: number;
  ringScale: number;
  rippleCenterScreen: DebugPoint;
  rippleRadius: number;
  hitRangeScale: [number, number];
  hitRangeRadiusPx: [number, number];
  hitRangeTimeMs: [number, number];
  inHitWindow: boolean;
  viewport: { width: number; height: number; dpr: number };
}

export interface DebugInputTelemetry {
  seq: number;
  frameCount: number;
  clockMs: number;
  eventType: string;
  eventTarget?: string;
  handlerStatus: 'HANDLER FIRED' | 'NO HANDLER';
  dedupStatus: string;
  clientPoint: DebugPoint | null;
  gamePoint: DebugPoint | null;
  ringCenterScreen: DebugPoint;
  ringRadius: number;
  ringScale: number;
  rippleCenterScreen: DebugPoint;
  rippleRadius: number;
  tapToRippleDistPx: number | null;
  ringToRippleDeltaPx: number;
  hitThresholdRange: string;
  result: string;
  stateBefore: GameState;
  stateAfter: GameState;
  scoreBefore: number;
  scoreAfter: number;
  chosenIntervalMs?: number;
  intervalHistoryMs?: number[];
}

export type GameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export type SkipQuality = 'perfect' | 'good';

export type MissReason = 'Too early' | 'Too late' | '';

export type InputSource = 'pointer' | 'touch' | 'click' | 'keyboard';

export interface InputEventPayload {
  source: InputSource;
  clientX?: number;
  clientY?: number;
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

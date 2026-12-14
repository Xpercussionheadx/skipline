export type GameState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'GAME_OVER';

export type SkipQuality = 'perfect' | 'good';

export type MissReason = 'Too early' | 'Too late' | '';

export interface RunSummary {
  score: number;
  bestScore: number;
  isNewBest: boolean;
  perfectCount: number;
  missReason: MissReason;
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
  isNewBest: boolean;
}

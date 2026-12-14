import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DebugPanel } from './components/DebugPanel';
import { TitleLockup } from './components/TitleLockup';
import { SkipAudioEngine } from './game/audio';
import { SkiplineEngine } from './game/engine';
import { DebugFrameTelemetry, DebugInputTelemetry, HudSnapshot, InputSource } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  state: 'TITLE_MENU',
  score: 0,
  bestScore: 0,
  perfectCount: 0,
  streakPerfect: 0,
  showTutorialHint: false,
  tutorialSweetSpot: false,
  lastQuality: null,
  missReason: '',
  missDetail: '',
  isNewBest: false,
};

function SoundIcon({ muted }: { muted: boolean }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      {muted ? (
        <>
          <line x1="22" y1="9" x2="16" y2="15" />
          <line x1="16" y1="9" x2="22" y2="15" />
        </>
      ) : (
        <>
          <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
          <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
        </>
      )}
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="6" y="4" width="4" height="16" rx="1" />
      <rect x="14" y="4" width="4" height="16" rx="1" />
    </svg>
  );
}

export default function App() {
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<SkiplineEngine | null>(null);
  const audioRef = useRef<SkipAudioEngine | null>(null);

  const gameOverTimeRef = useRef<number>(0);
  const lastTouchTimeRef = useRef<number>(0);
  const lastTouchPointerTimeRef = useRef<number>(0);
  const lastPointerTimeRef = useRef<number>(0);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [debugFrame, setDebugFrame] = useState<DebugFrameTelemetry | null>(null);
  const [debugEvents, setDebugEvents] = useState<DebugInputTelemetry[]>([]);
  const debugEnabled = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('debug') === '1';
  }, []);

  const [muted, setMuted] = useState<boolean>(() => {
    const engine = new SkipAudioEngine();
    audioRef.current = engine;
    return engine.isMuted();
  });

  // Mount isolated 60fps canvas engine
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const audio = audioRef.current ?? new SkipAudioEngine();
    audioRef.current = audio;

    const engine = new SkiplineEngine(canvas, audio, (snapshot) => {
      if (snapshot.state === 'GAME_OVER') {
        gameOverTimeRef.current = performance.now();
      }
      setHud(snapshot);
    });
    engine.setDebugHooks(
      debugEnabled,
      (frame) => setDebugFrame(frame),
      (ev) => setDebugEvents((prev) => [ev, ...prev].slice(0, 12))
    );
    engineRef.current = engine;
    engine.start();

    const handleResize = () => engine.resize();
    window.addEventListener('resize', handleResize);
    window.visualViewport?.addEventListener('resize', handleResize);

    const resizeObserver =
      typeof ResizeObserver !== 'undefined' && canvas.parentElement
        ? new ResizeObserver(() => engine.resize())
        : null;
    if (resizeObserver && canvas.parentElement) {
      resizeObserver.observe(canvas.parentElement);
    }

    const mediaQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const handleMotionChange = (e: MediaQueryListEvent) => {
      engine.setReducedMotion(e.matches);
    };
    mediaQuery?.addEventListener?.('change', handleMotionChange);

    return () => {
      window.removeEventListener('resize', handleResize);
      window.visualViewport?.removeEventListener('resize', handleResize);
      resizeObserver?.disconnect();
      mediaQuery?.removeEventListener?.('change', handleMotionChange);
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  const handleToggleMute = useCallback((e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    const audio = audioRef.current;
    if (!audio) return;
    const nextMuted = audio.toggleMute();
    setMuted(nextMuted);
    engineRef.current?.recordDebugInputTrace({
      eventType: 'button(Mute)',
      eventTarget: 'BUTTON[Mute]',
      handlerStatus: 'HANDLER FIRED',
      dedupStatus: 'CONTROL_ACTION',
      clientX: e?.clientX,
      clientY: e?.clientY,
      result: nextMuted ? 'MUTED' : 'UNMUTED',
    });
  }, []);

  const handleTogglePause = useCallback((e?: React.MouseEvent<HTMLButtonElement>) => {
    e?.currentTarget.blur();
    const engine = engineRef.current;
    if (!engine) return;
    const stateBefore = engine.getState();
    engine.togglePause();
    engine.recordDebugInputTrace({
      eventType: 'button(Pause)',
      eventTarget: 'BUTTON[Pause]',
      handlerStatus: 'HANDLER FIRED',
      dedupStatus: 'CONTROL_ACTION',
      clientX: e?.clientX,
      clientY: e?.clientY,
      result: engine.getState() === 'PAUSED' ? 'PAUSED' : 'RESUMED',
      stateBefore,
      stateAfter: engine.getState(),
    });
  }, []);

  const handleStartButtonClick = useCallback((label: string, e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    const engine = engineRef.current;
    if (!engine) return;
    const stateBefore = engine.getState();
    const scoreBefore = hud.score;
    engine.startRun();
    engine.recordDebugInputTrace({
      eventType: `button(${label})`,
      eventTarget: `BUTTON[${label}]`,
      handlerStatus: 'HANDLER FIRED',
      dedupStatus: 'CONTROL_START',
      clientX: e.clientX,
      clientY: e.clientY,
      result: 'START_RUN',
      stateBefore,
      stateAfter: engine.getState(),
      scoreBefore,
      scoreAfter: 0,
    });
  }, [hud.score]);

  const dispatchPlaySurfaceInput = useCallback(
    (
      source: InputSource,
      rawEventType: string,
      clientX?: number,
      clientY?: number,
      eventTarget?: string
    ) => {
      const engine = engineRef.current;
      if (!engine) return;
      const currentState = engine.getState();

      if (currentState === 'GAME_OVER' && performance.now() - gameOverTimeRef.current < 280) {
        engine.recordDebugInputTrace({
          eventType: rawEventType,
          eventTarget,
          handlerStatus: 'NO HANDLER',
          dedupStatus: 'IGNORED_GAME_OVER_GUARD',
          clientX,
          clientY,
          result: 'IGNORED',
        });
        return;
      }
      if (source !== 'keyboard' && currentState !== 'TITLE_MENU' && currentState !== 'PLAYING') {
        engine.recordDebugInputTrace({
          eventType: rawEventType,
          eventTarget,
          handlerStatus: 'NO HANDLER',
          dedupStatus: 'IGNORED_NON_PLAY_STATE',
          clientX,
          clientY,
          result: 'IGNORED',
        });
        return;
      }

      engine.handleInput({ source, rawEventType, clientX, clientY, eventTarget });
    },
    []
  );

  // Bind pointerdown, non-passive touchstart, and compatibility-deduped click directly on surfaceRef (#play-surface)
  useEffect(() => {
    const surface = surfaceRef.current;
    if (!surface) return;

    const describeTarget = (target: EventTarget | null): string => {
      if (!(target instanceof Element)) return String(target);
      const id = target.id ? `#${target.id}` : '';
      const inSurface = surface.contains(target) ? 'surface' : 'outside';
      return `${target.tagName}${id}(${inSurface})`;
    };

    const onTouchStart = (e: TouchEvent) => {
      const touch = e.changedTouches[0];
      const engine = engineRef.current;
      const eventTarget = describeTarget(e.target);
      if (!engine) return;

      const state = engine.getState();
      if (state !== 'TITLE_MENU' && state !== 'PLAYING') {
        engine.recordDebugInputTrace({
          eventType: 'touchstart',
          eventTarget,
          handlerStatus: 'NO HANDLER',
          dedupStatus: 'IGNORED_STATE',
          clientX: touch?.clientX,
          clientY: touch?.clientY,
          result: 'IGNORED',
        });
        return;
      }

      const now = performance.now();
      if (now - lastTouchPointerTimeRef.current < 120) {
        engine.recordDebugInputTrace({
          eventType: 'touchstart',
          eventTarget,
          handlerStatus: 'NO HANDLER',
          dedupStatus: 'DEDUPED_AFTER_POINTER',
          clientX: touch?.clientX,
          clientY: touch?.clientY,
          result: 'DEDUPED',
        });
        return;
      }

      if (e.cancelable) {
        e.preventDefault();
      }
      lastTouchTimeRef.current = now;
      dispatchPlaySurfaceInput('touch', 'touchstart', touch?.clientX, touch?.clientY, eventTarget);
    };

    const onPointerDown = (e: PointerEvent) => {
      const engine = engineRef.current;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const eventTarget = describeTarget(e.target);
      if (!engine) return;

      const state = engine.getState();
      if (state !== 'TITLE_MENU' && state !== 'PLAYING') {
        engine.recordDebugInputTrace({
          eventType: `pointerdown(${e.pointerType})`,
          eventTarget,
          handlerStatus: 'NO HANDLER',
          dedupStatus: 'IGNORED_STATE',
          clientX: e.clientX,
          clientY: e.clientY,
          result: 'IGNORED',
        });
        return;
      }

      const now = performance.now();
      // Deduplicate compatibility pointerdown fired after touchstart on the same tap
      if (e.pointerType === 'touch' && now - lastTouchTimeRef.current < 120) {
        engine.recordDebugInputTrace({
          eventType: `pointerdown(${e.pointerType})`,
          eventTarget,
          handlerStatus: 'NO HANDLER',
          dedupStatus: 'DEDUPED_TOUCH_COMPAT',
          clientX: e.clientX,
          clientY: e.clientY,
          result: 'DEDUPED',
        });
        return;
      }
      if (e.pointerType === 'touch') {
        lastTouchPointerTimeRef.current = now;
      }
      lastPointerTimeRef.current = now;
      dispatchPlaySurfaceInput(
        'pointer',
        `pointerdown(${e.pointerType})`,
        e.clientX,
        e.clientY,
        eventTarget
      );
    };

    const onClick = (e: MouseEvent) => {
      const engine = engineRef.current;
      const eventTarget = describeTarget(e.target);
      const now = performance.now();
      if (now - lastTouchTimeRef.current < 450) {
        engine?.recordDebugInputTrace({
          eventType: 'click',
          eventTarget,
          handlerStatus: 'NO HANDLER',
          dedupStatus: 'DEDUPED_AFTER_TOUCH',
          clientX: e.clientX,
          clientY: e.clientY,
          result: 'DEDUPED',
        });
        return;
      }
      if (now - lastPointerTimeRef.current < 450) {
        engine?.recordDebugInputTrace({
          eventType: 'click',
          eventTarget,
          handlerStatus: 'NO HANDLER',
          dedupStatus: 'DEDUPED_AFTER_POINTER',
          clientX: e.clientX,
          clientY: e.clientY,
          result: 'DEDUPED',
        });
        return;
      }
      dispatchPlaySurfaceInput('click', 'click', e.clientX, e.clientY, eventTarget);
    };

    surface.addEventListener('touchstart', onTouchStart, { passive: false });
    surface.addEventListener('pointerdown', onPointerDown);
    surface.addEventListener('click', onClick);

    return () => {
      surface.removeEventListener('touchstart', onTouchStart);
      surface.removeEventListener('pointerdown', onPointerDown);
      surface.removeEventListener('click', onClick);
    };
  }, [dispatchPlaySurfaceInput]);

  // Keyboard support: Space/Enter to start/skip/restart, M to mute, Esc/P to pause
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;

      if (e.code === 'Space' || e.code === 'Enter') {
        const activeTag = document.activeElement?.tagName;
        const activeRole = document.activeElement?.getAttribute('data-action');
        if (activeTag === 'BUTTON' && activeRole === 'secondary') {
          return;
        }
        e.preventDefault();
        dispatchPlaySurfaceInput(
          'keyboard',
          `keydown(${e.code})`,
          undefined,
          undefined,
          `KEY(${e.code})`
        );
        return;
      }

      if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        handleToggleMute();
        return;
      }

      if (e.code === 'Escape' || e.key === 'p' || e.key === 'P') {
        const currentState = engineRef.current?.getState();
        if (currentState === 'PLAYING' || currentState === 'PAUSED') {
          e.preventDefault();
          handleTogglePause();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dispatchPlaySurfaceInput, handleToggleMute, handleTogglePause]);

  return (
    <main
      data-game-state={hud.state}
      data-score={hud.score}
      className="pointer-events-none relative w-full h-[100dvh] overflow-hidden bg-[#07111e] text-[#eef4fb] touch-none"
    >
      {/* Dedicated Full-Surface Play Layer (direct pointerdown / touchstart target) */}
      <div
        ref={surfaceRef}
        id="play-surface"
        data-play-surface="true"
        className="pointer-events-auto absolute inset-0 z-0 touch-none"
      >
        <canvas ref={canvasRef} className="block w-full h-full touch-none" />
      </div>

      {debugEnabled && <DebugPanel frame={debugFrame} events={debugEvents} />}

      {/* Unobtrusive Top HUD Perimeter (pointer-events-none wrapper) */}
      <header className="pointer-events-none absolute top-0 left-0 right-0 z-20 flex items-start justify-between px-4 pt-4 sm:px-7 sm:pt-6">
        {/* Left Status: Score & Best during play, or Best on Title */}
        <div className="flex flex-col gap-0.5">
          {hud.state === 'PLAYING' || hud.state === 'PAUSED' ? (
            <>
              <div className="flex items-baseline gap-2.5">
                <span className="font-mono-num text-3xl sm:text-4xl font-bold leading-none tracking-tight text-white">
                  {hud.score}
                </span>
                <span className="text-xs sm:text-sm font-medium text-slate-300/90">
                  {hud.score === 1 ? 'skip' : 'skips'}
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <span>Best</span>
                <span className="font-mono-num text-slate-200">{hud.bestScore}</span>
                {hud.streakPerfect >= 2 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#fcd34d] font-medium font-mono-num">
                      {hud.streakPerfect}× perfect
                    </span>
                  </>
                )}
              </div>
            </>
          ) : (
            <div className="flex items-center gap-2 text-xs sm:text-sm text-slate-300/90 pt-2">
              {hud.bestScore > 0 ? (
                <>
                  <span className="text-slate-400">Best run</span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span className="font-mono-num font-semibold text-white">{hud.bestScore}</span>
                </>
              ) : (
                <span className="text-slate-400">Moonlit Lake</span>
              )}
            </div>
          )}
        </div>

        {/* Right Controls: >=44px Touch Targets (only buttons accept pointer events) */}
        <div className="pointer-events-none flex items-center gap-2">
          {(hud.state === 'PLAYING' || hud.state === 'PAUSED') && (
            <button
              type="button"
              data-action="secondary"
              onClick={handleTogglePause}
              aria-label={hud.state === 'PAUSED' ? 'Resume game' : 'Pause game'}
              title={hud.state === 'PAUSED' ? 'Resume (Esc)' : 'Pause (Esc)'}
              className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-lg border border-slate-400/20 bg-[#0b192c]/85 text-slate-200 transition-colors hover:border-[#5eead4]/50 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5eead4] cursor-pointer"
            >
              <PauseIcon />
            </button>
          )}
          <button
            type="button"
            data-action="secondary"
            onClick={handleToggleMute}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            aria-pressed={muted}
            title={muted ? 'Unmute (M)' : 'Mute (M)'}
            className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-lg border border-slate-400/20 bg-[#0b192c]/85 text-slate-200 transition-colors hover:border-[#5eead4]/50 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5eead4] cursor-pointer"
          >
            <SoundIcon muted={muted} />
          </button>
        </div>
      </header>

      {/* First-Run Tutorial Cue (positioned quietly in lower lake negative space) */}
      {hud.showTutorialHint && (
        <div
          aria-live="polite"
          className="pointer-events-none absolute bottom-8 sm:bottom-10 left-0 right-0 z-10 flex justify-center px-6"
        >
          <p
            className={`text-sm sm:text-base font-medium tracking-wide transition-colors duration-100 motion-safe-only ${
              hud.tutorialSweetSpot ? 'text-[#5eead4]' : 'text-slate-200/90'
            }`}
          >
            {hud.tutorialSweetSpot ? 'Tap now to skip' : 'Tap when the outer ring meets the ripple'}
          </p>
        </div>
      )}

      {/* TITLE SCREEN OVERLAY */}
      {hud.state === 'TITLE_MENU' && (
        <section
          aria-label="Title screen"
          className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-between px-6 py-16 sm:py-20"
        >
          {/* Upper sky negative space with bespoke SVG lockup */}
          <div className="mt-4 sm:mt-8 flex flex-col items-center text-center">
            <TitleLockup />
            <p className="mt-3 max-w-sm text-base sm:text-lg font-normal text-slate-200/95 text-balance">
              Tap on the ripple to skip farther.
            </p>
          </div>

          {/* Lower calm lake CTA + flat control hint (only CTA button is interactive) */}
          <div className="pointer-events-none flex flex-col items-center gap-4 mb-2 sm:mb-4">
            <button
              type="button"
              onClick={(e) => handleStartButtonClick('Tap to Skip', e)}
              className="pointer-events-auto min-h-[48px] min-w-[180px] rounded-xl bg-[#5eead4] px-8 py-3 font-display text-base font-semibold tracking-wide text-[#05121d] shadow-[0_8px_28px_rgba(94,234,212,0.28)] transition-transform duration-150 hover:bg-[#7af0de] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-[#5eead4] cursor-pointer whitespace-nowrap shrink-0 motion-safe-only"
            >
              Tap to Skip
            </button>
            <p className="pointer-events-none text-xs sm:text-sm text-slate-300/90 tracking-wide text-center">
              Tap when the outer ring meets the ripple · Space to skip · M to mute
            </p>
          </div>
        </section>
      )}

      {/* PAUSED MODAL */}
      {hud.state === 'PAUSED' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="paused-title"
          className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-[#040a14]/70 px-5"
        >
          <div className="w-full max-w-xs rounded-2xl border border-slate-400/20 bg-[#0b192c] p-6 text-center shadow-2xl">
            <h2 id="paused-title" className="font-display text-2xl font-semibold text-white">
              Paused
            </h2>
            <p className="mt-1.5 text-sm text-slate-400">
              Current run <span aria-hidden="true">·</span>{' '}
              <span className="font-mono-num text-slate-200">{hud.score}</span>{' '}
              {hud.score === 1 ? 'skip' : 'skips'}
            </p>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={handleTogglePause}
                className="min-h-[44px] w-full rounded-xl bg-[#5eead4] px-5 py-2.5 font-display text-sm font-semibold text-[#05121d] transition-colors hover:bg-[#7af0de] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5eead4] cursor-pointer whitespace-nowrap"
              >
                Resume
              </button>
              <button
                type="button"
                data-action="secondary"
                onClick={() => engineRef.current?.returnToTitle()}
                className="min-h-[44px] w-full rounded-xl border border-slate-400/20 bg-transparent px-5 py-2.5 text-sm font-medium text-slate-300 transition-colors hover:border-slate-300/40 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5eead4] cursor-pointer whitespace-nowrap"
              >
                Title Screen
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GAME OVER MODAL */}
      {hud.state === 'GAME_OVER' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="gameover-title"
          className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-[#040a14]/65 px-5"
        >
          <div className="w-full max-w-xs sm:max-w-sm rounded-2xl border border-slate-400/20 bg-[#0b192c] p-6 sm:p-7 text-center shadow-2xl">
            <p className="text-xs font-medium tracking-wide text-[#fda4af]">
              Stone sank · {hud.missReason || 'Missed ripple'}
            </p>
            {hud.missDetail && (
              <p className="mt-1 text-xs text-slate-400">
                {hud.missDetail}
              </p>
            )}
            <h2
              id="gameover-title"
              className="mt-2 font-mono-num text-5xl sm:text-6xl font-bold tracking-tight text-white"
            >
              {hud.score}
            </h2>
            <p className="mt-1 text-sm text-slate-300">
              {hud.score === 1 ? 'consecutive skip' : 'consecutive skips'}
            </p>

            <div className="mt-5 flex items-center justify-center gap-3 border-t border-slate-400/15 pt-4 text-xs sm:text-sm text-slate-300">
              <span>
                Best{' '}
                <strong className="font-mono-num font-semibold text-white">
                  {hud.bestScore}
                </strong>
              </span>
              {hud.isNewBest && hud.score > 0 && (
                <>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span className="font-medium text-[#fcd34d]">New best</span>
                </>
              )}
              {hud.perfectCount > 0 && (
                <>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span>
                    <strong className="font-mono-num font-medium text-[#5eead4]">
                      {hud.perfectCount}
                    </strong>{' '}
                    perfect
                  </span>
                </>
              )}
            </div>

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={(e) => handleStartButtonClick('Play Again', e)}
                className="min-h-[48px] w-full rounded-xl bg-[#5eead4] px-6 py-3 font-display text-base font-semibold text-[#05121d] shadow-[0_8px_24px_rgba(94,234,212,0.22)] transition-transform duration-150 hover:bg-[#7af0de] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5eead4] cursor-pointer whitespace-nowrap motion-safe-only"
              >
                Play Again
              </button>
              <button
                type="button"
                data-action="secondary"
                onClick={() => engineRef.current?.returnToTitle()}
                className="min-h-[44px] w-full rounded-xl border border-slate-400/15 bg-transparent px-5 py-2.5 text-sm font-medium text-slate-300 transition-colors hover:border-slate-300/35 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5eead4] cursor-pointer whitespace-nowrap"
              >
                Title Screen
              </button>
            </div>

            <p className="mt-3 text-xs text-slate-400">
              Space or Enter to retry
            </p>
          </div>
        </div>
      )}
    </main>
  );
}

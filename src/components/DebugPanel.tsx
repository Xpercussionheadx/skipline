import { DebugFrameTelemetry, DebugInputTelemetry } from '../game/types';

interface DebugPanelProps {
  frame: DebugFrameTelemetry | null;
  events: DebugInputTelemetry[];
}

export function DebugPanel({ frame, events }: DebugPanelProps) {
  const latest = events[0] ?? null;

  return (
    <aside
      aria-label="Diagnostics overlay"
      className="pointer-events-none fixed top-16 left-3 right-3 sm:right-auto sm:w-[430px] z-40 rounded-lg border border-cyan-300/30 bg-[#040a14]/88 p-2.5 text-[11px] leading-snug text-slate-200 font-mono tabular-nums shadow-lg"
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-500/25 pb-1.5">
        <span className="font-semibold text-cyan-300">DEBUG ?debug=1</span>
        <span
          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
            latest?.handlerStatus === 'HANDLER FIRED'
              ? 'bg-emerald-500/20 text-emerald-300'
              : 'bg-rose-500/20 text-rose-300'
          }`}
        >
          {latest ? latest.handlerStatus : 'NO HANDLER'}
        </span>
      </div>

      {frame && (
        <div className="mt-1.5 grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10.5px]">
          <div>
            rAF #{frame.frameCount} · {frame.clockMs.toFixed(0)}ms
          </div>
          <div>
            {frame.state} · score {frame.score}
          </div>
          <div>
            arc {frame.arcElapsedMs.toFixed(0)}/{frame.arcDurationMs.toFixed(0)}ms
          </div>
          <div>
            vp {frame.viewport.width}×{frame.viewport.height} @{frame.viewport.dpr}x
          </div>
          <div>
            ring ({frame.ringCenterScreen.x},{frame.ringCenterScreen.y}) r={frame.ringRadius.toFixed(1)}
          </div>
          <div>
            ripple ({frame.rippleCenterScreen.x},{frame.rippleCenterScreen.y}) r={frame.rippleRadius.toFixed(1)}
          </div>
          <div className="col-span-2 text-cyan-200/90">
            hitRange: s[{frame.hitRangeScale[0]}..{frame.hitRangeScale[1]}] r[{frame.hitRangeRadiusPx[0]}..
            {frame.hitRangeRadiusPx[1]}px] {frame.inHitWindow ? 'IN_WINDOW' : 'OUT'}
          </div>
          <div className="col-span-2 text-emerald-300/95 truncate">
            intervals(ms):{' '}
            {frame.intervalHistoryMs.length > 0
              ? frame.intervalHistoryMs.join(' → ')
              : `${frame.chosenIntervalMs}`}
          </div>
        </div>
      )}

      {latest && (
        <div className="mt-1.5 border-t border-slate-500/25 pt-1.5 text-[10.5px] space-y-0.5">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <span className="text-amber-300 font-semibold">
              #{latest.seq} {latest.eventType} → {latest.result}
            </span>
            <span className="text-slate-300">{latest.dedupStatus}</span>
          </div>
          {latest.eventTarget && (
            <div className="text-cyan-300/90 truncate">target: {latest.eventTarget}</div>
          )}
          <div>
            client:{latest.clientPoint ? `(${latest.clientPoint.x},${latest.clientPoint.y})` : 'n/a'} →
            game:{latest.gamePoint ? `(${latest.gamePoint.x},${latest.gamePoint.y})` : 'n/a'}
          </div>
          <div>
            tapDist:{latest.tapToRippleDistPx !== null ? `${latest.tapToRippleDistPx}px` : 'n/a'} ·
            ringΔ:{latest.ringToRippleDeltaPx}px · r:{latest.ringRadius}/{latest.rippleRadius}
          </div>
          <div>
            {latest.stateBefore}({latest.scoreBefore}) → {latest.stateAfter}({latest.scoreAfter}) @ f
            {latest.frameCount} {latest.clockMs.toFixed(0)}ms
          </div>
        </div>
      )}

      {events.length > 1 && (
        <div className="mt-1.5 border-t border-slate-500/20 pt-1 text-[10px] text-slate-400 space-y-0.5">
          {events.slice(1, 4).map((ev) => (
            <div key={ev.seq} className="truncate">
              #{ev.seq} {ev.eventType} [{ev.handlerStatus}] {ev.dedupStatus}
              {ev.eventTarget ? ` @${ev.eventTarget}` : ''} → {ev.result} ({ev.scoreBefore}→
              {ev.scoreAfter})
            </div>
          ))}
        </div>
      )}
    </aside>
  );
}

export function TitleLockup() {
  return (
    <div className="flex flex-col items-center select-none">
      <svg
        viewBox="0 0 360 112"
        className="w-[270px] sm:w-[340px] h-auto overflow-visible"
        role="img"
        aria-label="SKIPLINE"
      >
        <defs>
          <linearGradient id="skipline-arc" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#94a3b8" stopOpacity="0.15" />
            <stop offset="65%" stopColor="#5eead4" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#fcd34d" stopOpacity="0.95" />
          </linearGradient>
          <linearGradient id="skipline-text" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#f8fafc" />
            <stop offset="100%" stopColor="#cbd5e1" />
          </linearGradient>
        </defs>

        {/* Delicate skipping trajectory arc above the wordmark */}
        <path
          d="M 46 34 Q 108 6 164 34 Q 214 14 260 34 Q 290 22 314 34"
          fill="none"
          stroke="url(#skipline-arc)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray="4 4"
        />

        {/* Two subtle water touchpoints and final glowing ripple */}
        <ellipse cx="164" cy="36" rx="10" ry="3.5" fill="none" stroke="#5eead4" strokeOpacity="0.4" strokeWidth="1.2" />
        <ellipse cx="260" cy="36" rx="12" ry="4" fill="none" stroke="#5eead4" strokeOpacity="0.6" strokeWidth="1.4" />
        <ellipse cx="314" cy="36" rx="16" ry="5" fill="none" stroke="#fcd34d" strokeOpacity="0.85" strokeWidth="1.6" />
        <ellipse cx="314" cy="36" rx="5" ry="2" fill="#fcd34d" />

        {/* Wordmark */}
        <text
          x="180"
          y="88"
          textAnchor="middle"
          fill="url(#skipline-text)"
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 700,
            fontSize: '54px',
            letterSpacing: '0.14em',
          }}
        >
          SKIPLINE
        </text>
      </svg>
    </div>
  );
}

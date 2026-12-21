export function CyberBackdrop() {
  return (
    <div
      className="fixed inset-0 -z-10 overflow-hidden bg-[#02060d] pointer-events-none select-none"
      aria-hidden="true"
    >
      {/* Subtle electric blue top/center ambient glow */}
      <div
        className="absolute top-[42%] left-1/2 w-[780px] h-[780px] rounded-full animate-float-aura"
        style={{
          background:
            'radial-gradient(circle, rgba(14, 165, 233, 0.22) 0%, rgba(6, 78, 128, 0.14) 36%, rgba(2, 6, 13, 0) 72%)',
          transform: 'translate(-50%, -50%)',
        }}
      />

      {/* Atmospheric stylized dark cyber-knight silhouette echoing the reference framing */}
      <div className="absolute inset-0 flex items-center justify-center opacity-28">
        <svg
          viewBox="0 0 900 900"
          className="w-[min(115vw,920px)] h-[min(115vw,920px)] max-w-none"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <radialGradient id="maskGlow" cx="50%" cy="46%" r="50%">
              <stop offset="0%" stopColor="#1e3a8a" stopOpacity="0.72" />
              <stop offset="55%" stopColor="#082f49" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#02060d" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="edgeRim" x1="200" y1="120" x2="700" y2="760" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.32" />
              <stop offset="50%" stopColor="#0ea5e9" stopOpacity="0.06" />
              <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.24" />
            </linearGradient>
          </defs>
          <circle cx="450" cy="430" r="390" fill="url(#maskGlow)" />
          {/* Armored shoulders & hood contours */}
          <path
            d="M110 860C140 650 220 560 315 510L250 320L450 95L650 320L585 510C680 560 760 650 790 860"
            stroke="url(#edgeRim)"
            strokeWidth="2.5"
            fill="rgba(5, 18, 38, 0.42)"
          />
          {/* Subtle visor lines */}
          <path d="M310 385L415 418L355 442L310 385Z" fill="#0ea5e9" fillOpacity="0.26" />
          <path d="M590 385L485 418L545 442L590 385Z" fill="#0ea5e9" fillOpacity="0.26" />
          {/* Subtle lower angular cheek/mask geometry */}
          <path
            d="M325 515L450 610L575 515L550 595L450 665L350 595L325 515Z"
            fill="#020b1c"
            fillOpacity="0.7"
            stroke="#38bdf8"
            strokeOpacity="0.18"
            strokeWidth="1.5"
          />
          <path
            d="M370 555H530M385 585H515"
            stroke="#67e8f9"
            strokeOpacity="0.24"
            strokeWidth="2"
            strokeDasharray="16 10"
          />
        </svg>
      </div>

      {/* Ultra-fine perspective tech grid fading radially */}
      <div
        className="absolute inset-0 opacity-[0.14]"
        style={{
          backgroundImage:
            'linear-gradient(rgba(34, 211, 238, 0.14) 1px, transparent 1px), linear-gradient(90deg, rgba(34, 211, 238, 0.14) 1px, transparent 1px)',
          backgroundSize: '48px 48px',
          maskImage: 'radial-gradient(ellipse at center, black 10%, transparent 72%)',
          WebkitMaskImage: 'radial-gradient(ellipse at center, black 10%, transparent 72%)',
        }}
      />

      {/* Deep outer vignette */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at center, transparent 34%, rgba(2, 6, 13, 0.88) 92%)',
        }}
      />
    </div>
  );
}

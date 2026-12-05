"use client";

export function AmbientArtwork({ variant = "user" }: { variant?: "user" | "admin" }) {
  return (
    <div
      className={`cy-ambient-art ${variant === "admin" ? "cy-ambient-art-admin" : ""}`}
      aria-hidden="true"
    >
      <svg
        className="cy-ambient-svg"
        viewBox="0 0 430 900"
        fill="none"
        preserveAspectRatio="xMidYMid slice"
        style={{ opacity: variant === "admin" ? 0.55 : 0.35 }}
      >
        <defs>
          <linearGradient id="cy-sky-arc" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#64748b" stopOpacity="0.45" />
            <stop offset="55%" stopColor="#0ea5e9" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#6366f1" stopOpacity="0.1" />
          </linearGradient>
          <linearGradient id="cy-sky-wave" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#94a3b8" stopOpacity="0.16" />
            <stop offset="50%" stopColor="#0284c7" stopOpacity="0.26" />
            <stop offset="100%" stopColor="#64748b" stopOpacity="0.16" />
          </linearGradient>
          <linearGradient id="cy-cloud-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#94a3b8" stopOpacity="0.1" />
            <stop offset="100%" stopColor="#94a3b8" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        <path
          d="M-30 132 C 18 104, 68 102, 108 124 C 138 96, 198 100, 224 128 C 254 114, 294 126, 314 148 L-30 148 Z"
          fill="url(#cy-cloud-fill)"
        />
        <g>
          <circle cx="386" cy="74" r="122" stroke="url(#cy-sky-arc)" strokeWidth="1.2" />
          <circle
            cx="386"
            cy="74"
            r="86"
            stroke="currentColor"
            strokeOpacity="0.45"
            strokeWidth="1.1"
            strokeDasharray="6 6"
          />
          <ellipse
            cx="350"
            cy="108"
            rx="144"
            ry="44"
            transform="rotate(-24 350 108)"
            stroke="currentColor"
            strokeOpacity="0.35"
            strokeWidth="1.1"
          />
        </g>

        <g>
          <path
            d="M-36 334 C 78 290, 178 398, 294 348 C 362 318, 412 336, 466 368"
            stroke="url(#cy-sky-wave)"
            strokeWidth="1.3"
          />
          <path
            d="M-36 362 C 84 320, 182 428, 304 376 C 370 348, 418 364, 466 396"
            stroke="currentColor"
            strokeOpacity="0.35"
            strokeWidth="1.05"
            strokeDasharray="4 6"
          />
        </g>

        <g>
          <path
            d="M-24 686 C 72 642, 152 744, 266 712 C 344 690, 398 714, 458 758"
            stroke="url(#cy-sky-wave)"
            strokeWidth="1.3"
          />
          <path
            d="M328 590 L368 606 V644 C368 673 349 696 328 706 C307 696 288 673 288 644 V606 L328 590 Z"
            stroke="currentColor"
            strokeOpacity="0.42"
            strokeWidth="1.2"
          />
        </g>
      </svg>
    </div>
  );
}

export function CardLineArtwork() {
  return (
    <svg
      className="cy-card-art"
      viewBox="0 0 280 160"
      fill="none"
      aria-hidden="true"
      preserveAspectRatio="xMaxYMid slice"
    >
      <circle cx="240" cy="22" r="98" stroke="#ffffff" strokeOpacity="0.2" strokeWidth="1.4" />
      <circle
        cx="240"
        cy="22"
        r="64"
        stroke="#bae6fd"
        strokeOpacity="0.24"
        strokeWidth="1.2"
        strokeDasharray="5 5"
      />
      <ellipse
        cx="212"
        cy="68"
        rx="114"
        ry="34"
        transform="rotate(-22 212 68)"
        stroke="#ffffff"
        strokeOpacity="0.18"
        strokeWidth="1.25"
      />
      <path
        d="M96 156 C152 108, 210 132, 278 86"
        stroke="#bae6fd"
        strokeOpacity="0.24"
        strokeWidth="1.3"
      />
      <circle cx="176" cy="116" r="3.5" fill="#ffffff" fillOpacity="0.34" />
    </svg>
  );
}

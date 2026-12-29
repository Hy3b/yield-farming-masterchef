export function MasterChefLogo({ variant = "user" }) {
  const isOwner = variant === "owner";
  return (
    <div
      className={`brand-mark ${isOwner ? "owner" : ""}`}
      aria-hidden="true"
    >
      <svg
        width="26"
        height="26"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Chef toque hat */}
        <path
          d="M9.5 16.5C7.015 16.5 5 14.55 5 12.14C5 10.12 6.42 8.42 8.34 7.92C9.04 5.65 11.2 4 13.78 4C14.7 4 15.56 4.21 16.32 4.58C17.08 4.21 17.94 4 18.86 4C21.44 4 23.6 5.65 24.3 7.92C26.22 8.42 27.64 10.12 27.64 12.14C27.64 14.55 25.625 16.5 23.14 16.5H9.5Z"
          fill="currentColor"
          fillOpacity="0.16"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {/* Hat band */}
        <path
          d="M9.5 16.5H23.14V21C23.14 21.83 22.47 22.5 21.64 22.5H11C10.17 22.5 9.5 21.83 9.5 21V16.5Z"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {/* Golden sprout / wheat accent at base */}
        <path
          d="M16.32 27.5V22.5M16.32 25C14.1 25 12.5 23.9 11.8 22.5M16.32 25C18.54 25 20.14 23.9 20.84 22.5"
          stroke={isOwner ? "#e2a749" : "#159960"}
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

const TOKEN_STYLE = {
  FARM: { bg: "linear-gradient(135deg, #f59e0b, #ea580c)", text: "#fff", glyph: "F" },
  ETH: { bg: "linear-gradient(135deg, #627eea, #3f51b5)", text: "#fff", glyph: "Ξ" },
  USDT: { bg: "linear-gradient(135deg, #26a17b, #0e7c5d)", text: "#fff", glyph: "₮" },
  LP: { bg: "linear-gradient(135deg, #94a3b8, #475569)", text: "#fff", glyph: "LP" },
};

const PAIR_TOKENS = {
  LP1: ["ETH", "FARM"],
  LP2: ["USDT", "FARM"],
};

export function TokenGlyph({ symbol, size = "md" }) {
  const s = TOKEN_STYLE[symbol] || TOKEN_STYLE.LP;
  return (
    <span
      className={`token-glyph token-glyph-${size}`}
      style={{ background: s.bg, color: s.text }}
      title={symbol}
    >
      {s.glyph}
    </span>
  );
}

export function PairIcon({ symbol, size = "md" }) {
  const pair = PAIR_TOKENS[symbol] || ["LP", "FARM"];
  return (
    <div className={`pair-icon pair-icon-${size}`} aria-hidden="true">
      <TokenGlyph symbol={pair[0]} size={size} />
      <TokenGlyph symbol={pair[1]} size={size} />
    </div>
  );
}

/** The subtle globe/longitude-latitude motif used across the app. */
export function Globe({
  className,
  stroke = "#ffffff",
  strokeWidth = 1.1,
  dense = false,
}: {
  className?: string;
  stroke?: string;
  strokeWidth?: number;
  dense?: boolean;
}) {
  return (
    <svg
      viewBox="0 0 240 240"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      className={className}
      style={{ width: "100%", height: "100%", display: "block" }}
    >
      <g fill="none" stroke={stroke} strokeWidth={strokeWidth}>
        <circle cx="120" cy="120" r={dense ? 110 : 96} />
        <ellipse cx="120" cy="120" rx={dense ? 110 : 96} ry={dense ? 28 : 36} />
        <ellipse cx="120" cy="120" rx={dense ? 110 : 96} ry={dense ? 58 : 68} />
        {dense ? <ellipse cx="120" cy="120" rx="110" ry="86" /> : null}
        <ellipse cx="120" cy="120" rx={dense ? 28 : 36} ry={dense ? 110 : 96} />
        <ellipse cx="120" cy="120" rx={dense ? 58 : 68} ry={dense ? 110 : 96} />
        {dense ? <ellipse cx="120" cy="120" rx="86" ry="110" /> : null}
        <line x1="120" y1={dense ? 10 : 24} x2="120" y2={dense ? 230 : 216} />
        <line x1={dense ? 10 : 24} y1="120" x2={dense ? 230 : 216} y2="120" />
      </g>
    </svg>
  );
}

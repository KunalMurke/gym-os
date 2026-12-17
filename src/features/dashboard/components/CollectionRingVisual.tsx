import { useTheme } from "@/app/themeContext";

interface CollectionRingVisualProps {
  collectionPct: number;
  timeframeLabel: string;
}

/**
 * Lightweight athletic precision ring showing collection progress against target.
 */
export function CollectionRingVisual({
  collectionPct,
  timeframeLabel,
}: CollectionRingVisualProps) {
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const clamped = Math.max(0, Math.min(100, collectionPct));

  const size = 92;
  const strokeWidth = 7;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  const trackColor = isDark
    ? "rgba(244, 246, 241, 0.10)"
    : "rgba(16, 19, 17, 0.09)";
  const arcColor = isDark ? "#C6FF38" : "#3B5300";

  return (
    <div className="flex items-center gap-3.5">
      <div className="relative flex h-[92px] w-[92px] shrink-0 items-center justify-center">
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="-rotate-90"
          aria-hidden="true"
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={trackColor}
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={arcColor}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="transition-[stroke-dashoffset] duration-500 ease-out"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center tabular-nums">
          <span className="font-display text-lg font-bold leading-none text-ink">
            {clamped}%
          </span>
          <span className="mt-0.5 text-[10px] font-medium text-ink-muted">
            {timeframeLabel}
          </span>
        </div>
      </div>

      <div className="hidden sm:block">
        <p className="text-xs font-medium text-ink">Target pace</p>
        <p className="mt-0.5 text-xs text-ink-muted">
          {clamped}% of expected renewals collected
        </p>
      </div>
    </div>
  );
}

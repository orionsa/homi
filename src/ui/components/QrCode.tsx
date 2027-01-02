export type QrCodeProps = {
  /** The code's squares as an SVG path, one unit each, its quiet edge included (src/lib/qr.ts). */
  path: string;
  /** How many squares wide it is. */
  size: number;
  /** What scanning it does, for someone who can't see it. */
  label: string;
};

/**
 * A code to scan with a phone (spec 016, AC-1.4; contracts/ui-components.md).
 * Dark on white in every theme: many cameras can't read it the other way round.
 */
export function QrCode({ path, size, label }: QrCodeProps) {
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className="size-56 rounded-lg bg-scan-paper text-scan-ink"
    >
      <path d={path} fill="currentColor" />
    </svg>
  );
}

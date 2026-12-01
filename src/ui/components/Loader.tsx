import { homiMark } from "../brand";

export type LoaderProps = {
  /** Required: what's happening, read out by screen readers ("Loading…"). */
  label: string;
};

/**
 * The Homi loader: the logo's roof and check draw in and then leave, on a
 * loop, in the house's accent colour. With "reduce motion" on, the logo stays
 * whole and only fades gently. The animations are in src/app/globals.css.
 */
export function Loader({ label }: LoaderProps) {
  return (
    <div role="status" className="inline-flex text-accent">
      <svg
        viewBox="0 0 100 100"
        aria-hidden="true"
        focusable="false"
        className="size-14 motion-reduce:animate-pulse"
        fill="none"
        stroke="currentColor"
        strokeWidth={homiMark.strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path pathLength={100} d={homiMark.roof} className="motion-safe:animate-homi-roof" />
        <path pathLength={100} d={homiMark.check} className="motion-safe:animate-homi-check" />
      </svg>
      <span className="sr-only">{label}</span>
    </div>
  );
}

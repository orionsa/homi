import { homiMark } from "../brand";

/**
 * The Homi logo: the mark (a roof and a check) and the Latin wordmark, in the
 * house's accent colour (docs/product/ui-ux.md "Brand"). The same in both
 * languages; its name for screen readers is "Homi".
 */
export function HomiLogo() {
  return (
    <span role="img" aria-label="Homi" className="inline-flex items-center gap-2 text-accent">
      <svg
        viewBox="0 0 100 100"
        aria-hidden="true"
        focusable="false"
        className="size-8 shrink-0"
        fill="none"
        stroke="currentColor"
        strokeWidth={homiMark.strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={homiMark.roof} />
        <path d={homiMark.check} />
      </svg>
      <span aria-hidden="true" dir="ltr" className="text-title font-bold">
        Homi
      </span>
    </span>
  );
}

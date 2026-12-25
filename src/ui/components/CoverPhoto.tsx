/**
 * The house's cover photo, wide across the top of a card (spec 002, T016;
 * AC-4.1). Decorative: the house's name is always shown next to it, so the
 * picture has no text of its own for screen readers.
 */
export function CoverPhoto({ src }: { src: string }) {
  return (
    <span className="block aspect-[3/1] w-full overflow-hidden rounded-lg bg-muted look:rounded-xl">
      {/* eslint-disable-next-line @next/next/no-img-element -- served by /photos with its own caching */}
      <img src={src} alt="" className="size-full object-cover" />
    </span>
  );
}

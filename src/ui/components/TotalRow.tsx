/**
 * The total under a list of amounts (spec 012): both sides in the label's
 * weight, under a line in today's design. The new look has no line.
 */
export function TotalRow({
  label,
  amount,
}: {
  label: string;
  /** Already formatted. */
  amount: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-t border-border px-1 pt-2 look:border-t-0">
      <span className="text-start text-label font-medium text-foreground">{label}</span>
      <span className="text-start text-label font-medium text-foreground">
        <bdi>{amount}</bdi>
      </span>
    </div>
  );
}

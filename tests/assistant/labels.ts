/**
 * From the names in messages.ts ("m:נועם", "c:supermarket") to the labels Homi
 * gave them in one request ("m3", "c3"). Plain TypeScript that Node 24 runs directly.
 */
export type FindLabel = (kind: "m" | "l" | "c" | "s", name: string) => string | undefined;

export function withLabels(reading: unknown, find: FindLabel): unknown {
  if (Array.isArray(reading)) return reading.map((each) => withLabels(each, find));
  if (typeof reading === "string") {
    const match = /^([mlcs]):(.+)$/.exec(reading);
    if (!match) return reading;
    const kind = match[1] as Parameters<FindLabel>[0];
    return find(kind, match[2]!) ?? { m: "m0", l: "unknown", c: "c0", s: "none" }[kind];
  }
  if (typeof reading !== "object" || reading === null) return reading;
  return Object.fromEntries(
    Object.entries(reading).map(([name, value]) => [name, withLabels(value, find)]),
  );
}

// Health check for uptime monitoring. Reveals nothing about the app or its
// settings: just whether it's running (contracts/routes.md).
export const dynamic = "force-dynamic";

export function GET(): Response {
  return Response.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
}

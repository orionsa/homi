/**
 * One live channel per house, shared by the screens that listen to it
 * (spec 005, T009; research R2).
 *
 * Supabase hands back the channel that's already open for a topic, so two
 * screens can't each open and close their own: moving from Shopping to a
 * list would give the list the channel Shopping is closing, and it would
 * hear nothing. Here, screens add and remove listeners; the channel opens
 * with the first, and closes a moment after the last leaves, so moving
 * between shopping screens keeps it open.
 */

export type HouseListener = {
  /** A message on the house's channel. */
  onMessage: (payload: unknown) => void;
  /**
   * The channel joined: changes made before it (since the screen was drawn,
   * or during a break) may have been missed. `again` is true when the
   * channel had joined before (a reconnect), even if this screen started
   * listening after that first join.
   */
  onJoined: (again: boolean) => void;
};

export type OpenChannel = (
  houseId: string,
  handlers: { onMessage: (payload: unknown) => void; onJoined: () => void },
) => { close: () => void };

/** How long a channel stays open with nobody listening, for the next screen. */
export const LINGER_MS = 2_000;

export function houseChannels(open: OpenChannel, lingerMs: number = LINGER_MS) {
  type House = {
    listeners: Set<HouseListener>;
    channel: { close: () => void };
    joined: boolean;
    closing: ReturnType<typeof setTimeout> | null;
  };
  const houses = new Map<string, House>();

  return {
    /** Starts listening on a house's channel; returns the way to stop. */
    listen(houseId: string, listener: HouseListener): () => void {
      let house = houses.get(houseId);
      if (!house) {
        const listeners = new Set<HouseListener>();
        const opening: House = {
          listeners,
          channel: { close: () => undefined },
          joined: false,
          closing: null,
        };
        opening.channel = open(houseId, {
          onMessage: (payload) => listeners.forEach((each) => each.onMessage(payload)),
          onJoined: () => {
            const again = opening.joined;
            opening.joined = true;
            listeners.forEach((each) => each.onJoined(again));
          },
        });
        house = opening;
        houses.set(houseId, house);
      }
      if (house.closing) {
        clearTimeout(house.closing);
        house.closing = null;
      }
      house.listeners.add(listener);
      const current = house;

      return () => {
        current.listeners.delete(listener);
        if (current.listeners.size > 0 || current.closing) return;
        current.closing = setTimeout(() => {
          if (houses.get(houseId) === current) houses.delete(houseId);
          current.channel.close();
        }, lingerMs);
      };
    },
  };
}

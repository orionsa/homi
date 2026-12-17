import type { Push, PushDevice, PushPayload } from "./outcome";
import { outcomeOf } from "./outcome";

/**
 * A stand-in push service for tests (spec 008, T004): it records every push
 * and answers with the status codes a test chose for a device (201 by
 * default), one per push, the last repeating. Never touches the network.
 */
export class FakePushService {
  readonly pushes: { device: PushDevice; payload: PushPayload }[] = [];
  private readonly answers = new Map<string, (number | null)[]>();

  /** The next answers for a device; null is "no answer". */
  answer(endpoint: string, ...statuses: (number | null)[]): void {
    this.answers.set(endpoint, statuses);
  }

  /** What was pushed to one device. */
  to(endpoint: string): PushPayload[] {
    return this.pushes
      .filter((each) => each.device.endpoint === endpoint)
      .map((each) => each.payload);
  }

  readonly push: Push = async (device, payload) => {
    this.pushes.push({ device, payload });
    const queued = this.answers.get(device.endpoint) ?? [];
    const status = queued.length > 1 ? queued.shift()! : (queued[0] ?? 201);
    return outcomeOf(status);
  };
}

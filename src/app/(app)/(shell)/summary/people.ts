import { photoUrl } from "@/lib/photos/paths";
import type { EventParticipant } from "@/modules/tasks";
import { isMemberColor, type SummaryPerson } from "@/ui";

/**
 * An event's participants for its summary card (spec 012): the members with
 * their avatars, and everyone's name in words. A guest has no avatar, so the
 * card also shows guests' names.
 */
export function eventPeople(
  participants: readonly EventParticipant[],
  nameOf: (participant: EventParticipant) => string,
): { people: SummaryPerson[]; guests: string[]; names: string[] } {
  return {
    people: participants.flatMap((participant) =>
      participant.kind === "member"
        ? [
            {
              name: participant.person.name,
              label: nameOf(participant),
              color: isMemberColor(participant.person.color) ? participant.person.color : 1,
              photoUrl: photoUrl(participant.person.photoPath),
            },
          ]
        : [],
    ),
    guests: participants.filter((each) => each.kind === "guest").map(nameOf),
    names: participants.map(nameOf),
  };
}

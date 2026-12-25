import { ListCard } from "./shopping/ListCard";
import { TodaySection } from "./TodaySection";

export type TodayList = { id: string; name: string; userName: boolean; count: string };

/**
 * Shopping on Today (spec 008, AC-8.5): each current list with items, its
 * name and how many items, opening the list. "<name> is going shopping"
 * stays above it, as spec 005 built it.
 */
export function TodayShopping({ title, lists }: { title: string; lists: TodayList[] }) {
  return (
    <TodaySection id="today-shopping" title={title} rows="loose">
      {lists.map((list) => (
        <li key={list.id}>
          <ListCard
            href={`/shopping/lists/${list.id}`}
            name={list.name}
            userName={list.userName}
            count={list.count}
          />
        </li>
      ))}
    </TodaySection>
  );
}

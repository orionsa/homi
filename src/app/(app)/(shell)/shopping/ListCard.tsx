"use client";

import { useRouter } from "next/navigation";

import { Card, Text } from "@/ui";

/** One list on Shopping: its name and how many items are on it; pressing it opens the list. */
export function ListCard({
  href,
  name,
  userName,
  count,
}: {
  href: string;
  name: string;
  /** The name is one a person typed: it keeps its own direction. */
  userName: boolean;
  count: string;
}) {
  const router = useRouter();
  return (
    <Card onPress={() => router.push(href)}>
      <div className="flex flex-col gap-1">
        <Text variant="subtitle" userText={userName}>
          {name}
        </Text>
        <Text tone="muted">{count}</Text>
      </div>
    </Card>
  );
}

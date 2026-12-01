import { getTranslations } from "next-intl/server";

import {
  ArrowLeft,
  ArrowRight,
  Avatar,
  AvatarStack,
  Button,
  Card,
  Chip,
  IconButton,
  Input,
  Text,
} from "@/ui";

// Sample people for the demo (not real data).
const sampleMembers = [
  { name: "דנה כהן", color: 6 },
  { name: "Sam Lee", color: 9 },
  { name: "נועה לוי", color: 12 },
  { name: "Yossi Ben", color: 2 },
  { name: "Avi", color: 4 },
] as const;

// Temporary home page: proves the app runs in the visitor's language, the
// device's light or dark mode and the accent colour, and shows the first
// components (T011, T012). Replaced by the placeholder home screen in T021.
export default async function HomePage() {
  const t = await getTranslations("home");
  return (
    <main className="flex flex-col gap-4 p-4">
      <Text variant="display" tone="accent">
        Homi
      </Text>
      <Text tone="muted">{t("tagline")}</Text>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary">{t("demo.primary")}</Button>
        <Button variant="secondary">{t("demo.secondary")}</Button>
        <Button variant="ghost">{t("demo.ghost")}</Button>
        <Button variant="danger">{t("demo.danger")}</Button>
      </div>
      <div className="flex items-center gap-2">
        <Button variant="secondary" icon={ArrowLeft}>
          {t("demo.back")}
        </Button>
        <IconButton icon={ArrowRight} label={t("demo.next")} variant="primary" />
      </div>
      <div className="flex items-center gap-3">
        <Avatar name={sampleMembers[0].name} color={sampleMembers[0].color} size="lg" />
        <Avatar name={sampleMembers[1].name} color={sampleMembers[1].color} size="lg" />
        <AvatarStack members={[...sampleMembers]} max={3} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Chip tone="success">{t("demo.done")}</Chip>
        <Chip memberColor={sampleMembers[0].color}>{sampleMembers[0].name}</Chip>
        <Chip memberColor={sampleMembers[1].color}>{sampleMembers[1].name}</Chip>
        <Chip selected>{t("demo.primary")}</Chip>
      </div>
      <Input
        label={t("demo.amountLabel")}
        hint={t("demo.amountHint")}
        startAdornment="₪"
        inputMode="decimal"
      />
      <Card>
        <Text>{t("demo.card")}</Text>
      </Card>
    </main>
  );
}

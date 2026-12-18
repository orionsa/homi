import { createServerClient } from "@supabase/ssr";

import { SEED_HOUSES } from "../../../scripts/seed.ts";
import { addTaskTo, expect, test } from "../fixtures";
import { deleteTask } from "../notifications-browser";

// Spec 008, T019 (AC-8.9): on a production-mode build (HOMI_ENV=production,
// playwright.config.ts "production-mode") with `tasks`, `shopping` and
// `finance` off, as they are until the product owner turns them on, Today
// shows none of the sections they own, even in House A, which has tasks,
// events, shopping lists with items and bills. An open to-do due today is
// added for the test and deleted afterwards. (The
// switches are shared by every test running at the same time, so this can't
// turn one on while the others are off; each section's own switch is in
// src/app/(app)/(shell)/page.tsx.)
//
// Production offers only Google sign-in, so the member's session is made
// with Supabase's own library against the local test login and handed to the
// browser as the same cookies the app would set (as in tasks.spec.ts).

const houseA = SEED_HOUSES.find((house) => house.name === "Test House A")!.id;

test("008 AC-8.9 with tasks off Today shows none of its sections", async ({
  page,
  context,
  member,
  baseURL,
}) => {
  test.setTimeout(90_000);
  // Open, so it names no member: the member is removed after the test.
  const task = await addTaskTo(houseA, {
    title: "Production today check",
    dueOn: new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date()),
  });
  try {
    const cookies: { name: string; value: string }[] = [];
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll: () => [],
          setAll: (set: { name: string; value: string }[]) => {
            cookies.push(...set);
          },
        },
      },
    );
    const { error } = await supabase.auth.signInWithPassword({
      email: member.email,
      password: member.password,
    });
    expect(error).toBeNull();
    await context.addCookies(cookies.map(({ name, value }) => ({ name, value, url: baseURL! })));

    await page.goto("/");
    await expect(page.getByText(member.displayName)).toBeVisible();
    await expect(page.locator('section[data-testid^="today-"]')).toHaveCount(0);
    await expect(page.getByText("Production today check")).toHaveCount(0);
  } finally {
    await deleteTask(task);
  }
});

// Spec 009, T013 (AC-8.5): with `dashboard` off (and `finance`, as in
// production until the owner turns them on), Today has no budget section,
// even in House A, whose seed has budgets this month (T018).
test("009 AC-8.5 with dashboard off, Today has no budget section", async ({
  page,
  context,
  member,
  baseURL,
}) => {
  const cookies: { name: string; value: string }[] = [];
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => [],
        setAll: (set: { name: string; value: string }[]) => {
          cookies.push(...set);
        },
      },
    },
  );
  const { error } = await supabase.auth.signInWithPassword({
    email: member.email,
    password: member.password,
  });
  expect(error).toBeNull();
  await context.addCookies(cookies.map(({ name, value }) => ({ name, value, url: baseURL! })));

  await page.goto("/");
  await expect(page.getByText(member.displayName)).toBeVisible();
  await expect(page.getByTestId("today-budget")).toHaveCount(0);
  await expect(page.getByText(/בתקציב|budgeted/)).toHaveCount(0);
});

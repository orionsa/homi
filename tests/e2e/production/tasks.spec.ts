import { createServerClient } from "@supabase/ssr";

import { SEED_HOUSES } from "../../../scripts/seed.ts";
import { seedTasksId } from "../../../scripts/seed-tasks.ts";
import { expect, test } from "../fixtures";

// Spec 007, T021 (AC-10.4): on a production-mode build (HOMI_ENV=production,
// playwright.config.ts "production-mode") with the `tasks` switch off, as it
// is until the product owner turns it on, every tasks, calendar and events
// address answers "page not found", and the menu, "+" and the home screen
// offer neither tasks nor events, even to a signed-in member of a house with
// tasks. The addresses use House A's real seeded task and event, which the
// member can open with the switch on. That every tasks action refuses while
// the switch is off is checked in src/app/(app)/(shell)/tasks/release-gate.test.ts.
//
// Production offers only Google sign-in, so the member's session is made
// with Supabase's own library against the local test login and handed to the
// browser as the same cookies the app would set (as in shopping.spec.ts).

const houseA = SEED_HOUSES.find((house) => house.name === "Test House A")!.id;
const TASK = seedTasksId(houseA, "todo-gate");
const EVENT = seedTasksId(houseA, "event-visit");

const TASKS_ADDRESSES = [
  "/tasks",
  "/tasks?view=open",
  "/tasks/new",
  `/tasks/new?event=${EVENT}`,
  `/tasks/${TASK}`,
  `/tasks/${TASK}/edit`,
  "/tasks/deleted",
  "/tasks/calendar",
  "/tasks/calendar?view=month",
  "/events",
  "/events/new",
  `/events/${EVENT}`,
  `/events/${EVENT}/edit`,
  "/events/deleted",
];

test("007 AC-10.4 with tasks off, every tasks and events page is not found", async ({
  page,
  context,
  member,
  baseURL,
}) => {
  test.setTimeout(90_000);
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

  // Signed in: home shows the member's house, and no tasks or events anywhere.
  await page.goto("/");
  await expect(page.getByText(member.displayName)).toBeVisible();
  await expect(page.getByRole("link", { name: /^(משימות|Tasks|אירועים|Events)$/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /^(משימה|Task|אירוע|Event)$/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^(משימה|Task|אירוע|Event)$/ })).toHaveCount(0);
  await expect(page.locator('a[href^="/tasks"], a[href^="/events"]')).toHaveCount(0);

  for (const path of TASKS_ADDRESSES) {
    await page.goto(path);
    await expect(
      page.getByRole("heading", { name: /הדף לא נמצא|Page not found/ }),
      path,
    ).toBeVisible();
  }
});

import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

import { sql } from "kysely";

import { withUserTransaction } from "@/lib/db/transaction";
import { parseEnv } from "@/lib/env";
import { handleTelegramRequest } from "@/lib/telegram/handler";
import { createConnectLink, httpAi, setAssistant, type Bot } from "@/modules/assistant";

import { startFakeAi } from "../fakes/ai-server";
import { startFakeTelegram, type Person } from "../fakes/telegram-server";
import type { Fixtures, TestMember } from "./fixtures";

/**
 * What the assistant's integration tests share (spec 016): a fake Telegram and
 * a fake AI of their own, and Homi's real webhook between them, over HTTP.
 * Every secret is made for the run.
 */
export type AssistantWorld = Awaited<ReturnType<typeof startAssistantWorld>>;
export type AssistantHouse = Awaited<ReturnType<AssistantWorld["house"]>>;

/** Keeps an AI answer from taking 30 seconds when a test makes it slow. */
const AI_TIME_LIMIT_MS = 600;

export async function startAssistantWorld(fixtures: Fixtures) {
  const secret = randomBytes(32).toString("hex");
  const token = `${randomInt(1000, 99999)}:${randomBytes(24).toString("base64url")}`;
  const ai = await startFakeAi();
  /** Told to Homi's webhook for the next calls. */
  const replace: Partial<Bot> = {};
  /** The houses whose notifications and calendars would be sent now. */
  const saved: string[] = [];

  const homi = createServer((request, response) => {
    void (async () => {
      let body = "";
      for await (const chunk of request) body += String(chunk);
      const answer = await handleTelegramRequest(
        new Request(`http://homi${request.url}`, {
          method: request.method,
          headers: request.headers as Record<string, string>,
          body,
        }),
        {
          env,
          onSaved: (houseId) => saved.push(houseId),
          replace: {
            db: fixtures.db,
            ai: httpAi(
              { baseUrl: ai.url, apiKey: token, model: "fake", providerName: "Fake" },
              { timeLimitMs: AI_TIME_LIMIT_MS },
            ),
            ...replace,
          },
        },
      );
      response.writeHead(answer.status).end(await answer.text());
    })();
  });
  await new Promise<void>((resolve) => homi.listen(0, "127.0.0.1", resolve));
  const webhookUrl = `http://127.0.0.1:${(homi.address() as AddressInfo).port}/api/telegram`;
  const telegram = await startFakeTelegram({ token, secret, webhookUrl });
  const env = parseEnv({
    HOMI_ENV: "local",
    NEXT_PUBLIC_APP_URL: "http://localhost:3000",
    NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "not-used",
    SUPABASE_SERVICE_ROLE_KEY: "not-used",
    DATABASE_URL: "postgresql://not-used",
    JOB_SECRET: secret,
    TELEGRAM_BOT_TOKEN: token,
    TELEGRAM_BOT_USERNAME: "homi_fake_bot",
    TELEGRAM_WEBHOOK_SECRET: secret,
    TELEGRAM_API_URL: telegram.url,
    AI_BASE_URL: ai.url,
    AI_API_KEY: token,
    AI_MODEL: "fake",
    AI_PROVIDER_NAME: "Fake",
  });

  const as = <T>(member: TestMember, step: Parameters<typeof withUserTransaction<T>>[1]) =>
    withUserTransaction(member.user, step, fixtures.db);
  const person = (name = "Someone"): Person => ({
    id: randomInt(1, 2 ** 47),
    name,
    username: `u_${randomBytes(6).toString("hex")}`,
  });
  const codeFor = async (member: TestMember) => (await as(member, createConnectLink)).code;

  /** Links a Telegram account to a member by pressing Start, as people do. */
  async function connect(member: TestMember, account = person()): Promise<Person> {
    await telegram.write(account, `/start ${await codeFor(member)}`);
    return account;
  }

  /** A house with an admin and another adult who can sign in, a kid, a list, and the assistant on. */
  async function house(name: string, { on = true } = {}) {
    const adult = await fixtures.moneyHouse(name);
    const admin = await fixtures.memberWithLogin(adult.houseId, "admin", "Dan");
    const kid = await fixtures.kidIn(adult.houseId, "נועם");
    await sql`update identity.members set display_name = 'Noa', language = 'en'
              where id = ${adult.memberId}`.execute(fixtures.db);
    await sql`update identity.members set language = 'en' where id = ${admin.memberId}`.execute(
      fixtures.db,
    );
    const list = { id: randomUUID(), tripId: randomUUID() };
    await sql`insert into shopping.lists (id, house_id, kind, is_main)
              values (${list.id}, ${adult.houseId}, 'recurring', true)`.execute(fixtures.db);
    await sql`insert into shopping.trips (id, house_id, list_id)
              values (${list.tripId}, ${adult.houseId}, ${list.id})`.execute(fixtures.db);
    if (on) await as(admin, (tx) => setAssistant(tx, { on: true }));
    return { name, adult, admin, kid, list, houseId: adult.houseId };
  }

  /** The bot's messages to someone since `from`, and the last one. */
  const said = (who: Person) => telegram.botMessages(who).map(({ text }) => text);
  const last = (who: Person) => telegram.botMessages(who).at(-1)!;

  /** Everything a house has that the assistant can add, straight from the database. */
  async function contents(houseId: string) {
    const rows = async <T>(query: ReturnType<typeof sql<T>>) =>
      (await query.execute(fixtures.db)).rows;
    return {
      tasks: await rows(sql<{
        id: string;
        title: string;
        type: string;
        status: string;
        assignee_id: string | null;
        created_by: string;
      }>`select id, title, type, status, assignee_id, created_by from tasks.tasks
         where house_id = ${houseId} and deleted_at is null order by created_at, title`),
      expenses: await rows(sql<{
        id: string;
        amount: number;
        category_id: string;
        paid_by: string;
        is_must: boolean;
        created_by: string;
      }>`select id, amount::int as amount, category_id, paid_by, is_must, created_by
         from finance.expenses where house_id = ${houseId} and deleted_at is null
         order by created_at, amount`),
      items: await rows(sql<{
        id: string;
        name: string;
        quantity: string | null;
        created_by: string;
      }>`select id, name, quantity, created_by from shopping.trip_items
         where house_id = ${houseId} and deleted_at is null order by name`),
    };
  }

  /** Moves a house's handled messages back in time, which the audit columns don't allow. */
  const ageMessages = (houseId: string, hours: number) =>
    fixtures.db.transaction().execute(async (tx) => {
      await sql`set local session_replication_role = replica`.execute(tx);
      await sql`update assistant.messages set created_at = created_at - make_interval(hours => ${hours})
                where house_id = ${houseId}`.execute(tx);
    });

  const close = async () => {
    await telegram.close();
    await ai.close();
    await new Promise<void>((resolve) => {
      homi.close(() => resolve());
      homi.closeAllConnections();
    });
  };
  return {
    telegram,
    ai,
    webhookUrl,
    secret,
    token,
    replace,
    saved,
    as,
    person,
    codeFor,
    connect,
    house,
    said,
    last,
    contents,
    ageMessages,
    close,
  };
}

/** Parts of a reading, with every field there, as the AI must answer. */
export const notSaid = { kind: "not-said" };
export const inDays = (days: number) => ({ kind: "in-days", days });
export const at = (hour: number, minute = 0) => ({ kind: "at", hour, minute, part: "not-said" });
export const members = (...labels: string[]) => ({
  kind: "members",
  members: labels.map((name) => `m:${name}`),
});
export const job = (title: string, more = {}) => ({
  kind: "job",
  title,
  day: notSaid,
  time: notSaid,
  isVisit: false,
  assignee: notSaid,
  forWhom: notSaid,
  ...more,
});
export const items = (lines: string[], list = "not-said") => ({ kind: "items", list, lines });
export const expense = (amount: string, categories: string[], description = "", more = {}) => ({
  kind: "expense",
  amountWritten: amount,
  amount,
  currency: "not-said",
  categories: categories.map((key) => `c:${key}`),
  must: "not-said",
  paidBy: { kind: "me" },
  day: notSaid,
  store: "none",
  description,
  ...more,
});
export const reading = (...things: object[]) => ({ answersQuestion: false, things });
export const answering = (...things: object[]) => ({ answersQuestion: true, things });

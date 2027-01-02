/**
 * A fake Telegram (spec 016, research R13): a small HTTP server that stands in
 * for Telegram's Bot API and for the people who write to the bot, so tests and
 * local runs never reach the real one. It keeps everything in memory.
 *
 * - **Strict where Telegram is**: the bot's key in the address, the fields of
 *   each method, 4,096 characters a message and 64 bytes a button.
 * - **People**: `write`, `press` and `raw` call Homi's webhook as Telegram would,
 *   with the secret. Each answers with Homi's HTTP status, and tries again after
 *   409 and 500 only when asked to, so tests decide.
 * - **Told to misbehave**: `failNext` makes the next calls of a method fail;
 *   `block` makes a person's chat answer 403.
 * - **Looked at**: `sent`, `calls`, and a page at `/` where you can write to the
 *   bot and press its buttons by hand.
 *
 * Written in plain TypeScript that Node 24 runs directly (no build step).
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

import { z } from "zod";

const buttonSchema = z.union([
  z.strictObject({ text: z.string().min(1), url: z.url() }),
  z.strictObject({
    text: z.string().min(1),
    callback_data: z.string().refine((data) => Buffer.byteLength(data) <= 64),
  }),
]);
const keyboardSchema = z.strictObject({ inline_keyboard: z.array(z.array(buttonSchema)) });
const textSchema = z.string().min(1).max(4096);
const chatId = z.int();

/** Every method Homi may call, and what each takes. Anything else is refused. */
const METHODS = {
  sendMessage: z.strictObject({
    chat_id: chatId,
    text: textSchema,
    link_preview_options: z.strictObject({ is_disabled: z.boolean() }),
    reply_markup: keyboardSchema,
  }),
  editMessageText: z.strictObject({
    chat_id: chatId,
    message_id: z.int(),
    text: textSchema,
    link_preview_options: z.strictObject({ is_disabled: z.boolean() }),
    reply_markup: keyboardSchema,
  }),
  editMessageReplyMarkup: z.strictObject({
    chat_id: chatId,
    message_id: z.int(),
    reply_markup: keyboardSchema,
  }),
  sendChatAction: z.strictObject({ chat_id: chatId, action: z.literal("typing") }),
  answerCallbackQuery: z.strictObject({
    callback_query_id: z.string(),
    text: z.string().max(200).optional(),
    show_alert: z.boolean().optional(),
  }),
  leaveChat: z.strictObject({ chat_id: chatId }),
  getMe: z.looseObject({}),
  getWebhookInfo: z.looseObject({}),
  setWebhook: z.strictObject({
    url: z.url(),
    secret_token: z.string().min(1),
    max_connections: z.int().min(1).max(100),
    allowed_updates: z.array(z.string()),
  }),
  deleteWebhook: z.looseObject({}),
} as const;
type Method = keyof typeof METHODS;

export type FakeButton = { text: string; url?: string; press?: string };
export type FakeMessage = {
  chatId: number;
  messageId: number;
  text: string;
  buttons: FakeButton[];
  /** Who wrote it: the bot, or the person. */
  from: "bot" | "person";
};
export type Person = { id: number; name: string; username?: string };
export type FakeTelegram = Awaited<ReturnType<typeof startFakeTelegram>>;

export async function startFakeTelegram({
  port = 0,
  token,
  username = "homi_fake_bot",
  webhookUrl,
  secret,
  examples = [],
}: {
  port?: number;
  /** The bot's key. Made up for each run, never a real one. */
  token: string;
  username?: string;
  /** Where Homi is; setWebhook changes it. */
  webhookUrl?: string;
  secret?: string;
  /** Messages the page offers to send. */
  examples?: string[];
}) {
  let webhook = webhookUrl && secret ? { url: webhookUrl, secret } : null;
  let nextId = 1;
  const messages: FakeMessage[] = [];
  const calls: { method: string; body: Record<string, unknown> }[] = [];
  const failures: { method: string; status: number }[] = [];
  const blocked = new Set<number>();
  const pressAnswers: (string | null)[] = [];

  const buttonsOf = (body: unknown): FakeButton[] =>
    (body as z.infer<(typeof METHODS)["sendMessage"]>).reply_markup.inline_keyboard
      .flat()
      .map((button) =>
        "url" in button
          ? { text: button.text, url: button.url }
          : { text: button.text, press: button.callback_data },
      );

  /** One call to the Bot API: an HTTP status and Telegram's kind of answer. */
  function answer(method: string, body: unknown): [number, unknown] {
    const refuse = (status: number, description: string): [number, unknown] => [
      status,
      { ok: false, error_code: status, description },
    ];
    if (!(method in METHODS)) return refuse(404, "Not Found");
    const read = METHODS[method as Method].safeParse(body);
    if (!read.success) return refuse(400, `Bad Request: ${read.error.message}`);
    const call = read.data as {
      chat_id: number;
      message_id: number;
      text: string;
      url: string;
      secret_token: string;
    };
    calls.push({ method, body: { ...call } });
    const failing = failures.findIndex((each) => each.method === method);
    if (failing >= 0) return refuse(failures.splice(failing, 1)[0]!.status, "told to fail");
    if (blocked.has(call.chat_id) && method !== "getMe") {
      return refuse(403, "Forbidden: bot was blocked by the user");
    }
    const message = messages.find(
      (each) => each.chatId === call.chat_id && each.messageId === call.message_id,
    );
    switch (method as Method) {
      case "sendMessage": {
        const sent: FakeMessage = {
          chatId: call.chat_id,
          messageId: nextId++,
          text: call.text,
          buttons: buttonsOf(call),
          from: "bot",
        };
        messages.push(sent);
        return [200, { ok: true, result: { message_id: sent.messageId } }];
      }
      case "editMessageText":
      case "editMessageReplyMarkup": {
        if (message?.from !== "bot") return refuse(400, "Bad Request: message to edit not found");
        const buttons = buttonsOf(call);
        const text = method === "editMessageText" ? call.text : message.text;
        if (text === message.text && JSON.stringify(buttons) === JSON.stringify(message.buttons)) {
          return refuse(400, "Bad Request: message is not modified");
        }
        Object.assign(message, { text, buttons });
        return [200, { ok: true, result: true }];
      }
      case "answerCallbackQuery":
        pressAnswers.push(call.text ?? null);
        return [200, { ok: true, result: true }];
      case "getMe":
        return [200, { ok: true, result: { id: 1, is_bot: true, username } }];
      case "getWebhookInfo":
        return [200, { ok: true, result: { url: webhook?.url ?? "", pending_update_count: 0 } }];
      case "setWebhook":
        webhook = { url: call.url, secret: call.secret_token };
        return [200, { ok: true, result: true }];
      case "deleteWebhook":
        webhook = null;
        return [200, { ok: true, result: true }];
      default:
        return [200, { ok: true, result: true }];
    }
  }

  /** Telegram calls Homi. Null when no webhook is set: nothing is called. */
  async function raw(update: unknown, secretToken = webhook?.secret): Promise<number | null> {
    if (!webhook) return null;
    const response = await fetch(webhook.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(secretToken && { "X-Telegram-Bot-Api-Secret-Token": secretToken }),
      },
      body: JSON.stringify(update),
    });
    await response.arrayBuffer();
    return response.status;
  }

  const fromOf = ({ id, name, username: handle }: Person) => ({
    id,
    is_bot: false,
    first_name: name,
    ...(handle && { username: handle }),
  });
  const chatOf = ({ id }: Person) => ({ id, type: "private" });

  /** What Telegram sends for a message, so a test can send the same one twice. */
  function messageUpdate(person: Person, text: string | null, more: Record<string, unknown> = {}) {
    const messageId = nextId++;
    messages.push({
      chatId: person.id,
      messageId,
      text: text ?? "(not text)",
      buttons: [],
      from: "person",
    });
    return {
      update_id: messageId,
      message: {
        message_id: messageId,
        date: Math.floor(Date.now() / 1000),
        chat: chatOf(person),
        from: fromOf(person),
        ...(text !== null && { text }),
        ...more,
      },
    };
  }
  function pressUpdate(person: Person, message: FakeMessage, data: string) {
    return {
      update_id: nextId++,
      callback_query: {
        id: String(nextId++),
        from: fromOf(person),
        message: {
          message_id: message.messageId,
          date: Math.floor(Date.now() / 1000),
          chat: chatOf(person),
        },
        data,
      },
    };
  }

  const write = (person: Person, text: string) => raw(messageUpdate(person, text));
  /** Presses a button of a message by the text on it. */
  async function press(person: Person, message: FakeMessage, button: string) {
    const found = message.buttons.find(({ text }) => text === button);
    if (!found?.press) throw new Error(`No button "${button}" there.`);
    return raw(pressUpdate(person, message, found.press));
  }
  /** What the bot wrote to someone, oldest first. */
  const botMessages = (person: { id: number }) =>
    messages.filter((each) => each.chatId === person.id && each.from === "bot");

  // ---- The page ------------------------------------------------------------------------------------

  const ME: Person = { id: 1001, name: "You", username: "you_in_the_fake" };
  let lastStatus: number | null | undefined;

  function page(response: ServerResponse): void {
    const shown = messages
      .filter(({ chatId: chat }) => chat === ME.id)
      .map((message) => {
        const buttons = message.buttons.map((button) =>
          button.url
            ? `<a href="${escape(button.url)}" target="_blank">${escape(button.text)}</a>`
            : `<button name="press" value="${escape(`${message.messageId}|${button.press}`)}">${escape(button.text)}</button>`,
        );
        return `<li><strong>${message.from === "bot" ? "Homi" : "You"}</strong>
          <pre dir="auto">${escape(message.text)}</pre>${buttons.join(" ")}</li>`;
      });
    const samples = examples.map(
      (text) => `<option value="${escape(text)}">${escape(text)}</option>`,
    );
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(
      `<!doctype html><meta charset="utf-8"><title>Fake Telegram</title>
      <h1>Fake Telegram: @${escape(username)}</h1>
      <p>Homi is at ${escape(webhook?.url ?? "nowhere (no webhook)")}.
      ${lastStatus === undefined ? "" : `Its last answer: ${lastStatus ?? "none"}.`}</p>
      <p>To connect, tap "Connect Telegram" in Homi, and paste the address it opens here.</p>
      <form method="post" action="/say"><ul>${shown.join("") || "<li>Nothing yet</li>"}</ul></form>
      <form method="post" action="/say">
        <label>A message, or the connect address<br>
        <input name="text" size="80" list="examples" dir="auto" autofocus></label>
        <datalist id="examples">${samples.join("")}</datalist> <button>Send</button>
      </form>`,
    );
  }

  async function say(form: URLSearchParams): Promise<void> {
    const pressed = form.get("press");
    if (pressed) {
      const [id, data] = [
        pressed.slice(0, pressed.indexOf("|")),
        pressed.slice(pressed.indexOf("|") + 1),
      ];
      const message = messages.find(({ messageId }) => messageId === Number(id));
      if (message) lastStatus = await raw(pressUpdate(ME, message, data));
      return;
    }
    const text = (form.get("text") ?? "").trim();
    const start = /[?&]start=([\w-]+)/.exec(text)?.[1];
    if (text) lastStatus = await write(ME, start ? `/start ${start}` : text);
  }

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const path = new URL(request.url ?? "/", "http://fake").pathname;
    const body = await bodyOf(request);
    if (path === "/" && request.method === "GET") return page(response);
    if (path === "/say") {
      await say(new URLSearchParams(body));
      response.writeHead(303, { Location: "/" }).end();
      return;
    }
    // For the browser tests, which run in another process: a person's side as JSON.
    if (path === "/test/write" || path === "/test/press") {
      const { person, text, button } = JSON.parse(body) as {
        person: Person;
        text?: string;
        button?: string;
      };
      const last = botMessages(person).at(-1);
      const status =
        text !== undefined ? await write(person, text) : await press(person, last!, button!);
      return json(response, 200, { status, messages: botMessages(person), pressAnswers });
    }
    const [, given, method] = /^\/bot([^/]+)\/(\w+)$/.exec(path) ?? [];
    if (!method) return json(response, 404, { ok: false });
    if (given !== token) return json(response, 401, { ok: false, description: "Unauthorized" });
    json(response, ...answer(method, body ? JSON.parse(body) : {}));
  }

  const server = createServer((request, response) => {
    handle(request, response).catch((error: unknown) => {
      json(response, 500, { ok: false, description: String(error) });
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });

  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    username,
    messages,
    calls,
    /** The texts shown over the chat when a button was pressed; null for none. */
    pressAnswers,
    botMessages,
    messageUpdate,
    pressUpdate,
    write,
    press,
    raw,
    failNext: (method: Method, status = 500, times = 1) => {
      for (let n = 0; n < times; n++) failures.push({ method, status });
    },
    block: (person: Person) => blocked.add(person.id),
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

function json(response: ServerResponse, status: number, body: unknown): void {
  if (response.headersSent) return;
  response.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
}

const escape = (text: string) =>
  text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

async function bodyOf(request: IncomingMessage): Promise<string> {
  let body = "";
  for await (const chunk of request) body += String(chunk);
  return body;
}

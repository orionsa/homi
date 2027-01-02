// The assistant module: Homi in Telegram (spec 016, contracts/assistant.md).
// Other code imports only from here ("@/modules/assistant").
export { AiError, httpAi, type Ai } from "./client/ai";
export { assistantSetup, type AssistantSetup } from "./client/settings";
export { callTelegram, httpTelegram, TelegramError, type Telegram } from "./client/telegram";
export { DAILY_LIMITS, handleUpdate, type Bot, type Handled } from "./commands/handle-update";
export { createConnectLink, disconnectTelegram } from "./commands/link";
export { eraseMember, releaseHouse, releaseMember } from "./commands/release";
export { setAssistant } from "./commands/settings";
export { AssistantError, isAssistantError, type AssistantErrorCode } from "./errors";
export { getMyTelegram, type MyTelegram } from "./queries/my-telegram";
export { getAssistantSettings, type AssistantSettings } from "./queries/settings";
export { updateSchema } from "./update";

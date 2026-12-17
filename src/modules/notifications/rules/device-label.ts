/**
 * A short name for a device, from its browser's user-agent text (spec 008,
 * data-model.md `push_subscriptions.label`; research R10): "iPhone", "iPad",
 * "Android", or "<browser> on <system>" on a computer ("Chrome on Windows",
 * "Safari on Mac", "Firefox on Linux"), and "Browser" when it can't tell.
 * Pure. The label only helps a person recognise their devices; nothing
 * depends on it being right. Up to 60 characters, as the database allows.
 */
export function deviceLabel(userAgent: string | null | undefined): string {
  const text = userAgent ?? "";
  // Phones and tablets first: their browsers also say "Safari" or "Chrome".
  if (/\biPhone\b/.test(text)) return "iPhone";
  if (/\biPad\b/.test(text)) return "iPad";
  if (/\bAndroid\b/.test(text)) return "Android";

  const browser = browserOf(text);
  const system = systemOf(text);
  if (browser && system) return `${browser} on ${system}`;
  return browser ?? "Browser";
}

/** The browser's name. Edge and Opera also say "Chrome", and Chrome also says "Safari": order matters. */
function browserOf(text: string): string | null {
  if (/\bEdg(e|A|iOS)?\//.test(text)) return "Edge";
  if (/\bOPR\//.test(text)) return "Opera";
  if (/\bFirefox\//.test(text)) return "Firefox";
  if (/\bChrom(e|ium)\//.test(text)) return "Chrome";
  if (/\bSafari\//.test(text) && /\bVersion\//.test(text)) return "Safari";
  return null;
}

/** The computer's system. */
function systemOf(text: string): string | null {
  if (/\bWindows\b/.test(text)) return "Windows";
  if (/\bCrOS\b/.test(text)) return "ChromeOS";
  if (/\bMac OS X\b|\bMacintosh\b/.test(text)) return "Mac";
  if (/\bLinux\b/.test(text)) return "Linux";
  return null;
}

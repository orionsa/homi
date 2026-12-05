import { setNonce } from "get-nonce";

/**
 * Lets the small <style> tag that Radix adds while a bottom sheet or dialog
 * is open pass the Content Security Policy (spec 001, T033; decision #45).
 *
 * The policy only accepts <style> tags signed with this page's nonce. Radix
 * (through react-remove-scroll) adds one to stop the page behind from
 * scrolling, and signs it with whatever `get-nonce` holds. The browser lets
 * scripts read the nonce of the page's own signed scripts (the `nonce`
 * property; it is hidden from the HTML), so it is taken from there: it
 * never has to be written into the page.
 */
export function shareStyleNonce(): void {
  if (typeof document === "undefined") return;
  const signed = document.querySelector<HTMLScriptElement>("script[nonce]");
  if (signed?.nonce) setNonce(signed.nonce);
}

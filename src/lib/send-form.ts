import { startTransition, type FormEvent } from "react";

/**
 * Sends a form to its server action without clearing it.
 *
 * When a form's `action` runs a function, React empties the form once the
 * action is done, even when the server answers with an error. A person who
 * typed a whole task and got "the end is before the start" would have to type
 * it all again. This stops the browser's own send and runs the action itself,
 * so the fields keep what was typed; after a save the page moves on anyway.
 */
export function sendKeepingValues(
  event: FormEvent<HTMLFormElement>,
  action: (data: FormData) => void,
): void {
  event.preventDefault();
  const data = new FormData(event.currentTarget);
  startTransition(() => action(data));
}

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { BottomSheet } from "./BottomSheet";
import { Dialog } from "./Dialog";
import { Toaster } from "./Toast";

// Opening, focus, Escape and direction need a real browser: they are tested
// in the gallery (tests/e2e/components.spec.ts). Here: what the server sends.
describe("BottomSheet, Dialog and Toaster on the server", () => {
  it("AC-7.4 the Toaster sends no HTML, so no inline styles meet the Content Security Policy", () => {
    expect(renderToStaticMarkup(<Toaster label="Notification" regionLabel="Notifications" />)).toBe(
      "",
    );
  });

  it("closed sheets and dialogs add nothing to the page", () => {
    const html = renderToStaticMarkup(
      <>
        <BottomSheet
          open={false}
          onOpenChange={() => undefined}
          title="New task"
          closeLabel="Close"
        >
          <p>content</p>
        </BottomSheet>
        <Dialog
          open={false}
          onOpenChange={() => undefined}
          title="Delete?"
          confirmLabel="Delete"
          cancelLabel="Cancel"
          tone="danger"
          onConfirm={() => undefined}
        />
      </>,
    );
    expect(html).toBe("");
  });
});

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { bellCount, NotificationBell } from "./NotificationBell";

describe("NotificationBell", () => {
  it("008 AC-2.2 the bell shows the unread count up to 9+ and nothing at zero", () => {
    expect(bellCount(0)).toBeNull();
    expect(bellCount(1)).toBe("1");
    expect(bellCount(9)).toBe("9");
    expect(bellCount(10)).toBe("9+");
    expect(bellCount(120)).toBe("9+");

    const none = renderToStaticMarkup(
      <NotificationBell href="/notifications" count={0} label="Notifications" />,
    );
    expect(none).not.toContain("notification-count");
    const three = renderToStaticMarkup(
      <NotificationBell href="/notifications" count={3} label="3 unread notifications" />,
    );
    expect(three).toMatch(/data-testid="notification-count"[^>]*>3</);
    const many = renderToStaticMarkup(
      <NotificationBell href="/notifications" count={12} label="12 unread notifications" />,
    );
    expect(many).toMatch(/>9\+</);
  });

  it("008 AC-2.2 its accessible name says how many are unread, and it's at least 44 px", () => {
    const html = renderToStaticMarkup(
      <NotificationBell href="/notifications" count={3} label="3 unread notifications" />,
    );
    expect(html).toContain('<span class="sr-only">3 unread notifications</span>');
    expect(html).toContain('href="/notifications"');
    // size-11 is 44 × 44 px; the count is hidden from screen readers (the name says it).
    expect(html).toContain("size-11");
    expect(html).toMatch(/aria-hidden="true"[^>]*data-testid="notification-count"/);
    // At the end corner, so it mirrors in right-to-left.
    expect(html).toContain("end-0.5");
  });
});

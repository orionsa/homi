import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { sharesOf } from "./chart-parts";
import { ShareBar } from "./ShareBar";

// Spec 009, T009: one bar split in two, must and nice-to-have (research R6).

const labels = { part: "Part", amount: "Amount", share: "Share", estimated: "estimated" };

describe("sharesOf", () => {
  it("gives whole percentages that add up to 100", () => {
    expect(sharesOf([1, 1, 1])).toEqual([34, 33, 33]);
    expect(sharesOf([842050, 361000])).toEqual([70, 30]);
    expect(sharesOf([2, 1])).toEqual([67, 33]);
    expect(sharesOf([0, 0])).toEqual([0, 0]);
    expect(sharesOf([120000, 0])).toEqual([100, 0]);
  });
});

describe("ShareBar", () => {
  const html = renderToStaticMarkup(
    <ShareBar
      label="Must and nice-to-have"
      parts={[
        { label: "Must", amount: 842050 },
        { label: "Nice-to-have", amount: 361000 },
      ]}
      labels={labels}
    />,
  );

  it("draws one bar in two parts, the first at the start edge, must green and nice-to-have red", () => {
    expect(html).toMatch(
      /data-part="0" class="h-full" style="width:70%;background-color:var\(--success\)"[\s\S]*data-part="1" class="h-full" style="width:30%;background-color:var\(--danger\)"/,
    );
  });

  it("shows each part's name, amount and share in words", () => {
    const legend = html.replace(/<table[\s\S]*<\/table>/, "");
    expect(legend).toMatch(/Must<\/span><bdi dir="ltr"[^>]*>₪8,420.50<\/bdi><span[^>]*>70%/);
    expect(legend).toMatch(
      /Nice-to-have<\/span><bdi dir="ltr"[^>]*>₪3,610.00<\/bdi><span[^>]*>30%/,
    );
  });

  it("009 AC-3.9 every chart value is in its hidden table as text", () => {
    const table = html.match(/<table[\s\S]*<\/table>/)![0];
    expect(table).toContain("<caption>Must and nice-to-have</caption>");
    expect(table).toContain(
      '<th scope="row">Must</th><td><bdi dir="ltr">₪8,420.50</bdi></td><td>70%</td>',
    );
    expect(table).toContain(
      '<th scope="row">Nice-to-have</th><td><bdi dir="ltr">₪3,610.00</bdi></td><td>30%</td>',
    );
  });

  it("draws nothing for a part of ₪0", () => {
    const one = renderToStaticMarkup(
      <ShareBar
        label="Must and nice-to-have"
        parts={[
          { label: "Must", amount: 120000 },
          { label: "Nice-to-have", amount: 0 },
        ]}
        labels={labels}
      />,
    );
    expect(one).toContain('data-part="0"');
    expect(one).not.toContain('data-part="1"');
  });
});

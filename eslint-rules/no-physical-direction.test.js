import { describe, expect, it } from "vitest";
import rule, { physicalClasses } from "./no-physical-direction.js";
import { ruleTester } from "./setup-rule-tester.js";

/** The exact message, including the suggested logical class. */
const error = (token, logical) => ({
  message: `"${token}" is a left/right class and won't mirror in Hebrew. Use ${logical} instead.`,
});

describe("physicalClasses", () => {
  it("finds left/right classes, including variants, important and negative values", () => {
    expect(
      physicalClasses(
        "ml-2 md:pr-4 hover:!left-0 -mr-1 text-right border-l rounded-tr-lg float-left pl-[3px]",
      ),
    ).toEqual([
      "ml-2",
      "md:pr-4",
      "hover:!left-0",
      "-mr-1",
      "text-right",
      "border-l",
      "rounded-tr-lg",
      "float-left",
      "pl-[3px]",
    ]);
  });

  it("ignores logical classes and look-alikes", () => {
    expect(
      physicalClasses(
        "ms-2 pe-4 start-0 end-0 text-start text-end border-s rounded-e prose mx-2 px-4 rounded-lg mt-1 border-t",
      ),
    ).toEqual([]);
  });
});

ruleTester.run("FR-010 no-physical-direction", rule, {
  valid: [
    '<div className="ms-2 pe-4 text-start" />',
    '<div className={cn("ms-2", active && "border-s")} />',
    'const button = cva("rounded-s px-4", { variants: { size: { sm: "ps-2" } } });',
    "<div style={{ marginInlineStart: 8, textAlign: 'start' }} />",
    // Plain strings that aren't classes are fine.
    'const side = "left";',
    'const label = "ml-2";',
  ],
  invalid: [
    { code: '<div className="ml-2" />', errors: [error("ml-2", "ms-2")] },
    {
      code: '<div className="flex text-right md:pl-4" />',
      errors: [error("text-right", "text-end"), error("md:pl-4", "ps-4")],
    },
    { code: "<div className={`absolute left-0 ${x}`} />", errors: [error("left-0", "start-0")] },
    { code: '<div className={open ? "right-0" : "end-0"} />', errors: [error("right-0", "end-0")] },
    {
      code: '<div className={cn("p-2", active && "border-l-2")} />',
      errors: [error("border-l-2", "border-s-2")],
    },
    { code: 'const c = clsx({ "mr-1": wide });', errors: [error("mr-1", "me-1")] },
    {
      code: 'const button = cva("px-4", { variants: { side: { a: "rounded-l-md" } } });',
      errors: [error("rounded-l-md", "rounded-s-md")],
    },
    {
      code: "<div style={{ marginLeft: 8, textAlign: 'right' }} />",
      errors: [{ messageId: "physicalStyle" }, { messageId: "physicalAlign" }],
    },
  ],
});

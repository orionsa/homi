import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { rowLook } from "./row-styles";

const folder = fileURLToPath(new URL(".", import.meta.url));

describe("rows under the pointer", () => {
  it("2027-01-02 every row has the shared hover colour, and none has its chips' colour", () => {
    expect(rowLook).toContain("hover:bg-hover");
    expect(rowLook).toContain("look:active:bg-hover");
    const rows = readdirSync(folder).filter((name) => /Row\.tsx$/.test(name));
    expect(rows).toContain("DocumentRow.tsx");
    const withOldColour = rows.filter((name) =>
      /(hover|active):bg-muted/.test(readFileSync(`${folder}/${name}`, "utf8")),
    );
    expect(withOldColour).toEqual([]);
  });
});

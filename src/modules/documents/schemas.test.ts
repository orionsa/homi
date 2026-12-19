import { describe, expect, it } from "vitest";

import {
  DOCUMENT_TYPES,
  documentFileSchema,
  documentFiltersSchema,
  documentInputSchema,
  ID_DOCUMENT_TYPES,
  isIdDocument,
  MAX_FILE_BYTES,
  renewalKindFor,
} from "./schemas";

const valid = { name: "Car insurance", type: "insurance", expiresOn: "2027-03-31" };
const id = "5a5a5a5a-0000-4000-8000-000000000001";

/** A file's first bytes, as text. */
const head = (text: string) => new Uint8Array([...text].map((char) => char.charCodeAt(0)));

describe("a document's fields (data-model.md)", () => {
  it("010 AC-1.2 the type list is insurance, warranty, car test, driving licence, passport, ID card, other", () => {
    expect(DOCUMENT_TYPES).toEqual([
      "insurance",
      "warranty",
      "car_test",
      "licence",
      "passport",
      "id_card",
      "other",
    ]);
    expect(documentInputSchema.safeParse({ ...valid, type: "lease" }).success).toBe(false);
  });

  it("010 AC-1.8 the lead time defaults to 30 and accepts 1 to 180", () => {
    expect(documentInputSchema.parse(valid).leadDays).toBe(30);
    expect(documentInputSchema.parse({ ...valid, leadDays: "" }).leadDays).toBe(30);
    expect(documentInputSchema.parse({ ...valid, leadDays: 1 }).leadDays).toBe(1);
    expect(documentInputSchema.parse({ ...valid, leadDays: "180" }).leadDays).toBe(180);
    for (const leadDays of [0, 181, 2.5, -3]) {
      expect(documentInputSchema.safeParse({ ...valid, leadDays }).success, `${leadDays}`).toBe(
        false,
      );
    }
  });

  it("010 AC-1.3 a document has a member or a car, or neither, not both", () => {
    expect(documentInputSchema.parse({ ...valid, memberId: id })).toMatchObject({
      memberId: id,
      carLabel: null,
    });
    expect(documentInputSchema.parse({ ...valid, carLabel: "  Mazda   3 " })).toMatchObject({
      memberId: null,
      carLabel: "Mazda 3",
    });
    expect(documentInputSchema.parse({ ...valid, memberId: "", carLabel: "" })).toMatchObject({
      memberId: null,
      carLabel: null,
    });
    expect(
      documentInputSchema.safeParse({ ...valid, memberId: id, carLabel: "Mazda 3" }).success,
    ).toBe(false);
  });

  it("trims and limits the name, the car and the notes, and needs a real day", () => {
    expect(documentInputSchema.parse({ ...valid, name: "  Car   insurance " }).name).toBe(
      "Car insurance",
    );
    expect(documentInputSchema.safeParse({ ...valid, name: "   " }).success).toBe(false);
    expect(documentInputSchema.safeParse({ ...valid, name: "x".repeat(81) }).success).toBe(false);
    expect(documentInputSchema.safeParse({ ...valid, carLabel: "x".repeat(41) }).success).toBe(
      false,
    );
    expect(documentInputSchema.safeParse({ ...valid, notes: "x".repeat(1001) }).success).toBe(
      false,
    );
    expect(documentInputSchema.parse({ ...valid, notes: "  Policy 123\nAgent: Avi  " }).notes).toBe(
      "Policy 123\nAgent: Avi",
    );
    expect(documentInputSchema.safeParse({ ...valid, expiresOn: "2027-02-30" }).success).toBe(
      false,
    );
    expect(documentInputSchema.safeParse({ ...valid, recurringExpenseId: "bill" }).success).toBe(
      false,
    );
  });

  it("ID documents are the passport, the ID card and the driving licence", () => {
    expect([...ID_DOCUMENT_TYPES].sort()).toEqual(["id_card", "licence", "passport"]);
    expect(DOCUMENT_TYPES.filter(isIdDocument).sort()).toEqual(["id_card", "licence", "passport"]);
  });

  it("a renewal's words come from the type: car test, warranty, and renew for the rest", () => {
    expect(renewalKindFor("car_test")).toBe("car_test");
    expect(renewalKindFor("warranty")).toBe("warranty");
    for (const type of ["insurance", "licence", "passport", "id_card", "other"] as const) {
      expect(renewalKindFor(type), type).toBe("renew");
    }
  });

  it("the list's filters take a member, a car and a type", () => {
    expect(
      documentFiltersSchema.parse({ memberId: id, carLabel: "Mazda 3", type: "car_test" }),
    ).toEqual({ memberId: id, carLabel: "Mazda 3", type: "car_test" });
    expect(documentFiltersSchema.safeParse({ type: "lease" }).success).toBe(false);
  });
});

describe("a document's file (research R7)", () => {
  const pdf = {
    name: "policy.pdf",
    size: 120_000,
    type: "application/pdf",
    head: head("%PDF-1.7"),
  };

  it("takes a PDF that starts as one, a WebP and a JPEG", () => {
    expect(documentFileSchema.safeParse(pdf).success).toBe(true);
    expect(
      documentFileSchema.safeParse({
        name: "photo.webp",
        size: 200_000,
        type: "image/webp",
        head: head("RIFF\u0000\u0000\u0000\u0000WEBPVP8 "),
      }).success,
    ).toBe(true);
    expect(
      documentFileSchema.safeParse({
        name: "photo.jpg",
        size: 200_000,
        type: "image/jpeg",
        head: new Uint8Array([0xff, 0xd8, 0xff, 0xe0]),
      }).success,
    ).toBe(true);
  });

  it("refuses a .docx, a file that isn't what it says, and 3 MB + 1 byte", () => {
    expect(
      documentFileSchema.safeParse({
        name: "letter.docx",
        size: 20_000,
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        head: head("PK\u0003\u0004"),
      }).success,
    ).toBe(false);
    expect(documentFileSchema.safeParse({ ...pdf, head: head("<html>") }).success).toBe(false);
    expect(documentFileSchema.safeParse({ ...pdf, size: MAX_FILE_BYTES }).success).toBe(true);
    expect(documentFileSchema.safeParse({ ...pdf, size: MAX_FILE_BYTES + 1 }).success).toBe(false);
    expect(documentFileSchema.safeParse({ ...pdf, size: 0 }).success).toBe(false);
    expect(documentFileSchema.safeParse({ ...pdf, name: "x".repeat(121) }).success).toBe(false);
  });
});

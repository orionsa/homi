import { describe, expect, it, vi } from "vitest";

import { prepareDocumentFile } from "./prepare-file";

// Spec 010, T014: what the form does with a chosen file before sending it.

const shrunk = new Blob([new Uint8Array(10)], { type: "image/webp" });

describe("prepareDocumentFile", () => {
  it("010 AC-1.5 sends a PDF up to 3 MB as it is, and shrinks a photo", async () => {
    const shrink = vi.fn(async () => shrunk);
    const pdf = new File([new Uint8Array(3 * 1024 * 1024)], "policy.pdf", {
      type: "application/pdf",
    });
    const ready = await prepareDocumentFile(pdf, shrink);
    expect(ready).toMatchObject({ file: { name: "policy.pdf", size: pdf.size } });
    expect(shrink).not.toHaveBeenCalled();

    const photo = new File([new Uint8Array(5000)], "receipt.HEIC.jpeg", { type: "image/jpeg" });
    const done = await prepareDocumentFile(photo, shrink);
    expect(shrink).toHaveBeenCalledWith(photo, "attachment");
    expect(done).toMatchObject({ file: { name: "receipt.HEIC.webp", type: "image/webp" } });
  });

  it("010 AC-1.5 refuses a bigger PDF, another type, or a picture that can't be read", async () => {
    const big = new File([new Uint8Array(3 * 1024 * 1024 + 1)], "big.pdf", {
      type: "application/pdf",
    });
    expect(await prepareDocumentFile(big)).toEqual({ error: "file-too-big" });
    const docx = new File(["x"], "letter.docx", {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    expect(await prepareDocumentFile(docx)).toEqual({ error: "file-type" });
    const broken = vi.fn(async () => {
      throw new Error("unreadable");
    });
    const photo = new File(["x"], "x.png", { type: "image/png" });
    expect(await prepareDocumentFile(photo, broken)).toEqual({ error: "file-type" });
  });
});

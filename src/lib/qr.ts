import "server-only";

import { encode } from "uqr";

/**
 * An address as a QR code, drawn here (spec 016, research R8): no outside
 * service sees it. Squares side by side are one piece of the path. The edge of 4
 * is the quiet zone that scanners need.
 */
export function qrCode(text: string): { path: string; size: number } {
  const { data, size } = encode(text, { ecc: "M", border: 4 });
  const pieces: string[] = [];
  data.forEach((row, y) => {
    for (let x = 0; x < size; x++) {
      if (!row[x]) continue;
      const from = x;
      while (x < size && row[x]) x++;
      pieces.push(`M${from} ${y}h${x - from}v1h${from - x}z`);
    }
  });
  return { path: pieces.join(""), size };
}

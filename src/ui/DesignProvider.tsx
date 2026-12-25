"use client";

import { createContext, useContext, type ReactNode } from "react";

import type { Design } from "./looks";
import { defaultPalette } from "./palettes";

const DesignContext = createContext<Design>({ kind: "current", palette: defaultPalette });

/**
 * Tells browser components which design the page is in (spec 012, research
 * R1). Set once in the root layout from getDesign() (src/lib/look.ts). Most
 * components don't need it: colours and corners come from the tokens, and the
 * rest from `look:` classes. It's for content that differs, not style.
 */
export function DesignProvider({ design, children }: { design: Design; children: ReactNode }) {
  return <DesignContext.Provider value={design}>{children}</DesignContext.Provider>;
}

/** The page's design. In server code, ask getDesign() instead. */
export function useDesign(): Design {
  return useContext(DesignContext);
}

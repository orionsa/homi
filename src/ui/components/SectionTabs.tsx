"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { cn } from "../lib/utils";

export type SectionTab = { label: string; href: string; current: boolean };

export type SectionTabsProps = {
  /** The bar's name for screen readers, for example "Money sections". */
  label: string;
  items: SectionTab[];
};

/**
 * A bar of links to the sections of one part of the app, such as money's
 * month, bills, income, tags and settings (spec 006, AC-5.1, AC-5.2; research
 * R8). Links, not tabs: each section has its own address.
 *
 * It never wraps onto a second line. When the sections don't fit (phones) it
 * scrolls sideways: the current one is scrolled into view, and the edge
 * fades where there's more. In the new look each is a filled chip (spec 012). On a computer every section fits.
 */
export function SectionTabs({ label, items }: SectionTabsProps) {
  const list = useRef<HTMLUListElement>(null);
  const [more, setMore] = useState({ start: false, end: false });

  useEffect(() => {
    const element = list.current;
    if (!element) return;
    const current = element.querySelector<HTMLElement>('[aria-current="page"]');
    if (current) {
      // Into view inside the bar only, without scrolling the page.
      const bar = element.getBoundingClientRect();
      const tab = current.getBoundingClientRect();
      if (tab.left < bar.left || tab.right > bar.right) {
        element.scrollLeft += tab.left + tab.width / 2 - (bar.left + bar.width / 2);
      }
    }
    const measure = () => {
      // scrollLeft counts from the start edge: negative in right-to-left.
      const position = Math.abs(element.scrollLeft);
      const room = element.scrollWidth - element.clientWidth;
      setMore({ start: position > 1, end: position < room - 1 });
    };
    measure();
    element.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      element.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [items]);

  return (
    <nav aria-label={label} className="relative">
      <ul
        ref={list}
        data-testid="section-tabs"
        className="flex flex-nowrap gap-1 look:gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {items.map((item) => (
          <li key={item.href} className="shrink-0">
            <Link
              href={item.href}
              aria-current={item.current ? "page" : undefined}
              className={cn(
                "flex min-h-11 min-w-11 items-center justify-center rounded-full px-4 text-body whitespace-nowrap focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                item.current
                  ? "bg-accent font-bold text-accent-foreground look:focus-visible:-outline-offset-4 look:focus-visible:outline-accent-foreground"
                  : "text-foreground hover:bg-muted look:bg-card look:hover:bg-border look:in-data-[slot=card]:bg-muted",
              )}
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
      {/* Fades where there's more to scroll to. */}
      <span
        aria-hidden="true"
        data-testid="section-tabs-fade-start"
        className={cn(
          "pointer-events-none absolute inset-y-0 start-0 w-8 from-background to-transparent look:in-data-[slot=card]:from-card ltr:bg-linear-to-r rtl:bg-linear-to-l",
          more.start ? "block" : "hidden",
        )}
      />
      <span
        aria-hidden="true"
        data-testid="section-tabs-fade-end"
        className={cn(
          "pointer-events-none absolute inset-y-0 end-0 w-8 from-background to-transparent look:in-data-[slot=card]:from-card ltr:bg-linear-to-l rtl:bg-linear-to-r",
          more.end ? "block" : "hidden",
        )}
      />
    </nav>
  );
}

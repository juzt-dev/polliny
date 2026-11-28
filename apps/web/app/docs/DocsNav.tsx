"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { DOC_GROUPS } from "./nav";

/**
 * The docs sidebar. From 900px it is a sticky column; below that it folds behind a
 * "Docs menu" toggle that shows the current page and closes when a link is chosen.
 */
export function DocsNav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const current = DOC_GROUPS.flatMap((g) => g.links).find((l) => l.href === pathname);

  return (
    <nav className={open ? "dc-side dc-side--open" : "dc-side"} aria-label="Docs">
      <button
        type="button"
        className="dc-side__toggle t-small"
        aria-expanded={open}
        aria-controls="dc-side-groups"
        onClick={() => setOpen((v) => !v)}
      >
        <span className="muted">Docs</span>
        <span>{current?.label ?? "Menu"}</span>
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
          <path d="M3 4.5 6 7.5 9 4.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </button>
      <div id="dc-side-groups" className="dc-side__groups">
        {DOC_GROUPS.map((group) => (
          <div key={group.title} className="dc-side__group">
            <h2 className="t-caption muted">{group.title}</h2>
            <ul>
              {group.links.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="t-small"
                    aria-current={link.href === pathname ? "page" : undefined}
                    onClick={() => setOpen(false)}
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </nav>
  );
}

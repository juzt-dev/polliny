"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

export type NavLink = { href: string; label: string };

/**
 * The landing's compact navigation below 1024px: a "Menu" disclosure that opens a panel with the
 * section links (and, on phones, the sponsor console). Closes on a link, Escape or a click outside.
 */
export function NavMenu({ links, current }: { links: readonly NavLink[]; current?: string }) {
  const ref = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const menu = ref.current;
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !menu.open) return;
      menu.open = false;
      menu.querySelector("summary")?.focus();
    };
    const onClick = (e: MouseEvent) => {
      if (menu.open && !menu.contains(e.target as Node)) menu.open = false;
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick);
    };
  }, []);

  const close = () => {
    if (ref.current) ref.current.open = false;
  };

  return (
    <details ref={ref} className="pl-menu">
      <summary className="pl-btn pl-btn--secondary pl-btn--sm">Menu</summary>
      <nav className="pl-menu__panel" aria-label="Site">
        {links.map((link) =>
          // App routes go through Link; in-page anchors (#how) stay plain links.
          link.href.startsWith("/") ? (
            <Link
              key={link.label}
              href={link.href}
              className="t-nav"
              aria-current={link.href === current ? "page" : undefined}
              onClick={close}
            >
              {link.label}
            </Link>
          ) : (
            <a
              key={link.label}
              href={link.href}
              className="t-nav"
              aria-current={link.href === current ? "page" : undefined}
              onClick={close}
            >
              {link.label}
            </a>
          ),
        )}
        <Link href="/research" className="t-nav pl-menu__extra" onClick={close}>
          Launch a study
        </Link>
      </nav>
    </details>
  );
}

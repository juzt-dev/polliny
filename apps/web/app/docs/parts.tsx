import Link from "next/link";
import type { ReactNode } from "react";
import { CopyButton } from "@/components/CopyButton";
import { docContext } from "./nav";

export type TocItem = { id: string; label: string };

/**
 * One docs page: group eyebrow, title, lead, an "In short" list, the body, the prev/next pager and,
 * from 1200px, an "On this page" rail built from `toc` (each entry must match a `Section` id).
 */
export function DocPage({
  href,
  title,
  lead,
  summary,
  toc,
  children,
}: {
  href: string;
  title: string;
  lead: ReactNode;
  summary?: ReactNode[];
  toc: TocItem[];
  children: ReactNode;
}) {
  const { group, prev, next } = docContext(href);
  return (
    <div className="dc-page">
      <article className="dc-article" aria-labelledby="dc-title">
        <header className="dc-intro">
          <p className="t-caption pollen-text">{group}</p>
          <h1 id="dc-title" className="t-title">
            {title}
          </h1>
          <p className="t-lead muted">{lead}</p>
        </header>

        {summary && summary.length > 0 && (
          <aside className="dc-summary" aria-label="In short">
            <p className="t-caption muted">In short</p>
            <ul>
              {summary.map((line, i) => (
                <li key={i} className="t-small">
                  {line}
                </li>
              ))}
            </ul>
          </aside>
        )}

        <div className="dc-prose">{children}</div>

        <nav className="dc-pager" aria-label="Previous and next page">
          {prev ? (
            <Link href={prev.href} className="dc-pager__link">
              <span className="t-caption muted">Previous</span>
              <span className="t-body">{prev.label}</span>
            </Link>
          ) : (
            <span />
          )}
          {next && (
            <Link href={next.href} className="dc-pager__link dc-pager__link--next">
              <span className="t-caption muted">Next</span>
              <span className="t-body">{next.label}</span>
            </Link>
          )}
        </nav>
      </article>

      {toc.length > 0 && (
        <nav className="dc-toc" aria-label="On this page">
          <p className="t-caption muted">On this page</p>
          <ul>
            {toc.map((item) => (
              <li key={item.id}>
                <a href={`#${item.id}`} className="t-small">
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}

/** An `<h2>` section with a hover anchor; its id feeds the "On this page" rail. */
export function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="dc-section" aria-labelledby={id}>
      <h2 id={id} className="t-heading">
        <a href={`#${id}`} className="dc-anchor">
          {title}
        </a>
      </h2>
      {children}
    </section>
  );
}

/** A code card with a title bar and a copy button. */
export function Code({ title, code }: { title: string; code: string }) {
  return (
    <div className="pl-card pl-code dc-code">
      <div className="pl-code__bar">
        <span className="t-caption muted">{title}</span>
        <CopyButton text={code} />
      </div>
      <pre>{code}</pre>
    </div>
  );
}

/** A left-ruled aside for a caveat or a rule the reader must not miss. */
export function Note({ title, children }: { title: string; children: ReactNode }) {
  return (
    <aside className="dc-note">
      <p className="t-small-strong">{title}</p>
      <div className="t-small muted">{children}</div>
    </aside>
  );
}

/** A plain reference table; scrolls sideways on narrow screens instead of the page. */
export function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="dc-table-scroll">
      <table className="dc-table">
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => (
                <td key={j}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Inline code in running text. */
export function C({ children }: { children: ReactNode }) {
  return <code className="dc-c">{children}</code>;
}

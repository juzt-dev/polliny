/** One docs page in the sidebar and the prev/next pager. */
export type DocLink = { href: string; label: string };

export type DocGroup = { title: string; links: DocLink[] };

/** The docs sidebar, in reading order. The pager walks the same order. */
export const DOC_GROUPS: DocGroup[] = [
  {
    title: "Getting started",
    links: [
      { href: "/docs", label: "Overview" },
      { href: "/docs/how-it-works", label: "How it works" },
    ],
  },
  {
    title: "Sponsors",
    links: [
      { href: "/docs/sponsors/run-a-study", label: "Run a study" },
      { href: "/docs/sponsors/rewards", label: "Rewards and fees" },
    ],
  },
  {
    title: "Participants",
    links: [{ href: "/docs/participants", label: "Take part" }],
  },
  {
    title: "Developers",
    links: [
      { href: "/docs/developers/api", label: "API reference" },
      { href: "/docs/developers/local", label: "Run locally" },
    ],
  },
  {
    title: "Protocol",
    links: [
      { href: "/docs/protocol/escrow", label: "Escrow program" },
      { href: "/docs/protocol/trust", label: "Trust and privacy" },
    ],
  },
];

const FLAT = DOC_GROUPS.flatMap((g) => g.links.map((link) => ({ ...link, group: g.title })));

/** The page's group and its neighbours in reading order. */
export function docContext(href: string): {
  group: string;
  prev: DocLink | null;
  next: DocLink | null;
} {
  const at = FLAT.findIndex((l) => l.href === href);
  if (at === -1) throw new Error(`docs page missing from DOC_GROUPS: ${href}`);
  return {
    group: FLAT[at].group,
    prev: at > 0 ? FLAT[at - 1] : null,
    next: at < FLAT.length - 1 ? FLAT[at + 1] : null,
  };
}

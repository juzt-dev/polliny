import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import type { MarketStudy } from "@/lib/research/contract";
import { type DemoStudy, readDemoStudy } from "@/lib/research/demo";
import { loadMarket } from "@/lib/research/marketData";
import { JoinStudy } from "../JoinStudy";
import { Market, MarketPending } from "../Market";
import { SiteFooter, SiteHeader } from "../Site";
import "../landing.css";

export const metadata: Metadata = {
  title: "Earn USDC — Polliny",
  description:
    "Take part in a Polliny study: sign with your wallet, talk with an AI interviewer for a few minutes and get paid in USDC.",
};

/** What a participant does, in order; each step matches the study page (/s/[id]). */
const STEPS = [
  {
    title: "Pick a study",
    body: "Browse open studies and check which ones your wallet qualifies for. Or open a link a project sent you.",
  },
  { title: "Sign with your wallet", body: "Free, no spending approval. Your wallet history decides if you qualify." },
  { title: "Talk for a few minutes", body: "An AI interviewer asks about how you use the app. No audio is stored." },
  { title: "Get paid in USDC", body: "Claim the reward to your wallet once the interview is complete." },
];

export default function JoinPage() {
  return (
    <Suspense fallback={<JoinBody demo={null} market={undefined} />}>
      <LiveJoin />
    </Suspense>
  );
}

/** The market list, or null when it could not be read: the client then offers "Try again". */
async function readMarket(): Promise<MarketStudy[] | null> {
  try {
    return (await loadMarket(Date.now())).studies;
  } catch (err) {
    console.error("[join] could not load the study market", err);
    return null;
  }
}

async function LiveJoin() {
  await connection();
  const [market, demo] = await Promise.all([readMarket(), readDemoStudy()]);
  return <JoinBody demo={demo} market={market} />;
}

/** `market` is undefined while the list is still loading (the streamed shell), null when it failed. */
function JoinBody({ demo, market }: { demo: DemoStudy | null; market: MarketStudy[] | null | undefined }) {
  return (
    <div className="pl">
      <SiteHeader />
      <main id="top">
        <JoinStudy demo={demo} page>
          {market === undefined ? <MarketPending /> : <Market initial={market} demo={demo} />}
        </JoinStudy>
        <section className="pl-wrap pl-earn" aria-labelledby="earn-steps">
          <h2 id="earn-steps" className="t-heading">
            How it works
          </h2>
          <ol className="pl-earn__steps">
            {STEPS.map((s, i) => (
              <li key={s.title} className="pl-card pl-earn__step">
                <span className="pl-earn__n num">{i + 1}</span>
                <h3 className="t-subheading">{s.title}</h3>
                <p className="t-small muted">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

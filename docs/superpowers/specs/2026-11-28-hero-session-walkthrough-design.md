# Hero: example session walkthrough

Short design. Approved by the owner on 2026-11-28.

## Intent

The landing hero (`app/(landing)/page.tsx`, `.pl-shot--hero`) shows `HeroPanel`, which reads the
live ledger and features the study behind the newest paid reward. On any database where that study
is a test or is full, the first screen shows it ("E2E fixture study (not Claude-generated)",
"0 of 1 places left"). The owner wants the hero to explain the product instead: one participant's
session, from the voice interview to the USDC arriving in their wallet, animated.

## Goals

- One panel that walks through a single session in four steps: Verify, Interview, Check, Paid.
- Shows the two AI parts as they really work: an ElevenLabs voice interview grounded in wallet
  history, and Claude turning the transcript into a theme with a quote checked against it.
- Ends on the reward: lock, release, +5.00 USDC to the participant's wallet.
- Animated loop, readable at a glance on desktop and phone.

## Non-goals

- No live data in the hero. Section 02 (Live rewards) keeps the live ledger and its proof.
- No real audio, no new dependency, no change to the hero copy, buttons or the "research loop" list.

## Anti-goals

- Promising what the product does not do: rewards depend on objective criteria only (call ended
  normally, minimum length, minimum answers), never on what was said; Claude never touches funds.
- Passing an example off as real: the panel is labelled "Example session".

## Approaches considered

- **Interview → Insight split** (transcript left, Claude findings right): strong on the sponsor
  payoff but stops before the money.
- **Stepper over the whole loop** (signal → cohort → call → findings → reward): duplicates the
  "research loop" list beside the panel and the How it works section.
- **Transcript and Claude JSON**: reads as developer material and duplicates the Developers section.
- **Chosen: one-session walkthrough, interview to payout**, the owner's pick. It keeps the interview
  and Claude parts of the first option and ends on the reward, which the hero headline leads to.

## Design

Panel inside the existing `.pl-shot--hero` frame over the background photo, same shell as today
(`pl-panel`, bar with the hex mark).

- Bar: "Example session" and "Solana devnet".
- Step rail: ① Verify ② Interview ③ Check ④ Paid. Done steps tick, the current one is pollen.
- Stage area, one step at a time:
  1. **Verify**: wallet `3TRr…z58G` signs the challenge; eligible from its own history
     (e.g. "Swapped on Jupiter 41 times, none since March").
  2. **Interview**: ElevenLabs voice agent, a waveform, and two or three exchanges that appear
     line by line. The agent's question refers to the wallet's history.
  3. **Check**: completion criteria tick one by one (ended normally, at least 5 minutes, at least
     4 answers). Below, Claude's finding: a self-reported theme with one participant quote marked
     "matched to transcript".
  4. **Paid**: Lock then Release rows with a short tx signature, and "+5.00 USDC" counting up,
     sent to `3TRr…z58G`.
- Example story matches the page: the featured objective "why previously active Jupiter wallets
  stopped swapping", and the +5.00 USDC of the participant card.

## Behaviour

- Loop of about 16 s, driven by one timer in a client component; CSS transitions do the motion.
- The timer runs only while the panel is on screen (IntersectionObserver).
- `prefers-reduced-motion: reduce`: no loop; show the final frame with all four steps done and
  every stage's key line visible.
- Phone: the step rail collapses to numbered dots; the stage keeps its content.
- Styling only from Polliny tokens and existing type classes; new classes live in `landing.css`
  under a `pl-` landing-only prefix.

## Left to the builder

- Exact copy of the interview lines, the theme and the quote (plain, short, in the house voice).
- Step durations within the ~16 s loop.
- Whether the old `HeroPanel` / `HeroBody` code is deleted: delete it if nothing else uses it.

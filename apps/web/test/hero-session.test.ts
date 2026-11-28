import { describe, expect, it } from "vitest";
import {
  CALL_SECONDS,
  COUNT_MS,
  FINAL_FRAME,
  LOOP_MS,
  STEPS,
  VOICE_CLIPS,
  WORD_MS,
  audioFrame,
  callClock,
  countUp,
  frameAt,
  lineStart,
  wordsShown,
} from "@/app/(landing)/heroSession";

describe("hero session timeline", () => {
  it("steps tile the loop", () => {
    expect(STEPS.map((s) => s.label)).toEqual(["Verify", "Interview", "Check", "Paid"]);
    expect(STEPS[0].start).toBe(0);
    expect(STEPS[3].end).toBe(LOOP_MS);
    STEPS.slice(1).forEach((s, i) => expect(s.start).toBe(STEPS[i].end));
  });
  it("every step reveals all its lines before it ends", () => {
    STEPS.forEach((s) => expect(s.start + (s.lines.length - 1) * s.pace).toBeLessThan(s.end));
  });
  it("starts on Verify with one line", () => {
    expect(frameAt(0)).toEqual({ step: 0, shown: 1, at: 0, progress: 0, done: false });
  });
  it("reveals one line every pace, capped at the step's lines", () => {
    expect(frameAt(STEPS[0].pace).shown).toBe(2);
    expect(frameAt(STEPS[1].start - 1)).toMatchObject({ step: 0, shown: 3 });
  });
  it("changes step on the boundary", () => {
    expect(frameAt(STEPS[1].start)).toMatchObject({ step: 1, shown: 1, at: 0, progress: 0 });
    expect(frameAt(STEPS[3].start)).toMatchObject({ step: 3, shown: 1 });
    expect(frameAt(LOOP_MS - 1).step).toBe(3);
  });
  it("interview turns alternate Polliny and the participant, Polliny first", () => {
    expect(STEPS[1].lines.map((l) => l.who)).toEqual(["agent", "wallet", "agent", "wallet"]);
  });
  it("progress runs from 0 to just under 1 within a step", () => {
    const s = STEPS[1];
    expect(frameAt(s.start + (s.end - s.start) / 2).progress).toBeCloseTo(0.5);
    expect(frameAt(s.end - 1).progress).toBeLessThan(1);
  });
  it("wraps without drift after many loops", () => {
    expect(frameAt(LOOP_MS * 1000 + 3000)).toEqual(frameAt(3000));
    expect(frameAt(-1)).toEqual(frameAt(LOOP_MS - 1));
  });
  it("final frame shows every Paid line, done", () => {
    expect(FINAL_FRAME).toMatchObject({ step: 3, shown: STEPS[3].lines.length, progress: 1, done: true });
  });
});

describe("payout count-up", () => {
  const at = 18_000;
  it("shows 0.00 when the line appears and before", () => {
    expect(countUp(5, at, at)).toBe("0.00");
    expect(countUp(5, at - 500, at)).toBe("0.00");
  });
  it("eases out: past half the amount at half the time", () => {
    expect(Number(countUp(5, at + COUNT_MS / 2, at))).toBeGreaterThan(2.5);
    expect(Number(countUp(5, at + COUNT_MS / 2, at))).toBeLessThan(5);
  });
  it("holds the full amount once COUNT_MS has passed", () => {
    expect(countUp(5, at + COUNT_MS, at)).toBe("5.00");
    expect(countUp(5, LOOP_MS - 1, at)).toBe("5.00");
  });
  it("the Paid amount holds 5.00 for over two seconds before the loop ends", () => {
    const i = STEPS[3].lines.findIndex((l) => l.amount !== undefined);
    const appearedAt = lineStart(3, i);
    expect(countUp(5, appearedAt + COUNT_MS, appearedAt)).toBe("5.00");
    expect(LOOP_MS - (appearedAt + COUNT_MS)).toBeGreaterThan(2000);
  });
});

describe("spoken captions", () => {
  const text = "What would bring you back?";
  it("shows the first word at once, then one per WORD_MS", () => {
    expect(wordsShown(text, 0)).toBe(1);
    expect(wordsShown(text, WORD_MS)).toBe(2);
    expect(wordsShown(text, -50)).toBe(1);
  });
  it("caps at the whole caption", () => {
    expect(wordsShown(text, 10_000)).toBe(5);
  });
  it("every turn finishes typing with time left to read it", () => {
    for (const line of STEPS[1].lines) {
      const words = line.text.split(" ").length;
      expect((words - 1) * WORD_MS).toBeLessThan(STEPS[1].pace * 0.75);
    }
  });
});

describe("audio frames", () => {
  it("one clip per interview turn", () => {
    expect(VOICE_CLIPS).toHaveLength(STEPS[1].lines.length);
  });
  it("lights the first word as a clip starts and every word as it ends", () => {
    const text = STEPS[1].lines[1].text;
    const words = text.split(" ").length;
    expect(wordsShown(text, audioFrame(1, 0).at - STEPS[1].pace)).toBe(1);
    expect(wordsShown(text, audioFrame(1, 1).at - STEPS[1].pace)).toBe(words);
  });
  it("stays on the Interview step and shows the turns spoken so far", () => {
    expect(audioFrame(2, 0.5)).toMatchObject({ step: 1, shown: 3, done: false });
    expect(audioFrame(9, 2)).toMatchObject({ shown: 4, progress: 1 });
  });
});

describe("call clock", () => {
  it("runs from 00:00 to the call length", () => {
    expect(callClock(0)).toBe("00:00");
    expect(callClock(1)).toBe("06:12");
    expect(CALL_SECONDS).toBe(372);
  });
  it("clamps outside 0..1", () => {
    expect(callClock(-1)).toBe("00:00");
    expect(callClock(2)).toBe("06:12");
  });
  it("passes the 5 minute criterion it is checked against", () => {
    expect(CALL_SECONDS).toBeGreaterThanOrEqual(5 * 60);
  });
});

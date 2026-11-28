"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, participantApi } from "@/lib/client/research";
import type { InterviewStart, SessionView } from "@/lib/research/contract";

/**
 * One ElevenLabs voice interview bound to a reserved Polliny session. The
 * browser never decides completion: after the call it asks the server to pull
 * the conversation from ElevenLabs (`/sync`) and reads the verdict.
 */

export type LiveLine = { id: number; role: "user" | "agent"; text: string };
export type CallPhase = "idle" | "starting" | "live" | "ending" | "verifying" | "done" | "error";

type VoiceConversation = Awaited<ReturnType<typeof import("@elevenlabs/client").Conversation.startSession>>;

const SYNC_INTERVAL_MS = 3_000;
const SYNC_ATTEMPTS = 20;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function useInterview(token: string | null) {
  const [phase, setPhase] = useState<CallPhase>("idle");
  const [mode, setMode] = useState<"speaking" | "listening" | null>(null);
  const [lines, setLines] = useState<LiveLine[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [start, setStart] = useState<InterviewStart | null>(null);
  const [session, setSession] = useState<SessionView | null>(null);
  const [muted, setMutedState] = useState(false);
  const conversation = useRef<VoiceConversation | null>(null);
  const verifying = useRef(false);

  /** Ask the server to fetch the conversation from ElevenLabs until it has a verdict. */
  const verify = useCallback(
    async (sessionId: string) => {
      if (!token || verifying.current) return;
      verifying.current = true;
      setPhase("verifying");
      try {
        const stored = await participantApi<SessionView>(token, "GET", `/api/research/interviews/${sessionId}`).catch(
          () => null,
        );
        if (stored && stored.conversationId === null && (stored.status === "reserved" || stored.status === "expired")) {
          // No call was linked to this reservation, so there is nothing to sync.
          // Starting again reuses a live reservation or takes a new slot.
          setSession(null);
          setPhase("idle");
          return;
        }
        for (let i = 0; i < SYNC_ATTEMPTS; i++) {
          let view: SessionView;
          try {
            view = await participantApi<SessionView>(token, "POST", `/api/research/interviews/${sessionId}/sync`);
          } catch {
            // ElevenLabs may still be processing; fall back to the stored state.
            view = await participantApi<SessionView>(token, "GET", `/api/research/interviews/${sessionId}`);
          }
          setSession(view);
          if (view.status === "completed" || view.status === "rejected" || view.status === "expired") {
            setPhase("done");
            return;
          }
          await sleep(SYNC_INTERVAL_MS);
        }
        setError("The interview is still being processed. Refresh this page in a minute to check again.");
        setPhase("done");
      } finally {
        verifying.current = false;
      }
    },
    [token],
  );

  const begin = useCallback(async () => {
    if (!token) return;
    setError(null);
    setLines([]);
    setMutedState(false);
    setPhase("starting");
    try {
      // Ask for the microphone first so a denial gets a clear message.
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
    } catch {
      setError("Microphone access was blocked. Allow it in your browser and try again.");
      setPhase("error");
      return;
    }

    let reserved: InterviewStart;
    try {
      reserved = await participantApi<InterviewStart>(token, "POST", "/api/research/interviews");
    } catch (err) {
      const existing = err instanceof ApiError && err.status === 409 ? err.body.sessionId : undefined;
      if (typeof existing === "string") {
        // Started or finished before (another tab or device): show that session.
        saveSessionId(token, existing);
        setPhase("idle");
        void verify(existing);
        return;
      }
      setError(err instanceof Error ? err.message : "Could not reserve an interview slot");
      setPhase("error");
      return;
    }
    setStart(reserved);
    saveSessionId(token, reserved.sessionId);

    let connected = false;
    try {
      const { Conversation } = await import("@elevenlabs/client");
      conversation.current = await Conversation.startSession({
        signedUrl: reserved.signedUrl,
        dynamicVariables: reserved.dynamicVariables,
        onConnect: ({ conversationId }) => {
          connected = true;
          setPhase("live");
          participantApi(token, "POST", `/api/research/interviews/${reserved.sessionId}/bind`, {
            conversationId,
          }).catch((err: unknown) =>
            setError(err instanceof Error ? `Could not link the call: ${err.message}` : "Could not link the call"),
          );
        },
        onMessage: ({ message, role, event_id }) => {
          if (!message?.trim()) return;
          setLines((cur) => [...cur, { id: event_id ?? cur.length, role, text: message }]);
        },
        onModeChange: ({ mode: m }) => setMode(m),
        onError: (message) => setError(message),
        onDisconnect: () => {
          conversation.current = null;
          setMode(null);
          if (connected) void verify(reserved.sessionId);
          else {
            setError("The voice session closed before it connected. Try again.");
            setPhase("error");
          }
        },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start the voice session");
      setPhase("error");
    }
  }, [token, verify]);

  const end = useCallback(async () => {
    setPhase("ending");
    try {
      await conversation.current?.endSession();
    } catch {
      // onDisconnect still runs verification.
    }
  }, []);

  /** Mute or unmute your microphone on the live call. */
  const setMuted = useCallback((next: boolean) => {
    conversation.current?.setMicMuted(next);
    setMutedState(next);
  }, []);

  /** Current audio levels (0 to 1) of your mic and of the interviewer; zero when no call is live. */
  const levels = useCallback(() => {
    const c = conversation.current;
    if (!c) return { input: 0, output: 0 };
    try {
      return { input: c.getInputVolume(), output: c.getOutputVolume() };
    } catch {
      return { input: 0, output: 0 };
    }
  }, []);

  useEffect(
    () => () => {
      void conversation.current?.endSession().catch(() => undefined);
    },
    [],
  );

  return { phase, mode, lines, error, start, session, setSession, begin, end, verify, muted, setMuted, levels };
}

const sessionKey = (token: string) => `polliny.research.session.${token.slice(0, 16)}`;

export function saveSessionId(token: string, sessionId: string): void {
  try {
    sessionStorage.setItem(sessionKey(token), sessionId);
  } catch {
    // Not critical.
  }
}

export function loadSessionId(token: string): string | null {
  try {
    return sessionStorage.getItem(sessionKey(token));
  } catch {
    return null;
  }
}

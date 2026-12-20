"use client";

import { useCallback, useRef, useState } from "react";

import { api } from "@/lib/api";
import type { HelpChatLink, HelpChatTurn } from "@/lib/types";

export type ChatLine = { id: number; role: "patient" | "assistant"; text: string; links?: HelpChatLink[]; emergency?: boolean; source?: string };

/** The help chat's conversation. It lives only in this component's memory: nothing is saved in the browser. */
export function useHelpChat() {
  const [lines, setLines] = useState<ChatLine[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [disclaimer, setDisclaimer] = useState("");
  const nextId = useRef(1);

  const send = useCallback(
    async (text: string) => {
      const message = text.trim();
      if (!message || sending) return;
      setError("");
      const history: HelpChatTurn[] = lines.slice(-8).map((l) => ({ role: l.role, text: l.text }));
      setLines((prev) => [...prev, { id: nextId.current++, role: "patient", text: message }]);
      setSending(true);
      try {
        const reply = await api.helpChat({ message, history });
        setDisclaimer(reply.disclaimer);
        setLines((prev) => [
          ...prev,
          { id: nextId.current++, role: "assistant", text: reply.answer, links: reply.suggestions, emergency: reply.emergency, source: reply.source },
        ]);
      } catch (e) {
        setError(e instanceof Error ? e.message : "The chat could not answer. Please try again.");
      } finally {
        setSending(false);
      }
    },
    [lines, sending],
  );

  const clear = useCallback(() => {
    setLines([]);
    setError("");
  }, []);

  return { lines, sending, error, disclaimer, send, clear };
}

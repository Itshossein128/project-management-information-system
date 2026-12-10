import { useCallback, useRef } from "react";
import { generateIdempotencyKey } from "@/app/lib/api/unit-reports";

interface AttemptState {
  signature: string;
  key: string;
}

/**
 * Keeps one stable UUIDv4 Idempotency-Key per logical create attempt.
 * Reuses the key for identical retries/double-submits, rotates automatically
 * if the serialized payload changes, and clears on confirmed success/reset.
 */
export function useSubmitIdempotencyKey() {
  const attemptRef = useRef<AttemptState | null>(null);

  const getKeyForPayload = useCallback((payload: unknown): string => {
    const signature = JSON.stringify(payload);
    if (attemptRef.current && attemptRef.current.signature === signature) {
      return attemptRef.current.key;
    }
    const key = generateIdempotencyKey();
    attemptRef.current = { signature, key };
    return key;
  }, []);

  const resetKey = useCallback(() => {
    attemptRef.current = null;
  }, []);

  return { getKeyForPayload, resetKey };
}

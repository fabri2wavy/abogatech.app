import { createClient } from "../supabase/client";
import { FIRM_COOKIE, resolveContext } from "./context";
import { createContextCache } from "./context-cache";

const BROWSER_CONTEXT_TTL_MS = 10_000;
let authListenerAttached = false;

function readFirmCookie(): string | undefined {
  if (typeof document === "undefined") return undefined;
  const prefix = `${FIRM_COOKIE}=`;
  const match = document.cookie.split("; ").find((c) => c.startsWith(prefix));
  return match ? decodeURIComponent(match.slice(prefix.length)) : undefined;
}

const contextCache = createContextCache({
  ttlMs: BROWSER_CONTEXT_TTL_MS,
  loader: async (selectedFirmId, operational) => {
    const db = createClient();
    const ctx = await resolveContext(db, selectedFirmId, operational);
    return { db, ctx };
  },
});

function ensureAuthListener(): void {
  if (authListenerAttached || typeof window === "undefined") return;
  authListenerAttached = true;
  const db = createClient();
  db.auth.onAuthStateChange((event) => {
    if (
      event === "SIGNED_IN" ||
      event === "SIGNED_OUT" ||
      event === "USER_UPDATED" ||
      event === "MFA_CHALLENGE_VERIFIED"
    ) {
      contextCache.clear();
    }
  });
}

export function clearBrowserContextCache(): void {
  contextCache.clear();
}

export async function browserContext(operational = true) {
  ensureAuthListener();
  return contextCache.resolve(readFirmCookie(), operational);
}

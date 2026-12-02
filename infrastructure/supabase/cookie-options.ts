import type { CookieOptions } from "@supabase/ssr";

// Supabase SSR's browser adapter must read the session cookie, so HttpOnly is
// intentionally left false until auth moves to a server-only session design.
export const supabaseCookieOptions: CookieOptions = {
  path: "/",
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
};

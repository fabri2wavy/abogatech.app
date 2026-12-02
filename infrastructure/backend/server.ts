import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { createClient } from "../supabase/server";
import { FIRM_COOKIE, resolveContext } from "./context";

const cachedServerContext = cache(async (operational: boolean) => {
  const db = await createClient();
  const ctx = await resolveContext(
    db,
    (await cookies()).get(FIRM_COOKIE)?.value,
    operational,
  );
  return { db, ctx };
});

export async function serverContext(operational = true) {
  return cachedServerContext(operational);
}

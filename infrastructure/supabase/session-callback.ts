import type { EmailOtpType, SupabaseClient } from "@supabase/supabase-js";

const VALID_OTP_TYPES = new Set<EmailOtpType>([
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
]);

function limpiarParametrosUrl(keys: string[]) {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  url.hash = "";
  for (const key of keys) {
    url.searchParams.delete(key);
  }
  const search = url.searchParams.toString();
  window.history.replaceState(null, "", `${url.pathname}${search ? `?${search}` : ""}`);
}

/**
 * Hidrata la sesión en el navegador desde callbacks de correo de Supabase
 * (`#access_token=...`, `?code=...` PKCE o `?token_hash=...&type=...`).
 */
export async function hidratarSesionDesdeUrl(supabase: SupabaseClient): Promise<void> {
  if (typeof window === "undefined") return;

  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const hashError = hashParams.get("error_description") ?? hashParams.get("error");
  if (hashError) {
    throw new Error(hashError);
  }

  const accessToken = hashParams.get("access_token");
  const refreshToken = hashParams.get("refresh_token");
  if (accessToken && refreshToken) {
    const { error } = await supabase.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
    if (error) throw error;
    limpiarParametrosUrl([]);
    return;
  }

  const searchParams = new URLSearchParams(window.location.search);
  const code = searchParams.get("code");
  if (code) {
    const { data: current } = await supabase.auth.getSession();
    if (!current.session) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) throw error;
    }
    limpiarParametrosUrl(["code"]);
    return;
  }

  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  if (tokenHash && type && VALID_OTP_TYPES.has(type as EmailOtpType)) {
    const { data: current } = await supabase.auth.getSession();
    if (!current.session) {
      const { error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: type as EmailOtpType,
      });
      if (error) throw error;
    }
    limpiarParametrosUrl(["token_hash", "type"]);
  }
}

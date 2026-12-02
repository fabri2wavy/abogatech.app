import { browserContext, clearBrowserContextCache } from "../backend/browser";
import { FIRM_COOKIE, message } from "../backend/context";
import { hidratarSesionDesdeUrl } from "../supabase/session-callback";
/* ══════════════════════════════════════════════════════════════
   Repositorio de Autenticación (Client-Side)
   ──────────────────────────────────────────────────────────────
   Centraliza TODA interacción con supabase.auth para que los
   componentes de la capa de presentación (app/, components/)
   NUNCA importen ni instancien el cliente de Supabase.

   Regla de Arquitectura:
     UI → authRepository → Supabase Client SDK
   ══════════════════════════════════════════════════════════════ */

import { createClient } from "@/infrastructure/supabase/client";
import { actualizarPasswordRecuperada } from "@/infrastructure/actions/recoveryActions";
import { validarPassword } from "@/domain/validation/password";

/* ── Iniciar sesión ─────────────────────────────────────────── */
export async function iniciarSesion(
  email: string,
  password: string,
): Promise<{ success: boolean; error?: string; requiereMfa?: boolean }> {
  const supabase = createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    if (error.name === "AuthRetryableFetchError" && !error.status) {
      return {
        success: false,
        error:
          "No se pudo conectar con el servicio de autenticación. Comprueba tu conexión e inténtalo nuevamente.",
      };
    }

    if (error.code === "invalid_credentials") {
      return {
        success: false,
        error: "El correo o la contraseña no son correctos.",
      };
    }

    if (error.code === "email_not_confirmed") {
      return {
        success: false,
        error: "Confirma tu correo electrónico antes de ingresar.",
      };
    }

    if (error.status === 429) {
      return {
        success: false,
        error:
          "Se realizaron demasiados intentos. Espera unos minutos antes de volver a ingresar.",
      };
    }

    return {
      success: false,
      error:
        "El servicio de autenticación no pudo completar la solicitud. Inténtalo nuevamente en unos momentos.",
    };
  }

  try {
    const assurance = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (assurance.error) throw assurance.error;
    if (assurance.data?.nextLevel === 'aal2' && assurance.data.currentLevel !== 'aal2') return { success: true, requiereMfa: true };
    clearBrowserContextCache();
    await browserContext();
  } catch (e) {
    return { success: false, error: message(e) };
  }
  return { success: true };
}

export async function solicitarRecuperacionPassword(
  email: string,
): Promise<{ success: boolean }> {
  const supabase = createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/reset-password`,
  });
  // Deliberately return the same result for registered and unregistered emails.
  return { success: !error };
}

export async function prepararSesionRecuperacion(): Promise<{
  ok: boolean;
  error?: string;
}> {
  const supabase = createClient();
  try {
    await hidratarSesionDesdeUrl(supabase);
  } catch (err) {
    const { data } = await supabase.auth.getSession();
    if (data.session) return { ok: true };
    return {
      ok: false,
      error:
        err instanceof Error && err.message
          ? `El enlace no es válido o venció (${err.message}). Solicita uno nuevo.`
          : "El enlace no es válido o venció. Solicita uno nuevo.",
    };
  }
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session) {
    return {
      ok: false,
      error: "El enlace no es válido o venció. Solicita uno nuevo.",
    };
  }
  return { ok: true };
}

export async function cambiarPasswordRecuperada(
  password: string,
): Promise<{ success: boolean; error?: string }> {
  const supabase = createClient();
  try {
    await hidratarSesionDesdeUrl(supabase);
  } catch {
    // Si @supabase/ssr ya intercambió el código automáticamente al cargar,
    // continuamos si existe sesión activa.
  }
  const { data, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !data.session) {
    return {
      success: false,
      error: "El enlace no es válido o venció. Solicita uno nuevo.",
    };
  }
  return actualizarPasswordRecuperada(password);
}

/* ── Registrar usuario (dev-only) ───────────────────────────── */
export async function registrarUsuario(
  email: string,
  password: string,
): Promise<{ success: boolean; error?: string }> {
  const validation = validarPassword(password);
  if (validation) return { success: false, error: validation };
  const supabase = createClient();
  const { error } = await supabase.auth.signUp({ email, password });

  if (error) {
    return { success: false, error: error.message };
  }

  return { success: true };
}

/* ── Cerrar sesión ──────────────────────────────────────────── */
export async function cerrarSesion(): Promise<void> {
  const supabase = createClient();
  clearBrowserContextCache();
  await supabase.auth.signOut();
  clearBrowserContextCache();
  document.cookie = `${FIRM_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
}

/* ── Obtener ID del usuario autenticado actual ──────────────── */
export async function obtenerUsuarioActualId(): Promise<string | null> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user?.id ?? null;
}

/* ── Obtener perfil completo con rol (para sidebar/header) ──── */
export interface PerfilConRol {
  email: string;
  rol: string;
}

export async function obtenerPerfilConRol(): Promise<PerfilConRol | null> {
  const { ctx } = await browserContext(false);
  return { email: ctx.email, rol: ctx.role };
}

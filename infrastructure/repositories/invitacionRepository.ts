import { createClient } from "../supabase/client";
import { hidratarSesionDesdeUrl } from "../supabase/session-callback";
import { check } from "../backend/context";

export async function prepararSesionInvitacion() {
  const supabase = createClient();
  await hidratarSesionDesdeUrl(supabase);
  const { data, error } = await supabase.auth.getUser();
  check(error);
  if (!data.user) {
    throw new Error("Inicia sesión con el correo invitado y vuelve a abrir el enlace.");
  }
}

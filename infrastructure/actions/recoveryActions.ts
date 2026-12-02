"use server";

import { createClient } from "../supabase/server";
import { validarPassword } from "@/domain/validation/password";

export async function actualizarPasswordRecuperada(
  password: string,
): Promise<{ success: boolean; error?: string }> {
  const validationError = validarPassword(password);
  if (validationError) return { success: false, error: validationError };

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    return { success: false, error: "El enlace no es válido o venció. Solicita uno nuevo." };
  }

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    return { success: false, error: "No se pudo actualizar la contraseña. Solicita un enlace nuevo." };
  }
  return { success: true };
}

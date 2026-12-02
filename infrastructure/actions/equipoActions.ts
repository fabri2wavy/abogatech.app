"use server";
import { serverContext } from "../backend/server";
import { authAdmin } from "../backend/admin";
import { headers } from "next/headers";
import { check, message, requireRole } from "../backend/context";
import type { MiembroEquipo } from "@/domain/entities/MiembroEquipo";
import { invitacionInputSchema, miembroInputSchema } from '@/domain/validation/personas';
export async function invitarNuevoMiembro(
  datos: { email: string; rol: Exclude<MiembroEquipo["rol"], "cliente"> },
): Promise<
  { success: true } | { success: false; error: string }
> {
  let invitationId: string | undefined;
  const parsed = invitacionInputSchema.safeParse(datos);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
  try {
    const { db, ctx } = await serverContext();
    requireRole(ctx, ["admin"]);
    const email = parsed.data.email;
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error("Ingresa un correo electrónico válido (máximo 254 caracteres).");
    }

    const invitation = await db.rpc("create_staff_invitation", {
      p_firm_id: ctx.firmId,
      p_email: email,
      p_role: parsed.data.rol,
      p_expires_in_days: 7,
    });
    check(invitation.error);
    invitationId = invitation.data as string;
    if (!invitationId) throw new Error("No se pudo crear la invitación.");

    const requestHeaders = await headers();
    const originHeader = requestHeaders.get("origin");
    const hostHeader = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
    if (!originHeader || !hostHeader) throw new Error("No se pudo validar el origen de la solicitud.");
    const origin = new URL(originHeader);
    if (origin.host.toLowerCase() !== hostHeader.toLowerCase() || !["https:", "http:"].includes(origin.protocol)) {
      throw new Error("El origen de la solicitud no es válido.");
    }
    const redirect = new URL("/accept-invitation", origin.origin);
    redirect.searchParams.set("invitation", invitationId);

    const emailResult = await authAdmin().auth.admin.inviteUserByEmail(email, {
      redirectTo: redirect.toString(),
    });
    if (emailResult.error) throw new Error("Supabase no pudo enviar el correo de invitación.");
    return { success: true };
  } catch (e) {
    if (invitationId) {
      try {
        const { db } = await serverContext(false);
        const cleanup = await db.rpc("revoke_firm_invitation", {
          p_invitation_id: invitationId,
        });
        if (cleanup.error) {
          return { success: false, error: "No se envió el correo y no se pudo revocar la invitación pendiente. Revísala en Supabase." };
        }
      } catch {
        return { success: false, error: "No se envió el correo y no se pudo confirmar la revocación de la invitación pendiente. Revísala en Supabase." };
      }
    }
    return { success: false, error: e instanceof Error ? e.message : message(e) };
  }
}
export async function actualizarMiembroAction(
  id: string,
  datos: Partial<MiembroEquipo>,
): Promise<{ success: boolean; error?: string }> {
  const parsed = miembroInputSchema.safeParse(datos);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
  datos = parsed.data;
  try {
    const { db, ctx } = await serverContext();
    requireRole(ctx, ["admin"]);
    const r = await db.rpc("app_save_member", {
      p_firm_id: ctx.firmId,
      p_user_id: id,
      p_create: false,
      p_fields: {
        nombres: datos.nombres,
        apellido_paterno: datos.apellidoPaterno,
        apellido_materno: datos.apellidoMaterno,
        telefono: datos.telefono,
        role: datos.rol,
        cargo: datos.cargo,
        especialidad: datos.especialidad,
        estado_laboral: datos.estadoLaboral,
      },
    });
    check(r.error);
    return { success: true };
  } catch (e) {
    return { success: false, error: message(e) };
  }
}
export async function eliminarMiembroAction(
  id: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    const { db, ctx } = await serverContext();
    requireRole(ctx, ["admin"]);
    // Revocar la membresía mantiene el historial y las cuentas usadas en otras firmas.
    const r = await db
      .from("firm_memberships")
      .update({ status: "suspendido" })
      .eq("firm_id", ctx.firmId)
      .eq("user_id", id)
      .select("id")
      .single();
    check(r.error);
    return { success: true };
  } catch (e) {
    return { success: false, error: message(e) };
  }
}

export async function obtenerEmailsEquipo(): Promise<Record<string, string>> {
  const { db, ctx } = await serverContext();
  requireRole(ctx, ["admin"]);
  const r = await db
    .from("firm_memberships")
    .select("user_id")
    .eq("firm_id", ctx.firmId)
    .eq("status", "activo")
    .neq("role", "cliente");
  check(r.error);
  const admin = authAdmin();
  const emails: Record<string, string> = {};
  for (const member of r.data ?? []) {
    const user = await admin.auth.admin.getUserById(member.user_id);
    check(user.error);
    if (user.data.user?.email) emails[member.user_id] = user.data.user.email;
  }
  return emails;
}

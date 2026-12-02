'use server';
import { serverContext } from '../backend/server';
import { check, message } from '../backend/context';
import { perfilInputSchema } from '@/domain/validation/personas';

export async function actualizarPerfilAction(input: unknown): Promise<{ success: boolean; error?: string }> {
  const parsed = perfilInputSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
  try {
    const { db, ctx } = await serverContext(false);
    const datos = parsed.data;
    const result = await db.from('profiles').update({
      nombres: datos.nombres, apellido_paterno: datos.apellidoPaterno,
      apellido_materno: datos.apellidoMaterno, telefono: datos.telefono,
    }).eq('id', ctx.userId).select('id').single();
    check(result.error);
    return { success: true };
  } catch (error) { return { success: false, error: message(error) }; }
}

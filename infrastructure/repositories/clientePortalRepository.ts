'use server';
import { headers } from 'next/headers';
import { serverContext } from '../backend/server';
import { authAdmin } from '../backend/admin';
import { one } from '../backend/data';
import { check, message, requireRole } from '../backend/context';

export async function recuperarAccesoPortal(clienteId: string) {
  try {
    const { db, ctx } = await serverContext();
    requireRole(ctx, ['admin']);
    const cliente = await one(db, ctx, 'clients', clienteId);
    if (!cliente.portal_user_id) throw new Error('Este cliente no tiene una cuenta de portal vinculada.');
    const cuenta = await authAdmin().auth.admin.getUserById(cliente.portal_user_id);
    check(cuenta.error);
    if (!cuenta.data.user?.email) throw new Error('La cuenta vinculada no tiene correo de recuperación.');
    const requestHeaders = await headers();
    const origin = new URL(requestHeaders.get('origin') ?? '');
    const host = requestHeaders.get('x-forwarded-host') ?? requestHeaders.get('host');
    if (origin.host !== host || !['http:', 'https:'].includes(origin.protocol)) throw new Error('Origen de solicitud no válido.');
    const resultado = await db.auth.resetPasswordForEmail(cuenta.data.user.email, { redirectTo: new URL('/reset-password', origin).toString() });
    check(resultado.error);
    return { success: true };
  } catch (error) { return { success: false, error: message(error) }; }
}

import { createClient } from '../supabase/client';
import { check } from '../backend/context';
import { clearBrowserContextCache } from '../backend/browser';

export async function obtenerEstadoMfa() {
  const db = createClient();
  const user = await db.auth.getUser(); check(user.error);
  if (!user.data.user) throw new Error('Inicia sesión para configurar la verificación en dos pasos.');
  const [factors, level] = await Promise.all([db.auth.mfa.listFactors(), db.auth.mfa.getAuthenticatorAssuranceLevel()]);
  check(factors.error); check(level.error);
  return { factores: factors.data?.totp ?? [], requiereCodigo: level.data?.nextLevel === 'aal2' && level.data.currentLevel !== 'aal2' };
}
export async function iniciarAltaMfa() {
  const db = createClient();
  const result = await db.auth.mfa.enroll({ factorType: 'totp', friendlyName: `ABOGATECH ${new Date().toISOString()}` });
  check(result.error);
  if (!result.data) throw new Error('No se pudo preparar el autenticador.');
  return { id: result.data.id, qr: result.data.totp.qr_code, secreto: result.data.totp.secret };
}
export async function verificarCodigoMfa(factorId: string, code: string) {
  if (!/^\d{6}$/.test(code)) throw new Error('Introduce los seis dígitos de tu autenticador.');
  const { error } = await createClient().auth.mfa.challengeAndVerify({ factorId, code });
  check(error);
  clearBrowserContextCache();
}
export async function retirarFactorMfa(factorId: string) {
  const { error } = await createClient().auth.mfa.unenroll({ factorId }); check(error);
  clearBrowserContextCache();
}

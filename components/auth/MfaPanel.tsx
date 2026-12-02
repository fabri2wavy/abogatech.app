'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { obtenerEstadoMfa, iniciarAltaMfa, verificarCodigoMfa, retirarFactorMfa } from '@/infrastructure/repositories/mfaRepository';
import { Button } from '@/components/ui/Button';
import { FormField } from '@/components/ui/FormField';

export function MfaPanel({ verificar = false }: { verificar?: boolean }) {
  const router = useRouter();
  const [estado, setEstado] = useState<Awaited<ReturnType<typeof obtenerEstadoMfa>> | null>(null);
  const [alta, setAlta] = useState<Awaited<ReturnType<typeof iniciarAltaMfa>> | null>(null);
  const [codigo, setCodigo] = useState('');
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => { let vigente = true; obtenerEstadoMfa().then((e) => { if (vigente) setEstado(e); }).catch((e: Error) => { if (vigente) setError(e.message); }); return () => { vigente = false; }; }, []);
  async function ejecutar(accion: () => Promise<void>) {
    setOcupado(true); setError(''); setMensaje('');
    try { await accion(); } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo completar la operación.'); }
    finally { setOcupado(false); }
  }
  const factor = alta?.id ?? estado?.factores.find((f) => f.status === 'verified')?.id;
  async function confirmar(event: React.FormEvent) {
    event.preventDefault();
    await ejecutar(async () => {
      if (!factor) throw new Error('No hay un autenticador preparado.');
      await verificarCodigoMfa(factor, codigo);
      setCodigo(''); setAlta(null); setEstado(await obtenerEstadoMfa()); setMensaje('Verificación en dos pasos completada.');
      if (verificar) { router.replace('/dashboard'); router.refresh(); }
    });
  }
  return <section className="space-y-4 rounded-xl border border-[var(--color-surface-border)] bg-[var(--color-surface-card)] p-6">
    <h2 className="text-xl font-bold">{verificar ? 'Verifica tu identidad' : 'Verificación en dos pasos'}</h2>
    <p>Utiliza una aplicación de autenticación para generar un código de seis dígitos.</p>
    {error && <p role="alert">{error}</p>}{mensaje && <p role="status">{mensaje}</p>}
    {!estado && !error && <p role="status">Cargando seguridad…</p>}
    {alta && <div className="space-y-3">
      {/* QR comes from the authenticated Auth enrollment response. It is never logged or persisted here. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={alta.qr.startsWith('data:') ? alta.qr : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(alta.qr)}`} width={220} height={220} alt="Código QR para configurar tu autenticador" />
      <p>Si no puedes escanearlo, introduce esta clave en tu autenticador:</p><code className="break-all select-all">{alta.secreto}</code>
      <Button variant="secondary" disabled={ocupado} onClick={() => void ejecutar(async () => { await retirarFactorMfa(alta.id); setAlta(null); setCodigo(''); })}>Cancelar configuración</Button>
    </div>}
    {estado && !alta && !estado.factores.some((f) => f.status === 'verified') && !verificar && <Button disabled={ocupado} onClick={() => void ejecutar(async () => setAlta(await iniciarAltaMfa()))}>Configurar autenticador</Button>}
    {estado?.factores.some((f) => f.status === 'verified') && !verificar && <p>Autenticador activado. Conserva acceso a tu aplicación de autenticación.</p>}
    {(alta || verificar || estado?.requiereCodigo) && factor && <form noValidate onSubmit={confirmar} className="space-y-3">
      <FormField label="Código del autenticador" id="mfa-codigo" value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, '').slice(0,6))} inputMode="numeric" autoComplete="one-time-code" maxLength={6} variant="light" disabled={ocupado} />
      <Button type="submit" loading={ocupado}>Verificar código</Button>
    </form>}
    {verificar && estado && !estado.requiereCodigo && !alta && <Button onClick={() => router.replace('/dashboard')}>Continuar</Button>}
  </section>;
}

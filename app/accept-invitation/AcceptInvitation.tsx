"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AuthCard } from "@/components/ui/AuthCard";
import { aceptarInvitacion } from "@/infrastructure/actions/firmaActions";
import { prepararSesionInvitacion } from "@/infrastructure/repositories/invitacionRepository";
import { validarPassword } from '@/domain/validation/password';
import { FormField } from '@/components/ui/FormField';
import { Button } from '@/components/ui/Button';

export function AcceptInvitation({ invitationId }: { invitationId: string }) {
  const router = useRouter();
  const [message, setMessage] = useState("Verificando la invitación…");
  const [error, setError] = useState(false);
  const [listo, setListo] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmacion, setConfirmacion] = useState('');
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function accept() {
      if (!/^[0-9a-f-]{36}$/i.test(invitationId)) {
        setError(true);
        setMessage("El enlace de invitación no es válido.");
        return;
      }
      // Supabase's invite callback arrives in the URL fragment. Initialize the
      // browser client first so it exchanges the callback and writes session
      // cookies before the server action calls the acceptance RPC.
      try {
        await prepararSesionInvitacion();
        if (cancelled) return;
        setListo(true);
        setMessage('Establece tu contraseña personal antes de aceptar la invitación.');
      } catch (e) {
        if (cancelled) return;
        setError(true); setMessage(e instanceof Error ? e.message : 'No se pudo verificar la invitación.');
      }
    }
    void accept();
    return () => { cancelled = true; };
  }, [invitationId, router]);

  async function confirmar(event: React.FormEvent) {
    event.preventDefault(); setError(false);
    const validationError = validarPassword(password);
    if (validationError || password !== confirmacion) { setError(true); setMessage(validationError ?? 'Las contraseñas no coinciden.'); return; }
    setGuardando(true);
    try {
      const result = await aceptarInvitacion(invitationId, password);
      if (!result.success) throw new Error(result.error ?? 'No se pudo aceptar la invitación.');
      setPassword(''); setConfirmacion(''); router.replace('/dashboard');
    } catch (e) { setError(true); setMessage(e instanceof Error ? e.message : 'No se pudo aceptar la invitación.'); }
    finally { setGuardando(false); }
  }

  return (
    <AuthCard title="Invitación a ABOGATECH" subtitle="Vincula tu cuenta a la firma que te invitó.">
      <div role={error ? "alert" : "status"} className="space-y-4">
        <p>{message}</p>
        {error && <Link href="/login" className="block text-sm font-medium text-blue-700 hover:underline">Iniciar sesión con el correo invitado</Link>}
      </div>
      {listo && <form noValidate onSubmit={confirmar} className="space-y-4">
        <FormField label="Tu contraseña personal" id="invitacion-password" type="password" autoComplete="new-password" maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} variant="light" disabled={guardando} />
        <FormField label="Repite la contraseña" id="invitacion-confirmacion" type="password" autoComplete="new-password" maxLength={128} value={confirmacion} onChange={(e) => setConfirmacion(e.target.value)} variant="light" disabled={guardando} />
        <Button type="submit" loading={guardando}>Guardar contraseña y aceptar</Button>
      </form>}
    </AuthCard>
  );
}

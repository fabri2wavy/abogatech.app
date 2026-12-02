"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AuthCard } from "@/components/ui/AuthCard";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import {
  prepararSesionRecuperacion,
  cambiarPasswordRecuperada,
} from "@/infrastructure/repositories/authRepository";
import styles from "../login/page.module.css";

export default function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void prepararSesionRecuperacion().then((res) => {
      if (!active) return;
      if (!res.ok && res.error) {
        setError(res.error);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (password.length < 12) {
      setError("La contraseña debe tener al menos 12 caracteres.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Las contraseñas no coinciden.");
      return;
    }
    setLoading(true);
    try {
      const result = await cambiarPasswordRecuperada(password);
      if (result.success) setDone(true);
      else setError(result.error ?? "No se pudo actualizar la contraseña.");
    } catch {
      setError("El enlace no es válido o venció. Solicita uno nuevo.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthCard title="Crea una contraseña nueva" subtitle="Elige una contraseña segura para tu cuenta.">
      {error && <Alert variant="error" visible>{error}</Alert>}
      {done ? (
        <div role="status" className="space-y-4">
          <p>Tu contraseña se actualizó correctamente.</p>
          <Link href="/login" className="block text-sm font-medium text-blue-700 hover:underline">Iniciar sesión</Link>
        </div>
      ) : (
        <form noValidate onSubmit={submit} className={styles.form}>
          <FormField label="Nueva contraseña" id="new-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={12} maxLength={128} autoComplete="new-password" variant="light" disabled={loading} />
          <FormField label="Repite la contraseña" id="confirm-password" type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} required minLength={12} maxLength={128} autoComplete="new-password" variant="light" disabled={loading} />
          <div className={styles.buttonGroup}>
            <Button type="submit" size="lg" fullWidth loading={loading}>{loading ? "Actualizando…" : "Guardar contraseña"}</Button>
          </div>
        </form>
      )}
    </AuthCard>
  );
}

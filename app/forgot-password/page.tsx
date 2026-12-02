"use client";

import { useState } from "react";
import Link from "next/link";
import { AuthCard } from "@/components/ui/AuthCard";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { solicitarRecuperacionPassword } from "@/infrastructure/repositories/authRepository";
import styles from "../login/page.module.css";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const correo = email.trim();
    if (!correo || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) {
      setError("Ingresa un correo electrónico válido.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const result = await solicitarRecuperacionPassword(correo);
      if (result.success) setSent(true);
      else setError("No se pudo procesar la solicitud. Inténtalo de nuevo más tarde.");
    } catch {
      setError("No se pudo procesar la solicitud. Comprueba tu conexión e inténtalo de nuevo.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthCard title="Recupera tu acceso" subtitle="Te enviaremos instrucciones para crear una contraseña nueva.">
      {error && <Alert variant="error" visible>{error}</Alert>}
      {sent ? (
        <div role="status" className="space-y-4">
          <p>Si existe una cuenta asociada a ese correo, recibirás un enlace para recuperar el acceso.</p>
          <Link href="/login" className="block text-sm font-medium text-blue-700 hover:underline">Volver al inicio de sesión</Link>
        </div>
      ) : (
        <form noValidate onSubmit={submit} className={styles.form}>
          <FormField label="Correo electrónico" id="recovery-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required maxLength={254} autoComplete="email" variant="light" disabled={loading} />
          <div className={styles.buttonGroup}>
            <Button type="submit" size="lg" fullWidth loading={loading}>{loading ? "Enviando…" : "Enviar instrucciones"}</Button>
            <Link href="/login" className="text-center text-sm font-medium text-blue-700 hover:underline">Volver al inicio de sesión</Link>
          </div>
        </form>
      )}
    </AuthCard>
  );
}

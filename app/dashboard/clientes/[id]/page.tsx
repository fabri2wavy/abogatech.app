"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  User,
  FolderOpen,
  Trash2,
  ShieldAlert,
  KeyRound,
} from "lucide-react";
import { Cliente } from "@/domain/entities/Cliente";
import { Expediente } from "@/domain/entities/Expediente";
import {
  obtenerClientePorId,
  obtenerExpedientesPorCliente,
  eliminarCliente,
} from "@/infrastructure/repositories/clienteRepository";
import { actualizarClienteAction } from "@/infrastructure/actions/clienteActions";
import { clienteInputSchema } from "@/domain/validation/cliente";
import type { ClienteInput } from "@/domain/validation/cliente";
import { recuperarAccesoPortal } from "@/infrastructure/repositories/clientePortalRepository";
import { obtenerPerfilActual } from "@/infrastructure/repositories/usuarioRepository";
import { Button, buttonClasses } from "@/components/ui/Button";

const clienteInputClass = "w-full rounded-lg border border-[var(--color-surface-border)] bg-[var(--color-surface-card)] px-3 py-2 text-sm text-[var(--color-text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--color-brand)]";

/* ── Helper: colores semánticos por estado procesal ──────────── */
function getEstadoDesign(estado: string | undefined | null): string {
  if (!estado) return "bg-gray-100 text-gray-800";
  const st = estado.toLowerCase();
  if (
    st.includes("concluido") ||
    st.includes("archivado") ||
    st.includes("cerrado") ||
    st.includes("aprobado")
  ) {
    return "bg-gray-100 text-gray-600";
  }
  if (
    st.includes("juicio") ||
    st.includes("denuncia") ||
    st.includes("demanda") ||
    st.includes("rechazado")
  ) {
    return "bg-rose-50 text-rose-700 border border-rose-100";
  }
  if (
    st.includes("conciliación") ||
    st.includes("estudio") ||
    st.includes("preliminar") ||
    st.includes("revisión") ||
    st.includes("observación") ||
    st.includes("espera")
  ) {
    return "bg-amber-50 text-amber-700 border border-amber-100";
  }
  return "bg-blue-50 text-blue-700 border border-blue-100";
}

export default function DetalleClientePage() {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;

  /* ── State ─────────────────────────────────────────────────── */
  const [cliente, setCliente] = useState<Cliente | null>(null);
  const [expedientes, setExpedientes] = useState<Expediente[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [eliminando, setEliminando] = useState(false);
  const [enviandoLink, setEnviandoLink] = useState(false);
  const [confirmarEliminacion, setConfirmarEliminacion] = useState(false);
  const [toast, setToast] = useState<{ type: "success" | "error"; msg: string } | null>(null);

  /* ── Toast auto-dismiss (4s) ────────────────────────────────── */
  const showToast = useCallback((type: "success" | "error", msg: string) => {
    setToast({ type, msg });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  /* ── Formulario de edición (campos granulares) ───────────────── */
  const [formData, setFormData] = useState<ClienteInput>({
    tipoCliente: "persona",
    etapaComercial: "potencial",
    nombres: "",
    apellidoPaterno: "",
    apellidoMaterno: "",
    nombreEmpresa: "",
    representanteLegal: "",
    email: "",
    telefono: "",
    direccion: "",
    ci: "",
    expedido: "",
    nacionalidad: "",
    fechaNacimiento: "",
    estadoCivil: "",
    profesion: "",
    referidoPor: "",
    contactoReferidor: "",
    telefonoLaboral: "",
    direccionOficina: "",
  });
  const [validationError, setValidationError] = useState("");

  /* ── Initialization ─────────────────────────────────────────── */
  useEffect(() => {
    async function cargarData() {
      if (!id) return;

      const perfil = await obtenerPerfilActual();
      if (!perfil || perfil.rol === "cliente") {
        router.replace("/dashboard");
        return;
      }

      try {
      const [resCliente, resExpedientes] = await Promise.all([
        obtenerClientePorId(id),
        obtenerExpedientesPorCliente(id),
      ]);

      if (resCliente) {
        setCliente(resCliente);
        setFormData({
          tipoCliente: resCliente.tipoCliente ?? "persona",
          etapaComercial: resCliente.etapaComercial ?? "activo",
          nombres: resCliente.nombresLegales || "",
          apellidoPaterno: resCliente.apellidoPaterno || "",
          apellidoMaterno: resCliente.apellidoMaterno || "",
          nombreEmpresa: resCliente.nombreEmpresa || "",
          representanteLegal: resCliente.representanteLegal || "",
          email: resCliente.email?.includes("@temp.local") ? "" : (resCliente.email || ""),
          telefono: resCliente.telefono || "",
          direccion: resCliente.direccion || "",
          ci: resCliente.ci || "",
          expedido: resCliente.expedido || "",
          nacionalidad: resCliente.nacionalidad || "",
          fechaNacimiento: resCliente.fechaNacimiento || "",
          estadoCivil: resCliente.estadoCivil || "",
          profesion: resCliente.profesion || "",
          referidoPor: resCliente.referidoPor || "",
          contactoReferidor: resCliente.contactoReferidor || "",
          telefonoLaboral: resCliente.telefonoLaboral || "",
          direccionOficina: resCliente.direccionOficina || "",
        });
      }
      setExpedientes(resExpedientes);
      } catch (error) {
        setLoadError(error instanceof Error ? error.message : "No se pudo cargar el cliente.");
      } finally {
        setLoading(false);
      }
    }
    cargarData();
  }, [id]);

  /* ── Helpers ────────────────────────────────────────────────── */
  const actualizarCampo = <K extends keyof ClienteInput>(campo: K, valor: ClienteInput[K]) => {
    setFormData((prev) => ({ ...prev, [campo]: valor }));
    setValidationError("");
  };

  /* ── Guardar cambios ───────────────────────────────────────── */
  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = clienteInputSchema.safeParse(formData);
    if (!validation.success) {
      setValidationError(validation.error.issues[0]?.message ?? "Revisa los datos del cliente.");
      return;
    }
    setGuardando(true);
    setToast(null);
    try {
      const result = await actualizarClienteAction(id, validation.data);
      if (!result.success || !result.data) {
        showToast("error", result.error ?? "No se pudieron guardar los datos del cliente.");
      } else {
        setCliente(result.data);
        showToast("success", "Datos del cliente actualizados correctamente.");
      }
    } catch (error) {
      showToast("error", error instanceof Error ? error.message : "No se pudieron guardar los datos del cliente.");
    } finally {
      setGuardando(false);
    }
  };

  /* ── Solicitar recuperación real, con respuesta no enumerable ── */
  const handleResetPassword = async () => {
    if (!cliente?.portalHabilitado) {
      showToast("error", "Este cliente no tiene una cuenta de portal vinculada.");
      return;
    }
    setEnviandoLink(true);
    setToast(null);
    try {
      const result = await recuperarAccesoPortal(id);
      if (result.success) {
        showToast("success", "Si existe una cuenta asociada a ese correo, recibirá instrucciones para recuperar el acceso.");
      } else {
        showToast("error", result.error ?? "No se pudo solicitar la recuperación. Inténtalo nuevamente.");
      }
    } catch {
      showToast("error", "No se pudo solicitar la recuperación. Comprueba la conexión e inténtalo nuevamente.");
    } finally {
      setEnviandoLink(false);
    }
  };

  /* ── Eliminar cliente ──────────────────────────────────────── */
  const handleDelete = async () => {
    setEliminando(true);
    setToast(null);

    const result = await eliminarCliente(id);

    if (result.success) {
      router.push("/dashboard/clientes");
    } else {
      setConfirmarEliminacion(false);
      if (result.error === "HAS_CASES") {
        showToast("error", "No se puede eliminar este cliente porque tiene expedientes asociados.");
      } else {
        showToast("error", "Error al intentar eliminar el cliente.");
      }
      setEliminando(false);
    }
  };

  /* ── Render: Loading ───────────────────────────────────────── */
  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px]">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600" />
        <p className="mt-4 text-gray-500 font-medium">Cargando perfil del cliente...</p>
      </div>
    );
  }

  if (loadError) {
    return <div role="alert" className="p-6 text-[var(--color-danger)]">{loadError}<Link className="block mt-4 underline" href="/dashboard/clientes">Volver al Directorio</Link></div>;
  }

  /* ── Render: Not found ─────────────────────────────────────── */
  if (!cliente) {
    return (
      <div className="text-center py-20">
        <div className="mx-auto w-16 h-16 bg-gray-50 rounded-full flex items-center justify-center mb-4">
          <User className="w-8 h-8 text-gray-300" strokeWidth={1.5} />
        </div>
        <h2 className="text-2xl font-bold text-gray-900 mb-1">Cliente no encontrado</h2>
        <p className="text-gray-500 mb-6">El cliente que busca no existe o fue eliminado.</p>
        <Link href="/dashboard/clientes" className={buttonClasses({ variant: "secondary" })}>
          Volver al Directorio
        </Link>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col overflow-hidden animate-in fade-in duration-500">

      {/* ─── Toast Flotante (fuera del flujo) ──────────────────── */}
      {toast && (
        <div className="fixed top-4 right-4 z-50 animate-in slide-in-from-top-2 fade-in duration-300">
          <div
            className={`px-4 py-3 rounded-xl shadow-lg border text-sm font-medium flex items-center gap-2 min-w-[280px] max-w-[420px] ${toast.type === "success"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-red-50 border-red-200 text-red-800"
              }`}
          >
            <span className={`w-2 h-2 rounded-full shrink-0 ${toast.type === "success" ? "bg-emerald-500" : "bg-red-500"
              }`} />
            {toast.msg}
            <button
              onClick={() => setToast(null)}
              className="ml-auto text-gray-400 hover:text-gray-600 transition-colors shrink-0"
              aria-label="Cerrar notificación"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* ─── Header (una sola línea, alta densidad) ────────────── */}
      <header className="shrink-0 flex items-center gap-4 mb-3">
        <Link
          href="/dashboard/clientes"
          className={buttonClasses({ variant: "ghost", size: "sm", className: "text-gray-500 hover:text-gray-900" })}
        >
          <ArrowLeft className="w-4 h-4 mr-1.5" />
          Volver
        </Link>
        <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center text-blue-600 shrink-0">
          <User className="w-4 h-4" />
        </div>
        <h1 className="text-xl font-bold text-gray-900 tracking-tight truncate">
          {cliente.nombreCompleto}
        </h1>
      </header>

      {/* ─── Layout Principal ─── */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4">

        {/* ─── Panel Izquierdo: Formulario Compacto (lg:col-span-5) ── */}
        <div className="lg:col-span-5 flex flex-col min-h-0 bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden">
          {/* Card Header */}
          <div className="px-4 py-3 border-b border-gray-100 flex items-center gap-2 bg-gray-50/50 shrink-0">
            <User className="w-4 h-4 text-blue-600" strokeWidth={2} />
            <h2 className="text-sm font-bold text-gray-900">
              Información Personal
            </h2>
          </div>

          {/* Card Body: Form */}
          <form onSubmit={handleUpdate} noValidate className="flex-1 flex flex-col min-h-0">
            <div className="flex-1 overflow-y-auto p-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1 text-xs font-semibold text-gray-700 sm:col-span-2">Etapa comercial
                  <select className={clienteInputClass} value={formData.etapaComercial} onChange={(e) => actualizarCampo("etapaComercial", e.target.value as ClienteInput["etapaComercial"])}>
                    <option value="potencial">Potencial</option><option value="activo">Activo</option><option value="inactivo">Inactivo</option>
                  </select>
                </label>
                {cliente.tipoCliente === "empresa" ? (
                  <>
                    <label className="space-y-1 text-xs font-semibold text-gray-700 sm:col-span-2">Razón social
                      <input maxLength={200} className={clienteInputClass} value={formData.nombreEmpresa ?? ""} onChange={(e) => actualizarCampo("nombreEmpresa", e.target.value)} />
                    </label>
                    <label className="space-y-1 text-xs font-semibold text-gray-700 sm:col-span-2">Representante legal
                      <input maxLength={150} className={clienteInputClass} value={formData.representanteLegal ?? ""} onChange={(e) => actualizarCampo("representanteLegal", e.target.value)} />
                    </label>
                  </>
                ) : (
                  <>
                    <label className="space-y-1 text-xs font-semibold text-gray-700 sm:col-span-2">Nombres
                      <input maxLength={120} className={clienteInputClass} value={formData.nombres ?? ""} onChange={(e) => actualizarCampo("nombres", e.target.value)} />
                    </label>
                    <label className="space-y-1 text-xs font-semibold text-gray-700">Apellido paterno
                      <input maxLength={120} className={clienteInputClass} value={formData.apellidoPaterno ?? ""} onChange={(e) => actualizarCampo("apellidoPaterno", e.target.value)} />
                    </label>
                    <label className="space-y-1 text-xs font-semibold text-gray-700">Apellido materno
                      <input maxLength={120} className={clienteInputClass} value={formData.apellidoMaterno ?? ""} onChange={(e) => actualizarCampo("apellidoMaterno", e.target.value)} />
                    </label>
                    <label className="space-y-1 text-xs font-semibold text-gray-700">C.I. / identificación
                      <input maxLength={32} className={clienteInputClass} value={formData.ci ?? ""} onChange={(e) => actualizarCampo("ci", e.target.value)} />
                    </label>
                    <label className="space-y-1 text-xs font-semibold text-gray-700">Expedido
                      <select className={clienteInputClass} value={formData.expedido ?? ""} onChange={(e) => actualizarCampo("expedido", e.target.value)}>
                        <option value="">Sin especificar</option><option value="LP">La Paz</option><option value="SCZ">Santa Cruz</option><option value="CBBA">Cochabamba</option><option value="OR">Oruro</option><option value="PT">Potosí</option><option value="TJ">Tarija</option><option value="CH">Chuquisaca</option><option value="BE">Beni</option><option value="PD">Pando</option>
                      </select>
                    </label>
                    <label className="space-y-1 text-xs font-semibold text-gray-700">Fecha de nacimiento
                      <input type="date" className={clienteInputClass} value={formData.fechaNacimiento ?? ""} onChange={(e) => actualizarCampo("fechaNacimiento", e.target.value)} />
                    </label>
                    <label className="space-y-1 text-xs font-semibold text-gray-700">Nacionalidad
                      <input maxLength={100} className={clienteInputClass} value={formData.nacionalidad ?? ""} onChange={(e) => actualizarCampo("nacionalidad", e.target.value)} />
                    </label>
                    <label className="space-y-1 text-xs font-semibold text-gray-700">Estado civil
                      <select className={clienteInputClass} value={formData.estadoCivil ?? ""} onChange={(e) => actualizarCampo("estadoCivil", e.target.value)}>
                        <option value="">Sin especificar</option><option value="Soltero/a">Soltero/a</option><option value="Casado/a">Casado/a</option><option value="Divorciado/a">Divorciado/a</option><option value="Viudo/a">Viudo/a</option>
                      </select>
                    </label>
                    <label className="space-y-1 text-xs font-semibold text-gray-700">Profesión
                      <input maxLength={120} className={clienteInputClass} value={formData.profesion ?? ""} onChange={(e) => actualizarCampo("profesion", e.target.value)} />
                    </label>
                  </>
                )}
                <label className="space-y-1 text-xs font-semibold text-gray-700">Correo electrónico
                  <input type="email" maxLength={254} className={clienteInputClass} value={formData.email ?? ""} onChange={(e) => actualizarCampo("email", e.target.value)} />
                </label>
                <label className="space-y-1 text-xs font-semibold text-gray-700">Teléfono
                  <input type="tel" maxLength={30} className={clienteInputClass} value={formData.telefono ?? ""} onChange={(e) => actualizarCampo("telefono", e.target.value)} />
                </label>
                <label className="space-y-1 text-xs font-semibold text-gray-700 sm:col-span-2">Dirección de domicilio / principal
                  <textarea maxLength={300} className={clienteInputClass} rows={2} value={formData.direccion ?? ""} onChange={(e) => actualizarCampo("direccion", e.target.value)} />
                </label>
                <label className="space-y-1 text-xs font-semibold text-gray-700">Referido por
                  <input maxLength={150} className={clienteInputClass} value={formData.referidoPor ?? ""} onChange={(e) => actualizarCampo("referidoPor", e.target.value)} />
                </label>
                <label className="space-y-1 text-xs font-semibold text-gray-700">Contacto del referidor
                  <input maxLength={150} className={clienteInputClass} value={formData.contactoReferidor ?? ""} onChange={(e) => actualizarCampo("contactoReferidor", e.target.value)} />
                </label>
                <label className="space-y-1 text-xs font-semibold text-gray-700">Teléfono laboral
                  <input type="tel" maxLength={30} className={clienteInputClass} value={formData.telefonoLaboral ?? ""} onChange={(e) => actualizarCampo("telefonoLaboral", e.target.value)} />
                </label>
                <label className="space-y-1 text-xs font-semibold text-gray-700">Dirección de oficina (alternativa)
                  <input maxLength={300} className={clienteInputClass} value={formData.direccionOficina ?? ""} onChange={(e) => actualizarCampo("direccionOficina", e.target.value)} />
                </label>
              </div>
              {validationError && <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{validationError}</p>}
            </div>

            {/* 2. El botón de Guardar ahora está anclado y nunca se esconde */}
            <div className="shrink-0 p-4 border-t border-gray-100 bg-gray-50/50">
              <Button type="submit" variant="primary" loading={guardando} fullWidth>
                {guardando ? "Guardando..." : "Guardar Cambios"}
              </Button>
            </div>
          </form>
        </div>

        {/* ─── Panel Derecho: Historial y Danger Zone (lg:col-span-7) ── */}
        <div className="lg:col-span-7 flex flex-col gap-4 min-h-0">
          <section aria-labelledby="cliente-areas" className="rounded-xl border border-[var(--color-surface-border)] bg-[var(--color-surface-card)] p-4">
            <h2 id="cliente-areas" className="font-semibold">Áreas de sus expedientes</h2>
            <p className="text-sm text-[var(--color-text-muted)]">La materia se selecciona en cada expediente; un cliente puede tener asuntos en varias áreas.</p>
            <p>{Array.from(new Set(expedientes.map((e) => e.materia).filter(Boolean))).join(' · ') || 'Sin materias asociadas todavía.'}</p>
          </section>

          {/* Historial Legal (absorbe espacio, scroll interno) */}
          <div className="flex-1 flex flex-col min-h-0 bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-gray-100 bg-gray-50/50 flex items-center justify-between shrink-0">
              <h2 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-blue-600" />
                Historial de Expedientes
              </h2>
              {expedientes.length > 0 && (
                <span className="text-xs font-semibold text-gray-500 bg-gray-100 px-2.5 py-0.5 rounded-full">
                  {expedientes.length} {expedientes.length === 1 ? "caso" : "casos"}
                </span>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {expedientes.length === 0 ? (
                <div className="text-center py-8 border-2 border-dashed border-gray-200 rounded-xl bg-gray-50/50">
                  <FolderOpen className="w-8 h-8 text-gray-300 mx-auto mb-2" />
                  <h3 className="text-sm font-semibold text-gray-900 mb-1">Sin expedientes</h3>
                  <p className="text-xs text-gray-500">Este cliente no tiene expedientes asociados.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {expedientes.map((exp) => (
                    <div
                      key={exp.id}
                      className="p-3 border border-gray-100 bg-white rounded-xl hover:shadow-md hover:border-blue-100 transition-all group"
                    >
                      <div className="flex justify-between items-start mb-2">
                        <div className="min-w-0 flex-1 mr-3">
                          <span className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-1 block">
                            NUREJ: {exp.numeroCaso}
                          </span>
                          <h3 className="text-sm font-bold text-gray-900 group-hover:text-blue-600 transition-colors truncate" title={exp.titulo}>
                            {exp.titulo}
                          </h3>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider whitespace-nowrap shrink-0 ${getEstadoDesign(exp.estado)}`}
                        >
                          {exp.estado?.replace(/_/g, " ") || "Desconocido"}
                        </span>
                      </div>

                      <div className="flex justify-between items-center text-xs pt-3 border-t border-gray-50">
                        <p className="text-gray-500 font-medium">
                          Materia:{" "}
                          <span className="text-gray-900 bg-gray-100 px-2 py-0.5 rounded-md ml-1 font-semibold">
                            {exp.materia}
                          </span>
                        </p>
                        <Link
                          href={`/dashboard/casos/${exp.id}`}
                          className="text-xs font-bold text-blue-600 hover:text-blue-800 transition-colors flex items-center gap-1"
                        >
                          Revisar Expediente &rarr;
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Administración de Cuenta (Danger Zone) - Anclada al fondo (shrink-0) */}
          <div className="shrink-0 flex flex-col bg-red-50/30 border border-red-100 rounded-2xl shadow-sm p-4 space-y-3">
            <h2 className="text-sm font-bold text-gray-900 flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-gray-500" />
              Administración de Cuenta
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* Restablecer Contraseña */}
              <div className="bg-white border border-gray-200 rounded-xl p-3 flex flex-col justify-between">
                <div>
                  <h3 className="text-xs font-bold text-gray-900 flex items-center gap-1.5 mb-1">
                    <KeyRound className="w-3.5 h-3.5 text-blue-500" />
                    Contraseña
                  </h3>
                  <p className="text-[11px] text-gray-500 leading-tight mb-3">
                    {cliente.portalHabilitado ? 'El administrador puede enviar un enlace a la cuenta de portal vinculada.' : 'Este cliente no tiene una cuenta de portal vinculada.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleResetPassword}
                  disabled={enviandoLink || !cliente.portalHabilitado}
                  className="w-full py-1.5 text-xs font-bold text-blue-600 bg-blue-50 rounded-lg hover:bg-blue-100 transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5"
                >
                  {enviandoLink ? (
                    <>
                      <div className="w-3 h-3 rounded-full border-2 border-blue-300/40 border-t-blue-600 animate-spin" />
                      Enviando...
                    </>
                  ) : (
                    "Restablecer Contraseña"
                  )}
                </button>
              </div>

              {/* Eliminar Cliente */}
              <div className="bg-white border border-red-100 rounded-xl p-3 flex flex-col justify-between">
                <div>
                  <h3 className="text-xs font-bold text-red-600 flex items-center gap-1.5 mb-1">
                    <Trash2 className="w-3.5 h-3.5" />
                    Zona de Peligro
                  </h3>
                  <p className="text-[11px] text-gray-500 leading-tight mb-3">
                    Eliminar permanentemente este cliente.
                  </p>
                </div>
                {!confirmarEliminacion ? (
                  <button
                    type="button"
                    onClick={() => setConfirmarEliminacion(true)}
                    className="w-full py-1.5 text-xs font-bold text-red-600 bg-red-50 rounded-lg hover:bg-red-100 transition-colors flex items-center justify-center gap-1.5"
                  >
                    Eliminar Cliente
                  </button>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmarEliminacion(false)}
                      className="py-1.5 text-xs font-bold text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 transition-colors"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={handleDelete}
                      disabled={eliminando}
                      className="py-1.5 text-xs font-bold text-white bg-red-600 rounded-lg hover:bg-red-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5"
                    >
                      {eliminando ? (
                        <div className="w-3 h-3 rounded-full border-2 border-white/40 border-t-white animate-spin" />
                      ) : (
                        "Confirmar"
                      )}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}

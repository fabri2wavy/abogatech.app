"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import {
  ClipboardList,
  X,
  ShieldX,
  AlertTriangle,
  Plus,
  Pencil,
  Trash2,
  Eye,
} from "lucide-react";
import type { AuditoriaLog } from "@/domain/entities/AuditoriaLog";
import { traducirEntidadAuditoria } from "@/domain/validation/auditoria";
import { obtenerLogs } from "@/infrastructure/repositories/auditoriaRepository";
import { obtenerPerfilActual } from "@/infrastructure/repositories/usuarioRepository";
import { useModalDialog } from "@/components/ui/useModalDialog";
import { ToastContainer, useToasts } from "@/components/ui/Toast";

const CREAR_BADGE = {
  bg: "bg-emerald-50",
  text: "text-emerald-700",
  border: "border-emerald-200",
  icon: Plus,
};

const EDITAR_BADGE = {
  bg: "bg-blue-50",
  text: "text-blue-700",
  border: "border-blue-200",
  icon: Pencil,
};

const ELIMINAR_BADGE = {
  bg: "bg-red-50",
  text: "text-red-700",
  border: "border-red-200",
  icon: Trash2,
};

const ACCION_BADGE: Record<
  string,
  { bg: string; text: string; border: string; icon: React.ElementType }
> = {
  INSERT: CREAR_BADGE,
  CREAR: CREAR_BADGE,
  UPDATE: EDITAR_BADGE,
  EDITAR: EDITAR_BADGE,
  DELETE: ELIMINAR_BADGE,
  ELIMINAR: ELIMINAR_BADGE,
};

function getAccionBadge(accion: string) {
  const upper = accion.toUpperCase();
  return (
    ACCION_BADGE[upper] ?? {
      bg: "bg-slate-50",
      text: "text-slate-600",
      border: "border-slate-200",
      icon: Eye,
    }
  );
}

function ActionBadge({ accion }: { accion: string }) {
  const badge = getAccionBadge(accion);
  const Icon = badge.icon;

  return (
    <span
      className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${badge.bg} ${badge.text} ${badge.border}`}
    >
      <Icon className="w-3 h-3" />
      {accion}
    </span>
  );
}

function JsonDetailsModal({
  log,
  onClose,
}: {
  log: AuditoriaLog | null;
  onClose: () => void;
}) {
  const dialogRef = useModalDialog(!!log, onClose);
  if (!log) return null;

  const jsonFormateado = JSON.stringify(log.detalles, null, 2);
  const entidadLegible =
    log.entidad_legible ?? traducirEntidadAuditoria(log.entidad);
  const actorNombre =
    log.usuario_nombre ||
    (log.usuario_id ? `Usuario ${log.usuario_id.slice(0, 8)}` : "Sistema");
  const cambios = log.cambios ?? [];
  const esEdicion =
    log.accion.toUpperCase() === "EDITAR" ||
    log.accion.toUpperCase() === "UPDATE";

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 backdrop-blur-sm p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="auditoria-modal-titulo"
        tabIndex={-1}
        className="relative w-full max-w-2xl bg-white rounded-xl shadow-2xl max-h-[85vh] flex flex-col animate-fade-up focus:outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center shrink-0">
              <ClipboardList className="w-5 h-5 text-slate-600" />
            </div>
            <div className="min-w-0">
              <h2
                id="auditoria-modal-titulo"
                className="text-sm font-bold text-gray-900"
              >
                Detalles del Registro
              </h2>
              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                <ActionBadge accion={log.accion} />
                <span className="text-xs text-gray-500 truncate">
                  {entidadLegible}
                  {log.entidad_id ? ` · ${log.entidad_id.slice(0, 8)}...` : ""}
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors shrink-0"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Metadata */}
        <div className="px-6 pt-4 pb-3 grid grid-cols-1 sm:grid-cols-3 gap-3 border-b border-gray-100">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-widest text-gray-400 mb-0.5">
              Usuario
            </p>
            <p
              className="text-xs font-medium text-gray-800 truncate"
              title={log.usuario_id || "Sistema"}
            >
              {actorNombre}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-widest text-gray-400 mb-0.5">
              Módulo
            </p>
            <p className="text-xs text-gray-700 truncate" title={log.entidad}>
              {entidadLegible}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-widest text-gray-400 mb-0.5">
              Fecha
            </p>
            <p className="text-xs text-gray-700">
              {new Date(log.creado_en).toLocaleString("es-BO", {
                day: "numeric",
                month: "short",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </p>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-widest text-gray-400 mb-2">
              {esEdicion ? "Cambios realizados" : "Datos del registro"}
            </p>
            {cambios.length === 0 ? (
              <p className="text-xs text-gray-500 bg-slate-50 border border-slate-200 rounded-lg p-3">
                No se registraron diferencias en campos visibles.
              </p>
            ) : (
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-semibold uppercase tracking-wider text-gray-500">
                    <tr>
                      <th className="py-2 px-3 w-1/3">Campo</th>
                      {esEdicion ? (
                        <>
                          <th className="py-2 px-3 w-1/3">Antes</th>
                          <th className="py-2 px-3 w-1/3">Después</th>
                        </>
                      ) : (
                        <th className="py-2 px-3">Valor</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {cambios.map((cambio, idx) => (
                      <tr key={`${cambio.campo}-${idx}`} className="align-top">
                        <td className="py-2 px-3 font-medium text-gray-700">
                          {cambio.campo}
                        </td>
                        {esEdicion ? (
                          <>
                            <td className="py-2 px-3 text-gray-500 break-words">
                              {cambio.anterior ?? "—"}
                            </td>
                            <td className="py-2 px-3 text-gray-900 font-medium break-words">
                              {cambio.nuevo ?? "—"}
                            </td>
                          </>
                        ) : (
                          <td className="py-2 px-3 text-gray-800 break-words">
                            {cambio.nuevo ?? cambio.anterior ?? "—"}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <details className="pt-1">
            <summary className="text-xs font-medium text-gray-500 hover:text-gray-800 cursor-pointer select-none">
              Ver payload técnico (JSON)
            </summary>
            <pre className="mt-2 bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-700 font-mono leading-relaxed overflow-x-auto whitespace-pre-wrap select-all">
              {jsonFormateado === "{}"
                ? "Sin detalles adicionales."
                : jsonFormateado}
            </pre>
          </details>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function AuditSkeleton() {
  return (
    <>
      {Array.from({ length: 8 }).map((_, i) => (
        <tr key={i} className="border-b border-gray-100 last:border-0">
          <td className="py-1 px-2">
            <div className="skeleton h-4 w-28 rounded" />
          </td>
          <td className="py-1 px-2">
            <div className="skeleton h-5 w-16 rounded-full" />
          </td>
          <td className="py-1 px-2">
            <div className="skeleton h-4 w-24 rounded" />
          </td>
          <td className="py-1 px-2 hidden md:table-cell">
            <div className="skeleton h-4 w-20 rounded" />
          </td>
          <td className="py-1 px-2 hidden lg:table-cell">
            <div className="skeleton h-4 w-36 rounded" />
          </td>
          <td className="py-1 px-2 text-right">
            <div className="skeleton h-4 w-12 rounded ml-auto" />
          </td>
        </tr>
      ))}
    </>
  );
}

function AccesoDenegado() {
  const router = useRouter();

  return (
    <div className="flex flex-col items-center justify-center min-h-[400px] text-center">
      <div className="mx-auto w-20 h-20 bg-red-50 rounded-2xl flex items-center justify-center mb-5 border border-red-100">
        <ShieldX className="w-10 h-10 text-red-400" strokeWidth={1.2} />
      </div>
      <h2 className="text-lg font-bold text-gray-900 mb-1">
        Acceso Denegado
      </h2>
      <p className="text-sm text-gray-500 mb-6 max-w-sm leading-relaxed">
        Los registros de auditoría son exclusivos para administradores del
        sistema.
      </p>
      <button
        type="button"
        onClick={() => router.push("/dashboard")}
        className="px-5 py-2.5 text-sm font-semibold text-white bg-[var(--color-navy)] rounded-lg hover:bg-[var(--color-navy-light)] transition-colors"
      >
        Volver al Inicio
      </button>
    </div>
  );
}

export default function AuditoriaPage() {
  const [verificando, setVerificando] = useState(true);
  const [autorizado, setAutorizado] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [logs, setLogs] = useState<AuditoriaLog[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [logSeleccionado, setLogSeleccionado] = useState<AuditoriaLog | null>(
    null
  );

  const { toasts, removeToast } = useToasts();

  const cargarLogs = useCallback(async () => {
    setCargando(true);
    setError(null);

    const res = await obtenerLogs();

    if (res.error) {
      setError(res.error);
    } else {
      setLogs(res.data ?? []);
    }

    setCargando(false);
  }, []);

  useEffect(() => {
    let cancelado = false;

    async function init() {
      const perfil = await obtenerPerfilActual();
      if (cancelado) return;

      if (!perfil || perfil.rol !== "admin") {
        setAutorizado(false);
        setVerificando(false);
        return;
      }

      setAutorizado(true);
      setVerificando(false);
      await cargarLogs();
    }

    init();
    return () => {
      cancelado = true;
    };
  }, [cargarLogs]);

  if (verificando) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px]">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[var(--color-brand)]" />
        <p className="mt-4 text-[var(--color-text-muted)]">
          Verificando permisos...
        </p>
      </div>
    );
  }

  if (!autorizado) {
    return <AccesoDenegado />;
  }

  return (
    <div className="max-w-7xl mx-auto space-y-6 animate-in fade-in duration-500">
      {/* ── Header ────────────────────────────────────────────── */}
      <div className="flex flex-col sm:flex-row sm:justify-between sm:items-end gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900 tracking-tight flex items-center gap-3">
            <ClipboardList className="w-8 h-8 text-[var(--color-brand)]" />
            Auditoría del Sistema
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            Registro inmutable de todas las operaciones realizadas en el CRM.
          </p>
        </div>
        {!cargando && !error && (
          <span className="text-xs font-semibold text-gray-400 bg-gray-100 px-3 py-1.5 rounded-full shrink-0">
            {logs.length} registro{logs.length !== 1 ? "s" : ""}
          </span>
        )}
      </div>

      {/* ── Error ─────────────────────────────────────────────── */}
      {error && (
        <div role="alert" className="p-4 rounded-xl bg-red-50 border border-red-200 flex gap-3 text-red-800 text-sm font-medium">
          <AlertTriangle className="w-5 h-5 flex-shrink-0 mt-0.5" />
          {error}
        </div>
      )}

      {/* ── Tabla de Auditoría ────────────────────────────────── */}
      <div className="bg-white border border-gray-200 shadow-sm rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse whitespace-nowrap">
            <thead>
              <tr className="bg-gray-50/80 border-b border-gray-200">
                <th className="py-2 px-2 text-[10px] font-semibold text-gray-500 uppercase tracking-widest">
                  Fecha
                </th>
                <th className="py-2 px-2 text-[10px] font-semibold text-gray-500 uppercase tracking-widest">
                  Acción
                </th>
                <th className="py-2 px-2 text-[10px] font-semibold text-gray-500 uppercase tracking-widest">
                  Módulo
                </th>
                <th className="py-2 px-2 text-[10px] font-semibold text-gray-500 uppercase tracking-widest hidden md:table-cell">
                  Detalle
                </th>
                <th className="py-2 px-2 text-[10px] font-semibold text-gray-500 uppercase tracking-widest hidden lg:table-cell">
                  Usuario
                </th>
                <th className="py-2 px-2 text-[10px] font-semibold text-gray-500 uppercase tracking-widest text-right">
                  Inspección
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {cargando && <AuditSkeleton />}

              {!cargando && !error && logs.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-16 text-center">
                    <div className="mx-auto w-16 h-16 bg-gray-50 rounded-2xl flex items-center justify-center mb-4 border border-gray-100">
                      <ClipboardList
                        className="w-8 h-8 text-gray-300"
                        strokeWidth={1.2}
                      />
                    </div>
                    <p className="text-sm font-semibold text-gray-900 mb-1">
                      Sin registros de auditoría
                    </p>
                    <p className="text-xs text-gray-500">
                      Los eventos del sistema se registrarán aquí automáticamente.
                    </p>
                  </td>
                </tr>
              )}

              {!cargando &&
                logs.map((log) => (
                  <tr
                    key={log.id}
                    className="hover:bg-gray-50/50 transition-colors"
                  >
                    <td className="py-1.5 px-2">
                      <span className="text-xs text-gray-600">
                        {new Date(log.creado_en).toLocaleDateString("es-BO", {
                          day: "2-digit",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </td>
                    <td className="py-1.5 px-2">
                      <ActionBadge accion={log.accion} />
                    </td>
                    <td className="py-1.5 px-2">
                      <span className="text-xs font-semibold text-gray-700">
                        {log.entidad_legible ??
                          traducirEntidadAuditoria(log.entidad)}
                      </span>
                    </td>
                    <td className="py-1.5 px-2 hidden md:table-cell max-w-[260px]">
                      <span
                        className="block text-xs text-gray-600 truncate"
                        title={log.resumen ?? log.entidad_id}
                      >
                        {log.resumen ||
                          (log.entidad_id
                            ? `${log.entidad_id.slice(0, 8)}...`
                            : "—")}
                      </span>
                    </td>
                    <td className="py-1.5 px-2 hidden lg:table-cell max-w-[180px]">
                      <span
                        className="block text-xs text-gray-700 font-medium truncate"
                        title={log.usuario_id || "Sistema"}
                      >
                        {log.usuario_nombre ||
                          (log.usuario_id
                            ? `Usuario ${log.usuario_id.slice(0, 8)}`
                            : "Sistema")}
                      </span>
                    </td>
                    <td className="py-1.5 px-2 text-right">
                      <button
                        type="button"
                        onClick={() => setLogSeleccionado(log)}
                        className="inline-flex items-center gap-1 text-[10px] font-semibold text-gray-500
                                   hover:text-[var(--color-brand)] transition-colors px-2 py-1 rounded"
                      >
                        <Eye className="w-3 h-3" />
                        Ver
                      </button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── Modal de Detalle ──────────────────────────────────── */}
      <JsonDetailsModal
        log={logSeleccionado}
        onClose={() => setLogSeleccionado(null)}
      />

      <ToastContainer toasts={toasts} onRemove={removeToast} />
    </div>
  );
}

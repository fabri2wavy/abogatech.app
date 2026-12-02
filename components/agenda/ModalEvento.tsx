"use client";

import { useEffect, useState, useRef } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, Plus, Save, X } from "lucide-react";
import {
  EventoAgenda,
  EstadoEventoAgenda,
  TipoEventoAgenda,
} from "@/domain/entities/EventoAgenda";
import {
  validarRangoEvento,
  validarDetallesAgenda,
} from "@/domain/validation/agenda";
import { LIMITES_TEXTO } from "@/domain/validation/limitesTexto";
import {
  crearEvento,
  actualizarEvento,
} from "@/infrastructure/repositories/agendaRepository";
import {
  obtenerAbogados,
  obtenerPerfilActual,
} from "@/infrastructure/repositories/usuarioRepository";
import { obtenerExpedientes } from "@/infrastructure/repositories/expedienteRepository";
import { obtenerClientes } from "@/infrastructure/repositories/clienteRepository";
import { obtenerConfiguraciones } from "@/infrastructure/repositories/configuracionRepository";
import type { ConfiguracionGlobal } from "@/domain/entities/ConfiguracionGlobal";
import type { UsuarioPerfil } from "@/infrastructure/repositories/usuarioRepository";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { SelectField } from "@/components/ui/SelectField";
import { useModalDialog } from "@/components/ui/useModalDialog";

/* ══════════════════════════════════════════════════════════════
   Tipos públicos
   ══════════════════════════════════════════════════════════════ */

export interface ToastData {
  message: string;
  type: "success" | "error";
}

export interface ModalEventoProps {
  isOpen: boolean;
  onClose: () => void;
  modo: "crear" | "editar";
  datosIniciales?: Partial<EventoAgenda> & { id?: string };
  onGuardar: () => void;
  onToast: (toast: ToastData) => void;
  onSolicitarEliminar?: () => void;
}

/* ══════════════════════════════════════════════════════════════
   Helpers
   ══════════════════════════════════════════════════════════════ */

interface ExpedienteOption {
  id: string;
  numeroCaso: string;
  titulo: string;
}

/** Convierte ISO string a formato datetime-local (YYYY-MM-DDTHH:mm) */
function toDatetimeLocal(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/* ══════════════════════════════════════════════════════════════
   COMPONENTE: Modal unificado para Crear / Editar Evento
   ══════════════════════════════════════════════════════════════ */

export default function ModalEvento({
  isOpen,
  onClose,
  modo,
  datosIniciales,
  onGuardar,
  onToast,
  onSolicitarEliminar,
}: ModalEventoProps) {
  /* ── Estado del formulario ─────────────────────────────────── */
  const [titulo, setTitulo] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [tipoEvento, setTipoEvento] = useState<TipoEventoAgenda>("tarea");
  const [estado, setEstado] = useState<EstadoEventoAgenda>("pendiente");
  const [fechaInicio, setFechaInicio] = useState("");
  const [fechaFin, setFechaFin] = useState("");
  const [ubicacion, setUbicacion] = useState("");
  const [recordatorioMinutos, setRecordatorioMinutos] = useState("");
  const [clienteId, setClienteId] = useState("");
  const [expedienteId, setExpedienteId] = useState("");
  const [asignadoA, setAsignadoA] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [validationError, setValidationError] = useState("");

  /* ── Opciones para selects ─────────────────────────────────── */
  const [asignables, setAsignables] = useState<UsuarioPerfil[]>([]);
  const [expedientes, setExpedientes] = useState<ExpedienteOption[]>([]);
  const [clientes, setClientes] = useState<Array<{ id: string; nombreCompleto: string }>>([]);
  const [tiposEventoDB, setTiposEventoDB] = useState<ConfiguracionGlobal[]>([]);
  const [cargandoOpciones, setCargandoOpciones] = useState(true);

  /* ── Sincronizar formulario con datosIniciales ─────────────── */
  useEffect(() => {
    if (!isOpen) return;
    setValidationError("");

    if (modo === "editar" && datosIniciales) {
      setTitulo(datosIniciales.titulo ?? "");
      setDescripcion(datosIniciales.descripcion ?? "");
      setTipoEvento(datosIniciales.tipoEvento ?? "tarea");
      setEstado(datosIniciales.estado ?? "pendiente");
      setFechaInicio(
        datosIniciales.fechaInicio
          ? toDatetimeLocal(datosIniciales.fechaInicio)
          : ""
      );
      setFechaFin(
        datosIniciales.fechaFin
          ? toDatetimeLocal(datosIniciales.fechaFin)
          : ""
      );
      setUbicacion(datosIniciales.ubicacion ?? "");
      setRecordatorioMinutos(
        datosIniciales.recordatorioMinutos != null
          ? String(datosIniciales.recordatorioMinutos)
          : ""
      );
      setClienteId(datosIniciales.clienteId ?? "");
      setExpedienteId(datosIniciales.expedienteId ?? "");
      setAsignadoA(datosIniciales.asignadoA ?? "");
    } else if (modo === "crear") {
      setTitulo("");
      setDescripcion("");
      setTipoEvento("tarea");
      setEstado("pendiente");
      setUbicacion("");
      setRecordatorioMinutos("");
      setClienteId("");
      setExpedienteId("");
      setAsignadoA("");

      if (datosIniciales?.fechaInicio) {
        setFechaInicio(toDatetimeLocal(datosIniciales.fechaInicio));
        // Default: +1h de duración
        const finDate = new Date(datosIniciales.fechaInicio);
        finDate.setHours(finDate.getHours() + 1);
        setFechaFin(toDatetimeLocal(finDate.toISOString()));
      } else {
        setFechaInicio("");
        setFechaFin("");
      }
    }
  }, [isOpen, modo, datosIniciales]);

  /* ── Cargar opciones de selects al abrir ────────────────────── */
  useEffect(() => {
    if (!isOpen) return;

    let cancelado = false;

    async function cargarOpciones() {
      setCargandoOpciones(true);
      try {
        const [asignablesData, expedientesData, clientesData, resTiposEvento, perfilActual] =
          await Promise.all([
            obtenerAbogados(),
            obtenerExpedientes(),
            obtenerClientes(),
            obtenerConfiguraciones("tipo_evento"),
            obtenerPerfilActual(),
          ]);

        if (cancelado) return;

        setAsignables(asignablesData);
        if (resTiposEvento.data) setTiposEventoDB(resTiposEvento.data);
        setClientes(
          clientesData.map((c) => ({
            id: c.id,
            nombreCompleto: c.nombreCompleto,
          }))
        );
        setExpedientes(
          expedientesData.map(
            (e: { id: string; numeroCaso: string; titulo: string }) => ({
              id: e.id,
              numeroCaso: e.numeroCaso,
              titulo: e.titulo,
            })
          )
        );

        // Auto-seleccionar al usuario actual en modo crear si aún no hay uno elegido.
        // Esto garantiza que el admin pueda crear eventos para sí mismo
        // incluso cuando el sistema aún no tiene más miembros registrados.
        if (modo === "crear" && perfilActual) {
          setAsignadoA((actual) => actual || perfilActual.id);
        }
      } catch {
        if (!cancelado) {
          setValidationError("Error al cargar opciones del formulario. Cierra y vuelve a abrir el evento para reintentar.");
          onToast({
            message: "Error al cargar opciones del formulario.",
            type: "error",
          });
        }
      } finally {
        if (!cancelado) setCargandoOpciones(false);
      }
    }

    cargarOpciones();
    return () => {
      cancelado = true;
    };
  }, [isOpen, onToast, modo]);

  const envioEnCurso = useRef(false);
  const dialogRef = useModalDialog(isOpen, onClose, { disabled: guardando });

  /* ── Submit ────────────────────────────────────────────────── */
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (envioEnCurso.current) return;

    if (!titulo.trim() || !fechaInicio || !fechaFin || !asignadoA) {
      setValidationError("Completa el título, inicio, finalización y asignación.");
      return;
    }

    const rangeError = validarRangoEvento(fechaInicio, fechaFin);
    if (rangeError) {
      setValidationError(rangeError);
      return;
    }

    const parsedReminder =
      recordatorioMinutos.trim() === "" ? null : Number(recordatorioMinutos);
    const detailsError = validarDetallesAgenda(ubicacion, parsedReminder);
    if (detailsError) {
      setValidationError(detailsError);
      return;
    }
    setValidationError("");

    envioEnCurso.current = true;
    setGuardando(true);

    try {
      if (modo === "crear") {
        await crearEvento({
          titulo: titulo.trim(),
          descripcion: descripcion.trim() || null,
          tipoEvento,
          estado,
          fechaInicio: new Date(fechaInicio).toISOString(),
          fechaFin: new Date(fechaFin).toISOString(),
          ubicacion: ubicacion.trim() || null,
          recordatorioMinutos: parsedReminder,
          clienteId: clienteId || null,
          expedienteId: expedienteId || null,
          asignadoA,
        });
        onToast({
          message: "Evento guardado en la agenda.",
          type: "success",
        });
      } else {
        await actualizarEvento(datosIniciales!.id!, {
          titulo: titulo.trim(),
          descripcion: descripcion.trim() || null,
          tipoEvento,
          estado,
          fechaInicio: new Date(fechaInicio).toISOString(),
          fechaFin: new Date(fechaFin).toISOString(),
          ubicacion: ubicacion.trim() || null,
          recordatorioMinutos: parsedReminder,
          clienteId: clienteId || null,
          expedienteId: expedienteId || null,
          asignadoA,
        });
        onToast({
          message: "Evento actualizado correctamente.",
          type: "success",
        });
      }

      onGuardar();
      onClose();
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : "Error inesperado al guardar el evento.");
      onToast({
        message:
          err instanceof Error
            ? err.message
            : "Error inesperado al guardar el evento.",
        type: "error",
      });
    } finally {
      envioEnCurso.current = false;
      setGuardando(false);
    }
  }

  if (!isOpen) return null;

  const esEdicion = modo === "editar";

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 sm:p-6"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-evento-titulo"
        tabIndex={-1}
        className="relative w-full max-w-2xl bg-white rounded-xl shadow-2xl max-h-[90vh] overflow-y-auto animate-fade-up focus:outline-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ── Header ──────────────────────────────────────────── */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
          <div className="flex items-center gap-3">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                esEdicion ? "bg-amber-50" : "bg-blue-50"
              }`}
            >
              <CalendarDays
                className={`w-5 h-5 ${
                  esEdicion ? "text-amber-600" : "text-blue-600"
                }`}
              />
            </div>
            <div>
              <h2 id="modal-evento-titulo" className="text-base font-bold text-gray-900">
                {esEdicion ? "Editar Evento" : "Nuevo Evento"}
              </h2>
              <p className="text-xs text-gray-400">
                {esEdicion
                  ? "Modifica los datos del evento seleccionado"
                  : "Programa una actividad en la agenda legal"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={guardando}
            className="w-8 h-8 flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors"
            aria-label="Cerrar modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* ── Formulario ──────────────────────────────────────── */}
        <form onSubmit={handleSubmit} noValidate className="px-6 py-5 space-y-1">
          {validationError && <div role="alert" className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">{validationError}</div>}
          <FormField
            label="Título del evento"
            id={`${modo}-evento-titulo`}
            variant="light"
            placeholder="Ej: Audiencia inicial – Caso García"
            value={titulo}
            maxLength={200}
            onChange={(e) => setTitulo(e.target.value)}
            required
          />

          <FormField
            label="Descripción (opcional)"
            id={`${modo}-evento-descripcion`}
            as="textarea"
            variant="light"
            placeholder="Detalles relevantes del evento..."
            value={descripcion}
            maxLength={5000}
            onChange={(e) => setDescripcion(e.target.value)}
            rows={3}
          />

          <div className="grid grid-cols-2 gap-4">
            <SelectField
              label="Tipo de evento"
              id={`${modo}-evento-tipo`}
              variant="light"
              options={[
                { value: "audiencia", label: "Audiencia" },
                { value: "reunion", label: "Reunión" },
                { value: "vencimiento", label: "Vencimiento" },
                { value: "tarea", label: "Tarea" },
                ...tiposEventoDB
                  .filter(
                    (t) =>
                      !["audiencia", "reunion", "vencimiento", "tarea"].includes(
                        t.valor.toLowerCase()
                      )
                  )
                  .map((t) => ({ value: t.valor, label: t.valor })),
              ]}
              value={tipoEvento}
              onChange={(e) =>
                setTipoEvento(e.target.value as TipoEventoAgenda)
              }
            />

            <SelectField
              label="Asignado a"
              id={`${modo}-evento-asignado`}
              variant="light"
              placeholder={cargandoOpciones ? "Cargando..." : "Seleccionar"}
              options={asignables.map((m) => ({
                value: m.id,
                label: m.nombre_completo,
              }))}
              value={asignadoA}
              onChange={(e) => setAsignadoA(e.target.value)}
              disabled={cargandoOpciones}
              required
            />
          </div>

          {esEdicion && (
            <SelectField
              label="Estado del evento"
              id="evento-estado"
              variant="light"
              options={[
                { value: "pendiente", label: "Pendiente" },
                { value: "completado", label: "Completado" },
                { value: "cancelado", label: "Cancelado" },
              ]}
              value={estado}
              onChange={(e) => setEstado(e.target.value as EstadoEventoAgenda)}
            />
          )}

          <div className="grid grid-cols-2 gap-4">
            <FormField
              label="Fecha y hora inicio (hora local)"
              id={`${modo}-evento-fecha-inicio`}
              type="datetime-local"
              variant="light"
              value={fechaInicio}
              onChange={(e) => { setFechaInicio(e.target.value); setValidationError(""); }}
              required
            />
            <FormField
              label="Fecha y hora fin (hora local)"
              id={`${modo}-evento-fecha-fin`}
              type="datetime-local"
              variant="light"
              value={fechaFin}
              onChange={(e) => { setFechaFin(e.target.value); setValidationError(""); }}
              min={fechaInicio || undefined}
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField
              label="Sala / Ubicación (opcional)"
              id={`${modo}-evento-ubicacion`}
              variant="light"
              type="text"
              placeholder="Ej: Sala 2, Juzgado 4to Civil o Meet"
              maxLength={LIMITES_TEXTO.agenda_events.ubicacion}
              value={ubicacion}
              onChange={(e) => setUbicacion(e.target.value)}
            />

            <SelectField
              label="Recordatorio"
              id={`${modo}-evento-recordatorio`}
              variant="light"
              placeholder="Sin recordatorio"
              options={[
                { value: "15", label: "15 minutos antes" },
                { value: "30", label: "30 minutos antes" },
                { value: "60", label: "1 hora antes" },
                { value: "1440", label: "1 día antes" },
              ]}
              value={recordatorioMinutos}
              onChange={(e) => setRecordatorioMinutos(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <SelectField
              label="Cliente vinculado (opcional)"
              id={`${modo}-evento-cliente`}
              variant="light"
              placeholder={cargandoOpciones ? "Cargando..." : "Ninguno"}
              options={clientes.map((c) => ({
                value: c.id,
                label: c.nombreCompleto,
              }))}
              value={clienteId}
              onChange={(e) => setClienteId(e.target.value)}
              disabled={cargandoOpciones}
            />

            <SelectField
              label="Expediente vinculado (opcional)"
              id={`${modo}-evento-expediente`}
              variant="light"
              placeholder={cargandoOpciones ? "Cargando..." : "Ninguno"}
              options={expedientes.map((exp) => ({
                value: exp.id,
                label: `${exp.numeroCaso} — ${exp.titulo}`,
              }))}
              value={expedienteId}
              onChange={(e) => setExpedienteId(e.target.value)}
              disabled={cargandoOpciones}
            />
          </div>

          {/* ── Acciones ──────────────────────────────────────── */}
          <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-gray-100 mt-2">
            {esEdicion && onSolicitarEliminar && (
              <Button variant="ghost" type="button" onClick={onSolicitarEliminar} disabled={guardando} className="mr-auto text-red-700 hover:bg-red-50">
                Eliminar evento
              </Button>
            )}
            <Button
              variant="ghost"
              type="button"
              onClick={onClose}
              disabled={guardando}
            >
              Cancelar
            </Button>
            <Button variant="primary" type="submit" loading={guardando}>
              {esEdicion ? (
                <>
                  <Save className="w-4 h-4 mr-1.5" />
                  Guardar Cambios
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4 mr-1.5" />
                  Crear Evento
                </>
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}

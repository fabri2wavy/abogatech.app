"use client";

import { useState } from "react";
import { useModalDialog } from '@/components/ui/useModalDialog';
import { createPortal } from "react-dom";
import { X, CalendarDays, CheckCircle2 } from "lucide-react";
import type { InformeAvance } from "@/domain/entities/InformeAvance";

interface CrearInformeModalProps {
  expedienteId: string;
  creadoPor: string;
  onClose: () => void;
  onSave: (payload: Omit<InformeAvance, "id" | "createdAt">) => Promise<void>;
}

const inp =
  "w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-gray-50/50 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/20 transition-all duration-150";

interface OpcionMes {
  value: string;
  label: string;
}

function generarMesesRecientes(cantidad: number): OpcionMes[] {
  const meses: OpcionMes[] = [];
  const ahora = new Date();
  for (let i = 0; i < cantidad; i++) {
    const d = new Date(ahora.getFullYear(), ahora.getMonth() - i, 1);
    const label = d.toLocaleDateString("es-BO", { month: "long", year: "numeric" });
    const value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    meses.push({
      value,
      label: label.charAt(0).toUpperCase() + label.slice(1),
    });
  }
  return meses;
}

export default function CrearInformeModal({
  expedienteId,
  creadoPor,
  onClose,
  onSave,
}: CrearInformeModalProps) {
  const [mesAnio, setMesAnio] = useState("");
  const [resumenProceso, setResumenProceso] = useState("");
  const [estadoActual, setEstadoActual] = useState("");
  const [medidasPrecautorias, setMedidasPrecautorias] = useState("");
  const [comentario, setComentario] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const dialogRef = useModalDialog(true, onClose, { disabled: isSubmitting, lockScroll: true });

  const mesesDisponibles = generarMesesRecientes(12);


  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mesAnio.trim()) { setError('Selecciona el mes del informe.'); return; }

    setIsSubmitting(true);
    setError('');
    try { await onSave({
      expedienteId,
      mesAnio,
      resumenProceso: resumenProceso.trim() || undefined,
      estadoActual: estadoActual.trim() || undefined,
      medidasPrecautorias: medidasPrecautorias.trim() || undefined,
      comentario: comentario.trim() || undefined,
      creadoPor,
    }); } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar el informe.'); }
    finally { setIsSubmitting(false); }
  };

  // Evitar error de hidratación si el document aún no existe
  if (typeof document === "undefined") return null;

  // 2. Usar createPortal para enviar el modal por encima de toda la app (z-[9999])
  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 sm:p-6">
      <div
        ref={dialogRef} role="dialog" aria-modal="true" aria-label="Nuevo informe de avance" tabIndex={-1}
        className="relative w-full max-w-2xl bg-white rounded-2xl shadow-2xl flex flex-col max-h-[92vh] border border-slate-200 animate-in fade-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ── Header Fijo ── */}
        <div className="flex items-center justify-between px-8 py-5 border-b border-slate-100 flex-shrink-0">
          <h3 className="text-xl font-bold text-slate-900 flex items-center gap-3">
            <span className="flex items-center justify-center w-9 h-9 rounded-xl bg-blue-50 text-blue-600">
              <CalendarDays className="w-5 h-5" />
            </span>
            Nuevo Informe de Avance
          </h3>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Cerrar informe de avance"
            className="w-9 h-9 rounded-full flex items-center justify-center text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* ── Form con Body Scrolleable + Footer Fijo ── */}
        <form id="informe-form" noValidate onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
        <div className="flex-1 overflow-y-auto px-8 py-6">
          <div className="space-y-4">
            {error && <p role="alert">{error}</p>}
            {/* Mes / Año */}
            <div>
              <label htmlFor="qa-crearinformemodal-1" className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wide">
                Período (Mes / Año) <span className="text-rose-500">*</span>
              </label>
              <select id="qa-crearinformemodal-1"
                value={mesAnio}
                onChange={(e) => setMesAnio(e.target.value)}
                className={`${inp} appearance-none cursor-pointer font-medium`}
                required
                disabled={isSubmitting}
              >
                <option value="">Seleccione el período...</option>
                {mesesDisponibles.map((m) => (
                  <option key={m.value} value={m.value}>{m.label}</option>
                ))}
              </select>
            </div>

            {/* Grid de 2 columnas para el resto de textareas */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label htmlFor="qa-crearinformemodal-2" className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wide">
                  Resumen del Proceso
                </label>
                <textarea id="qa-crearinformemodal-2"
                  value={resumenProceso}
                  onChange={(e) => setResumenProceso(e.target.value)}
                  rows={2}
                  placeholder="Describa brevemente los avances del proceso..."
                  className={`${inp} resize-none`}
                  disabled={isSubmitting}
                />
              </div>

              <div className="md:col-span-2">
                <label htmlFor="qa-crearinformemodal-3" className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wide">
                  Estado Actual
                </label>
                <textarea id="qa-crearinformemodal-3"
                  value={estadoActual}
                  onChange={(e) => setEstadoActual(e.target.value)}
                  rows={2}
                  placeholder="Situación procesal actual del caso..."
                  className={`${inp} resize-none`}
                  disabled={isSubmitting}
                />
              </div>

              <div>
                <label htmlFor="qa-crearinformemodal-4" className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wide">
                  Medidas Precautorias
                </label>
                <textarea id="qa-crearinformemodal-4"
                  value={medidasPrecautorias}
                  onChange={(e) => setMedidasPrecautorias(e.target.value)}
                  rows={2}
                  placeholder="Medidas cautelares vigentes..."
                  className={`${inp} resize-none`}
                  disabled={isSubmitting}
                />
              </div>

              <div>
                <label htmlFor="qa-crearinformemodal-5" className="block text-xs font-bold text-slate-700 mb-1.5 uppercase tracking-wide">
                  Comentario Adicional
                </label>
                <textarea id="qa-crearinformemodal-5"
                  value={comentario}
                  onChange={(e) => setComentario(e.target.value)}
                  rows={2}
                  placeholder="Notas internas u observaciones..."
                  className={`${inp} resize-none`}
                  disabled={isSubmitting}
                />
              </div>
            </div>
          </div>
        </div>

        {/* ── Footer Fijo ── */}
        <div className="flex items-center justify-end gap-3 px-8 py-5 border-t border-slate-100 bg-slate-50/60 rounded-b-2xl flex-shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="px-5 py-2.5 text-sm font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={isSubmitting || !mesAnio.trim()}
            className="inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm font-bold text-white bg-blue-600 rounded-xl shadow-md hover:bg-blue-700 hover:shadow-lg transition-all disabled:opacity-60 min-w-[180px]"
          >
            {isSubmitting ? (
              <>
                <div className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                Guardando...
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" strokeWidth={2.5} />
                Guardar Informe
              </>
            )}
          </button>
        </div>
        </form>
      </div>
    </div>,
    document.body
  );
}

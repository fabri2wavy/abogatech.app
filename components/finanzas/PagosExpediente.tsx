"use client";

import { useState, useRef } from "react";
import { createPortal } from "react-dom";
import { Banknote, Ban, X, AlertTriangle, CheckCircle } from "lucide-react";
import type {
  CuotaPago,
  MetodoPago,
  MonedaHonorario,
  PagoRegistrado,
} from "@/domain/entities/Finanzas";
import {
  validarRegistroPago,
  validarMotivoAnulacion,
} from "@/domain/validation/finanzas";
import {
  registrarPagoCuota,
  anularPago,
} from "@/infrastructure/repositories/finanzasRepository";
import { useModalDialog } from "@/components/ui/useModalDialog";

const METODO_LABELS: Record<MetodoPago, string> = {
  transferencia: "Transferencia bancaria",
  efectivo: "Efectivo",
  deposito: "Depósito bancario",
  tarjeta: "Tarjeta",
  cheque: "Cheque",
  otro: "Otro",
};

function formatearMoneda(monto: number, moneda: MonedaHonorario): string {
  const prefijo = moneda === "USD" ? "$" : "Bs.";
  return `${prefijo} ${monto.toLocaleString("es-BO", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatearFecha(iso: string): string {
  return new Date(iso).toLocaleDateString("es-BO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function fechaHoyLaPaz(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/La_Paz",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function HistorialPagosPanel({
  pagos,
  moneda,
  onAnular,
}: {
  pagos: PagoRegistrado[];
  moneda: MonedaHonorario;
  onAnular: (pago: PagoRegistrado) => void;
}) {
  return (
    <div
      className="rounded-xl border border-[var(--color-surface-border)] bg-[var(--color-surface-card)]
                 shadow-[var(--shadow-sm)] overflow-hidden animate-fade-up"
      style={{ animationDelay: "225ms" }}
    >
      <div className="px-5 py-4 border-b border-[var(--color-surface-border)] flex items-center justify-between">
        <div>
          <h3 className="text-sm font-bold text-[var(--color-text-primary)] flex items-center gap-2">
            <Banknote className="w-4 h-4 text-[var(--color-brand-primary)]" />
            Historial de Pagos
            <span className="text-xs font-normal text-[var(--color-text-muted)]">
              ({pagos.length} registro{pagos.length !== 1 ? "s" : ""})
            </span>
          </h3>
          <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
            Registro contable inmutable: los pagos no se eliminan ni editan; solo pueden anularse con motivo de auditoría.
          </p>
        </div>
      </div>

      {pagos.length === 0 ? (
        <div className="py-10 text-center">
          <p className="text-sm text-[var(--color-text-muted)]">
            No hay pagos registrados para este expediente.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-[var(--color-surface-hover)] border-b border-[var(--color-surface-border)]">
                <th className="py-3 px-5 text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wider">
                  Fecha
                </th>
                <th className="py-3 px-5 text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wider">
                  Cuota
                </th>
                <th className="py-3 px-5 text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wider hidden sm:table-cell">
                  Método / Ref.
                </th>
                <th className="py-3 px-5 text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wider hidden md:table-cell">
                  Registrado por
                </th>
                <th className="py-3 px-5 text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wider text-right">
                  Monto
                </th>
                <th className="py-3 px-5 text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wider">
                  Estado
                </th>
                <th className="py-3 px-5 text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wider text-right">
                  Acción
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-surface-border)]">
              {pagos.map((pago) => {
                const estaAnulado = pago.estado === "anulado";
                return (
                  <tr
                    key={pago.id}
                    className={`hover:bg-[var(--color-surface-hover)] transition-colors ${
                      estaAnulado ? "opacity-70" : ""
                    }`}
                  >
                    <td className="py-3.5 px-5 text-sm text-[var(--color-text-secondary)] whitespace-nowrap">
                      {formatearFecha(pago.fechaPago)}
                    </td>
                    <td className="py-3.5 px-5">
                      <span
                        className="text-sm font-medium text-[var(--color-text-primary)] truncate block max-w-[180px]"
                        title={pago.cuotaDescripcion ?? "Sin cuota asignada"}
                      >
                        {pago.cuotaDescripcion ?? "Pago general"}
                      </span>
                    </td>
                    <td className="py-3.5 px-5 hidden sm:table-cell">
                      <div className="text-sm text-[var(--color-text-primary)]">
                        {METODO_LABELS[pago.metodo] ?? pago.metodo}
                      </div>
                      {pago.referencia && (
                        <div
                          className="text-xs text-[var(--color-text-muted)] truncate max-w-[160px]"
                          title={pago.referencia}
                        >
                          Ref: {pago.referencia}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-5 hidden md:table-cell">
                      <span
                        className="text-sm text-[var(--color-text-secondary)] truncate block max-w-[160px]"
                        title={pago.registradoPorNombre}
                      >
                        {pago.registradoPorNombre || "—"}
                      </span>
                    </td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      <span
                        className={`text-sm font-semibold ${
                          estaAnulado
                            ? "line-through text-[var(--color-text-muted)]"
                            : "text-[var(--color-text-primary)]"
                        }`}
                      >
                        {formatearMoneda(pago.monto, moneda)}
                      </span>
                    </td>
                    <td className="py-3.5 px-5 whitespace-nowrap">
                      {estaAnulado ? (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-100 text-rose-700">
                          Anulado
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700">
                          Registrado
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      {!estaAnulado ? (
                        <button
                          type="button"
                          onClick={() => onAnular(pago)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md
                                     text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200
                                     transition-colors cursor-pointer"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          Anular
                        </button>
                      ) : (
                        <span className="text-xs text-[var(--color-text-muted)]">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function ModalRegistrarPago({
  expedienteId,
  cuota,
  moneda,
  onClose,
  onSuccess,
}: {
  expedienteId: string;
  cuota: CuotaPago;
  moneda: MonedaHonorario;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const saldoPendiente =
    cuota.saldoPendiente ?? Math.max(0, cuota.monto - (cuota.montoPagado ?? 0));

  const [monto, setMonto] = useState(saldoPendiente.toFixed(2));
  const [metodo, setMetodo] = useState<MetodoPago>("transferencia");
  const [fechaPago, setFechaPago] = useState(fechaHoyLaPaz());
  const [referencia, setReferencia] = useState("");
  const [observaciones, setObservaciones] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const submittingRef = useRef(false);
  const dialogRef = useModalDialog(true, onClose, { disabled: isSaving });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setFormError("");

    const montoNum = Number(monto);
    const errorMsg = validarRegistroPago(montoNum, saldoPendiente, metodo, fechaPago);
    if (errorMsg) {
      setFormError(errorMsg);
      return;
    }

    submittingRef.current = true;
    setIsSaving(true);
    try {
      const res = await registrarPagoCuota({
        expedienteId,
        cuotaId: cuota.id,
        monto: montoNum,
        metodo,
        fechaPago,
        referencia: referencia.trim() || null,
        observaciones: observaciones.trim() || null,
      });
      if (res.error) {
        setFormError(res.error);
        return;
      }
      onSuccess();
      onClose();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "No se pudo registrar el pago.",
      );
    } finally {
      submittingRef.current = false;
      setIsSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSaving) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-registrar-pago-titulo"
        className="w-full max-w-md rounded-2xl bg-[var(--color-surface-card)] border border-[var(--color-surface-border)] shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--color-surface-border)]">
          <div>
            <h2
              id="modal-registrar-pago-titulo"
              className="text-base font-bold text-[var(--color-text-primary)] flex items-center gap-2"
            >
              <CheckCircle className="w-4 h-4 text-emerald-600" />
              Registrar Pago de Cuota
            </h2>
            <p className="text-xs text-[var(--color-text-muted)] mt-0.5 truncate max-w-[300px]">
              {cuota.descripcion} — Saldo: {formatearMoneda(saldoPendiente, moneda)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Cerrar modal"
            className="p-1.5 rounded-lg text-[var(--color-text-muted)] hover:bg-[var(--color-surface-hover)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-6 space-y-4">
          {formError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
            >
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="pago-monto"
                className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1.5"
              >
                Monto ({moneda}) *
              </label>
              <input
                id="pago-monto"
                type="number"
                step="0.01"
                min="0.01"
                max={saldoPendiente}
                value={monto}
                onChange={(e) => setMonto(e.target.value)}
                className="w-full rounded-lg border border-[var(--color-surface-border)] bg-[var(--color-surface-card)] px-3 py-2 text-sm text-[var(--color-text-primary)]"
                required
              />
            </div>

            <div>
              <label
                htmlFor="pago-fecha"
                className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1.5"
              >
                Fecha de pago *
              </label>
              <input
                id="pago-fecha"
                type="date"
                value={fechaPago}
                onChange={(e) => setFechaPago(e.target.value)}
                className="w-full rounded-lg border border-[var(--color-surface-border)] bg-[var(--color-surface-card)] px-3 py-2 text-sm text-[var(--color-text-primary)]"
                required
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="pago-metodo"
              className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1.5"
            >
              Método de pago *
            </label>
            <select
              id="pago-metodo"
              value={metodo}
              onChange={(e) => setMetodo(e.target.value as MetodoPago)}
              className="w-full rounded-lg border border-[var(--color-surface-border)] bg-[var(--color-surface-card)] px-3 py-2 text-sm text-[var(--color-text-primary)]"
            >
              <option value="transferencia">Transferencia bancaria</option>
              <option value="efectivo">Efectivo</option>
              <option value="deposito">Depósito bancario</option>
              <option value="tarjeta">Tarjeta</option>
              <option value="cheque">Cheque</option>
              <option value="otro">Otro</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="pago-referencia"
              className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1.5"
            >
              N° de comprobante / referencia (opcional)
            </label>
            <input
              id="pago-referencia"
              type="text"
              maxLength={120}
              placeholder="Ej: TRF-2026-00412"
              value={referencia}
              onChange={(e) => setReferencia(e.target.value)}
              className="w-full rounded-lg border border-[var(--color-surface-border)] bg-[var(--color-surface-card)] px-3 py-2 text-sm text-[var(--color-text-primary)]"
            />
          </div>

          <div>
            <label
              htmlFor="pago-observaciones"
              className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1.5"
            >
              Observaciones (opcional)
            </label>
            <textarea
              id="pago-observaciones"
              rows={2}
              maxLength={500}
              placeholder="Notas adicionales sobre el cobro..."
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
              className="w-full rounded-lg border border-[var(--color-surface-border)] bg-[var(--color-surface-card)] px-3 py-2 text-sm text-[var(--color-text-primary)] resize-none"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2 border-t border-[var(--color-surface-border)]">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-[var(--color-surface-border)] text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-2 text-sm font-semibold rounded-lg bg-[var(--color-brand-primary)] text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {isSaving ? "Registrando..." : "Confirmar Pago"}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}

export function ModalAnularPago({
  pago,
  moneda,
  onClose,
  onSuccess,
}: {
  pago: PagoRegistrado;
  moneda: MonedaHonorario;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [motivo, setMotivo] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const submittingRef = useRef(false);
  const dialogRef = useModalDialog(true, onClose, { disabled: isSaving });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setFormError("");

    const errorMsg = validarMotivoAnulacion(motivo);
    if (errorMsg) {
      setFormError(errorMsg);
      return;
    }

    submittingRef.current = true;
    setIsSaving(true);
    try {
      const res = await anularPago(pago.id, motivo);
      if (res.error) {
        setFormError(res.error);
        return;
      }
      onSuccess();
      onClose();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "No se pudo anular el pago.",
      );
    } finally {
      submittingRef.current = false;
      setIsSaving(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSaving) onClose();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-anular-pago-titulo"
        className="w-full max-w-md rounded-2xl bg-[var(--color-surface-card)] border border-[var(--color-surface-border)] shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--color-surface-border)]">
          <h2
            id="modal-anular-pago-titulo"
            className="text-base font-bold text-rose-700 flex items-center gap-2"
          >
            <AlertTriangle className="w-4 h-4" />
            Anular Pago (Auditoría Inmutable)
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Cerrar modal"
            className="p-1.5 rounded-lg text-[var(--color-text-muted)] hover:bg-[var(--color-surface-hover)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="p-6 space-y-4">
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            Estás por anular el pago de{" "}
            <strong>{formatearMoneda(pago.monto, moneda)}</strong>{" "}
            ({pago.cuotaDescripcion ?? "Sin cuota"}). El registro permanecerá en el
            historial con estado <strong>Anulado</strong> y el saldo de la cuota volverá a quedar pendiente.
          </div>

          {formError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
            >
              {formError}
            </div>
          )}

          <div>
            <label
              htmlFor="anular-motivo"
              className="block text-xs font-semibold text-[var(--color-text-secondary)] mb-1.5"
            >
              Motivo de anulación *
            </label>
            <textarea
              id="anular-motivo"
              rows={3}
              maxLength={500}
              placeholder="Ej: Error de digitación en monto o transferencia rechazada por el banco."
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              className="w-full rounded-lg border border-[var(--color-surface-border)] bg-[var(--color-surface-card)] px-3 py-2 text-sm text-[var(--color-text-primary)] resize-none"
              required
            />
          </div>

          <div className="flex justify-end gap-3 pt-2 border-t border-[var(--color-surface-border)]">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-[var(--color-surface-border)] text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-hover)] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-2 text-sm font-semibold rounded-lg bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
            >
              {isSaving ? "Anulando..." : "Confirmar Anulación"}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}

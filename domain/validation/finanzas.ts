import type { CreateCuotaDTO, MetodoPago } from "../entities/Finanzas";

export const METODOS_PAGO: readonly MetodoPago[] = [
  "efectivo",
  "transferencia",
  "deposito",
  "tarjeta",
  "cheque",
  "otro",
];

export function validarCuotasIniciales(cuotas: CreateCuotaDTO[]) {
  if (!Array.isArray(cuotas) || cuotas.length === 0 || cuotas.some((cuota) =>
    !cuota || cuota.estado !== "pendiente" || cuota.fechaPago != null
  )) {
    throw new Error("Las cuotas nuevas deben estar pendientes. Registra los pagos mediante el flujo financiero autorizado.");
  }
}

export function validarRegistroPago(
  monto: number,
  saldoPendiente: number,
  metodo: MetodoPago,
  fechaPago: string,
): string | null {
  if (!Number.isFinite(monto) || monto <= 0) {
    return "El monto del pago debe ser mayor a cero.";
  }
  const montoRedondeado = Math.round(monto * 100) / 100;
  const saldoRedondeado = Math.round(saldoPendiente * 100) / 100;
  if (montoRedondeado > saldoRedondeado) {
    return "El monto supera el saldo pendiente de la cuota.";
  }
  if (!METODOS_PAGO.includes(metodo)) {
    return "Selecciona un método de pago válido.";
  }
  if (!fechaPago || !Number.isFinite(Date.parse(fechaPago))) {
    return "Ingresa una fecha de pago válida.";
  }
  return null;
}

export function validarMotivoAnulacion(motivo: string): string | null {
  const limpio = motivo.trim();
  if (limpio.length < 5) {
    return "Ingresa un motivo de anulación de al menos 5 caracteres.";
  }
  if (limpio.length > 500) {
    return "El motivo de anulación no puede superar los 500 caracteres.";
  }
  return null;
}

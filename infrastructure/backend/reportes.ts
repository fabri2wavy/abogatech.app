import type { Rows } from '@/domain/types/database';
import type { InformePeriodo } from '@/domain/entities/Reportes';
import { dentroDelPeriodo, type FiltroReporte } from '@/domain/validation/reportes';
import { paidByInstallment, todayBO } from './finance';
import { fullName } from './context';

export interface DatosReporte {
  contratos: Rows['fee_agreements'][];
  cuotas: Rows['fee_installments'][];
  pagos: Rows['payments'][];
  imputaciones: Rows['payment_allocations'][];
  casos: Rows['cases'][];
  miembros: Rows['firm_memberships'][];
  asignaciones: Rows['case_members'][];
  perfiles: Map<string, Rows['profiles']>;
}

export function calcularInformePeriodo(d: DatosReporte, filtro: FiltroReporte, ahora = new Date()): InformePeriodo {
  const contratos = d.contratos.filter((c) => c.moneda === filtro.moneda && c.estado !== 'cancelado');
  const idsContratos = new Set(contratos.map((c) => c.id));
  const pagado = paidByInstallment(d.pagos.filter((p) => p.moneda === filtro.moneda), d.imputaciones);
  const casos = d.casos.filter((c) => !c.archivado && dentroDelPeriodo(c.created_at, filtro));
  const activos = new Set(casos.filter((c) => c.estado !== 'cerrado').map((c) => c.id));
  const materias = new Map<string, number>();
  for (const caso of casos) materias.set(caso.materia ?? 'Sin materia', (materias.get(caso.materia ?? 'Sin materia') ?? 0) + 1);
  return {
    filtro, generadoEn: ahora.toISOString(),
    kpis: {
      totalFacturado: contratos.filter((c) => dentroDelPeriodo(c.fecha_inicio, filtro)).reduce((s, c) => s + Number(c.monto_total), 0),
      totalCobrado: d.pagos.filter((p) => p.estado === 'registrado' && p.moneda === filtro.moneda && dentroDelPeriodo(p.fecha_pago, filtro)).reduce((s, p) => s + Number(p.monto), 0),
      totalEnMora: d.cuotas.filter((c) => idsContratos.has(c.agreement_id) && c.estado !== 'cancelado' && c.fecha_vencimiento && c.fecha_vencimiento < todayBO(ahora) && dentroDelPeriodo(c.fecha_vencimiento, filtro)).reduce((s, c) => s + Math.max(0, Number(c.monto) - (pagado.get(c.id) ?? 0)), 0),
    },
    cargaLaboral: d.miembros.filter((m) => m.status === 'activo' && ['admin', 'abogado', 'asociado_senior'].includes(m.role)).map((m) => ({
      abogado: fullName(d.perfiles.get(m.user_id)),
      casosActivos: new Set(d.asignaciones.filter((a) => a.activo && a.membership_id === m.id && activos.has(a.case_id)).map((a) => a.case_id)).size,
    })),
    distribucionCasos: [...materias].map(([materia, cantidad]) => ({ materia, cantidad })),
  };
}

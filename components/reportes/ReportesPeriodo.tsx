'use client';

import { useState } from 'react';
import { obtenerInformePeriodo } from '@/infrastructure/repositories/reportesRepository';
import { exportarReporteExcel, imprimirReporte } from '@/infrastructure/services/exportarReporte';
import { filtroReporteSchema, type FiltroReporte } from '@/domain/validation/reportes';
import type { InformePeriodo } from '@/domain/entities/Reportes';
import { FormField } from '@/components/ui/FormField';
import { SelectField } from '@/components/ui/SelectField';
import { Button } from '@/components/ui/Button';
import ReportesView from './ReportesView';

export default function ReportesPeriodo({ filtroInicial }: { filtroInicial: FiltroReporte }) {
  const [filtro, setFiltro] = useState(filtroInicial);
  const [informe, setInforme] = useState<InformePeriodo | null>(null);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);
  async function consultar(event: React.FormEvent) {
    event.preventDefault(); setError('');
    const validacion = filtroReporteSchema.safeParse(filtro);
    if (!validacion.success) { setError(validacion.error.issues[0].message); return; }
    setCargando(true); setInforme(null);
    try {
      const resultado = await obtenerInformePeriodo(validacion.data);
      if (!resultado.data) throw new Error(resultado.error ?? 'No se pudo obtener el reporte.');
      setInforme(resultado.data);
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo obtener el reporte.'); }
    finally { setCargando(false); }
  }
  async function exportar(tipo: 'excel' | 'pdf') {
    if (!informe) return;
    try { if (tipo === 'excel') await exportarReporteExcel(informe); else imprimirReporte(informe); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo exportar el reporte.'); }
  }
  return <section className="space-y-4 p-6">
    <form onSubmit={consultar} noValidate className="flex flex-wrap items-end gap-4">
      <FormField label="Desde" id="reporte-desde" type="date" value={filtro.desde} onChange={(e) => setFiltro({ ...filtro, desde: e.target.value })} variant="light" disabled={cargando} />
      <FormField label="Hasta" id="reporte-hasta" type="date" value={filtro.hasta} onChange={(e) => setFiltro({ ...filtro, hasta: e.target.value })} variant="light" disabled={cargando} />
      <SelectField label="Moneda" id="reporte-moneda" options={[{ value: 'BOB', label: 'Bolivianos' }, { value: 'USD', label: 'Dólares' }]} value={filtro.moneda} onChange={(e) => setFiltro({ ...filtro, moneda: e.target.value as FiltroReporte['moneda'] })} variant="light" disabled={cargando} />
      <Button type="submit" loading={cargando}>Consultar período</Button>
    </form>
    {error && <p role="alert">{error}</p>}
    {cargando && <p role="status">Calculando reporte…</p>}
    {!informe && !cargando && !error && <p>Selecciona un período y pulsa Consultar período.</p>}
    {informe && <>
      <p role="status">Resultados del {informe.filtro.desde} al {informe.filtro.hasta} · {informe.filtro.moneda}</p>
      <p className="text-sm text-[var(--color-text-muted)]">Contratos por fecha de inicio y cobros por fecha de pago. La mora es el saldo actual de cuotas con vencimiento en el período. Los gráficos corresponden a casos creados en ese período, en su estado actual.</p>
      <div className="flex flex-wrap gap-3"><Button variant="secondary" onClick={() => void exportar('excel')}>Descargar Excel</Button><Button variant="secondary" onClick={() => void exportar('pdf')}>Imprimir o guardar PDF</Button></div>
      <ReportesView kpis={informe.kpis} cargaLaboral={informe.cargaLaboral} distribucionCasos={informe.distribucionCasos} moneda={informe.filtro.moneda} />
    </>}
  </section>;
}

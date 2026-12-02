import ReportesPeriodo from '@/components/reportes/ReportesPeriodo';
import { todayBO } from '@/infrastructure/backend/finance';

export default function ReportesPage() {
  const hoy = todayBO();
  return <div className="space-y-4">
    <div className="px-6 pt-6">
      <h1 className="text-2xl font-bold text-[var(--color-text-primary)]">Reportes</h1>
      <p className="text-sm text-[var(--color-text-muted)]">Consulta y exporta la actividad de tu firma por período.</p>
    </div>
    <ReportesPeriodo filtroInicial={{ desde: `${hoy.slice(0, 7)}-01`, hasta: hoy, moneda: 'BOB' }} />
  </div>;
}

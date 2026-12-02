import type { InformePeriodo } from '@/domain/entities/Reportes';

function filasReporte(informe: InformePeriodo): (string | number)[][] {
  return [
    ['ABOGATECH', 'Reporte del período'],
    ['Desde', informe.filtro.desde], ['Hasta', informe.filtro.hasta], ['Moneda', informe.filtro.moneda],
    ['Generado', informe.generadoEn],
    ['Contratos iniciados en el período', informe.kpis.totalFacturado],
    ['Cobros registrados en el período', informe.kpis.totalCobrado],
    ['Saldo actual de cuotas vencidas en el período', informe.kpis.totalEnMora],
    ['Carga actual de casos creados en el período', 'Casos activos'],
    ...informe.cargaLaboral.map((a) => [a.abogado, a.casosActivos]),
    ['Materia de casos creados en el período', 'Cantidad'],
    ...informe.distribucionCasos.map((m) => [m.materia, m.cantidad]),
  ];
}

export async function exportarReporteExcel(informe: InformePeriodo) {
  const XLSX = await import('xlsx');
  const libro = XLSX.utils.book_new();
  // aoa_to_sheet stores user strings as text, never as spreadsheet formulas.
  const hoja = XLSX.utils.aoa_to_sheet(filasReporte(informe));
  hoja['!cols'] = [{ wch: 62 }, { wch: 32 }];
  XLSX.utils.book_append_sheet(libro, hoja, 'Reporte');
  XLSX.writeFile(libro, `ABOGATECH-${informe.filtro.desde}-${informe.filtro.hasta}.xlsx`);
}

export function imprimirReporte(informe: InformePeriodo) {
  const ventana = window.open('', '_blank');
  if (!ventana) throw new Error('Permite abrir la ventana de impresión para guardar el PDF.');
  ventana.opener = null;
  ventana.document.title = `ABOGATECH ${informe.filtro.desde} a ${informe.filtro.hasta}`;
  const titulo = ventana.document.createElement('h1');
  titulo.textContent = 'ABOGATECH Informe del período';
  ventana.document.body.append(titulo);
  const tabla = ventana.document.createElement('table');
  tabla.style.width = '100%';
  for (const fila of filasReporte(informe).slice(1)) {
    const tr = tabla.insertRow();
    for (const valor of fila) { const td = tr.insertCell(); td.textContent = String(valor); td.style.padding = '8px'; }
  }
  ventana.document.body.append(tabla);
  ventana.document.body.style.fontFamily = 'Arial, sans-serif';
  ventana.focus();
  ventana.print();
}

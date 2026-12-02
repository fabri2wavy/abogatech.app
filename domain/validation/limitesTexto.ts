/** Límites compartidos por repositorios y la migración de protección SQL. */
export const LIMITES_TEXTO = {
  profiles: { nombres: 120, apellido_paterno: 120, apellido_materno: 120, telefono: 30 },
  firm_member_details: { cargo: 120, especialidad: 150, estado_laboral: 30 },
  clients: { nombres: 120, apellido_paterno: 120, apellido_materno: 120, nombre_empresa: 200, representante_legal: 150, ci: 21, expedido: 40, email: 254, telefono: 30, telefono_laboral: 30, direccion: 300, direccion_oficina: 300, nacionalidad: 100, estado_civil: 40, profesion: 120, referido_por: 150, contacto_referidor: 150, etapa_comercial: 30 },
  agenda_events: { titulo: 200, descripcion: 5000, ubicacion: 200 },
  cases: { numero_caso: 80, titulo: 300, descripcion: 20000, materia: 120, juzgado: 200, parte_contraria: 200, informe_despacho: 20000, informe_cliente: 20000, rol_cliente: 120, tipo_proceso: 150, nurej: 80, numero_fiscalia: 80, numero_felcc: 80, juez_actual: 150, secretario_actuario: 150, fiscal_actual: 150, investigador_asignado: 150, etapa_procesal: 150 },
  case_reports: { resumen_proceso: 20000, estado_actual: 20000, medidas_precautorias: 20000, comentario: 20000 },
  document_templates: { nombre: 160, descripcion: 300, tipo: 80, contenido: 50000 },
  firm_settings: { categoria: 120, valor: 120 },
  case_expenses: { concepto: 200, observaciones: 1000, comprobante_path: 1024 },
} as const;

export function validarLongitudes(tabla: string, input: object): void {
  const limits = (LIMITES_TEXTO as Record<string, Readonly<Record<string, number>>>)[tabla];
  if (!limits) return;
  const values = input as Record<string, unknown>;
  for (const [field, maximum] of Object.entries(limits)) {
    const value = values[field];
    if (value === null || value === undefined) continue;
    if (typeof value !== 'string') throw new Error(`El campo ${field} debe ser texto.`);
    if (Array.from(value).length > maximum) throw new Error(`El campo ${field} admite hasta ${maximum} caracteres.`);
  }
}

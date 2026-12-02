export interface AuditoriaCambioCampo {
  campo: string;
  anterior: string | null;
  nuevo: string | null;
}

export interface AuditoriaLog {
  id: string;
  usuario_id: string;
  usuario_nombre?: string;
  accion: string;
  entidad: string;
  entidad_legible?: string;
  resumen?: string;
  cambios?: AuditoriaCambioCampo[];
  entidad_id: string;
  detalles: Record<string, unknown>;
  creado_en: string;
}

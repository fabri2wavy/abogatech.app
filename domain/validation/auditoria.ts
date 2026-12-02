import type { AuditoriaCambioCampo } from "../entities/AuditoriaLog";

const ENTIDADES_AUDITORIA: Record<string, string> = {
  cases: "Expediente",
  clients: "Cliente",
  agenda_events: "Evento de Agenda",
  fee_agreements: "Contrato de Honorarios",
  fee_installments: "Cuota de Honorarios",
  payments: "Pago",
  payment_allocations: "Imputación de Pago",
  payment_distributions: "Distribución de Pago",
  case_expenses: "Gasto del Caso",
  case_members: "Miembro del Caso",
  case_notes: "Bitácora del Caso",
  case_reports: "Informe del Caso",
  documents: "Documento",
  document_templates: "Plantilla de Documento",
  firm_memberships: "Miembro del Despacho",
  firm_member_details: "Perfil Profesional",
  firm_invitations: "Invitación",
  firm_settings: "Configuración",
  compensation_schemes: "Esquema de Distribución",
  compensation_rules: "Regla de Distribución",
};

const CAMPOS_AUDITORIA: Record<string, string> = {
  titulo: "Título",
  numero_caso: "N.º de caso",
  estado: "Estado",
  status: "Estado",
  materia: "Materia",
  juzgado: "Juzgado",
  parte_contraria: "Parte contraria",
  etapa_procesal: "Etapa procesal",
  tipo_proceso: "Tipo de proceso",
  rol_cliente: "Rol del cliente",
  cuantia: "Cuantía",
  nurej: "NUREJ",
  numero_fiscalia: "N.º Fiscalía",
  numero_felcc: "N.º FELCC",
  juez_actual: "Juez actual",
  secretario_actuario: "Secretario / Actuario",
  fiscal_actual: "Fiscal actual",
  investigador_asignado: "Investigador asignado",
  informe_despacho: "Informe interno",
  informe_cliente: "Informe para cliente",
  archivado: "Archivado",
  archivado_at: "Fecha de archivo",
  nombres: "Nombres",
  apellido_paterno: "Apellido paterno",
  apellido_materno: "Apellido materno",
  nombre_empresa: "Empresa",
  representante_legal: "Representante legal",
  ci: "CI",
  expedido: "Expedido",
  nacionalidad: "Nacionalidad",
  fecha_nacimiento: "Fecha de nacimiento",
  estado_civil: "Estado civil",
  profesion: "Profesión",
  direccion: "Dirección",
  direccion_oficina: "Dirección de oficina",
  email: "Correo electrónico",
  telefono: "Teléfono",
  telefono_laboral: "Teléfono laboral",
  referido_por: "Referido por",
  contacto_referidor: "Contacto de referencia",
  tipo: "Tipo",
  etapa_comercial: "Etapa comercial",
  fecha_inicio: "Fecha de inicio",
  fecha_fin: "Fecha de fin",
  descripcion: "Descripción",
  monto: "Monto",
  monto_total: "Monto total",
  moneda: "Moneda",
  porcentaje_fondo: "Porcentaje fondo (%)",
  porcentaje: "Porcentaje (%)",
  valor: "Valor",
  concepto: "Concepto",
  fecha: "Fecha",
  fecha_pago: "Fecha de pago",
  fecha_vencimiento: "Fecha de vencimiento",
  hito_vencimiento: "Hito de vencimiento",
  tipo_vencimiento: "Tipo de vencimiento",
  numero: "Número",
  metodo: "Método",
  referencia: "Referencia",
  reembolsable: "Reembolsable",
  observaciones: "Observaciones",
  anulado_at: "Fecha de anulación",
  motivo_anulacion: "Motivo de anulación",
  nombre_archivo: "Nombre de archivo",
  visible_cliente: "Visible para cliente",
  nombre: "Nombre",
  contenido: "Contenido",
  role: "Rol",
  cargo: "Cargo",
  especialidad: "Especialidad",
  estado_laboral: "Estado laboral",
  categoria: "Categoría",
  ubicacion: "Sala / Ubicación",
  recordatorio_minutos: "Recordatorio (min)",
  client_id: "Cliente vinculado",
  case_id: "Expediente vinculado",
  assigned_membership_id: "Responsable asignado",
};

const CAMPOS_TECNICOS = new Set([
  "id",
  "firm_id",
  "created_at",
  "updated_at",
  "creado_por",
  "registrado_por",
  "subido_por",
  "archivado_por",
  "anulado_por",
  "asignado_por",
  "aprobado_por",
  "storage_path",
]);

function capitalizarFrase(texto: string): string {
  const limpio = texto.replace(/_/g, " ").trim();
  return limpio ? limpio.charAt(0).toUpperCase() + limpio.slice(1) : "";
}

export function traducirEntidadAuditoria(entidad: string): string {
  return ENTIDADES_AUDITORIA[entidad] ?? capitalizarFrase(entidad);
}

export function etiquetaCampoAuditoria(campo: string): string {
  return CAMPOS_AUDITORIA[campo] ?? capitalizarFrase(campo);
}

export function formatearValorAuditoria(valor: unknown): string | null {
  if (valor === null || valor === undefined || valor === "") return null;
  if (typeof valor === "boolean") return valor ? "Sí" : "No";
  if (typeof valor === "number") return Number.isFinite(valor) ? String(valor) : null;
  if (typeof valor === "string") {
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(valor)) {
      const parsed = new Date(valor);
      if (!Number.isNaN(parsed.getTime())) {
        return parsed.toLocaleString("es-BO", {
          day: "2-digit",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        });
      }
    }
    return valor;
  }
  return JSON.stringify(valor);
}

function sonIguales(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || a === undefined || b === undefined) {
    return a === b;
  }
  return JSON.stringify(a) === JSON.stringify(b);
}

export function extraerCambiosAuditoria(
  accion: string,
  anteriores: Record<string, unknown> | null | undefined,
  nuevos: Record<string, unknown> | null | undefined,
): AuditoriaCambioCampo[] {
  const before = anteriores ?? {};
  const after = nuevos ?? {};
  const normalizada = accion.toUpperCase();
  const keys = Array.from(
    new Set([...Object.keys(before), ...Object.keys(after)]),
  ).filter((k) => !CAMPOS_TECNICOS.has(k));

  if (normalizada === "CREAR" || normalizada === "INSERT") {
    return keys
      .map((k) => ({
        campo: etiquetaCampoAuditoria(k),
        anterior: null,
        nuevo: formatearValorAuditoria(after[k]),
      }))
      .filter((c) => c.nuevo !== null);
  }

  if (normalizada === "ELIMINAR" || normalizada === "DELETE") {
    return keys
      .map((k) => ({
        campo: etiquetaCampoAuditoria(k),
        anterior: formatearValorAuditoria(before[k]),
        nuevo: null,
      }))
      .filter((c) => c.anterior !== null);
  }

  return keys
    .filter((k) => !sonIguales(before[k], after[k]))
    .map((k) => ({
      campo: etiquetaCampoAuditoria(k),
      anterior: formatearValorAuditoria(before[k]),
      nuevo: formatearValorAuditoria(after[k]),
    }));
}

function descriptorRegistro(
  datos: Record<string, unknown> | null | undefined,
): string {
  if (!datos) return "";
  const numero = typeof datos.numero_caso === "string" ? datos.numero_caso.trim() : "";
  const titulo = typeof datos.titulo === "string" ? datos.titulo.trim() : "";
  if (numero && titulo) return `${numero} — ${titulo}`;
  if (titulo) return titulo;

  const empresa =
    typeof datos.nombre_empresa === "string" ? datos.nombre_empresa.trim() : "";
  if (empresa) return empresa;

  const persona = [datos.nombres, datos.apellido_paterno]
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .map((v) => v.trim())
    .join(" ");
  if (persona) return persona;

  for (const key of ["concepto", "nombre_archivo", "nombre", "email", "categoria"]) {
    const val = datos[key];
    if (typeof val === "string" && val.trim()) return val.trim();
  }

  if (typeof datos.monto === "number" || typeof datos.monto_total === "number") {
    const monto = (datos.monto ?? datos.monto_total) as number;
    const moneda = typeof datos.moneda === "string" ? `${datos.moneda} ` : "";
    return `${moneda}${monto.toLocaleString("es-BO")}`;
  }

  return "";
}

export function resumirAuditoria(
  accion: string,
  anteriores: Record<string, unknown> | null | undefined,
  nuevos: Record<string, unknown> | null | undefined,
  cambios: AuditoriaCambioCampo[],
): string {
  const sujeto = descriptorRegistro(nuevos ?? anteriores);
  const normalizada = accion.toUpperCase();

  if (normalizada === "EDITAR" || normalizada === "UPDATE") {
    if (!cambios.length) return sujeto || "Sin cambios visibles";
    const nombres = cambios.slice(0, 2).map((c) => c.campo).join(", ");
    const sufijo = cambios.length > 2 ? ` (+${cambios.length - 2})` : "";
    const etiquetaCambio = `${nombres}${sufijo}`;
    return sujeto ? `${sujeto} · ${etiquetaCambio}` : etiquetaCambio;
  }

  if (sujeto) return sujeto;
  if (cambios.length > 0) {
    return cambios
      .slice(0, 2)
      .map((c) => `${c.campo}: ${c.nuevo ?? c.anterior ?? "—"}`)
      .join(" · ");
  }
  return "Registro del sistema";
}

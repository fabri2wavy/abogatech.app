import { z } from "zod";

const phonePattern = /^[+0-9().\-\s]{7,30}$/;
// Número de C.I. y complemento opcional; la extensión se captura en expedido.
const ciPattern = /^\d{1,15}(?:-[A-Z0-9]{1,5})?$/;

const optionalPhone = z.string().trim().optional().or(z.literal(""))
  .refine((value) => !value || (phonePattern.test(value) && value.replace(/\D/g, "").length >= 7), {
    message: "Ingresa un teléfono válido (al menos 7 dígitos).",
  });

const optionalCi = z.string().trim().toUpperCase().optional().or(z.literal("")).refine(
  (value) => !value || (ciPattern.test(value) && /[1-9]/.test(value.split('-')[0])),
  { message: "Ingresa el número de C.I. boliviana; si tiene complemento, sepáralo con guion (ej. 1234567-1A). La extensión va en Expedido." },
);

export const clienteInputSchema = z.object({
  tipoCliente: z.enum(["persona", "empresa"]),
  etapaComercial: z.enum(["potencial", "activo", "inactivo"]),
  nombres: z.string().trim().max(120, "Los nombres no pueden superar 120 caracteres.").optional(),
  apellidoPaterno: z.string().trim().max(120, "El apellido paterno no puede superar 120 caracteres.").optional(),
  apellidoMaterno: z.string().trim().max(120, "El apellido materno no puede superar 120 caracteres.").optional(),
  nombreEmpresa: z.string().trim().max(200, "La razón social no puede superar 200 caracteres.").optional(),
  representanteLegal: z.string().trim().max(150, "El representante legal no puede superar 150 caracteres.").optional(),
  email: z.string().trim().max(254, "El correo no puede superar 254 caracteres.").email("Ingresa un correo válido.").optional().or(z.literal("")),
  telefono: z.string().trim().min(1, "El teléfono es obligatorio.").max(30, "El teléfono no puede superar 30 caracteres.").refine(
    (value) => phonePattern.test(value) && value.replace(/\D/g, "").length >= 7,
    { message: "Ingresa un teléfono válido (al menos 7 dígitos)." },
  ),
  direccion: z.string().trim().max(300, "La dirección no puede superar 300 caracteres.").optional(),
  ci: optionalCi,
  expedido: z.string().trim().max(40, "El campo expedido no puede superar 40 caracteres.").optional(),
  estadoCivil: z.string().trim().max(40, "El estado civil no puede superar 40 caracteres.").optional(),
  profesion: z.string().trim().max(120, "La profesión no puede superar 120 caracteres.").optional(),
  nacionalidad: z.string().trim().max(100, "La nacionalidad no puede superar 100 caracteres.").optional(),
  fechaNacimiento: z.iso.date("Ingresa una fecha de nacimiento válida.").optional().or(z.literal("")),
  referidoPor: z.string().trim().max(150, "El campo referido por no puede superar 150 caracteres.").optional(),
  contactoReferidor: z.string().trim().max(150, "El contacto del referidor no puede superar 150 caracteres.").optional(),
  telefonoLaboral: optionalPhone,
  direccionOficina: z.string().trim().max(300, "La dirección de oficina no puede superar 300 caracteres.").optional(),
}).superRefine((data, ctx) => {
  if (data.tipoCliente === "persona") {
    if (!data.nombres) ctx.addIssue({ code: "custom", message: "Los nombres son obligatorios.", path: ["nombres"] });
    if (!data.apellidoPaterno) ctx.addIssue({ code: "custom", message: "El apellido paterno es obligatorio.", path: ["apellidoPaterno"] });
  } else {
    if (!data.nombreEmpresa) ctx.addIssue({ code: "custom", message: "La razón social es obligatoria.", path: ["nombreEmpresa"] });
    if (!data.representanteLegal) ctx.addIssue({ code: "custom", message: "El representante legal es obligatorio.", path: ["representanteLegal"] });
  }
  if (data.etapaComercial === "activo") {
    if (!data.email) ctx.addIssue({ code: "custom", message: "El correo es obligatorio para clientes activos.", path: ["email"] });
  }
  if (data.etapaComercial === "activo" || (data.tipoCliente === "empresa" && data.etapaComercial === "potencial")) {
    if (!data.direccion) ctx.addIssue({ code: "custom", message: "La dirección es obligatoria para clientes activos.", path: ["direccion"] });
    if (data.tipoCliente === "persona" && !data.ci) ctx.addIssue({ code: "custom", message: "La identificación es obligatoria para personas activas.", path: ["ci"] });
  }
});

export type ClienteInput = z.infer<typeof clienteInputSchema>;

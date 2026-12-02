import { z } from 'zod';

const nombre = z.string().trim().min(1, 'Completa los nombres y el apellido paterno.').max(120, 'El nombre o apellido no puede superar 120 caracteres.');
const telefono = z.string().trim().max(30, 'El teléfono no puede superar 30 caracteres.').refine(
  value => !value || (/^[+0-9().\-\s]+$/.test(value) && value.replace(/\D/g, '').length >= 7),
  'Ingresa un teléfono válido con al menos siete dígitos.',
);
export const perfilInputSchema = z.object({
  nombres: nombre,
  apellidoPaterno: nombre,
  apellidoMaterno: z.string().trim().max(120, 'El apellido no puede superar 120 caracteres.'),
  telefono,
}).strict();

export const miembroInputSchema = perfilInputSchema.extend({
  telefono: telefono.nullable(),
  rol: z.enum(['admin', 'asociado_senior', 'abogado', 'finanzas']),
  cargo: z.string().trim().min(1, 'El cargo es obligatorio.').max(120, 'El cargo no puede superar 120 caracteres.'),
  especialidad: z.string().trim().max(150, 'La especialidad no puede superar 150 caracteres.').nullable(),
  estadoLaboral: z.enum(['activo', 'inactivo', 'vacaciones']),
}).partial().strip().refine(value => Object.keys(value).length > 0, 'No hay cambios para guardar.');

export const invitacionInputSchema = z.object({
  email: z.string().trim().toLowerCase().max(254, 'El correo no puede superar 254 caracteres.').email('Ingresa un correo válido.'),
  rol: z.enum(['admin', 'asociado_senior', 'abogado', 'finanzas']),
}).strict();

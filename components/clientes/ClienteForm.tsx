"use client";

import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { User, Building2, CheckCircle2, UserPlus, AlertTriangle, ChevronDown, ChevronUp } from "lucide-react";
import css from "@/app/dashboard/clientes/page.module.css";
import { clienteInputSchema } from "@/domain/validation/cliente";
import type { ClienteInput } from "@/domain/validation/cliente";

const DEPARTAMENTOS = [
  { value: "LP", label: "La Paz" },
  { value: "SCZ", label: "Santa Cruz" },
  { value: "CBBA", label: "Cochabamba" },
  { value: "OR", label: "Oruro" },
  { value: "PT", label: "Potosí" },
  { value: "TJ", label: "Tarija" },
  { value: "CH", label: "Chuquisaca" },
  { value: "BE", label: "Beni" },
  { value: "PD", label: "Pando" },
];

const ESTADOS_CIVILES = [
  { value: "Soltero/a", label: "Soltero/a" },
  { value: "Casado/a", label: "Casado/a" },
  { value: "Divorciado/a", label: "Divorciado/a" },
  { value: "Viudo/a", label: "Viudo/a" },
];

export type ClienteFormValues = ClienteInput;

/* ── Props ───────────────────────────────────────────────────── */
export interface ClienteFormProps {
  defaultValues?: Partial<ClienteFormValues>;
  onSubmit: (values: ClienteFormValues) => Promise<void>;
  onCancel: () => void;
  isSubmitting?: boolean;
}

/* ── Primitive helpers ───────────────────────────────────────── */
function Label({ children, req, htmlFor, id }: { children: React.ReactNode; req?: boolean; htmlFor?: string; id?: string }) {
  return (
    <label id={id} htmlFor={htmlFor} className="text-base font-semibold text-gray-900 block mb-1.5">
      {children}{req && <span className="text-rose-500 ml-0.5">*</span>}
    </label>
  );
}

function FErr({ msg, id }: { msg?: string; id?: string }) {
  if (!msg) return null;
  return (
    <p id={id} className={css.fieldError + " flex items-center gap-1"}>
      <AlertTriangle className="w-3 h-3 flex-shrink-0" />{msg}
    </p>
  );
}

const inp = "w-full text-base lg:text-lg px-4 py-3 rounded-xl border border-gray-300 shadow-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500 outline-none transition-all bg-gray-50/50 placeholder:text-gray-400 disabled:bg-gray-100 disabled:text-gray-500";
const sel = "w-full text-base lg:text-lg px-4 py-3 rounded-xl border border-gray-300 shadow-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-500 outline-none transition-all bg-gray-50/50 appearance-none cursor-pointer disabled:bg-gray-100 disabled:text-gray-500";

/* ── Component ───────────────────────────────────────────────── */
export function ClienteForm({ defaultValues, onSubmit, onCancel, isSubmitting }: ClienteFormProps) {
  const [mostrarExtra, setMostrarExtra] = useState(false);
  const { register, handleSubmit, watch, setValue, formState: { errors } } = useForm<ClienteFormValues>({
    resolver: zodResolver(clienteInputSchema),
    mode: "onChange",
    defaultValues: {
      tipoCliente: "persona",
      etapaComercial: "potencial",
      nacionalidad: "Boliviana",
      ...defaultValues,
    },
  });

  const tipoCliente = watch("tipoCliente");
  const etapaComercial = watch("etapaComercial");

  const isPersona = tipoCliente === 'persona';
  const isEmpresa = tipoCliente === 'empresa';
  const isActivo = etapaComercial === 'activo';
  const isPotencial = etapaComercial === 'potencial';

  useEffect(() => {
    if (!isPersona) {
      setValue("nombres", "");
      setValue("apellidoPaterno", "");
      setValue("apellidoMaterno", "");
    }
    if (!isEmpresa) {
      setValue("nombreEmpresa", "");
      setValue("representanteLegal", "");
    }
    if (!isActivo) {
      setValue("email", "");
      setValue("referidoPor", "");
      setValue("contactoReferidor", "");
      setValue("telefonoLaboral", "");
      setValue("direccionOficina", "");
    }
    if (!(isActivo || (isEmpresa && isPotencial))) {
      setValue("direccion", "");
    }
    if (!isPotencial) {
    }
    if (!(isPersona && isActivo)) {
      setValue("ci", "");
      setValue("expedido", "");
      setValue("fechaNacimiento", "");
      setValue("nacionalidad", "");
      setValue("estadoCivil", "");
      setValue("profesion", "");
    }
  }, [isPersona, isEmpresa, isActivo, isPotencial, setValue]);

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-6">

      {/* ── SELECCIÓN DE TIPO Y ETAPA ── */}
      <div className={css.stepGrid}>
        <div className="space-y-2 md:col-span-2" role="radiogroup" aria-labelledby="cliente-tipo-label">
          <Label id="cliente-tipo-label" req>Tipo de Cliente</Label>
          <div className={css.radioCardGroup}>
            <label className={`${css.radioCard} ${isPersona ? css.selected : ''}`}>
              <input
                type="radio"
                value="persona"
                {...register("tipoCliente")}
                className={css.radioCardInput}
              />
              <div className={css.radioCardIcon}>
                <User className="w-5 h-5" />
              </div>
              <span className={css.radioCardLabel}>Persona Natural</span>
              <span className={css.radioCardHint}>Cliente individual, persona física</span>
            </label>
            <label className={`${css.radioCard} ${isEmpresa ? css.selected : ''}`}>
              <input
                type="radio"
                value="empresa"
                {...register("tipoCliente")}
                className={css.radioCardInput}
              />
              <div className={css.radioCardIcon}>
                <Building2 className="w-5 h-5" />
              </div>
              <span className={css.radioCardLabel}>Empresa / Persona Jurídica</span>
              <span className={css.radioCardHint}>Sociedad, fundación o entidad legal</span>
            </label>
          </div>
        </div>

        <div className="space-y-2 md:col-span-2">
          <Label id="cliente-etapa-label" req>Etapa Comercial</Label>
          <div className={css.etapaPillGroup} role="radiogroup" aria-labelledby="cliente-etapa-label">
            <button
              type="button"
              role="radio"
              aria-checked={isActivo}
              className={`${css.etapaPill} ${isActivo ? css.activoPill : ''}`}
              onClick={() => setValue('etapaComercial', 'activo', { shouldValidate: true })}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Cliente Activo
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={isPotencial}
              className={`${css.etapaPill} ${isPotencial ? css.potencialPill : ''}`}
              onClick={() => setValue('etapaComercial', 'potencial', { shouldValidate: true })}
            >
              <UserPlus className="w-3.5 h-3.5" />
              Cliente Potencial
            </button>
          </div>
        </div>
      </div>

      <div className="border-t border-gray-200 my-4" />

      {/* ── DATOS PRINCIPALES ── */}
      <div className={css.stepGrid}>

        {/* Renderizado Condicional: Persona */}
        {isPersona && (
          <div className={css.conditionalFields} style={{ display: 'contents' }}>
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="cliente-nombres" req>Nombres</Label>
              <input id="cliente-nombres" type="text" maxLength={120} aria-invalid={!!errors.nombres} aria-describedby={errors.nombres ? "cliente-nombres-err" : undefined} placeholder="Ej. María Elena" className={`${inp} ${errors.nombres ? css.inputError : ''}`} {...register("nombres")} />
              <FErr id="cliente-nombres-err" msg={errors.nombres?.message} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cliente-apellido-paterno" req>Apellido Paterno</Label>
              <input id="cliente-apellido-paterno" type="text" maxLength={120} aria-invalid={!!errors.apellidoPaterno} aria-describedby={errors.apellidoPaterno ? "cliente-ap-paterno-err" : undefined} placeholder="Ej. García" className={`${inp} ${errors.apellidoPaterno ? css.inputError : ''}`} {...register("apellidoPaterno")} />
              <FErr id="cliente-ap-paterno-err" msg={errors.apellidoPaterno?.message} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cliente-apellido-materno">Apellido Materno</Label>
              <input id="cliente-apellido-materno" type="text" maxLength={120} placeholder="Ej. Soliz" className={inp} {...register("apellidoMaterno")} />
            </div>
          </div>
        )}

        {/* Renderizado Condicional: Empresa */}
        {isEmpresa && (
          <div className={css.conditionalFields} style={{ display: 'contents' }}>
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="cliente-nombre-empresa" req>Nombre / Razón Social de Empresa</Label>
              <input id="cliente-nombre-empresa" type="text" maxLength={200} aria-invalid={!!errors.nombreEmpresa} aria-describedby={errors.nombreEmpresa ? "cliente-empresa-err" : undefined} placeholder="Ej. Grupo XYZ S.A." className={`${inp} ${errors.nombreEmpresa ? css.inputError : ''}`} {...register("nombreEmpresa")} />
              <FErr id="cliente-empresa-err" msg={errors.nombreEmpresa?.message} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cliente-rep-legal" req>Representante Legal</Label>
              <input id="cliente-rep-legal" type="text" maxLength={150} aria-invalid={!!errors.representanteLegal} aria-describedby={errors.representanteLegal ? "cliente-rep-legal-err" : undefined} placeholder="Ej. Juan Pérez" className={`${inp} ${errors.representanteLegal ? css.inputError : ''}`} {...register("representanteLegal")} />
              <FErr id="cliente-rep-legal-err" msg={errors.representanteLegal?.message} />
            </div>
          </div>
        )}

        {/* Datos de Contacto */}
        <div className="space-y-2">
          <Label htmlFor="cliente-email" req={isActivo}>Correo Electrónico</Label>
          <input id="cliente-email" type="email" maxLength={254} aria-invalid={!!errors.email} aria-describedby={errors.email ? "cliente-email-err" : undefined} placeholder="Ej. correo@ejemplo.com" className={`${inp} ${errors.email ? css.inputError : ''}`} {...register("email")} />
          <FErr id="cliente-email-err" msg={errors.email?.message} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="cliente-telefono" req>Teléfono / Celular</Label>
          <input id="cliente-telefono" type="tel" maxLength={30} aria-invalid={!!errors.telefono} aria-describedby={errors.telefono ? "cliente-telefono-err" : undefined} placeholder="Ej. 70012345" className={`${inp} ${errors.telefono ? css.inputError : ''}`} {...register("telefono")} />
          <FErr id="cliente-telefono-err" msg={errors.telefono?.message} />
        </div>

        {(isActivo || (isEmpresa && isPotencial)) && (
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="cliente-direccion" req>Dirección de Domicilio / Oficina Principal</Label>
            <textarea id="cliente-direccion" rows={2} maxLength={300} aria-invalid={!!errors.direccion} aria-describedby={errors.direccion ? "cliente-direccion-err" : undefined} placeholder="Ej. Av. Arce #2560" className={`${inp} resize-none ${errors.direccion ? css.inputError : ''}`} {...register("direccion")} />
            <FErr id="cliente-direccion-err" msg={errors.direccion?.message} />
          </div>
        )}

      </div>

      {/* Renderizado Condicional: Generales de Ley (Solo Persona + Activo) */}
      {isPersona && isActivo && (
        <>
          <div className="border-t border-gray-200 my-4" />
          <div className={css.stepGrid}>
            <div className="space-y-2">
              <Label htmlFor="cliente-ci" req>Cédula de Identidad</Label>
              <input id="cliente-ci" type="text" maxLength={32} aria-invalid={!!errors.ci} aria-describedby={errors.ci ? "cliente-ci-err" : undefined} placeholder="Ej. 12345678" className={`${inp} ${errors.ci ? css.inputError : ''}`} {...register("ci")} />
              <FErr id="cliente-ci-err" msg={errors.ci?.message} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cliente-expedido">Expedido</Label>
              <select id="cliente-expedido" className={sel} {...register("expedido")}>
                <option value="">Seleccione</option>
                {DEPARTAMENTOS.map(d => <option key={d.value} value={d.value}>{d.label}</option>)}
              </select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="cliente-fecha-nac">Fecha de Nacimiento</Label>
              <input id="cliente-fecha-nac" type="date" aria-invalid={!!errors.fechaNacimiento} aria-describedby={errors.fechaNacimiento ? "cliente-fecha-nac-err" : undefined} className={inp} {...register("fechaNacimiento")} />
              <FErr id="cliente-fecha-nac-err" msg={errors.fechaNacimiento?.message} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cliente-nacionalidad">Nacionalidad</Label>
              <input id="cliente-nacionalidad" type="text" maxLength={100} className={inp} {...register("nacionalidad")} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cliente-estado-civil">Estado Civil</Label>
              <select id="cliente-estado-civil" className={sel} {...register("estadoCivil")}>
                <option value="">Seleccione</option>
                {ESTADOS_CIVILES.map(ec => <option key={ec.value} value={ec.value}>{ec.label}</option>)}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="cliente-profesion">Profesión / Ocupación</Label>
              <input id="cliente-profesion" type="text" maxLength={120} className={inp} {...register("profesion")} />
            </div>
          </div>
        </>
      )}

      {/* ── ACORDEÓN DE INFORMACIÓN ADICIONAL ── */}
      {isActivo && (
        <div className="border-t border-gray-200 mt-6 pt-6">
          <button
            type="button"
            aria-expanded={mostrarExtra}
            onClick={() => setMostrarExtra(!mostrarExtra)}
            className="flex items-center gap-2 text-sm font-bold text-blue-600 hover:text-blue-800 transition-colors focus:outline-none"
          >
            {mostrarExtra ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            + Información adicional (opcional)
          </button>

          {mostrarExtra && (
            <div className="mt-4 space-y-6 animate-in fade-in slide-in-from-top-2 duration-200">
              <div className={css.stepGrid}>
                <div className="space-y-2">
                  <Label htmlFor="cliente-referido-por">Referido por</Label>
                  <input id="cliente-referido-por" type="text" maxLength={150} className={inp} {...register("referidoPor")} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="cliente-contacto-ref">Contacto del Referidor</Label>
                  <input id="cliente-contacto-ref" type="text" maxLength={150} className={inp} {...register("contactoReferidor")} />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="cliente-tel-laboral">Teléfono Laboral (Alternativo)</Label>
                  <input id="cliente-tel-laboral" type="tel" maxLength={30} aria-invalid={!!errors.telefonoLaboral} aria-describedby={errors.telefonoLaboral ? "cliente-tel-laboral-err" : undefined} className={inp} {...register("telefonoLaboral")} />
                  <FErr id="cliente-tel-laboral-err" msg={errors.telefonoLaboral?.message} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="cliente-dir-oficina">Dirección de Oficina (Alternativa)</Label>
                  <input id="cliente-dir-oficina" type="text" maxLength={300} className={inp} {...register("direccionOficina")} />
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── FOOTER ACTIONS ── */}
      <div className="pt-6 mt-6 border-t border-gray-200 flex justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          disabled={isSubmitting}
          className="px-5 py-2.5 text-sm font-bold text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-200 transition-colors"
        >
          Cancelar
        </button>
        <button
          type="submit"
          disabled={isSubmitting}
          className="px-6 py-2.5 text-sm font-bold text-white bg-blue-600 border border-transparent rounded-lg shadow-md hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition-all flex items-center justify-center min-w-[160px]"
        >
          {isSubmitting ? (
            <div className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
          ) : (
            <>
              <CheckCircle2 className="w-4 h-4 mr-1.5" strokeWidth={2.5} />
              Guardar Cliente
            </>
          )}
        </button>
      </div>
    </form>
  );
}

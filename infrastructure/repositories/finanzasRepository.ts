"use server";
import {
  validarCuotasIniciales,
  validarRegistroPago,
  validarMotivoAnulacion,
} from "@/domain/validation/finanzas";
import { serverContext } from "../backend/server";
import { list, one, insert, profiles } from "../backend/data";
import { message, requireRole, check, fullName } from "../backend/context";
import {
  mapAgreement,
  mapInstallment,
  mapExpense,
  paidByInstallment,
  installmentsWithPaymentState,
  currency,
  assertSingleCurrency,
  todayBO,
} from "../backend/finance";
import { mapClient } from "../backend/mappers";
import type { RepositoryResponse } from "@/domain/types/RepositoryResponse";
import type { Rows } from "@/domain/types/database";
import type {
  Honorario,
  CuotaPago,
  EstadoCuentaExpediente,
  CreateHonorarioDTO,
  CreateCuotaDTO,
  CreateGastoDTO,
  GastoExpediente,
  ReporteFinancieroGlobal,
  AlertaCuotaVencida,
  FilaReporteFinanciero,
  PagoRegistrado,
  CreatePagoDTO,
  MetodoPago,
  EstadoPago,
} from "@/domain/entities/Finanzas";
async function dataset() {
  const { db, ctx } = await serverContext();
  requireRole(ctx, ["admin", "finanzas"]);
  const [agreements, installments, payments, allocations] = await Promise.all([
    list(db, ctx, "fee_agreements"),
    list(db, ctx, "fee_installments"),
    list(db, ctx, "payments"),
    list(db, ctx, "payment_allocations"),
  ]);
  return {
    db,
    ctx,
    agreements,
    installments,
    payments,
    allocations,
    paid: paidByInstallment(payments, allocations),
  };
}
export async function obtenerEstadoCuenta(
  expedienteId: string,
): Promise<RepositoryResponse<EstadoCuentaExpediente>> {
  try {
    const d = await dataset();
    await one(d.db, d.ctx, "cases", expedienteId);
    const agreements = d.agreements.filter(
      (a) => a.case_id === expedienteId && a.estado !== "cancelado",
    );
    if (agreements.length > 1)
      throw new Error(
        "Este expediente tiene varios contratos. La pantalla actual muestra uno; selecciona un contrato antes de consolidar sus cuotas.",
      );
    const a = agreements[0];
    const expenses = (await list(d.db, d.ctx, "case_expenses")).filter(
      (g) => g.case_id === expedienteId && g.estado !== "anulado",
    );
    assertSingleCurrency([
      ...expenses.map((g) => g.moneda),
      ...(a ? [a.moneda] : []),
    ]);
    const honorario = a ? mapAgreement(a) : null;
    if (a?.compensation_scheme_id && honorario) {
      const [rules, members] = await Promise.all([
        list(d.db, d.ctx, "compensation_rules"),
        list(d.db, d.ctx, "firm_memberships"),
      ]);
      const applicable = rules.filter(
        (r) => r.scheme_id === a.compensation_scheme_id && r.activo,
      );
      honorario.porcentajeFondo = applicable
        .filter(
          (r) =>
            r.recipient_type === "firma" && r.calculation_type === "porcentaje",
        )
        .reduce((sum, r) => sum + Number(r.valor), 0);
      const net = 71.5 - (honorario.porcentajeFondo ?? 0);
      const distribution = new Map<string, number>();
      for (const rule of applicable.filter(
        (r) =>
          r.recipient_type === "miembro" && r.calculation_type === "porcentaje",
      )) {
        const userId = members.find(
          (m) => m.id === rule.membership_id,
        )?.user_id;
        if (userId && net > 0)
          distribution.set(
            userId,
            (distribution.get(userId) ?? 0) + (Number(rule.valor) * 100) / net,
          );
      }
      honorario.distribucionAbogados = [...distribution].map(
        ([abogadoId, porcentaje]) => ({
          abogadoId,
          porcentaje: String(porcentaje),
        }),
      );
    }
    const cuotasExpediente = d.installments
      .filter((i) => i.agreement_id === a?.id)
      .sort((x, y) => x.numero - y.numero);
    const cuotaPorId = new Map(cuotasExpediente.map((i) => [i.id, i]));
    const pagosExpediente = d.payments
      .filter((p) => p.case_id === expedienteId)
      .sort((x, y) => Date.parse(y.created_at) - Date.parse(x.created_at));
    const registradores = await profiles(
      d.db,
      pagosExpediente.flatMap((p) => (p.registrado_por ? [p.registrado_por] : [])),
    );
    const pagos: PagoRegistrado[] = pagosExpediente.map((p) => {
      const alloc = d.allocations.find((al) => al.payment_id === p.id);
      const cuota = alloc ? cuotaPorId.get(alloc.installment_id) : undefined;
      return {
        id: p.id,
        expedienteId: p.case_id,
        cuotaId: alloc?.installment_id ?? null,
        cuotaDescripcion: cuota?.descripcion ?? null,
        monto: Number(p.monto),
        moneda: currency(p.moneda),
        metodo: p.metodo as MetodoPago,
        estado: p.estado as EstadoPago,
        fechaPago: p.fecha_pago,
        referencia: p.referencia ?? null,
        observaciones: p.observaciones ?? null,
        registradoPorNombre: fullName(
          p.registrado_por ? registradores.get(p.registrado_por) : undefined,
        ),
        anuladoAt: p.anulado_at ?? null,
        creadoEn: p.created_at,
      };
    });

    return {
      data: {
        honorario,
        cuotas: cuotasExpediente.map((i) => mapInstallment(i, d.paid.get(i.id) ?? 0)),
        gastos: expenses.map(mapExpense),
        pagos,
      },
      error: null,
    };
  } catch (e) {
    return { data: null, error: message(e) };
  }
}
export async function crearHonorarioConCuotas(
  data: CreateHonorarioDTO,
  cuotas: CreateCuotaDTO[],
): Promise<RepositoryResponse<{ honorario: Honorario; cuotas: CuotaPago[] }>> {
  try {
    const { db, ctx } = await serverContext();
    requireRole(ctx, ["admin", "finanzas"]);
    validarCuotasIniciales(cuotas);
    const r = await db.rpc("app_create_agreement", {
      p_firm_id: ctx.firmId,
      p_data: data,
      p_installments: cuotas,
    });
    check(r.error);
    const result = r.data as {
      agreement: Rows["fee_agreements"];
      installments: Rows["fee_installments"][];
      paid: Record<string, number>;
    };
    return {
      data: {
        honorario: mapAgreement(result.agreement),
        cuotas: result.installments.map((i) =>
          mapInstallment(i, result.paid?.[i.id] ?? 0),
        ),
      },
      error: null,
    };
  } catch (e) {
    return { data: null, error: message(e) };
  }
}
export async function registrarGasto(
  g: CreateGastoDTO,
): Promise<RepositoryResponse<GastoExpediente>> {
  try {
    const { db, ctx } = await serverContext();
    requireRole(ctx, ["admin", "finanzas"]);
    await one(db, ctx, "cases", g.expedienteId);
    const agreements = (await list(db, ctx, "fee_agreements")).filter(
      (a) => a.case_id === g.expedienteId && a.estado !== "cancelado",
    );
    assertSingleCurrency(agreements.map((a) => a.moneda));
    if (!agreements.length)
      throw new Error(
        "Registra el contrato para determinar la moneda del gasto.",
      );
    return {
      data: mapExpense(
        await insert(db, ctx, "case_expenses", {
          case_id: g.expedienteId,
          concepto: g.concepto,
          monto: g.monto,
          moneda: agreements[0].moneda,
          fecha: g.fecha,
          estado: g.reembolsado ? "reembolsado" : "registrado",
          reembolsado_at: g.reembolsado ? new Date().toISOString() : null,
          comprobante_path: g.comprobanteUrl,
          observaciones: g.observaciones,
          creado_por: ctx.userId,
        }),
      ),
      error: null,
    };
  } catch (e) {
    return { data: null, error: message(e) };
  }
}
export async function obtenerReporteFinancieroGlobal(): Promise<
  RepositoryResponse<ReporteFinancieroGlobal>
> {
  try {
    const d = await dataset();
    const agreements = d.agreements.filter(
      (a) => a.estado === "vigente" || a.estado === "finalizado",
    );
    assertSingleCurrency(agreements.map((a) => a.moneda));
    const [cases, clients, members, assignments] = await Promise.all([
      list(d.db, d.ctx, "cases"),
      list(d.db, d.ctx, "clients"),
      list(d.db, d.ctx, "firm_memberships"),
      list(d.db, d.ctx, "case_members"),
    ]);
    const p = await profiles(
      d.db,
      members.map((m) => m.user_id),
    );
    let mora = 0;
    const filas: FilaReporteFinanciero[] = agreements.map((a) => {
      const c = cases.find((c) => c.id === a.case_id);
      const client = clients.find((cl) => cl.id === c?.client_id);
      const assigned = assignments.find(
        (m) => m.case_id === a.case_id && m.role === "responsable" && m.activo,
      );
      const member = members.find((m) => m.id === assigned?.membership_id);
      const cuotas = d.installments
        .filter((i) => i.agreement_id === a.id && i.estado !== "cancelado")
        .map((i) => mapInstallment(i, d.paid.get(i.id) ?? 0));
      const paid = cuotas.reduce((s, i) => s + (i.montoPagado ?? 0), 0);
      const overdue = cuotas.filter((i) => i.estado === "atrasado");
      mora += overdue.reduce((s, i) => s + (i.saldoPendiente ?? 0), 0);
      return {
        expedienteId: a.case_id,
        numeroCaso: c?.numero_caso ?? "",
        tituloExpediente: c?.titulo ?? "",
        nombreCliente: client ? mapClient(client).nombreCompleto : "",
        abogadoNombre: member ? fullName(p.get(member.user_id)) : "Sin asignar",
        montoTotal: Number(a.monto_total),
        moneda: currency(a.moneda),
        totalPagado: paid,
        totalPendiente: Math.max(0, Number(a.monto_total) - paid),
        cuotasAtrasadas: overdue.length,
        estadoPago: overdue.length
          ? "moroso"
          : paid >= Number(a.monto_total)
            ? "al_dia"
            : "en_proceso",
      };
    });
    return {
      data: {
        filas,
        totalFacturado: filas.reduce((s, r) => s + r.montoTotal, 0),
        totalPendiente: filas.reduce((s, r) => s + r.totalPendiente, 0),
        totalMora: mora,
      },
      error: null,
    };
  } catch (e) {
    return { data: null, error: message(e) };
  }
}
export async function obtenerAlertasCuotasVencidas(): Promise<
  RepositoryResponse<AlertaCuotaVencida[]>
> {
  try {
    const d = await dataset();
    const [cases, clients] = await Promise.all([
      list(d.db, d.ctx, "cases"),
      list(d.db, d.ctx, "clients"),
    ]);
    const result: AlertaCuotaVencida[] = [];
    for (const raw of d.installments) {
      const a = d.agreements.find(
        (a) => a.id === raw.agreement_id && a.estado === "vigente",
      );
      if (!a || raw.estado === "cancelado") continue;
      const i = mapInstallment(raw, d.paid.get(raw.id) ?? 0);
      if (i.estado === "pagado") continue;
      const days = i.fechaVencimiento
        ? Math.round(
            (Date.parse(i.fechaVencimiento) - Date.parse(todayBO())) / 86400000,
          )
        : 0;
      if (i.tipoVencimiento !== "hito" && days > 7) continue;
      const c = cases.find((c) => c.id === a.case_id);
      const cl = clients.find((cl) => cl.id === c?.client_id);
      result.push({
        cuotaId: i.id,
        descripcion: i.descripcion,
        monto: i.saldoPendiente ?? i.monto,
        moneda: currency(a.moneda),
        fechaVencimiento: i.fechaVencimiento ?? "",
        estado: i.estado,
        diasRestantes: days,
        urgencia:
          i.tipoVencimiento === "hito"
            ? "hito_pendiente"
            : days < 0
              ? "vencida"
              : days === 0
                ? "vence_hoy"
                : "proxima",
        expedienteId: a.case_id,
        numeroCaso: c?.numero_caso ?? "",
        tituloExpediente: c?.titulo ?? "",
        nombreCliente: cl ? mapClient(cl).nombreCompleto : "",
        abogadoNombre: "",
      });
    }
    return { data: result, error: null };
  } catch (e) {
    return { data: null, error: message(e) };
  }
}

export type DetalleFinancieroGlobal = {
  acuerdos: Rows["fee_agreements"][];
  cuotas: Rows["fee_installments"][];
  pagos: Rows["payments"][];
  asignaciones: Rows["payment_allocations"][];
  gastos: Rows["case_expenses"][];
  esquemas: Rows["compensation_schemes"][];
  reglas: Rows["compensation_rules"][];
  distribuciones: Rows["payment_distributions"][];
  expedientes: Rows["cases"][];
};

/** Consulta los registros financieros reales de la firma con el JWT de la sesión. */
export async function obtenerDetalleFinancieroGlobal(): Promise<
  RepositoryResponse<DetalleFinancieroGlobal>
> {
  try {
    const { db, ctx } = await serverContext();
    requireRole(ctx, ["admin", "finanzas"]);
    const [acuerdos, cuotas, pagos, asignaciones, gastos, esquemas, reglas, distribuciones, expedientes] = await Promise.all([
      list(db, ctx, "fee_agreements"),
      list(db, ctx, "fee_installments"),
      list(db, ctx, "payments"),
      list(db, ctx, "payment_allocations"),
      list(db, ctx, "case_expenses"),
      list(db, ctx, "compensation_schemes"),
      list(db, ctx, "compensation_rules"),
      list(db, ctx, "payment_distributions"),
      list(db, ctx, "cases"),
    ]);
    return {
      data: { acuerdos, cuotas: installmentsWithPaymentState(cuotas, pagos, asignaciones), pagos, asignaciones, gastos, esquemas, reglas, distribuciones, expedientes },
      error: null,
    };
  } catch (e) {
    return { data: null, error: message(e) };
  }
}

/** Registra un pago imputado a una cuota vigente y genera distribuciones si existe esquema. */
export async function registrarPagoCuota(
  dto: CreatePagoDTO,
): Promise<RepositoryResponse<PagoRegistrado>> {
  try {
    const { db, ctx } = await serverContext();
    requireRole(ctx, ["admin", "finanzas"]);
    const installment = await one(db, ctx, "fee_installments", dto.cuotaId);
    const agreement = await one(db, ctx, "fee_agreements", installment.agreement_id);

    if (agreement.case_id !== dto.expedienteId) {
      throw new Error("La cuota seleccionada no pertenece a este expediente.");
    }
    if (agreement.estado !== "vigente") {
      throw new Error("Solo se pueden registrar pagos sobre contratos vigentes.");
    }
    if (installment.estado === "cancelado") {
      throw new Error("No se puede registrar un pago sobre una cuota cancelada.");
    }

    const [payments, allocations] = await Promise.all([
      list(db, ctx, "payments"),
      list(db, ctx, "payment_allocations"),
    ]);
    const paidMap = paidByInstallment(payments, allocations);
    const paid = paidMap.get(installment.id) ?? 0;
    const saldoPendiente = Math.max(0, Number(installment.monto) - paid);

    const validationError = validarRegistroPago(
      dto.monto,
      saldoPendiente,
      dto.metodo,
      dto.fechaPago,
    );
    if (validationError) throw new Error(validationError);

    const montoRedondeado = Math.round(dto.monto * 100) / 100;
    const payment = await insert(db, ctx, "payments", {
      case_id: dto.expedienteId,
      monto: montoRedondeado,
      moneda: agreement.moneda,
      metodo: dto.metodo,
      estado: "registrado",
      fecha_pago: dto.fechaPago,
      referencia: dto.referencia?.trim() || null,
      observaciones: dto.observaciones?.trim() || null,
      registrado_por: ctx.userId,
    });

    try {
      await insert(db, ctx, "payment_allocations", {
        payment_id: payment.id,
        installment_id: installment.id,
        monto: montoRedondeado,
      });
    } catch (allocErr) {
      await db.from("payments").delete().eq("id", payment.id).eq("firm_id", ctx.firmId);
      throw allocErr;
    }

    if (agreement.compensation_scheme_id) {
      const distRes = await db.rpc("generate_payment_distributions", {
        p_payment_id: payment.id,
        p_agreement_id: agreement.id,
      });
      check(distRes.error);
    }

    const registradores = await profiles(db, [ctx.userId]);
    return {
      data: {
        id: payment.id,
        expedienteId: payment.case_id,
        cuotaId: installment.id,
        cuotaDescripcion: installment.descripcion,
        monto: Number(payment.monto),
        moneda: currency(payment.moneda),
        metodo: payment.metodo as MetodoPago,
        estado: payment.estado as EstadoPago,
        fechaPago: payment.fecha_pago,
        referencia: payment.referencia ?? null,
        observaciones: payment.observaciones ?? null,
        registradoPorNombre: fullName(registradores.get(ctx.userId)),
        anuladoAt: payment.anulado_at ?? null,
        creadoEn: payment.created_at,
      },
      error: null,
    };
  } catch (e) {
    return { data: null, error: message(e) };
  }
}

/** Anula de forma inmutable un pago registrado mediante `void_payment` dejando traza de auditoría. */
export async function anularPago(
  pagoId: string,
  motivo: string,
): Promise<RepositoryResponse<null>> {
  try {
    const { db, ctx } = await serverContext();
    requireRole(ctx, ["admin", "finanzas"]);
    const validationError = validarMotivoAnulacion(motivo);
    if (validationError) throw new Error(validationError);

    const res = await db.rpc("void_payment", {
      p_payment_id: pagoId,
      p_reason: motivo.trim(),
    });
    check(res.error);
    return { data: null, error: null };
  } catch (e) {
    return { data: null, error: message(e) };
  }
}

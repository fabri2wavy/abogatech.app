"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  obtenerDetalleFinancieroGlobal,
  type DetalleFinancieroGlobal,
} from "@/infrastructure/repositories/finanzasRepository";

const fmt = (value: number, currency: string) =>
  `${currency} ${Number(value).toLocaleString("es-BO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function Section({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <details className="rounded-xl border border-[var(--color-surface-border)] bg-[var(--color-surface-card)]" open={count > 0}>
      <summary className="cursor-pointer list-none px-5 py-4 font-semibold text-[var(--color-text-primary)]">
        {title}<span className="ml-2 text-sm font-normal text-[var(--color-text-muted)]">({count})</span>
      </summary>
      {children}
    </details>
  );
}

export default function ActividadFinanciera() {
  const [data, setData] = useState<DetalleFinancieroGlobal | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let activo = true;
    obtenerDetalleFinancieroGlobal().then((result) => {
      if (!activo) return;
      if (result.error) setError(result.error);
      else setData(result.data);
      setLoading(false);
    }).catch(() => {
      if (activo) {
        setError("No se pudo cargar la información financiera.");
        setLoading(false);
      }
    });
    return () => { activo = false; };
  }, []);

  if (loading) return <div className="py-8 text-sm text-[var(--color-text-muted)]">Cargando movimientos financieros…</div>;
  if (error) return <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>;
  if (!data) return null;

  const caseLink = (caseId: string) => {
    const item = data.expedientes.find((entry) => entry.id === caseId);
    return item ? <Link className="text-[var(--color-brand)] hover:underline" href={`/dashboard/casos/${item.id}`}>{item.numero_caso || item.titulo}</Link> : "Expediente";
  };
  const empty = (count: number) => count ? null : <p className="px-5 pb-4 text-sm text-[var(--color-text-muted)]">No hay registros.</p>;

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-bold text-[var(--color-text-primary)]">Registros financieros</h2>
        <p className="text-sm text-[var(--color-text-muted)]">Datos visibles para la firma activa según los permisos financieros.</p>
      </div>

      <Section title="Pagos registrados" count={data.pagos.length}>
        {empty(data.pagos.length)}
        {data.pagos.length > 0 && <div className="overflow-x-auto"><table className="w-full min-w-[680px] text-left text-sm"><thead><tr className="border-y border-[var(--color-surface-border)] text-xs text-[var(--color-text-muted)]"><th className="px-5 py-3">Fecha</th><th className="px-5 py-3">Expediente</th><th className="px-5 py-3">Método</th><th className="px-5 py-3">Estado</th><th className="px-5 py-3 text-right">Importe</th></tr></thead><tbody>{data.pagos.map((p) => <tr key={p.id} className="border-b border-[var(--color-surface-border)]"><td className="px-5 py-3">{p.fecha_pago}</td><td className="px-5 py-3">{caseLink(p.case_id)}</td><td className="px-5 py-3">{p.metodo}</td><td className="px-5 py-3">{p.estado}</td><td className="px-5 py-3 text-right">{fmt(p.monto, p.moneda)}</td></tr>)}</tbody></table></div>}
      </Section>

      <Section title="Asignaciones de pagos" count={data.asignaciones.length}>
        {empty(data.asignaciones.length)}
        {data.asignaciones.length > 0 && <ul className="divide-y divide-[var(--color-surface-border)]">{data.asignaciones.map((a) => { const payment = data.pagos.find((p) => p.id === a.payment_id); const installment = data.cuotas.find((i) => i.id === a.installment_id); return <li key={a.id} className="flex flex-wrap justify-between gap-2 px-5 py-3 text-sm"><span>{payment ? caseLink(payment.case_id) : "Pago"} → {installment?.descripcion ?? "Cuota"}</span><strong>{fmt(a.monto, payment?.moneda ?? "")}</strong></li>; })}</ul>}
      </Section>

      <Section title="Acuerdos y cuotas" count={data.acuerdos.length}>
        {empty(data.acuerdos.length)}
        {data.acuerdos.length > 0 && <ul className="divide-y divide-[var(--color-surface-border)]">{data.acuerdos.map((a) => <li key={a.id} className="px-5 py-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><span>{caseLink(a.case_id)} · {a.numero_contrato || "Acuerdo sin número"} · {a.estado}</span><strong>{fmt(a.monto_total, a.moneda)}</strong></div><ul className="mt-2 space-y-1 pl-4 text-[var(--color-text-muted)]">{data.cuotas.filter((i) => i.agreement_id === a.id).map((i) => <li key={i.id} className="flex justify-between gap-2"><span>{i.descripcion} · {i.estado}{i.fecha_vencimiento ? ` · vence ${i.fecha_vencimiento}` : ""}</span><span>{fmt(i.monto, a.moneda)}</span></li>)}</ul></li>)}</ul>}
      </Section>

      <Section title="Gastos de expedientes" count={data.gastos.length}>
        {empty(data.gastos.length)}
        {data.gastos.length > 0 && <ul className="divide-y divide-[var(--color-surface-border)]">{data.gastos.map((g) => <li key={g.id} className="flex flex-wrap justify-between gap-2 px-5 py-3 text-sm"><span>{caseLink(g.case_id)} · {g.concepto} · {g.estado} · {g.fecha}</span><strong>{fmt(g.monto, g.moneda)}</strong></li>)}</ul>}
      </Section>

      <Section title="Esquemas y reglas de compensación" count={data.esquemas.length}>
        {empty(data.esquemas.length)}
        {data.esquemas.length > 0 && <ul className="divide-y divide-[var(--color-surface-border)]">{data.esquemas.map((scheme) => <li key={scheme.id} className="px-5 py-3 text-sm"><div className="font-medium">{scheme.nombre} · {scheme.activo ? "Activo" : "Inactivo"}</div><ul className="mt-1 pl-4 text-[var(--color-text-muted)]">{data.reglas.filter((r) => r.scheme_id === scheme.id).map((rule) => <li key={rule.id}>{rule.nombre}: {rule.valor}{rule.calculation_type === "porcentaje" ? "%" : ""} · {rule.recipient_type} · {rule.activo ? "Activa" : "Inactiva"}</li>)}</ul></li>)}</ul>}
      </Section>

      <Section title="Distribuciones generadas" count={data.distribuciones.length}>
        {empty(data.distribuciones.length)}
        {data.distribuciones.length > 0 && <ul className="divide-y divide-[var(--color-surface-border)]">{data.distribuciones.map((d) => { const payment = data.pagos.find((p) => p.id === d.payment_id); return <li key={d.id} className="flex flex-wrap justify-between gap-2 px-5 py-3 text-sm"><span>{payment ? caseLink(payment.case_id) : "Pago"} · {d.rule_name} · {d.recipient_label || d.recipient_type} · {d.estado}</span><strong>{fmt(d.monto, payment?.moneda ?? "")}</strong></li>; })}</ul>}
      </Section>
    </section>
  );
}

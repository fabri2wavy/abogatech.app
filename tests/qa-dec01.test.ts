import { test } from 'node:test';
import assert from 'node:assert/strict';
import { perfilInputSchema, miembroInputSchema, invitacionInputSchema } from '../domain/validation/personas';
import { consultarFilasAgenda } from '../infrastructure/backend/agenda-lectura';
import { consultarPaginaExpedientes } from '../infrastructure/backend/casos-lectura';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { FirmContext } from '../infrastructure/backend/context';
import { LIMITES_TEXTO, validarLongitudes } from '../domain/validation/limitesTexto';
import { validarDetallesAgenda } from '../domain/validation/agenda';
import { validarRegistroPago, validarMotivoAnulacion } from '../domain/validation/finanzas';

test('Límites de texto: aplican a todos los campos definidos y admiten actualizaciones parciales', () => {
  for (const [table, fields] of Object.entries(LIMITES_TEXTO)) {
    for (const [field, maximum] of Object.entries(fields)) {
      assert.doesNotThrow(() => validarLongitudes(table, { [field]: 'x'.repeat(maximum) }));
      assert.throws(() => validarLongitudes(table, { [field]: 'x'.repeat(maximum + 1) }));
      assert.throws(() => validarLongitudes(table, { [field]: { texto: 'inválido' } }));
      assert.doesNotThrow(() => validarLongitudes(table, { [field]: null }));
    }
    assert.doesNotThrow(() => validarLongitudes(table, {}));
  }
});

test('Perfil y Equipo: rechazan datos alterados y longitudes fuera de la interfaz', () => {
  const perfil = { nombres: ' Ana ', apellidoPaterno: 'Pérez', apellidoMaterno: '', telefono: '70012345' };
  assert.equal(perfilInputSchema.parse(perfil).nombres, 'Ana');
  for (const input of [{...perfil,nombres:'x'.repeat(121)}, {...perfil,telefono:'abc1234567'}, {...perfil,rol:'admin'}, {...perfil,nombres:12}, {...perfil,apellidoPaterno:''}]) assert.equal(perfilInputSchema.safeParse(input).success, false);
  for (const input of [{cargo:'x'.repeat(121)}, {especialidad:'x'.repeat(151)}, {rol:'cliente'}, {estadoLaboral:'inventado'}, {nombres:[]}]) assert.equal(miembroInputSchema.safeParse(input).success, false);
  assert.deepEqual(miembroInputSchema.parse({cargo:' Abogado ', id:'no-permitido', firm_id:'otra'}),{cargo:'Abogado'});
  assert.equal(miembroInputSchema.safeParse({firm_id:'otra'}).success,false);
  assert.equal(invitacionInputSchema.safeParse({email:'x@local.invalid',rol:'cliente'}).success,false);
  assert.equal(invitacionInputSchema.parse({email:' QA@LOCAL.INVALID ',rol:'abogado'}).email,'qa@local.invalid');
});

test('Agenda: consulta rango solapado y búsqueda en servidor, sin truncar 250 eventos ni mezclar firmas', async () => {
  type Row = { id: string; firm_id: string; titulo: string; fecha_inicio: string; fecha_fin: string };
  const base = { firm_id:'A', titulo:'Audiencia prueba', fecha_inicio:'2026-12-01T09:00:00Z', fecha_fin:'2026-12-01T10:00:00Z' };
  const source: Row[] = Array.from({length:251},(_,i)=>({...base,id:String(i).padStart(4,'0')}));
  source.push({...base,id:'solapa',fecha_inicio:'2026-11-30T23:00:00Z',fecha_fin:'2026-12-01T01:00:00Z'}, {...base,id:'otra',firm_id:'B'}, {...base,id:'termina-al-inicio',fecha_inicio:'2026-11-30T23:00:00Z',fecha_fin:'2026-12-01T00:00:00Z'}, {...base,id:'empieza-al-fin',fecha_inicio:'2026-12-02T00:00:00Z',fecha_fin:'2026-12-02T01:00:00Z'}, {...base,id:'sin-coincidencia',titulo:'Reunión'});
  const ranges: number[][]=[];
  const db={from(table:string){assert.equal(table,'agenda_events');let rows=[...source];const order:string[]=[]; const q={
    select(){return q;},eq(key:keyof Row,value:string){rows=rows.filter(r=>r[key]===value);return q;},
    gt(key:keyof Row,value:string){rows=rows.filter(r=>r[key]>value);return q;},lt(key:keyof Row,value:string){rows=rows.filter(r=>r[key]<value);return q;},
    ilike(key:keyof Row,value:string){rows=rows.filter(r=>r[key].toLowerCase().includes(value.slice(1,-1).toLowerCase()));return q;},
    order(key:keyof Row){order.push(key);return q;},
    async range(start:number,end:number){ranges.push([start,end]);rows.sort((a,b)=>{for(const k of order){const n=a[k as keyof Row].localeCompare(b[k as keyof Row]);if(n)return n;}return 0;});return {data:rows.slice(start,end+1),error:null};},
  };return q;}} as unknown as SupabaseClient;
  const filtro={fechaInicio:'2026-12-01T00:00:00Z',fechaFin:'2026-12-02T00:00:00Z',busqueda:'audiencia prueba'};
  const actual=await consultarFilasAgenda(db,{firmId:'A'} as FirmContext,filtro);
  assert.equal(actual.length,252);assert.ok(actual.some(r=>r.id==='solapa'));
  for(const id of ['otra','termina-al-inicio','empieza-al-fin','sin-coincidencia']) assert.ok(!actual.some(r=>r.id===id));
  assert.deepEqual(ranges,[[0,249],[250,499]]);
  await assert.rejects(consultarFilasAgenda(db,{firmId:'A'} as FirmContext,{...filtro,fechaFin:filtro.fechaInicio}));
});

test('Expedientes: paginación en servidor, filtro por materia y búsqueda de cliente sin operadores PostgREST', async () => {
  const c1 = '11111111-1111-4111-8111-111111111111';
  const c2 = '22222222-2222-4222-8222-222222222222';
  const clients = [
    { id: c1, firm_id: 'A', nombres: 'Ana', apellido_paterno: 'Pérez', apellido_materno: '', nombre_empresa: '' },
    { id: c2, firm_id: 'A', nombres: 'Carlos', apellido_paterno: 'López', apellido_materno: '', nombre_empresa: '' },
    { id: '33333333-3333-4333-8333-333333333333', firm_id: 'B', nombres: 'Ana', apellido_paterno: 'Ajena', apellido_materno: '', nombre_empresa: '' },
  ];
  const cases = Array.from({ length: 30 }, (_, i) => ({
    id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    firm_id: i === 29 ? 'B' : 'A',
    archivado: i === 28,
    client_id: i % 2 === 0 ? c1 : c2,
    numero_caso: `2026-${String(i + 1).padStart(3, '0')}`,
    titulo: i === 4 ? 'Resolución contractual especial' : `Proceso ${i + 1}`,
    parte_contraria: i === 4 ? 'Banco Nacional' : 'Contraparte',
    juzgado: '1ro Civil',
    materia: i % 3 === 0 ? 'Penal' : 'Civil',
    created_at: `2026-12-01T00:${String(i).padStart(2, '0')}:00Z`,
  }));
  const evalOr = (row: Record<string, unknown>, expr: string) =>
    expr.split(',').some((clause) => {
      if (clause.includes('.ilike.%')) {
        const [field, raw] = clause.split('.ilike.');
        return String(row[field] ?? '').toLowerCase().includes(raw.slice(1, -1).toLowerCase());
      }
      if (clause.includes('.in.(')) {
        const [field, raw] = clause.split('.in.(');
        return raw.slice(0, -1).split(',').includes(String(row[field] ?? ''));
      }
      return false;
    });
  const db = {
    from(table: string) {
      let rows: Record<string, unknown>[] = table === 'clients' ? [...clients] : [...cases];
      const q = {
        select() { return q; },
        eq(field: string, value: unknown) { rows = rows.filter((r) => r[field] === value); return q; },
        or(expr: string) { rows = rows.filter((r) => evalOr(r, expr)); return q; },
        order() { return q; },
        async limit(n: number) { return { data: rows.slice(0, n), error: null }; },
        async range(start: number, end: number) {
          rows.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
          return { data: rows.slice(start, end + 1), count: rows.length, error: null };
        },
      };
      return q;
    },
  } as unknown as SupabaseClient;

  const p1 = await consultarPaginaExpedientes(db, { firmId: 'A' } as FirmContext, { pagina: 1 });
  const p2 = await consultarPaginaExpedientes(db, { firmId: 'A' } as FirmContext, { pagina: 2 });
  assert.equal(p1.total, 28);
  assert.equal(p1.filas.length, 25);
  assert.equal(p2.filas.length, 3);
  const filtered = await consultarPaginaExpedientes(db, { firmId: 'A' } as FirmContext, { pagina: 1, busqueda: 'Ana Banco%', materia: 'Civil' });
  assert.equal(filtered.total, 1);
  assert.equal(filtered.filas[0].numero_caso, '2026-005');
  await assert.rejects(consultarPaginaExpedientes(db, { firmId: 'A' } as FirmContext, { pagina: 0 }));
});

import { createContextCache } from '../infrastructure/backend/context-cache';
import {
  traducirEntidadAuditoria,
  extraerCambiosAuditoria,
  resumirAuditoria,
} from '../domain/validation/auditoria';

test('R01 Caché de contexto: deduplica llamadas concurrentes, respeta TTL y limpia en logout/cambio de firma', async () => {
  let clock = 1_000;
  let calls = 0;
  let releasePending!: (value: string) => void;

  const cache = createContextCache({
    ttlMs: 10_000,
    now: () => clock,
    loader: async (firm, op) => {
      calls += 1;
      if (calls === 1) {
        return new Promise<string>((resolve) => {
          releasePending = resolve;
        });
      }
      return `${firm ?? 'default'}:${op}`;
    },
  });

  // 1. Llamadas concurrentes comparten una sola resolución en curso.
  const firstBatch = Promise.all([
    cache.resolve('firm-1', true),
    cache.resolve('firm-1', true),
    cache.resolve('firm-1', true),
  ]);
  assert.equal(calls, 1);
  releasePending('firm-1:true');
  assert.deepEqual(await firstBatch, ['firm-1:true', 'firm-1:true', 'firm-1:true']);

  // 2. Dentro del TTL no vuelve a consultar.
  clock += 5_000;
  assert.equal(await cache.resolve('firm-1', true), 'firm-1:true');
  assert.equal(calls, 1);

  // 3. Cambio de firma o flag operativo usa clave distinta.
  assert.equal(await cache.resolve('firm-2', true), 'firm-2:true');
  assert.equal(await cache.resolve('firm-1', false), 'firm-1:false');
  assert.equal(calls, 3);

  // 4. Expirado el TTL vuelve a consultar.
  clock += 10_001;
  assert.equal(await cache.resolve('firm-1', true), 'firm-1:true');
  assert.equal(calls, 4);

  // 5. clear() invalida de inmediato (ej. logout/login).
  cache.clear();
  assert.equal(await cache.resolve('firm-1', true), 'firm-1:true');
  assert.equal(calls, 5);
});

test('U17 Auditoría legible: traduce módulos, extrae diff exacto sin campos técnicos y resume cambios', () => {
  assert.equal(traducirEntidadAuditoria('agenda_events'), 'Evento de Agenda');
  assert.equal(traducirEntidadAuditoria('fee_agreements'), 'Contrato de Honorarios');
  assert.equal(traducirEntidadAuditoria('tabla_personalizada'), 'Tabla personalizada');

  const cambiosUpdate = extraerCambiosAuditoria(
    'EDITAR',
    { id: '1', firm_id: 'f1', updated_at: '2026-12-01T10:00:00Z', numero_caso: 'EXP-01', titulo: 'Demanda Civil', estado: 'activo', juzgado: '1ro Civil' },
    { id: '1', firm_id: 'f1', updated_at: '2026-12-01T11:00:00Z', numero_caso: 'EXP-01', titulo: 'Demanda Civil', estado: 'suspendido', juzgado: '2do Civil' },
  );
  assert.deepEqual(cambiosUpdate, [
    { campo: 'Estado', anterior: 'activo', nuevo: 'suspendido' },
    { campo: 'Juzgado', anterior: '1ro Civil', nuevo: '2do Civil' },
  ]);
  const resumenUpdate = resumirAuditoria(
    'EDITAR',
    { numero_caso: 'EXP-01', titulo: 'Demanda Civil' },
    { numero_caso: 'EXP-01', titulo: 'Demanda Civil', estado: 'suspendido', juzgado: '2do Civil' },
    cambiosUpdate,
  );
  assert.equal(resumenUpdate, 'EXP-01 — Demanda Civil · Estado, Juzgado');

  const cambiosInsert = extraerCambiosAuditoria(
    'CREAR',
    null,
    { id: '2', firm_id: 'f1', titulo: 'Audiencia inicial', visible_cliente: true, descripcion: null },
  );
  assert.deepEqual(cambiosInsert, [
    { campo: 'Título', anterior: null, nuevo: 'Audiencia inicial' },
    { campo: 'Visible para cliente', anterior: null, nuevo: 'Sí' },
  ]);
});

test('U13 Agenda sala/ubicación y recordatorio: valida rango 0..43200 min y límite de 200 caracteres', () => {
  assert.equal(LIMITES_TEXTO.agenda_events.ubicacion, 200);
  assert.equal(validarDetallesAgenda(null, null), null);
  assert.equal(validarDetallesAgenda('Sala 2 - Juzgado 4to Civil', 30), null);
  assert.equal(validarDetallesAgenda('x'.repeat(200), 43200), null);
  assert.match(validarDetallesAgenda('x'.repeat(201), 15) ?? '', /200/);
  assert.match(validarDetallesAgenda('Sala 1', -1) ?? '', /0 y 43200/);
  assert.match(validarDetallesAgenda('Sala 1', 43201) ?? '', /0 y 43200/);
  assert.match(validarDetallesAgenda('Sala 1', 15.5) ?? '', /0 y 43200/);
});

test('#4 Finanzas registro de pago y anulación inmutable: valida montos, saldo pendiente y motivo obligatorio', () => {
  assert.equal(validarRegistroPago(500, 1000, 'transferencia', '2026-12-02'), null);
  assert.equal(validarRegistroPago(1000, 1000, 'efectivo', '2026-12-02'), null);
  assert.match(validarRegistroPago(0, 1000, 'efectivo', '2026-12-02') ?? '', /mayor a cero/);
  assert.match(validarRegistroPago(1000.01, 1000, 'efectivo', '2026-12-02') ?? '', /supera el saldo/);
  assert.match(validarRegistroPago(100, 1000, 'efectivo', '') ?? '', /fecha/);

  assert.equal(validarMotivoAnulacion('Transferencia duplicada por error operativo'), null);
  assert.match(validarMotivoAnulacion('abc') ?? '', /5 caracteres/);
  assert.match(validarMotivoAnulacion('x'.repeat(501)) ?? '', /500 caracteres/);
});

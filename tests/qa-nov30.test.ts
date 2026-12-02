import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clienteInputSchema } from '../domain/validation/cliente';
import { validarPassword } from '../domain/validation/password';
import { rangoPagina, normalizarBusqueda } from '../domain/validation/paginacion';
import { dentroDelPeriodo, filtroReporteSchema } from '../domain/validation/reportes';
import { calcularInformePeriodo, type DatosReporte } from '../infrastructure/backend/reportes';

test('CI boliviana: rechaza letras y documentos extranjeros, conserva complemento', () => {
  const base = { tipoCliente:'persona', etapaComercial:'activo', nombres:'Prueba', apellidoPaterno:'Local', telefono:'70012345', email:'qa@local.invalid', direccion:'Local' };
  for (const ci of ['ABC','ABCD','AB-1234/XYZ','0000','1234567-LP/BO','1234567-']) assert.equal(clienteInputSchema.safeParse({...base,ci}).success,false,ci);
  for (const ci of ['1234567','1234567-1A']) assert.equal(clienteInputSchema.safeParse({...base,ci}).success,true,ci);
  assert.equal(clienteInputSchema.parse({...base,ci:'1234567-1a'}).ci,'1234567-1A');
});
test('Contraseñas: límites 12 y 128 compartidos', () => {
  for(const value of [null, '', 'x'.repeat(11), 'x'.repeat(129)]) assert.ok(validarPassword(value));
  for(const value of ['x'.repeat(12),'x'.repeat(128)]) assert.equal(validarPassword(value),null);
});
test('Paginación: rangos contiguos y filtros sin operadores PostgREST', () => {
  assert.deepEqual(rangoPagina(1),{desde:0,hasta:24});
  assert.deepEqual(rangoPagina(2),{desde:25,hasta:49});
  for(const page of [0,-1,1.2,NaN,Infinity]) assert.throws(()=>rangoPagina(page));
  assert.doesNotMatch(normalizarBusqueda('abc%,firm_id.eq.(x)_*'), /[%,()_*]/);
});
test('Reportes: días inclusivos en Bolivia y fechas imposibles', () => {
  const filtro={desde:'2026-11-01',hasta:'2026-11-30',moneda:'BOB' as const};
  assert.equal(dentroDelPeriodo('2026-12-01T03:59:59Z',filtro),true);
  assert.equal(dentroDelPeriodo('2026-12-01T04:00:00Z',filtro),false);
  assert.equal(filtroReporteSchema.safeParse({...filtro,desde:'2026-11-31'}).success,false);
  assert.equal(filtroReporteSchema.safeParse({...filtro,desde:'2026-12-02'}).success,false);
});
test('Reportes: no mezcla monedas ni cuenta anulados y aplica período', () => {
  const datos={contratos:[{id:'c',moneda:'BOB',estado:'vigente',fecha_inicio:'2026-11-01',monto_total:100},{id:'usd',moneda:'USD',estado:'vigente',fecha_inicio:'2026-11-01',monto_total:999}],cuotas:[{id:'i',agreement_id:'c',estado:'pendiente',fecha_vencimiento:'2026-11-10',monto:100}],pagos:[{id:'p',moneda:'BOB',estado:'registrado',fecha_pago:'2026-11-15T12:00:00Z',monto:30},{id:'void',moneda:'BOB',estado:'anulado',fecha_pago:'2026-11-15T12:00:00Z',monto:70},{id:'usd',moneda:'USD',estado:'registrado',fecha_pago:'2026-11-15T12:00:00Z',monto:999}],imputaciones:[{payment_id:'p',installment_id:'i',monto:30},{payment_id:'void',installment_id:'i',monto:70}],casos:[],miembros:[],asignaciones:[],perfiles:new Map()} as unknown as DatosReporte;
  const reporte=calcularInformePeriodo(datos,{desde:'2026-11-01',hasta:'2026-11-30',moneda:'BOB'},new Date('2026-11-30T16:00:00Z'));
  assert.deepEqual(reporte.kpis,{totalFacturado:100,totalCobrado:30,totalEnMora:70});
});

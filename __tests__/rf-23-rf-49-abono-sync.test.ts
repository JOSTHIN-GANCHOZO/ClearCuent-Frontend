import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { conTransaccionLocal, obtenerBaseDatosLocal, obtenerUsuarioIdActivo } from '@/db/baseDatos';
import { crearClienteAutenticado } from '@/services/api/clienteAutenticado';
import { sincronizarVentas } from '@/sync/ventasSync.service';

jest.mock('@/db/baseDatos', () => ({ conTransaccionLocal: jest.fn(), obtenerBaseDatosLocal: jest.fn(), obtenerUsuarioIdActivo: jest.fn() }));
jest.mock('@/services/api/clienteAutenticado', () => ({ crearClienteAutenticado: jest.fn() }));
jest.mock('expo-crypto', () => ({ randomUUID: jest.fn(() => '99999999-9999-4999-8999-999999999999') }));

const USUARIO='77777777-7777-4777-8777-777777777777', OPERACION='22222222-2222-4222-8222-222222222222', ABONO='33333333-3333-4333-8333-333333333333';
const base={ id:'11111111-1111-4111-8111-111111111111',usuario_id:USUARIO,creado_en:'2026-12-05T10:00:00.000Z',actualizado_en:'2026-12-05T10:00:00.000Z' };
// RF-48: alta de abono con la forma exigida por el contrato v1 (payload sintético).
const DATOS_ABONO=JSON.stringify({ venta_id:base.id, monto:1000, fecha:'2026-12-05', metodo_pago:'efectivo' });
const COLA_ABONO=[{id_operacion:OPERACION,tipo:'abono.crear',entidad_id:ABONO,datos:DATOS_ABONO,creado_en:base.creado_en,intentos:0}];
const getFirstAsync=jest.fn<(...a:unknown[])=>Promise<unknown>>(), getAllAsync=jest.fn<(...a:unknown[])=>Promise<unknown[]>>(), runAsync=jest.fn<(...a:unknown[])=>Promise<unknown>>();
const post=jest.fn<(...a:unknown[])=>Promise<{data:unknown}>>(), get=jest.fn<(...a:unknown[])=>Promise<{data:unknown}>>();
const registros={ venta:base,items:[],cuotas:[{...base,id:'44444444-4444-4444-8444-444444444444'}],abonos:[],abono:{...base,id:ABONO},abonos_cuotas:[{...base,id:'55555555-5555-4555-8555-555555555555'}] };
const respuesta=(resultado:'aceptada'|'rechazada', diferencias:unknown[]=[])=>({resultados:[{id_operacion:OPERACION,resultado,resultado_original:null,codigo:resultado==='rechazada'?'venta_anulada':null,motivo:resultado==='rechazada'?'Venta anulada':null,registros:resultado==='aceptada'?registros:null,diferencias}]});

describe('RF-23/RF-49 — sincronización de abonos',()=>{
  beforeEach(()=>{jest.clearAllMocks();(obtenerBaseDatosLocal as jest.MockedFunction<typeof obtenerBaseDatosLocal>).mockResolvedValue({getFirstAsync,getAllAsync,runAsync} as never);(obtenerUsuarioIdActivo as jest.MockedFunction<typeof obtenerUsuarioIdActivo>).mockResolvedValue(USUARIO);(conTransaccionLocal as jest.MockedFunction<typeof conTransaccionLocal>).mockImplementation(async(t)=>t({getFirstAsync,runAsync} as never));(crearClienteAutenticado as jest.MockedFunction<typeof crearClienteAutenticado>).mockReturnValue({post,get} as never);getFirstAsync.mockResolvedValue({dispositivo_id:'66666666-6666-4666-8666-666666666666',siguiente_cursor:null});getAllAsync.mockImplementation(async(sql:unknown)=>String(sql).includes('ORDER BY c.orden_local')?COLA_ABONO:[]);get.mockResolvedValue({data:{version_contrato:1,cambios:{ventas:[],items:[],cuotas:[],abonos:[],abonos_cuotas:[]},siguiente_cursor:'fin',hay_mas:false}});runAsync.mockResolvedValue({});});

  test('RF-49 CA2/CA3: aceptación concilia abono, cuotas, distribución e historial y elimina la cola',async()=>{post.mockResolvedValue({data:respuesta('aceptada')});await sincronizarVentas();expect(runAsync).toHaveBeenCalledWith('DELETE FROM cola_operaciones WHERE id_operacion=?',OPERACION);expect(runAsync.mock.calls.filter(c=>String(c[0]).includes("estado_sync) VALUES")).length).toBeGreaterThanOrEqual(4);});
  test('RF-49 CA3: rechazo conserva cola en error y marca el abono',async()=>{post.mockResolvedValue({data:respuesta('rechazada')});getFirstAsync.mockResolvedValueOnce({dispositivo_id:'66666666-6666-4666-8666-666666666666',siguiente_cursor:null}).mockResolvedValueOnce({tipo:'abono.crear',entidad_id:ABONO});await sincronizarVentas();expect(runAsync).toHaveBeenCalledWith(expect.stringContaining("SET estado='error'"),'venta_anulada','Venta anulada',OPERACION);expect(runAsync).toHaveBeenCalledWith(expect.stringContaining('UPDATE abonos'),ABONO);});
  test('RF-49 CA5: resultado aceptado con revisar conserva la diferencia del servidor',async()=>{const diferencia={entidad:'abono',entidad_id:ABONO,campos:[{campo:'monto',valor_local:4000,valor_servidor:2500}]};post.mockResolvedValue({data:respuesta('aceptada',[diferencia])});await sincronizarVentas();expect(runAsync).toHaveBeenCalledWith(expect.stringContaining('INSERT INTO diferencias_sync'),expect.any(String),OPERACION,'abono',ABONO,JSON.stringify(diferencia.campos),expect.any(String));});
});

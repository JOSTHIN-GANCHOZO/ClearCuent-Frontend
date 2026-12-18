import { format } from 'date-fns';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { crearAbonoLocal, obtenerCredito, type CreditoDetalle } from '@/db/abonos.repository';
import { marcarAbonoRegistrado } from '@/features/abonos/estadoAbono';
import { abonoSchema } from '@/features/abonos/schemas/abono.schema';

// RF-22: ViewModel de la pantalla dedicada para registrar un abono.
export function useRegistrarAbonoViewModel(ventaId: string) {
  const [credito,setCredito]=useState<CreditoDetalle|null>(null);
  const [cargando,setCargando]=useState(true);
  const [errorCarga,setErrorCarga]=useState(false);
  const [monto,setMonto]=useState(0);
  const [metodoPago,setMetodoPago]=useState<'efectivo'|'transferencia'|undefined>();
  const [referencia,setReferencia]=useState('');
  const [comprobanteUri,setComprobanteUri]=useState<string|null>(null);
  const [guardando,setGuardando]=useState(false);
  const [resultado,setResultado]=useState<'exito'|'error'|null>(null);
  const fecha=format(new Date(),'yyyy-MM-dd');

  const cargar=useCallback(async()=>{
    setCargando(true); setErrorCarga(false);
    try{
      const detalle=await obtenerCredito(ventaId);
      setCredito(detalle); setErrorCarga(detalle===null);
    }catch{ setErrorCarga(true); }
    finally{ setCargando(false); }
  },[ventaId]);

  useEffect(()=>{void Promise.resolve().then(cargar);},[cargar]);

  const datos=useMemo(()=>({ventaId,monto,fecha,metodoPago:metodoPago!,...(referencia.trim()?{referencia:referencia.trim()}:{}),...(metodoPago==='transferencia'&&comprobanteUri?{comprobanteUri}:{})}),[ventaId,monto,fecha,metodoPago,referencia,comprobanteUri]);
  const validacion=abonoSchema.safeParse(datos);
  const errorMonto=monto<=0?'Ingresa un monto mayor que cero.':credito&&monto>credito.saldo?'El monto supera el saldo pendiente.':null;
  const valido=validacion.success&&!errorMonto;

  const confirmar=useCallback(async():Promise<boolean>=>{
    if(!validacion.success||!credito||errorMonto||guardando) return false;
    setGuardando(true); setResultado(null);
    try{
      await crearAbonoLocal(validacion.data);
      marcarAbonoRegistrado();
      setResultado('exito');
      return true;
    }catch{
      setResultado('error');
      return false;
    }finally{ setGuardando(false); }
  },[validacion,credito,errorMonto,guardando]);

  return {credito,cargando,errorCarga,monto,setMonto,metodoPago,setMetodoPago,referencia,setReferencia,comprobanteUri,setComprobanteUri,fecha,guardando,resultado,errorMonto,valido,confirmar,cargar};
}

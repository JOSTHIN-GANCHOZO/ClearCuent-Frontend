import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { anularAbonoLocal, listarCreditos, obtenerCredito, type CreditoDetalle } from '@/db/abonos.repository';
import { consumirAbonoRegistrado } from '@/features/abonos/estadoAbono';
import { esErrorSinConexion, observarConexion } from '@/services/conexion.service';
import { sincronizarCuenta } from '@/sync/coordinadorSync.service';

export function useListaCreditosViewModel() {
  const [creditos,setCreditos]=useState<CreditoDetalle[]>([]); const [cargando,setCargando]=useState(true); const [error,setError]=useState(false);
  const cargar=useCallback(async()=>{setCargando(true);setError(false);try{setCreditos(await listarCreditos());}catch{setError(true);}finally{setCargando(false);}},[]);
  useEffect(()=>{void Promise.resolve().then(cargar);},[cargar]); return {creditos,cargando,error,cargar};
}

// RF-24/RF-49: el detalle se limita a consultar; el registro vive en su propia pantalla.
export function useAbonoViewModel(ventaId: string) {
  const [credito,setCredito]=useState<CreditoDetalle|null>(null);
  const [online,setOnline]=useState(true);
  const [cargando,setCargando]=useState(true);
  const [errorCarga,setErrorCarga]=useState(false);
  const [sincronizando,setSincronizando]=useState(false);
  const [errorSync,setErrorSync]=useState(false);
  const [sincronizado,setSincronizado]=useState(false);
  const [avisoAbono,setAvisoAbono]=useState(false);
  const [anulando,setAnulando]=useState(false);
  const [errorAnular,setErrorAnular]=useState<string|null>(null);
  const enAnulacion=useRef(false);
  const enCurso=useRef(false);
  const montado=useRef(true);

  useEffect(()=>()=>{montado.current=false;},[]);

  const cargar=useCallback(async()=>{
    try{
      const detalle=await obtenerCredito(ventaId);
      if(!montado.current) return;
      setCredito(detalle); setErrorCarga(detalle===null);
    }catch{
      // Una lectura local fallida no significa que la sincronización haya fallado.
      if(montado.current) setErrorCarga(true);
    }finally{
      if(montado.current) setCargando(false);
    }
  },[ventaId]);

  const sincronizar=useCallback(async()=>{
    if(enCurso.current) return;
    enCurso.current=true;
    if(montado.current){setSincronizando(true);setErrorSync(false);}
    try{
      // RF-49: única entrada de sincronización; el coordinador encadena clientes y ventas.
      const resultado=await sincronizarCuenta();
      if(!montado.current) return;
      if(resultado.estado==='sinConexion') setOnline(false);
      else if(resultado.estado!=='ok' && resultado.estado!=='parcial') setErrorSync(true);
      if(resultado.estado==='ok' || resultado.estado==='parcial'){
        await cargar();
        if(montado.current){setSincronizado(true);setOnline(true);}
      }
    }catch(error){
      if(!montado.current) return;
      // RF-49: sin respuesta del servidor es falta de red, no un fallo de sincronización.
      if(esErrorSinConexion(error)) setOnline(false); else setErrorSync(true);
    }finally{
      enCurso.current=false;
      if(montado.current) setSincronizando(false);
    }
  },[cargar]);

  useEffect(()=>observarConexion((estado)=>setOnline(estado!=='desconectado')),[]);

  useEffect(()=>{
    if(!sincronizado) return;
    const t=setTimeout(()=>setSincronizado(false),3000);
    return ()=>clearTimeout(t);
  },[sincronizado]);

  useEffect(()=>{
    if(!avisoAbono) return;
    const t=setTimeout(()=>setAvisoAbono(false),5000);
    return ()=>clearTimeout(t);
  },[avisoAbono]);

  useFocusEffect(useCallback(()=>{
    if(consumirAbonoRegistrado()) setAvisoAbono(true);
    void cargar();
    if(online) void sincronizar();
  },[cargar,online,sincronizar]));

  const anularAbono=useCallback(async(abonoId:string,motivo:string):Promise<boolean>=>{
    const limpio=motivo.trim();
    if(!limpio){setErrorAnular('Ingresa el motivo de anulación.');return false;}
    if(enAnulacion.current) return false;
    enAnulacion.current=true;
    if(montado.current){setAnulando(true);setErrorAnular(null);}
    try{
      await anularAbonoLocal(abonoId,limpio);
      await cargar();
      if(online) void sincronizar();
      return true;
    }catch{
      if(montado.current) setErrorAnular('No pudimos anular el abono.');
      return false;
    }finally{
      enAnulacion.current=false;
      if(montado.current) setAnulando(false);
    }
  },[cargar,online,sincronizar]);

  return {credito,cargando,errorCarga,online,sincronizando,errorSync,sincronizado,avisoAbono,anulando,errorAnular,setErrorAnular,cargar,sincronizar,anularAbono};
}

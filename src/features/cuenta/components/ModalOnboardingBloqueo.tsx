import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  MINUTOS_INACTIVIDAD_DEFECTO,
  OPCIONES_INACTIVIDAD_MINUTOS,
} from '@/services/bloqueoLocal.service';
import { IconoHuella } from '@/shared/components/IconoHuella';
import { Boton } from '@/shared/components/ui/Boton';
import { HojaInferior } from '@/shared/components/ui/HojaInferior';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PaletaTema } from '@/shared/theme/tema';

type ModalOnboardingBloqueoProps = {
  visible: boolean;
  onActivar: (minutosInactividad: number) => Promise<{ ok: boolean; error?: string }>;
  onOmitir: () => Promise<void>;
};

export function ModalOnboardingBloqueo({
  visible,
  onActivar,
  onOmitir,
}: ModalOnboardingBloqueoProps) {
  const { tema } = useTema();
  const styles = useMemo(() => crearEstilos(tema), [tema]);
  const [minutos, setMinutos] = useState<number>(MINUTOS_INACTIVIDAD_DEFECTO);
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const manejarActivar = async () => {
    if (procesando) return;
    setProcesando(true);
    setError(null);
    try {
      const res = await onActivar(minutos);
      if (!res.ok) {
        setError(res.error ?? 'No se confirmó tu identidad. Intenta de nuevo o configúralo luego en Perfil.');
      }
    } finally {
      setProcesando(false);
    }
  };

  const manejarOmitir = async () => {
    if (procesando) return;
    setProcesando(true);
    try {
      await onOmitir();
    } finally {
      setProcesando(false);
    }
  };

  return (
    <HojaInferior
      onCerrar={() => void manejarOmitir()}
      pie={
        <View style={styles.pie}>
          <Boton
            cargando={procesando}
            deshabilitado={procesando}
            icono={<IconoHuella color="#FFFFFF" size={18} />}
            onPress={() => void manejarActivar()}
            titulo="Activar huella o PIN"
          />
          <Boton
            deshabilitado={procesando}
            onPress={() => void manejarOmitir()}
            titulo="Ahora no, configurar después"
            variante="fantasma"
          />
        </View>
      }
      titulo="Protege tu negocio"
      visible={visible}
    >
      <View style={styles.cuerpo}>
        <View style={styles.iconoContenedor}>
          <IconoHuella color={tema.primario} size={40} />
        </View>

        <Text style={styles.descripcion}>
          Activa el bloqueo rápido con tu huella, rostro o PIN para que nadie pueda ver tus saldos,
          ventas o clientes si prestas o dejas tu celular.
        </Text>

        <Text style={styles.etiqueta}>Bloquear tras inactividad</Text>
        <View style={styles.opciones}>
          {OPCIONES_INACTIVIDAD_MINUTOS.map((opcion) => {
            const activo = minutos === opcion;
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: activo }}
                disabled={procesando}
                key={opcion}
                onPress={() => setMinutos(opcion)}
                style={[
                  styles.chip,
                  {
                    borderColor: activo ? tema.primario : tema.borde,
                    backgroundColor: activo ? tema.acentoSuaveTab : tema.superficie,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.chipTexto,
                    { color: activo ? tema.primario : tema.textoPrincipal },
                  ]}
                >
                  {opcion} min
                </Text>
              </Pressable>
            );
          })}
        </View>

        {error ? (
          <View style={styles.cajaError}>
            <Text accessibilityLiveRegion="assertive" style={styles.textoError}>
              {error}
            </Text>
          </View>
        ) : null}
      </View>
    </HojaInferior>
  );
}

function crearEstilos(tema: PaletaTema) {
  return StyleSheet.create({
    cuerpo: {
      alignItems: 'center',
      gap: espaciado.md,
    },
    iconoContenedor: {
      width: 76,
      height: 76,
      borderRadius: 38,
      backgroundColor: tema.acentoSuaveTab,
      borderWidth: 1.5,
      borderColor: tema.primario,
      alignItems: 'center',
      justifyContent: 'center',
    },
    descripcion: {
      ...tipografia.cuerpo,
      color: tema.textoSecundario,
      textAlign: 'center',
    },
    etiqueta: {
      ...tipografia.etiqueta,
      color: tema.textoPrincipal,
      alignSelf: 'flex-start',
      marginTop: espaciado.xs,
    },
    opciones: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: espaciado.xs,
      alignSelf: 'stretch',
    },
    chip: {
      borderRadius: radios.pill,
      borderWidth: 1,
      paddingHorizontal: espaciado.md,
      paddingVertical: 8,
    },
    chipTexto: {
      ...tipografia.apoyo,
      fontWeight: '600',
    },
    cajaError: {
      backgroundColor: tema.errorFondo,
      borderRadius: radios.md,
      paddingHorizontal: espaciado.md,
      paddingVertical: espaciado.sm,
      alignSelf: 'stretch',
    },
    textoError: {
      ...tipografia.apoyo,
      color: tema.error,
      textAlign: 'center',
    },
    pie: {
      gap: espaciado.xs,
    },
  });
}

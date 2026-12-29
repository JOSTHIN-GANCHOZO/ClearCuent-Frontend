import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { formatearDinero } from '@/shared/dinero';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { Halos } from '@/shared/components/ui/Fondo';
import { Tarjeta } from '@/shared/components/ui/Tarjeta';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PreferenciaTema } from '@/shared/theme/tema';

const OPCIONES: { clave: PreferenciaTema; titulo: string; detalle: string; icono: 'sol' | 'luna' | 'celular' }[] = [
  { clave: 'claro', titulo: 'Claro', detalle: 'Limpio y luminoso', icono: 'sol' },
  { clave: 'oscuro', titulo: 'Oscuro', detalle: 'Cómodo con poca luz', icono: 'luna' },
  { clave: 'sistema', titulo: 'Sistema', detalle: 'Sigue la configuración del teléfono', icono: 'celular' },
];

export function TemaScreen() {
  const { modo, modoResuelto, tema, cambiarModo, movimientoReducido } = useTema();
  const [opacidadTransicion] = useState(() => new Animated.Value(1));
  const modoPrevioRef = useRef(modoResuelto);
  const animRef = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    if (modoPrevioRef.current === modoResuelto) return;
    modoPrevioRef.current = modoResuelto;
    animRef.current?.stop();
    if (movimientoReducido) {
      opacidadTransicion.setValue(1);
      return;
    }
    opacidadTransicion.setValue(0.92);
    const anim = Animated.timing(opacidadTransicion, {
      toValue: 1,
      duration: 210,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animRef.current = anim;
    anim.start();
    return () => anim.stop();
  }, [modoResuelto, movimientoReducido, opacidadTransicion]);

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.seguro, { backgroundColor: tema.fondo }]}>
      <Halos />
      <ScrollView contentContainerStyle={styles.contenido} showsVerticalScrollIndicator={false}>
        <Animated.View style={{ opacity: opacidadTransicion }}>
          <Pressable
            accessibilityLabel="Volver a perfil"
            accessibilityRole="button"
            onPress={() => router.back()}
            style={({ pressed }) => [
              styles.volver,
              { backgroundColor: tema.superficieElevada, borderColor: tema.borde },
              pressed && styles.volverPresionado,
            ]}
          >
            <View style={styles.volverIcono}>
              <IconoLinea color={tema.primario} nombre="chevron" size={17} />
            </View>
            <Text style={[styles.volverTexto, { color: tema.primario }]}>Perfil</Text>
          </Pressable>
          <Text accessibilityRole="header" style={[styles.titulo, { color: tema.textoPrincipal }]}>
            Apariencia
          </Text>
          <Text style={[styles.subtitulo, { color: tema.textoSecundario }]}>
            Elige cómo quieres ver ClearCuent.
          </Text>

        <Tarjeta estilo={styles.preview}>
          <View style={styles.previewFila}>
            <View style={[styles.previewIcono, { backgroundColor: tema.mentaClaro }]}>
              <IconoLinea color={tema.primario} nombre="wallet" size={18} />
            </View>
            <View style={styles.previewTexto}>
              <Text style={[styles.previewEtiqueta, { color: tema.textoSecundario }]}>
                Saldo por cobrar
              </Text>
              <Text style={[styles.previewValor, { color: tema.textoPrincipal }]}>
                {formatearDinero(128000)}
              </Text>
            </View>
            <View style={[styles.previewPildora, { backgroundColor: tema.mentaClaro }]}>
              <Text style={[styles.previewPildoraTexto, { color: tema.primario }]}>
                {modoResuelto === 'oscuro' ? 'Oscuro' : 'Claro'}
              </Text>
            </View>
          </View>
          <Text style={[styles.previewNota, { color: tema.textoSecundario }]}>
            Vista previa del tema activo.
          </Text>
        </Tarjeta>

        <View style={styles.lista}>
          {OPCIONES.map((opcion) => {
            const activa = modo === opcion.clave;
            return (
              <Pressable
                accessibilityLabel={`Tema ${opcion.titulo}`}
                accessibilityRole="radio"
                accessibilityState={{ checked: activa }}
                key={opcion.clave}
                onPress={() => cambiarModo(opcion.clave)}
                style={({ pressed }) => [
                  styles.opcion,
                  {
                    backgroundColor: tema.superficieElevada,
                    borderColor: activa ? tema.primario : tema.borde,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                <View style={[styles.opcionIcono, { backgroundColor: tema.mentaClaro }]}>
                  <IconoLinea color={tema.primario} nombre={opcion.icono} size={18} />
                </View>
                <View style={styles.opcionTexto}>
                  <Text style={[styles.opcionTitulo, { color: tema.textoPrincipal }]}>
                    {opcion.titulo}
                  </Text>
                  <Text style={[styles.opcionDetalle, { color: tema.textoSecundario }]}>
                    {opcion.detalle}
                  </Text>
                </View>
                <View
                  style={[
                    styles.radio,
                    {
                      backgroundColor: activa ? tema.mentaClaro : 'transparent',
                      borderColor: activa ? tema.primario : tema.borde,
                    },
                  ]}
                >
                  {activa ? (
                    <View style={[styles.radioPunto, { backgroundColor: tema.primario }]} />
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
        </Animated.View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  seguro: { flex: 1 },
  contenido: { paddingHorizontal: espaciado.lg, paddingTop: espaciado.sm, paddingBottom: espaciado.xxhuge },
  volver: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    borderRadius: radios.pill,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 4,
    marginBottom: espaciado.sm,
    minHeight: 44,
    paddingHorizontal: 12,
  },
  volverPresionado: { opacity: 0.72 },
  volverIcono: { transform: [{ rotate: '180deg' }] },
  volverTexto: { ...tipografia.cuerpo, fontWeight: '700' },
  titulo: { ...tipografia.titulo, fontWeight: '800', letterSpacing: -0.5 },
  subtitulo: { ...tipografia.apoyo, marginTop: 4 },
  preview: { marginTop: espaciado.lg },
  previewFila: { alignItems: 'center', flexDirection: 'row' },
  previewIcono: {
    alignItems: 'center',
    borderRadius: radios.md,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  previewTexto: { flex: 1, marginLeft: espaciado.md },
  previewEtiqueta: { ...tipografia.etiqueta, fontWeight: '700' },
  previewValor: { ...tipografia.titulo, fontWeight: '800', marginTop: 2 },
  previewPildora: { borderRadius: radios.pill, paddingHorizontal: 10, paddingVertical: 5 },
  previewPildoraTexto: { fontSize: 10, fontWeight: '800' },
  previewNota: { ...tipografia.micro, marginTop: espaciado.md },
  lista: { gap: espaciado.md, marginTop: espaciado.xl },
  opcion: {
    alignItems: 'center',
    borderRadius: radios.xl,
    borderWidth: 1.5,
    flexDirection: 'row',
    padding: espaciado.lg,
  },
  opcionIcono: {
    alignItems: 'center',
    borderRadius: radios.md,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  opcionTexto: { flex: 1, marginLeft: espaciado.md },
  opcionTitulo: { ...tipografia.cuerpoGrande, fontWeight: '800' },
  opcionDetalle: { ...tipografia.etiqueta, marginTop: 2 },
  radio: {
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1.5,
    height: 24,
    justifyContent: 'center',
    width: 24,
  },
  radioPunto: { borderRadius: 5, height: 10, width: 10 },
});

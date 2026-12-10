import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { formatearDinero } from '@/shared/dinero';
import { IconoLinea } from '@/shared/components/IconoLinea';
import { EncabezadoPantalla } from '@/shared/components/ui/Encabezado';
import { Halos } from '@/shared/components/ui/Fondo';
import { Tarjeta } from '@/shared/components/ui/Tarjeta';
import { useTema } from '@/shared/theme/TemaContext';
import { espaciado, radios, tipografia, type PreferenciaTema } from '@/shared/theme/tema';

const OPCIONES: { clave: PreferenciaTema; titulo: string; detalle: string; icono: 'panel' | 'perfil' | 'reloj' }[] = [
  { clave: 'claro', titulo: 'Claro', detalle: 'Limpio y luminoso', icono: 'panel' },
  { clave: 'oscuro', titulo: 'Oscuro', detalle: 'Cómodo con poca luz', icono: 'perfil' },
  { clave: 'sistema', titulo: 'Sistema', detalle: 'Sigue la configuración del teléfono', icono: 'reloj' },
];

export function TemaScreen() {
  const { modo, modoResuelto, tema, cambiarModo } = useTema();

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.seguro, { backgroundColor: tema.fondo }]}>
      <Halos />
      <ScrollView contentContainerStyle={styles.contenido} showsVerticalScrollIndicator={false}>
        <EncabezadoPantalla subtitulo="Elige cómo quieres ver ClearCuent." titulo="Apariencia" />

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
                    borderWidth: activa ? 1.5 : 1,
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
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  seguro: { flex: 1 },
  contenido: { paddingHorizontal: espaciado.lg, paddingTop: espaciado.md, paddingBottom: espaciado.xxhuge },
  preview: { marginTop: espaciado.xl },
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

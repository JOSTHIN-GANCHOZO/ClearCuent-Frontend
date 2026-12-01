import { z } from 'zod';

// Enmienda A3/RF-04: la identidad procede de la sesión; el formulario solo pide contraseña.
export const recuperacionPerfilSchema = z.object({
  contrasena: z.string().min(1, 'Ingresa tu contraseña.'),
});

export type RecuperacionPerfilForm = z.infer<typeof recuperacionPerfilSchema>;

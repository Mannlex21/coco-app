# Pruebas a futuro: correo, verificación y recuperar contraseña

Separado de `test.md` el 10-Dic-2026 (decisión del dueño). **No se prueba ahora** y el tester no debe tomar estas filas.

## Por qué se pospone
- El SMTP integrado de Supabase tiene un límite muy bajo de correos por hora. Con "Confirm email" activo el registro devolvía 429 ("Demasiados intentos") y «Enviar código» de recuperar contraseña falla (L-40, probablemente el mismo límite).
- Supabase rechaza correos de dominio `example.com` en este entorno (usar `@coco.test` no basta para el envío).
- Para probarlo hace falta un SMTP propio (p. ej. Mailtrap sandbox para pruebas y Resend/Brevo en producción) y subir el límite en Authentication → Rate Limits.

## Ya preparado
- `agents/tools/confirm-link.ps1 <client|business|driver> <correo> [magiclink|recovery]`: genera el enlace de verificación con la API admin (clave `SECRET_KEY=` en `coco-app/TEST_ACCOUNTS.local.md`) y lo abre en el emulador. Solo con correos ya registrados en la app (con uno inexistente crea un usuario sin perfil).
- Migración 8500: borrar una cuenta de Auth ya no falla por `users_id_fkey`.
- Redirect URLs de Auth ya incluyen `coco-client://**`, `coco-business://**`, `coco-driver://**`.
- app-admin no tiene `scheme` en `app.json` (no recibe enlaces).

## Cuando se retome
1. Configurar SMTP propio y subir el límite de correos.
2. Activar "Confirm email" en Authentication → Providers → Email.
3. Mover estas filas de vuelta a `test.md` (S01) y reactivar la regla de `agents/prompts/tester.md`.
4. Revisar también S10-AUTH1 y S10-AUTH2 (enumeración y rate limit de recuperar contraseña), que se siguen probando en `test.md` sin la parte de correo.
5. Antes de publicar en tienda: SMTP real de producción.

## Casos

| ID | Tipo | Caso | Esperado | Capa | Estado |
|---|---|---|---|---|---|
| S01-HP3 | HP | Recuperar contraseña con código de 6 dígitos (correo real) | Código llega, cambia la contraseña, entra | UI | ⬜ |
| S01-NEG2 | NEG | Correo no confirmado | Mensaje en español | UI | 🟡 BLOQUEADO 09-Dic: el registro de cliente entra directo a la app (sin paso de confirmación), así que no se puede crear una cuenta no confirmada desde la app; requiere confirmación de correo activada en Auth. 10-Dic (reintento): `qa-verif1@example.com` y `qa-verif1@coco.test` → Supabase "Email address ... is invalid" (mensaje UI genérico "Ocurrió un problema al registrarte."); `cliente.verif1@coco.test` → "Demasiados intentos" (rate limit de correo de Auth). Pendiente: reintentar registro cuando pase el límite y luego `confirm-link.ps1 client <correo>` |
| S01-NEG5 | NEG | Código de recuperación incorrecto, vencido y reutilizado | Rechazado cada vez | UI | 🟡 BLOQUEADO 09-Dic: el caso necesita el código de 6 dígitos que llega por correo real; el tester no tiene acceso al buzón de cuentas de prueba (solo SQL/Dashboard). Intento 09-Dic: «Enviar código» con cliente.citas@coco.test → "No pudimos enviar el código. Inténtalo de nuevo." (2 veces); no llega código, así que no se puede probar código correcto/incorrecto/vencido/reutilizado. Ver L-40 |

## Bug asociado

| ID | Origen | Sev. | Dónde | Descripción | Esperado | Actual / nota | Estado |
|---|---|---|---|---|---|---|---|
| L-40 | Tester 09-Dic (S01-NEG5 / S01-HP3) | Alta | app-client `¿Olvidaste tu contraseña?` (Recuperar contraseña) | «Enviar código» falla siempre con "No pudimos enviar el código. Inténtalo de nuevo." y no llega correo con código. Pasos: login → ¿Olvidaste tu contraseña? → Correo electrónico: cliente.citas@coco.test → Enviar código | Código enviado a la cuenta; pantalla para ingresar código | Mensaje de error tras cada intento (2 de 2). Posible causa de entorno (SMTP/plantilla Reset Password, ver S00-8, o límite de envíos de Auth), por verificar; no se confirmó desde el backend | Sin stopper: el login normal funciona. |

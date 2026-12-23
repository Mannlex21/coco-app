# send-push

Edge Function que reenvía las notificaciones a Expo Push (FCM en Android, APNs en iOS).
La invoca la base de datos (`public.send_push`), no las apps.

## Puesta en marcha (una vez)

1. Elige un secreto largo y aleatorio (`SECRET`).
2. `npx supabase secrets set PUSH_FUNCTION_SECRET=<SECRET>`
3. `npx supabase functions deploy send-push --no-verify-jwt`
4. Aplica la migración `20260101000600_push_notifications.sql` (`npx supabase db push`).
5. En el SQL Editor, guarda la URL y el secreto en Vault:
   ```sql
   select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/send-push', 'push_function_url');
   select vault.create_secret('<SECRET>', 'push_function_secret');
   ```
   Sin estos dos secretos `send_push()` no envía nada y solo registra un WARNING.

## Requisitos para que lleguen a Android

- `google-services.json` en cada app (la compilación lo lee) **y** la clave de cuenta de servicio de FCM v1 cargada en EAS (`eas credentials`). Sin la segunda, Expo responde `InvalidCredentials` y se registra en los logs de esta función (`MismatchSenderId` = el token viene de otro proyecto de Firebase).
- Cada app (cada `projectId` de EAS) necesita su propia clave FCM v1. Si un envío junta tokens de varias apps, Expo responde `PUSH_TOO_MANY_EXPERIENCE_IDS`; la función lo parte por proyecto y reintenta cada grupo, así que no hay que hacer nada. `DeviceNotRegistered` = token viejo (se borra solo): el usuario debe abrir su app una vez para registrar uno nuevo.
- No funcionan en Expo Go para Android: hace falta un build de desarrollo.
- Opcional: `npx supabase secrets set EXPO_ACCESS_TOKEN=<token>` si la cuenta de Expo tiene la seguridad mejorada de push. Las ofertas (`channelId "offers"`) caducan a los 2 min (`ttl`); el resto, a las 24 h.
- Desde la app: Perfil → Notificaciones → "Enviar notificación de prueba" (`send_test_push()`).

## Navegadores (Web Push)

En este orden:

1. `npx web-push generate-vapid-keys` (una sola vez; la privada no se sube al repositorio).
2. `npx supabase secrets set VAPID_PUBLIC_KEY=<publica> VAPID_PRIVATE_KEY=<privada>`
3. `npx supabase functions deploy send-push --no-verify-jwt`
4. Aplica la migración `20260101019300_web_push.sql`.
5. Agrega `EXPO_PUBLIC_VAPID_PUBLIC_KEY=<publica>` al `.env` de cada app y publica la web (`npm run deploy:web`).

En iPhone solo llegan si la página se instala como app, que aún no está preparado.

## Comprobar

```sql
select public.send_push(array['<user uuid>']::uuid[], 'Prueba', 'Hola', '{}'::jsonb);
select * from net._http_response order by created desc limit 5;
```

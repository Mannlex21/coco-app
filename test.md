# Plan de pruebas QA — Coco

> Creado: 07-Dic-2026. Documento vivo: cada sesión actualiza el estado de sus casos y el registro de bugs.
> Fuentes: `COCO_PROJECT.md`, `AI_PROJECT_CONTEXT.md`, `README.md`, `TEST_ACCOUNTS.local.md`, el seed `supabase/seeds/test_data_full.sql` (ver 4b), migraciones `0000`–`4900` (en especial `4500`) y la memoria del proyecto.

---

## 1. Rol y reglas del tester

Analizo el módulo del escenario en curso y actúo como QA Engineer:

1. Identificar el framework de pruebas del proyecto. Hoy: **solo `app-driver` tiene Jest** (14 pruebas, `npm test`). `app-client`, `app-business`, `app-admin` y `shared` no tienen pruebas automáticas; el backend se ha probado con SQL en transacción con `rollback`.
2. Listar los casos críticos (happy path, edge cases, entradas inválidas y errores).
3. Crear o actualizar el archivo de pruebas siguiendo el estilo del repo (cuando el caso sea automatizable).
4. Ejecutar el comando de test del proyecto y verificar.
5. **Si detecto un bug real en el código fuente, me detengo y lo explico en el registro de bugs (sección 9). No altero código de producción sin permiso.**

Reglas adicionales:

- No ejecuto nada destructivo (seed `test_data_full.sql` borra TODOS los datos, `db push`, borrados) sin confirmación expresa.
- Contraseñas y datos personales de `TEST_ACCOUNTS.local.md` no se copian a este archivo (se sube a git).
- Un caso solo pasa a ✅ con evidencia (salida SQL, respuesta de la API o captura/descripción de pantalla).

---

## 2. Convenciones

**Tipos de caso**

| Sigla | Tipo | Qué busca |
|---|---|---|
| HP | Happy Path | El flujo ideal funciona de punta a punta |
| EC | Edge Case | Uso válido pero inusual (vacíos, máximos, emojis, un solo elemento) |
| NEG | Negative | Entrada o acción inválida: debe rechazarse con mensaje claro |
| SAD | Sad Path | Flujo válido que termina mal para el usuario (rechazo, vencimiento, sin repartidor) y debe manejarse bien |
| COR | Corner Case | Dos condiciones raras a la vez |
| ERR | Error Handling | La app/servidor se recupera de un fallo (sin red, 500, timeout) |
| EXC | Exception | Dato inesperado o estado imposible (NULL, `(0,0)`, fila huérfana) |
| BVA | Boundary Value | Justo debajo, en y justo encima del límite |
| SEC | Security | Acceso indebido, manipulación de montos, fuga de datos |
| AUTH | Auth | Sesión, roles, suspensiones, tokens |
| CON | Concurrency / Race | Dos actores o dos toques a la vez |
| INV | Invariante | Una regla que debe cumplirse siempre (p. ej. el ledger cuadra con el saldo) |

**Capa de prueba**: `[UI]` app en dispositivo/emulador · `[API]` llamada directa a PostgREST/RPC con el token de una cuenta de prueba · `[SQL]` transacción con rollback · `[UNIT]` Jest.

**Estado**: ⬜ pendiente · ✅ pasó · ❌ falló (ver BUG-nn) · ⚠️ bloqueado · ➖ no aplica · 🟡 parcial (lo verificado y lo pendiente están en la bitácora).

**Cuentas**: las de `TEST_ACCOUNTS.local.md` (correos `@coco.test`).

---

## 3. Mapa de sesiones

Cada sesión prueba un escenario. Orden sugerido: primero lo que mueve dinero y el pedido, luego seguridad y concurrencia, al final lo periférico.

| Sesión | Escenario | Apps | Prioridad | Estado |
|---|---|---|---|---|
| S00 | Preparación del entorno (migraciones, datos, builds) | — | Bloqueante | ⬜ |
| S01 | Cuentas, autenticación y roles | todas | Alta | ⬜ |
| S02 | Pedido a domicilio de punta a punta (cliente → negocio → repartidor) | client, business, driver | Crítica | ⬜ |
| S03 | Modelo de envío, cuota y saldo (migración 4500) | client, business, driver, admin | Crítica | ⬜ |
| S04 | Carrito, checkout y reglas del catálogo | client, business | Alta | ⬜ |
| S05 | Repartidores propios y asignación (código, invitación, pausa, horario, límites, ofertas) | business, driver | Alta | ⬜ |
| S06 | Recoger en tienda y citas con apartado | client, business | Alta | ⬜ |
| S07 | Mandados y fletes (tarifa, contraoferta, adelanto, vehículos) | client, driver | Media | ⬜ |
| S08 | Negocio: alta, aprobación, estados, horarios, perfil | business, admin | Alta | ⬜ |
| S09 | App Admin | admin | Alta | ⬜ |
| S10 | Seguridad y RLS (ataque directo a la API) | backend | Crítica | ⬜ |
| S11 | Concurrencia y race conditions | backend + apps | Crítica | ⬜ |
| S12 | Notificaciones push y bandeja | todas | Media | ⬜ |
| S13 | Resiliencia: sin red, segundo plano, Realtime, sesión vencida | todas | Media | ⬜ |
| S14 | Cuenta: eliminar, anonimizar, privacidad; UI (oscuro, teclado, textos largos) | todas | Media | ⬜ |

---

## 4. Alcance y pendientes conocidos (no reportar como bug)

Según la documentación, esto aún no existe o está diferido. Se anota si se observa, pero no cuenta como fallo:

- OTP por SMS y "1 número = 1 cuenta": hoy es correo + contraseña (y Google).
- Pagos electrónicos, % de comisión (valen 0), cobro automático y suspensión automática por deuda de **negocios**.
- Tracking GPS, chat por pedido, mapa. `businesses.location` y `orders.delivery_location` se guardan en `(0,0)`: el mapa cae a texto.
- El PIN de entrega lo decide cada negocio (migración 7000, R20) y el negocio puede liberarlo (R21); `delivery_pin_required()` queda en `true` solo por compatibilidad con APK viejos.
- Cancelar pedidos de envío/recoger por parte del cliente: **feature futura** por decisión del dueño (08-Dic-2026); hoy la base no lo permite (solo citas y mandados). Documentada en `COCO_PROJECT.md`.
- Recordatorio de cita y de pago de apartado; calificar mandados.
- Push en iOS; Expo Go no recibe push remotas en Android.
- Textos legales sin revisión de abogado; número de WhatsApp de soporte vacío; cambiar correo de la cuenta.
- Dashboard: calificación/fee de plataforma parciales; cálculo sobre los últimos 200 pedidos.
- Firebase legado en el código (no es el backend).

---

## 4b. Datos del seed (`supabase/seeds/test_data_full.sql`) y cómo condicionan las pruebas

Leído completo el 07-Dic-2026. Lo que importa para probar:

| Tema | Hecho en el seed | Consecuencia para las pruebas |
|---|---|---|
| Migraciones requeridas | Inserta `delivery_mode`, `free_shipping_min/sponsor`, `driver_fee`, `user_roles`, `order_reviews.title`, `address_parts` | Una base con este seed cargado ya tiene **4500, 4600, 4800 y 4900** (contradice la memoria que decía que la 4500 no estaba aplicada; confirmar en S00-1) |
| Volumen | 18 negocios, 17 dueños (`negocio.multi` tiene 2), 6 clientes, 7 repartidores, ~40 pedidos y 3 mandados, `admin@coco.test` | Contraseña única para todas las cuentas |
| Multi-rol | `cliente.frecuente` también es **repartidor activo** (sin vehículo ni disponibilidad); `cliente.activo` es repartidor **suspendido por rol**; `repartidor.nuevo` es cliente **suspendido por rol** | Cubre S01-AUTH1/AUTH4 sin preparar nada |
| Modo de reparto | **Todos** los negocios tienen `delivery_mode = 'both'` | No hay negocio `own` ni `independent`: S03-HP1, S03-NEG1 y S03-NEG2 requieren un `UPDATE` de preparación (con `coco.business_admin`) |
| Envío gratis | Solo Taquería (`free_shipping_min` 300, lo absorbe el negocio) y Pizzería (250, **patrocina Coco**). El resto es `NULL` | S03-HP6/HP7 sirven tal cual; BVA con 300 y 250 |
| Zona horaria | Todos `America/Mazatlan` (Pacífico) | Coherente con Nayarit. **Pero** el tope semanal del patrocinio usa `America/Mexico_City` (código de `orders_settle_delivered`): desfase real de 1 h → S03-COR5 pasa de hipótesis a **hallazgo de diseño** a validar |
| Pedidos históricos | Se insertaron con `orders_check_business` y `orders_price` **desactivados**: `delivery_cost` = costo propio del negocio, `driver_fee` = ese costo y `platform_fee` = 5 fijo; no pasaron por `orders_settle_delivered` | No reflejan el modelo 4500 (modo `both` cobraría `delivery_base_fee`). Las invariantes del ledger solo se pueden verificar **a partir del saldo inicial** (un asiento `charge` = `weeklyDebt`), no sumando pedidos viejos |
| Cuenta regresiva | Los pedidos `pending` de envío tienen `expires_at` a **30–40 min**, no a 10 | Para probar el vencimiento de 10 min hay que crear un pedido nuevo |
| Estados que se desvanecen | Las 3 citas `pending` (Estilo, Servicio Técnico Ramos, Academia) nacen con `deposit_due_at` **ya vencido** | `expire_unpaid_deposits` (cron cada minuto) debería cancelarlas casi al cargar: verificar y, si se necesitan, crear citas nuevas |
| Presencia | `driver_presence.last_seen_at = now()` de d1, d2 y d5 | Dejan de recibir ofertas a los 10 min y pasan a Fuera de línea a los 30 min si la app de driver no manda latidos (S05-BVA5) |
| Horarios y el día de la semana | Hoy es **lunes**: Pizzería cierra los lunes; Estilo y Foto Estudio cierran domingo y lunes; Taquería cierra los martes. `isOpen` se siembra fijo (`autoSchedule` solo actúa en transiciones) | El estado "abierto" tras cargar puede no coincidir con el horario; las citas necesitan probarse en un día en que el negocio abra |
| Coordenadas | Negocios y direcciones de clientes tienen **coordenadas reales** (no `(0,0)`) | La tarifa por km se puede probar (S03-BVA3); `(0,0)` (S03-EXC2) hay que forzarlo |
| `platform_settings` | El seed solo ajusta mandados y citas. Valores: mandado simple 30 / con espera 60 / documentos 35 / flete 200, adelanto máx. 800, espera 30 min, 3 abiertos por cliente, **`driver_max_vehicles` 3**, comisión de citas 8 % (mín. 10), apartado mínimo 30, cargo por cancelar 50 %, **gracia de cancelación 120 min**, **reembolso máx. 3 días**, reporte tras 48 h, **faltas: 3 en 14 días** | Los de la 4500 quedan en los valores por defecto de la migración: `delivery_base_fee` 20, `delivery_included_km` 3, `delivery_fee_per_km` 0, `fee_order_fixed` 5, `fee_order_percent` 0, `coco_sponsor_enabled` 1, `coco_sponsor_weekly_cap` 300. Confirmar los vigentes (S00-6) |
| Texto vs. regla | El comentario del seed dice "cancelación gratis hasta X minutos **antes**"; `COCO_PROJECT.md` dice gratis durante X minutos **después de aceptarla** | Ambigüedad de regla → se resuelve en S06-BVA5 y se anota |
| Datos ficticios | `rating` y `totalOrders` de los negocios son inventados; las reseñas insertadas hacen que el trigger recalcule `rating` | Calificación mostrada ≠ valor sembrado: no es bug |
| Documentación vieja | `TEST_ACCOUNTS.local.md` aún menciona liquidaciones de repartidores y `admin_pending_settlements` (eliminadas en la 4500) | No buscar esas pantallas |
| Dueños sin repartidores | Vínculos sembrados: Taquería–d2 (activo, 17:00–01:00, máx. 2), Pizzería–d2 (activo, sin horario, máx. 2), Taquería–d4 (pendiente), Café Brote–d6 (pausado, L–V 07–15). Autoasignación: Taquería y Pizzería a propios; solo Pizzería a independientes | Pedido `accepted` de Sofía en Taquería queda sin repartidor (la autoasignación solo corre al aceptar): sirve para asignar a mano |

Vehículos: d1 moto (en uso) + bici, d2 auto, d4 bici, d5 camioneta (en uso) + van, d6 moto, d7 moto (suspendido), d3 ninguno. Productos de interés: Taquería (salsa obligatoria, extras hasta 3, Coca-Cola máx. 6, Arroz con leche pausado, Frijoles agotados hoy), Pizzería (tamaño obligatorio, hasta 4 ingredientes, mínimo $150), Café Brote (Desayunos solo hasta las 12:00, Cheesecake agotado hoy), Panadería (pastel con sabor obligatorio), Ferretería (suspendida, mínimo $300, vehículo mínimo camioneta).

---

## 5. S00 — Preparación del entorno (bloqueante)

Sin esto las sesiones siguientes no son válidas.

| ID | Verificación | Cómo | Estado |
|---|---|---|---|
| S00-1 | ¿Qué migraciones están aplicadas? (la memoria dice que **4400 y 4500 no** lo estaban; 4900 sí; pero el seed actual exige ≥4900, ver 4b) | `npx supabase migration list --linked` | ⬜ |
| S00-2 | ¿El entorno de prueba es producción o uno aparte? | Confirmar con el dueño (P1) | ⬜ |
| S00-3 | `test_data_full.sql` cargado (borra todo) solo si el entorno es desechable | SQL Editor | ⬜ |
| S00-4 | Rol `admin` asignado a `admin@coco.test` (`update public.users set role='admin'`) | SQL | ⬜ |
| S00-5 | Build/APK a probar es **posterior** a la 4500 (los APK actuales son anteriores y fallan sin `delivery_quote`) | Revisar fecha del APK | ⬜ |
| S00-6 | Valores vigentes de `platform_settings` anotados (cuota, tarifa base, mínimos, topes) | `select * from platform_settings` | ⬜ |
| S00-7 | Edge Function `send-push` desplegada, secreto en Vault = secreto de la función | Dashboard | ⬜ |
| S00-8 | Plantilla "Reset Password" incluye `{{ .Token }}` | Dashboard → Auth → Email Templates | ⬜ |
| S00-9 | Redirects `coco-client://**`, `coco-business://**`, `coco-driver://**` configurados para Google | Dashboard → Auth | ⬜ |
| S00-10 | Dispositivos: 1 emulador Android + 1 físico (mínimo 2 apps abiertas a la vez para probar flujos entre roles) | — | ⬜ |
| S00-11 | `npm run typecheck`, `npm run lint` y `npm test` (app-driver) en verde como línea base | Terminal | ⬜ |
| S00-12 | Tras cargar el seed, anotar la hora y revisar qué estados cambiaron solos (citas `pending` vencidas, presencia de drivers, negocios abiertos/cerrados por horario) | SQL | ⬜ |
| S00-13 | Preparación SQL para S03: un negocio en modo `own`, otro `independent`; fijar `delivery_fee_per_km` > 0 para probar km | SQL | ⬜ |

**Entorno de ejecución de UI (montado el 07-Dic-2026):** un solo emulador Android (`emulator-5554`, AVD `coco`, Android 13 x86_64) con Expo Go (`host.exp.exponent`) y un Metro por app, todos con `npx expo start --go --port <puerto> --clear` **sin** `CI=1` (en modo CI Metro sirve un bundle viejo: el driver mostró el diseño anterior hasta reiniciarlo así).

| App | Puerto | URL para abrir en el emulador |
|---|---|---|
| app-client | 8081 | `exp://192.168.1.71:8081` |
| app-driver | 8082 | `exp://192.168.1.71:8082` |
| app-business | 8083 | `exp://192.168.1.71:8083` |
| app-admin | 8084 (sin levantar aún) | `exp://192.168.1.71:8084` |

Cambiar de app: `adb shell am start -a android.intent.action.VIEW -d "exp://192.168.1.71:<puerto>" host.exp.exponent` (la IP LAN puede cambiar; revisar con `ipconfig`). Capturas: `adb exec-out screencap -p > archivo.png` desde Bash (PowerShell corrompe el PNG). Limitaciones de Expo Go: sin push remotas (S12 necesita build de desarrollo) y los dos APK ya instalados (`com.mannlex21.coco_app.client` y `com.coco_app.business`) son anteriores a los cambios actuales, no se usan.

**Actualización 07-Dic (noche):** se abandonó Expo Go; los 4 APK release **x86_64** se compilaron en local con `build-apk.ps1 -Abi x86_64` (≈10 min cada uno, uno tras otro) y están instalados en `emulator-5554` (`com.mannlex21.coco_app.client|admin`, `com.coco_app.driver|business`). Para instalar un build firmado distinto hubo que desinstalar el dev build viejo de business (`INSTALL_FAILED_UPDATE_INCOMPATIBLE`). La base de Supabase es **de pruebas** (confirmado). Se corrigió `build-apk.ps1`: cuatro líneas tenían las secuencias de ruta con barra invertida + a / b convertidas en caracteres de control (rutas inválidas). Abrir una app: `adb shell monkey -p <paquete> -c android.intent.category.LAUNCHER 1`.

Observaciones del arranque: con la base recargada por el seed, las apps abren con `AuthApiError: Invalid Refresh Token` (sesión de un usuario que ya no existe). Caen bien al login; el aviso rojo es de LogBox en desarrollo. Anotado para S01-ERR2.

---

## 5b. Ruta de ejecución acordada (07-Dic-2026)

Las cuentas **se crean desde cada app** (registro real), una por variante, en lugar de usar las del seed. Con cada cuenta creada se prueban sus casos (happy path, edge, negativos, etc.) antes de pasar a la siguiente. Las cuentas del seed y sus negocios siguen en la base solo como datos de contexto para el cliente (catálogo para explorar); **no se vuelve a ejecutar el seed** porque borraría las cuentas QA.

**Cuentas QA** (correos `@coco.test`, contraseña única definida al registrar; confirmado el 07-Dic que Supabase acepta registros sin verificar correo):

| Cuenta | App | Variante | Qué ejercita |
|---|---|---|---|
| `qa.cliente@coco.test` | client | Único tipo | Explorar, carrito, pedido a domicilio, recoger, cita, mandado, direcciones, favoritos, reseñas |
| `qa.negocio.tienda@coco.test` | business | **Tienda** (giro de productos; envío + recoger) | Alta, aprobación, catálogo, extras, horarios, pedidos, reparto propio/independiente, envío gratis, saldo |
| `qa.negocio.servicios@coco.test` | business | **Servicios** (solo cita) | Servicios con duración y precio aproximado, apartado y datos bancarios, agenda, reprogramar, cierre con monto final, cancelaciones y reportes |
| `qa.driver.bici@coco.test` | driver | Bicicleta (sin placa) | Alta de vehículo sin placa, ofertas, límites |
| `qa.driver.moto@coco.test` | driver | Moto | Placa obligatoria, entrega estándar |
| `qa.driver.auto@coco.test` | driver | Auto | Rank, vehículo mínimo |
| `qa.driver.camioneta@coco.test` | driver | Camioneta | Fletes, `min_vehicle` |
| `qa.driver.van@coco.test` | driver | Van | Fletes y cargas |
| `qa.driver.camion@coco.test` | driver | Camión | Rank más alto |
| `admin@coco.test` | admin | Administrador (cuenta del seed; misma contraseña que el resto del seed) | No se registra desde la app. Confirmar que sigue con `role='admin'` y que la migración `4400` (`is_admin()`, `app_admin_*`) está aplicada |

Cada driver se prueba como **independiente** (sin vínculo) y, al menos uno, además como **propio** (invitado por `qa.negocio.tienda` con código). Un negocio nuevo nace `pending_approval`: el flujo incluye aprobarlo con `qa.admin` antes de poder recibir pedidos.

**Orden:** (1) S01 registro y login de cada variante → (2) S08 alta y aprobación de los dos negocios (con `admin@coco.test`) → (3) S03/S04 catálogo, precios y carrito → (4) S02 pedido completo con cada tipo de driver → (5) S05–S07 → (6) S09–S14. Todo en un solo emulador con las cuatro apps instaladas como APK release x86_64 construidos en local con `build-apk.ps1 -Abi x86_64` (no Expo Go, por las push); cambiar de app = abrir otro paquete, cada una conserva su sesión.

---

## 6. Escenarios

### S01 — Cuentas, autenticación y roles

Cuentas: `cliente.nuevo`, `negocio.multi`, `repartidor.nuevo`, `cliente.suspendido`, `repartidor.suspendido`, `admin`.

| ID | Tipo | Caso | Esperado | Capa | Estado |
|---|---|---|---|---|---|
| S01-HP1 | HP | Registrar cuenta nueva en cada una de las 3 apps | Fila en `users` con el rol de la app; entra a su app | UI | 🟡 client ✅ |
| S01-HP2 | HP | Login → cerrar app → reabrir | Sesión persiste (SecureStore) sin pedir login | UI | 🟡 client ✅ |
| S01-HP3 | HP | Recuperar contraseña con código de 6 dígitos (correo real) | Código llega, cambia la contraseña, entra | UI | ⬜ |
| S01-HP4 | HP | Cambiar contraseña desde Perfil (pide la actual) | Cambia; la anterior ya no sirve | UI | ⬜ |
| S01-HP5 | HP | Login con Google en cliente | Cuenta sin rol nace y la app le agrega `client` (`ensure_my_role`) | UI | ⬜ |
| S01-AUTH1 | AUTH | Misma cuenta (correo) usada en cliente, repartidor y negocio | Cada app ve lo suyo; `user_roles` tiene los 3; `users.role` = el primero | UI/SQL | ⬜ |
| S01-AUTH2 | AUTH | Cuenta de rol solo `client` entra a app-business **sin** rol business | Según 4800 la app le agrega el rol: confirmar que es el comportamiento deseado y no una escalada | UI | ⬜ |
| S01-AUTH3 | AUTH | `cliente.suspendido` en app-client | `SuspendedScreen`, sin acceso a nada | UI | ⬜ |
| S01-AUTH4 | AUTH | Suspensión **por rol** (solo driver) y entrar a app-client con la misma cuenta | Driver bloqueado, cliente funciona; reentrar no evade | UI | ⬜ |
| S01-AUTH5 | AUTH | Cuenta `admin` entra a app-client / business / driver | Rechazada (admin nunca entra a `user_roles` ni a otras apps) | UI | ⬜ |
| S01-AUTH6 | AUTH | Cuenta no-admin entra a app-admin | Rechazada | UI | ⬜ |
| S01-AUTH7 | AUTH | App en segundo plano > 1 h y volver | `startAutoRefresh` renueva el token; sin `PGRST303 JWT expired` | UI | ⬜ |
| S01-AUTH8 | AUTH | Suspender la cuenta mientras tiene sesión abierta | Al siguiente refresh/Realtime se bloquea | UI | ⬜ |
| S01-AUTH9 | AUTH | Cerrar sesión con pedido activo (cliente) o entrega en curso (driver) | Bloqueado con mensaje (regla de producto) | UI | ⬜ |
| S01-NEG1 | NEG | Contraseña incorrecta | "Credenciales inválidas" en español, sin pista de si el correo existe | UI | 🟡 client ✅ |
| S01-NEG2 | NEG | Correo no confirmado | Mensaje en español | UI | ⬜ |
| S01-NEG3 | NEG | Registro con correo ya existente | "Usuario ya registrado" | UI | ✅ client (08-Dic: "Usuario ya registrado") |
| S01-NEG4 | NEG | Correo sin `@`, vacío, solo espacios | Validación de formulario, sin llamada al servidor | UI | 🟡 client ✅ (diálogo "El formato del correo es inválido.") |
| S01-NEG5 | NEG | Código de recuperación incorrecto, vencido y reutilizado | Rechazado cada vez | UI | ⬜ |
| S01-NEG6 | NEG | Muchos intentos de login/registro seguidos | 429 traducido a mensaje claro | UI/API | ⬜ |
| S01-BVA1 | BVA | Teléfono de 9, 10 y 11 dígitos (negocio) | Solo 10 válido | UI | 🟡 business ✅ (9 dígitos rechazado; 10 acepta) |
| S01-BVA2 | BVA | Contraseña de 5, 6 y 7 caracteres (verificar política real) | Rechaza bajo el mínimo | UI | 🟡 client ✅ (mín. 6: "La contraseña debe tener al menos 6 caracteres.") |
| S01-BVA3 | BVA | Nombre de 1 carácter y de 200+ caracteres | Define límite y lo respeta | UI | ⬜ |
| S01-EC1 | EC | Correo con mayúsculas y espacio final; emojis en nombre; copiar/pegar con saltos de línea | Normaliza o rechaza, nunca guarda basura | UI | ⬜ |
| S01-COR1 | COR | Registrarse con correo de cuenta existente **de otro rol** | Debe ofrecer iniciar sesión, no crear duplicado | UI | ⬜ |
| S01-ERR1 | ERR | Login sin red / servidor caído | Mensaje de red, no pantalla en blanco ni spinner infinito | UI | ⬜ |
| S01-ERR2 | ERR | Fila en `users` ausente (cuenta Auth sin perfil) | Cierra sesión con motivo en login (`authError`) | UI | ⬜ |
| S01-EXC1 | EXC | Consulta de `users` falla por red tras iniciar sesión | Sesión se conserva y se muestra el error | UI | ⬜ |
| S01-SEC1 | SEC | `signUp` con `options.data.role = 'admin'` | **No** debe crear un admin; el rol se normaliza | API | ⬜ |
| S01-SEC2 | SEC | `update users set role='admin'` / `status='active'` con token propio | Rechazado por trigger | API | ⬜ |
| S01-SEC3 | SEC | `rpc ensure_my_role('admin')` y `insert into user_roles` directo | Rechazado | API | ⬜ |
| S01-SEC4 | SEC | `rpc ensure_my_role('business')` en cuenta suspendida | Rechazado | API | ⬜ |
| S01-CON1 | CON | Misma cuenta en 2 dispositivos; cambiar contraseña en uno | Define qué pasa con la sesión del otro (anotar) | UI | ⬜ |

### S02 — Pedido a domicilio de punta a punta

Cuentas: `cliente.frecuente`, `negocio.multi` (Taquería), `repartidor.independiente`, `repartidor.propio`. Dependencia: S00 completo.

| ID | Tipo | Caso | Esperado | Capa | Estado |
|---|---|---|---|---|---|
| S02-HP1 | HP | Cliente arma pedido (con salsa obligatoria), dirección «Casa», confirma | `orders` `pending`, `expires_at` = ahora + 10 min, `order_items` con snapshot, `client_name/phone` llenados por trigger | UI/SQL | ✅ |
| S02-HP2 | HP | Negocio recibe: vibración, globo en Pedidos, cuenta regresiva; acepta | `accepted`; cliente ve el cambio en vivo | UI | 🟡 |
| S02-HP3 | HP | Negocio asigna repartidor propio | `assigned`, `driver_type = business`; driver recibe push/aviso | UI | 🟡 |
| S02-HP4 | HP | Repartidor sale (`in_transit`) y entrega con PIN (si está activo) | `delivered`, `payment_status = paid`, `delivered_at` fijado | UI | 🟡 |
| S02-HP5 | HP | Variante independiente: negocio acepta → oferta → driver acepta | `assigned`, `driver_type = independent`, oferta cierra a los demás | UI | ✅ |
| S02-HP6 | HP | Cliente califica negocio y repartidor tras entregar | `order_reviews` única por pedido; `businesses.rating` recalculado | UI | ✅ |
| S02-HP7 | HP | Cliente ve PIN solo con repartidor asignado o en camino | `my_order_pin` visible en esos estados y no antes | UI | 🟡 |
| S02-SAD1 | SAD | Negocio rechaza con motivo | `cancelled`, `cancelled_by = business`, motivo visible al cliente; push | UI | 🟡 |
| S02-SAD2 | SAD | Negocio no responde 10 min (crear un pedido **nuevo**: los `pending` del seed vencen a 30–40 min) | `cancelled_by = system`, "El negocio no respondió a tiempo", pestaña "No aceptados", push de vencimiento | UI/SQL | ✅ |
| S02-SAD3 | SAD | Negocio cancela después de aceptar y después de asignar | Permitido con motivo; driver avisado | UI | 🟡 |
| S02-SAD4 | SAD | Driver suelta el pedido con motivo | Vuelve a `accepted`; dueño recibe motivo en push | UI | ✅ |
| S02-SAD5 | SAD | Aceptado y nadie disponible (auto-asignar activo) | Push "Sin repartidor disponible"; pedido sigue `accepted` y visible | UI | ✅ |
| S02-SAD6 | SAD | Repartidor reporta problema (cliente no contesta, dirección incorrecta) | Fila en `order_incidents`; dueño notificado | UI | ✅ |
| S02-BVA1 | BVA | Aceptar a los 9:59, 10:00 y 10:01 min de creado | Antes del vencimiento acepta; después, "No se puede aceptar un pedido vencido" (el cron corre cada minuto: anotar la ventana real) | SQL | 🟡 |
| S02-BVA2 | BVA | PIN con 3, 4 y 5 dígitos; 4 intentos fallidos y el 5.º | Solo 4 dígitos válidos; tras 5 fallos bloquea | UI/API | ✅ |
| S02-BVA3 | BVA | Notas del pedido y de artículo de 199, 200 y 201 caracteres | Artículo máx. 200 | UI/API | ✅ |
| S02-NEG1 | NEG | Transiciones prohibidas por API con el token de cada actor: `pending→delivered`, `accepted→in_transit` por el negocio, `delivered→cancelled`, `cancelled→accepted`, cliente cambia `status`, driver pone `accepted` | Todas rechazadas por `orders_guard_update` | API | ✅ |
| S02-NEG2 | NEG | Cancelar sin motivo | Rechazado (motivo obligatorio) | UI/API | ✅ |
| S02-NEG3 | NEG | Asignar a un repartidor sin vínculo `active`, pausado, o de otro negocio | Rechazado | API | 🟡 |
| S02-NEG4 | NEG | Entregar con PIN incorrecto | Mensaje claro; cuenta el intento | UI | ✅ |
| S02-COR1 | COR | Negocio cierra (`isOpen=false`) o se suspende con pedidos `pending` | Define comportamiento; no deja pedidos huérfanos | SQL | ✅ |
| S02-COR2 | COR | Cliente elimina su cuenta con pedido en curso | Rechazado (`delete_my_account`) | UI | ⬜ |
| S02-COR3 | COR | Pedido vence justo cuando el negocio lo está abriendo en pantalla | Pantalla se actualiza; sin crash ni acción fantasma | UI | ⬜ |
| S02-ERR1 | ERR | Aceptar/entregar sin red | Error visible, el estado no cambia en pantalla ni se duplica al reconectar | UI | ⬜ |
| S02-EXC1 | EXC | Pedido con `delivery_location = (0,0)` o vacío | Driver ve mapa por texto; sin crash | UI | ⬜ |
| S02-EXC2 | EXC | Producto borrado o renombrado después de pedido | `order_items.product_name` conserva el snapshot | SQL | ✅ |
| S02-SEC1 | SEC | Cliente A consulta/edita pedido de cliente B por `id` | Vacío / rechazado (RLS) | API | ✅ |
| S02-SEC2 | SEC | Driver ve datos del cliente (teléfono, dirección) de una **oferta** antes de aceptar | No (solo `driver_offers()`); sí tras aceptar | API | ✅ |
| S02-SEC3 | SEC | Cliente lee `order_pins` o `my_order_pin` de un pedido ajeno | Rechazado | API | ✅ |
| S02-PIN1 | HP | Negocio con PIN activo (por defecto): el repartidor se equivoca, el negocio libera el PIN y el repartidor confirma sin código | `business_release_delivery_pin` → `pin_released_at`; `confirm_delivery` entrega con cualquier PIN; el cliente deja de ver el PIN; push al repartidor y al cliente | API | ✅ 08-Dic (API); falta UI |
| S02-PIN2 | HP | Negocio con "Sin PIN": pedido nuevo nace con `pin_required = false` | El cliente no recibe PIN (`my_order_pin` null) y el repartidor entrega sin PIN | API | ✅ 08-Dic (API); falta UI |
| S02-PIN3 | BVA | Cambiar el ajuste con pedidos en curso | Solo afecta a pedidos nuevos (cada pedido guarda su decisión al crearse) | API | ✅ 08-Dic (API) |
| S02-PIN4 | NEG | Liberar PIN: dueño de otro negocio, cliente, repartidor, pedido sin PIN, ya liberado, recoger en tienda | Rechazado en cada caso | API | ✅ 08-Dic (API) |
| S02-PIN5 | SEC | Dueño o repartidor editan `pin_released_at` / `pin_required` directo en `orders` | Bloqueado por `orders_guard_update` | API | ✅ 08-Dic (API) |
| S02-PIN6 | HP | UI: ajuste "Pedir PIN al entregar / Sin PIN" en la configuración del negocio; botón "Liberar PIN de entrega" en el detalle del pedido; el repartidor ve "Llamar al negocio" y el aviso de liberado; el cliente ve el código o el aviso | Los tres textos aparecen según el estado | UI | ✅ 08-Dic: app-business verificada (ajuste "Sin PIN" guarda en la base, botón "Liberar PIN de entrega" con confirmación, texto "PIN liberado" y push "PIN liberado"); app-driver verificada (card con "Llamar a <negocio>" y WhatsApp; al liberar el negocio, el aviso verde aparece en vivo y confirma la entrega sin PIN → Entregado/Cobrado); app-client verificada (muestra el código y, al liberar el negocio, cambia en vivo al aviso "El negocio liberó el código") |
| S02-PIN7 | EXC | Mandado (sin negocio): siempre pide PIN y no hay quien lo libere | `pin_required = true`; hoy un cliente que no recuerda el PIN espera 10 min o contacta soporte | API | 🟡 decisión pendiente |

### S03 — Modelo de envío, cuota y saldo (migración 4500)

Prerrequisito: 4500 aplicada. Cuentas: `negocio.multi`, `negocio.pizzeria`, `cliente.frecuente`, `repartidor.independiente`, `admin`. Anotar los `platform_settings` vigentes para calcular esperados exactos.

| ID | Tipo | Caso | Esperado | Capa | Estado |
|---|---|---|---|---|---|
| S03-HP1 | HP | Modo `own`, `deliveryCost` $X | Cliente paga $X; `driver_fee = 0`; no se ofrece a independientes | SQL/UI | ✅ |
| S03-HP2 | HP | Modo `independent`: tarifa = `delivery_base_fee` (+ km extra × tarifa) | `delivery_quote` coincide con lo que fija el trigger al crear el pedido | SQL/UI | ✅ |
| S03-HP3 | HP | Modo `both` con repartidor propio y con independiente | Cliente paga tarifa admin; si lo lleva un propio, el dinero es del negocio | SQL/UI | ✅ |
| S03-HP4 | HP | Pedido entregado | `platform_fee` = cuota; fila `platform_fee` en `business_ledger`; `weeklyDebt` sube igual | SQL | ✅ |
| S03-HP5 | HP | Entrega de recoger en tienda | Misma cuota (una sola) | SQL | ✅ |
| S03-HP6 | HP | Envío gratis pagado por el negocio | `delivery_cost = 0`, `total = subtotal`, `shipping_sponsor = business`, sin abono | SQL | ✅ |
| S03-HP7 | HP | Envío gratis patrocinado por Coco, llevado por independiente | `shipping_credit = driver_fee` y fila `free_shipping_credit` negativa en el ledger | SQL | ✅ |
| S03-HP8 | HP | Admin registra pago del negocio | `weeklyDebt` baja; asiento en ledger; `lastPaymentDate` actualizado | UI/SQL | 🟡 |
| S03-BVA1 | BVA | `free_shipping_min` = M: subtotal M−0.01, M, M+0.01 | Solo M y M+0.01 son gratis (`>=`) | SQL | ✅ |
| S03-BVA2 | BVA | `free_shipping_min` NULL, 0 y negativo | NULL = no ofrece; 0 = siempre gratis; negativo = rechazar o tratar como 0 | SQL | ✅ |
| S03-BVA3 | BVA | Km incluidos: distancia = incluidos −0.1, =, +0.1 | Solo cobra km por encima | SQL | ⬜ |
| S03-BVA4 | BVA | `fee_order_percent` 0, 50, 100 y 150; `fee_order_fixed` 0 y >0 | Fijo > 0 sustituye al %; % se limita a 100; con ambos en 0 la cuota es 0 | SQL | ✅ |
| S03-BVA5 | BVA | Tope semanal de Coco: `cap = 0` (sin tope), cap = 100 con usado 90 y driver_fee 30 | cap 0 = sin tope; crédito = 10 | SQL | ⬜ |
| S03-BVA6 | BVA | Entrega el domingo 23:59 y el lunes 00:00 (hora de CDMX) | Cada una cuenta en su semana | SQL | ⬜ |
| S03-EC1 | EC | Subtotal con centavos (33.33 × 3) y `round(,2)` | Sin errores de redondeo ni diferencia entre `delivery_quote` y pedido | SQL | ⬜ |
| S03-COR1 | COR | Envío gratis con `driver_fee` mayor que el subtotal (subtotal $20, tarifa $35) | El driver "entrega al negocio `total − su parte`" NO debe dar negativo; revisar texto en app-driver | UI/SQL | ⬜ |
| S03-COR2 | COR | Envío gratis patrocinado por Coco en negocio `own` | Cae a `business` (Coco no patrocina propios) | SQL | ✅ |
| S03-COR3 | COR | `coco_sponsor_enabled = 0` con negocio patrocinado por Coco | Cae a `business` | SQL | ✅ |
| S03-COR4 | COR | Patrocinio Coco entregado por repartidor **propio** en modo `both` | Sin abono (no hay a quién reembolsar) | SQL | ✅ |
| S03-COR5 | COR | Negocios sembrados en `America/Mazatlan`; el tope semanal usa `America/Mexico_City` | Entrega el domingo 23:30 hora de Tuxpan (= lunes 00:30 CDMX) cuenta en la semana siguiente: confirmar el desfase de 1 h y decidir si es aceptable | SQL | ⬜ |
| S03-COR6 | COR | Cambiar `delivery_mode` con asignación automática activa | `businesses_normalize_auto_assign` apaga lo no permitido | SQL | ✅ |
| S03-NEG1 | NEG | Asignar propio en negocio `independent`, e independiente en `own` | "Este negocio solo reparte con…" | API | ✅ |
| S03-NEG2 | NEG | `offer_to_independents` en negocio `own` | No ofrece | API | ✅ |
| S03-NEG3 | NEG | Pago admin de 0, negativo y sin negocio | "El monto debe ser mayor a 0" / "Negocio no encontrado" | API | ✅ |
| S03-NEG4 | NEG | `app_admin_adjust_balance` sin nota o sin monto | "Indica el monto y el motivo" | API | ✅ |
| S03-NEG5 | NEG | `free_shipping_sponsor` con valor inválido | "Patrocinador no válido" | API | ✅ |
| S03-EXC1 | EXC | Pago mayor al adeudo | `weeklyDebt` queda negativo = saldo a favor; la UI lo muestra bien | SQL/UI | 🟡 |
| S03-EXC2 | EXC | Negocio sin `location` o destino `(0,0)` con tarifa por km | `coalesce(km,0)`: tarifa base, sin error | SQL | ✅ |
| S03-EXC3 | EXC | Pedido pasa a `delivered` dos veces (reintento) | Una sola cuota; no doble asiento | SQL | ✅ |
| S03-INV1 | INV | **Invariante:** `sum(business_ledger.amount)` por negocio = `weeklyDebt` (± pagos) tras una batería de pedidos y pagos | Siempre cuadra | SQL | ✅ |
| S03-SEC1 | SEC | Cliente manda `delivery_cost`, `driver_fee`, `total`, `free_shipping` o `platform_fee` manipulados al crear pedido | El trigger los sobrescribe | API | ✅ |
| S03-SEC2 | SEC | Dueño actualiza `weeklyDebt`, `free_shipping_sponsor`, `delivery_mode` de sus tarifas admin | `businesses_guard` rechaza lo protegido | API | ✅ |
| S03-SEC3 | SEC | Dueño A lee `business_ledger` del negocio B | Vacío | API | ✅ |
| S03-SEC4 | SEC | Usuario normal llama `ledger_add`, `admin_register_business_payment`, `app_admin_*` | Sin permiso | API | ✅ |
| S03-CON1 | CON | Dos entregas con patrocinio Coco simultáneas cerca del tope semanal | La suma de créditos no excede el tope (el cálculo `used` no bloquea filas: riesgo) | SQL | ⬜ |
| S03-CON2 | CON | Admin registra pago mientras se entrega un pedido | Ledger y `weeklyDebt` consistentes, sin actualización perdida | SQL | ⬜ |

### S04 — Carrito, checkout y reglas del catálogo

Cuentas: `cliente.nuevo`, `cliente.frecuente`, `negocio.pizzeria`, `negocio.abarrotes`, `negocio.multi`.

| ID | Tipo | Caso | Esperado | Capa | Estado |
|---|---|---|---|---|---|
| S04-HP1 | HP | Explorar negocios, filtros (Abierto ahora, Envío gratis), buscar producto, agregar con extras | Carrito con `lineId`, extras y total correctos | UI | 🟡 08-Dic: negocio visible en el listado, búsqueda por nombre, producto al carrito y total $50 + envío $20 correctos (sin extras ni filtros todavía) |
| S04-HP2 | HP | Primer pedido con dirección nueva por CP (63200) | Estado/municipio se rellenan; colonia en lista; se guarda `address_parts` | UI | ⬜ |
| S04-HP3 | HP | Nota del pedido y nota por artículo | Se muestran al negocio | UI | ⬜ |
| S04-BVA1 | BVA | Pedido mínimo $150 (pizzería): subtotal 149.99, 150, 150.01 | Solo bajo el mínimo se rechaza (app y base) | UI/API | ✅ |
| S04-BVA2 | BVA | `max_per_order` = N: cantidad N−1, N, N+1 | N+1 rechazado por trigger de `order_items` | UI/API | ✅ |
| S04-BVA3 | BVA | Modificadores: `min_selectable`/`max_selectable` (pizza hasta 4 ingredientes: 0, 1, 4, 5) | Respeta mínimos y máximos; "tamaño obligatorio" | UI | 🟡 |
| S04-BVA4 | BVA | Cantidad 0, −1, 1.5, 999 | Solo enteros positivos razonables | UI/API | 🟡 |
| S04-NEG1 | NEG | Confirmar sin teléfono / sin dirección en envío | Bloquea con mensaje | UI | ⬜ |
| S04-NEG2 | NEG | Pedir a negocio cerrado, `suspended`, `inactive` o `pending_approval` | Rechazado por app y por `orders_check_business` | UI/API | ✅ |
| S04-NEG3 | NEG | Producto pausado / agotado por hoy / sección fuera de horario | No se puede agregar; trigger rechaza por API | UI/API | 🟡 |
| S04-NEG4 | NEG | Formas de entrega no ofrecidas por el negocio (`fulfillment_modes`) | Opción no disponible; API rechaza | UI/API | ✅ |
| S04-COR1 | COR | Producto en carrito se pausa o cambia de precio antes de confirmar | La base rechaza o usa el precio vigente; el cliente se entera | UI/SQL | ⬜ |
| S04-COR2 | COR | Carrito de un negocio y agregar de otro; mezclar producto y servicio | Pide confirmación y vacía el anterior | UI | ⬜ |
| S04-COR3 | COR | Cerrar sesión con carrito lleno y volver a entrar con otra cuenta | Carrito se vacía al salir; no se filtra a otro usuario | UI | ⬜ |
| S04-COR4 | COR | Agotado por hoy: pasa la medianoche del negocio | Vuelve a estar disponible solo | SQL | ⬜ |
| S04-EC1 | EC | Nombre de producto de 100+ caracteres, emojis, precio 0 y precio con 3 decimales | Se muestra sin romper el diseño; precio redondea a 2 | UI | ⬜ |
| S04-EC2 | EC | Negocio con 0 productos / 0 secciones; producto sin foto | Estados vacíos correctos | UI | ⬜ |
| S04-EXC1 | EXC | CP inexistente | Aviso y llenado manual | UI | ⬜ |
| S04-EXC2 | EXC | Colonia "Otra" con texto largo o con comas/comillas | Se guarda y se formatea sin romper `formatAddress` | UI | ⬜ |
| S04-ERR1 | ERR | Doble toque en "Pedir" y red lenta | **Un solo pedido** (idempotencia o botón bloqueado) | UI | ⬜ |
| S04-ERR2 | ERR | `delivery_quote` falla | Mensaje; no permite pedir con envío desconocido | UI | ⬜ |
| S04-SEC1 | SEC | Crear un pedido de envío por API con `subtotal` menor o mayor que la suma real de sus `order_items` (o con `price_at_order` distinto al precio del producto) | **Sospecha fuerte por lectura de código:** `orders.subtotal` lo manda el cliente y solo se valida contra `minOrder`; `delivery_pricing` lo usa para el envío gratis y la cuota se calcula sobre él. Esperado: la base lo recalcula o rechaza | API | ✅ |
| S04-SEC2 | SEC | `order_items` con `product_id` de **otro negocio** | Esperado: rechazado. Código: la política solo exige `client_id = auth.uid()` y los triggers solo revisan disponibilidad y `max_per_order` | API | ✅ |
| S04-SEC3 | SEC | Insertar `order_items` en un pedido **ya aceptado, en camino o entregado** (la política no mira el estado) | Esperado: rechazado; si pasa, el cliente puede agregar artículos tras aceptar | API | ✅ |
| S04-SEC4 | SEC | `selected_modifiers` con precios inventados o negativos | Esperado: la base no los acepta o no afectan el total | API | ✅ |
| S04-SEC5 | SEC | Pedido con `subtotal` = 0 o negativo y `minOrder` = 0 | Esperado: rechazado | API | ✅ |
| S04-SEC3 | SEC | Búsqueda con `%`, `,`, `)` y comillas (filtros `ilike/or` de PostgREST) | Sin error ni inyección de filtros | UI/API | ⬜ |
| S04-CON1 | CON | Dos dispositivos con el mismo cliente agregan al carrito y piden | Sin pedidos duplicados ni mezcla de carritos | UI | ⬜ |

### S05 — Repartidores propios y asignación

Cuentas: `negocio.multi`, `repartidor.invitado`, `repartidor.propio`, `repartidor.pausado`, `repartidor.independiente`, `repartidor.nuevo`, `repartidor.flete`.

| ID | Tipo | Caso | Esperado | Capa | Estado |
|---|---|---|---|---|---|
| S05-HP1 | HP | Driver genera código → dueño lo canjea → driver acepta | Vínculo `pending` → `active`; código consumido | UI | ✅ 08-Dic (API): código generado por el repartidor, el dueño lo canjea → `pending`; el repartidor acepta → `active`; reusar el código devuelve `null` |
| S05-HP2 | HP | Driver rechaza la invitación | El vínculo se borra | UI | ✅ 08-Dic (API): al rechazar se borra el vínculo |
| S05-HP3 | HP | Dueño con 2 negocios invita "De mis otros negocios" (`invite_existing_driver`) | También requiere aceptación | UI | ⬜ |
| S05-HP4 | HP | Asignación automática a propio En línea con menos pedidos | Elige al de menor carga | SQL/UI | ⬜ |
| S05-HP5 | HP | Autoasignar independientes: se ofrece y el primero que acepta se queda el pedido | Los demás ven la oferta cerrarse al instante | UI | 🟡 08-Dic: oferta a 1 independiente con cuenta regresiva; el no dueño la acepta, recoge y entrega con PIN (API); en UI se detectó BUG-23 (dueño-repartidor) |
| S05-HP6 | HP | Pausa, horario (días y horas) y límite de pedidos a la vez por repartidor | Aviso `link_updated` al driver | UI | ⬜ |
| S05-BVA1 | BVA | Código: usarlo a las 23:59 h, 24:00 h y 24:01 h de generado | Vence a las 24 h | SQL | ⬜ |
| S05-BVA2 | BVA | Canjear código incorrecto 4, 5 y 6 veces en 15 min | Tras 5 fallos bloquea incluso con código válido; vuelve tras 15 min; canje exitoso borra intentos | SQL | 🟡 |
| S05-BVA3 | BVA | `max_active_orders` 0, 1, 10, 11; `independent_max_orders` 0, 1, 5, 6 | Rangos 1–10 y 1–5 | API | ✅ |
| S05-BVA4 | BVA | Oferta: aceptar a 89 s, 90 s y 91 s | Vence a los 90 s (mandado: dura lo que esté abierto) | SQL/UI | ⬜ |
| S05-BVA5 | BVA | Presencia: último latido a 9, 10 y 11 min; sin señal 29 y 31 min | Sin ofertas pasados 10 min; pasa a Fuera de línea a los 30 min si no tiene pedido en curso | SQL | ⬜ |
| S05-BVA6 | BVA | Horario con salida menor que entrada (cruza medianoche), p. ej. 17:00–01:00, probado a las 00:59 y 01:01 | Dentro / fuera correctos según la zona del negocio | SQL | ⬜ |
| S05-BVA7 | BVA | Vehículos: registrar el límite vigente (seed: `driver_max_vehicles` = 3; por defecto 5) y uno más | El extra se rechaza; solo uno en uso | API | ✅ 08-Dic (API): con límite 3 se registran 3 vehículos y el 4.º devuelve "Ya registraste el máximo de vehículos"; solo uno queda en uso |
| S05-NEG1 | NEG | Código inexistente, vencido, ya usado, de otro rol | Devuelve `null` → "Código inválido o vencido" | UI | ✅ |
| S05-NEG2 | NEG | Auto-invitarse (dueño canjea su propio código si es el mismo usuario) | Rechazado o definido | API | ✅ 08-Dic: permitido (queda `pending` hasta aceptar); es regla R17 y destapó BUG-26 |
| S05-NEG3 | NEG | Asignación manual a pausado / fuera de turno | No aparece o se rechaza | UI | ⬜ |
| S05-NEG4 | NEG | Driver sin vehículo acepta pedido con `min_vehicle` | Rechazado ("Requiere camioneta o mayor") | UI/API | ✅ 08-Dic (API): con `delivery_min_vehicle=pickup` a bici y moto no se les ofrece; al aceptar directo: "Este pedido requiere un vehículo más grande que el que tienes en uso" |
| S05-SAD1 | SAD | Nadie en línea al aceptar el pedido | Push "Sin repartidor disponible"; pedido sigue visible | UI | ⬜ |
| S05-SAD2 | SAD | Driver se sale del negocio con un pedido suyo en curso | Bloqueado | UI | ⬜ |
| S05-COR1 | COR | Repartidor propio con modo independiente: en turno vs. fuera de turno | Solo recibe ofertas de otros negocios fuera de turno; al empezar el turno deja de recibirlas solo | SQL/UI | ⬜ |
| S05-COR2 | COR | Misma cuenta propia de un negocio y vinculada a otro | Cada pedido fija su `driver_type` | SQL | ⬜ |
| S05-COR3 | COR | Cambiar de vehículo con pedidos asignados o en camino | Bloqueado; sin pedidos, se abren las ofertas que ahora puede tomar | API | ⬜ |
| S05-EXC1 | EXC | Driver suspendido intenta ponerse En línea / tomar oferta | Rechazado por `driver_availability_guard`; cron lo desconecta | API | 🟡 |
| S05-SEC1 | SEC | Driver lee `orders` de ofertas o de pedidos ajenos; negocio ajeno asigna a un repartidor | RLS rechaza | API | ✅ |
| S05-SEC2 | SEC | Escribir directo en `business_drivers` (insert/update de estado) | Solo por RPC | API | ✅ |
| S05-CON1 | CON | Dos independientes tocan "Aceptar" a la vez | Exactamente uno gana; el otro recibe "ya no disponible" | API | ✅ 08-Dic (API): dos independientes aceptan a la vez → uno queda `assigned`, el otro recibe "El pedido ya fue tomado o ya no está disponible" |
| S05-CON2 | CON | Dos dueños canjean el mismo código a la vez | Solo uno logra el vínculo | API | ✅ 08-Dic (API): mismo código canjeado a la vez por dos dueños → solo uno obtiene el vínculo, el otro recibe `null` |
| S05-CON3 | CON | Driver con límite 1 acepta dos ofertas simultáneas | Solo una pasa | API | ✅ 08-Dic (API): driver con límite 1 acepta dos ofertas a la vez → una pasa, la otra "Llegaste a tu límite de pedidos en curso" |
| S05-CON4 | CON | Dueño asigna manualmente mientras corre la autoasignación | Un solo repartidor final, sin dos asignaciones | SQL | ⬜ |

### S06 — Recoger en tienda y citas con apartado

Cuentas: `cliente.citas`, `cliente.frecuente`, `negocio.belleza`, `negocio.dental`, `negocio.reparaciones`, `negocio.academia`, `negocio.foto`, `cliente.activo` (recoger en Café Brote).

| ID | Tipo | Caso | Esperado | Capa | Estado |
|---|---|---|---|---|---|
| S06-HP1 | HP | Recoger: `pending → accepted → delivered` (lo cierra el dueño) | Envío = 0, sin repartidor, queda pagado, misma cuota | UI | 🟡 08-Dic (API): `pending → accepted → delivered` lo cierra el dueño; envío 0, sin repartidor, `paid`, cuota 5; falta la UI |
| S06-HP2 | HP | Reservar cita: elegir servicio, fecha/hora, apartado; negocio confirma; se realiza | `book_service`; duración = suma de servicios × cantidad | UI | 🟡 |
| S06-HP3 | HP | Cita a domicilio del cliente (reparaciones) con dirección | Exige dirección solo si `at_client` | UI | ⬜ |
| S06-HP4 | HP | Dueño reprograma una cita confirmada | Cliente recibe push; valida cupo | UI | 🟡 08-Dic (API): `business_reschedule_service` mueve la cita confirmada a otra franja; falta push al cliente y la UI |
| S06-HP5 | HP | Servicio con precio aproximado: cerrar con monto final | `business_complete_service` exige monto final y reemplaza el estimado | UI | 🟡 08-Dic (API): precio aproximado exige monto final ("Indica el monto final del servicio"); destapó BUG-27 (cierre antes de hora); falta cerrar con monto en la hora y la UI |
| S06-HP6 | HP | Cliente cancela con anticipación suficiente → reembolso `pending` → negocio sube comprobante → `refunded` | Cliente notificado | UI | ⬜ |
| S06-BVA1 | BVA | Cita a 60 y 61 días; en el pasado; a "ahora" exacto | Máx. 60 días y futura | API | ✅ 08-Dic (API): pasado → "Elige una fecha y hora futuras"; a +61 días → "Solo se puede agendar con 60 días de anticipación". Observación: el servidor acepta una cita a +10 min aunque los horarios de la app piden más de 30 min (`service_free_slots`); solo es incoherencia, no se puede explotar |
| S06-BVA2 | BVA | Cita que termina 1 min antes / 1 min después del cierre del negocio | Debe terminar dentro del horario | API | ✅ 08-Dic (API, `America/Mazatlan`): termina justo a las 19:00 → acepta; 19:01 → "El negocio no atiende a esa hora"; 09:59 rechaza, 10:00 acepta; día cerrado rechaza |
| S06-BVA3 | BVA | Apartado: pagarlo a los 59, 60 y 61 min (`deposit_hold_minutes` 60) | Vence y libera horario (cron cada minuto) | SQL | ⬜ |
| S06-BVA4 | BVA | `deposit_hold_minutes` 14, 15, 2880, 2881 | Rango 15–2880 | API | ✅ |
| S06-BVA5 | BVA | Cancelar justo antes, en y después del límite de gracia (`service_cancel_grace_minutes`: **seed 120**, doc 60) | Gratis hasta el límite; después cargo de 50 %. **Resolver la ambigüedad:** ¿gracia contada desde que se **acepta** (doc) o "hasta X min **antes** de la cita" (comentario del seed)? | SQL | ⬜ |
| S06-BVA6 | BVA | Citas sin confirmar: 2.ª, 3.ª y 4.ª dentro de la ventana (`service_unconfirmed_days`: **seed 14**, doc 30) | A la 3.ª, el negocio pasa a `suspended`; `admin_reinstate_business` reinicia el conteo; una falta fuera de la ventana no cuenta | SQL | ⬜ |
| S06-BVA7 | BVA | Reporte de apartado: motivo de 9, 10 y 11 caracteres; a las 47, 48 y 49 h | Mínimo 10 caracteres; permitido a partir de 48 h | API | ⬜ |
| S06-BVA8 | BVA | `deposit_refund_days` 0, 1, 30, 31 vs. `service_refund_max_days` (seed 3, doc 2) | Se aplica el menor; rango 0–30 | API | ⬜ |
| S06-BVA9 | BVA | Apartado del negocio vs. `service_min_deposit` (30): 29, 30, 31 | Con menos de 30 no ofrece horarios | UI/API | ✅ 08-Dic (API): apartado 29 → 0 horarios; 30 y 31 → 18 horarios |
| S06-BVA10 | BVA | CLABE de 17, 18 y 19 dígitos | Solo 18 | UI | 🟡 |
| S06-NEG1 | NEG | Insertar cita directo en `orders` | Bloqueado: solo `book_service` | API | ✅ |
| S06-NEG2 | NEG | Marcar "no asistió" antes de la hora, o en cita no confirmada | Rechazado | API | ✅ |
| S06-NEG3 | NEG | Reservar sin servicios, con servicio de otro negocio, con servicio sin duración | Rechazado | API | ✅ |
| S06-NEG4 | NEG | Negocio marca reembolso `refunded` a mano | Protegido por `orders_guard_update` | API | ✅ |
| S06-SAD1 | SAD | Negocio no confirma en 12 h | Cita cancela sola (`system`), cuenta como strike y avisa | SQL | ⬜ |
| S06-SAD2 | SAD | Cliente pierde el apartado (cancela tarde) / negocio cancela con apartado pagado | `forfeited` con comisión completa / `pending` de reembolso | UI | ⬜ |
| S06-SAD3 | SAD | Negocio no devuelve el apartado → cliente reporta → admin resuelve (procede/desestima, sanción, suspender) | Flujo completo con avisos | UI | ⬜ |
| S06-COR1 | COR | Cita con apartado confirmado que vence por no confirmar | No genera comisión; devuelve apartado | SQL | ⬜ |
| S06-COR2 | COR | Servicio gratuito (clase $0) con apartado > 0 | Define comportamiento y cobra comisión sobre el apartado | SQL | ⬜ |
| S06-COR3 | COR | Comisión mayor que el apartado | Nunca excede el apartado | SQL | ⬜ |
| S06-COR4 | COR | Cupo (`service_capacity`) = 1 y dos clientes eligen la misma franja | Solo uno reserva | API | ✅ 08-Dic (API): con cupo 3 y 2 reservas en la franja, tres clientes reservan a la vez la última plaza → solo uno pasa, los otros reciben "Ese horario ya no está disponible" |
| S06-EXC1 | EXC | Negocio cambia su horario con citas ya agendadas fuera del nuevo horario | Sin crash; citas existentes siguen válidas | SQL | ⬜ |
| S06-EXC2 | EXC | Zona horaria del dueño vs. dispositivo al reprogramar (DD/MM/AAAA HH:MM) | Hora correcta en la zona del negocio | UI | ⬜ |
| S06-SEC1 | SEC | Cliente lee `business_payment_info` de un negocio donde no tiene pedidos | Rechazado | API | ✅ |
| S06-SEC2 | SEC | Cliente cambia `deposit_amount` o `accepted_at` de su cita | Rechazado | API | ✅ |
| S06-CON1 | CON | Pagar apartado al mismo tiempo que corre `expire_unpaid_deposits` | La cita no queda cancelada con apartado pagado | SQL | ⬜ |
| S06-CON2 | CON | Cliente cancela mientras el negocio confirma | Estado final consistente, sin comisión duplicada | API | ⬜ |

### S07 — Mandados y fletes

Cuentas: `cliente.activo`, `repartidor.independiente`, `repartidor.flete`, `repartidor.nuevo`.

| ID | Tipo | Caso | Esperado | Capa | Estado |
|---|---|---|---|---|---|
| S07-HP1 | HP | Crear mandado simple, driver acepta, entrega y cobra | `kind=errand`, sin negocio; el cliente paga tarifa + dinero | UI | 🟡 08-Dic (API): `create_errand` → oferta a 1 independiente → acepta, sale y entrega con PIN: `kind=errand`, total = tarifa 40, sin cuota de plataforma; falta la UI |
| S07-HP2 | HP | Contraoferta: driver propone, cliente acepta | Queda asignado con la nueva tarifa | UI | 🟡 08-Dic (API): contraoferta de 50 aceptada por el cliente → asignado con la nueva tarifa (total 150 = 100 adelanto + 50); falta la UI |
| S07-HP3 | HP | `driver_picks_up`: driver recoge el dinero y luego sale | Antes de recogerlo la base no deja salir, soltar ni cancelar | UI/SQL | 🟡 08-Dic (API): antes de recoger el dinero no sale ("Primero recoge el dinero con el cliente"); tras recogerlo no se puede soltar ni cancelar; entrega correcta; falta la UI |
| S07-HP4 | HP | Flete con camioneta | Solo vehículos con `allows_freight` y rank suficiente | UI | ⬜ |
| S07-BVA1 | BVA | Tarifa propuesta = mínimo −1, mínimo, mínimo +1 por tipo (valores del seed: simple 30, con espera 60, documentos 35, flete 200) | Debajo del mínimo se rechaza | API | ✅ 08-Dic (API): mínimo −1 rechazado y mínimo aceptado en los 4 tipos (simple 30, `with_wait` 60, `document` 35, `freight` 200). Claves de tipo reales: `simple`, `with_wait`, `document`, `freight` |
| S07-BVA2 | BVA | Dinero adelantado = tope −1, tope, tope +1 (seed 800; default 500) | Sobre el tope se rechaza | API | ✅ |
| S07-BVA3 | BVA | Mandados abiertos del cliente: 3.º y 4.º (`errand_max_open_per_client` 3) | El 4.º se rechaza | API | ✅ |
| S07-BVA4 | BVA | Mandado sin repartidor a los 29, 30 y 31 min | Se cancela solo y avisa | SQL | 🟡 08-Dic (SQL): el mandado nace con `expires_at` = +30.00 min; falta ver que el cron lo cancele (dos mandados de prueba vencen 17:52 UTC) |
| S07-BVA5 | BVA | Contraoferta a los 9:59 y 10:01 | Vence a los 10 min | SQL | ⬜ |
| S07-NEG1 | NEG | INSERT directo de un mandado | Bloqueado: solo `create_errand` | API | ✅ |
| S07-NEG2 | NEG | Tipo inválido, descripción vacía, sin puntos de recogida/entrega | Rechazado | API | ✅ |
| S07-NEG3 | NEG | Segunda contraoferta pendiente del mismo driver | Una sola pendiente | API | ✅ 08-Dic (API): una segunda contraoferta del mismo driver deja la anterior en `withdrawn`; solo queda una `pending` |
| S07-NEG4 | NEG | Cliente cancela cuando el driver ya salió o recogió su dinero | Rechazado | API | ✅ 08-Dic (API): cliente no cancela con el dinero recogido ("contacta a soporte") ni en camino ("Ya no puedes cancelar este mandado") |
| S07-SAD1 | SAD | Contraoferta rechazada | Driver recibe "Contraofertas rechazadas" | UI | ⬜ |
| S07-COR1 | COR | Dos drivers contraofertan al mismo tiempo; cliente acepta una | La otra queda cerrada | API | ✅ 08-Dic (API): con varias contraofertas, al aceptar una las demás pasan a `expired` |
| S07-COR2 | COR | Mandado entregado: cobro total vs. solo tarifa si ya recogió el adelanto | Monto correcto en cada método | SQL | ✅ 08-Dic (API): `driver_picks_up` con adelanto 100 y tarifa 50 → total 150, queda `paid`, cuota de plataforma 0 |
| S07-SEC1 | SEC | Un negocio ve mandados (`business_id` nulo) | No | API | ✅ |
| S07-SEC2 | SEC | Oferta de mandado expone dirección o datos del cliente antes de aceptar | No | API | ✅ 08-Dic (API): `driver_offers` de un mandado no trae cliente, teléfono ni dirección de entrega (solo distancia y descripción); leer la fila directo en `orders` devuelve vacío |
| S07-CON1 | CON | Dos drivers aceptan el mismo mandado | Solo uno | API | ✅ 08-Dic (API): dos drivers aceptan el mismo mandado a la vez → uno gana y el otro recibe error |
| S07-CON2 | CON | Cliente cancela mientras el driver acepta | Estado final consistente | API | ⬜ |

### S08 — Negocio: alta, aprobación, estados, horarios y perfil

Cuentas: `negocio.floreria` (pendiente), `negocio.ferreteria` (suspendido), `negocio.rinconcito` (inactivo), `negocio.multi`, `admin`.

| ID | Tipo | Caso | Esperado | Capa | Estado |
|---|---|---|---|---|---|
| S08-HP1 | HP | Crear negocio con dirección por campos | Nace `pending_approval`, `plan=free`, `isOpen=false` | UI | ✅ 08-Dic: tienda y servicios nacen `pending_approval` |
| S08-HP2 | HP | Admin aprueba → dueño abre → aparece en el listado del cliente | Visible solo cuando está `active` y abierto | UI | ✅ 08-Dic: `qa.negocio.nuevo` registra negocio (Pausado, `pending_approval`), el admin lo aprueba (`app_admin_set_business_status`), el dueño lo abre y anon lo lee; sin catálogo no aparece en el listado del cliente (BUG-10) |
| S08-HP3 | HP | Horario automático abre y cierra solo (zona del negocio) | `apply_opening_schedule` cambia `isOpen` solo en transiciones; abrir a mano se respeta hasta el siguiente cambio | SQL/UI | ⬜ |
| S08-HP4 | HP | Desactivar y reactivar negocio | `set_business_active`; rechaza con pedidos en curso | UI | ⬜ |
| S08-HP5 | HP | Logo y portada: subir, cambiar de extensión, quitar | Se ve; limpieza de archivo viejo (conocido: queda huérfano) | UI | ⬜ |
| S08-BVA1 | BVA | `prepTimeMinutes` 4, 5, 180, 181 | Rango 5–180 | API | ✅ |
| S08-BVA2 | BVA | `minOrder` −1, 0, muy grande | Define y respeta | API | ✅ |
| S08-BVA3 | BVA | Horario: apertura = cierre; 00:00–24:00; día sin horario | Sin comportamientos ambiguos | UI/SQL | ⬜ |
| S08-NEG1 | NEG | Negocio suspendido / inactivo intenta abrir (a mano y por horario automático) | No puede abrir | UI/SQL | 🟡 pendiente y suspendido no abren (BUG-05 corregido; UI: "Tu negocio está en revisión. Podrás abrirlo cuando la plataforma lo apruebe."); falta horario automático |
| S08-NEG2 | NEG | Desactivar con pedidos en curso | Rechazado | UI | ⬜ |
| S08-NEG3 | NEG | Teléfono inválido, nombre vacío, dirección incompleta | Validación | UI | ✅ 08-Dic: vacíos, teléfono de 9 dígitos y estado obligatorio validan |
| S08-COR1 | COR | Zona horaria: **Tuxpan, Nayarit es Zona Pacífico**; el valor por defecto de la app es Centro | Verificar si un negocio nuevo abre/cierra una hora desfasada si el dueño no cambia la zona | UI/SQL | ⬜ |
| S08-COR2 | COR | Horario automático activado y el dueño cierra a mano a mitad de turno | Se respeta hasta el siguiente cambio del horario | SQL | ⬜ |
| S08-COR3 | COR | Dueño con 2 negocios cambia de negocio activo con pedidos pendientes en ambos | Globos y listas por negocio sin mezclarse | UI | ⬜ |
| S08-SEC1 | SEC | Dueño cambia `status`, `plan`, `platformFee`, `weeklyDebt`, `rating`, `ownerId`, o borra el negocio por API | `businesses_guard` / `guard_delete` rechazan | API | ✅ |
| S08-SEC2 | SEC | Dueño A edita catálogo, horario o pedidos del negocio B | RLS rechaza | API | ✅ |
| S08-SEC3 | SEC | Escribir en `coco-media` bajo la carpeta de otro negocio/usuario | Rechazado | API | ✅ |
| S08-AUTH1 | AUTH | Negocio `pending_approval` intenta recibir pedidos | No recibe | UI/API | ✅ |
| S08-ERR1 | ERR | Subir imagen sin red o de gran tamaño / formato no soportado | Error claro; no queda a medias | UI | ⬜ |

### S09 — App Admin

Prerrequisito: 4400 aplicada y `admin@coco.test` con rol `admin`.

| ID | Tipo | Caso | Esperado | Capa | Estado |
|---|---|---|---|---|---|
| S09-HP1 | HP | Resumen: cifras y pendientes coinciden con SQL | Coinciden | UI/SQL | ⬜ |
| S09-HP2 | HP | Aprobar negocio pendiente; suspender; reactivar; desactivar | Cambia estado, avisa al dueño y deja fila en `admin_audit_log` | UI | 🟡 aprobar con confirmación y push al dueño ✅; faltan suspender/reactivar/desactivar y `admin_audit_log` |
| S09-HP3 | HP | Registrar pago, cargo y abono manual | Asiento en ledger y bitácora | UI | ⬜ |
| S09-HP4 | HP | Resolver reporte de cita (procede con sanción/suspensión; se desestima) | Sanción al adeudo / sin sanción | UI | ⬜ |
| S09-HP5 | HP | Editar ajustes de plataforma y catálogos (giro, grupo, vehículo) | Las apps los leen (caché de 5 min) | UI | ⬜ |
| S09-HP6 | HP | Suspender usuario global y por app | Surte efecto en las apps | UI | ⬜ |
| S09-BVA1 | BVA | Ajustes: tarifa 0, negativa, decimal, texto, muy grande; `%` > 100 | Valida rango | UI/API | ✅ |
| S09-NEG1 | NEG | Monto de pago vacío / 0 / negativo / con letras | Rechazado | UI | ⬜ |
| S09-NEG2 | NEG | Desactivar un giro en uso | Se oculta (`active=false`), no se borra; lo registrado se conserva | UI | ⬜ |
| S09-AUTH1 | AUTH | Perder el rol admin con la sesión abierta | La siguiente llamada falla (`is_admin()` se revalida en cada RPC) | UI/API | ⬜ |
| S09-SEC1 | SEC | Cuenta no admin llama `app_admin_*` | Rechazado en todas las funciones | API | ✅ |
| S09-SEC2 | SEC | Las `admin_*` originales con token de usuario o `anon` | Sin permiso | API | ✅ |
| S09-SEC3 | SEC | Bitácora `admin_audit_log` no editable ni borrable por nadie desde la API | Inmutable | API | ✅ |
| S09-EC1 | EC | Listas con 0 resultados, búsqueda con acentos, orden y filtros combinados | Estados vacíos | UI | ⬜ |
| S09-ERR1 | ERR | Admin aprueba el mismo negocio desde dos dispositivos | Segunda acción idempotente o con aviso | UI | ⬜ |

### S10 — Seguridad y RLS (ataque directo a la API)

Se prueba sin pasar por la app, con el token de cada cuenta y con `anon`. Para cada tabla y función: ¿puede un usuario leer, insertar, actualizar o borrar lo que no es suyo?

| ID | Tipo | Caso | Esperado | Capa | Estado |
|---|---|---|---|---|---|
| S10-SEC1 | SEC | Con `anon`: leer `users`, `orders`, `order_items`, `user_addresses`, `push_tokens`, `business_ledger`, `order_pins`, `business_payment_info` | Vacío o 401 | API | ✅ |
| S10-SEC2 | SEC | Con `anon`: leer catálogo público (negocios, productos) | Solo lo que debe ser público y solo negocios `active` | API | ✅ |
| S10-SEC3 | SEC | IDOR: cambiar el `id` en cada ruta de lectura/escritura entre dos cuentas del mismo rol | Rechazado siempre | API | ⬜ |
| S10-SEC4 | SEC | Mass assignment: update con columnas protegidas (`role`, `status`, `platform_fee`, `accepted_at`, `deposit_amount`, `cancelled_by`, `expires_at`, `client_id`) | Rechazado por triggers | API | ✅ |
| S10-SEC5 | SEC | Enumerar todas las funciones `public.*` y comprobar `EXECUTE` por rol (`anon`, `authenticated`) | Solo las previstas; ninguna `SECURITY DEFINER` sin validar `auth.uid()` | SQL | 🟡 |
| S10-SEC6 | SEC | Funciones `SECURITY DEFINER` con `search_path` vacío; RPC con UUID de otro usuario como parámetro | Valida pertenencia | SQL/API | 🟡 |
| S10-SEC7 | SEC | `send-push`: llamar sin header secreto, con secreto incorrecto y con payload malformado | 401/400; no envía | API | ✅ |
| S10-SEC8 | SEC | `register_push_token` con token de otro usuario; spam de tokens | Limitado a su cuenta | API | ✅ |
| S10-SEC9 | SEC | Storage `coco-media`: leer/escribir/borrar fuera de la ruta propia; subir archivo no imagen o muy grande | Rechazado | API | ✅ |
| S10-SEC10 | SEC | Deep links `coco-*://` y `exp://`: redirección OAuth a un esquema de otra app instalada | No filtra el token | UI | ⬜ |
| S10-SEC11 | SEC | Token JWT de cuenta eliminada / suspendida / anonimizada | Sin acceso | API | 🟡 |
| S10-SEC12 | SEC | Fuga por mensajes de error (stack, SQL, nombres de tablas) en respuestas y diálogos | Mensajes genéricos | API/UI | ⬜ |
| S10-SEC13 | SEC | Realtime: suscribirse a `orders`/`order_items`/`order_offers` de otro usuario | RLS filtra los eventos | API | ⬜ |
| S10-SEC14 | SEC | Texto con HTML/JS/SQL (`<script>`, `'; drop table`) en nombre, notas, dirección, motivo, reseña | Se guarda como texto y se muestra inerte | API/UI | ⬜ |
| S10-SEC15 | SEC | Contraseñas, tokens y claves en logs (`console.log`), en `.env` versionado, en APK (anon key es pública; **service_role no debe estar**) | Sin secretos privados | UI | ⬜ |
| S10-SEC16 | SEC | `my_order_pin` fuerza bruta de 4 dígitos por un driver: 5 intentos por pedido | Bloqueo real, también reiniciando la app | API | ✅ |
| S10-AUTH1 | AUTH | Enumeración de cuentas por mensajes de login/registro/recuperar | Mensajes no revelan si el correo existe (o está aceptado y documentado) | UI | ⬜ |
| S10-AUTH2 | AUTH | Rate limit de login, recuperar contraseña y canje de códigos | Aplicado | API | ⬜ |
| S10-AUTH3 | AUTH | Token en SecureStore tras cerrar sesión | Se borra | UI | ⬜ |

### S11 — Concurrencia y race conditions

Se simulan con dos llamadas paralelas (scripts con `Promise.all`, dos `psql`, o dos dispositivos). El esperado común: **un solo ganador, estado final consistente, sin dobles cobros ni dobles asientos**.

| ID | Tipo | Caso | Esperado | Capa | Estado |
|---|---|---|---|---|---|
| S11-CON1 | CON | Negocio acepta en el mismo segundo en que `expire_pending_orders` cancela | Un solo estado final; sin push contradictorio | SQL | ⬜ |
| S11-CON2 | CON | Cliente (cita) cancela y negocio confirma a la vez | Un solo estado | API | ⬜ |
| S11-CON3 | CON | Dos independientes aceptan la misma oferta | Uno gana; otro error limpio | API | ⬜ |
| S11-CON4 | CON | Driver acepta oferta justo cuando vence (90 s) o cuando el negocio la cancela | Rechazo coherente | API | ⬜ |
| S11-CON5 | CON | Driver con límite N acepta N+1 ofertas en paralelo | Respeta el límite | API | ⬜ |
| S11-CON6 | CON | Dos entregas confirman a la vez el mismo pedido (doble toque / dos dispositivos) | Una sola cuota; un solo asiento en ledger | API | ✅ |
| S11-CON7 | CON | Entrega con crédito de Coco en paralelo cerca del tope semanal | No excede el tope | SQL | ⬜ |
| S11-CON8 | CON | Pago del admin y entrega en paralelo sobre el mismo negocio | `weeklyDebt` = suma del ledger | SQL | ⬜ |
| S11-CON9 | CON | Última franja de una cita: dos clientes reservan a la vez | Solo uno | API | ⬜ |
| S11-CON10 | CON | Pago de apartado vs. `expire_unpaid_deposits` | Sin cita cancelada con apartado pagado | SQL | ⬜ |
| S11-CON11 | CON | Canje de un mismo código por dos dueños | Un vínculo | API | ⬜ |
| S11-CON12 | CON | Dos pedidos de un mismo cliente a la vez (doble toque en "Pedir") | Un solo pedido o dos válidos, nunca uno duplicado accidental | UI/API | ⬜ |
| S11-CON13 | CON | Asignación manual y automática simultáneas | Un repartidor | SQL | ⬜ |
| S11-CON14 | CON | Reintento del cron (`pg_cron`) solapado con una ejecución lenta | Sin dobles avisos ni doble cancelación | SQL | ⬜ |
| S11-CON15 | CON | Realtime: eventos fuera de orden o repetidos tras reconexión | La UI converge al estado de la base (recarga a los 45 s en driver) | UI | ⬜ |
| S11-CON16 | CON | Dueño edita producto/horario mientras un cliente lo agrega o confirma | El cliente recibe rechazo claro, sin pedido inconsistente | API | ⬜ |
| S11-CON17 | CON | Dos admins operan el mismo negocio (aprobar/suspender/pago) | Bitácora ordenada; sin pérdida de actualización | API | ⬜ |
| S11-CON18 | CON | Mismo usuario hace login desde dos dispositivos y registra token push en ambos | Ambos tokens válidos; el token de un teléfono pasa al nuevo usuario si cambia de cuenta | API | ⬜ |

### S12 — Notificaciones push y bandeja

Prerrequisito: build con `google-services.json` y `send-push` desplegada; Expo Go no sirve.

| ID | Tipo | Caso | Esperado | Capa | Estado |
|---|---|---|---|---|---|
| S12-HP1 | HP | "Enviar notificación de prueba" en cada app | Llega con la app en primer plano, segundo plano y cerrada | UI | 🟡 push real recibida en emulador (aprobación de negocio); falta el botón de prueba en cada app |
| S12-HP2 | HP | Pedido nuevo, recordatorio (5 min antes), cancelado por cliente, vencido | Llegan al dueño con la app cerrada; tocar abre el pedido | UI | 🟡 08-Dic: llega "Nuevo pedido · QA Cliente · $70.00" a Negocios al crear el pedido desde el cliente; faltan recordatorio, cancelado y vencido |
| S12-HP3 | HP | Avisos al driver (asignado, quitado, cancelado, invitación) y al cliente (confirmado, cancelado, reembolso) | Cada uno abre la pantalla correcta | UI | ⬜ |
| S12-HP4 | HP | Oferta con sonido propio (canal `offers`) y vida corta (2 min) | Suena; no llega una oferta vencida | UI | ⬜ |
| S12-HP5 | HP | Bandeja `user_notifications`: llega, marca leída, 60 días de retención | Realtime | UI | ⬜ |
| S12-NEG1 | NEG | Apagar un tipo de aviso en preferencias | No se envía (`send_push` respeta `notification_prefs`) pero se conserva el resto | UI | 🟡 |
| S12-NEG2 | NEG | Denegar el permiso del sistema y luego concederlo | Reintenta registrar token al volver a primer plano | UI | ⬜ |
| S12-EC1 | EC | Cerrar sesión: el token se borra y ya no llegan avisos del usuario anterior | Sin avisos cruzados | UI | ⬜ |
| S12-COR1 | COR | Cambiar de cuenta en el mismo teléfono | El token pasa al usuario nuevo | UI/API | ⬜ |
| S12-ERR1 | ERR | Token `DeviceNotRegistered` | Se borra de `push_tokens` | SQL | ⬜ |
| S12-ERR2 | ERR | Función `send-push` caída / sin secreto en Vault | Solo un WARNING; la operación del pedido no falla | SQL | ✅ |
| S12-SEC1 | SEC | Payload de push con datos de otro cliente (teléfono, dirección) | Sin datos sensibles en el texto del aviso | UI | ✅ |

### S13 — Resiliencia: red, segundo plano y Realtime

| ID | Tipo | Caso | Esperado | Capa | Estado |
|---|---|---|---|---|---|
| S13-ERR1 | ERR | Modo avión en cada pantalla principal y al ejecutar cada acción importante | Mensaje de error o aviso "Sin conexión"; sin spinner infinito; sin duplicar al volver | UI | ⬜ |
| S13-ERR2 | ERR | Red intermitente (3G lento, pérdida a mitad de una petición) | Timeout con reintento manual; sin estado inconsistente | UI | ⬜ |
| S13-ERR3 | ERR | Supabase responde 500/503 | Mensaje genérico; sin pantalla en blanco | UI | ⬜ |
| S13-ERR4 | ERR | Realtime se cae y se reconecta | La lista se pone al día | UI | ⬜ |
| S13-EC1 | EC | App en segundo plano 1 min, 30 min y 12 h; luego volver | Datos y sesión al día; latido de driver continúa o se desconecta según reglas | UI | ⬜ |
| S13-EC2 | EC | Cambiar hora/zona horaria del dispositivo | Cuenta regresiva y horarios usan hora del servidor o del negocio, no del teléfono | UI | ⬜ |
| S13-EC3 | EC | Matar la app durante una acción (crear pedido, subir imagen) | Sin pedidos ni archivos a medias | UI | ⬜ |
| S13-EXC1 | EXC | Respuestas con campos NULL (negocio sin imágenes, pedido sin repartidor, usuario sin teléfono) | Sin crashes (`undefined`) | UI | ⬜ |
| S13-EXC2 | EXC | Listas muy largas (200+ pedidos, 500 productos) | Rendimiento aceptable y paginación (driver: 30 en 30) | UI | ⬜ |
| S13-EXC3 | EXC | Dashboard con más de 200 pedidos | Documentar el truncamiento conocido | UI | ⬜ |
| S13-COR1 | COR | Reloj del servidor vs. cuenta regresiva del cliente cuando el teléfono tiene la hora desfasada | La cuenta regresiva sale de `expires_at` y no de un temporizador local | UI | ⬜ |

### S14 — Eliminar cuenta, privacidad y UI

| ID | Tipo | Caso | Esperado | Capa | Estado |
|---|---|---|---|---|---|
| S14-HP1 | HP | Eliminar cuenta sin historial | Borra todo | UI | ✅ |
| S14-HP2 | HP | Eliminar cuenta con historial | Anonimiza (nombre, teléfono, correo, foto); conserva pedidos; acceso bloqueado; negocios con pedidos quedan desactivados y sin teléfono ni imágenes | UI/SQL | ✅ |
| S14-NEG1 | NEG | Eliminar con pedido en curso (cliente, dueño o driver) o con adeudo | Rechazado y la pantalla explica por qué | UI | 🟡 |
| S14-NEG2 | NEG | Contraseña incorrecta al confirmar eliminación | Rechazado | UI | ⬜ |
| S14-SEC1 | SEC | Tras eliminar: login con la cuenta anonimizada y reutilizar el correo para registrarse | Login bloqueado; el correo queda libre o definido | UI | 🟡 |
| S14-SEC2 | SEC | Dirección de entrega y datos del cliente en pedidos antiguos tras anonimizar | Pendiente de política (purga): documentar | SQL | 🟡 |
| S14-UI1 | EC | Modo oscuro y claro en cada pantalla; ninguna usa color directo | Legibilidad y contraste | UI | ⬜ |
| S14-UI2 | EC | Teclado abierto en formularios largos y hojas inferiores (botones fijos visibles) | No tapa campos ni botones | UI | ⬜ |
| S14-UI3 | EC | Textos largos / fuente del sistema grande / nombres con acentos y emojis | No se corta ni solapa | UI | ⬜ |
| S14-UI4 | EC | Pantallas pequeñas (360×640) y altas (20:9); barra flotante sobre el contenido | Contenido accesible (padding ~110) | UI | ⬜ |
| S14-UI5 | EC | Accesibilidad: lectores de pantalla, objetivos táctiles ≥ 44 pt, contraste de estados punto+texto | Etiquetas presentes | UI | ⬜ |
| S14-UI6 | EC | Copy: todo en español de México, sin textos en inglés ni claves crudas | Revisión de pantallas | UI | ⬜ |

---

### S15 — Negocio cerrado, entrega propia, inventario y ajustes (migraciones 7100–7400)

Cuentas: `qa.negocio.nuevo` (negocio `QA_Negocio_Nuevo`, producto `Producto QA`), `qa.cliente`, `cliente.activo`.

| ID | Tipo | Caso | Esperado | Capa | Estado |
|---|---|---|---|---|---|
| S15-CLO1 | HAP | Cerrar el negocio con pedidos pendientes de envío y recoger y uno aceptado | Los pendientes quedan `cancelled` por `business` con motivo; el aceptado sigue | API | ✅ 08-Dic |
| S15-CLO2 | NEG | Cliente pide a un negocio cerrado | "El negocio está cerrado por ahora" | API | ✅ 08-Dic |
| S15-CLO3 | NEG | Aceptar un pedido pendiente con el negocio cerrado (cierre por SQL, sin cancelar) | "Abre tu negocio para aceptar pedidos"; al abrir sí acepta | API | ✅ 08-Dic |
| S15-CLO4 | HAP | App-business: cerrar con pedidos en cola | Diálogo "Hay pedidos en cola" con el número; Seguir abierto / Cerrar y cancelar | UI | ✅ 08-Dic: con 1 pendiente muestra el diálogo; "Cerrar y cancelar" cierra y el pedido queda cancelado por el negocio |
| S15-CLO5 | NEG | App-client: el negocio cierra con el carrito armado y el cliente confirma | Mensaje "El negocio cerró y ya no recibe pedidos"; un servicio con cita no se bloquea | UI | ✅ 08-Dic: con el negocio cerrado en tiempo real, la pantalla Confirmar pedido muestra "El negocio está cerrado por ahora" y deshabilita "Hacer pedido". La revisión al confirmar (carrera) solo se probó por API; servicio con cita ⬜ |
| S15-OWN1 | HAP | El dueño se asigna el pedido ("Lo entrego yo") sin vínculo en `business_drivers`, lo marca en camino y lo entrega con PIN | `driver_type='business'`, `delivered`, `paid` | API | ✅ 08-Dic |
| S15-OWN2 | HAP | Misma ruta en app-business: "Lo entrego yo" → "Salir a entregar" → PIN → "Confirmar entrega" | Pedido entregado; PIN incorrecto muestra error | UI | ✅ 08-Dic: sin PIN (negocio sin PIN) y con PIN; PIN erróneo "El PIN no es correcto…"; con el PIN bueno queda `delivered`/`paid` |
| S15-STK1 | HAP | Producto con inventario 3: pedir 2, pedir 2 más, cancelar el primero | 2.º rechazado "solo tiene 1 disponibles"; al cancelar el inventario vuelve a 3 | API | ✅ 08-Dic |
| S15-STK2 | BVA | Inventario 0 | "Producto QA está agotado" | API | ✅ 08-Dic |
| S15-STK3 | CON | Dos pedidos a la vez por la última pieza | Solo uno entra, inventario 0 | API | ✅ 08-Dic |
| S15-STK4 | BVA | Cantidad 100 sin máximo propio / 99 | 100 rechazado "permite máximo 99 por pedido"; 99 entra | API | ✅ 08-Dic |
| S15-STK5 | HAP | App-business: campos "Cantidad máxima por pedido" e "Inventario" en el producto (el inventario no aparece en servicios); app-client: "Agotado" y tope en el selector de cantidad | Se guardan y se respetan | UI | ✅ 08-Dic: formulario del negocio guarda `stock`; cliente: BUG-28 corregido y verificado (con inventario 2 el "+" se detiene en 2 y el carrito dice "Máx. 2 por pedido") |
| S15-SET1 | HAP | `offer_ttl()` lee `offer_ttl_seconds`; el admin lo edita (30–600) y aparece en Ajustes → Ofertas | 90 s por defecto; valores fuera de rango rechazados | API / UI | ✅ 08-Dic: admin ve "Segundos que dura una oferta…" en Ofertas y "Tope de unidades…" en Pedidos; 20 rechazado "debe estar entre 30 y 600 (entero)"; 60 guardado y `offer_ttl()`=00:01:00 (restaurado a 90) |
| S15-ERR1 | HAP | Mandado nuevo | `pin_required=false`; mandados abiertos también | API | ✅ 08-Dic |
| S15-ERR2 | HAP | App-client: formulario de mandado | "Verificación de PIN" aparece desactivada ("próximamente") | UI | ✅ 08-Dic |

## 7. Matriz de cobertura por tipo de caso

Dónde se ejerce cada tipo (para detectar huecos entre sesiones):

| Tipo | Sesiones |
|---|---|
| Happy Path | S01–S09, S12, S14 |
| Edge Cases | S01, S04, S08, S09, S12–S14 |
| Negative | S01–S09, S12, S14 |
| Sad Path | S02, S05, S06, S07 |
| Corner Cases | S02–S08, S12, S13 |
| Error Handling | S01, S02, S04, S08, S09, S12, S13 |
| Exception Cases | S01–S03, S04, S05, S06, S13 |
| Boundary Value | S01–S08, S09 |
| Security | S01–S10, S12, S14 |
| Auth | S01, S08, S09, S10 |
| Concurrency / Race | S04–S07, S09, S11 |

---

## 8. Automatización sugerida (después de cada sesión)

Lo que convenga dejar como prueba repetible para no volver a probarlo a mano:

- **Backend (SQL en transacción con rollback)**, un archivo por área en `supabase/tests/` (hoy no existe): precios y ledger (S03), transiciones de pedido (S02), límites y vencimientos (S05–S07), RLS por rol (S10).
- **Jest en `shared`**: `shared/utils/address.ts` (`formatAddress`, `validateAddress`, `parseAddressParts`, `lookupPostalCode`), mappers, cálculo de carrito, validadores de teléfono/CLABE/horarios (hoy sin pruebas).
- **Jest en `app-driver`**: ampliar los 14 existentes (cambio, distancias, estados de oferta).
- **Script de concurrencia** (`Promise.all` contra RPC) para S11.
- **Pipeline**: `npm run typecheck && npm run lint && npm test` como compuerta antes de cada build EAS.

---

## 9. Registro de bugs

| ID | Sesión/caso | Severidad | App/capa | Descripción y pasos | Esperado vs. actual | Evidencia | Estado |
|---|---|---|---|---|---|---|---|
| BUG-01 | S01-HP1 (client) | Baja | app-client UI | Cuenta nueva sin nombre: Inicio saluda "Hola, Usuario", pero Perfil muestra nombre "Coco" y avatar con iniciales "SC" (+ "Sin teléfono"). Repro: registrar `qa.cliente@coco.test` y abrir Perfil. | Esperado: mismo fallback en ambas pantallas (p. ej. "Usuario" / inicial del correo). Actual: dos fallbacks distintos y iniciales sin sentido | captura `perfil.png` | Corregido: "Usuario" / inicial "U" en Perfil y alta (shared); falta verificar en UI |
| BUG-02 | S08 (alta negocio, business) | Baja | app-business UI | Tras guardar el alta del negocio y pulsar Aceptar en "¡Bienvenido a Coco!", Inicio sigue mostrando el estado sin negocio (título "Configurar mi negocio", tarjeta "¡Haz crecer tu negocio! Registra tu establecimiento para empezar." y botón Comenzar). Repro: cuenta nueva `qa.negocio.tienda@coco.test` → Comenzar → completar alta → Aceptar. | Esperado: Inicio refleja el negocio recién creado (nombre, estado Pausado). Actual: solo se actualiza tras cerrar y reabrir la app | capturas `b20.png` (antes) y `b22.png` (después de relanzar) | Corregido y verificado en UI 08-Dic: `fetchBusinesses` sincroniza el negocio activo (shared/useBusiness); tras Aceptar, Inicio muestra "QA_Negocio_Nuevo" en Pausado sin recargar |
| BUG-03 | S09 (admin) / arranque | Alta (bloqueante) | app-admin build / shared | El APK release de app-admin se cierra al abrir (SIGABRT): `Error: Cannot find native module 'ExpoWebBrowser'`. Repro: `build-apk.ps1 -App admin -Abi x86_64`, instalar y abrir `com.mannlex21.coco_app.admin`. | Esperado: la app abre al login. Actual: cierre inmediato, no se puede probar ningún caso de S09 | Causa verificada en código: `shared/components/index.ts:2` reexporta `GoogleButton`, y `shared/components/GoogleButton.tsx:12` importa `expo-web-browser`; `app-admin/package.json` no declara `expo-web-browser` (sí lo declaran app-business, app-client y app-driver), así que el módulo nativo no entra al APK. logcat del 08-Dic 04:38 | **Corregido y verificado 08-Dic**: se añadió `expo-web-browser: ~58.1.0` a `app-admin/package.json` (y al lockfile), se recompiló el APK x86_64 y la app abre al login; login con `admin@coco.test` OK (migración 4400 aplicada). Cerrado |
| BUG-04 | S05 (alta de vehículo, driver) | Alta (bloqueante) | app-driver / RPC `driver_save_vehicle` | Un repartidor nuevo no puede registrar su vehículo: al pulsar "Guardar y continuar" sale "No se pudo guardar — Could not find the function public.driver_save_vehicle(p_brand, p_color, p_model, p_plate, p_type) in the schema cache". Repro: registrar `qa.driver.bici@coco.test`, elegir Bicicleta, Guardar y continuar. | Esperado: vehículo guardado y entrada a Inicio con vehículo activo. Actual: error en cualquier tipo de vehículo; solo queda "Lo haré después" | Causa verificada: `app-driver/src/hooks/useVehicles.ts:60-68` manda `p_id: id ?? undefined` y `p_photo_url: undefined`; `JSON.stringify` descarta las claves `undefined`, así que llegan 5 de los 7 parámetros. La función (`migrations/20260101003100_driver_vehicles.sql:50` y `…004100_catalogs_in_db.sql:116`) declara `p_id` y `p_photo_url` sin DEFAULT y PostgREST no la encuentra. Prueba por API (07-Dic): 5 parámetros → PGRST202; 7 parámetros con `null` y tipo inválido → P0001 "Tipo de vehículo no válido" (la función sí existe) | **Corregido y verificado 08-Dic**: `useVehicles.ts` envía `p_id: id ?? null` y `p_photo_url: null`; APK driver recompilado; `qa.driver.bici` guarda Bicicleta, entra a Inicio y la API devuelve su vehículo activo. Cerrado |
| BUG-05 | S08/S09 (aprobación, business) | Media | app-business + trigger `businesses_guard` | Un negocio con status `pending_approval` (Perfil: "EN REVISIÓN") puede ponerse en "Abierto" desde Inicio. Repro: `qa.negocio.tienda@coco.test` recién registrado → interruptor de Estado del negocio. | Esperado: no puede abrir hasta que el admin lo apruebe (regla confirmada por el dueño del producto el 08-Dic). Actual: abre sin aprobación; la UI (`canOpenBusiness`) y el trigger solo bloqueaban `inactive` y `suspended` | `a`/`b23.png` (Abierto con EN REVISIÓN) | Arreglo escrito, sin desplegar: `app-business/src/utils/businessStatus.ts` (`canOpenBusiness` solo `active` + `cannotOpenReason`), `StatusCard.tsx`, y migración `20260101005000_business_open_requires_approval.sql` (el trigger fuerza `isOpen = false` si status ≠ active y cierra los ya abiertos). Migración aplicada el 08-Dic (verificado por API: los 3 negocios no activos del seed —suspendido, pendiente, inactivo— tienen `isOpen = false`). **Verificado 08-Dic**: por API, el dueño de Florería Bugambilia (pendiente) hace PATCH `isOpen:true` y la fila queda `isOpen:false`; en la UI (APK business recompilado) el interruptor muestra "Negocio no disponible — Tu negocio está en revisión. Podrás abrirlo cuando la plataforma lo apruebe." y el negocio sigue Pausado. Cerrado |
| BUG-06 | S02/S04 (integridad del pedido, API) | **Crítica** | backend: `orders`, `order_items`, `orders_guard_update` | Un cliente con su propio token podía: crear un pedido ya `accepted`/`paid`, mandar `subtotal`/`total` distintos de sus artículos, insertar artículos con `price_at_order` o `selected_modifiers` inventados (también negativos), de otro negocio o con cantidad negativa, agregar artículos a un pedido ya aceptado, fijar su `expires_at`, y pedir a un negocio `pending_approval`. | Esperado: precios, subtotal, envío y total los fija el servidor; el cliente solo elige productos y cantidades. Actual: todo lo que mandaba el cliente se guardaba. | Migración `20260101005100_order_integrity.sql`: `orders_force_initial_state`, `order_items_price` (precio y extras desde el catálogo), `order_items_resync_total` (recalcula subtotal, envío y total), `order_items` rechazados fuera de `pending`; `orders_check_business` exige negocio `active`. Verificado por API con cada vector (S04-SEC1..4) y con un pedido real entregado. | ✅ Corregido (migración 5100) |
| BUG-07 | S02/S05 (asignación, business) | Media | app-business `OrderDetailScreen` | Con "autoasignar" activo y sin repartidor propio disponible al aceptar, el pedido queda `accepted` y el dueño no tenía botones: ni asignar a mano ni ofrecer a independientes (la autoasignación solo corre al aceptar). El aviso decía "Visible para repartidores independientes" aunque nadie lo había recibido (oferta de 90 s ya vencida). | Esperado: el dueño puede asignar o reofrecer en cualquier momento. Actual: callejón sin salida hasta que vence. | `OrderDetailScreen.tsx`: "Asignar repartidor propio" y megáfono visibles también con autoasignación (el megáfono se oculta solo si el negocio es solo `own`). Verificado en UI: oferta creada (1 oferta activa) y aviso actualizado. | ✅ Corregido (requiere APK nuevo) |
| BUG-08 | S02/S04 (pedido huérfano) | Media | backend + app-client | Si el insert de `order_items` falla (p. ej. el mínimo no se alcanza con los precios reales), el pedido ya creado queda `pending` con el subtotal que mandó el cliente y el negocio lo ve ("0 productos · $100.00"). | Esperado: un pedido sin artículos no se puede aceptar. Actual: se podía aceptar y cobrar un subtotal inventado. | Migración `20260101005200_order_requires_items.sql` (trigger `orders_require_items` en `pending→accepted`). Verificado: la app muestra "El pedido no tiene articulos". Pendiente (cosmético): el cliente debería borrar su pedido si fallan los artículos y el mensaje lleva acento. | ✅ Corregido (migración 5200) |
| BUG-09 | S02 (diálogo aceptar oferta, driver) | Baja | app-driver | El diálogo de aceptar una oferta decía "Solo puedes llevar un pedido a la vez" aunque el repartidor independiente puede llevar hasta `independent_max_orders` (aquí 2, con uno ya en camino). | Esperado: texto acorde al límite real. Actual: texto fijo falso. | Se quitó la frase de `app-driver/.../OrderDetailScreen.tsx`. | ✅ Corregido (requiere APK nuevo) |
| BUG-10 | S02/S04 (catálogo vacío) | Baja | app-client / backend | Un negocio abierto con 0 productos aparece como "Abierto" en la lista del cliente. | Esperado: ocultarlo o marcarlo sin catálogo. | Visto en `qa.negocio.servicios`/negocio nuevo sin productos. | Corregido: el cliente oculta negocios sin productos (RPC `business_ids_with_catalog`, migración 5600); falta verificar en UI |
| BUG-11 | S02/S04 (API) | Baja/Media | backend | La API devuelve a clientes los negocios `pending_approval`; las reglas de grupos de extras obligatorios (min/max) solo se validan en la app, no en la base. | Esperado: RLS oculta no aprobados; la base valida min/max de extras. | Sin pedido posible a un no aprobado (BUG-06 lo bloquea); falta ocultarlos y validar extras. | Corregido: RLS `businesses_select` (solo activos, propios, con historial o admin) y min/max de extras en `order_items_price` (migración 5600); verificado por API |
| BUG-12 | S02-BVA3 (notas, API) | Baja | backend `orders` | La app limita las notas del pedido a 300 caracteres, pero la base aceptaba 1000 o más (también dirección y motivo de cancelación). | Esperado: la base aplica el mismo límite. Actual: sin límite. | Migración `20260101005300_order_text_limits.sql` (CHECK `NOT VALID`: notas, dirección y motivo ≤ 300). Verificado: 300 pasa, 301 rechazado. | ✅ Corregido (migración 5300) |
| BUG-13 | S04-NEG2 (negocio cerrado, API) | Media | backend `orders` | Con el negocio `active` pero cerrado (`isOpen = false`) se podía crear un pedido de envío por API; el dueño lo recibía estando cerrado. Pendiente/suspendido/desactivado ya se rechazaban. | Esperado: rechazado por la base. Actual: creado. | Migración `20260101005400_order_requires_open_business.sql` (solo envío y recoger; las citas no). Verificado cerrado → "El negocio está cerrado por ahora", abierto → crea. | ✅ Corregido (migración 5400) |
| BUG-14 | Regresión propia de BUG-12 (cron de vencimiento) | Alta (fugaz) | backend `orders` / `expire_pending_orders` | La migración 5300 usó CHECK `NOT VALID`; una fila vieja con notas de 1000 caracteres (de mis pruebas) incumplía el límite y el UPDATE de `expire_pending_orders` fallaba cada minuto: ningún pedido pendiente se cancelaba por tiempo durante ~6 min. Detectado al probar el vencimiento (SAD2) por `cron.job_run_details`. | Esperado: el cron cancela pedidos vencidos. Actual: `violates check constraint "orders_notes_len_check"`. | Migración `20260101005310_order_text_limits_validate.sql`: recorta filas largas y valida las restricciones. Verificado: el cron `succeeded` y el pedido vencido quedó `cancelled / system`. Lección: un CHECK `NOT VALID` también bloquea el UPDATE de filas viejas que lo incumplen; en producción habría que revisar datos antes. | ✅ Corregido (migración 5310) |
| BUG-15 | S10-SEC4 (usuarios) | Baja | backend | Un usuario podía cambiar `users.email` con un PATCH directo y quedar con un correo distinto al de su acceso (`auth.users`). | Esperado: el correo solo lo escribe el alta; actual: editable. | Verificado con `qa.cliente` (restaurado). | Corregido: `protect_user_privileged_columns` conserva el correo (migración 5900) |
| BUG-16 | S10-SEC1/SEC2 (anon) | Media | backend | **Regresión propia de la migración 5600:** la política `businesses_select` llamaba `is_admin()`, que `anon` no puede ejecutar, y la lectura anónima del catálogo fallaba con "permission denied for function is_admin" (igual en `orders`, preexistente). | Esperado: anon lee solo negocios activos y recibe vacío en lo privado. | Detectado al correr S10-SEC1 por API. | Corregido: `can_read_business` abierta a anon (5800) y `GRANT EXECUTE ON is_admin() TO anon` (5810) |
| BUG-17 | S10-SEC8 (push) | Baja | backend | `register_push_token` aceptaba cualquier cadena y un número ilimitado de tokens por usuario (60 en una prueba); cada aviso se enviaría a todos. | Esperado: solo tokens de Expo y un tope razonable. | Probado con `qa.cliente`; tokens de prueba borrados. | Corregido: formato `ExponentPushToken[...]` y se conservan los 10 más recientes (migración 6000) |
| BUG-18 | S10-SEC9 (storage) | **Alta** | backend (Storage) | Las políticas de `storage.objects` dejaban a **cualquiera, incluso sin sesión (rol `anon`)**, subir y sobrescribir archivos de `coco-media`, y a cualquier usuario autenticado borrar o reemplazar los de otros (logos, fotos de productos, comprobantes de reembolso). Reproducido: un cliente sobrescribió y borró un archivo bajo `merchants/<otro>/…`; `anon` subió uno. | Esperado: solo el dueño de la carpeta escribe; lectura pública. | Archivos de prueba eliminados; el tamaño (2 MB) y el tipo (JPEG/PNG/WebP) ya los limitaba el bucket. | Corregido: política por carpeta `<customers\|drivers\|merchants>/<id>/…` (id = usuario o negocio propio, o admin) con `can_write_media` (migración 6100); verificado con ataques cruzados y subidas propias |
| BUG-19 | S10-SEC11 (cuenta suspendida) | Media | backend | Un cliente con `status = suspended` creó un pedido por API (la suspensión solo se aplicaba en la app). El repartidor suspendido sí queda fuera (`is_driver()` es falso). | Esperado: rechazo en la base. | Probado con `cliente.suspendido@coco.test`; pedido de prueba borrado. | Corregido: trigger `orders_require_active_client` (migración 6200) → "Tu cuenta está suspendida" |
| BUG-20 | S09-BVA1 (ajustes) | Media | backend | `app_admin_set_setting` solo exigía valor ≥ 0: aceptaba `fee_order_percent` = 101, `coco_sponsor_enabled` = 2, `driver_max_vehicles` = 0 o 1000 y tarifas de 99,999,999; un texto devolvía el error SQL crudo (el tipo `numeric` de la función). | Esperado: rango por ajuste. | Valores originales restaurados tras la prueba. | Corregido: rangos por clave y enteros donde aplica (migración 6300). El error por texto no numérico sigue siendo el de PostgREST (la app admin ya manda números) |
| BUG-21 | S08 / S04-COR3 (cambio de cuenta) | Media | shared (todas las apps) | Al cerrar sesión y entrar con una cuenta nueva **sin negocio**, el Inicio de negocios mostró ventas ($2336), pedidos (19), completados/cancelados y "Más vendidos" de la Taquería de la sesión anterior (los stores de pedidos, negocios y catálogo no se limpiaban al salir). Fuga de datos entre cuentas del mismo teléfono. | Esperado: todo vacío hasta que cargue lo propio. | Visto en emulador con `qa.negocio.nuevo` tras salir de `negocio.multi`. | Corregido: `useSessionBootstrap` limpia pedidos, negocios, productos, secciones, modificadores y ventas cruzadas al perder la sesión; verificado en UI 08-Dic tras recompilar el APK de negocios: la cuenta nueva ve todo en $0 / 0 y el banner "¡Haz crecer tu negocio!"; verificado también en la app de repartidor (cambio de cuenta: `repartidor.independiente` → `repartidor.nuevo` muestra 0 entregas); verificado también en la app cliente (`qa.cliente` → `cliente.nuevo`: perfil y pedidos de la cuenta nueva, sin restos). Las 3 apps verificadas |
| BUG-22 | S08-HP1 (alta de negocio) | Alta (bloqueante, regresión mía) | Base de datos (RLS) | Tras la migración 5800 ningún dueño podía registrar su primer negocio: "No pudimos guardar los cambios" (42501 `new row violates row-level security policy for table "businesses"`). El `INSERT … RETURNING` evalúa la política SELECT sobre la fila nueva y `can_read_business` (STABLE) consulta `businesses` con una instantánea previa al INSERT, así que no veía al dueño. | Esperado: el alta se guarda. | Repro en emulador con `qa.negocio.nuevo` y por API (POST /businesses). | Corregido: migración `20260101006500_businesses_select_owner_inline.sql` comprueba `ownerId` y `is_admin()` directamente en la política. Verificado en UI y por API. |
| BUG-23 | S05-HP5 / S09 (cuenta dueño + repartidor) | Alta (bloqueante para esa cuenta) | Base de datos | Una cuenta con roles negocio y repartidor recibía como oferta independiente los pedidos de su propio negocio; al aceptar, `orders_guard_update` la trataba como dueña y respondía "El repartidor no pertenece al negocio". | Esperado: el dueño no toma por la vía independiente los pedidos de su negocio (un independiente se queda con la tarifa). | Emulador: `qa.negocio.nuevo` con la app de repartidor; reproducido por el mensaje en pantalla. | Corregido: migración `20260101006700_owner_not_independent_for_own_orders.sql` excluye al dueño de `offer_to_independents` y `offer_open_orders_to_driver`, y `accept_independent_order` responde "No puedes tomar como independiente un pedido de tu propio negocio: asígnalo a un repartidor del negocio". Regla nueva R15. |
| BUG-24 | S08 / S12 (realtime en negocios) | Media | shared (useBusiness, useUser) | Con el negocio abierto por API (`isOpen=true`) la app de negocios seguía mostrando "Pausado": cada instancia de `useBusiness` abría un canal realtime con el mismo nombre; el servidor deja vivo solo el último join y el cleanup de una pantalla cerraba el de las demás. Pasa igual en `useUser`. El servidor sí emite los eventos (probado con un script). | Esperado: el estado del negocio se actualiza solo. | Verificado con script `supabase-js` (eventos con y sin filtro) y en emulador. | Corregido en código: sufijo único por instancia en el nombre del canal. Verificado en UI 08-Dic con el APK recompilado: al cambiar `isOpen` por API, Inicio pasa de Pausado a Abierto en ~5 s sin recargar. |
| BUG-25 | S04-HP1 (listado del cliente) | Baja | Base de datos | `business_ids_with_catalog` (BUG-10) contaba cualquier producto disponible, pero el cliente solo muestra productos dentro de una sección activa: un negocio con productos sueltos aparecía en el listado y al abrirlo decía "Sin productos por ahora". | Esperado: listado y detalle coinciden. | Emulador con `QA_Negocio_Nuevo`. | Corregido: migración `20260101006600_catalog_requires_section.sql` exige producto disponible en sección disponible. |
| BUG-26 | S05-NEG2 / S06 (dueño que reparte su propio pedido) | Media | Base de datos | Un dueño que se vincula como repartidor propio de su negocio y se asigna un pedido no podía marcarlo "en camino" ni entregarlo: `orders_guard_update` lo trataba solo como dueño ("Transicion de estado no permitida: assigned -> in_transit"; `confirm_delivery` fallaba igual). | Esperado: el repartidor asignado avanza el pedido aunque sea el dueño. | API con `qa.negocio.nuevo` (dueño y repartidor propio de `QA_Negocio_Nuevo`). | Corregido: migración `20260101006800_owner_driver_advances_own_order.sql`; en `assigned→in_transit` e `in_transit→delivered` el dueño-repartidor actúa como repartidor; cancelar y liberar siguen siendo del dueño; un dueño ajeno sigue rechazado. Regla R17. |
| BUG-27 | S06-HP5 (cerrar cita) | Media | Base de datos + app-business | `business_complete_service` cerraba una cita confirmada antes de su hora (se cerró una de dentro de dos días: queda `delivered` y `paid`, con comisión). El botón "Cita realizada" también aparecía antes de tiempo. | Esperado: solo se cierra desde la hora de la cita, como "no asistió". | API con `negocio.belleza` sobre una cita del 10-Dic-2026. | Corregido: migración `20260101006900_service_complete_not_before_start.sql` ("La cita aún no empieza: no se puede cerrar antes de su hora") y el botón solo aparece cuando la hora llegó (`OrderDetailScreen`). Regla R18; falta verificar el botón en UI tras recompilar. |
| BUG-28 | S15-STK5 (inventario en app-client) | Baja | app-client | En la lista de productos del negocio, el stepper "+" de un producto sin modificadores permitía subir la cantidad por encima del inventario y del máximo por pedido (con inventario 2 llegó a 4). La hoja de producto sí respetaba el tope. | Esperado: el "+" se detiene en el menor entre inventario y máximo por pedido. | App-client, negocio con producto de inventario 2: tocar "+" 4 veces. | Corregido: `toCartItem` fija `maxPerOrder` de la línea al menor entre el máximo del negocio y el inventario. La base y `assertCartIsCurrent` ya rechazaban el pedido (no había riesgo de sobreventa). Verificado en UI 08-Dic con la APK nueva. |

Severidad: **Crítica** (pierde dinero, expone datos o rompe el pedido) · **Alta** (flujo principal bloqueado) · **Media** (hay rodeo) · **Baja** (cosmético o de texto).

Riesgos a vigilar (hipótesis surgidas al leer el código, aún sin confirmar):

1. **[CONFIRMADO Y CORREGIDO: BUG-06, migración 5100]** **`orders.subtotal` y `order_items` los manda el cliente y la base no los reconcilia** (verificado leyendo las migraciones: solo hay validación de `minOrder`, disponibilidad y `max_per_order`; la política de `order_items` solo exige ser el cliente del pedido, sin mirar estado ni negocio). Afecta cuota, mínimo y envío gratis, y permite agregar artículos a un pedido ya aceptado. → S04-SEC1…SEC5.
2. Tope semanal del patrocinio de Coco: el cálculo de `used` no bloquea filas; dos entregas simultáneas podrían excederlo. → S03-CON1 / S11-CON7.
3. **Confirmado en código:** el tope semanal usa `America/Mexico_City` y los negocios sembrados `America/Mazatlan` (1 h de desfase); además el valor por defecto de la app para negocios nuevos es Centro y Nayarit es Pacífico. → S03-COR5 / S08-COR1.
4. Envío gratis con tarifa del repartidor mayor que el subtotal: "entrega al negocio `total − su parte`" podría salir negativo. → S03-COR1.
5. `delivery_pin_required() = false`: sin PIN, cualquiera con el pedido asignado puede marcar entregado. Confirmar valor vigente. → S02-BVA2.
6. Cuenta de cliente que abre app-business obtiene el rol de negocio automáticamente (`ensure_my_role`): confirmar que es deseado. → S01-AUTH2.
7. Doble toque en "Pedir" y reintentos sin idempotencia. → S04-ERR1 / S11-CON12.

---

## 10. Bitácora de sesiones

| Fecha | Sesión | Quién prueba | Build / commit | Casos ✅ | ❌ | ⚠️ | Notas |
|---|---|---|---|---|---|---|---|
| 07-Dic-2026 | S01 (parcial, client) | Claude | APK release x86_64 local, base de pruebas (confirmado) | 5 | 0 | 0 | Registro (correo inválido, contraseña de 5, válida), persistencia de sesión, login con contraseña incorrecta, cierre de sesión con confirmación. BUG-01 abierto. |
| 07-Dic-2026 | S01/S08 (parcial, business) | Claude | APK release x86_64 local, base de pruebas | 5 | 0 | 1 | Cuenta `qa.negocio.tienda@coco.test` creada; alta de negocio con validaciones: campos vacíos ("Necesitamos el nombre y el WhatsApp de tu negocio."), teléfono de 9 dígitos rechazado ("Escribe tu número a 10 dígitos, sin lada del país."), estado obligatorio ("Elige el estado."), CP 82000 autocompleta Sinaloa/Mazatlán. Alta OK (categoría Tienda, Ambos, sin envío gratis). BUG-02 abierto. Pendiente: aprobación por admin y activar el negocio. |
| 08-Dic-2026 | S02–S07, S09, S10, S14 (API/SQL y UI parcial) | Claude | APK release x86_64 local (client, business y driver recompilados), base de pruebas | 84 | 0 | 26 | PIN de entrega activado y probado en UI (incorrecto, bloqueo 10 min, correcto); S03 (modos, envío gratis, patrocinio Coco, cuotas, pagos); S04 (mínimos, cantidades, extras, formas de entrega); S05 (RLS, rangos, códigos); S06 (citas, apartado, RLS); S07 (mandados); S09 (permisos, ajustes); S10 (anon, storage, push, mass assignment); S14 (baja de cuenta). Bugs nuevos BUG-15…BUG-20 corregidos; BUG-01/02/10/11 corregidos. Totales de casos: ✅ 84, 🟡 26, de 314. |
| 07/08-Dic-2026 | S09/S12 (parcial, admin) | Claude | APK release x86_64, base de pruebas | 4 | 0 | 0 | Admin abre tras corregir BUG-03; login `admin@coco.test`; Resumen muestra "3 negocios esperan aprobación" (2 QA + 1 del seed, Florería Bugambilia). Aprobar QA_Servicios_Coco y QA_Tienda_Coco con diálogo de confirmación; la lista baja de 3 a 1. **Push real**: al aprobar llegó al emulador la notificación "Negocio aprobado — QA_Servicios_Coco ya puede recibir pedidos" (envío por `send-push` y FCM funcionan). Observaciones: "Dueño" aparece como "—" para usuarios sin nombre; antes de aprobar, el negocio ya podía ponerse en "Abierto" desde business (Perfil mostraba "EN REVISIÓN"). Pendiente: BUG-04 bloquea S05 (driver). |
| 08-Dic-2026 | S05/S08 (alta de cuentas) | Claude | APK release x86_64 con correcciones, base `app-coco` | 9 | 0 | 0 | Los 6 repartidores creados desde la app con su vehículo: bici (sin placa), moto `ABC-123`, auto `AUT-001`, camioneta `CTA-005`, van `VAN-003`, camión `CMN-004`; la API confirma tipo y `is_active` de cada uno. Negativo: moto sin placa → "Indica la placa del vehículo"; la placa en minúsculas se guarda en mayúsculas. Un driver sin vehículo vuelve al onboarding al iniciar sesión. BUG-04 y BUG-05 cerrados. Observación: Perfil de driver y business muestra "Coco"/"SC"/"Sin teléfono" para cuentas sin nombre (mismo caso que BUG-01). Nota de proceso: un lote automatizado de toques falló a mitad (terminó en otra app); los casos se repitieron uno por uno y se verificaron por API. |
| 08-Dic-2026 | S02/S04 (pedido de punta a punta, integridad) | Claude | APK release x86_64 (business recompilado con BUG-07), base `app-coco` | 19 | 0 | 0 | Pedido con repartidor propio autoasignado y pedido independiente entregados (pagados, cuota 5.00, parte del repartidor 20.00). Matriz de transiciones prohibidas por actor, motivo obligatorio al cancelar, datos del cliente ocultos en ofertas (UI y API), suelta de pedido con motivo (aviso al dueño), cierre de sesión bloqueado con entrega en curso, calculadora de cambio ("No alcanza para el total"). Hallado y corregido BUG-06 (crítico), BUG-07, BUG-08, BUG-09. Pendiente: HP6 calificación, SAD2 vencimiento, SAD6 incidente, BVA, NEG3, COR/ERR/EXC, PIN con bandera activa. "Tus entregas: Hoy" baja a 0 al cruzar medianoche de Ciudad de México (06:00 UTC): es el riesgo 3, no un bug nuevo. |
| 08-Dic-2026 | S03 (parcial) + remate S02 | Claude | misma base `app-coco`; migraciones 5200–5400 | 17 | 0 | 0 | Seguridad y negativos de S03 (sin permiso a `ledger_add` y a las funciones admin, pagos 0/negativos/sin negocio, ajuste sin nota, patrocinador inválido, campos protegidos del negocio, ledger ajeno vacío). Invariante: `sum(business_ledger)` = `weeklyDebt` en los 12 negocios con movimientos. Envío gratis: 299.99 cobra, 300 y 300.01 gratis (Taquería); igual en Pizzería a 250. Pedido con patrocinio de Coco entregado por independiente: `shipping_credit` 20, fila `free_shipping_credit` −20 y cuota 5; segunda entrega rechazada, una sola cuota. Campos de tarifa mandados por el cliente (`driver_fee`, `free_shipping`, `shipping_credit`) se ignoran. S02: calificación (4/5, duplicada, ajeno, 0 y 6, pendiente), incidente del repartidor con nota máx., PIN: 5 fallos bloquean (probado en transacción con ROLLBACK), notas 199/200/201. Los 15 entregados del seed sin fila de cuota son del seed, no un bug. BUG-12 y BUG-13 corregidos (BUG-12 rompió el cron de vencimiento: BUG-14, corregido). SAD2 ✅: pedido vencido → cancelado por el sistema con "El negocio no respondió a tiempo" y aviso al dueño; aceptar tras vencer y antes del cron → "El pedido expiro: ya no se puede aceptar". NEG1, NEG2 y COR6 ✅ (el modo cambia y apaga la autoasignación que no aplica). Pendiente de S03: HP1–3, HP5–6, HP8, BVA2–6, COR1–5, CON. |
| 08-Dic-2026 | S02–S15 (PIN opcional, cambios de reglas y verificación en UI) | Claude | APK release x86_64 (business, client y admin recompilados; client dos veces), base `app-coco`; migraciones 7000–7400 | 134 | 0 | 44 | Estado: 336 casos (134 ✅ / 44 🟡 / 158 ⬜), 28 bugs con corrección (BUG-27 y BUG-28 nuevos), 28 reglas de negocio (R1–R28). PIN opcional por negocio y liberable (7000). Cambios pedidos por el dueño: negocio cerrado no acepta pendientes y al cerrar cancela los pendientes con aviso en la app (7300), "Lo entrego yo" del dueño (7300), inventario y tope por pedido (7100, 7200), duración de la oferta configurable por el admin (7100), mandados sin PIN con la opción desactivada en app-client (7400). Nuevo escenario S15 (15 casos ✅). Verificado en UI: cierre con cola, entrega propia con y sin PIN, formulario de producto, mandado, ajustes del admin y BUG-28. Pendiente: S06 reembolsos/depósitos, S07 BVA4/BVA5, S09 admin UI, S10–S14 y UI de BUG-01, 10, 11, 25, 27. |

Plantilla de cierre de sesión: (1) actualizar estados en la tabla del escenario, (2) añadir bugs al registro, (3) anotar la fila en esta bitácora, (4) listar lo que quedó bloqueado y por qué, (5) proponer la sesión siguiente.

## Cambios de reglas de negocio hechos durante las pruebas (para revisión del dueño)

Cada fila es una regla que el código no tenía o tenía distinta y que se fijó al corregir un bug. Revisar al final y confirmar o revertir.

| # | Regla nueva | Origen | Migración |
|---|---|---|---|
| R1 | Un negocio que no esté `active` (pendiente, suspendido o desactivado) no puede abrir ni recibir pedidos, ni por la app ni por API | BUG-05, BUG-06 | 5000, 5100 |
| R2 | Subtotal, envío y total los calcula el servidor con el catálogo; lo que mande el cliente se ignora. El pedido mínimo se valida contra el subtotal real. **Confirmada por el dueño 08-Dic** | BUG-06 | 5100 |
| R3 | Los artículos solo se agregan a pedidos `pending`; un pedido de negocio sin artículos no se puede aceptar | BUG-06, BUG-08 | 5100, 5200 |
| R4 | Un negocio cerrado o en pausa no recibe pedidos nuevos de envío ni de recoger (las citas no entran). Además app-client revisa al confirmar el pedido que el negocio siga abierto y avisa "El negocio cerró y ya no recibe pedidos" si cerró con el carrito armado (R23) | BUG-13 | 5400, app |
| R5 | Notas, dirección y motivo de cancelación tienen tope de 300 caracteres en la base | BUG-12 | 5300, 5310 |
| R6 | Con asignación automática el dueño puede asignar a mano o reofrecer a independientes; el megáfono solo se oculta en negocios `own` | BUG-07 | solo app |
| R7 | **PIN de entrega**: 5 intentos fallidos bloquean la entrega 10 minutos y luego se puede reintentar. Era obligatorio para todos; desde R20 lo decide cada negocio | decisión del dueño | 5500 |
| R8 | Los clientes solo ven negocios activos, los propios, los de pedidos en los que participaron y los de repartidores vinculados; el admin ve todos. El cliente oculta negocios sin productos disponibles | BUG-10, BUG-11 | 5600, 5800 |
| R9 | Los extras obligatorios (`min_selectable`) y el máximo por grupo se validan en la base, no solo en la app | BUG-11 | 5600 |
| R10 | El correo de `users` ya no se puede cambiar desde la API; se conserva el del alta | BUG-15 | 5900 |
| R11 | Cada cuenta conserva sus 10 tokens de push más recientes y solo se aceptan tokens de Expo | BUG-17 | 6000 |
| R12 | Storage: cada quien escribe solo en su carpeta (`<customers\|drivers\|merchants>/<id>/`); el id es el usuario, un negocio propio o admin. Lectura pública. **Confirmada por el dueño 08-Dic** | BUG-18 | 6100 |
| R13 | Una cuenta suspendida no puede crear pedidos | BUG-19 | 6200 |
| R14 | Cada ajuste de plataforma tiene su rango (porcentajes 0–100, `coco_sponsor_enabled` 0/1, `driver_max_vehicles` 1–10, etc.) | BUG-20 | 6300 |
| R15 | El dueño de un negocio no puede tomar como repartidor independiente los pedidos de su propio negocio (no se le ofrecen). Si quiere repartir usa "Lo entrego yo" (R17); así nunca aparece como independiente. **Confirmada por el dueño** | BUG-23 | 6700 |
| R16 | Un negocio solo aparece en el listado del cliente si tiene un producto disponible dentro de una sección disponible | BUG-10 / BUG-25 | 5600, 6600 |
| R17 | Un dueño puede vincularse como repartidor propio de su propio negocio (con aceptación) y repartir sus pedidos. **Tercera opción "Lo entrego yo"** (migración 7300): el dueño se asigna el pedido sin vincularse; lo entrega desde app-business ("Salir a entregar" y "Confirmar entrega" con el PIN si el pedido lo pide) | BUG-26 / S05-NEG2 / petición del dueño | 6800, 7300 |
| R18 | Una cita confirmada solo se puede cerrar como realizada una vez que empezó (desde su hora de inicio); antes de eso solo se puede reprogramar o cancelar. Evita marcar como realizada una cita de mañana. **Confirmada por el dueño 08-Dic** | BUG-27 | 6900 |
| R19 | (Existente, para revisar) El cliente no puede cerrar sesión con un pedido en curso ("Tienes un pedido en curso: espera a que termine o se cancele"). Con la cancelación del cliente como feature futura, un pedido atorado deja la sesión bloqueada | observado en QA | - |
| R20 | **El negocio decide si sus pedidos a domicilio llevan PIN** (`businesses.require_delivery_pin`, por defecto sí). El pedido guarda la decisión al crearse (`orders.pin_required`); cambiar el ajuste no afecta a pedidos en curso. Los mandados **no llevan PIN por ahora** (R28) | petición del dueño 08-Dic | 7000 |
| R21 | **El negocio puede liberar el PIN** de un pedido con repartidor si el cliente no lo recuerda (`business_release_delivery_pin`): el repartidor llama al negocio y confirma la entrega sin código. Queda `orders.pin_released_at`; avisa al repartidor y al cliente | petición del dueño 08-Dic | 7000 |

| R22 | Un negocio cerrado no puede aceptar pedidos pendientes de envío/recoger: tiene que abrir primero ("Abre tu negocio para aceptar pedidos"). Las citas no dependen de que el negocio esté abierto | decisión del dueño 08-Dic | 7300 |
| R23 | Al cerrar el negocio a mano se cancelan sus pedidos pendientes de envío/recoger (cancelado por el negocio, motivo "El negocio cerró…"). La app avisa cuántos hay en cola y pide confirmar. Los pedidos ya aceptados siguen. El cierre automático por horario no cancela (los pedidos vencen solos). Las citas no se tocan | decisión del dueño 08-Dic | 7300, app |
| R24 | La dirección de entrega **se conserva** en los pedidos antiguos de cuentas anonimizadas, para mantener el historial. No hay purga | decisión del dueño 08-Dic | - |
| R25 | Tope por pedido: sin máximo propio, un producto admite hasta `order_max_quantity_per_item` unidades (99, editable por el admin 1–999). El negocio puede fijar su "Cantidad máxima por pedido" por producto. Se valida en la base | decisión del dueño 08-Dic | 7100, 7200 |
| R26 | **Inventario opcional por producto** (`products.stock`; vacío = sin control). Se descuenta al crear el pedido y se devuelve al cancelarse, vencer o borrarse. Con 0 el cliente ve "Agotado". Los servicios no llevan inventario. Dos pedidos a la vez no pueden vender la última pieza | decisión del dueño 08-Dic | 7200 |
| R27 | La duración de la oferta a repartidores independientes es el ajuste `offer_ttl_seconds` (90 s por defecto, rango 30–600) que edita el admin en Ajustes → Ofertas | decisión del dueño 08-Dic | 7100 |
| R28 | Los mandados no llevan PIN por ahora. Lo ideal es que quien recibe el mandado dé el PIN al repartidor, pero aún no hay servicio de mensajería para enviárselo. app-client muestra la opción "Verificación de PIN" desactivada ("próximamente"). Se reactiva cuando exista ese envío | decisión del dueño 08-Dic | 7400 |

**Respuestas a las dudas del dueño:** R2: el cliente manda precios al insertar el pedido y los artículos (la app arma el JSON con su carrito), pero la base ignora esos números y los recalcula con el catálogo; un cliente malicioso que cambie el precio vía API no cambia lo que paga. R12: "Storage por carpeta" = en el bucket `coco-media` cada archivo vive en una carpeta con id (por ejemplo `merchants/<id-del-negocio>/products/…`) y la base solo deja escribir en la carpeta propia; nadie puede sobrescribir las imágenes de otro. R18: una cita no se marca "realizada" antes de que empiece.

Pendiente de decidir: el cliente no puede cancelar pedidos de envío/recoger (feature futura, ver `COCO_PROJECT.md`).


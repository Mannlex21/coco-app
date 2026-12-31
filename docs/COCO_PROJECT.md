# Coco — Documentación del Proyecto

> ## ⚠️ PENDIENTE AL PUBLICAR EN GOOGLE PLAY
> `supabase/functions/open-link` (enlaces compartidos) manda a la web (`coco.mannlex21.dev/store/customer/...`) a quien no tiene la app. Cuando app-client esté en Play, fijar el secreto para los Android sin la app: `npx supabase secrets set PLAY_URL="https://play.google.com/store/apps/details?id=com.mannlex21.coco_app.client"`.

> Última actualización: Diciembre 2026  
> Estado: **rediseño visual Sol 5 aplicado a las tres apps (07-Dic)**: paleta en JSON, estilo plano, Inter, splash/loader e íconos nuevos. Backend en **Supabase**. `app-business` con auth, catálogo, perfil, **pedidos** (recepción, aceptación con tiempo límite, asignación), dashboard con datos reales, **repartidores propios** (vínculo con código e invitación, pausa, horario, modo independiente y asignación automática), **horario y zona horaria del negocio**, catálogo ampliado y **notificaciones push** (probadas en emulador con el build de desarrollo). `app-driver` ya tiene (06-Dic, **sin probar en dispositivo ni con la migración `2300` aplicada**) Inicio, Pedidos y Perfil con En línea, ofertas, entrega, Mi código e invitaciones. `app-client` ya tiene el flujo de compra, mandados, Me gusta, direcciones y bandeja de notificaciones (sin probar en dispositivo). Ver [Estado Actual de Implementación](#estado-actual-de-implementación-corte-05-dic-2026).
>
> **Nota:** el diseño original usaba Firebase. El backend vigente es Supabase y está descrito en las secciones marcadas como *Actualizado* y en "Presupuesto y Backend"; la sección 13 y el corte del 26-Mar-2026 conservan decisiones históricas de la etapa Firebase.

---

## Índice

1. [Resumen del Proyecto](#1-resumen-del-proyecto)
2. [Contexto del Negocio](#2-contexto-del-negocio)
3. [Actores del Sistema](#3-actores-del-sistema)
4. [Modos de la App](#4-modos-de-la-app)
5. [Modelo de Negocio y Monetización](#5-modelo-de-negocio-y-monetización)
6. [Reglas del Sistema](#6-reglas-del-sistema)
7. [Flujo Completo de un Pedido](#7-flujo-completo-de-un-pedido)
8. [Modelo de Cuentas y Autenticación](#8-modelo-de-cuentas-y-autenticación)
9. [Modelo de Datos](#9-modelo-de-datos)
10. [Arquitectura Técnica](#10-arquitectura-técnica)
11. [Identidad Visual](#11-identidad-visual)
12. [Roadmap](#12-roadmap)
13. [Decisiones Técnicas Registradas](#13-decisiones-técnicas-registradas)
14. [Propuestas](#propuestas)

---

## 1. Resumen del Proyecto

**Coco** es una plataforma de delivery e-commerce local para pueblos pequeños de México, iniciando en Tuxpan, Nayarit (30,000 habitantes). Digitaliza y formaliza el concepto informal de los "mandaditos" conectando tres partes: clientes, negocios locales y repartidores.

La plataforma se compone de **3 apps móviles independientes**, una por rol, publicadas en Google Play Store bajo una misma cuenta de desarrollador.

### Visión a futuro
Expandirse a otros pueblos similares de México con la misma infraestructura. El nombre "Coco" fue elegido precisamente por ser evocador del ambiente costero sin estar atado a ningún pueblo específico.

---

## 2. Contexto del Negocio

| Campo | Detalle |
|---|---|
| **Ciudad inicial** | Tuxpan, Nayarit, México |
| **Habitantes** | ~30,000 |
| **Problema** | No existe app de delivery. Los "mandaditos" son informales y desorganizados |
| **Solución** | App que conecta clientes con negocios y repartidores de forma estructurada |
| **Competencia directa** | Ninguna en el mercado local |
| **Desarrollador** | 1 solo desarrollador (founder) |
| **Tipo de negocios** | Cualquier negocio local: comida, farmacia, abarrotes, panadería, etc. |

---

## 3. Actores del Sistema

### 3.1 Cliente
- Hace pedidos a negocios locales (Modo 1)
- Solicita mandaditos sin negocio de por medio (Modo 2 — Fase 2)
- Paga en efectivo al recibir su pedido
- Tendrá estado financiero cuando se implementen pagos digitales

### 3.2 Negocio
- Cualquier negocio local registrado en la plataforma
- Define el costo de envío que ve el cliente
- Gestiona su catálogo de productos
- Acepta o rechaza pedidos entrantes
- Puede registrar repartidores propios (empleados)
- Puede asignar pedidos a repartidores independientes disponibles
- Liquida fee semanal a la plataforma por SPEI

### 3.3 Repartidor del Negocio
- Tiene su propia cuenta de repartidor y el negocio lo vincula con un código que él genera; debe aceptar la invitación (ver "Repartidores propios")
- Solo recibe pedidos de ese negocio
- Su sueldo es un acuerdo privado con el negocio, **completamente fuera de la app**
- No paga ningún fee a la plataforma
- Puede llevar múltiples pedidos simultáneos

### 3.4 Repartidor Independiente
- Se registra por sí mismo en la app de repartidores
- Ve los pedidos disponibles con la tarifa del negocio visible **antes** de aceptar
- Acepta o rechaza pedidos libremente
- Negocia su pago directamente con el negocio fuera de la app
- La app establece tarifas mínimas por tipo de servicio que el negocio no puede bajar
- En MVP: máximo 1 pedido activo a la vez
- En futuro: múltiples pedidos ordenados del más cercano al más lejano
- No paga ninguna cuota a la plataforma
- Verificado por número de celular (1 número = 1 cuenta, sin duplicados)

---

## 4. Modos de la App

### Modo 1 — Pedido a Negocio *(Fase 1)*
El cliente navega negocios, selecciona productos, hace un pedido. El negocio lo acepta y asigna un repartidor (propio o independiente).

```
Cliente → elige negocio → selecciona productos → hace pedido
→ negocio acepta → asigna repartidor → repartidor recoge y entrega
→ cliente paga en efectivo al repartidor al recibir
```

### Modo 2 — Mandadito *(Fase 2)*
El cliente describe libremente lo que necesita, sin que exista un negocio en la fórmula. Un repartidor independiente acepta el encargo.

```
Cliente → describe el mandado → define método de pago
→ repartidor independiente acepta viendo la tarifa
→ ejecuta el mandado → entrega
→ cliente paga en efectivo al recibir
```

**Tipos de mandadito:**
- `simple` — recoger/entregar algo sin espera (tarifa mínima: $25 MXN)
- `with_wait` — incluye tiempo de espera, ej. banco, trámite (tarifa mínima: $50 MXN)
- `document` — entrega de documentos (tarifa mínima: $30 MXN)

**Métodos de pago en mandaditos (efectivo):**
- `driver_advances` — el repartidor pone el dinero y el cliente le paga todo al recibir
- `driver_picks_up` — el repartidor pasa primero por el dinero y luego ejecuta el mandado

---

## 5. Modelo de Negocio y Monetización

- **Cuota vigente (20-Dic-2026, migración `17000`):** negocios, 10 pedidos o citas gratis por mes calendario y por dueño; después 4 % del subtotal con máximo $15. Repartidores, 10 mandados o fletes gratis al mes; después 10 % de la tarifa, sin máximo. Sin mínimo, IVA incluido (por confirmar con contador). El cliente no paga comisión. Todo se cambia en app-admin → Ajustes (`fee_free_orders`, `fee_order_percent`, `fee_order_max`, `fee_order_fixed`, `fee_free_errands`, `fee_errand_percent`); las apps leen esos valores, no los escribas fijos en el código.
- Citas: pagan igual que un pedido (cita realizada, o inasistencia / cancelación tardía del cliente con apartado pagado). Cancelar tarde una cita confirmada o un pedido aceptado (tras las 3 gratis) es penalización: no usa los 10 gratis.
- En el código (migración `12400`, aplicada en remoto): 3 meses sin comisión desde la fecha de apertura (negocios aprobados después: 3 meses desde su aprobación); sin fecha de apertura o con la apertura pausada desde app-admin se cobra todo, y con fecha no se cobra antes de ese día. Las promociones (X días al 100 % o % de descuento, no se suman) siguen aplicando; se definen en app-admin → Más → Apertura y promociones. Envío gratis de Coco apagado. Detalle en MONETIZACION.md.
- Etapa 2 (cobranza), construida y probada en base local, aplicada en la base remota (migraciones `12500_billing` y `12600_errand_fee_strikes`): corte cada lunes (cron), 7 días para pagar (`billing_due_days`) y mínimo $50 (`billing_min_amount`); menos se acumula. El negocio o repartidor sube comprobante SPEI en bucket privado, carpeta `fees`, y el admin aprueba o rechaza en app-admin → Más → Cobranza, donde también captura banco, titular y CLABE de Coco. Con un corte vencido el negocio sale del directorio y no recibe pedidos, y el repartidor no puede ponerse En línea; se reactiva al aprobar el pago. app-business muestra la cuenta en PaymentSettings y app-driver en Perfil → Mis cobros (tablas `fee_statements`, `payment_receipts`, `driver_ledger`, `fee_strikes`). Mandados y fletes entregados cobran al repartidor 10 % de la tarifa final (`fee_errand_percent`). 3 cancelaciones de pedidos aceptados del negocio o mandados soltados del repartidor gratis al mes (`free_cancels_month`), después se cobra. Al agregar una zona a más de `zone_warn_km` (10; 0 = sin aviso) del negocio o de la dirección del repartidor, la app avisa de ese costo sin bloquear (migración `21200`). Cada zona de origen puede tener su propia distancia (`mx_zones.zone_warn_km`, app-admin → Más → Aviso de zona lejana, donde también se agregan zonas antes de que haya negocios; vacía usa la general; migración `21300`). El directorio ordena por pedidos entregados en 30 días.
- Pago en línea del adeudo con tarjeta (19-Dic-2026): además del comprobante SPEI, negocio y repartidor pagan con tarjeta desde un botón «Pagar» (`shared/components/BillingPanel.tsx`) que abre una hoja inferior (`PaySheet.tsx`): tarjeta guardada, «Otra tarjeta» o transferencia SPEI con comprobante, con flecha para regresar. El formulario es propio, con campos seguros de Mercado Pago (`CardPaymentModal.tsx`, `react-native-webview`, también en Expo Go): nombre del titular, número, vencimiento y código, a un solo pago; con tarjeta guardada lo demás sale fijo y solo se escribe el código. El mismo formulario sirve para «Agregar tarjeta». Ya no usa los Bricks. Tras cobrar se recargan el estatus y los movimientos. La Edge Function `mp-pay` (con JWT) calcula el monto, hace el cargo y abona los aprobados; `mp-webhook` (sin JWT, firma `x-signature`) cubre pendientes y devoluciones; el mismo pago no se abona dos veces. Secretos: `MP_PUBLIC_KEY`, `MP_ACCESS_TOKEN` y `MP_WEBHOOK_SECRET`, de la misma aplicación. El 19-Dic-2026 se probó en negocio (Expo Go) con el formulario anterior: pago aprobado y adeudo abonado una sola vez; el formulario propio está por probar. La aplicación de Mercado Pago debe ser **Checkout API** con **API de Pagos** (no Checkout Pro ni Orders) y en pruebas las llaves empiezan con `TEST-`; con `APP_USR-` responde «Unauthorized use of live credentials». Pendiente: compilar y poner llaves de producción antes de cobrar.
- Tarjetas guardadas (19-Dic-2026): Perfil → «Mis tarjetas» en cliente, negocio y repartidor (`shared/screens/CardsScreen.tsx`, función `mp-cards` con JWT). Las guarda Mercado Pago (Customers & Cards); el id del cliente va en `app_metadata.mp_customer_id`, sin tablas propias, y se borran al eliminar la cuenta. En el pago del adeudo se eligen en la hoja de pago y solo piden el código de seguridad (`mp-cards` devuelve marca y titular). El cliente aún no paga pedidos en la app. Mercado Pago rechaza correos `.test`: solo con llaves de prueba se cambian por `.example.com`.

Cambios del 19-Dic-2026 (negocio y admin):
- **Saldo y movimientos** (Perfil, antes «Cobros y cuenta con Coco»): adeudo, pago y lista de `business_ledger` con filtros (todos, cuotas y cargos, mis pagos, depósitos, abonos de Coco, ajustes), de 20 en 20.
- **Depósitos de Coco** (migración 15600): tipo `payout` en `business_ledger`. Admin → Cobranza → «Por depositar» muestra saldo a favor y CLABE; la transferencia se hace fuera de la app y se registra con monto y referencia (`app_admin_payouts`, `app_admin_register_payout`): no pasa del saldo a favor, no repite referencia y avisa al dueño. Negocios y repartidores (ver abajo).
- En «Saldo y movimientos» y «Mis cobros» → «Cuenta con Coco»: estatus con icono (adeudo, a favor, al corriente), filtro por tipo y periodo, verde «+» lo que Coco da, rojo «−» lo que se le paga, negro los cargos, y deslizar hacia abajo para recargar. Con muchos movimientos se desplaza solo la lista (en pantallas muy chicas, también la página). En negocio, «Sobre la cuota» va en su propia sección, aparte de Movimientos.
- **Depósitos a repartidores** (migración 15700): saldo a favor = suma de `driver_ledger` en negativo; CLABE en `driver_payment_info` (Perfil → «Tarjetas y cuenta bancaria»); movimientos con los mismos filtros en «Mis cobros» → «Cuenta con Coco» (`LedgerList`). Admin paga a negocios y repartidores desde Cobranza → «Por depositar». Hoy nada abona solo a un repartidor: falta el pago de pedidos con tarjeta del cliente (no construido).
- **Envíos cobrados** (Perfil → «Mis cobros»): cada entrega como repartidor independiente con su monto y forma de pago (`DeliveryEarnings`, misma cuenta que `driver_stats`).
- **Apartado y anticipos:** pantalla `DepositSettings`, por negocio (Información del negocio, o el aviso de Agenda).
- **Cuenta bancaria del negocio:** Perfil → «Tarjetas y cuenta bancaria» (`BankAccountSection`).
- **Agenda:** pestaña propia, solo en negocios que ofrecen citas.
- **Catálogo:** con productos y servicios se elige primero «Servicios» o «Productos»; secciones y selectores se filtran por tipo.
- **Montos:** `<InputField money>` muestra «$».
- Promociones con fechas (migración `20260101013000_promo_dates`, aplicada en remoto el 16-Dic-2026): las promociones del admin usan fecha de inicio y fin (ambas inclusive) y pueden programarse a futuro; en app-admin → Más → Apertura y promociones, «Último día para ganar meses gratis» (`fee_config.welcome_until`, vacío = indefinido) corta los meses gratis para cuentas aprobadas después de esa fecha y los conserva para las aprobadas antes. Sin fecha de apertura o con la apertura pausada desde app-admin se cobra todo.
- Promociones por filtro (migración `20260101013400_promo_filters`): se elige tipo (hoy solo descuento en comisión), «Para» (negocios, repartidores o ambos) y «A quiénes» (todos, uno en específico, mejor calificados con mínimo de reseñas y 4.5 estrellas, más activos en 30 días, nuevos o inactivos); con filtro la lista de destinatarios queda fija al crearla.
- Etapa 3 (completa), probada en local y aplicada en remoto (migraciones `12700_appointment_rules` y `12800_wait_freight`): el cliente cancela sin perder el apartado durante la primera hora si faltan más de 2 h; inasistencia a partir de 10 min; el negocio que cancela tarde 3 citas confirmadas en 30 días queda suspendido; pedidos y citas sin cerrar se dan por hechos y se cobran a las 24 h (un envío sin repartidor no); en pedidos cancelados por el negocio o repartidor el cliente puede marcar «Sí lo recibí»; app-business oculta teléfono y dirección hasta aceptar (solo en pantalla: la base los sigue entregando al negocio). En mandado con espera el cliente elige 20, 30, 40 o 60 min (20 incluidos, $10 por cada 10 min extra); el repartidor sube foto de llegada para iniciar; pedir más tiempo requiere autorización del cliente; el cliente puede terminar la espera o reportarla (se quita el cargo si no se ha entregado). En fletes el cliente describe la carga, piezas, pisos, ayuda y 1 a 3 fotos obligatorias; el repartidor puede reportar con foto que la carga no coincide y cancelar. app-admin → Más → Cobranza revisa esos reportes; si el reporte de carga no procede, se cobra la comisión al repartidor. Pendiente: términos y condiciones en coco-web, capturar fecha de apertura y CLABE en app-admin, aplicar migraciones 12300 a 12800 en la base remota y probar en dispositivos.
- El adeudo con Coco se paga por SPEI o con tarjeta. El cliente paga en efectivo al entregar o, en pedidos de productos y si el admin lo enciende, con tarjeta.
- **Formas de pago (19-Dic-2026):** acordado: pedidos, citas y mandados en efectivo o con tarjeta, sin transferencias directas al negocio o repartidor. Admin las enciende por tipo (Ajustes → Formas de pago). **Al abrir al público la tarjeta queda apagada** y los dos interruptores de transferencia (apartado y anticipo) deben apagarse.
- **Tarjeta en pedidos (construida, `pay_order_card`=0):** se cobra al pedir; el negocio no lo ve hasta que se paga (15 min o se cancela); cancelar devuelve automáticamente; al entregar se abona al repartidor independiente su envío y al negocio el resto menos la comisión completa de Mercado Pago. Admin: Pendientes → Devoluciones y Más → Pagos con tarjeta. Probada con cobros de prueba aprobados; la devolución real está por probar.
- **Aceptar tarjeta es opcional** por negocio y repartidor («Tarjetas y cuenta bancaria», apagado al inicio). Coco no paga comisiones de sus ventas; no hay recargo al cliente ni compra mínima.
- **Tarjeta en mandados (construida, `pay_errand_card`=0):** solo la tarifa, cuando un repartidor lo toma; compras y espera en efectivo; el candado de cancelación aplica y cancelar devuelve la tarifa completa. Sin probar en teléfono.
- **Adeudo con Coco:** el negocio o repartidor elige tarjeta (la comisión la asume Coco) o SPEI, que solo aparece si la CLABE de Coco está capturada (hoy no lo está). El admin puede apagar la tarjeta en Cobranza (`billing_card`, migración 16700).
- **Pendiente:** tarjeta en citas (el apartado pasa a tarjeta) y decidir la nueva cuota (ver MONETIZACION.md).
- Se quitó la automatización de pruebas que aceptaba y entregaba sola los pedidos de «Abarrotes Doña Chuy» (migración 16400).
- Proyecciones y comparación con la competencia: MONETIZACION.md.

---

## 6. Reglas del Sistema

### 6.1 Negocios

- Si no liquidan su fee en **7 días** → cuenta suspendida automáticamente
- Una cuenta suspendida desaparece del listado de clientes
- Pueden registrar repartidores propios (empleados) sin costo adicional
- Definen el costo de envío que se muestra al cliente
- No pueden ofrecer a repartidores independientes menos del mínimo establecido por la plataforma
- Catálogo: en los formularios de alta que se quedan abiertos tras guardar (Producto, Sección, Grupo de modificadores), **guardar = actualizar tras el alta**: el primer «Guardar» crea y el formulario conserva el id creado, así que los siguientes «Guardar» actualizan la misma fila (nunca duplican); la foto ya subida se conserva sin volver a subirse; **tampoco si el guardado falla a medias**: `saveProduct`, `saveSection`, `saveModifierGroup` y `saveCrossSellGroup` reciben un tercer parámetro opcional `onCreated(id)` que llaman apenas existe la fila (antes de los pasos de relaciones u opciones), y el formulario le pasa el setter de su id (en Venta cruzada, un `useState` local inicializado con el `groupId` de la ruta). Así el reintento tras un error actualiza esa fila en vez de crear otra; el registro a medias se completa al reintentar

### 6.2 Repartidores independientes

- **1 número de celular = 1 cuenta** (objetivo con OTP por SMS; hoy el acceso es correo y contraseña, ver sección 8.2)
- En futuro: el pago se hará directo desde la app (MercadoPago)
- **MVP**: máximo 1 pedido activo simultáneo (`maxActiveOrders: 1`)
- **Futuro**: posibilidad de 2+ pedidos. Cuando se habilite, los pedidos se ordenan del destino más cercano al más lejano usando la Directions API de Mapbox con waypoints
- No puede cerrar sesión si tiene una entrega activa en curso

### 6.3 Suspensión y bloqueo de cuentas

- Si **cualquiera** de las cuentas asociadas al número tiene deuda vencida → las 3 cuentas quedan bloqueadas
- Al intentar iniciar sesión con cualquier app, se muestra pantalla de deuda con opción de subir comprobante
- Una vez aprobado el pago por el admin → desbloqueo inmediato de todas las cuentas

### 6.4 Alcance por municipio (protege a clientes, negocios y repartidores)

Sin mapas todavía, la unidad geográfica es el **municipio**, con clave `Estado|Municipio` y los nombres exactos del catálogo `shared/data/mexicoGeo` (en la base: tabla `mx_municipalities`, generada con `scripts/generate-mx-geo-sql.mjs`; `municipality_key(address_parts)` devuelve la clave o NULL). Nunca se usa solo el nombre (hay Tuxpan en Nayarit, Jalisco y Veracruz). La **zona** (abajo, «Zonas de reparto») afina el municipio con sus localidades lejanas. Regla de fondo: dos partes solo se enlazan si comparten municipio, y **todo se valida en el servidor** (RLS, RPC y triggers). El municipio lo declara el usuario (no hay GPS): limitación aceptada hasta tener mapas.

- **Dirección obligatoria (1/4, migración `8800`)**: cliente, repartidor y dueño de negocio necesitan al menos una dirección con estado y municipio del catálogo (`user_addresses.municipality_key`, calculada por la base; una dirección sin municipio válido se rechaza). Tras iniciar sesión, con cualquier método, las tres apps muestran la pantalla compartida `AddressRequiredScreen` (`useAddressGate`, `shared/hooks/useAddresses.ts`) hasta que la registren. Mientras la libreta carga la app espera (no abre Inicio); si la carga falla (sin red o un fallo pasajero) la app no se bloquea pero reintenta sola (2 s, 4 s… hasta 30 s y al volver al frente) y, al lograrlo, aplica la puerta; al cerrar sesión la libreta se vacía para que la siguiente cuenta no herede la anterior (L-61). Exentos: empleados en modo Empleado (dependen del negocio) y admin. La libreta de direcciones es la misma en las tres apps (Perfil → Direcciones).
- **Dirección predeterminada**: siempre hay exactamente una si hay direcciones (la primera lo es). Define el municipio de la cuenta. Solo cambia con `set_default_address` (al tocar otra dirección en la hoja de entrega o en Direcciones). No se puede borrar la predeterminada ni la única: primero hay que agregar otra y marcarla. Eliminar la cuenta (`delete_my_account` o borrado en cascada) no se bloquea.
- **Alcance del negocio**: `business_coverage` guarda los municipios que atiende. Su propio municipio (el de su dirección, `businesses.municipality_key`) entra solo y no se puede quitar. El dueño los elige en app-business → Perfil → menú del negocio → «Zonas que atiendes». Un negocio sin dirección con municipio no se publica.
- **Directorio del cliente**: `client_directory()` devuelve los negocios activos, con catálogo y cuyo alcance incluye el municipio de la predeterminada del cliente. La política de lectura de `businesses` aplica lo mismo (además del dueño, su personal, el admin y quienes ya tienen pedidos con el negocio); `anon` ya no lee negocios. Cambiar la predeterminada cambia la lista.
- **Al crear pedidos** (`orders_scope_check`): a domicilio, la dirección de ENTREGA debe ser una dirección guardada del cliente (`orders.address_id`) cuyo municipio esté en el alcance del negocio, y el texto que ven negocio y repartidor sale de esa dirección; recoger en tienda y citas usan el municipio de la predeterminada; los mandados (`create_errand(..., p_delivery_address_id)`) se entregan en una dirección guardada con municipio.
- **Alcance del repartidor (2/4, migración `8900`)**: además de su libreta de direcciones, cada repartidor elige en app-driver → Perfil → «Zonas donde trabajas» los municipios donde ACEPTA trabajar (`driver_coverage`). Al registrar su primera dirección entra su municipio; puede agregar otros y quitar cualquiera (sin ninguno no recibe ofertas como independiente).
- **Ruta del pedido**: al crearlo la base fija `orders.pickup_municipality_key` (pedido de negocio: el municipio del negocio; mandado y flete: el que declara el cliente, `create_errand(..., p_pickup_municipality)`, por defecto el de la entrega en la app) y `orders.delivery_municipality_key` (el de la dirección de entrega). La app no puede ponerlos a mano.
- **Ofertas por municipio**: un repartidor INDEPENDIENTE solo recibe, acepta o contraoferta un pedido o mandado si su alcance incluye el municipio de recogida Y el de entrega (`driver_covers_order`, usado en `offer_to_independents`, `offer_open_orders_to_driver`, `accept_independent_order` y `driver_counteroffer`). El negocio no puede mandarlo fuera de lo que aceptó. Los repartidores PROPIOS activos del negocio del pedido están exentos. Agregar un municipio le ofrece en el acto los pedidos abiertos que ahora cubre; quitarlo vence las ofertas y retira las contraofertas que ya no cubre. Si nadie califica, el pedido se queda sin oferta y el negocio ve «Ningún repartidor independiente disponible trabaja en <municipio(s)> por ahora» (al ofrecerlo a mano y en la push «Sin repartidor disponible» con autoasignación).
- (Histórico, reemplazado por «Reparto y envío vigentes») **Tarifa entre municipios (3/4, migración `9000`)**: el admin fija en app-admin → Más → «Tarifas entre zonas» un recargo por PAREJA de municipios (`municipality_fees`, simétrica: A-B = B-A, se guarda una vez con `municipality_a < municipality_b`; de $0 a $99,000 (antes $1,000); cada cambio va a `admin_log` como `municipality_fee`; dejarlo vacío quita la tarifa). La pantalla lista las parejas entre los municipios que ya existen en el sistema (alcance de negocios y de repartidores), separa las que no tienen tarifa y marca las que algún negocio necesita. Solo aplica al envío con repartidor de la plataforma (negocios en modo `independent` o `both`): `delivery_pricing` = tarifa base + km (hoy 0, sin mapas) + `municipality_surcharge(municipio del negocio, municipio de la dirección de entrega)`; mismo municipio = 0. El recargo entra en el envío que paga el cliente y en la parte del repartidor (`driver_fee`). Si la pareja no tiene tarifa (y el negocio sí atiende ese municipio) el pedido a domicilio no se puede crear: «Envío no disponible a tu municipio por ahora». La cotización del checkout (`delivery_quote(..., p_address_id)`) usa la misma función: muestra el recargo («Incluye $X por envío entre municipios») o el aviso y no deja confirmar. Modo `own` no lleva recargo (lo cubre 4/4). Los mandados y fletes no cambian (su tarifa la propone el cliente). Cuando haya mapas, el término por km de la misma fórmula puede complementar o reemplazar el recargo sin tocar a quien la llama.
- (Histórico, reemplazado por «Reparto y envío vigentes») **Costo de envío propio por municipio (4/4, migración `9100`)**: con repartidor propio (modo `own`) el envío depende del municipio de la dirección de entrega. Su propio municipio cobra `businesses.deliveryCost` (el campo de siempre, ahora «Costo de envío en tu municipio» en Información del negocio; no se movió, así que el valor existente quedó migrado tal cual). Cada municipio adicional de su alcance tiene su costo en `business_coverage.delivery_cost` ($0–$1,000; solo el dueño o el admin pueden cambiar esa columna). Se configuran en app-business → «Zonas que atiendes» (también desde Información del negocio → «Costo de envío por municipio»): en modo propio cada fila muestra su costo con un lápiz para cambiarlo y agregar un municipio exige su costo. Un municipio sin costo no recibe pedidos a domicilio: mismo mensaje y mismo camino que 3/4 («Envío no disponible a tu municipio por ahora» en `delivery_quote` y al crear, también por API); recoger en tienda sí. El recargo del admin no aplica y `driver_fee` es 0. Modos `independent`/`both` no cambian. Al aplicar la migración, los municipios adicionales que ya atendía cada negocio recibieron su `deliveryCost`. Limitación: la tarjeta del negocio en el listado del cliente sigue anunciando el envío de su propio municipio (igual que con el recargo de 3/4); el monto real se ve en el checkout.
- **Zonas de reparto (migraciones `10000` y `10100`)**: el municipio es demasiado grueso (en Tuxpan, Nayarit, el ejido de Coamiles queda a ~5 km de la ciudad y no todo repartidor quiere ir). La unidad del alcance y de las tarifas pasa a ser la **zona**: la zona base de un municipio (su cabecera con todas sus colonias, clave `Estado|Municipio`, igual que antes) o una **zona foránea**, una localidad del INEGI lejos de la cabecera, con clave `Estado|Municipio|Localidad` (ej. `Nayarit|Tuxpan|Coamiles`). Son foráneas las localidades que NO son la cabecera, tienen 500 habitantes o más y están a 4 km o más de ella (distancia en línea recta entre las coordenadas del INEGI); salen unas 14,700 en 1,660 municipios y se calculan solas para cualquier municipio nuevo (`scripts/generate-inegi-localities.mjs --write --sql … --min-pop 500 --min-km 4`, que descarga el catálogo público del INEGI y enlaza con SEPOMEX por clave INEGI; la app nunca consulta el INEGI). Catálogo: `shared/data/mexicoZones.json` (Estado|Municipio → nombres, para las apps) y la tabla `mx_zones` (la zona base de cada municipio + las foráneas; `key` generada). Cubrir un municipio NO cubre sus foráneas: negocios y repartidores agregan cada una por separado.
  - **Dirección**: `AddressParts.zone` guarda el nombre de la localidad foránea o `""` (zona base). No se captura aparte: si la colonia elegida del código postal es una foránea (87 % de las foráneas coinciden por nombre con un asentamiento SEPOMEX; Coamiles, Palma Grande, Peñas y Unión de Corrientes en Tuxpan) la zona sale sola y se muestra «Zona de entrega: Coamiles (fuera de la ciudad)»; si la colonia se escribe a mano («Otra» o CP inexistente) aparece el selector «Zona de entrega» con la lista de foráneas del municipio. La base calcula la clave (`municipality_key(address_parts)`, la columna conserva su nombre pero guarda la CLAVE DE ZONA): usa `zone` si viene y existe en el municipio; si la dirección no trae `zone` (anteriores) busca una foránea que se llame como la colonia (sin acentos ni mayúsculas); si no, la zona base.
  - **Selección múltiple de zonas** (app-business «Zonas que atiendes» y app-driver «Zonas donde trabajas»): el botón flotante «Agregar zonas» abre la hoja inferior `AddZonesSheet` (fuera de la lista) con `ZoneMultiPicker` (estado → municipio → «Zonas», `MultiDropdown`), que deja elegir una, varias o **Todas** las zonas de un municipio (la zona base y sus foráneas) y «Agregar N zonas» las inserta en un solo paso; las que ya están en la lista se omiten. En modo de envío propio el negocio pone un costo que se aplica a todas las que agrega juntas (luego se cambia por zona). El selector de un solo valor (`ZonePicker`) se queda en el mandado del cliente.
- **Alcance y tarifas**: `business_coverage`, `driver_coverage`, `orders.pickup/delivery_municipality_key` y `municipality_fees` apuntan a `mx_zones(key)`. Los selectores de las apps (`ZonePicker`: estado → municipio → zona, la zona solo si el municipio tiene foráneas, por defecto la base) devuelven la clave. La tarifa entre zonas es por pareja exacta (zona base ↔ foránea tiene la suya; sin tarifa, sin envío con repartidor de la plataforma). Los mensajes usan `zone_label(clave)` («Coamiles», «Tuxpan»).
  - **Datos existentes**: todo conserva su zona base; solo cambian las direcciones cuya colonia coincide con una foránea (el negocio entra además a esa zona). Los clientes de una foránea ven los negocios que la atiendan: hasta que alguno la agregue no verán ninguno (comportamiento pedido).
  - **Pendiente / límites**: la zona de una dirección escrita a mano la declara el usuario (no hay GPS; podría dar un envío más barato del que corresponde); el catálogo no cubre localidades de menos de 500 habitantes.

---

## 7. Flujo Completo de un Pedido (Modo 1)

> *Actualizado Dic-2026.* Pasos 1-3 implementados en `app-client` (sin probar en dispositivo), 4-7 en `app-business` y 8-10 en `app-driver`.

```
1.  Cliente abre app Coco → ve listado de negocios abiertos
2.  Selecciona negocio → navega productos → agrega al carrito
3.  Confirma pedido → ve: subtotal + costo envío + total
4.  Pedido creado en Supabase (orders + order_items) con status: "pending"
    y expires_at = ahora + 10 min (la base lo calcula)
5.  Realtime notifica al negocio (vibración + badge en la pestaña Pedidos).
    Notificación push: PENDIENTE
6.  Negocio acepta → status: "accepted" (visible para repartidores independientes)
    - Si rechaza → "cancelled" (cancelled_by = business, con motivo)
    - Si no responde en 10 min → "cancelled" automático (cancelled_by = system),
      aparece en la pestaña "No aceptados"
7.  Negocio asigna un repartidor propio → status: "assigned"
    (o un independiente toma el pedido aceptado). Puede liberarlo (vuelve a "accepted")
8.  Repartidor sale a entregar → status: "in_transit"                  [app-driver escrita; GPS pendiente]
9.  Cliente ve pantalla de seguimiento:                              [pendiente]
    MVP  → texto con estados + última ubicación hace X segundos
    v2.0 → mapa en tiempo real con Mapbox
10. Repartidor llega → entrega → confirma entrega en app
    → status: "delivered" y pago "paid" (los fija la base)          [app-driver escrita]
11. Cliente paga en efectivo al repartidor (producto + envío)
12. App registra: fee acumulado al negocio [pendiente]
13. Cada lunes → notificación automática de liquidación semanal      [pendiente]
```

Transiciones que el negocio puede hacer (las valida un trigger en la base, no la app):
`pending → accepted`, `pending|accepted|assigned → cancelled` (motivo obligatorio), `accepted → assigned` (solo con un repartidor activo del negocio en `business_drivers`) y `assigned → accepted` (liberar). `in_transit` y `delivered` los avanza el repartidor.

---

## 8. Modelo de Cuentas y Autenticación

### 8.1 Estructura de cuentas

Un número de celular puede tener **hasta 3 cuentas independientes**, una por rol:

```
📱 +52 555 123 4567
├── Cuenta Cliente      → app Coco
├── Cuenta Negocio      → app Coco Negocios
└── Cuenta Repartidor   → app Coco Repartidor
```

Cada cuenta es completamente independiente entre sí (diferente perfil, diferente historial). El usuario descarga la app del rol que necesita y se registra con su número.

### 8.2 Autenticación

- Método objetivo: **OTP por SMS** (diferido por costo, ver "Presupuesto y Backend")
- **Hoy:** correo + contraseña (y Google) con **Supabase Auth**; el rol (`users.role`) se fija al registrarse y cada app solo acepta su rol
- 1 número = máximo 1 cuenta por app (a garantizar cuando se active el OTP)
- Al registrarse se elige el rol y ya no cambia
- **Un solo método por cuenta (13-Dic-2026, migración `11900`):** un correo con cuenta de contraseña no se puede vincular a Google (trigger `block_cross_method_identity` en `auth.identities`; el error llega a `GoogleButton`, que muestra «Este correo ya tiene una cuenta con contraseña»). Registrar con correo uno que ya existe (también el de Google) avisa «ya tiene una cuenta» (`signUp` sin identidades = ya registrado). Las cuentas que ya tenían ambos métodos no se tocan.
- **Confirmar correo por enlace (14-Dic-2026, requiere «Confirm email» activo en Supabase):** el registro con correo ya no inicia sesión ni pide código. `RegisterScreen` pasa a `ConfirmEmailScreen` (`shared/screens`), que le dice al usuario que abra el enlace del correo (plantilla «Confirm sign up» con `{{ .ConfirmationURL }}`, sin `{{ .Token }}`; el enlace va a `coco-web` `/correo-confirmado` por `emailRedirectTo`). Mientras tanto la pantalla intenta `signInWithPassword` con la contraseña del registro cada 5 s y al volver a primer plano: mientras el correo no esté confirmado falla con «Email not confirmed» y espera; al confirmarse la sesión arranca sola y el listener entra a la app. Reenvío con cuenta regresiva de 60 s (`auth.resend`, con `emailRedirectTo`). Si alguien intenta entrar sin confirmar, el login ofrece «Confirmar ahora» (reenvía el correo y espera igual). Si el usuario cierra la app antes de abrir el enlace, entra con su contraseña normal. Pasos en Supabase: Authentication → Providers → Email → activar «Confirm email»; en la plantilla «Confirm sign up» dejar solo el enlace (`marca/correos/confirmation.html` aún trae el código: quitarlo); en URL Configuration agregar `https://coco.mannlex21.dev/**`. Las cuentas existentes ya están confirmadas.
- **Perfil de Google:** `handle_new_user` guarda el nombre (`full_name`) y la foto (`avatar_url`/`picture`) solo si la cuenta nace por Google. El teléfono no lo da Google sin un permiso sensible que exige verificar la app: lo captura el usuario.
- **Acceso a app-admin con aprobación (14-Dic-2026, migraciones `11900` y `12000`):** el administrador nunca se crea solo. Cualquier cuenta con correo verificado (registro con correo en app-admin, Google, o una cuenta ya usada como cliente/negocio/repartidor, que NO verifica otra vez) que entre a app-admin sin ser admin queda como solicitud (`request_admin_access()` → `admin_access_requests`) y la app muestra «Solicitud enviada». Otro admin ya dentro la aprueba o rechaza en Pendientes → Admins (`app_admin_access_requests`, `app_admin_review_access`; queda en `admin_audit_log`; nadie revisa su propia solicitud). Al aprobar: si la cuenta ya tiene roles de cliente/negocio/repartidor se agrega `admin` a `user_roles` (conserva sus otras apps; `is_admin()` y `useSessionBootstrap` lo reconocen); si es una cuenta nueva sin roles, `users.role = 'admin'` (solo administración). El primer admin se crea por SQL: `update public.users set role = 'admin' where email = '…'`. Requiere el scheme `coco-admin` (ya en `app.json`) y `coco-admin://**` en las URL de redirección de Supabase Auth.
- **Versión visible:** un solo número `x.y.n` (`shared/config/version.ts`): `x.y` de `versions.json` y `n` es el `versionCode` real del binario (`expo-application`), que sube solo con `autoIncrement` de EAS.

### 8.3 Cambio entre apps/roles

No existe un "cambio de rol" dentro de una app. Si una persona quiere usar otro rol, descarga la app correspondiente y se registra con el mismo número. Son cuentas separadas.

**Restricción para cerrar sesión:**
- El cliente cierra sesión sin restricción, aunque tenga pedidos o citas en curso (23-Dic-2026).
- No se puede cerrar sesión si hay una sesión activa con pendientes:
  - Negocio: pedido aceptado sin repartidor asignado o en preparación
  - Repartidor: entrega activa en curso

### 8.4 Bloqueo por deuda

```
Al iniciar sesión en cualquier app:
  ¿Alguna de las 3 cuentas del número tiene deuda vencida?
  → SÍ: mostrar pantalla de bloqueo con opción de pagar
  → NO: acceso normal
```

---

## 9. Modelo de Datos

> *Actualizado Dic-2026.* El modelo real vive en `supabase/migrations/` y en `shared/core/database.types.ts`. Los nombres de columna del negocio usan camelCase (`ownerId`, `isOpen`, …) y el resto snake_case.

### 9.1 Tablas en Supabase (Postgres)

| Tabla | Para qué | Estado |
|---|---|---|
| `users` | Perfil y rol (`client` / `business` / `driver`); se crea por trigger al registrarse | ✅ |
| `businesses` | Negocios (dueño, categoría, dirección, `isOpen`, `deliveryCost`, `openingHours`, `autoSchedule`, `timezone`, plan, deuda semanal) | ✅ |
| `business_hours` | Horario semanal | ✅ tabla; la pantalla aún no guarda |
| `sections`, `products`, `product_sections` | Catálogo | ✅ |
| `modifier_groups`, `modifier_options`, `product_modifiers` | Modificadores | ✅ |
| `product_cross_sell_groups`, `product_cross_sell_items` | Ventas cruzadas | ✅ |
| `user_addresses` | Direcciones del cliente | ✅ tabla; sin UI |
| `orders`, `order_items` | Pedidos | ✅ ver 9.2 |
| `business_drivers`, `driver_link_codes` | Vínculo negocio–repartidor (pendiente/activo) y códigos de un solo uso | ✅ ver "Repartidores propios" |
| `driver_accounts` (fees semanales), `messages` (chat), tracking GPS | Liquidación, chat y seguimiento | ⏳ no existen aún |

Seguridad: RLS activo en todas las tablas (ver `20260101000200_rls_hardening.sql`). El catálogo es de lectura pública y solo el dueño lo escribe.

### 9.2 Pedidos

`orders` (columnas principales):

```
id, business_id, client_id, driver_id?, address_id?
client_name, client_phone            -- snapshot, los llena un trigger al insertar
delivery_address_text, delivery_location (jsonb {lat,lng})
subtotal, delivery_cost, platform_fee, total
status: pending | accepted | ready | assigned | in_transit | delivered | cancelled
driver_type?: business | independent
payment_status: pending | paid       -- MVP: efectivo al entregar
notes?
expires_at?                           -- límite para aceptar (solo pending)
cancelled_by?: client | business | driver | system
cancellation_reason?
created_at, updated_at, delivered_at?
```

`order_items`: `order_id`, `product_id`, `product_name` (snapshot), `quantity`, `price_at_order`, `selected_modifiers` (jsonb `[{name, price}]`), `attachment_label`, `attachment_paths` (archivos adjuntos por renglón).

Reglas aplicadas en la base (`orders_guard_update`):
- Nadie puede cambiar cliente, montos, dirección ni `expires_at` de un pedido existente.
- El negocio solo hace las transiciones permitidas (sección 7); cancelar exige motivo y fija `cancelled_by = business`.
- Asignar exige un repartidor con vínculo `active` en `business_drivers` para ese negocio.
- No se puede aceptar un pedido vencido; `cancelled_by = system` solo lo escribe el sistema.
- **Vencimiento:** `pg_cron` ejecuta cada minuto `expire_pending_orders()`, que cancela los `pending` con `expires_at` pasado ("El negocio no respondió a tiempo"). El plazo está en `order_accept_timeout()` (10 minutos).
- `orders` y `order_items` están publicadas en Realtime (filtradas por RLS).

### 9.3 Pendiente de modelar

- **Mandaditos (Fase 3):** `mode`, `errand_*` y tarifas mínimas; el modelo original está en el historial de git de este documento.
- **`driver_accounts`:** tipo de repartidor, `maxActiveOrders`, `activeOrdersCount`, `weeklyFeeOwed`, comprobante y estado de suspensión.
- **`messages`:** chat por pedido.
- **Tracking GPS:** el diseño original usaba Realtime Database de Firebase; con Supabase se evaluaría Realtime Broadcast o una tabla de ubicación.

### 9.4 Constantes globales configurables

En `shared/constants/index.ts`:

```typescript
PLATFORM = {
  FEE_BUSINESS: 8,                  // MXN por pedido al negocio
  WEEKLY_DEADLINE_DAYS: 7,          // días para liquidar antes de suspensión
  DRIVER_MAX_ACTIVE_ORDERS_MVP: 1,  // MVP, cambiar a 2+ en el futuro
}
MINIMUM_DRIVER_EARNINGS = { simple: 25, with_wait: 50, document: 30 }
```

El tiempo límite para aceptar un pedido (10 min) vive en la base (`order_accept_timeout()`), no en la app.

---

## 10. Arquitectura Técnica

> *Actualizado Dic-2026.* El diseño original usaba Firebase; el backend vigente es **Supabase**.

### 10.1 Resumen del Stack

| Capa | Tecnología | Justificación |
|---|---|---|
| App móvil | React Native 0.88 + Expo 58, React 19, TypeScript | El dev conoce React. iOS + Android desde un código |
| Navegación | React Navigation 7 (stack + bottom-tabs) | Sin Expo Router |
| Base de datos | Supabase Postgres + RLS | Seguridad por fila, SQL y migraciones versionadas |
| Tiempo real | Supabase Realtime (`postgres_changes`) | Pedidos entrantes sin polling; respeta RLS |
| Tareas programadas | `pg_cron` | Vencimiento de pedidos sin respuesta |
| Autenticación | Supabase Auth (correo/contraseña y Google; OTP diferido) | Ver "Presupuesto y Backend" |
| Almacenamiento | Supabase Storage: `coco-media` (público) y `coco-private` (privado) | Público: logos, portadas, productos, avatares, vehículos. Privado: comprobantes y evidencias (ver "Comprobantes privados") |
| Notificaciones push | Expo Push → FCM (Android) / APNs (iOS) | 🟡 Implementada en `app-business`; falta probarla en dispositivo (ver "Notificaciones push") |
| Mapas (MVP) | Solo texto de estado | Evitar complejidad en MVP |
| Mapas (Fase 5) | Mapbox | Free tier generoso |
| Pagos (Fase 4) | MercadoPago | Acepta OXXO, tarjetas, SPEI |
| Estado global | Zustand | Ligero, sin boilerplate |

### 10.2 Organización del Repositorio

Monorepo con npm workspaces (sin Turborepo ni Nx):

```
coco-app/
├── shared/          ← @coco/shared: entidades, mappers, stores Zustand, hooks de Supabase,
│                      theme, componentes y constantes compartidos
├── app-business/    ← "Coco Negocios"  (src/{components,hooks,navigation,screens})
├── app-client/      ← "Coco" (clientes)
├── app-driver/      ← "Coco Repartidor"
└── supabase/        ← migrations/ (esquema, RLS, pedidos) y seeds/ (datos de prueba)
```

Las apps importan `shared` por rutas profundas (`@coco/shared/hooks/useTheme`).

### 10.3 Capa de datos

No existe un patrón Repository: las pantallas usan **hooks** que hablan con Supabase directamente y guardan el resultado en **stores de Zustand** (`useOrders` + `useOrderStore`, `useSection` + `useSectionStore`, …). Los tipos de la base se generan con `npm run gen:types` y `shared/core/mappers.ts` los convierte a las entidades de `shared/core/entities`. Si algún día se cambia de backend, el cambio se concentra en `shared/hooks/supabase/`.

### 10.4 Mapa y seguimiento del repartidor

Implementado (18-Dic), pendiente de probar en teléfono. El cliente pone un pin al guardar su dirección (la zona sigue saliendo del selector); cliente y negocio ven al repartidor **solo mientras el pedido va en camino**. **Mandados (20-Dic):** el cliente ve el mapa desde que el repartidor toca «Iniciar mandado», con todas las paradas numeradas (las hechas, con palomita y opacas), una línea punteada entre ellas y el recorrido real del repartidor; los lugares extra también marcan pin (migración 17600). El admin puede apagar el mapa y elegir la precisión del rastreo. No se paga a Mapbox por guardar resultados de búsqueda. Detalle técnico en `AI_PROJECT_CONTEXT.md` §7.9.

**«Mi ruta» del repartidor (en código desde el 24-Dic, sin probar en teléfono):** pantalla nueva tipo Uber Eats, solo para pedidos (los mandados no se mezclan y siguen como hoy).
- El mapa es el protagonista; abajo, un panel deslizable con la información esencial y, al subirlo, el detalle.
- Muestra siempre **todos** los pedidos en curso, con división clara entre uno y otro, aunque se abra desde un pedido en particular.
- Recoger, PIN, entregar y regresar el efectivo se hacen en el panel; el detalle del pedido en curso ya no tiene esas acciones.
- Se abre al confirmar un pedido; se puede salir y volver desde Inicio o con un botón en el pedido.
- En el detalle del pedido en curso ya no hay mapa, solo el botón de la ruta. El mapa vuelve como histórico, por pedido, cuando ese pedido termina (entregado, cerrado o cancelado).
- Orden sugerido: la parada más cercana primero, siempre recoger antes de entregar. Las ofertas nuevas no se muestran en el mapa.
- **Posibilidad a futuro:** que el repartidor cambie el orden a mano.

**«Seguir mi pedido» del cliente (en código desde el 24-Dic, sin probar en teléfono):** pantalla con el mismo mapa y panel, para pedidos a domicilio en curso (no mandados, citas ni recoger en tienda). Se abre al hacer el pedido y desde Pedidos, aunque nadie haya respondido (muestra el estado de espera). Solo dibuja las paradas de ese pedido. Si el repartidor llevaba otro pedido a la vez, el recorrido guardado no incluye la línea del camino (migración 19600).

**Alerta de oferta con Aceptar/Rechazar (en código, 24-Dic):** tarjeta dentro de la app y botones en la notificación push (abren la app; requiere publicar `send-push`). Rechazar oculta la oferta solo a ese repartidor. La ventana encima de otras apps (como Uber) queda para después: requiere código nativo y permisos restringidos por Google Play.

**Tope y mezcla (24-Dic, migración 19600):** un independiente lleva hasta `driver_max_active_orders` pedidos (2). Los mandados no se mezclan: con un mandado en curso no toma nada más y con pedidos en curso no toma mandados.

### 10.5 Costos de infraestructura

Ver la sección **"Presupuesto y Backend"** al final: Supabase gratuito en desarrollo, Pro (~25 USD/mes) antes de operar con negocios reales, y 25 USD únicos de Google Play.

---

## 11. Identidad Visual

### 11.1 Nombre

**Coco** — evoca el ambiente costero y la cultura de los pueblos de playa de México. No está atado a ninguna ciudad, lo que permite expansión. Nombre fácil de pronunciar, corto y memorable.

### 11.2 Identidad: anillo con brote (Sol 5)

La mascota con carita fue reemplazada por una marca más simple y neutral: un **anillo grueso con un brote ámbar** (referencia al coco germinando; "Coqueros" es como se le dice a la gente de Tuxpan, pero la marca no ata a ninguna región). El logotipo es la palabra **coco** en tinta, con la última "o" como anillo + brote en el color de la app. La variante "C con nuez" (C abierta con un punto ámbar al centro) se usa en la animación de carga.

### 11.3 Íconos de las apps

Mismo anillo blanco con brote ámbar; solo cambia el color de fondo según el rol. Los PNG (`icon`, `android-icon-*`, `splash-icon`, `favicon` en `assets/` de cada app) se generan con el color de rol de `colors.light.json`:

| App | Color de rol (claro / oscuro) | Fondo del ícono |
|---|---|---|
| Coco (clientes) | `#2BB673` / `#8FDDB6` | Verde |
| Coco Negocios | `#FF6B4A` / `#FFAB97` | Coral |
| Coco Repartidor | `#3B82F6` / `#9DC0FF` | Azul |

Sobre el color de la app la letra es oscura (`textOnPrimary`), en claro y en oscuro. Sobre rojo y sobre el grafito de Admin va `textOnStrong`; sobre fotos y velos, `white`.
| Coco Admin (futura) | `#2B2927` / `#F5F2EE` | Grafito |

### 11.4 Paleta de colores

La paleta vive en **JSON fijos**: `shared/config/colors.light.json` y `colors.dark.json`. Para cambiar un color se edita ahí; `theme.ts` solo los lee. **Regla: nunca usar colores directos en el código; siempre `useTheme().colors`.**

| Token | Claro | Oscuro | Uso |
|---|---|---|---|
| `backgroundLight` / `surfaceLight` | `#FFFFFF` | `#121110` | Lienzo |
| `inputBg` | `#F2F1EF` | `#2A2724` | Campos y chips planos |
| `borderLight` / `borderStrong` | `#E7E4E0` / `#CFCAC4` | `#2F2B28` / `#4A443F` | Líneas finas / bordes marcados |
| `floatingBg` | `#FFFFFF` | `#242120` | Barra flotante |
| `textPrimaryLight` / `textSecondaryLight` | `#161412` / `#7A726A` | `#F5F2EE` / `#9C9288` | Texto |
| `clientBg` / `businessBg` / `driverBg` | verde / coral / azul | versiones más claras | Color de rol |
| `leaf`, `scrim`, `shadow`, `textOnPrimary` | hoja `#FFB547` … | | Marca y superposiciones |

### 11.5 Estilo de interfaz (Sol 5)

Minimalista, plano, inspirado en Uber Eats:
- Sin sombras en ningún elemento (ni los flotantes); las secciones se separan con líneas de 0.5 pt.
- Radio **8** en botones, campos, chips e imágenes. Lo único totalmente redondo es la **barra inferior flotante** (cápsula + botón redondo con insignia) y los contadores/puntos.
- Estados como punto de color + texto; pestañas subrayadas en negro.
- Un solo acento de color por pantalla (el del rol).
- Modo claro y oscuro (fondo cálido casi negro `#121110`, no negro puro).
- Tipografía: **Inter** (400–900). Los textos usan `Text`/`TextInput` de `@coco/shared/components/Typography`, que traducen `fontWeight` a la familia Inter; la carga la hace `useAppFonts` en cada `App.tsx`. No importar `Text`/`TextInput` desde `react-native`.
- **Tarjeta de producto en lista** (app-business `ProductListItem`, app-client menú de `BusinessDetailScreen`): texto a la izquierda en orden TÍTULO (hasta 2 líneas), PRECIO y DESCRIPCIÓN (máx. 2 líneas con «…»); si el producto tiene `imageUrl`, la imagen va a la derecha con ancho fijo 96 px y se estira a todo el alto de la fila (radio 8); sin imagen no hay bloque ni hueco y el texto usa todo el ancho. En el cliente el «+»/contador va sobre la esquina inferior de la imagen y, sin imagen, a la derecha centrado verticalmente. La vista en cuadrícula (`ProductGridItem`) conserva la imagen arriba.

### 11.6 Splash y loader

- **`CocoSplash`** (`shared/components`): splash de arranque, una vez por apertura (~4.7 s). Se dibujan c-o-c, la última "o" se dibuja como anillo, brota la hoja y el anillo crece sobre el color de la app.
- **`CocoLoader`**: espera posterior (p. ej. al iniciar sesión). Una "C con nuez" gira y se cierra hasta ser "o con brote" y vuelve. Props: `label` opcional, `size`, `fullScreen` y `overlay` (versión transparente que bloquea la pantalla). **Regla de los loaders: reales, con mínimo y sin máximo.** Duran lo que tarde la carga real (no hay tope) pero nunca menos de una vuelta completa de la animación (3 200 ms), y al terminar se cierran justo al final de una vuelta. Todos dibujan la animación con el MISMO reloj (`shared/utils/loaderClock.ts`, nace con el primer loader de la espera), así que cuando uno sustituye a otro (sesión → dirección → pedidos…) la animación sigue donde iba, sin reiniciarse ni cambio visible; por eso en las gates posteriores al login ya no hay indicadores genéricos (`AddressGatePending` es el `CocoLoader`). `useLoaderGate(active)` (relevo de `useMinimumDuration`) mantiene el velo tras la sesión: en `App.tsx` de las 4 apps, mientras carga la sesión se ve el loader a pantalla completa y, al terminar, la app ya monta y carga por debajo de un velo `CocoLoader overlay` que se cierra al completar la vuelta; si la carga de la primera pantalla tarda más, su propio velo toma el relevo (business: pedidos del negocio activo, sin límite de 10 s; client: negocios de Inicio, con `useFirstLoad`; driver: `useDriverStore.loaded`; admin: resumen). Al crear un pedido o mandado (`CheckoutScreen`, `ErrandScreen`) se espera `finishLoaderCycle()` antes de salir de la pantalla para no cortar la animación. En iOS un modal presentado mientras el velo sigue puesto se pierde y deja la pantalla bloqueada: el velo se registra como `blocking` en `shared/components/modalGate.ts` y todo diálogo u hoja espera a que se quite. `msToLoaderCycleEnd` da por cerrada una vuelta recién terminada (margen de 150 ms) para no empezar otra.
- **`CocoWordmark`**: logotipo estático para login y registro.

---

## 12. Roadmap

### Fase 1 — MVP core (estimado: 4 semanas) — *en curso*
- ✅ Auth con Supabase (correo/contraseña); OTP por SMS diferido
- ✅ Registro de negocios y catálogo de productos
- 🟡 Flujo de pedido Modo 1: ✅ lado negocio (recibir, aceptar/rechazar, asignar repartidor propio, tiempo límite); ⏳ crear pedido (cliente) y entrega (repartidor)
- 🟡 Notificaciones push: servidor y app de negocios desplegados; probado en emulador el aviso de pedido nuevo y de cancelación; falta confirmar recordatorio y vencimiento, y iOS
- 🟡 Panel básico de negocios (dashboard con datos reales de pedidos; falta calificación real y fee de plataforma)
- ⏳ Seguimiento de pedido por texto (sin mapa)

### Fase 2 — Engagement (estimado: 3 semanas)
- Chat en tiempo real por pedido (tabla `messages` + Supabase Realtime)
- Rastreo GPS en tiempo real (por definir con Supabase Realtime)
- Historial de pedidos
- Panel de liquidaciones semanales (negocio y repartidor)
- Comprobantes de pago (foto desde app)

### Fase 3 — Mandaditos (estimado: 3 semanas)
- Modo 2 completo (mandaditos sin negocio)
- Tipos de mandadito (simple, con espera, documentos)
- Métodos de pago en mandadito
- Suspensión automática por deuda
- Sistema de tarifas mínimas por tipo

### Fase 4 — Monetización digital (estimado: 2 semanas)
- Integración MercadoPago (OXXO + tarjetas + SPEI)
- Cobro automático de suscripciones
- Activación de fees en producción
- Panel de analytics básico para negocios

### Fase 5 — Mapas y optimización (estimado: 2 semanas)
- Integración Mapbox (mapa en tiempo real)
- Rutas optimizadas para repartidor (Directions API)
- Múltiples pedidos simultáneos para repartidores independientes
- Waypoints ordenados por distancia

---

## 13. Decisiones Técnicas Registradas

Esta sección documenta las decisiones importantes y su justificación, para no revisitar debates ya resueltos.

| # | Decisión | Alternativa descartada | Razón |
|---|---|---|---|
| 1 | React Native + Expo | Flutter | El dev ya conoce React |
| 2 | Firebase para MVP | MongoDB + backend propio | Menor tiempo al mercado, sin servidor que mantener |
| 3 | Patrón Repository | Firebase directo en pantallas | Permite migración futura sin refactorización |
| 4 | 3 apps separadas en Play Store | 1 sola app con selector de rol | Mejor UX, cada usuario descarga solo lo que necesita |
| 5 | Monorepo con carpeta shared/ | 3 repositorios independientes | Evita desincronización del modelo de datos |
| 6 | Mapbox | Google Maps | Free tier más generoso, precio más predecible al crecer |
| 7 | MercadoPago | Stripe, Conekta | Más confiable y conocido en pueblos de México, acepta OXXO |
| 8 | OTP por celular | Email + password | Previene duplicados, más natural en México, sin contraseñas |
| 9 | Realtime Database solo para GPS | Firestore para todo | RTDB es más rápido y barato para actualizaciones de posición frecuentes |
| 10 | Fee fijo por pedido (no % ni suscripción) | Suscripción mensual al negocio | Escala con el volumen, no tiene techo fijo como la suscripción |
| 11 | Lanzamiento gratuito 3 meses | Cobrar desde día 1 | En pueblos pequeños la confianza es más valiosa que el ingreso temprano |
| 12 | MVP: 1 pedido activo por repartidor independiente | Ilimitado | Mejor experiencia de cliente, se puede relajar después |
| 13 | El pago al repartidor del negocio es externo a la app | Gestionar en app | Reduce responsabilidad legal y complejidad del MVP |
| 14 | Liquidación semanal manual con foto de comprobante | Pago automático | Más simple para MVP, se automatiza en Fase 4 con MercadoPago |

> **Reemplazadas por Supabase (Dic-2026):** #2 (Firebase para MVP), #3 (patrón Repository), #8 (OTP por celular, diferido por costo) y #9 (Realtime Database para GPS, por definir). Ver "Presupuesto y Backend".


---

## Decisiones Técnicas Registradas (Corte 26-Mar-2026)

> **Histórico, obsoleto:** corresponde a la etapa con Firebase (AsyncStorage, `globalThis`, `getAuth`). Ya no aplica al código actual.

| Decisión | Alternativa descartada | Razón Técnica (Resumen) |
|---|---|---|
| **Eliminación de `shared/` física** | Monorepo Package externo | **Resolución de Módulos:** Evitar configuración de `watchFolders` en Metro Bundler. **Transpilación:** Eliminar necesidad de pre-compilar TS. **Independencia:** Prevenir conflictos de `compilerOptions` entre Hermes y Web. |
| **Persistencia con AsyncStorage** | Memoria volátil | Garantizar que el SDK de Firebase mantenga el `User` persistente entre reinicios de la app en Tuxpan. |
| **Uso de `globalThis`** | Objeto `global` | Cumplir con estándar **SonarQube (S7764)** y asegurar que la instancia de Auth sea única y accesible en el motor Hermes. |
| **Inicialización Atómica** | `getAuth()` directo | Prevenir el error "Duplicate App" durante el Fast Refresh y silenciar warnings de inicialización. |
| **Manejo de Errores Auth** | Bloques catch vacíos | Cumplir con **SonarQube S2486** para asegurar trazabilidad de errores en el login. |

---

## Estado Actual de Implementación (Corte 05-Dic-2026)

### ✅ `app-business` (Coco Negocios)
- Login y registro con Supabase, splash y gate de sesión; solo acepta cuentas de rol `business`.
- Tema claro/oscuro persistido; multi-negocio (lista, activo, alta, abrir/cerrar).
- Catálogo completo: secciones, productos (imagen, precio, disponibilidad, orden), grupos de modificadores y ventas cruzadas.
- Perfil: selector de negocio, preferencias, edición de usuario, logout.
- **Pedidos:** pestañas *Nuevos / En curso / No aceptados / Historial*, detalle con cliente, productos con extras, notas y totales; aceptar, rechazar (con motivo), asignar o liberar repartidor propio y cancelar. Actualización en tiempo real, vibración al llegar un pedido, globo con el conteo de nuevos y cuenta regresiva de 10 minutos para aceptar.

### ✅ Base de datos y backend
- Migraciones: baseline, políticas de storage, RLS, protección de rol, **flujo de pedidos** y **vencimiento de pedidos** (`pg_cron`).
- Seeds de prueba en `supabase/seeds/` (4 negocios + pedidos ficticios de la taquería con script de limpieza).

### ✅ Rediseño visual Sol 5 (07-Dic-2026)
- `shared`: paleta en `colors.light.json`/`colors.dark.json` (sin colores directos en código), radios 8 y sin sombras, `Typography` (Inter), `CocoSplash`, `CocoLoader` (con `overlay`), `CocoWordmark`, `FloatingTabBar` y `useAppFonts`.
- Las tres apps: login/registro nuevos, splash por rol ("Negocios", "Cliente", "Repartidores"), barra inferior flotante, estados punto+texto, pestañas subrayadas e íconos nuevos. Recuperar contraseña ahora existe para negocio, driver **y cliente**.
- Se eliminaron `CocoLogo` y `CocoLoadingScreen` (mascota). Pendiente: revisar en dispositivo las pantallas con sesión de client/driver, app Admin (grafito) y el aviso de push en Expo Go (solo build de desarrollo).
- Lint: 0 errores; las reglas experimentales del React Compiler están como aviso (~120) y se corrigen al tocar cada archivo.

### 🟡 Parcial
- `app-client`: login/registro, directorio de negocios, detalle con catálogo, carrito, checkout (envío, recoger o cita), pedidos con seguimiento en tiempo real (PIN, cancelar cita, reportar apartado, calificar) y Perfil, además de mandados (con contraofertas), Me gusta, direcciones guardadas y bandeja de notificaciones; la nota va a nivel pedido. Sin probar en dispositivo; falta `eas init` (`projectId`) y su `google-services.json`.
- `app-driver`: ver "Por hacer: `app-driver`" (escrita el 06-Dic, falta aplicar la migración `2300`, probar y registrar la app en Firebase/EAS).
- Dashboard de `app-business`: la tarjeta de calificación sigue siendo de presentación (ver "Dashboard: por hacer").

### ⏳ Pendiente de la Fase 1
Pendientes de `app-business` (el resto de la app está funcionando):

**Por probar en dispositivo**
- Pantallas nuevas sin abrir todavía: Mis repartidores (pausa, horario, interruptores), Horarios de atención (zona horaria y horas), formularios de producto y sección con los campos nuevos, menú del producto (Agotado por hoy, Duplicar), duplicar grupo de modificadores, botones de asignar en el detalle del pedido.
- Push: confirmar que llegan el recordatorio (5 min antes de vencer) y el aviso de vencimiento; probar con la app cerrada y en un dispositivo real.
- Horario automático: ver en el emulador que el negocio se abra y cierre solo (y que el cambio llegue a la app por realtime).
- Que "Agotado por hoy" vuelva solo pasada la medianoche del negocio.
- Probar que un repartidor propio acepte una oferta como independiente (hoy solo hay pruebas SQL; falta `app-driver`).
- Perfil (cambios del 06-Dic): subida de logo y portada (se corrigió `StorageRepository`, que usaba un `FormData` que el fetch de Expo ya no acepta; falta confirmarla en el celular, igual que la foto de perfil y las imágenes de producto), pantallas Legal, Notificaciones y Cambiar contraseña, "Eliminar mi cuenta", Desactivar/Reactivar negocio y el badge de estado.

**Por construir**
- **Horario del negocio:** ya abre y cierra solo (ver "Horario automático"); falta mostrarlo al cliente en `app-client`.
- **Ubicación del negocio** (`location` lat/lng): **en espera por decisión del dueño**. El alta solo pide dirección en texto; sin coordenadas no hay cercanía ni mapa. Cuando se retome: botón "Usar mi ubicación" (GPS, `expo-location`, requiere nuevo build de EAS) solo en la edición del negocio, o geocodificación de la dirección.
- **Push en iOS:** necesita la cuenta de Apple Developer (APNs vía EAS) y una prueba en iPhone real.
- **Perfil y negocio, faltantes:**
  - **Textos legales:** los términos y la política de privacidad son un texto base escrito sin abogado; revisarlos antes de publicar en las tiendas. Falta además publicarlos en una URL pública (las tiendas la piden).
  - **Soporte (WhatsApp):** el botón "Ayuda y Soporte" ya abre WhatsApp, pero `shared/config/support.ts` tiene el número vacío (`SUPPORT_WHATSAPP`); ponerlo a 10 dígitos. A futuro: chat dentro de la app.
  - **Recuperar contraseña:** la pantalla "¿Olvidaste tu contraseña?" usa un código de 6 dígitos por correo. **Hay que editar la plantilla "Reset Password" en Supabase (Authentication → Email Templates) para que incluya `{{ .Token }}`**; con la plantilla por defecto solo llega un enlace y el código no existe. Probarla de punta a punta.
  - **Aprobación de negocios:** nadie pasa un negocio de `pending_approval` a `active` ni lo suspende; hoy se hace a mano en la base. Falta un panel o proceso de administración.
  - **Cobro de adeudo:** el adeudo (`weeklyDebt`) bloquea eliminar la cuenta pero no hay forma de liquidarlo ni de verlo en la app.
  - **Cambiar el correo** de la cuenta: no existe.
  - **Imágenes:** no se redimensionan (solo calidad 0.6 y recorte del selector); considerar `expo-image-manipulator` (requiere nuevo dev build). Al reemplazar un logo con otra extensión, el archivo viejo queda en Storage.
  - **Tiempo de preparación y pedido mínimo:** ya se guardan y el servidor valida el mínimo; `app-client` debe mostrarlos (y el tiempo servirá para calcular cuándo debe llegar el repartidor).
  - **Notificaciones:** los interruptores solo cubren avisos de pedidos; si se añaden más tipos de aviso, agregarlos a la pantalla.
  - **Eliminar cuenta:** con historial se anonimiza (migración `2000`): se conservan los pedidos, el acceso queda bloqueado y los negocios con pedidos quedan desactivados. Pendiente definir cuánto tiempo conservar esos pedidos y qué datos del cliente (dirección de entrega) se purgan con el tiempo.

**Depende de otras apps**
- `app-driver`: escrita (Mi código, Invitaciones, En línea, modo independiente, ofertas, entrega y push), pendiente de probar de punta a punta para que la asignación automática pueda elegir a alguien.
- `app-client`: ocultar secciones fuera de horario (`is_on_shift`), capturar la nota por artículo, respetar el límite por pedido, mostrar precio anterior tachado, etiquetas y calorías, reseñas (calificación real del dashboard), mostrar ventas cruzadas al pedir.
- Calificación real y fee de la plataforma en el dashboard: ver "Dashboard: por hacer".

### ⏳ Dashboard: por hacer
- **Calificación real:** la tarjeta lee `businesses.rating` y `totalOrders`, que ningún proceso calcula (casi siempre 0). Falta modelar reseñas (tabla, captura en `app-client`) y calcular el promedio. Hasta entonces la tarjeta queda como presentación.
- **Fee de la plataforma:** mostrar el fee acumulado (`platform_fee` de los pedidos entregados desde `lastPaymentDate`), `weeklyDebt` y `paymentDeadline`. Depende del paso 12 del flujo (registrar fee acumulado) y de la activación de cobros en el mes 5.
- **Cálculo en base de datos:** el dashboard calcula con los últimos 200 pedidos del store; con volumen alto el mes y el comparativo salen incompletos. Pasar a una consulta agregada en Supabase.
- Pedidos perdidos por falta de respuesta (`cancelled_by = system`) como métrica.
- Analytics avanzados (ventas por día, horas pico): Fase 4 / plan premium.

### ✅ Mapa y formularios (19-Dic-2026, sin probar en teléfono)
- Pin de dirección, seguimiento del repartidor, referencias de entrega y marca de revisión; migraciones 15000–15500 aplicadas en el proyecto de pruebas.
- Las cuatro apps comparten los controles de formulario (campo, selector, contador, píldora, opción, interruptor), el error bajo cada campo, el aviso flotante y la barra de acciones «⋯ + botón principal».
- Falta compilar y probar en dispositivo (lista en `test.md`).

### Feature futura: cancelación de pedidos por el cliente

Hoy el cliente **no** puede cancelar pedidos de envío ni de recoger (solo citas y mandados); es una decisión consciente, no un olvido. Cuando se implemente hay que definir: en qué estados se permite (¿solo `pending`, o también `accepted` sin repartidor?), si lleva motivo, quién absorbe el costo si ya hay repartidor asignado y las notificaciones al negocio y al repartidor. La base lo bloquea en `orders_guard_update`; habrá que abrir ahí la transición `pending|accepted → cancelled` con `cancelled_by = client`.

### ⏳ Fases siguientes
Chat por pedido, tracking GPS, liquidaciones semanales con comprobante, suspensión por deuda, mandaditos, OTP por SMS, Mapbox y MercadoPago.

---

## Presupuesto y Backend (Corte 05-Dic-2026)

> El backend real es **Supabase** (Postgres + Auth + Realtime + Storage). La sección 13 y el corte del 26-Mar-2026 todavía mencionan Firebase por ser históricos; donde difieran, manda el código y `AI_PROJECT_CONTEXT.md`. Los precios son orientativos: verificarlos en la página de precios de cada servicio antes de decidir.

### Decisión: mantener Supabase con presupuesto reducido

| Decisión | Alternativa descartada | Razón |
|---|---|---|
| Mantener Supabase | Firebase / autoalojar Postgres en un VPS | El esquema, RLS, Realtime, Storage y migraciones ya están construidos sobre Supabase; migrar costaría semanas del único desarrollador. Firestore cobra por lecturas (riesgo de factura con tiempo real). Autoalojar obliga a gestionar respaldos, seguridad, tiempo real y auth sin equipo. |
| Plan gratuito en desarrollo y primeros meses | Pagar Pro desde el día 1 | Cuesta $0 y encaja con los 3 meses de lanzamiento gratuito. Un pueblo de ~30,000 habitantes cabe en sus límites al inicio. |
| Pasar a **Pro (~25 USD/mes)** antes de operar con negocios reales | Producción en plan gratuito | El plan gratuito **pausa el proyecto tras ~7 días sin actividad** y **no incluye respaldos**. Con pedidos reales y cobro en efectivo no es aceptable perder la base de datos. Se puede posponer hasta que haya negocios usando la app. |

### Costos esperados

| Concepto | Costo | Cuándo |
|---|---|---|
| Supabase plan gratuito | $0 | Desarrollo y pruebas |
| Supabase Pro | ~25 USD/mes | Al lanzar con usuarios reales |
| Google Play Store | 25 USD, pago único | Al publicar |
| Notificaciones push (Expo Push / FCM) | $0 | Fase 1 |
| Mapas (Mapbox, plan gratuito) | $0 | Fase 5 |
| SMS para OTP | Por SMS enviado (proveedor tipo Twilio) | **Diferido**, ver abajo |

Gasto realista hasta el lanzamiento: ~25 USD (Play Store). Después: ~25 USD/mes por Supabase Pro.

### Autenticación y costo de SMS

El diseño original usa OTP por SMS (sección 8.2). Cada SMS tiene costo y un formulario de registro abusado puede salir caro. Hoy el login es **correo y contraseña** (y Google). **Mantener ese método durante el MVP** y dejar el OTP para cuando haya ingresos que lo justifiquen; al activarlo, limitar los reintentos por número.

### Tareas programadas: `pg_cron`

`pg_cron` y `pg_net` están disponibles en el proyecto (aún sin instalar; se activan con `create extension` o desde Dashboard → Database → Extensions). Sirven para jobs ligeros en la base de datos, por ejemplo vencer pedidos sin respuesta. Limitación: mientras el proyecto gratuito esté pausado, el cron no corre.

### Tiempo límite para aceptar pedidos (implementado)

- Un pedido `pending` vence a los **10 minutos** (`order_accept_timeout()` en la base) y pasa a `cancelled` con `cancelled_by = 'system'` y motivo "El negocio no respondió a tiempo". Aparece en la pestaña **No aceptados** de `app-business`.
- La cancelación la hace la **base de datos** con `pg_cron` cada minuto (job `expire-pending-orders`), no la app: un temporizador en el teléfono falla si el negocio cierra la app. La app solo muestra la cuenta regresiva a partir de `expires_at`.
- **Pendiente:** notificaciones push, con un recordatorio a los 5 minutos antes de cancelar. Sin ellas, un negocio con la app cerrada no se entera del pedido y se le cancela. Hacerlo antes de operar con negocios reales.
- Más adelante: contar pedidos perdidos por falta de respuesta (aviso o límite). Fuera de la Fase 1.

---

## Notificaciones push (Corte 06-Dic-2026)

> Estado: escritas y desplegadas, **probadas en el emulador (pedido nuevo, cancelación y abrir el pedido desde el aviso); falta confirmar recordatorio y vencimiento, e iOS**. Solo `app-business` registra tokens y recibe avisos; `app-client` y `app-driver` quedan para cuando tengan flujo de pedidos.

### Arquitectura

```
Evento en orders (insert / cancelación) o pg_cron (recordatorio)
  → public.send_push()            [pg_net, asíncrono; no rompe la operación si falla]
    → Edge Function send-push     [secreto compartido en header; lee push_tokens]
      → Expo Push API → FCM (Android) / APNs (iOS)
```

La base decide cuándo avisar, igual que con el vencimiento de pedidos, así funciona con la app cerrada. Avisos al dueño del negocio: **pedido nuevo**, **recordatorio** cuando faltan 5 min o menos para vencer (`order_reminder_lead()`), **cancelado por el cliente** y **vencido** (`cancelled_by = system`).

| Pieza | Dónde |
|---|---|
| Tokens y funciones SQL, triggers, job `remind-expiring-orders` | `supabase/migrations/20260101000600_push_notifications.sql` |
| Envío a Expo; borra tokens con `DeviceNotRegistered` | `supabase/functions/send-push/` (desplegar con `--no-verify-jwt`) |
| Registro del token, canal Android `orders`, abrir pedido al tocar el aviso | `shared/hooks/usePushNotifications.ts`, montado en `MainNavigator` |
| Borrado del token al cerrar sesión | `LogoutCard` (`unregisterPushToken`) |

**A quién llega cada aviso de pedido (migración 9400, 10-Dic-2026).** Nunca se avisa a quien ejecuta la acción (`auth.uid()`). El cliente recibe en todos los modos (repartidor propio, independiente o «Lo entrego yo»): aceptado (`order_confirmed`; a domicilio «Pedido aceptado»), en camino, entregado, cancelado por el negocio y `order_expired_client` («El negocio no respondió y tu pedido se canceló»). El negocio (`business_notify_targets`) recibe en camino/entregado salvo quien hizo el avance; «Pedido asignado» solo al repartidor que asigna otra persona; liberar el PIN no avisa a quien lo libera; «Cita sin confirmar» va a quienes atienden los pedidos (`orders_updates`). Los mandados ya avisaban al cliente y no cambian. Única fuente: `orders_push_notify`, `orders_push_driver_notify`, `business_release_delivery_pin`, `orders_unconfirmed_strike`. En Notificaciones cada tipo que el servidor manda a un rol tiene interruptor, salvo los de cuenta, seguridad y equipo (`account_status`, `client_warning`, `business_warning`, `staff_*`), siempre activos a propósito.

**Avisos del administrador (migraciones `10200` y `10300`, 11-Dic-2026).** app-admin → Más → «Enviar avisos» manda un push a todos, por rol (clientes, dueños, repartidores; uno o varios) o por usuario (uno o varios, con buscador). Un selector «Enviar a» decide qué selector aparece debajo; luego título (máx. 60) y mensaje (máx. 240), con confirmación. La RPC `app_admin_send_push(p_audience, p_roles, p_users, p_title, p_body)` exige `assert_admin()`, excluye cuentas suspendidas, usa `send_push` con `data.type = 'admin_notice'`, devuelve cuántos usuarios con dispositivo lo reciben y queda en `admin_log` como `push_broadcast`. Con 0 destinatarios la pantalla avisa «Sin destinatarios». app-admin también registra su token (`usePushNotifications` en su `MainNavigator`; tocar un `admin_notice` abre la bandeja) y lo borra al cerrar sesión (`unregisterPushToken` en Más → Cerrar sesión).

**Aprobación de repartidores y requisitos para estar En línea (migración `10500`, 11-Dic-2026).** `user_roles.approval` (`pending` / `approved` / `rejected`): los repartidores existentes quedaron `approved`; todo rol `driver` nuevo nace `pending` (trigger `user_roles_driver_pending`). El administrador lo revisa en app-admin → Pendientes → Repartidores (`app_admin_driver_requests`, `app_admin_review_driver`: aprobar, o rechazar con motivo; reversible aprobando después; avisa por push `account_status`, queda en `admin_log` como `driver_review` y un rechazo lo deja fuera de línea). Para `driver_availability.is_online = true` el trigger `driver_availability_guard` exige cuenta no suspendida, rol aprobado y al menos un vehículo; al borrar el último vehículo el repartidor pasa a fuera de línea. En app-driver el interruptor «En línea» se bloquea con el motivo (`useDriverApproval`, `useVehicles`). Mis vehículos solo lista los vehículos propios (`driver_id = yo`): la política de lectura también deja ver los de repartidores que entregaron pedidos de la cuenta.
`push_tokens` solo se escribe con `register_push_token()` (SECURITY DEFINER): un teléfono puede cambiar de cuenta y el token pasa al nuevo usuario. La URL y el secreto de la función viven en **Vault** (`push_function_url`, `push_function_secret`) y como secreto de la función (`PUSH_FUNCTION_SECRET`); sin ellos `send_push()` solo emite un WARNING.

### Firebase solo como credencial de FCM

Se usa un proyecto Firebase únicamente para obtener las credenciales de FCM que Android exige: `google-services.json` (dentro de la app) y la clave de cuenta de servicio (FCM V1, subida a EAS). No se usa Firebase Auth, Firestore ni RTDB; el backend sigue siendo Supabase. iOS usará APNs a través de Expo, sin Firebase.

### Identificadores y compilación

- Paquetes Android (unificados el 13-Dic-2026, antes de publicar en Play): `com.mannlex21.coco_app.business`, `.driver`, `.client`, `.admin`. Deben coincidir con el registro en Firebase (`google-services.json`); en Play Store no se pueden cambiar después de subir el primer AAB.
- Un proyecto Firebase para las 3 apps, una app Android registrada por cada una, cada una con su `google-services.json`.
- `google-services.json` está en `.gitignore`. `app-business/app.config.js` toma la ruta de la variable de archivo `GOOGLE_SERVICES_JSON` de EAS (secreta) o, en local, del archivo.
- **Expo Go no sirve para push** (Android, desde SDK 53): se usa un build de desarrollo (`expo-dev-client`). Compilar: `npx eas-cli build --profile development --platform android`, instalar el APK y abrir con `expo start --dev-client`. Los cambios de TypeScript se recargan sin recompilar; solo hay build nuevo al cambiar librerías nativas, `app.json` o credenciales.
- **La compilación local en Windows falla** en `react-native-worklets` (CMake 3.22.1 del SDK no admite rutas de más de 260 caracteres, aun con rutas largas activadas en Windows ni con `subst`). Opciones: build en EAS (usada), mover el repo a una ruta corta como `C:\coco`, o probar un CMake más nuevo. `JAVA_HOME` apunta a JDK 11; Gradle necesita 17+ (hay JDK 17 y 21 en `C:\Java`).

### Pendiente

- Probar de punta a punta: token en `push_tokens`, aviso de pedido nuevo, recordatorio, cancelación y vencimiento.
- iOS: cuenta Apple Developer (99 USD/año), credenciales APNs vía EAS y prueba en iPhone real (el simulador no recibe push). Costo no incluido en "Presupuesto y Backend".
- Registrar tokens en `app-client` y `app-driver` y definir sus avisos.
- Vigilar cuota de EAS Build en plan gratuito.

---

## Repartidores propios (Corte 06-Dic-2026)

> Estado: base de datos aplicada en Supabase y lado negocio escrito; **sin probar en la app**. La parte de `app-driver` (generar el código y aceptar invitaciones) está pendiente, por lo que hoy no se puede completar el flujo desde la interfaz.

Un repartidor es una cuenta con rol `driver` que existe por sí sola, sin negocio. El negocio lo vincula con consentimiento de las dos partes:

```
1. Repartidor  → genera su código (RPC generate_driver_code): 8 hex, 24 h, un solo uso
2. Repartidor  → se lo da al dueño (WhatsApp, en persona)
3. Dueño       → Perfil → Equipo → Mis repartidores → Agregar: escribe el código
                 (RPC invite_driver_by_code) → vínculo "pending"; el código se consume
4. Repartidor  → acepta la invitación (RPC respond_driver_invitation) → "active"
                 (si la rechaza, el vínculo se borra)
5. Dueño       → ya puede asignarle pedidos (el trigger exige vínculo "active")
```

**Dueño con varios negocios:** los repartidores se vinculan por negocio (un repartidor solo recibe pedidos de los negocios donde aceptó). Para no repetir el código, en "Agregar repartidor" aparece **"De mis otros negocios"**: invita sin código a un repartidor ya activo en otro negocio del mismo dueño (`invite_existing_driver`); también debe aceptar. No permite buscar usuarios.

Cualquiera de los dos puede borrar el vínculo (el dueño lo quita o cancela la invitación; el repartidor se sale). El código es lo que evita que un dueño vincule a cualquiera sin su conocimiento y que se pueda buscar quién tiene cuenta.

| Pieza | Dónde |
|---|---|
| Tablas, RLS, funciones, guardia de asignación; migra los `ownDriverIds` existentes a vínculos activos | `supabase/migrations/20260101000700_business_drivers.sql` |
| Hook y consulta de vínculos | `shared/hooks/supabase/useBusinessDrivers.ts` (`useOrders.fetchOwnDrivers` ahora lee de aquí) |
| Interfaz de negocio | `TeamCard` (Perfil) → `DriversScreen` (lista, estado, quitar) → `DriverAddScreen` (canjear código) |

**Decisiones:** un repartidor puede estar vinculado a varios negocios; la misma cuenta puede ser repartidor propio de un negocio y a la vez independiente (el tipo lo fija cada pedido al asignarse); `businesses."ownDriverIds"` se eliminó en la migración `1600`.

### Reparto y envío vigentes (migraciones `10900` y `11000`, 12-Dic-2026)

Sustituye a lo descrito en «Asignación automática», «Tarifa entre municipios», «Costo de envío propio por municipio», «Quién reparte» y «Límite de pedidos en curso» (se conservan abajo como historial).

- **Quién reparte se decide en cada pedido**, desde *Repartir* en el detalle del pedido aceptado (hoja con 3 formas: *Lo entrego yo*, *Asignar repartidor propio*, *Anunciar entrega*). Ya no existen `businesses.delivery_mode`, el trigger `orders_auto_assign` ni los interruptores *Asignar a mis repartidores* / *Ofrecer a independientes* (las columnas `autoAssignDrivers/Independents` quedan sin uso). Un pedido solo se le ofrece a un independiente que se conecte mientras dure la búsqueda que inició el negocio (`orders.offer_until`) o si es mandado.
- **Asignar repartidor propio**: hoja con la lista (selección única) y, solo si hay más de un repartidor en turno, la opción *El que tenga menos pedidos* (`business_assign_least_busy`, usa `pick_auto_driver`; asignación directa, sin oferta). **Ya no hay límite de pedidos a la vez**: se eliminaron `business_drivers.max_active_orders` y `driver_availability.independent_max_orders` (BD, apps y seeds).
- **Anunciar entrega** (`offer_order_to_independents(order, price)`, migración `11100`): siempre abre una hoja para fijar lo que se ofrece al repartidor. **Mínimo = lo pactado con el cliente** (`driver_fee` menos `driver_fee_extra`; ofrecer menos afectaría al repartidor; la base lo rechaza); puede ser más para agilizar la entrega y el negocio cubre ese excedente (`orders.driver_fee_extra`; el repartidor se lo queda del efectivo). El patrocinio de Coco por envío gratis se calcula solo sobre lo pactado. La oferta máxima es $99,000 (migración `13300`). Mientras dura la espera (`offer_ttl`) el botón pasa a *Buscando repartidor* con cuenta regresiva y abre una hoja de espera; al vencer sin que nadie acepte se puede ofrecer de nuevo, con otro precio si se quiere.
- **Tarifa de envío por pareja de zonas** (`municipality_fees`, admin → Más → «Tarifas entre zonas»): cada pareja (simétrica; **A = A** es la misma zona) fija el envío completo (`fee_kind` `fixed` o `percent` del subtotal con `fee_min`/`fee_max`; máximo $99,000), el tiempo de entrega esperado (`delivery_minutes`, 5–480) y la gracia (`grace_percent`, 0–200). **Pareja sin fila = «Envío no disponible»**: no se puede pedir a domicilio. Se retiraron la tarifa base, por km y el recargo (`delivery_base_fee`, `delivery_fee_per_km`, `delivery_included_km`, `municipality_surcharge`). La migración convirtió el envío de siempre (base + recargo) en monto fijo y creó la pareja A = A de cada zona de negocio.
- **Tarifas propias** (`businesses.own_delivery_pricing`, interruptor *Cobrar mis propias tarifas de envío* en Información del negocio; solo define qué paga el cliente): el negocio cobra su `deliveryCost` en su zona y el costo de `business_coverage` en las demás; sin interruptor se usa la tarifa de la pareja. `delivery_pricing` es la única fuente; el cliente ve el envío de cada negocio en su tarjeta (`delivery_fee_hints`, según su dirección activa; con % se muestra «desde $mínimo»; sin tarifa «Sin envío a tu zona»).
- **Reportar al repartidor** (`business_report_transit_problem`): el tiempo corre desde que el repartidor **recoge** el pedido (pasa a *en camino*, `orders.in_transit_at`); solo se puede reportar pasado `delivery_minutes × (1 + gracia %)` (`orders.report_available_at`, lo fija el trigger `orders_transit_timer`) y **solo a repartidores independientes** (a uno propio se le habla directo). El botón del encabezado va desactivado con cuenta regresiva; el RPC lo vuelve a exigir. Sin pareja configurada, el reporte se bloquea («contacta a soporte»).
- **app-business → Información del negocio**: dos columnas en tablet (1: portada, nombre, reseña, teléfono y dirección en una sola columna; 2: categoría, tipo de negocio y todo lo demás). La categoría son dos selectores: primero el grupo y, al elegirlo, se habilita el de categoría (cambiar de grupo la borra); los giros y grupos los administra el admin (`business_categories`/`business_category_groups`), no el negocio; *Desactivar negocio* va a la izquierda de *Guardar cambios* (texto en tablet, ícono en móvil).
- **Borrar un vehículo** (`driver_delete_vehicle`): el único vehículo no se puede borrar (la app lo avisa sin pedir confirmación); borrar uno usado en pedidos ya no falla (el FK que lo pone en NULL chocaba con `orders_guard_update`).
- **app-client — ubicación en direcciones**: `expo-location` (plugin con permiso solo en uso). Al abrir *Nueva dirección* se pide la ubicación y `reverseGeocodeAsync` rellena solo campos vacíos (código postal → SEPOMEX da estado, municipio y colonia; calle y número si vienen); un botón con ícono de ubicación a la izquierda de *Guardar dirección* la vuelve a pedir. Sin permiso explica y ofrece abrir los ajustes de la app (`Linking.openSettings`; al volver se reintenta sola). Se guardan las coordenadas en `user_addresses.location` (el cobro no las usa). El localizador lo provee `AddressLocatorContext` (solo app-client): las demás apps no cambian.

### Asignación automática (histórico)

Dos interruptores del negocio (Mis repartidores): `autoAssignDrivers` (propios) y `autoAssignIndependents` (independientes).

- (Histórico, reemplazado por «Reparto y envío vigentes») **Al aceptar un pedido** (trigger `orders_auto_assign`): 1) si `autoAssignDrivers`, se asigna al propio activo **y En línea** con **menos pedidos en curso** (`pick_auto_driver`); 2) si no hay y `autoAssignIndependents`, se **ofrece** por push a los independientes disponibles y **el primero que acepta** se queda el pedido (`accept_independent_order`); 3) si nadie, push "Sin repartidor disponible" y el pedido sigue `accepted`, visible.
- **Propios:** solo cuentan si están En línea, **sin pausa** y **dentro de su horario** (no se exige estar libres: pueden llevar varios pedidos).
- **Pausa y horario por repartidor:** el dueño toca al repartidor en Mis repartidores → pausa (sin borrarlo) y horario fijo (días + entrada/salida; salida menor que entrada cruza la medianoche; sin horario = siempre de turno). La asignación manual no ofrece a los pausados. **Zona horaria por negocio** (`businesses.timezone`, se elige en Tus negocios → Horarios de atención; zonas de México: Centro, Pacífico, Sonora, Noroeste, Sureste; por defecto Centro). Los horarios de cada repartidor se leen con la zona de su negocio.
- **Modo independiente:** un repartidor propio puede activarlo (`driver_availability.independent_mode`) y recibir ofertas de otros negocios solo **fuera de turno** (la base lo evalúa al buscar: al empezar su turno deja de recibir ofertas solo y `driver_offers` deja de mostrarle las que ya tenía, migración `9300`, L-70). Sin vínculos, un repartidor es independiente siempre. Falta el interruptor en `app-driver`.
- **Independientes disponibles** = "En línea" (`driver_availability`) + sin pedido `assigned`/`in_transit`. Los propios del negocio no cuentan como independientes. `order_offers` guarda a quién se ofreció cada pedido.
- **Detalle del pedido aceptado:** con `autoAssignDrivers` activo no hay botones; si no, "Asignar repartidor propio" + botón de ícono (megáfono) "Ofrecer a independientes" (`offer_order_to_independents`).
- **Falta en `app-driver`:** interruptor En línea, ver ofertas y botón aceptar (la base ya está lista; probado con SQL).
- Migraciones `20260101000800`, `0900`, `1000`, `1100`, `1200` y `1300`.

### `app-driver` (Corte 06-Dic-2026)

> Estado: **escrita y con typecheck limpio, sin probar en dispositivo.** Migraciones `2300` a `2700` aplicadas en producción y tipos regenerados. Antes de probarla hay que crear la app Android en Firebase (`google-services.json`), ejecutar `eas init` (falta `extra.eas.projectId`) y compilar un build de desarrollo (nuevas librerías nativas: `expo-notifications`, `expo-image-picker`, `expo-dev-client`, `expo-device`).

**Pestañas:** *Inicio* (En línea, modo independiente, invitaciones pendientes, entrega en curso, ofertas, estadísticas hoy/semana/mes), *Pedidos* (Ofertas / En curso / Historial; detalle con negocio, cliente, productos, cobro en efectivo, "Cómo llegar" y teléfonos) y *Perfil* (Mis negocios y mi código, preferencias, notificaciones, legal, soporte, cambiar contraseña, eliminar cuenta, cerrar sesión). El login incluye "¿Olvidaste tu contraseña?" (código de 6 dígitos, igual que `app-business`).

**Reglas en la app:** no se cierra sesión con una entrega en curso; al salir por cualquier camino queda fuera de línea; sin nombre y teléfono no puede ponerse En línea (la base lo impide, migración `19000`); no se sale de un negocio con un pedido suyo en curso; los datos del cliente solo se ven al aceptar o cuando el pedido ya es del repartidor.

| Pieza | Dónde |
|---|---|
| Store, consultas, sincronización (Realtime + recarga cada 45 s) y acciones | `app-driver/src/hooks/` (`useDriverStore`, `driverData`, `useDriverSync`, `useDriverActions`) |
| Pantallas compartidas con `app-business` (recuperar contraseña, cambiar contraseña, eliminar cuenta, legal, notificaciones, editar perfil) | `shared/screens/`; el color de acento sale del rol (`useRoleColor`) |
| Base de datos | `supabase/migrations/20260101002300_driver_app.sql` |

**Migración `2300` (qué cambia en la base):**
- `orders_guard_update` tenía hueco: cualquier repartidor podía escribir cualquier estado. Ahora el repartidor del pedido solo hace `assigned → in_transit` y `in_transit → delivered` (queda `paid`, efectivo); soltar un pedido va por `driver_release_order`.
- RLS: un repartidor solo ve sus pedidos y los que se le ofrecieron (`order_offers`), no todos los aceptados; solo actualiza los suyos. `accept_independent_order` exige que la oferta sea para él.
- Al ponerse En línea recibe las ofertas ya abiertas (negocios con `autoAssignIndependents`).
- Push: al repartidor (pedido asignado, quitado o cancelado, invitación) y al dueño (en camino, entregado, pedido liberado, invitación aceptada, rechazada o repartidor que se sale). Los interruptores de Notificaciones de ambas apps incluyen estos tipos.
- Realtime publica `order_offers` y `business_drivers`.

**Migración `2400` (privacidad de ofertas):** `orders` ahora solo es legible por su repartidor. Las ofertas se consultan con `driver_offers()`, que devuelve negocio, tarifa de envío, montos y productos **sin** teléfono, dirección ni notas del cliente (eso se ve al aceptar). Quien se pone En línea recibe cualquier oferta abierta (automática o enviada con el botón del dueño). Efecto: un repartidor ya no recibe eventos Realtime de `orders` de las ofertas; se enteran por `order_offers`. **Migración `2500`:** cuando un pedido deja de estar abierto (lo toma otro, se cancela) o vuelve a abrirse (lo sueltan), un trigger actualiza `order_offers.closed_at` y ese UPDATE llega a cada repartidor, que retira o recupera la oferta al instante; la recarga de 45 s queda como respaldo. **Migración `2600`:** lo mismo para repartidores propios a los que el dueño les quita un pedido (la fila deja de ser suya y no genera evento): un trigger toca `driver_availability.orders_changed_at`, que ellos sí escuchan, y la lista se recarga.

**Migración `2700` (aplicada) y segunda tanda de la app:**
- **Cuenta suspendida:** `users.status = 'suspended'` bloquea la app con una pantalla (`SuspendedScreen`, soporte por WhatsApp) y la base impide ponerse En línea (`driver_availability_guard`) o tomar ofertas; un cron lo desconecta.
- **Presencia:** la app manda un latido cada minuto (`driver_heartbeat`). Para recibir ofertas o asignación automática hay que haberlo mandado en los últimos 10 min (`driver_presence_ttl`); `expire_stale_drivers` (cron cada 5 min) pone Fuera de línea a quien lleva 30 min sin señal y sin pedido en curso. Ponerse En línea desde su cuenta cuenta como latido, y el primer latido tras tener la presencia vencida le ofrece los pedidos y mandados abiertos que cubre (migración 8910, L-56).
- **Ofertas:** vencen a los 90 s (`offer_ttl`, `order_offers.expires_at`); la app muestra cuenta regresiva y las retira sola; una oferta vencida solo se renueva si el negocio la vuelve a ofrecer. Cada oferta trae la distancia negocio → cliente (`geo_distance_km`, sin revelar la dirección) y la ubicación del negocio; la app estima minutos a 25 km/h.

**Oferta y detalle del pedido en `app-driver` (migración `10700`, 11-Dic-2026).** Antes de aceptar, la oferta muestra la dirección **completa del negocio** (donde recoge; en un mandado solo la zona) y del cliente solo la **zona** (`delivery_area`: colonia/localidad, municipio y estado, sin calle, número, referencias, nombre ni teléfono); `driver_offers` devuelve `business_address` y `delivery_area`. «Cómo llegar» ya se puede usar con el negocio antes de aceptar, no con el cliente; tampoco se ven los productos hasta aceptar (la tarjeta de la lista conserva «N artículos»). La oferta y el pedido aceptado usan el **mismo orden**: nombre, dirección, teléfono, WhatsApp debajo. «Cómo llegar» abre una hoja con Google Maps, Waze y Apple Maps (iOS) u otras apps (Android) (`MapPickerSheet`; se quitó «Abrir en Waze»). Los botones de acción flotan abajo (`Aceptar` con cuenta regresiva a la izquierda y monto a la derecha, `Confirmar recolección`/`Confirmar mandado`, X para soltar, `Confirmar entrega`); «Reportar un problema» es un botón del encabezado (solo ícono en móvil, con texto en tablet). Los modales de abajo usan `SheetActions` (Cancelar + acción lado a lado). La dirección completa del cliente sigue sin llegar al teléfono antes de aceptar; los productos sí llegan en la respuesta aunque no se muestren.

**Detalle del pedido en `app-business` y reporte de repartidor (migración `10800`, 11-Dic-2026).** El detalle usa las mismas tarjetas, «Cómo llegar» con selector de mapas (`MapPickerSheet`, ahora en `shared`) y filas de contacto (`LinkRow`, WhatsApp debajo del número) que `app-driver`, y todos los botones de acción flotan abajo. Cancelar es una X en móvil y texto en tablet; «Repartir» abre una hoja (`DeliveryOptionsSheet`) con «Lo entrego yo», «Asignar repartidor propio» y «Anunciar entrega»; «Liberar PIN» solo sale con el pedido en camino y «Liberar repartidor» con el pedido asignado. La tarjeta del repartidor muestra su teléfono (`Order.driverPhone`). **Reportar un problema:** con el pedido **en camino** y un repartidor ajeno, el negocio reporta que no responde, no entregó o tardó demasiado y **libera el pedido** (vuelve a «aceptado» sin repartidor, se restaura el PIN y el repartidor reportado ya no lo ve como oferta) o lo **cancela**. Lo hace `business_report_transit_problem` (exige `orders_assign` para liberar u `orders_cancel` para cancelar; el bypass `coco.transit_resolve` de `orders_guard_update` es lo único que permite salir de `in_transit`) y deja el registro en `order_business_reports` (solo lo leen el negocio y el administrador). Avisa al repartidor y, al liberar, al cliente.
- **Soltar con motivo** (`driver_release_order(id, motivo)`, el dueño recibe el motivo en el push) y **reporte de problemas** (`driver_report_problem`, tabla `order_incidents`: cliente no contesta, dirección incorrecta, pedido no listo, otro).
- **Turno:** Inicio muestra "En turno con tu negocio" / "Fuera de turno" (`my_shift_status`).
- **Estadísticas en la base:** `driver_stats()` (hoy / semana desde el lunes / mes, hora de México) reemplaza el cálculo sobre los últimos 200 pedidos; el historial se pagina de 30 en 30.
- **Corte semanal de repartidores: eliminado** (migración `4500`). El repartidor nunca paga a Coco; ver «Modelo de envío y cobro».
- **PIN de entrega:** cada pedido nace con un PIN de 4 dígitos (`order_pins`, solo lo lee el cliente; `my_order_pin`). La entrega ahora **solo** pasa por `confirm_delivery(id, pin)` (5 intentos). `delivery_pin_required()` vale `true` desde la migración 5500 (`app-client` ya muestra el PIN y la app del repartidor lo pide). 5 intentos fallidos bloquean la entrega 10 minutos (`order_pins.locked_until`) y luego se pueden volver a intentar.
- **PIN obligatorio y liberable (migraciones 7000 y 17200):** todo pedido a domicilio de un negocio nuevo lleva PIN (`orders.pin_required`); el negocio ya no puede desactivarlo (`businesses.require_delivery_pin` sin uso). Sí puede liberarlo pedido por pedido (`business_release_delivery_pin`, queda `pin_released_at`) y se le avisa que asume la responsabilidad. Los mandados no llevan PIN.
- **Repartidores al pedir un mandado (migración `17100`):** `app-client` consulta `errand_driver_online` al tocar «Pedir mandado»; sin independiente en línea para esa ruta no se crea y queda un aviso fijo hasta que se conecte alguno.
- **Ganancias de repartidores (migración `17100`):** app-admin → Más → Ganancias de repartidores (mes en curso, independientes); aviso al admin al cruzar `driver_earnings_alert`.
- **Prueba de entrega (migración `17300`):** `orders.delivered_location` y `needs_review` (a más de 200 m, o sin ubicación con PIN liberado). app-admin → Pedidos muestra PIN, distancia y quién respondería un contracargo; `app-driver` pide encender la ubicación antes de salir.
- **Envíos que no salen (migración `17400`):** `close_stale_orders` cancela a las `order_auto_close_hours` (desde `greatest(accepted_at, scheduled_for)`) el pedido a domicilio aceptado sin repartidor: `system` «Ningún repartidor tomó el pedido» si se intentó ofrecer (`order_was_offered`: ofertas, `offer_until` o `no_driver_at`, que pone `business_record_no_drivers` cuando no había nadie), `business` «El negocio no envió el pedido» si no (cuenta falta); avisa ~2 h antes. `client_confirm_received` lo cierra como entregado desde 1 h. Cancelar a mano tras intentarlo y sin oferta en curso no cuenta falta. El disparador `orders_000_system_columns` impide que negocio o repartidor escriban directo las columnas que pone el sistema (`offer_until`, `no_driver_at`, `driver_fee`, `auto_closed_at`, etc.). `business_has_drivers(negocio, pedido?)` alimenta el aviso «No hay repartidores en línea» de `app-business`.
- **Contracargos (migración `17400`):** `mp-webhook` llama `card_chargeback` con `charged_back`; solo `settled` cobra solo (`chargeback_liability`, `chargeback_apply`, tabla `chargebacks`). El admin resuelve el resto en Pagos con tarjeta (`app_admin_chargebacks`, `app_admin_resolve_chargeback`).
- **Negocio cerrado, inventario y ajustes (migraciones 7100–7300):** un negocio cerrado no acepta pedidos pendientes (salvo citas) y al cerrarlo a mano se cancelan los pendientes de envío/recoger (la app avisa antes cuántos hay). El dueño puede entregar él mismo un pedido ("Lo entrego yo", `driver_type='business'` sin vínculo en `business_drivers`). `products.stock` (null = sin control; solo productos, no servicios) se descuenta en `order_items_check_product` con el producto bloqueado y se devuelve en `restore_order_stock` al cancelar/borrar el pedido; tope por pedido = `max_per_order` del producto o `order_max_quantity_per_item` (99). La duración de la oferta a independientes es `offer_ttl_seconds` (`offer_ttl()` la lee). La dirección de entrega se conserva en pedidos de cuentas anonimizadas.
- **Calificaciones:** `rate_order` (cliente, una vez por pedido entregado), `order_reviews` y `driver_rating()`; Inicio muestra el promedio. **Pendiente en `app-client`:** pantalla para calificar.
- **En la app:** calculadora de cambio, WhatsApp al negocio y al cliente, mapa por **coordenadas** cuando existen y por **texto** como respaldo (Google Maps y Waze), distancia a mi ubicación (`expo-location`, GPS pedido solo al tocar), meta diaria (guardada en el teléfono), aviso de "Sin conexión" y 14 pruebas (`npm test` en `app-driver`).

**Mapa: dos fuentes de ubicación.** Los destinos usan `{lat,lng}` si es válido (no vacío ni (0,0)) y, si no, la dirección en texto. `orders.delivery_location` y `businesses.location` ya existen; hoy `app-client` y `app-business` guardan (0,0), así que en la práctica sigue funcionando por texto. Para llenarlas: **GPS del usuario** con `expo-location` ("Usar mi ubicación" al crear el negocio o la dirección de entrega; requiere compilar un build nuevo) o **geocodificar** la dirección escrita.

**Migración `2800` (aplicada): límite de pedidos, aviso al repartidor y administración.**
- (Histórico, reemplazado por «Reparto y envío vigentes») **Límite de pedidos en curso:** `business_drivers.max_active_orders` (1–10) lo fija el dueño por repartidor en *Repartidor → Pedidos a la vez* (`app-business`); manda **mientras el repartidor está en turno** con ese negocio y la asignación automática (`pick_auto_driver`) descarta a quien ya lo alcanzó. `driver_availability.independent_max_orders` (1–5) lo fija el propio repartidor en Inicio y manda **como independiente** (`available_independents` y `accept_independent_order`); en turno con un negocio se ignora. Por defecto ambos valen 1 (igual que antes). La asignación **manual** del dueño no se limita. `update_business_driver` recibe el límite (`p_max_active_orders`).
- **Aviso al repartidor propio** (push `link_updated`, opción "Cambios de tu negocio" en Notificaciones): cuando el dueño lo pausa o reactiva, cambia o quita su horario o cambia su límite. La lista de negocios del repartidor ya se actualizaba por Realtime.
- **Administración, solo base de datos (sin interfaz):** funciones que solo ejecutan `postgres`/`service_role` desde el SQL Editor; ningún usuario de las apps puede llamarlas. `admin_set_user_status(user_id, 'active'|'suspended')`, `admin_pending_businesses()` y `admin_set_business_status(id, 'active'|'suspended'|'inactive')` (avisa al dueño, `business_status`). Sin registro de auditoría todavía.

**Mandados (migraciones `2900` y `3000`, aplicadas):** pedidos sin negocio que toma un repartidor **independiente**. Viven en `orders` con `kind = 'errand'` y `business_id` nulo, así que reutilizan ofertas, límite de pedidos, PIN, incidencias, calificaciones, estadísticas y corte semanal; `app-business` no los ve (RLS por negocio).
- **Campos:** tipo (`simple`, `with_wait`, `document`), descripción, dónde se hace (`pickup_*`), dónde se entrega, método de dinero y el dinero del mandado en `subtotal` (`delivery_cost` = tarifa, `total` = suma). El cliente los crea **solo** con `create_errand(...)` (valida mínimos y tope; el INSERT directo de un mandado está bloqueado por RLS) y los cancela con `cancel_errand` mientras nadie lo tome o el repartidor no haya salido ni recogido su dinero.
- **Tarifa con contraoferta:** el cliente propone una tarifa (≥ mínimo del tipo). El repartidor la **acepta** (`accept_independent_order`, la misma de siempre) o **contraoferta** (`driver_counteroffer`, vigente 10 min, una pendiente por repartidor; `driver_withdraw_counteroffer` la retira). El cliente responde con `client_respond_counteroffer(id, true|false)`; al aceptar, el mandado queda asignado con la nueva tarifa. Las pendientes vencen solas cuando el mandado se cierra.
- **Dinero adelantado:** `driver_advances` (el repartidor lo pone y el cliente le paga todo al recibir) o `driver_picks_up` (pasa primero por el dinero: `driver_collect_advance`; hasta entonces la base **no deja** salir a entregar, ni soltar el pedido (`driver_release_order` lo rechaza y app-driver oculta «Soltar pedido» en esos mandados, migración `9300`, L-71; después de recogerlo tampoco: se reporta como problema), ni que el cliente cancele). Al entregar el repartidor cobra el total, o solo la tarifa si ya recogió el adelanto.
- **Configuración del administrador** (`platform_settings`; la tabla guarda nombre, tipo y límites de cada ajuste, migración `13300`, y se cambia en app-admin → Más → Ajustes de la plataforma; los valores iniciales son propuestos, ajústalos): `errand_min_fee_simple` 25, `errand_min_fee_with_wait` 50, `errand_min_fee_document` 30, `errand_max_advance` **500** (tope de dinero que el repartidor adelanta o recoge), `errand_open_minutes` 30 (tiempo esperando repartidor; luego se cancela solo y se avisa al cliente) y `errand_max_open_per_client` 3.
- **Ofertas:** un mandado se ofrece a todo independiente en línea (también a quien se conecta después) y la oferta dura lo que el mandado esté abierto, no 90 s. La oferta muestra tipo, descripción, tarifa, dinero, método y distancia entre los dos puntos, **sin** direcciones ni datos del cliente (se ven al aceptar).
- **En `app-driver`:** tarjeta y detalle propios del mandado, "Aceptar mandado" y "Contraofertar tarifa" (con el mínimo del administrador y retirar propuesta), "Ya recogí el dinero", cobro correcto al entregar y notificación "Contraofertas rechazadas".
- **Prueba:** el flujo completo (mínimos, tope, oferta, contraoferta, aceptación, entrega y pago, bloqueos del dinero) se corrió en la base dentro de una transacción con rollback; falta probarlo en dispositivo.
- **`app-client`:** ya tiene formulario del mandado, contraofertas, cancelación, seguimiento y PIN. **Pendiente:** calificar al repartidor de un mandado (`order_reviews` exige negocio).

**Tipos de negocio y formas de entrega (migraciones `3200` y `3300`):** el negocio ya no es solo comida. `category` acepta `food`, `grocery`, `pharmacy`, `bakery`, `retail` (tiendas de objetos), `services` y `other`, y `businesses.fulfillment_modes` dice cómo atiende (se puede combinar):
- `delivery`: lo lleva un repartidor (flujo de siempre). `delivery_vehicles` (text[], migración `11200`) fija con qué tipos de vehículo acepta entregas (uno, varios o todos; vacío = todos, también los que el admin agregue después). Se copia al pedido (`orders.allowed_vehicles`) y solo se ofrece a repartidores con un vehículo activo de esos tipos (`driver_vehicle_ok(driver, min, allowed)`); los mandados siguen usando el mínimo `min_vehicle`.
- `pickup`: el cliente recoge en el negocio. Sin repartidor ni envío; la dirección del pedido es la del negocio. Flujo `pending → accepted → ready → delivered`: «Marcar listo» (avisa al cliente que ya puede pasar) y «Marcar entregado» (queda pagado). `ready` solo existe para pedidos de recoger (migración `21800`).
- `service`: cita agendada que atiende el propio dueño (no hay repartidor). El cliente elige `scheduled_for` y `service_place` (`at_business` o `at_client`, según `service_places` del negocio). La base valida que sea futura (máx. 60 días), dentro de `openingHours` y con cupo: cada franja dura `service_slot_minutes` y admite `service_capacity` citas a la vez (`service_slot_free(negocio, fecha)` sirve también a la app del cliente). El dueño tiene 12 h (o hasta la cita) para confirmar; luego se cancela sola. Estados: solicitada (`pending`) → confirmada (`accepted`) → realizada (`delivered`), o cancelada. El dueño puede mover una cita confirmada con `business_reschedule_service(pedido, fecha)` y el cliente recibe push. Los productos del catálogo son los servicios (nombre y precio).
- `orders.fulfillment` guarda lo elegido; en `pickup` y `service` el envío es 0, nunca se ofrecen a repartidores ni se autoasignan, y el dueño no puede asignarles repartidor. Pushes: nueva cita/pedido para recoger al dueño; cita o pedido confirmado y cancelado por el negocio al cliente.
- No hay todavía recordatorio automático de la cita (pendiente) ni calendario visual para el dueño: la lista "En curso" muestra la fecha de cada cita.
- Al reprogramar, la fecha se captura como DD/MM/AAAA y HH:MM en la hora del dispositivo del dueño.

**Agenda, apartado e inasistencia (migración `3400`):**
- **Selector de fechas:** `service_free_slots(negocio, día)` devuelve las horas libres de un día según el horario, la duración de la cita y el cupo. `app-business` lo usa en "Reprogramar cita" y `app-client` lo usará al agendar con los componentes compartidos `MonthCalendar` y `ServiceSlotPicker`.
- **Agenda (`app-business`):** pestaña propia, solo si algún negocio ofrece citas; "Pedidos" aparece aparte si además entrega o vende. Pestañas: Calendario (mes con puntos y lista del día), Próximos (rango de días ajustable de 1 a 60; incluye solicitudes por confirmar y citas cuya hora ya pasó), Historial, Cancelados, No aceptados (solicitudes vencidas) y No asistió.
- **Apartado:** el dueño fija `businesses.deposit_amount` (0 = sin apartado) en Información del negocio → Apartado y anticipos. Cada cita lo copia en `orders.deposit_amount` (el cliente no puede cambiarlo). Se paga por transferencia, aparte de la app, y el dueño lo confirma con `business_set_deposit_paid(pedido, true|false)` (el cliente recibe push). No bloquea confirmar la cita: el detalle muestra si está pendiente o recibido.
- **No asistió:** `business_mark_no_show(pedido)` solo funciona en una cita confirmada cuya hora ya llegó; queda `cancelled` con `no_show = true` y el apartado se conserva.
- **Datos bancarios:** `business_payment_info` (banco, titular, CLABE de 18 dígitos, indicaciones). Solo el dueño los edita; los ven el dueño y los clientes con un pedido en ese negocio (`useBusinessPaymentInfo` en shared, pensado para la pantalla del cliente).
- El apartado no se descuenta automáticamente del total: es un acuerdo entre negocio y cliente.

**Catálogo de servicios, duración y apartado con tiempo límite (migración `3500`):**
- **Productos y servicios:** `products.kind` (`product` o `service`), `price_type` (`fixed` o `estimated`: precio aproximado, el negocio fija el final al terminar) y `duration_minutes` (tiempo máximo de ejecución; obligatorio en servicios). En `app-business`, el formulario de producto pide tipo, tipo de precio y duración (los servicios solo si el negocio atiende con cita); la lista muestra "Precio aproximado" y los minutos.
- **Duración de la cita:** una cita dura la suma de sus servicios × cantidad (`orders.duration_minutes`). La agenda ya no usa una franja fija: solo se empalman citas que de verdad se traslapan y el cupo (`service_capacity`) se respeta. `service_slot_minutes` pasa a ser cada cuánto se ofrecen horarios. Los horarios libres (`service_free_slots(negocio, día, duración)`) ya descuentan la duración y exigen que la cita termine dentro del horario de atención.
- **Reservar:** las citas se crean con `book_service(negocio, [{product_id, quantity}], fecha, lugar, dirección, ubicación, notas)`; precio, duración y si el monto es aproximado salen de los productos, no del cliente. Insertar una cita directo en `orders` ya no está permitido.
- **Apartado con tiempo límite:** el dueño fija `businesses.deposit_hold_minutes` (15 a 2880, por defecto 60). Una cita con apartado sin pagar solo retiene el horario ese tiempo (nunca más allá de la hora de la cita): mientras vence no cuenta para la disponibilidad y `expire_unpaid_deposits` (cron cada minuto) la cancela (`cancelled_by = system`, motivo "No se recibió el apartado a tiempo"), avisa al cliente y al negocio, y el horario queda libre. Con el apartado confirmado ya no vence. Aparece en la pestaña "No aceptados" como "Apartado vencido".
- **Cerrar una cita:** `business_complete_service(pedido, monto_final)`; si el precio era aproximado el monto final es obligatorio y reemplaza al estimado. En `app-business` se pide en una hoja al tocar "Cita realizada". El cierre directo por UPDATE quedó solo para recoger en tienda.
- No hay aún recordatorio de pago antes de que venza el apartado (pendiente).

**Notificaciones push: todo listo, falta solo la configuración externa (migración `3600`):**
- **Ya programado:** las tres apps (`app-business`, `app-driver`, `app-client`) registran el token del usuario al iniciar sesión (y reintentan al volver a primer plano si se negó el permiso o aún no había Firebase), crean los canales de Android (`orders`, y `offers` con sonido propio en el repartidor) y abren la pantalla correcta al tocar un aviso (`openFromPush`: pedidos al detalle; invitaciones, cambios de negocio, repartidores y cortes a su pantalla). Cada tipo de aviso se puede apagar en Perfil → Notificaciones (hay lista para negocio, repartidor y cliente). El botón «Enviar notificación de prueba» se quitó de las apps (11-Dic-2026): la función `send_test_push()` sigue en la base pero ya nada la llama.
- **Tono de avisos (migración `20260101013200_push_tone`):** negocio y repartidor eligen en Perfil → «Tono de avisos» (3 opciones con vista previa) el sonido de sus avisos; se guarda por teléfono en `push_tokens.tone` (`set_push_tone`) y `send-push` usa ese canal/sonido; sin elegir, el de siempre. Clientes y admin no tienen esta opción. La vista previa (app-business y app-driver) reproduce el `.wav` directo con `expo-audio` (volumen multimedia), sin lanzar una notificación local; requiere build nativo nuevo. Los avisos reales de pedidos/ofertas siguen usando canales de notificación y volumen de notificaciones. No agregar el plugin de configuración de `expo-audio` (añadiría permiso de micrófono). (Código hecho; falta compilar y probar en dispositivo.)
- **Firebase:** cada `app.config.js` toma `google-services.json` de la variable de archivo `GOOGLE_SERVICES_JSON` (EAS Build) o del archivo junto al `app.json`; si no hay ninguno la app compila sin push. Basta colocarlo, sin tocar código. Un archivo por app, con estos paquetes de Android: `com.coco_app.business` y `com.coco_app.driver` (ya están en local, del proyecto Firebase `coco-app-87b2a`; para EAS Build súbelos como variable de archivo porque `.gitignore` los excluye) y `com.coco_app.client` (falta; registrarla en el mismo proyecto de Firebase). En Expo Go para Android no se crean canales ni token (`PUSH_SUPPORTED` en `usePushNotifications`), así que no hay errores en consola. `app-client` aún no tiene `projectId` de EAS (`eas init`).
- **Pasos para activarlo:** (1) colocar los `google-services.json` o cargarlos como variable de archivo en EAS; (2) subir a EAS la clave de cuenta de servicio de FCM v1 (`eas credentials` → Android → Google Service Account; es independiente del google-services.json y sin ella Expo responde `InvalidCredentials`); (3) desplegar la función del servidor: `npx supabase functions deploy send-push --no-verify-jwt` y definir su secreto `PUSH_FUNCTION_SECRET` con el mismo valor que `push_function_secret` en Vault (los dos ya existen en Vault); (4) generar una compilación de desarrollo nueva (`eas build --profile development`): las push remotas no funcionan en Expo Go; (5) abrir Notificaciones y tocar "Enviar notificación de prueba". Para iOS falta además subir la clave APNs a EAS.
- La función `send-push` registra en sus logs los errores de Expo (`InvalidCredentials`, `MismatchSenderId`), da vida corta (2 min) a las ofertas y acepta `EXPO_ACCESS_TOKEN` opcional.

**Comisión de la plataforma por citas (migración `3700`):** el ingreso de la plataforma en los servicios es una comisión sobre el apartado. El cliente transfiere el apartado directo al negocio y la plataforma cobra su parte al negocio por SPEI, igual que el resto del adeudo semanal.
- **Se configura desde admin** (app-admin → Más → Ajustes de la plataforma; `platform_settings` con nombre, tipo y límites, migración `13300`): `service_commission_fixed` (MXN por cita; si es mayor que 0 sustituye al porcentaje y nunca pasa del apartado; valor inicial 0), `service_commission_percent` (% del apartado; valor inicial **10**, propuesto por mí) y `service_min_deposit` (apartado mínimo para que un negocio reciba citas; 0 = sin mínimo).
- **Cuándo se devenga:** cuando la cita se **realiza** o el cliente **no asiste**, y el apartado estaba confirmado como recibido. Una cita cancelada (por el negocio, el cliente o por no pagar a tiempo) devuelve el apartado y no genera comisión; una cita realizada con el apartado sin confirmar tampoco. Se guarda en `orders.platform_fee` (el negocio no puede cambiarlo) y se suma a `businesses.weeklyDebt`.
- **Admin:** `admin_service_revenue(desde, hasta)` da por negocio las citas, apartados y comisión del periodo; `admin_register_business_payment(negocio, monto)` descuenta del adeudo lo que el negocio liquidó y guarda la fecha del pago.
- **Apartado mínimo:** con `service_min_deposit` mayor que 0, un negocio cuyo apartado esté por debajo no ofrece horarios ni acepta citas; la Agenda le muestra un aviso para configurarlo.
- **En `app-business`** (Información del negocio → Apartado y anticipos): ve la regla de comisión, un ejemplo con su apartado y su adeudo acumulado; el detalle de la cita muestra la comisión cobrada.
- Si un negocio pone apartado 0 (y no hay mínimo), la plataforma no gana nada de sus citas: conviene fijar `service_min_deposit`. Aún no hay cobro automático ni suspensión por adeudo de los negocios.

**Cancelaciones, citas sin confirmar y comisión mínima (migración `3800`):** todo se fija en `platform_settings` (app-admin → Más → Ajustes de la plataforma).
- `service_commission_min`: comisión mínima por cita con apartado (sin pasar del apartado). Aplica también a la base del cargo por cancelación.
- **Cancelación tardía:** cancelar una cita ya aceptada es gratis durante `service_cancel_grace_minutes` (60) después de aceptarla (`orders.accepted_at`, no editable por el usuario). Pasado ese tiempo, si cancela el negocio (o el cliente con apartado pagado) se cobra al negocio `service_cancel_fee_percent` % (50) de la comisión esperada, en `orders.platform_fee` y `weeklyDebt`. No cobra: citas nunca aceptadas, cancelaciones del sistema por apartado no pagado, ni inasistencias (esas ya cobran la comisión completa).
- **Suspensión:** si un negocio deja vencer `service_unconfirmed_limit` (3; 0 = nunca) citas sin confirmar en `service_unconfirmed_days` (30) días, pasa a `suspended` (cerrado) automáticamente. `admin_reinstate_business(negocio)` lo reactiva y reinicia el conteo (`service_strikes_from`).
- La política se muestra al negocio en Apartado y anticipos. Supuesto mío: el cargo por cancelación se cobra al negocio (que es quien nos paga); falta definir qué pasa con el apartado del cliente cuando cancela.

**Cancelación del cliente, devolución del apartado y reportes (migración `3900`):**
- **Anticipación:** el negocio fija `deposit_refund_days` (0–30, por defecto 1; Información del negocio → Apartado y anticipos) y el administrador `service_refund_max_days` (2): el cliente siempre recupera su apartado si cancela con esa anticipación, así que se aplica **el menor** de los dos. El cliente cancela con `client_cancel_service(orden, motivo)`, que devuelve `pending` (se le devolverá), `forfeited` (lo pierde) o `none` (no había apartado pagado).
- **Pierde el apartado** (`deposit_refund = 'forfeited'`): el negocio lo conserva y la plataforma cobra su comisión completa. **Con anticipación** o si **cancela el negocio** con apartado pagado: queda `pending`; el negocio transfiere y sube el comprobante con `business_confirm_refund` (la tarjeta "Devolución del apartado" en el detalle de la cita; la foto va al bucket `coco-media`, `merchants/<negocio>/refunds/<pedido>`) y pasa a `refunded`; el cliente recibe aviso. El negocio no puede marcar el reembolso a mano (lo protege `orders_guard_update`).
- **Reportes:** si el reembolso no llega o el negocio no quiere devolver, el cliente reporta con `client_report_service(orden, motivo)` (motivo mínimo 10 caracteres): permitido con reembolso `pending` pasadas `service_refund_report_hours` (48) horas de la cancelación (`deposit_refund_due_at`) o con reembolso ya marcado `refunded` (no le llegó). Un solo reporte abierto por cita.
- **Administrador:** `select * from admin_open_service_reports()` y `select admin_resolve_service_report('<id>', true|false, 'nota', sanción_MXN, suspender)`: si procede puede cargar una sanción al adeudo del negocio y/o suspenderlo (reactivar con `admin_reinstate_business`); si se desestima no se sanciona. El dinero devuelto, si procede, se gestiona fuera de la plataforma.
- **Avisos nuevos:** al negocio `strike_warning` (cada cita vencida sin confirmar, "van X de N"; al llegar al límite, aviso de suspensión), `refund_pending`, `service_report`; al cliente `refund_done` y `report_resolved`. Reactivar un negocio también le avisa. Todos con interruptor en Notificaciones.
- **Pendiente:** `app-client` (cancelar cita, ver si recupera el apartado, reportar) usa los hooks `cancelService` y `reportService` de `useOrders`; falta recoger la cuenta del cliente para el reembolso (hoy el negocio se la pide por teléfono) y que el cliente suba evidencia en su reporte.

**Giros, grupos y vehículos administrables desde la base (migración `4100`):** lo anterior de `4000` ya no está fijo en el código.
- **Tablas** (se editan en el SQL Editor; las apps las leen con `useCatalogs` y usan `shared/constants` solo como respaldo mientras cargan): `business_category_groups` (grupos y su orden), `business_categories` (giro, grupo, orden, `default_fulfillment_modes` y `default_service_places` sugeridos, `active`) y `vehicle_types` (`label`, `description`, `icon` de Ionicons, `rank` = capacidad, `requires_plate`, `allows_freight`, `active`). Se cachean 5 min en la app.
- **Ejemplos:** `insert into business_categories (id,label,group_id,position,default_fulfillment_modes) values ('optics','Óptica','shops',70,'{delivery,pickup}');` · `update business_categories set group_id='services_appointments' where id='pets';` · `update business_categories set active=false where id='florist';` · `insert into vehicle_types (id,label,description,icon,rank,allows_freight) values ('tricycle','Motocarro','Cargas pequeñas','car-outline',3,false);`
- **Reglas:** `negocio.category`, `driver_vehicles.type`, `orders.min_vehicle` son llaves foráneas a esas tablas (reemplazan los CHECK fijos), así que un giro o tipo en uso **no se borra**: se oculta con `active = false` (deja de ofrecerse, lo ya registrado se conserva). `vehicle_rank()` sale de `vehicle_types.rank`; un vehículo de rank mayor puede hacer lo que pide uno menor. La placa se exige según `requires_plate`. El vehículo mínimo de un flete es el de menor rank con `allows_freight` activo (sin ninguno, los fletes se desactivan).
- No se hizo una pantalla de administración: se gestiona por SQL, igual que el resto de ajustes. Lo que sigue fijo en código: los tipos de mandado (`simple`, `with_wait`, `document`, `freight`) y los modos de atención (`delivery`, `pickup`, `service`).

**Registro de negocios y vehículos (migración `4000`):**
- **Negocio:** el formulario de creación (`BusinessSetupScreen`) agrupa 17 giros: *Comida y bebida* (restaurante, cafetería y postres, panadería), *Tiendas y productos* (abarrotes, farmacia, tienda, ferretería, mascotas, florería), *Servicios con cita* (belleza y barbería, salud, reparaciones y oficios a domicilio, taller y lavado de autos, asesoría profesional, clases, otros servicios) y *Otro*. Al elegir el giro se sugieren sus modos de atención (envío / recoger / cita) y dónde atiende (los oficios van al domicilio del cliente); el dueño puede cambiarlo. La lista vive en `shared/constants` (`BUSINESS_CATEGORY_LABELS`, `BUSINESS_CATEGORY_GROUPS`, `DEFAULT_*`) y en el check `businesses_category_check`; para agregar un giro hay que tocar ambos.
- **Repartidor:** al entrar por primera vez, `app-driver` muestra "¿Con qué vehículo trabaja?" (bicicleta, moto, auto, camioneta, van o camión, con lo que permite cada uno; marca, modelo, color y placa salvo en bicicleta). Se puede omitir ("Lo haré después") y registrar luego en Perfil → Mis vehículos, que usa el mismo formulario (`VehicleFormFields`). Sin vehículo registrado solo recibe pedidos que no exigen uno mínimo.

**Vehículos del repartidor (migración `3100`):** `driver_vehicles` (bicicleta, moto, auto, camioneta, van, camión; marca, modelo, color y placa, obligatoria salvo en bicicleta). Un repartidor puede registrar hasta `driver_max_vehicles` (5) y, desde la migración `10400` (11-Dic-2026), puede tener **varios activos a la vez** (interruptor por vehículo en Mis vehículos; **siempre al menos uno activo**, la base lo exige); el primero queda activo solo. Se le ofrece un pedido si cualquiera de sus activos cumple el mínimo (`driver_vehicle_ok` usa el de mayor rango) y al asignarse se guarda el activo más pequeño que lo cumpla (`orders_set_vehicle`). `driver_save_vehicle`, `driver_set_vehicle_active` y `driver_delete_vehicle` son las vías (`driver_set_active_vehicle`, exclusiva, queda sin uso); no se cambia el tipo de un vehículo activo con pedidos asignados o en camino. Los tipos van de menor a mayor (`vehicle_rank`): un vehículo mayor cubre a uno menor.
- `orders.min_vehicle` es el vehículo mínimo del pedido (NULL = cualquiera, también sin vehículo registrado). Un mandado de tipo **`freight`** (flete, mínimo `errand_min_fee_freight` $150) exige al menos camioneta; `create_errand` acepta `p_min_vehicle` para cualquier mandado. Las ofertas, aceptar, contraofertar y aceptar la contraoferta, y la asignación automática de repartidores propios respetan el requisito. Al asignarse un pedido se guarda `orders.vehicle_id` (el vehículo en uso); el cliente y el negocio del pedido pueden ver ese vehículo.
- Al cambiar de vehículo se le abren las ofertas que ahora sí puede tomar. En `app-driver`: Perfil → Mis vehículos, y la oferta muestra "Requiere camioneta o mayor".
- Borrar la cuenta borra también sus vehículos.

**Pruebas:** mínimos, cupo, fechas pasadas, modos no ofrecidos, reprogramación, cierre de citas y recogidas, vehículos (uno en uso, placa, flete con bici vs. van, cambio con pedido en curso) se probaron en la base dentro de una transacción con rollback. Falta probar en dispositivo.
**Pendiente en `app-client`:** elegir entrega / recoger / cita al pedir, selector de fecha y horas libres (usar `ServiceSlotPicker` con la duración de los servicios elegidos y reservar con `book_service`), mostrar apartado y datos bancarios, ver el vehículo del repartidor, y crear fletes.

### Pendiente en `app-driver`

- **Probar todo en dispositivo** (ver el estado de arriba): En línea, ofertas con dos repartidores a la vez, asignación de un propio, entrega completa, invitación (generar código → canjear → aceptar), recuperar contraseña (requiere la plantilla con `{{ .Token }}`), push al repartidor.
- Registrar la app en Firebase y EAS (el nombre, íconos y splash ya son los de la marca: coco con casco sobre azul `#0A4A7A`). Compilar un build nuevo: se agregaron `expo-location` y `@react-native-community/netinfo`.
- **Google Sign-In** (pendiente por decisión).
- Interfaz del panel de administración (hoy solo funciones SQL), cobro real de fees y suspensión automática por deuda; seguimiento GPS en vivo y chat dentro de la app.
- `app-client`: mostrar el PIN (`my_order_pin`) y calificar (`rate_order`). Hecho; el PIN ya se exige (migración 5500).
- Llenar `businesses.location` y `orders.delivery_location` con el GPS del usuario o geocodificación (ver arriba).
- **Sonido de ofertas:** hecho en código (`assets/sounds/offer.wav`, canal Android `offers`, `send-push` lo usa cuando `data.type = order_offer`). Falta **desplegar** `send-push` (`npx supabase functions deploy send-push --no-verify-jwt`) y compilar un build nuevo (el sonido se empaqueta con el plugin de `expo-notifications`). Sin el build nuevo el aviso cae al canal normal.
- Perfil: foto y edición de datos usan el mismo formulario que negocios; falta confirmar la subida de imagen en el celular.

### Catálogo: extras (migración `1400` y `1500`)

- **Agotado por hoy:** `products.sold_out_until`; la base lo fija a la medianoche del negocio (`set_product_sold_out`) y el producto vuelve solo. Se activa desde el menú del producto. `is_available` sigue siendo la pausa manual.
- **Horario por sección:** `sections.schedule` (mismo formato `WeeklySchedule` que el de repartidores; se lee con la zona del negocio). `null` = siempre visible. **Pendiente en `app-client`:** ocultar la sección fuera de horario (`is_on_shift(schedule, timezone)`).
- **Por producto:** `max_per_order`, `tags` (más vendido, nuevo, picante, vegetariano, vegano, sin gluten, nueces, lácteos), `compare_at_price` (precio anterior, tachado) y `calories`.
- **Nota del cliente:** `order_items.note` (máx. 200); se muestra en el detalle del pedido. **Pendiente en `app-client`:** capturarla.
- **Duplicar:** producto (con sus secciones y modificadores) y grupo de modificadores (con sus opciones), vía RPC.
- **Reglas en la base:** un trigger en `order_items` rechaza productos pausados, agotados por hoy o por encima de `max_per_order`.
- Ya existían: buscar productos y subir/bajar posición (menú contextual).

### Horario automático y limpieza (migración `1600`)

- **Abrir y cerrar solo:** `businesses."autoSchedule"` (interruptor en Horarios de atención). Un cron cada minuto (`apply_opening_schedule`) cambia `isOpen` **solo cuando el horario cambia** (abre o cierra), con la zona horaria del negocio; así abrir o cerrar a mano se respeta hasta el siguiente cambio. Al activar el modo o editar horario/zona, un trigger alinea el estado al instante. Cruza la medianoche si la salida es menor que la entrada.
- **Eliminada** la columna `businesses."ownDriverIds"`: los repartidores propios viven en `business_drivers` (los seeds de pruebas ya la usan).

### Límite de intentos al canjear códigos (migración `1700`)

- Máximo **5 intentos fallidos en 15 minutos** por usuario al canjear un código de repartidor (`invite_driver_by_code`); pasado el límite se bloquea (incluso con un código válido) hasta que los intentos salgan de la ventana. Un canje exitoso borra los intentos.
- Un código inexistente o vencido **devuelve `null`** en vez de lanzar error: una excepción revertiría el registro del intento. El cliente lo traduce a "Código inválido o vencido". Tabla `code_redeem_attempts` (sin políticas; solo escribe la función; se purga a 1 día).
- El atajo `invite_existing_driver` no usa código y no se limita.


### Perfil, cuenta y estado del negocio (migraciones `1800` a `2100`)

- **Tiempo de preparación** (`prepTimeMinutes`, 5–180) y **pedido mínimo** (`minOrder`) por negocio. El trigger `orders_check_business` rechaza pedidos bajo el mínimo o a negocios `suspended`/`inactive`. El tiempo de preparación aún no lo muestra `app-client`.
- **Estados del negocio:** `pending_approval`, `active`, `suspended`, `inactive`. El dueño desactiva/reactiva con `set_business_active` (rechaza con pedidos en curso; guarda `deactivatedFrom`). Un negocio `inactive`/`suspended` queda cerrado y no puede abrir (ni a mano ni por horario automático).
- **Campos protegidos:** el dueño ya no puede cambiar `status`, `plan`, `platformFee`, `weeklyDebt`, fechas de pago, `rating`, `totalOrders` ni `ownerId` con un UPDATE (trigger `businesses_guard`; al crear se fuerzan `pending_approval`/`free`). Tampoco puede borrar el negocio directo (`businesses_guard_delete`). Las funciones internas activan `coco.business_admin`.
- **Eliminar cuenta:** `delete_my_account()`. Se rechaza con pedidos en curso (como dueño, cliente o repartidor) o adeudo. Sin historial borra todo; con historial **anonimiza** (nombre, teléfono, correo y foto; acceso bloqueado) y conserva los pedidos; los negocios con pedidos quedan desactivados y sin teléfono ni imágenes, y los demás se borran. `coco.business_admin` también permite a funciones internas cambiar `users.status`.
- **Pantalla Eliminar cuenta** (migración `2200`, `account_deletion_summary()`): explica qué se elimina y qué se conserva (con conteos), muestra por adelantado lo que bloquea la baja (pedidos en curso, adeudo) y pide la contraseña para confirmar (se reautentica con `signInWithPassword`).
- **Cuentas de Google y contraseña** (10-Dic, sin migración): una cuenta tiene contraseña de Coco solo si tiene la identidad `email` (`useHasPassword` / `accountHasPassword` en `shared/hooks`); una que entró por correo Y por Google sí la tiene. Sin ella (solo Google): no se muestra «Cambiar contraseña» (pestaña Seguridad de Ver y editar en client/business/driver; Más en admin) y `ChangePasswordScreen` solo avisa; Eliminar cuenta se confirma escribiendo **ELIMINAR** (`deleteAccount(null)`, sin `confirmPassword`). Al cambiar la contraseña con éxito se cierran las sesiones de los **otros** dispositivos (`signOut({ scope: "others" })`; la de este teléfono sigue; si falla, la contraseña ya cambió y solo se registra). El arranque de sesión (`useSessionBootstrap`) no recarga la cuenta en eventos de la MISMA cuenta ya cargada (re-confirmar contraseña, renovar token): esa recarga corría tras el borrado y mostraba «no pertenece a la app» (L-68). Casos S14-HP3/HP4/COR1/COR2/CON1 son manuales del dueño (R72).
- **Sesión:** `useSessionBootstrap` ahora activa/detiene `auth.startAutoRefresh` según `AppState`; antes el token vencía en segundo plano (`PGRST303 JWT expired`).
- **Reloj del teléfono desfasado (L-49):** `fetchWithTimeout` quita `expires_at` de las respuestas de sesión de Auth para que supabase-js calcule el vencimiento con el reloj del teléfono (`ahora + expires_in`). Con el reloj adelantado más de 1 h, cada token renovado "nacía vencido", supabase-js lo renovaba sin parar y Auth revocaba la sesión por reuso del refresh token (la app volvía al login).
- **Notificaciones:** `users.notification_prefs` (claves = `data.type`: `new_order`, `order_reminder`, `order_expired`, `order_cancelled`); `send_push` las respeta. Los avisos sin clave siempre se envían.
- **app-business:** logo y portada (editar negocio), validación de teléfono a 10 dígitos, badge de estado real en el perfil, pantallas Legal (términos y privacidad, textos base por revisar con un abogado), Notificaciones, Cambiar contraseña (pide la actual) y recuperar contraseña por código, correo visible y "Eliminar mi cuenta" en Mi Perfil, quitar logo/portada, "Ayuda y Soporte" por WhatsApp, versión leída de la app.

### app-admin: panel de administración (07-Dic-2026)

App móvil para el administrador (paquete `com.mannlex21.coco_app.admin`, grafito `adminBg`, misma línea Sol 5). **Sin registro**: la cuenta admin se crea en Authentication y luego, en el SQL Editor, `update public.users set role = 'admin' where email = '…';` (el rol no se puede cambiar desde las apps).

- **Backend (migración `4400`, hay que aplicarla con `npx supabase db push --remote`):** `is_admin()`, envoltorios `app_admin_*` que revalidan `is_admin()` en cada llamada (dashboard, negocios y detalle, usuarios, reportes, pedidos, ingresos, ajustes, catálogos) y bitácora `admin_audit_log`. Las funciones `admin_*` originales siguen cerradas al público; no se tocó el RLS de ninguna tabla.
- **Pantallas:** Resumen (cifras y pendientes), Negocios (búsqueda, filtros, detalle con aprobar/suspender/reactivar/desactivar y registrar pago), **Pendientes** (aprobar negocios, revisar comprobantes de cortes con foto, resolver reportes de citas con sanción/suspensión), Usuarios (suspender/reactivar), Más → Pedidos (consulta), Ingresos (hoy/semana/mes), Ajustes de la plataforma (`platform_settings`, con nombre, tipo y límites en la tabla; migración `13300`), Catálogos (giros, grupos y vehículos), Registro de actividad, cambiar contraseña, modo oscuro.
- **Pendiente:** push al admin (negocio nuevo, corte, reporte), cancelar/reasignar pedidos desde la app, gestión de administradores desde la app.


### Modelo de envío y cobro (migración `4500`, hay que aplicarla con `npx supabase db push --remote`)
Todo cobro ocurre **fuera de la app** (efectivo o SPEI que el admin registra a mano). No hay pagos electrónicos ni porcentajes por ahora (los % existen en ajustes y valen 0).
- **Repartidores:** nunca pagan a Coco. El independiente se queda con su tarifa de envío, que toma del efectivo que cobra al cliente (también si el envío es gratis para el cliente: entonces entrega al negocio `total - su parte`). Se eliminó el cobro de $2 por entrega (`driver_settlements`, `driver_weekly_summary`, `submit_settlement`, `driver_fee_per_delivery`, pantalla «Corte semanal», revisión de cortes del admin y el aviso `settlement_reviewed`).
- **Rendición del efectivo (migraciones `11500`/`11600`)**: con repartidor independiente y pago en efectivo, el pedido termina con el cliente al entregar (sigue `delivered`), pero el repartidor aún debe llevarle al negocio `total - driver_fee`. Eso NO es un estado del pedido: se lleva con `orders.cash_handed_at` (el repartidor marcó «Ya entregué el efectivo», `driver_hand_cash(uuid[])`, varios pedidos de un mismo negocio a la vez) y `orders.cash_confirmed_at` (el negocio confirmó «Recibí el efectivo», `business_confirm_cash(uuid[])`, permiso `orders_advance`; sirve aunque el repartidor no lo haya marcado). Solo aplica a pedidos de negocio a domicilio, con independiente, cobrados y con monto > 0 (propios, mandados y recoger en tienda no). Un trigger (`orders_cash_guard`) impide cambiar estas marcas por UPDATE directo. Lo entregado antes de la migración queda como ya rendido. Interfaz (`shared/components/CashDueCard`): una fila neutra «Efectivo por entregar» (app-driver) / «Efectivo por recibir» (app-business) con el total y el conteo de pedidos, tarjeta en Inicio y encabezado de Pedidos → Historial; al tocarla abre una hoja con el detalle por negocio (o por repartidor) y por pedido, con selección: el repartidor entrega a un negocio a la vez (elegir en otro reemplaza la selección) y solo lo no marcado; el negocio puede confirmar todo lo que no esté en revisión. Además, aviso y botón en el detalle del pedido y el pie de la tarjeta («Entregar $X» / «Esperando confirmación» / «En revisión»). Push: al marcar → negocio (`cash_handed`, interruptor «Efectivo por confirmar»); al confirmar → repartidor (`cash_confirmed`, «Efectivo confirmado»).
- **Reporte de problema de dinero**: ambos lados pueden reportar «El monto no coincide», «No se entregó / no se recibió el efectivo» u «Otro problema» (`report_cash_problem`, tabla `cash_reports`, un solo reporte abierto por pedido). El reporte **no cierra ni cambia el pedido**: deja la rendición «en revisión» (`orders.cash_report_open_at`) y mientras tanto nadie puede marcar ni confirmar ese efectivo. El admin lo resuelve en app-admin → Pendientes → *Efectivo* (`app_admin_cash_reports` / `app_admin_resolve_cash_report`): «el efectivo sí se entregó» cierra la cuenta; «no procede» la reabre. Con nota obligatoria, queda en `admin_log` y se avisa a repartidor y negocio (`cash_report` al reportar a la otra parte, `cash_report_resolved`; ambos siempre activos). Pendiente: si el negocio le debe al repartidor (efectivo < tarifa) no entra en esta rendición; sanciones al repartidor o negocio se hacen aparte (suspender usuario / ajuste de saldo).
- **Eliminación de cuenta desde la web (migración `11800`)**: Play exige una URL pública para pedirla. `coco-web` (`/eliminar-cuenta`) guarda la solicitud en `account_deletion_requests` (`email`, `app`, `reason`, `status` pending/done/rejected); la clave `anon` solo puede insertar y no leer. Se atiende a mano: confirmar por correo que es el titular y borrar la cuenta. Aplicar con `npx supabase db push --remote`.
- **Notas, huella y estadísticas del repartidor (migraciones `11300`, `11400`, `11700`)**: el negocio activa «Instrucciones especiales» por producto (`products.allow_note`, apagado por defecto: sin extras ni nota el producto se agrega directo con el «+»); el cliente puede dejar una nota para el repartidor en envíos a domicilio (`orders.driver_notes`, máx. 300 caracteres, visible al aceptar). «Tus entregas» (`driver_stats`) ahora suma lo que realmente se queda el independiente (`driver_fee`, con extra y contraoferta; en mandados la tarifa acordada) en vez de lo que paga el cliente. Acceso con huella en las cuatro apps: el interruptor del perfil guarda la cuenta (correo, nombre y token de renovación en el almacén seguro, sin contraseña) y, tras cerrar sesión, el acceso ofrece «Entrar como …» con solo la huella; app-admin además se tapa al abrirla y al volver de segundo plano tras 60 s.
- (Histórico, reemplazado por «Reparto y envío vigentes») **Quién reparte (`businesses.delivery_mode`):** `own` (sus repartidores; el cliente paga el `deliveryCost` del negocio y el sueldo es del negocio), `independent` o `both` (el cliente paga la tarifa del admin: `delivery_base_fee` + `delivery_fee_per_km` × km sobre `delivery_included_km`; la distancia ya está preparada y vale 0 por defecto). En `both`, si lo lleva un repartidor propio ese dinero es del negocio. El modo lo elige el **dueño** (Información del negocio → «Reparte con»); no es dato protegido de `businesses_guard`. `orders_mode_guard` impide asignar quien el modo no permite (si el UPDATE no trae `driver_type` lo deduce del repartidor real: vínculo activo en `business_drivers` o el dueño = propio; si no, independiente; 9200) y `offer_to_independents` no ofrece pedidos de negocios `own`. En `own`, un municipio de entrega que el negocio no atiende no tiene envío («Envío no disponible a tu municipio por ahora», 9200).
- **Precio en la base:** `delivery_pricing()` (interna) y `delivery_quote()` (la app la consulta al confirmar). El trigger `orders_price` fija `delivery_cost`, `driver_fee`, `free_shipping`, `shipping_sponsor` y `total` al crear el pedido; el cliente ya no manda esos montos.
- **Cuota del negocio a Coco** por uso de la plataforma, al entregar o al recoger en tienda (`orders_settle_delivered`): según `business_fee` (porcentaje con máximo, o monto fijo si `fee_order_fixed` > 0) menos los gratis del mes (`fee_free_uses`, migración `17000`); ver sección 5. Se guarda en `orders.platform_fee`. Las citas usan la misma regla. `businesses_normalize_auto_assign` apaga la asignación automática que el modo de reparto no permite.
- **Envío gratis:** el negocio fija `free_shipping_min` (null = no ofrece, 0 = siempre). Lo paga el negocio (absorbe) o Coco (`businesses.free_shipping_sponsor`, solo lo cambia el admin; ajustes `coco_sponsor_enabled` y `coco_sponsor_weekly_cap`). Si patrocina Coco y lo llevó un independiente, se abona `orders.shipping_credit` al saldo del negocio, que se descuenta en su corte.
- **Saldo:** `businesses."weeklyDebt"` (+ debe, − a favor) y su bitácora `business_ledger` (RLS: el dueño la ve). Todo cambio queda registrado por el trigger `businesses_ledger_log`; `ledger_add` es el camino con motivo. El admin registra pagos, cargos y abonos manuales (`app_admin_*`).

### Envío gratis y pedidos chicos (migración `7500`)
**Regla vigente (opción A, `delivery_free_requires_fee_cover = 1`):** con repartidor independiente el envío solo es gratis si el subtotal alcanza la tarifa del repartidor (`driver_fee`). Si el subtotal es menor, el cliente paga el envío normal aunque el negocio ofrezca "envío gratis" (incluido el mínimo 0). Así el repartidor siempre cobra en efectivo al menos su tarifa y "entregas al negocio" = efectivo − su parte nunca es negativo. Con repartidor propio no aplica (el sueldo lo paga el negocio). Está en `delivery_pricing()`; las apps anuncian el mínimo real (`effectiveFreeShippingMin` en `shared`: nunca menos que la tarifa).

**Opción B (preparada, apagada):** poner `delivery_free_requires_fee_cover = 0` (Ajustes del admin) permite el envío gratis aunque el subtotal no cubra la tarifa. Entonces el repartidor se queda con todo el efectivo y **el negocio le debe la diferencia** (`driver_fee − total`). Ya está listo:
- La base calcula el pedido igual (`orders.driver_fee`, `total`, `free_shipping`); no hace falta cambiar columnas.
- app-driver muestra "Entregas al negocio $0.00" y "El negocio te debe $X" (`cashToBusiness` / `businessOwesDriver` en `app-driver/src/utils/orderUi.ts`), sin importes negativos.
- **Falta (no activar sin esto):** que esa deuda se pague de verdad. Hoy todo cobro es en efectivo fuera de la app y no existe un cobro negocio → repartidor. Al llegar los cobros con tarjeta/depósito: (1) un asiento por pedido en `business_ledger` (tipo nuevo, p. ej. `driver_shortfall`, cargo al negocio) al entregar, en `orders_settle_delivered`; (2) un abono al repartidor desde ese saldo (liquidación semanal o inmediata con el depósito del cliente); (3) mostrar el adeudo en el corte del negocio y en las ganancias del repartidor.

### Zona horaria del negocio (migración `7500`)
`businesses.timezone` sale del **estado del domicilio** (`address_parts.state`) al crear el negocio o al cambiar de estado (`timezone_for_state`): Sinaloa, Nayarit y Baja California Sur → `America/Mazatlan`; Sonora → `America/Hermosillo`; Baja California → `America/Tijuana`; Quintana Roo → `America/Cancun`; el resto → `America/Mexico_City`. Si el dueño la cambia en Horarios se respeta mientras no cambie de estado. El tope semanal del patrocinio de Coco corta en lunes 00:00 de esa zona.

### Repartidores propios y pedidos en curso (migración `7500`)
- Un repartidor **no puede salir** del negocio con un pedido asignado o en camino (trigger `business_drivers_guard_delete`): lo suelta con "Soltar pedido" o pide al negocio que lo reasigne.
- Si **el dueño lo quita**: sus pedidos asignados vuelven a `accepted` sin repartidor (el dueño los reasigna o los manda a independientes); con un pedido **en camino** no se puede quitar hasta que lo entregue.
- El dueño no puede asignar un pedido a un repartidor en pausa ni a uno **fuera de su horario** con el negocio (`orders_guard_update`, migración `9300`, L-69; el dueño que se lo queda él mismo con «Lo entrego yo» está exento); la lista de repartidores marca "Fuera de su horario: no se le puede asignar" y no deja elegirlo.

### Mensajes de error (apps)
Ningún diálogo muestra texto interno: `DialogProvider.showDialog` pasa el mensaje por `friendlyMessage` (`shared/utils/friendlyError.ts`): fallos de red → "Sin conexión. Revisa tu internet e inténtalo de nuevo."; texto técnico (JS, códigos de Postgres/PostgREST, el host del backend) → "Ocurrió un error inesperado…"; los mensajes en español que lanzan nuestras funciones SQL pasan igual.

### Citas: otro horario, "Ya deposité" e intervalo (migración `7600`)
- **Proponer otro horario:** si el negocio no puede atender a la hora de una cita (p. ej. la agendó por fuera de la app), usa «Proponer otro horario al cliente» (`business_propose_reschedule`, con el mismo selector de horarios libres). La cita **no cambia de hora**: queda con `proposed_for` y `proposal_expires_at` (ajuste `service_proposal_hours`, 24 h, nunca después de la hora original). El cliente ve «El negocio propone otro horario» con **Aceptar** (`client_respond_reschedule`: la cita pasa a la nueva hora) o **Rechazar** (se cancela y, si ya depositó, el negocio devuelve el apartado completo). Si no responde, `expire_reschedule_proposals` (cron cada minuto) la cancela igual (`cancelled_by = system`, motivo «El cliente no confirmó el nuevo horario»). Mientras haya propuesta el negocio no puede confirmar la cita y esa cita no cuenta para la suspensión por citas sin confirmar.
- **«Ya deposité»:** el cliente avisa que transfirió el apartado (`client_report_deposit` → `orders.deposit_reported_at`; no es un estado nuevo del pedido, solo una marca). El negocio recibe el aviso y lo confirma con «Confirmar apartado recibido»; `expire_unpaid_deposits` no libera una cita con aviso. Si la cita se cancela con el apartado avisado o pagado, la devolución queda pendiente para el negocio (con comprobante) y el cliente puede reportar si no llega.
- **Devolución por cancelación del sistema:** `orders_service_commission` ahora también deja la devolución pendiente cuando la cancela el sistema (propuesta sin respuesta o rechazada) y hay apartado pagado o avisado; sin comisión.
- **Intervalo entre citas:** `businesses.service_slot_minutes` se elige con 15/30/45/60/90/120 min y marca cada cuánto empiezan los horarios que ve el cliente (cada servicio dura lo de su ficha).  La base solo acepta esos seis valores (migración `7700`).
- **Tiempo máximo de red y reintentar (R41):** el cliente de Supabase de las 4 apps usa `shared/infrastructure/supabase/fetchWithTimeout.ts`: 20 s por petición (60 s en Storage). Al agotarse falla como error de red y la pantalla ofrece "Reintentar" (`EmptyState` con `onRetry`, detalle e información del negocio).
- **Pedidos idempotentes (R44):** `orders.request_id` (único por cliente) lo genera la app una vez por intento (`shared/utils/uuid.ts`) y lo reenvía si el fallo fue de red; `book_service` y `create_errand` aceptan `p_request_id` opcional y devuelven el pedido existente; el insert directo de pedidos de envío/recoger se recupera ante `23505`. Los flujos clave (confirmar pedido/cita, pedir mandado, registrar negocio) muestran `CocoLoader overlay` (mínimo 1.6 s, `shared/utils/minimumTime.ts`).
- **Comprobantes privados (migración `8600`):** comprobante de depósito del cliente (`customers/<cliente>/deposits/<pedido>/…`), comprobante de devolución del negocio (`merchants/<negocio>/refunds/<pedido>/…`) y capturas de inasistencia (`merchants/<negocio>/reports/<pedido>/…`) van al bucket **privado** `coco-private`, nunca a `coco-media`. Se suben con `StorageRepository.uploadPrivateImage` (devuelve la RUTA) y la columna guarda esa ruta; para mostrar se usa `usePrivateMediaUrl` (`shared/hooks/supabase`), que firma una URL de 5 min y deja pasar tal cual las URLs públicas antiguas (filas previas, sin migrar archivos). Escribir: `can_write_media` y solo esas tres carpetas. Leer (`can_read_private_media`): admin, quien subió, y las partes del pedido de la carpeta: depósito y devolución → cliente y equipo del negocio; inasistencia → solo equipo del negocio. `client_report_deposit`, `business_confirm_refund` y `business_report_client` solo aceptan la ruta privada de ese mismo pedido. Logos, portadas, productos, avatares y vehículos siguen en `coco-media` público.
- **Validación de imágenes (R74, 10-Dic, sin migración):** toda subida pasa por `StorageRepository`, que antes de subir revisa el tipo REAL del archivo (por sus primeros bytes) y el tamaño contra las reglas de `shared/infrastructure/supabase/imageRules.ts`, copia de `storage.buckets` (`coco-media`: 2 MB, JPG/PNG/WebP; `coco-private`: 10 MB, además HEIC/HEIF; si se cambia un bucket hay que cambiar las dos cosas). Los avisos son en español («La imagen pesa X MB; el máximo es Y MB.», «Solo se aceptan imágenes JPG, PNG o WebP.») y los rechazos crudos del servidor (413/415) se traducen a los mismos; cualquier otro fallo queda en «No se pudo subir la imagen. Inténtalo de nuevo.». Los llamadores no guardan la fila si la imagen no subió (producto, avatar, comprobantes) ni muestran «guardado»: el formulario se conserva para reintentar. Información del negocio valida logo y portada con `checkImage` antes de guardar los datos; si la subida falla después, avisa, se queda en la pantalla y el reintento actualiza el negocio ya creado (no crea otro). `updateProfile` solo sube el avatar si es una imagen local (no vuelve a subir la URL remota al guardar solo el nombre). Sin dependencias nuevas ni compresión. Prueba unitaria: `app-driver/src/utils/__tests__/imageRules.test.ts` (el jest de app-driver mapea `@coco/shared`).
- **Aviso sin conexión (L-48):** `shared/components/ConnectivityBanner` (NetInfo, recibe `message`) se muestra arriba de las pestañas en app-driver y app-client; en client avisa "lo que ves puede no estar actualizado". Se importa por ruta directa, no desde `components/index`, porque solo driver y client enlazan el módulo nativo `@react-native-community/netinfo`.
- **Sesión sin red (R46):** `useSessionBootstrap` marca `sessionLoadFailed` si no puede cargar la cuenta y devuelve `retrySession`; cada `App.tsx` muestra `SessionRetryScreen`, que además reintenta sola (3/5/10/15 s y al volver la app al frente) para entrar en cuanto vuelve la red (L-63); `sessionLoadFailed` solo se apaga al cargar o rechazar la cuenta.
- **Propuesta de horario (R47):** con `proposedFor` el negocio no ve el vencimiento original de la cita.
- **Recibos de push (R48):** `send-push` guarda los tickets en `push_receipts_pending` y borra los tokens `DeviceNotRegistered` al revisar recibos (15 min–24 h).
- **Apartado y reportes (R49, R50, R58):** `businesses.deposit_required` (interruptor «Pedir apartado» en Apartado y anticipos); el trigger `orders_check_business` fija `deposit_amount = least(deposit_amount, subtotal)` o 0. «Ya deposité» exige la foto (`client_report_deposit(order, proof_url)` → `orders.deposit_proof_url`). Una cita sin apartado a la que el cliente no asistió se reporta con 1–5 capturas (`business_report_client` → `client_reports`); el admin la resuelve en Pendientes → Inasistencias (`app_admin_client_reports`, `app_admin_resolve_client_report`: advertencia o suspensión).
- **Repartidores y placa (R52, R53):** `invite_driver_by_code` e `invite_existing_driver` exigen negocio `active`; `driver_save_vehicle` ya no exige placa.
- **Cambio de precios (R51):** `PriceChangedError` en `app-client/src/hooks/clientOrders.ts`; `updateCartPrices` en `useAppStore`.
- **Loader (R54):** `CocoLoader overlay visible` (Modal a pantalla completa, sin texto, mínimo una vuelta de 3 200 ms); `withMinimumTime` se eliminó.
- **Validación en línea (R56):** `InputField` acepta `error`; `shared/components/FieldError.tsx` para campos sueltos; `AddressFields` acepta `errors` (`validateAddressFields`).
- **Plurales (R45):** `shared/utils/plural.ts` (`plural`, `countOf`).
- **Horas en la zona del negocio (R42):** `app-business` muestra y calcula todas las horas (agenda, detalle de cita, plazos, devoluciones, ventas de hoy/semana/mes) con `businesses.timezone` mediante `useBusinessTimezone` y las utilidades de `shared/utils/calendar.ts` (`dayKeyIn`, `todayIn`, `zonedDayStart`, `zonedMonthStart`, `zonedWeekday`).
- **Calificar:** una calificación por pedido entregado (`rate_order`); a un negocio solo se le califica desde un pedido suyo («Calificar este negocio» en su información lleva al pedido) y el repartidor se califica desde el pedido, también en mandados (solo al repartidor).
- **Tarjeta de negocio (app-client):** «Me gusta» y estrellas arriba a la derecha; «Abierto/Cerrado» abajo a la izquierda y el envío (con «gratis desde $X») abajo a la derecha. En las listas horizontales con filtro (Inicio del cliente y Negocios del admin) el icono va a la izquierda y la lista continúa a su derecha.

### Trabajadores del negocio (migración `8300`)
- **Tablas:** `business_staff` (negocio, cuenta, `status` pending/active/suspended, `permissions` y `notify` jsonb), `staff_link_codes` (código de 8 hex, 24 h, un uso), `business_activity` (quién hizo qué) y `businesses.max_staff` (0–1000, 100 por omisión; solo el admin lo cambia: `businesses_guard`).
- **Permisos en la base:** `is_business_member(bid)` (dueño o trabajador activo, cuenta sin suspender y con rol `business`) y `has_business_permission(bid, perm)` (dueño o casilla marcada). Sustituyen a `is_business_owner` en las políticas de catálogo, pedidos, repartidores, horario, reportes y reseñas, y en las funciones `business_*`, `duplicate_*`, `set_product_sold_out`, `update_business_driver`, `invite_*_driver`, `offer_order_to_independents`; `orders_guard_update` exige el permiso de cada transición. Triggers `products_guard_price` / `modifier_options_guard_price` exigen `prices_edit`. Se mantiene solo-dueño: `businesses` (insert/update/delete), `business_payment_info`, `business_ledger`, `set_business_active`.
- **RPC:** `generate_staff_code`, `invite_staff_by_code`, `respond_staff_invitation`, `business_set_staff_access` (valida claves y normaliza dependencias), `business_set_open`, `business_set_hours`; admin: `app_admin_business_staff`, `app_admin_set_staff_limit`, `app_admin_set_staff_status`, `app_admin_warn_business`.
- **Avisos:** `business_notify_targets(negocio, tema, respaldo)` devuelve al dueño y a los trabajadores con ese aviso activo y el permiso que lo respalda; la usan `orders_push_notify`, `remind_expiring_orders`, `client_report_*`, `client_respond_reschedule`, `orders_service_commission`, `driver_release_order`, `driver_report_problem`, `accept_independent_order`, `orders_auto_assign`, `orders_push_driver_notify` y `business_drivers_push_notify`.
- **Horario laboral (migración `8400`):** `business_staff.schedule` (mismo formato que el de los repartidores, zona del negocio; NULL = siempre). `is_business_member`, `has_business_permission` y `business_notify_targets` exigen `is_on_shift`, así que fuera de horario no hay permisos ni avisos; el horario se guarda junto con los permisos en `business_set_staff_access(…, p_schedule)`.
- **Dueño / Empleado (app-business):** `useAppStore.accessMode` (persistido; el selector `AccessModeSelector` está solo en el login y se muestra a cualquier cuenta; no hay cambio de modo dentro de la app: un empleado con negocio propio cierra sesión y entra como Dueño. «Trabajar en un negocio», invitaciones y su push solo en modo Empleado). `useBusiness` carga solo los negocios propios (dueño) o solo aquellos con vínculo activo (empleado). `useStaffGate` bloquea con `OutOfShiftScreen` si hay vínculos activos y ninguno en horario (sin vínculos se entra para generar el código); `useShiftClock` reevalúa cada 30 s.
- **Apps:** `shared/core/entities/BusinessStaff.ts` (catálogo `PERMISSION_GROUPS`, `NOTIFY_TOPICS`), `useStaffAccess` (`usePermission`, `useIsOwner`, `usePermissionIn`), `useMyStaffMemberships`, `useBusinessStaff`; `useBusiness` carga también los negocios donde soy trabajador activo y abre/cierra y guarda horario por RPC. app-business: Perfil → Equipo → Trabajadores (lista, agregar por código, detalle con casillas y avisos, actividad) y «Trabajar en un negocio» (mi código, invitaciones, salir); pestañas, tarjetas del inicio, botones de pedidos y catálogo se ocultan según permisos. app-admin: detalle del negocio → Equipo.

### Versión y número de build de cada app
- `coco-app/versions.json` guarda la **versión** visible (`version`, se cambia a mano, p. ej. `1.1.0`) y el **número de build** de cada app (`builds.client|business|driver|admin`). `app-version.js` lo lee y cada `app.config.js` solo toma `version` (x.y); el `versionCode` lo fija EAS (`autoIncrement`) o `build-apk.ps1`.
- **`build-apk.ps1` (y los `.bat`) suben solos el build de la app que compilan**, escriben `versionCode`/`versionName` en el `android/` reutilizado y lo imprimen al final («Version: 1.0.7»); el APK se llama `coco-<app>-<x.y.n>.apk`. El script regenera `android/` si cambia `app.json` o `package.json` de la app. Un APK con build mayor se instala encima del anterior sin desinstalar. Commitea `versions.json` de vez en cuando para no perder la cuenta.
- La app lo muestra al final de Perfil → «Acerca de Coco» (app-admin: Más): un solo número, «Versión 1.0.7» (`x.y` de `versions.json` + el `versionCode` real del binario vía `expo-application`; `shared/config/version.ts`). En Expo Go solo la versión base.
- Con EAS Build el contador es el remoto de EAS (`autoIncrement`, `appVersionSource: remote`), independiente de `builds` en `versions.json`; la app muestra el real del binario.

### Hojas inferiores (`AnimatedModal`, variante `sheet`)
- Usan el `Modal` nativo con `statusBarTranslucent` y `navigationBarTranslucent`, y un relleno del color de la hoja de alto `insets.bottom` para que llegue al borde sin franja bajo ella. Sin `KeyboardAvoidingView`: la hoja sube con la altura real del teclado (`Keyboard`). Se probó una capa propia sobre la app y `expo-system-ui`; no resolvieron la franja y se descartaron.
- Altura dinámica: cada hoja crece con su contenido y solo hace scroll interno al llegar a su tope (`maxHeight` calculado con `useWindowDimensions`, no en porcentaje: el porcentaje no se resolvía en un contenedor sin alto fijo).
- **Modales con campos de texto = hoja inferior** (10-Dic-2026): todo modal que pida texto es `AnimatedModal variant="sheet"` (ancho completo, esquinas superiores redondeadas); las tarjetas centradas quedan solo para diálogos sin campos (`AppDialog`, `CustomDropdown`). Calificar pedido/repartidor y motivo de cancelar/reportar (app-client `OrderModals`) pasaron de tarjeta a hoja. La hoja se encoge al espacio libre sobre el teclado (`sheetContent` con `flexShrink`, y la hoja respeta la barra de estado): las hojas con campos ponen el contenido en un `ScrollView` (`flexGrow 0`, `flexShrink 1`) y los botones (`SheetActions`) fuera de él, siempre visibles. Multilínea cómoda: `InputField lines={4}` (o `multilineHeight(4)` para un `TextInput` propio) = 4 líneas visibles; sin `lines` se queda el alto de siempre (100 px). Estrellas de calificación: 36 px, área táctil de 44 px y etiqueta «N de 5 estrellas».
- app-admin: Negocios usa una sola fila de pestañas con un icono de orden a la derecha (`SortMenu` + `FilterTabs trailing`); Pendientes junta Negocios, Reportes e Historial en una fila.

### Calificaciones de negocios (migración `4600`)
- Una reseña por pedido entregado (`order_reviews`): estrellas 1-5 del negocio (y del repartidor si lo hubo), `title` (80) y `comment` (300). El cliente la deja con `rate_order(..., p_comment, p_title)` desde el detalle del pedido.
- `businesses.rating` lo recalcula el trigger `order_reviews_refresh_rating` (antes nada lo actualizaba).
- `business_reviews(negocio)` y `business_review_summary(negocio)` las leen los clientes (BusinessInfo) y el dueño (pantalla «Calificaciones», desde la tarjeta del Resumen). El autor sale como nombre + inicial del apellido.

### Acceso con Google (migración `4700`)
- Flujo OAuth de Supabase en el navegador (`GoogleButton`, `expo-web-browser`); cada app tiene su `scheme` (`coco-client|business|driver`). No usa SHA-1.
- Requiere en Supabase: proveedor Google activo (Client ID/Secret web) y, en Auth → URL Configuration, las redirecciones `coco-client://**`, `coco-business://**`, `coco-driver://**` (y `exp://**` para Expo Go).
- La cuenta de Google nace sin rol elegido; la app que la abre le agrega el suyo (ver «Cuentas con varios roles»).

### Interfaz
- `FloatingTabBar` es absoluta y transparente: el contenido pasa por debajo y solo la cápsula/botón son opacos. Las pantallas de pestañas reservan ~110 de `paddingBottom`.
- **Teclado (Enter) en formularios (4 apps):** `shared/hooks/useFormKeys.ts`: `next(i)` pasa al siguiente campo, `last(i, action, busy)` hace lo mismo que el botón principal, `last(i)` solo cierra el teclado y `field(i)` para multilínea (Enter = salto de línea). Solo cierran el teclado: reportes de pago, precio final, ofertas/contraofertas, crear mandado, reporte de carga, PIN de entrega, eliminar cuenta e invitar repartidor/trabajador. `FormModal` de app-admin envía con Enter, también los montos. Los formularios nuevos deben usar el hook. (Código hecho; falta compilar y probar en dispositivo.)
- `PasswordInput` (y `InputField` con `secureTextEntry`) traen botón para ver la contraseña.
- Las hojas con botones (p. ej. «Nueva dirección») dejan los botones fijos abajo y solo la parte de campos hace scroll.

### Cuentas con varios roles (migración `4800`)
- Una misma cuenta (correo o Google) puede usar la app de cliente, repartidor y negocio; en cada una ve lo suyo. Los roles viven en `user_roles(user_id, role)`; `users.role` queda como rol principal (el primero que se reclama) y es el único lugar donde existe `admin`, que nunca entra a `user_roles` ni a las otras apps.
- `useSessionBootstrap` consulta `user_roles` al entrar; si falta el rol de la app, lo agrega con `ensure_my_role(rol)` (no aplica a cuentas admin ni suspendidas). En la app, `user.role` es el rol de la app activa.
- Los permisos preguntan por rol con `has_role(uid, rol)` (rol presente, activo y cuenta no suspendida) / `is_driver()`: `available_independents`, `create_errand`, `pick_auto_driver`, `driver_availability_guard`, `expire_stale_drivers`, políticas de repartidor. El panel admin usa `account_has_role` (sin mirar estado) para listados y conteos.
- **Dos tipos de suspensión:** *global* (`users.status = 'suspended'`: la cuenta no entra a ninguna app) y *específica* (`user_roles.status = 'suspended'`: solo pierde ese rol, en las demás apps sigue igual). `useSessionBootstrap` marca `user.status = 'suspended'` en cualquiera de los dos casos y los tres navegadores muestran `SuspendedScreen` (compartida). Reentrar no evade una suspensión específica (`ensure_my_role` no toca un rol existente). En el panel admin: «Acceso» (global) y «Acceso por app» (por rol) en el detalle de la cuenta; `app_admin_set_user_status(id, status, rol?)`. Un repartidor suspendido por rol se desconecta.
- El panel admin muestra el rol principal; el filtro por rol y los conteos sí consideran todos los roles.

### Direcciones por campos (migración `4900`, aplicada en producción)
- **Formulario compartido** `shared/components/AddressFields.tsx` (cliente y negocio): País (fijo México) → **Código postal** → Estado → Municipio → Colonia → Calle, núm. exterior/interior y referencias. Al completar los 5 dígitos del CP se rellenan Estado y Municipio y la colonia pasa a ser una lista de las colonias de ese CP (con «Otra» para escribirla; si el CP tiene una sola, se elige sola). Si el CP no existe se avisa y todo se llena a mano. Lógica en `shared/utils/address.ts` (`formatAddress`, `validateAddress`, `parseAddressParts`, `lookupPostalCode`).
- **Catálogo sin API:** `shared/data/mexicoGeo.ts` (32 estados, 2,478 municipios, claves INEGI) y `shared/data/mexicoPostalCodes.json` (31,862 CP → estado, municipio y colonias; ~3 MB, unos 960 KB comprimido en el APK). Datos del catálogo SEPOMEX de Correos de México (paquete `mx-codigos-postales`, MIT). Funcionan sin internet y sin claves; la tabla de CP se carga la primera vez que se consulta. Solo las apps que usan `AddressFields` (cliente y negocio) los empaquetan. Se regeneran con `scripts/generate-mx-geo.mjs`. Para otro país habría que ampliar esos archivos; el país ya se guarda en el desglose.
- **Guardado:** columna `address_parts` (jsonb) en `user_addresses` y `businesses`; `address` sigue siendo el texto de una línea que arma `formatAddress` y que leen pedidos y repartidores. Las filas anteriores quedan con `address_parts` NULL hasta que se editen.
- **Cliente:** Perfil → «Direcciones» (`AddressesScreen`: elegir, editar, eliminar) y `AddressFormScreen` (alta/edición). El encabezado de Inicio abre el mismo formulario si no hay direcciones; con direcciones abre la hoja de entrega (`AddressSheet`), que ya no tiene formulario propio: «Agregar» y el lápiz llevan a `AddressFormScreen`.
- **Negocio:** `BusinessSetupScreen` usa `AddressFields`; un negocio anterior debe completar los campos al guardar.

### Interfaz compartida (notas)
- **Botones de las hojas inferiores:** `SheetActions` (`shared/components/SheetActions.tsx`) pone salida y acción en la misma línea, mitad y mitad. Lo usan `AddressSheet`, `ServiceSlotPicker`, `CancelOrderModal`, `FinalPriceModal`, `FilterSheet` y `OrderModals` (calificación y motivo). `PrimaryButton` y `SecondaryButton` centran su texto.
- **Imágenes por defecto de negocio:** `BusinessImage` (`shared/components/BusinessImage.tsx`) muestra logo o portada; sin imagen (o si no carga) el logo es un icono de tienda en grises (vectorial) y la portada `shared/assets/business-cover-default.png` (patrón de iconos de comercio). Se usa en las cuatro apps donde aparece un negocio (listas, carrito, información y encabezado de la tienda, perfil y selector de negocios, admin, driver).
- **Tienda (cliente):** el encabezado muestra portada y foto de perfil; el producto que ya está en el carrito cambia su «+» por un contador `− n +` (con opciones, «+» abre la hoja y «−» quita de la última variante). `ProductSheet` es compacto: X para cerrar y una fila con cantidad y «Agregar».
- **Inicio (cliente):** una sola fila de giros; los filtros (Abierto ahora, Envío gratis…) están en un icono que abre `FilterSheet`.
- **Tienda y producto, línea gráfica (cliente, 17-Dic):** los productos (lista, cuadrícula, carrusel) van en tarjetas como las de negocios; la lista conserva la imagen a la derecha y en tablet usa 2 columnas. La página de producto tiene hoja redondeada sobre la foto, contador «1 de n», visor a pantalla completa con zoom (`shared/storefront/ImageViewer.tsx`), pestañas de variantes/extras cuando hay 2 o más (con aviso de lo que falta) y barra fija al hacer scroll. En tablet el contenido y el pie se limitan a 640. (Sin probar en dispositivo.)
- **Tarjetas de negocio en Inicio (cliente):** `shared/storefront/BusinessCard.tsx` siempre grande (portada arriba; 2–4 columnas en tablet y web). Tarjetas de la misma altura, un dato por línea y «Nuevo» sin calificación. La etiqueta Abierto/Cerrado va sobre la portada (arriba a la izquierda) y, si está cerrado, la tarjeta se ve atenuada pero se puede tocar. La vista previa de app-business abre una hoja inferior para elegir «En Inicio» (hoja inferior pequeña con la tarjeta) o «Tu negocio» (pantalla completa con portada y menú, sin la tarjeta de Inicio); ambas muestran el negocio como abierto y de solo lectura. (Código hecho; falta compilar y probar en dispositivo.)
- **Catálogo y Inicio de business/driver, línea gráfica (17-Dic):** las tarjetas de los catálogos usan `shared/components/CatalogCard` (mismo diseño que `BusinessCard`: borde fino, esquinas `lg`, foto de 88 px al lado o 16:9 arriba) y el Inicio de business y driver usa el mismo estilo de tarjeta (sin fondo gris; «>» en las que se tocan). Productos, grupos de modificadores, modificadores, grupos de sugerencias y secciones van A–Z (`AlphabeticalList`) con tira de letras a la derecha (`AlphaIndex`) y filtros a la izquierda del buscador (`FilterButton`); en Catálogo > Productos, Lista/Cuadrícula está dentro de la hoja de Filtros como primer grupo «Vista» (`FilterGroup.viewPicker`), no cuenta como filtro y «Limpiar» no la cambia; Secciones puede ordenarse «Mi orden» o A–Z. Formularios de catálogo: toast y salir al guardar, campos con los límites de la base, dos columnas por pesos en tablet (`FormBlock`), etiquetas en hoja inferior (`MultiSelectField`). Las hojas y visores llevan su propio `SafeAreaProvider` (botones de Android). Reglas completas en `AI_PROJECT_CONTEXT.md` §7.5. (Sin probar en dispositivo.)
- **Perfil:** el avatar sin foto muestra máximo 2 iniciales (o una tienda en la app de negocio); tocar el nombre abre la información del usuario (ya no hay lápiz).
- **Seed:** `supabase/seeds/test_data_full.sql` rellena `address_parts` de direcciones y negocios (Tuxpan, Nayarit, CP 63200).

**Subida a Google Play desde la terminal (EAS Submit, 13-Dic-2026).** Los `eas.json` de las 3 apps tienen `submit.production.android` con `track: internal` y la clave en `../play-service-account.json` (raíz de `coco-app`, ignorada por git). Solo sube a **prueba interna**; cerrada y producción se promueven a mano en Play Console. Requisitos (una vez): cuenta de servicio de Google Cloud con la API de Google Play Android Developer activada, invitada en Play Console → Usuarios y permisos con permiso de gestionar versiones en las 3 apps, y su JSON guardado como `play-service-account.json`. El primer AAB de cada app se sube a mano. Uso: `npx eas-cli build --platform android --profile production --auto-submit` (desde `app-<x>`) o `npx eas-cli submit --platform android --profile production`. Si Play responde «Only releases with status draft may be created on draft app», cambia `releaseStatus` a `draft` y publica la versión desde la consola.

---

## Tienda con productos y servicios, variantes y encargos (16-Dic-2026, migracion 20260101013500_store_features)

- **Inicio del cliente:** una sola lista (sin los tres botones de modo), con encabezado fijo de dirección, avisos, buscador, filtros y categorías. Filtros nuevos: «Con citas» y «A domicilio» (envío o servicio en casa del cliente). Mandados es una pestaña propia: Inicio, Mandados, Pedidos (botón redondo) y Perfil (`app-client/src/screens/Home/ErrandsScreen.tsx`). **Buscador (20-Dic, migración `17500`)**: busca por nombre del negocio, giro, producto, servicio o sección, sin distinguir acentos (`client_search`, hasta 3 nombres por negocio; la tarjeta muestra «Tiene: …»). Inicio, la tienda y el carrito se vuelven a consultar solos cada 30 s, al volver a la pantalla y al volver a la app (`useAutoRefresh` en `app-client/src/hooks/useBusinessDirectory.ts`); jalar para actualizar en la tienda también refresca si está abierto.
- **Buscador con sugerencias (27-Dic-2026, migración `21600`):** al tocarlo, en teléfono se abre una página con categorías y búsquedas recientes (guardadas en el equipo, se borran al cerrar sesión); en tablet y web, un panel bajo el campo. Al escribir salen negocios, productos y «Buscar “…”». Si algo contiene lo escrito solo se muestra eso; el parecido (50 %) queda para errores de dedo.
- **Tiendas con 6 productos o menos:** tarjetas grandes y sin barra de categorías (automático).
- **Productos y servicios en el mismo negocio:** un negocio puede vender productos y dar servicios a la vez. La tienda muestra las pestañas Productos y Servicios, con dos carritos independientes («Ver carrito» y «Agendar»). La base impide agendar un producto o pedir a domicilio un servicio. El pedido mínimo y el tiempo de preparación solo aplican a productos.
- **Límite de negocios:** cada cuenta registra hasta 2 (`public.max_businesses`, lo hace cumplir la base; quien ya tenía más los conserva; las excepciones son filas en `business_limits`). En Perfil se ven 3 y «Ver más» abre «Tus negocios» con buscador. A futuro: suscripción con hasta 10 negocios y más meseros y pantallas de comanda, entre otras cosas (sin construir).
- **Venta por unidad de medida y mayoreo:** por pieza, kilo, metro o litro (`sale_unit`, `unit_step`); la cantidad del pedido cuenta pasos y el precio es por paso. Mayoreo con `price_tiers` (hasta 5 en la base, 3 en el formulario), calculado por la base por línea de carrito.
- **Cuánto pide el cliente por peso o medida:** teclea la cantidad (g, ml, kg, l, m) o, en kilo y litro con paso menor de 1, también el dinero (se redondea hacia abajo al paso). Negocios captura el precio por kilo/litro/metro cuando el paso es menor de 1 y se guarda por paso. Los pedidos muestran el peso total (`measuredLine`: producto por peso + sufijo del nombre). Tope sin máximo propio: 999 pasos (migración 22900); mesas siguen en 99 y la comanda de cocina aún muestra pasos. Un extra con precio se cobra por cada paso.
- **Variantes y fotos:** hasta 2 atributos en `product_variants`, con inventario, precio opcional y foto por color; el inventario se descuenta por variante y regresa al cancelar. Las variantes con precio propio no tienen mayoreo. Hasta 4 fotos extra por producto y foto opcional por modificador (`modifier_options.image_url`). Formulario en `app-business` (`ProductOptionsFields.tsx`, `productOptionsForm.ts`) y lógica compartida en `shared/core/productOptions.ts`.
- **Encargos:** `lead_time_hours` (1 a 720); el cliente elige fecha y hora dentro del horario, hasta 60 días, y puede encargar con el negocio cerrado. Anticipo opcional decidido por el negocio (`businesses.preorder_deposit_percent`, 0 a 50 sobre el subtotal; se configura en Apartado y anticipos), pagado por transferencia como el apartado de citas; al confirmar el negocio, el total del pedido queda en lo que falta cobrar. El cliente cancela un encargo según las reglas de cancelación de pedidos (con anticipo lo revisa soporte); si cancela el negocio queda devolución pendiente. Cerrar el negocio no cancela encargos.
- **Adjuntos y recetas:** cada producto dice qué pide (detalle abajo); PDF o imagen de máximo 5 MB, bucket privado, lo ven el cliente y los miembros del negocio. Se borran 7 días después de entregado o cancelado (Edge Function `supabase/functions/purge-attachments`, cron diario). La farmacia rechaza cancelando el pedido con motivo.
- **Categorías nuevas:** comida rápida, helados y aguas, snacks y botanas, tortillería, ropa y calzado, papelería, regalos, joyería y bisutería, telas y mercería, pinturas, mueblería, electrodomésticos, mejoras del hogar.
- **Fuera de alcance:** sin programar, envoltura de regalo con un grupo de modificadores «Envoltura» y muebles con vehículos camioneta o camión y tarifas propias. Para después: ficha sin compra para agencias y calculadora de m². Descartado: sustituir si no hay, vender alcohol, cotizar listas y garantía dada por Coco.
- **Apps viejas instaladas:** no muestran los campos nuevos y la base rechaza con un mensaje los productos con variante obligatoria, encargo o adjunto.
- **Selector, visor y tablet (17-Dic-2026):** en la tienda del cliente hay un selector único Productos/Servicios con iconos que se fija bajo el nombre al hacer scroll (hilo de UI con reanimated); las categorías se fijan debajo después. En tablet el selector va centrado (máx. 640). La portada y la foto de perfil del negocio se abren a pantalla completa con zoom. Los botones del carrito se limitan a 640 en tablet.
- **Adjuntos genéricos por producto (17-Dic-2026):** el negocio elige «Nada» o «Un archivo», escribe qué pide (ej. Receta médica, Diseño, Foto) y si es obligatorio (`products.attachment_label`, `products.attachment_required`). El cliente elige hasta 10 archivos (PDF o imagen, 5 MB) en la página del producto y ve cuáles van en cada renglón del carrito; puede reutilizar uno ya elegido. Se suben al confirmar, a `customers/{uid}/attachments/{id}/item.ext`; se guardan por renglón en `order_items.attachment_label` y `order_items.attachment_paths`. Migración `20260101013800_item_attachments.sql` (ya aplicada) y función `purge-attachments` redesplegada. Compatibilidad: las apps anteriores siguen usando `orders.attachment_path` (`file.ext`); la app nueva también lo llena con el primer archivo. Las apps instaladas deben actualizarse para ver los archivos por renglón.
- **Cantidad según archivos y visor (17-Dic-2026):** `products.attachment_count`: `manual` (la elige el cliente), `file` (por archivo) o `page` (por página). En `file` y `page` cada archivo lleva copias, la cantidad es la suma de páginas × copias (`order_items.attachment_units`, la base comprueba que cuadre), se aceptan hasta 30 archivos (10 en `manual`) y el tope es 999 si el negocio no fija máximo. La app cuenta las páginas del PDF con `pdf-lib`: un PDF protegido se rechaza y uno ilegible pide las páginas a mano. Migración `20260101013900_attachment_count.sql` (aplicada). El visor de fotos se cierra tocando lo oscuro, deslizando hacia abajo o con la X.
- **Mandados (cliente, 17-Dic-2026):** en tablet ancha (≥ 720) el formulario va en 2 columnas y el botón se limita a 640.

## Mandados por paradas y cancelaciones (18-Dic-2026, migraciones 14000–14900, aplicadas en app-coco)

- **Mandados por paradas (`14100`–`14200`, `14700`–`14800`):** el recorrido sale del tipo de mandado (lugar→cliente, cliente→lugar, ida y vuelta, varios lugares; se edita en app-admin → Catálogos → Mandados → Recorrido), con cargo por parada extra; los problemas que reporta el repartidor tienen tipos propios para mandados.
- **Candado de cancelación de mandados (`14300`):** libre hasta que el repartidor inicia o recibe el dinero; después solo con motivo del catálogo (tiempo máximo vencido, sin avances, común acuerdo que confirma el repartidor, u otro que revisa soporte). Tras entregado, «Nunca me llegó» (48 h).
- **Cancelación de pedidos a negocio por el cliente (`14900`, `client_cancel_order`):** libre mientras el negocio no acepta. Después: atraso (solo domicilio, `order_cancel_after_minutes` = 90 desde que aceptó o desde la hora del encargo; cancela y deja reporte al admin), común acuerdo (el negocio acepta o rechaza, `business_cancel_respond`) u otro motivo (lo revisa soporte). Con anticipo avisado o pagado siempre lo revisa soporte. Las citas siguen con `client_cancel_service`. El cierre automático de 24 h no da por entregado un pedido con cancelación o reporte pendiente.
- **Negocio transferible (`14400`, `14600`):** el admin crea el negocio y lo transfiere al dueño, con su adeudo.
- **Calificaciones del repartidor (`14500`):** tarjeta en Inicio y pantalla de comentarios, anónimos para el repartidor.
- **Avisos por app (`14000`):** cada app ve solo sus notificaciones.
- **Interfaz:** botones centrados en todas las apps; deslizar para actualizar recarga todas las tarjetas de Inicio (negocio y repartidor); el teclado físico no agranda la barra inferior (`SoftKeyboardAvoidingView`); en teléfono, Inicio del repartidor: En línea, efectivo por entregar, calificación y lo demás.

## Publicación en iOS sin EAS (20-Dic-2026)

Las apps de iOS se compilan y se suben desde la Mac con `scripts/ios-release.sh`; EAS Build no interviene. Expo se usa solo para el servicio de notificaciones (ver «Notificaciones» abajo).

### Identificadores y fichas

| App | Bundle ID | Nombre en la ficha | Subtítulo |
|---|---|---|---|
| `app-client` | `com.mannlex21.cocoapp.client` | Coco Pedidos | Tiendas, comida y mandados |
| `app-business` | `com.mannlex21.cocoapp.business` | Coco Negocios | Tu negocio, más pedidos |
| `app-driver` | `com.mannlex21.cocoapp.driver` | Coco Reparto | Reparte y gana a tu ritmo |
| `app-admin` | `com.mannlex21.cocoapp.admin` | Coco Admin | Panel de administración |

- Team ID de Apple: `373Z6V5BM8`. El bundle ID de iOS **no admite `_`** (el de Android sí), por eso difiere del paquete de Android.
- El nombre bajo el icono sale de `app.json` y es independiente del nombre de la ficha. El nombre y el subtítulo de la ficha solo se cambian al enviar una versión nueva; el bundle ID y el SKU no se pueden cambiar tras el primer build.
- **Admin** va solo por TestFlight (no se envía a revisión). Cliente, Negocios y Repartidor se publican en la tienda.
- Palabras clave sugeridas (≤ 100 caracteres): `comida,farmacia,abarrotes,panaderia,antojitos,domicilio,envios,fletes,delivery,citas,tuxpan,nayarit` (repartidor: `repartidor,entregas,mandados,moto,trabajo,ingresos,envios,delivery,tuxpan,nayarit`).

### Subir una actualización

```bash
cd ~/Documents/Develop/Coco/coco-app
APPLE_TEAM_ID=373Z6V5BM8 scripts/ios-release.sh <client|business|driver|admin> [--no-upload]
git commit versions.json     # el script sube iosBuilds.<app> en cada corrida
```

El script regenera `ios/` con `expo prebuild --clean` (carpeta ignorada por git), archiva en Release y sube a App Store Connect. `--no-upload` solo genera el `.ipa` en `app-<app>/ios/build/release/export`. Para varias apps seguidas (no en paralelo: saturan la Mac y se pisan en `versions.json`): `for app in business driver admin; do APPLE_TEAM_ID=373Z6V5BM8 scripts/ios-release.sh $app || break; done`. Con `caffeinate -i` delante si la Mac puede suspenderse.

- **Número de build:** `iosBuilds.<app>` en `versions.json` (lo lee `app.config.js` → `ios.buildNumber`). Es independiente de `builds.<app>`, que es el `versionCode` de Android.
- **Versión visible:** `version` en `versions.json`, a mano. Apple exige una versión nueva cuando ya hay una publicada; un build con versión igual solo necesita un número de build mayor.
- **TestFlight:** el build procesado llega solo a los grupos con distribución automática (Equipo y Clientes en Coco Pedidos). Los testers internos deben ser usuarios del equipo (Users and Access); para otras personas, un grupo externo (el primer build pasa por una revisión corta). Los builds caducan a los 90 días.
- **Tienda:** en App Store Connect se crea la versión, se elige el build de TestFlight y se envía con **Add for Review**.
- **No hay actualizaciones al aire** (no se usa `expo-updates`): todo cambio de código necesita build nuevo y, para la tienda, revisión. Las migraciones y funciones de Supabase se aplican al instante: no rompas lo que espera la versión que sigue instalada.
- Los avisos «Upload Symbols Failed» de dSYM (Mapbox, React, Hermes) son inofensivos: solo restan detalle a los reportes de fallos.

### Sign in with Apple

- El botón oficial (`shared/components/AppleButton.tsx`, solo iOS) pide el token con *nonce* (`shared/native/appleSignIn.ts`) y entra con `supabase.auth.signInWithIdToken`. Se oculta en Expo Go. App Store lo exige porque se ofrece Google (regla 4.8).
- Supabase → Authentication → Providers → Apple: activo, con los cuatro bundle ID en «Client IDs». El flujo nativo no necesita la clave secreta.
- Apple da el nombre **solo la primera vez** y fuera del token: `useSessionBootstrap` lo guarda en `users.name` al crear la cuenta (`takeAppleName`).
- Un correo con cuenta de contraseña no se vincula a Apple (trigger `block_cross_method_identity`, migración `11900`).
- **Eliminar la cuenta** (regla 5.1.1(v)): en iPhone la app pide a Apple un código nuevo y la función `apple-revoke` lo canjea y revoca el acceso (`useUser.deleteAccount`). Si Apple falla, la cuenta se elimina igual y el error queda en el registro de la función. Si la persona cierra la hoja de Apple, no se elimina.
- La llave de Sign in with Apple (Key ID `VZMQ93F2B6`, primaria `com.mannlex21.cocoapp.client`) cubre las cuatro apps porque los demás App ID están **agrupados** con el de cliente (Identifiers → Sign in with Apple → Edit). Secretos en Supabase: `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY` (contenido del `.p8`). Desplegar con `npx supabase functions deploy apple-revoke` (con verificación de JWT).
- Los `.p8` viven **fuera del repo** (`Coco/keys/`, y `*.p8` está en `.gitignore`). Apple los entrega una sola vez: conservar respaldo.

### Notificaciones en iOS

Las push pasan por el servicio de Expo (`send-push` → `exp.host`). Hace falta una llave APNs por app cargada en la cuenta de Expo (`npx eas-cli credentials --platform ios`, perfil *production*): es el servicio de notificaciones, no EAS Build. Apple permite solo **2 llaves APNs** por cuenta: las otras apps reutilizan la que ya existe («Use an existing push key»). La llave se crea con *Environment* **Sandbox & Production** y *Team Scoped (All Topics)*; no se puede cambiar después. Los builds de TestFlight y de la tienda usan APNs de producción.

### Configuración de iOS (en `app.json` de cada app)

- Permisos en español; sin micrófono ni sensor de movimiento (nadie graba audio), sin iPad (`supportsTablet: false`), `usesNonExemptEncryption: false`, `CFBundleDevelopmentRegion: es` (para que el botón de Apple salga en español).
- **Repartidor:** `isIosBackgroundLocationEnabled` (modo `location`) y `showsBackgroundLocationIndicator` en `locationTask.ts`. Funciona con el permiso «al usar la app»; hay que probarlo en un iPhone con la app minimizada.
- `IS_EXPO_GO` (`shared/native/expoGo.ts`) se decide por el identificador del binario (`host.exp.exponent`). `Constants.expoGoConfig` **no** sirve: el servidor de desarrollo lo manda también a un build propio.

### Pendiente antes de enviar a revisión

- **URL pública del aviso de privacidad** por app (los textos están en `shared/screens/legalTexts.ts`; la idea es publicarlos con GitHub Pages desde `docs/`).
- Capturas de iPhone de 6.9", descripción, categoría, clasificación por edad, URL de soporte y cuestionario de privacidad.
- **Cuenta de prueba para el revisor:** el revisor probablemente esté fuera de la zona de servicio. La cuenta debe tener una dirección dentro de la zona y negocios visibles, y las notas de revisión deben explicarlo.
- Probar en TestFlight: Sign in with Apple, eliminar cuenta (la app debe desaparecer de Ajustes → Apple ID → Iniciar sesión con Apple), mapa, fotos, push y, en repartidor, ubicación con la app minimizada.

## Rubros regulados: farmacias y alcohol (decidido 23-Dic-2026)

**Farmacias: se podrán registrar.** Hoy **no se venden** alcohol ni medicamentos con receta o controlados (decidido 23-Dic); **se prevé venderlos a futuro** (ver abajo).

### Reglas para farmacias

- Antes de aprobarla, el administrador pide el **aviso de funcionamiento ante COFEPRIS** y guarda copia.
- Solo venta libre y cuidado personal. **No** se publican medicamentos con receta ni controlados, tabaco ni cannabis.
- La prohibición está en los términos de cliente y negocio (`shared/screens/legalTexts.ts`) y la app ya no sugiere «Receta médica» como archivo. **No hay bloqueo automático**: productos y mandados se revisan a mano.

### Respuesta a la revisión de Apple (punto 6, guía 2.1)

```
6. Regulated industry: Coco Pedidos is a marketplace and does not sell or dispense medicines itself. Pharmacies are independent local businesses, reviewed and approved by our administrators before appearing in the app, and are responsible for holding the licenses required in Mexico. Alcoholic beverages, prescription-only and controlled medicines, tobacco and cannabis may not be listed. Only over-the-counter and personal care products are allowed.
```

Riesgo: Apple puede pedir documentos o exigir que publique una empresa y no una persona (guía 5.1.1).

### A futuro: medicamentos con receta (no activo)

Antes de permitirlo (información de fuentes no oficiales: confirmar con un gestor sanitario):

- Cada farmacia con aviso de funcionamiento o licencia sanitaria y responsable sanitario.
- Receta: ya se puede exigir como archivo del producto, pero la farmacia debe revisar la original al entregar y registrarla o retenerla cuando corresponda (antibióticos).
- Controlados (psicotrópicos): se recomienda dejarlos fuera.
- Apple: publicar probablemente con cuenta de empresa (guía 5.1.1). Google Play: declaración de apps de salud y revisar su política de farmacias.
- Cambiar los términos (`legalTexts.ts`), el aviso de privacidad (las recetas son datos de salud) y la declaración a la revisión.
- En la app: hoy no hay validación de receta ni permiso por farmacia; habría que construirlo (como el de alcohol).

### Alcohol (base lista, apagado)

El código está completo y **apagado** (27-Dic-2026): ningún negocio está autorizado. Sin autorización, el negocio no ve el interruptor «Contiene alcohol», el pago del carrito no pregunta nada y la base rechaza el producto. Autorizado: el admin lo activa por negocio («Venta de alcohol» en su detalle), el negocio marca el producto, el cliente declara ser mayor de edad y quien entrega ve el aviso de pedir identificación. Prueba: `supabase/tests/alcohol.sql`.

**Antes de autorizar al primer negocio:** confirmar licencia y horarios municipales, subir la clasificación por edad en ambas tiendas y avisar a la revisión de Apple. Apple no admite funciones ocultas (regla 2.3.1): declararla en las notas de revisión o no activarla sin una versión revisada.

## Revisión de Apple: Coco Pedidos 1.0 (23-Dic-2026)

Rechazada por **guía 2.1 (falta información)**, sin fallas señaladas. Para reenviar:

1. Build de cliente con reportar y bloquear reseñas (la 7 no los tenía; usar la 11 o posterior).
2. Video en un iPhone: abrir la app, registro, acceso, pedido, reportar y bloquear una reseña (de otra cuenta) y eliminar una cuenta desechable.
3. Mismo texto en inglés en **App Review Information → Notes** y en **Reply to App Review** (ahí va el video): video, propósito y público, acceso con la cuenta de prueba, servicios externos (Supabase, Apple, Google, Mapbox, OSRM, Expo/APNs, Mercado Pago), diferencias por región (ninguna; opera en México), rubro regulado (punto 6, abajo) y compras dentro de la app (ninguna).
4. La contraseña de la cuenta de prueba no se guarda en el repositorio: está en App Store Connect.

Recomendado: limitar la disponibilidad a México (Pricing and Availability).

## Ajustes del 23-Dic-2026 (migraciones `18900`, `19000` y `19100`, aplicadas en app-coco; apps sin probar en teléfono)

- **Recorrido real (`18900`):** la copia del recorrido al entregar tomaba mal las muestras; se corrigió y se reconstruyeron las de pedidos entregados. El historial ya no dibuja la línea recta planeada.
- **Zonas por defecto (`18900`):** la dirección predeterminada del repartidor crea su cobertura inicial; en negocio, la pantalla de cobertura propone la zona propia.
- **Zonas sin tarifa (`18900`):** el cliente ve un aviso y, al tocar «Hacer Pedido», `report_unpriced_zone` avisa a los administradores (una vez por pareja cada 24 h), que deciden si ponen precio.
- **En línea con contacto (`19000`):** el repartidor necesita nombre y teléfono de 10 dígitos.
- **Eliminar cuenta de repartidor (`19100`):** borrar un vehículo ya usado en un pedido entregado ya no se rechaza.
- **Sesión y cuenta:** el cliente puede cerrar sesión con pedidos o citas activos; el carrito se borra al eliminar la cuenta o al entrar otro usuario; contraseña nueva de 8 o más con mayúscula, minúscula y número (falta poner la misma regla en Supabase Auth).
- **Formularios y teclado:** `FormScrollView` en lugar de la librería de scroll; Android en modo `resize`; campos más compactos.
- **Direcciones y «Mi código»:** el negocio tiene autocompletado por ubicación; «Mi código» está dentro de «Mis negocios y mi código».

## Propuestas

Ideas y su estado.

- **Comanda y pedidos en mesa:** módulo con suscripción para negocios de comida (cocina, mesas y pedido por QR). El módulo está programado en la rama `comanda`, apagado y sin publicar. Información completa en [`diseno/comanda/PROPUESTA.md`](../../diseno/comanda/PROPUESTA.md).
- **Tarjeta de sellos:** premio por compras repetidas en un negocio. En `main`, con su migración (21900) aplicada en producción el 28-Dic-2026; apps y web sin publicar. Información completa en [`diseno/sellos/PROPUESTA.md`](../../diseno/sellos/PROPUESTA.md).
- **Anuncios en el Inicio y negocios patrocinados:** banner semanal y salir primero pagando por clic, con un saldo prepagado. Implementados en la rama `anuncios` (migración 22000, apagados, sin publicar). Información completa en [`diseno/anuncios/PROPUESTA.md`](../../diseno/anuncios/PROPUESTA.md) y [`diseno/promocionados/PROPUESTA.md`](../../diseno/promocionados/PROPUESTA.md).
- **Prospectos en el mapa:** control de visitas en admin, con mapa y estado. Programado en la rama `comanda`, sin publicar la web (migración 22600 ya en producción). Información completa en [`diseno/prospectos/PROPUESTA.md`](../../diseno/prospectos/PROPUESTA.md).

### Para encender los anuncios

1. Aplicar las migraciones 22000 y 22100 y desplegar la función `revenuecat-webhook` con `--no-verify-jwt`.
2. En App Store Connect y Play Console, crear los consumibles `saldo_100`, `saldo_200` y `saldo_500`. El nombre lleva el monto: es lo que se abona.
3. En RevenueCat, dar de alta las dos apps y esos productos, ponerlos como tres paquetes de una «offering» con identificador `saldo` (la app los pide por ahí), y crear el webhook hacia la función con un encabezado `Authorization` propio. Configurar también los avisos de reembolso de cada tienda: un reembolso que deja el saldo en negativo cancela los banners (regresan las semanas sin empezar).
4. Secretos de la función: `REVENUECAT_WEBHOOK_AUTH` (el mismo valor del encabezado). Solo en pruebas, `REVENUECAT_ALLOW_SANDBOX=true`: las compras de prueba no cuestan y abonarían saldo real.
5. En app-business (`.env` y EAS): `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY` y `EXPO_PUBLIC_REVENUECAT_IOS_KEY`; compilar de nuevo (módulo nativo). Con la llave de la Test Store (`test_`) la compra se simula en Expo Go; una compilación de lanzamiento se cierra con esa llave.
6. Declarar las compras y el registro de vistas y clics en el aviso de privacidad y en las tiendas.
7. Admin → Ajustes → Anuncios: revisar precios y cupo, y encender «Anuncios encendidos».

### Estado de la compra de saldo (28-Dic-2026)

- **Supabase (producción):** migraciones 22000 y 22100 aplicadas, `revenuecat-webhook` desplegada y `REVENUECAT_WEBHOOK_AUTH` puesto. **`REVENUECAT_ALLOW_SANDBOX=true` está puesto** para probar; vale para las dos tiendas. Quitarlo antes de lanzar, cuando se termine de probar Android: `npx supabase secrets unset REVENUECAT_ALLOW_SANDBOX`.
- **iOS: listo y probado con sandbox** (la compra subió el saldo por el webhook). Falta que el Paid Apps Agreement pase a «Active» y mandar la versión con anuncios a revisión.
- **Android:** pendiente (ver abajo).

### iOS (App Store y RevenueCat)

- **Acuerdo y formularios:** Paid Apps Agreement con cuenta Banamex y formularios fiscales (W-8BEN con el artículo 12(2) del tratado con México, 10 %, y el Certificate of Foreign Status). Mientras el acuerdo no esté «Active», StoreKit no entrega productos.
- **Productos:** `saldo_100`, `saldo_200` y `saldo_500`, consumibles en Coco Negocios (`com.mannlex21.cocoapp.business`), en «Ready to Submit». La primera compra dentro de la app solo se aprueba junto con una versión de la app: al mandar la versión con anuncios, asociarlos en la sección «In-App Purchases and Subscriptions». La captura para la revisión debe medir como un iPhone (1290×2796).
- **RevenueCat:** app «Coco Negocios (iOS)» con la In-App Purchase Key (.p8) y la llave de App Store Connect API (rol App Manager, para importar productos y precios). Cada paquete de la offering `saldo` lleva su producto de App Store, además del de Test Store y Play. Si la app dice «La compra de saldo todavía no está disponible», revisar primero que los paquetes tengan el producto de la tienda.
- **Reembolsos:** la URL de notificaciones de RevenueCat está en App Store Connect (App Information → App Store Server Notifications), la misma en Production y Sandbox, Version 2.
- **Llave:** `EXPO_PUBLIC_REVENUECAT_IOS_KEY` (`appl_…`) en `app-business/.env`; `scripts/ios-release.sh` compila con ese `.env`.
- **SDK:** `react-native-purchases` 11. La 12 en iOS solo se instala con Swift Package Manager y `pod install` falla; volver a subir de versión cuando el proyecto use SPM.
- **Probar en el iPhone:** `npx expo run:ios --device --configuration Release` con la cuenta de sandbox (App Store Connect → Users and Access → Sandbox). En Debug no enlaza con el React Native precompilado (`expo-dev-launcher` y `react-native-gesture-handler`); no afecta a los builds de la tienda.
- **Revisión de Apple:** la opción «Anuncios» solo sale con «Anuncios encendidos». Para la revisión, encenderlos o dar una cuenta de dueño de negocio y la ruta: Perfil → Anuncios → Saldo para anuncios → Comprar saldo.

### Android (pendiente)

- Llave `goog_…` en el `.bat` de compilación (no la `test_`: un build de release se cierra con ella).
- Productos en Play Console, cuenta de servicio de Google Play en RevenueCat y productos de Play en los paquetes de `saldo`.
- La actividad principal está en `singleTop` (plugin `app-business/plugins/withSingleTop.js`) para que no se cancele una compra al volver de autorizar el pago. Probar la compra con un license tester, y que las notificaciones y los enlaces sigan abriendo la pantalla correcta.

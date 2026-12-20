# Monetización: huecos pendientes

No aplicar hasta que el dueño lo pida. Detectados el 15-Dic-2026.

## Tarifas vigentes (20-Dic-2026, migración `17000`)
En producción: migraciones `16800` a `17400`.
- Comisión al repartidor por entregas de negocios: hoy no se cobra; en revisión (no anunciar 0 %).
- Negocios: 10 pedidos o citas gratis al mes por dueño; después 4 % del subtotal, máximo $15.
- Repartidores: 10 mandados o fletes gratis al mes; después 10 % de la tarifa, sin máximo.
- Sin mínimo, IVA incluido (confirmar con contador). Tarjeta: la comisión de Mercado Pago se descuenta aparte a quien vende.
- Penalizaciones (no usan los gratis): 3 cancelaciones o mandados soltados gratis al mes; cita cancelada tarde por el negocio; reporte de carga no procedente.
- Vigilancia laboral (migración `17100`): app-admin → Ganancias de repartidores, con aviso al pasar `driver_earnings_alert` ($9,000 brutos al mes; revisar con abogado).
- Todo editable en app-admin → Ajustes. La cuota fija anterior por pedido y por cita ya no se usa.

Lo que sigue es el historial de decisiones.

## Avance
- [x] Etapa 1 (comisiones y promociones): migración 12400, pantalla en app-admin, aviso en app-business, adeudo visible para todos los negocios. Probada en base local.
- [x] Etapa 2 (cobranza): construida y probada en base local, aplicada en la base remota (migraciones `12500_billing` y `12600_errand_fee_strikes`).
- [x] Etapa 3: completa, probada en local y aplicada en remoto (migraciones `12700_appointment_rules` y `12800_wait_freight`). Reglas de citas y cierre a las 24 h (`12700`); espera y fletes (`12800`): en mandado con espera el cliente elige 20, 30, 40 o 60 min (20 incluidos y $10 por cada 10 min extra); el repartidor sube foto de llegada para iniciar; pedir más tiempo requiere autorización del cliente; el cliente puede terminar la espera o reportarla (se quita el cargo si no se ha entregado). En fletes el cliente describe la carga, piezas, pisos, ayuda y 1 a 3 fotos obligatorias; el repartidor puede reportar con foto que la carga no coincide y cancelar. app-admin → Más → Cobranza revisa esos reportes; si el reporte de carga no procede, se cobra la comisión al repartidor.
- [x] Etapa 4: términos escritos en `coco-web` (rama `feat/terminos-monetizacion`, sin publicar; revisar con abogado); ranking hecho; datos del cliente ocultos solo en pantalla.

- [ ] **Lanzamiento gratis no automático.** Las migraciones `4500` (`fee_order_fixed` = 5) y `3700` (`service_commission_percent` = 10) dejan el cobro activo. Confirmar el valor en la base (app-admin → Ajustes) y ponerlo en 0 durante los meses gratis.
- [ ] **Negocios sin citas no ven su adeudo.** `PaymentSettings` solo aparece si `hasService` (`app-business/src/screens/Profile/components/TeamCard.tsx`).
- [ ] **Cobranza construida en base local, aplicado en remoto.** Corte cada lunes, 7 días para pagar (`billing_due_days`), mínimo $50 (`billing_min_amount`), comprobante SPEI en bucket privado y aprobación en app-admin → Más → Cobranza.
- [ ] **Envío gratis patrocinado por Coco** (tope $300 semanales por negocio) puede costar más que la cuota por pedido.
- [ ] **Mandados y fletes ya cobran en local.** 10 % de la tarifa final (`fee_errand_percent`, migración `12600_errand_fee_strikes`, aplicado en remoto).
- [ ] **`coco-web` en Vercel.** Zona gris, no urgente: el plan Hobby es para uso personal o no comercial (Términos, sección 4) y no define «comercial»; la web solo es informativa y no cobra. Si se quiere quitar el riesgo, mover el sitio a Cloudflare Workers (gratis, el dominio ya está ahí; Next.js con el adaptador OpenNext) o pagar Vercel Pro. Falta probar que el build quepa en el plan gratuito y confirmar los términos de Cloudflare.

## Mercado Pago (pago del adeudo)
- Pago en línea del adeudo con tarjeta (19-Dic-2026): además del comprobante SPEI, negocio y repartidor pagan con tarjeta desde un botón «Pagar» (`shared/components/BillingPanel.tsx`) que abre una hoja inferior (`PaySheet.tsx`): tarjeta guardada, «Otra tarjeta» o transferencia SPEI con comprobante, con flecha para regresar. El formulario es propio, con campos seguros de Mercado Pago (`CardPaymentModal.tsx`, `react-native-webview`, también en Expo Go): nombre del titular, número, vencimiento y código, a un solo pago; con tarjeta guardada lo demás sale fijo y solo se escribe el código. El mismo formulario sirve para «Agregar tarjeta». Ya no usa los Bricks. Tras cobrar se recargan el estatus y los movimientos. La Edge Function `mp-pay` (con JWT) calcula el monto, hace el cargo y abona los aprobados; `mp-webhook` (sin JWT, firma `x-signature`) cubre pendientes y devoluciones; el mismo pago no se abona dos veces. Secretos: `MP_PUBLIC_KEY`, `MP_ACCESS_TOKEN` y `MP_WEBHOOK_SECRET`, de la misma aplicación. El 19-Dic-2026 se probó en negocio (Expo Go) con el formulario anterior: pago aprobado y adeudo abonado una sola vez; el formulario propio está por probar. La aplicación de Mercado Pago debe ser **Checkout API** con **API de Pagos** (no Checkout Pro ni Orders) y en pruebas las llaves empiezan con `TEST-`; con `APP_USR-` responde «Unauthorized use of live credentials». Pendiente: compilar y poner llaves de producción antes de cobrar.
- Tarjetas guardadas (19-Dic-2026): Perfil → «Mis tarjetas» en cliente, negocio y repartidor (`shared/screens/CardsScreen.tsx`, función `mp-cards` con JWT). Las guarda Mercado Pago (Customers & Cards); el id del cliente va en `app_metadata.mp_customer_id`, sin tablas propias, y se borran al eliminar la cuenta. En el pago del adeudo se eligen en la hoja de pago y solo piden el código de seguridad (`mp-cards` devuelve marca y titular). El cliente aún no paga pedidos en la app. Mercado Pago rechaza correos `.test`: solo con llaves de prueba se cambian por `.example.com`.
- Depósitos de Coco (19-Dic-2026): cuando un negocio o repartidor tiene saldo a favor, admin transfiere fuera de la app y lo registra (`business_ledger` tipo `payout`, Cobranza → «Por depositar»).
- Migración `20260101012900_mercadopago` (tabla `gateway_payments`, función `billing_gateway_payment` solo `service_role`) aplicada en la base remota. La función anterior `mp-checkout` (Checkout Pro en navegador) se quitó del repo; sigue desplegada para los APK viejos.
- 19-Dic-2026: se probó de punta a punta el flujo anterior (Checkout Pro) con cuentas de prueba vendedora y compradora.
- Con llaves de prueba en remoto un pago ficticio sí abona el adeudo: cambiar a producción antes de cobrar.

## Promociones con fechas
- Migración `20260101013000_promo_dates` aplicada en la base remota (16-Dic-2026): las promociones del admin se definen con fecha de inicio y fin (ambas inclusive) y pueden programarse a futuro. En app-admin → Más → Apertura y promociones, «Último día para ganar meses gratis» (`fee_config.welcome_until`): vacío = indefinido; las cuentas aprobadas después de esa fecha no reciben los meses gratis y las aprobadas antes los conservan.

## Ajustes recientes (16-Dic-2026)
- Migración `20260101013400_promo_filters`: sin fecha de apertura o con la apertura pausada desde app-admin se cobra todo (con fecha, no se cobra antes de ese día; las promociones siguen aplicando). Promociones: se elige tipo (hoy solo descuento en comisión), «Para» (negocios, repartidores o ambos) y «A quiénes» (todos, uno en específico, mejor calificados con mínimo de reseñas y 4.5 estrellas, más activos en 30 días, nuevos o inactivos); con filtro la lista de destinatarios queda fija al crearla.
- Migración `20260101013300_admin_limits`: ajustes de la plataforma con nombre, tipo y límites en `platform_settings`; tarifa de envío entre zonas y oferta a repartidores hasta $99,000 (antes $1,000).
- Migración `20260101013200_push_tone`: negocio y repartidor eligen el tono de sus avisos; se guarda por teléfono (`push_tokens.tone`).

## Por aplicar (decidido, sin construir salvo lo indicado)
- (Reemplazada) Cuota fija por pedido (migración 20260101012300, aplicada en remoto).
- 3 meses sin comisión desde la fecha de apertura (configurable en app-admin); quien se apruebe después, 3 meses desde su aprobación. Pedidos y citas. Sin fecha de apertura o con la apertura pausada desde app-admin se cobra todo; con fecha, no se cobra antes de ese día. Las promociones siguen aplicando.
- Promociones generales, por negocio o por filtro (mejor calificados, más activos, nuevos, inactivos): X días al 100 % o % de descuento; no se suman, gana la mejor. Se administran en app-admin.
- app-business muestra la oferta con un banner en Inicio o un diálogo al entrar.
- (Reemplazada) Citas: cuota fija por cita realizada con o sin apartado; inasistencia sin apartado $0. Apartado opcional por negocio; comisión configurable por el admin.
- Cliente recupera el apartado si cancela 24 h antes (configurable por el negocio, máximo 2 días).
- Tolerancia de 10 minutos antes de marcar inasistencia.
- Todos los negocios pueden ver su adeudo.
- Envío gratis patrocinado por Coco: conservar la función pero apagada (coco_sponsor_enabled = 0).

## Aprobado el 15-Dic-2026 (sin construir)
- Apartado: 1 hora de gracia tras reservar para cancelar y recuperarlo, si faltan más de 2 horas para la cita.
- Negocio que cancela una cita con menos de 24 h paga la cuota; 3 veces en 30 días se suspende hasta revisión (reemplaza el cargo actual).
- Cobranza: corte cada lunes, 7 días para pagar por SPEI subiendo comprobante, el admin aprueba; vencido deja de verse y no recibe pedidos nuevos (termina los que tiene); al aprobar se reactiva solo; menos de $50 se acumula.
- Mandados y fletes: se cobra al repartidor el 10 % de la tarifa final (incluye contraoferta, no el dinero adelantado). app-driver tendrá pantalla de adeudo y comprobantes; misma cobranza; vencido no puede ponerse en línea. 3 meses gratis también para repartidores.
- Cancelar un pedido ya aceptado: 3 gratis al mes por negocio, desde la cuarta la cuota; sin excepciones por producto agotado. No paga si cancela el cliente, vence solo, se rechaza antes de aceptar o ningún repartidor lo tomó.
- Cita o pedido sin cerrar: a las 24 h se cierra como realizado y se cobra, salvo cancelación o inasistencia. Preguntar al cliente si recibió lo cancelado y mostrar alertas en app-admin.
- Fletes: el cliente llena qué y cuántas cosas grandes, 1 a 3 fotos obligatorias, carga/descarga y ayudante, escaleras o pisos; el repartidor lo ve antes de aceptar o contraofertar.
- Carga que no coincide: para cancelar sin comisión el repartidor debe reportar al cliente con foto; el admin revisa; si no procede, el repartidor paga el 10 %.
- Soltar mandado: 3 gratis al mes por repartidor, desde la cuarta paga el 10 %.
- Mandado Con espera: 20 min incluidos, $10 por cada 10 min extra (bloque iniciado), tope 60 min; los tres valores ajustables en app-admin. El 10 % se calcula sobre tarifa más espera.
- Protección del cliente: elige al pedir su límite de espera (20, 30, 40 o 60) y el repartidor lo ve antes de aceptar; pasar del límite requiere su aprobación (sin respuesta no hay extra y el repartidor puede retirarse); puede detener la espera; recibe aviso al empezar y antes de agotar lo incluido; el repartidor sube foto al llegar; la hora la pone el servidor y se guarda ubicación si está activa; el cliente puede reportar y, si procede, se quita el extra y se sanciona.

## Huecos abiertos
- Migración `20260101016800_errand_close_driver_debt` (probada en local y aplicada en remoto): el mandado guarda cuándo lo toman, así se cierra y cobra a las 24 h (aviso ~2 h antes); un repartidor con adeudo no puede eliminar su cuenta.
- Migración `20260101016900_mutual_cancel_no_show` (probada en local y aplicada en remoto): la cancelación de común acuerdo cuenta como del negocio; la inasistencia sin apartado no se cobra, el cliente puede decir que sí asistió y sale en Alertas del admin.
- Decidido (19-Dic-2026, migración `17400`): envío aceptado que no sale en 24 h se cancela solo (aviso ~2 h antes). Sin asignar ni intentar ofrecerlo cuenta como cancelación del negocio; si lo intentó y nadie lo tomó o no había nadie disponible no cuenta, tampoco al cancelarlo a mano sin oferta en curso (confirmado por el dueño). El cliente puede decir «Sí lo recibí» desde 1 h: se marca entregado y se cobra. El negocio ve «No hay repartidores en línea» y confirma antes de aceptar así.
- Un negocio puede evitar la cuota: cancelar el pedido y entregarlo por fuera, o no marcar la cita como realizada.
- Facturas (CFDI) e impuestos: confirmar con un contador antes de cobrar.
- Términos y condiciones deben decir cuota, cobranza, suspensión y reglas de cancelación.
- Falta la cuenta bancaria (CLABE) de Coco que verá el negocio.
- A futuro: ofertas segmentadas para clientes frecuentes.

## Pendiente de Etapa 3
- [ ] Publicar los términos de coco-web (rama `feat/terminos-monetizacion`).
- [ ] Capturar fecha de apertura y CLABE en app-admin.
- [x] Migraciones 12100 a 12800 aplicadas en la base remota.
- [ ] Probar en dispositivos.

## Pendientes antes de abrir (no olvidar)
- Prueba cerrada de Google Play si la cuenta la requiere; Supabase Pro (respaldos).
- Migraciones 12100 y 12200 aplicadas en remoto.
- Revisar textos legales, número de WhatsApp de soporte y PLAY_URL del enlace de compartir.
- Vercel Hobby (zona gris).

## Costos y simulación (19-Dic-2026)

Simulación hecha con la cuota fija anterior; sirve para los costos, no para los ingresos.

Recurrentes (dólar a ~$20.10): Supabase Pro 25 USD/mes, Apple Developer 99 USD/año, dominio ~17 USD/año ≈ **$700 MXN/mes** (apuntar a $800). Único: Google Play 25 USD. Según uso: Resend, Vercel (el plan gratis no es comercial) o Cloudflare, Expo EAS, Mapbox. Aparte: comisión de Mercado Pago por cobro, contador y CFDI, IVA e ISR, revisión legal, marca en IMPI, SMS si se activa, línea de soporte. Precios de referencia: confirmar antes de presupuestar.

Con la cuota vigente (ejemplo de 10 negocios chicos, 4 medianos y 1 grande): unos $7,000 al mes, contra $700–2,300 de costos.

Riesgos de pasar al camino B: 100 correos diarios de Resend al lanzar y descarga de fotos (250 GB/mes en Supabase Pro). El tope de gasto de Supabase viene activado: al pasar un límite corta el servicio en vez de cobrar. Para evitarlo: reducir fotos al subirlas y guardarlas en el teléfono, promover el acceso con Google y GPS en precisión media. Los 3 meses sin comisión se pagan de bolsillo.

Mapbox: la geocodificación gratis es solo la temporal; revisar antes de abrir que no se esté guardando su resultado de forma permanente.

### Decidido (19-Dic-2026): quién paga las comisiones de tarjeta
La comisión completa de Mercado Pago de pedidos y mandados la paga quien cobra (negocio o repartidor, que deciden si aceptan tarjeta). En el adeudo, el negocio o repartidor elige SPEI o tarjeta y esa comisión sí la asume Coco (~$6.66 en $50, ~$27.31 en $560). No se cobra recargo al cliente ni compra mínima (Profeco). Con esto, un pedido con tarjeta deja a Coco la misma cuota que en efectivo. La cuota quedó definida el 20-Dic-2026 (arriba).

## Pendiente antes de abrir (20-Dic-2026)
- Respaldos (Supabase Pro) y, si la cuenta lo requiere, la prueba cerrada de Google Play.
- Abogado y contador: repartidores, IVA y términos.
- Contracargos (migración `17400`): con `settled` de Mercado Pago se cargan solos (PIN confirmado: Coco; repartidor propio, o PIN liberado y la ubicación muestra que llegó: negocio). Repartidor independiente sin ubicación, mandados y pedidos no entregados los decide el admin en app-admin → Pagos con tarjeta, igual que las disputas sin resultado claro. Regla en términos y evidencia en app-admin → Pedidos (`17300`). Falta probarlo con un contracargo real de Mercado Pago antes de confiar en él.

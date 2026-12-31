# Lineamiento gráfico: web y tablet/iPad

Aplica a las cuatro apps. El teléfono es el producto principal y **no cambia**: todo lo de aquí va detrás de
`useIsTablet` o `useIsWide`. Los bocetos están en `diseno/web/<app>/` y el avance en `diseno/web/PROGRESO.md`.

## Cuándo aplica

| Gancho (`shared/hooks/useIsTablet`) | Verdadero | Uso |
| --- | --- | --- |
| `useIsTablet()` | lado corto ≥ 600 | rejillas, columnas, contenido centrado |
| `useIsWide()` | ancho ≥ 1024, alto ≥ 600 y horizontal | barra arriba, paneles laterales |

- Un teléfono nunca cumple ninguno, ni girado.
- Girar la tablet no debe volver a montar la pantalla: cambia estilos o usa un envoltorio que se quede.
- `supportsTablet` de iOS sigue en `false` hasta probar en un iPad.

## Anchos

`PAGE` en `shared/components/WideLayout.tsx`. El contenido va centrado; nunca de orilla a orilla en un monitor.

| Nombre | Ancho | Para |
| --- | --- | --- |
| `narrow` | 720 | listas y formularios de una columna |
| `split` | 1080 | dos columnas (contenido y resumen, menú y sección) |
| `grid` | 1200 | rejillas de tarjetas y catálogo |
| `full` | 1440 | Inicio y la página de un negocio (alineadas con la barra de arriba; «Tu pedido» mide 360) |

## Piezas (usar estas, no dibujar otras)

- `PageColumn`: centra con un ancho máximo. En teléfono no agrega nada.
- `Split` + `Dock`: el contenido a la izquierda; el pie fijo se vuelve una tarjeta a la derecha (360) en pantalla
  ancha, con el resumen y el botón principal juntos.
- `PageTitle`: título de una pestaña en pantalla ancha (la barra de arriba ya trae logo y campana).
- `TopBar` + `TopBarLayout`: la barra de arriba. Cada app pone sus pestañas en `components/TopNav.tsx` y **oculta la
  barra flotante** en pantalla ancha (`tabBar={(props) => wide ? null : …}`), o el contenido queda tapado.
- `ProfileShell` (`components/profile`): el menú del perfil (o «Más») a la izquierda y la sección a la derecha. En el
  mismo archivo, `useSectionOptions` (cada pantalla del menú en el navegador) y `useMenuScroll` (el `ScrollView` del menú).
- `BottomInset`: va una vez en cada `App.tsx`; en tablet reserva la barra de Android o el indicador de iPad para
  todas las pantallas. Lo que se dibuja en un modal o se mide contra la pantalla usa `useWindowInsets`.
- `AuthFrame` + `AuthHeader`: acceso, registro, recuperar contraseña y confirmar correo.
- `MapSheet`: en pantalla ancha, mapa completo y panel a la derecha en vez de hoja deslizable.
- `OrderColumns` (detalle de pedido), `FormColumns` (formularios).
- Para una pantalla que solo necesita centrarse, `layout` en el navegador (ver `MainNavigator`), sin tocarla.

## Reglas

1. **Navegación**: en pantalla ancha, barra arriba (logo, dirección o negocio, buscador, secciones, campana,
   acción principal). En tablet vertical se queda la barra de pestañas flotante.
2. **Sin encabezado repetido**: con barra arriba, una pestaña usa `PageTitle`, no `TabHeader`.
3. **Tarjetas en rejilla**: listas → 2 columnas; opciones para elegir (tipos de mandado) → 4 en horizontal y
   2 en vertical. Mismo marco de siempre: borde 1, `borderLight`, radio `lg`.
4. **Botón principal**: nunca de orilla a orilla. En pantalla ancha va en la tarjeta lateral o abajo a la derecha
   de su bloque. Botones lado a lado, no apilados; la excepción es una tarjeta lateral angosta («Tu pedido»), donde
   cada botón usa todo el ancho y va uno bajo otro: un botón mide lo mismo haya uno o dos.
5. **Resumen y dinero**: siempre visibles al lado mientras se llena el formulario. En la página de un negocio solo
   se ve el carrito de la pestaña abierta (Productos o Servicios), porque se pagan por separado.
6. **Perfil**: menú fijo a la izquierda (380) y la sección a la derecha. Al elegir una opción solo cambia la derecha:
   sin animación, sin flecha de regreso (salvo al llegar desde otro lado, o `step` en `ScreenHeader` para un paso
   interno) y el menú conserva su posición. Notificaciones se abre igual, junto al menú.
   Las pantallas internas de una sección (agregar o editar) también van junto al menú, con `step` en su
   `ScreenHeader` para conservar la flecha.
   Las partes de una misma cosa van como pestañas en el panel derecho (negocio: Información, Zonas,
   Horarios, `BusinessSections`), no en un menú emergente. Abrir o cerrar es un
   interruptor en la línea del nombre. Los formularios dentro del menú van a una columna.
   Agregar algo desde una sección abre una página ahí mismo, con flecha, no una hoja inferior (`AddZonesSheet`
   ya lo hace: la pantalla la devuelve en su lugar en tablet).
   El botón principal de una sección va abajo, en la barra con divisor (`FloatingSaveButton`, o
   `FloatingButton bar`); no dentro de la lista ni junto al título. Excepción: en Catálogo, el «Nuevo …» de la pestaña
   abierta va en el encabezado, a la derecha de «Vista previa» (`HeaderActionContext`).
   Los diálogos y selectores al centro miden máximo 480 (`AnimatedModal`); las hojas inferiores, 640. Ambos llevan borde `borderStrong` y el mismo velo del fondo (no se pasa uno propio). Dentro de un modal el alto máximo va en puntos (`useWindowDimensions`), nunca en %: se mide contra el propio modal y deja un hueco transparente.
   El fondo de una pantalla es `backgroundLight`; `surfaceLight` es solo para tarjetas y barras (en oscuro no son iguales).
   El aviso de un formulario sin barra fija (`BottomNotice`) sale arriba, como el toast, sin mover nada.
   La campana (`NotificationBell`) no navega: en tablet y computadora despliega los avisos en un panel bajo ella.
   El carrito y «Por agendar» del cliente son igual (`HeaderMenu`): solo icono y número, siempre presentes junto a la
   campana, con un panel y un botón a la pantalla completa. No hay píldora flotante en tablet.
7. **Acceso**: panel de marca con decoración wixárika solo en horizontal; en vertical se quita. El slogan cambia
   por app: cliente «Pídelo, lo llevamos.», negocios «Publícalo, te lo piden.», repartidor «Llévalo, gánalo.»; administración no lleva.
8. Mismos colores, letra y controles que en teléfono. En tablet la letra escala 1.25.
9. **Web**: un `ScrollView` horizontal encima de una lista necesita `flexShrink: 0`, o se aplasta hasta no verse.
10. **Inicio del cliente**: tarjetas siempre grandes, también en el teléfono.
11. **Alto**: nada con alto fijo mayor de lo que cabe en 600 (p. ej. el mapa de una dirección usa el alto de la ventana).
12. **Buscador del cliente** (`components/HomeSearch`): tocarlo abre sugerencias (negocios, productos y «Buscar …»).
    En teléfono es una página con categorías y búsquedas recientes; en tablet y computadora un panel (alto máximo 560, categorías como botones) que baja desde el
    campo, con pestañas por categoría.

## Cómo revisar

Capturar en 390×844, 820×1180, 1180×820 y 1920×950. La de teléfono se compara antes y después: debe quedar igual.
En tablet horizontal, además, 1024×600 bajando hasta el final: nada debe quedar bajo la barra del sistema (48).

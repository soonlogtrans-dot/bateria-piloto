# Batería piloto — web (v0.6)

Versión web de los cuestionarios del **Kit Piloto v0.2 / Entrega Completa v0.3** de la Batería de Evaluación.

**Sitio:** https://soonlogtrans-dot.github.io/bateria-piloto/

## Qué incluye

Los tres cuestionarios suman 135 ítems (25–40 minutos). Antes de comenzar, la persona elige cuáles responder:

| Orden | Cuestionario | Ítems | Puntaje |
|---|---|---:|---|
| 1 | Personalidad · IPIP‑NEO‑120 | 120 | 5 dominios y 30 facetas, medias de 1 a 5 |
| 2 | Bienestar · WHO‑5 | 5 | índice de 0 a 100 |
| 3 | Sentido de vida · MLQ | 10 | Presencia y Búsqueda por separado, 5–35 |

La página se usa a sí misma como aplicación: portada → encuadre con selección → cuestionarios elegidos → resultados. Se puede elegir uno, dos o los tres. Una pregunta por pantalla, sin respuestas obligatorias, con pausa, reanudación, exportación y envío por correo al equipo.

**Alcance de esta publicación:** sólo los tests de personalidad y psicológicos. No incluye los módulos cualitativos del kit ni datos de participantes. El diseño está pensado para no recibir datos personales: no pide nombre ni correo.

## Cómo se usa

1. La persona abre el enlace.
2. Lee el encuadre, elige uno, dos o los tres cuestionarios y marca que participa voluntariamente. Sin al menos un cuestionario elegido no se puede continuar.
3. Responde sólo los cuestionarios elegidos, en el orden de la lista. Puede dejar ítems en blanco.
4. Al final ve únicamente los resultados de los cuestionarios elegidos y toca **«Enviar resultados al equipo»**. La página hace un POST a Formspree (formspree.io) que guarda el envío y reenvía el JSON a **archimistagoogo@gmail.com**.
5. Si no quiere enviar en ese momento, puede **descargar** `resultados-CODIGO.json`, copiar el resumen o imprimirlo.

El código `B-XXXXXX` y el `localStorage` son de cada navegador. La selección queda guardada en el estado local; si se empieza de nuevo se vuelve a la selección completa por defecto. El envío sólo ocurre cuando la persona toca el botón: no se envía nada al terminar automáticamente. Después se muestra «Resultados enviados»; si falla la red, se puede reintentar. El correo que llega al equipo incluye un campo `resultado_json` con exactamente el mismo JSON que el archivo descargable (respuestas crudas, puntajes, faltantes, fechas, código, versión, `pruebasSeleccionadas` y notas). Los cuestionarios no elegidos quedan con arreglos `null`, no figuran como faltantes y no se muestran en los resultados.

## Privacidad

- La página es estática y no tiene backend propio, base de datos, analítica, cookies de terceros ni recursos externos al cargarse.
- Las respuestas se guardan en `localStorage` del dispositivo mientras se responde.
- Al tocar «Enviar resultados al equipo», el paquete se manda por HTTPS a **Formspree** (`formspree.io`, Formspree, Inc.), que guarda una copia en el panel de cuentas del equipo y lo reenvía por correo. Formspree conserva los envíos mientras la cuenta esté activa o según lo descrito en su política de privacidad. El correo del equipo y el servicio son, por tanto, parte del flujo cuando se usa el envío.
- La CSP permite conexiones únicamente a `https://formspree.io` (`connect-src https://formspree.io`); no hay scripts externos. La página declara `no-referrer`, pero el `fetch` de envío fija un referrer de origen de GitHub Pages.
- El envío no es automático al terminar: exige el clic en el botón. La persona también puede descargar el JSON y no enviarlo.
- El hosting es GitHub Pages; como cualquier servidor web, puede registrar la solicitud HTTP. El equipo debe tratar los correos recibidos como datos sensibles y borrarlos cuando ya no los necesite.

El endpoint, el correo mostrado y la URL de la página están en `js/envio.js`. La cuenta de Formspree se gestiona fuera del repo. Si se publica en otro dominio o cambia el correo o el formulario, hay que actualizar esas constantes y la configuración de Formspree, y volver a probar el envío.

## Archivos

```
index.html                 aplicación (una sola página)
css/estilo.css             estilos, responsive y estilos de impresión
js/datos.js                ítems, escalas, facetas y dominios (generado)
js/puntuacion.js           puntuación pura, sin DOM
js/envio.js                armado del paquete y envío a Formspree
js/app.js                  estado local, pantallas y eventos
fuentes/                   Instrument Sans + OFL.txt
pruebas/puntuacion.test.mjs
pruebas/envio.test.mjs
tools/generar_datos.py     extrae ítems y claves del kit original
robots.txt                 noindex para un piloto
```

## Probar localmente

Requiere Node 22 o superior (el código usa módulos ES sin build).

```powershell
node --test
python -m http.server 8080
# abrir http://localhost:8080/
```

No hay paso de compilación ni dependencias de producción.

**Nota sobre el envío:** el formulario de Formspree ya está creado y el correo del equipo está verificado. La interfaz avisa mientras espera y permite reintentar si falla. Si se cambia el correo o se crea otro formulario, hay que actualizar el endpoint en `js/envio.js`. Para procesar un resultado recibido, guardar el contenido de `resultado_json` como archivo `.json` y recalcular los puntajes con `js/puntuacion.js` o con la lógica documentada abajo.

## Puntuación

- **IPIP‑NEO‑120**: ítems inversos `6 − respuesta`; media de los 4 ítems de cada faceta; media de las 6 facetas de cada dominio. Las medias internas no se redondean; se muestra con dos decimales. Si falta un ítem de una faceta, esa faceta queda `null`; si falta una faceta de un dominio, el dominio queda `null`. No se imputa ni prorratea.
- **WHO‑5**: suma de los 5 ítems (0–25) × 4 = índice 0–100. Si falta un ítem no se calcula. Se usa el texto sin modificar.
- **MLQ**: Presencia = ítems 1, 4, 5, 6 y 9 (el 9 se invierte: `8 − respuesta`); Búsqueda = ítems 2, 3, 7, 8 y 10. Cada subescala se anula sola si le falta un ítem.
- No se usan percentiles, puntos de corte, categorías ni baremos bolivianos.

El archivo exportado incluye respuestas crudas (`null` = en blanco), puntajes, faltantes, fechas, código, versión del sitio y notas de escala. La estructura está pensada para que el equipo pueda recalcular todo desde las respuestas.

## Mantener los datos

`js/datos.js` se genera desde el kit local (no editar a mano). Para regenerarlo desde esta carpeta:

```powershell
python tools/generar_datos.py
```

Requiere que existan `../Kit_Piloto_v0.2/10_IPIP-NEO-120_Formulario_v0.2.md`, `11_IPIP-NEO-120_Clave_v0.2.md`, `05_WHO-5_Formulario_v0.2.md`, `06_MLQ_Formulario_v0.2.md` y `../_fuentes/ipip_neo_120_items.json` (los del workspace original). El generador verifica que los 120 textos y las direcciones coincidan con el JSON fuente. Si se retoca un ítem, hay que hacerlo en el kit y regenerar; no cambiar la redacción desde la web.

## Créditos y licencias

Los textos de los instrumentos **no** son propiedad de este proyecto. Se usan con atribución y sin fines comerciales:

- **IPIP‑NEO‑120**: Johnson (2014). Ítems del International Personality Item Pool, de dominio público. Traducción al español (México) de Frez Puente y Ortega Luque. El IPIP no verificó la exactitud de la traducción.
- **WHO‑5**: © Psychiatric Research Unit, WHO Collaborating Center for Mental Health, Frederiksborg General Hospital. Versión española 1998. Publicación OMS 2024, CC BY‑NC‑SA 3.0.
- **MLQ**: © Michael F. Steger. Steger et al. (2006). Versión española de Steger y Zaccagnini. Uso interno no comercial según las condiciones del autor.

El texto completo de atribuciones, límites y privacidad está dentro de la propia página, en «Acerca de». El código de la aplicación está bajo licencia MIT (ver `LICENSE`); esa licencia no se extiende a los textos de los instrumentos ni a la fuente incluida (Instrument Sans, SIL OFL 1.1, ver `fuentes/OFL.txt`).

## Publicación

Repositorio estático pensado para GitHub Pages: rama `main`, raíz del repositorio. `index.html` es la entrada. No hay Actions ni build.

**Antes de aplicar el kit:** el documento del kit pide revisión del psicólogo clínico responsable, con nombre y registro profesional en el encuadre. Esta web es un piloto de los cuestionarios y no reemplaza esa revisión. No se presenta como diagnóstico ni como consulta.

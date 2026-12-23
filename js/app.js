import { DATOS } from "./datos.js";
import {
  ORDEN_PRUEBAS,
  calcularPuntajes,
  contarRespondidas,
  esRespuestaValida,
  faltantesGlobales,
  normalizarSeleccion,
  respuestasVacias,
  totalPreguntas,
} from "./puntuacion.js";
import { CORREO_EQUIPO, enviarPaqueteFormspree } from "./envio.js";

const CLAVE = "bateria-piloto-v1";
const VERSION_ESTADO = 1;
const NEO = DATOS.pruebas.ipip;

const main = document.getElementById("contenido");
const dialogoAcerca = document.getElementById("dialogo-acerca");

let estado = cargarEstado() ?? estadoNuevo();
let vista = vistaInicial();
let revisionActiva = false;
let colaRevision = [];
let indiceRevision = 0;
let almacenamientoOk = probarAlmacenamiento();
let envioEnCurso = false;
let errorEnvio = null;

/* Utilidades ------------------------------------------------------------- */

function ahora() {
  return new Date().toISOString();
}

function esc(texto) {
  return String(texto).replace(/[&<>"']/g, (c) => {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
  });
}

function fmt2(valor) {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) return "Sin datos";
  return valor.toFixed(2).replace(".", ",");
}

function fechaLarga(iso) {
  if (!iso) return "—";
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return "—";
  try {
    return fecha.toLocaleString("es-BO", {
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return fecha.toLocaleString();
  }
}

function nuevoCodigo() {
  const alfabeto = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(6);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let codigo = "";
  for (const byte of bytes) codigo += alfabeto[byte % alfabeto.length];
  return "B-" + codigo;
}

function probarAlmacenamiento() {
  try {
    const k = "__bateria_piloto_prueba__";
    localStorage.setItem(k, "1");
    localStorage.removeItem(k);
    return true;
  } catch {
    return false;
  }
}

function estadoNuevo() {
  const marca = ahora();
  return {
    v: VERSION_ESTADO,
    codigo: nuevoCodigo(),
    creadoEn: marca,
    actualizadoEn: marca,
    consentimientoEn: null,
    iniciadoEn: null,
    finalizadoEn: null,
    respuestas: respuestasVacias(),
    cursor: null,
    envio: null,
    seleccion: [...ORDEN_PRUEBAS],
  };
}

function normalizarEstado(datos) {
  if (!datos || datos.v !== VERSION_ESTADO || typeof datos !== "object") return null;
  const base = estadoNuevo();
  if (typeof datos.codigo === "string" && /^B-[A-Z0-9]{6}$/.test(datos.codigo)) base.codigo = datos.codigo;
  if (typeof datos.creadoEn === "string") base.creadoEn = datos.creadoEn;
  if (typeof datos.actualizadoEn === "string") base.actualizadoEn = datos.actualizadoEn;
  if (typeof datos.consentimientoEn === "string") base.consentimientoEn = datos.consentimientoEn;
  if (typeof datos.iniciadoEn === "string") base.iniciadoEn = datos.iniciadoEn;
  base.seleccion = normalizarSeleccion(datos.seleccion);

  for (const prueba of ORDEN_PRUEBAS) {
    const original = Array.isArray(datos.respuestas?.[prueba]) ? datos.respuestas[prueba] : [];
    const largo = DATOS.pruebas[prueba].items.length;
    for (let i = 0; i < largo; i++) {
      const valor = original[i];
      base.respuestas[prueba][i] = esRespuestaValida(prueba, valor) ? valor : null;
    }
  }

  if (base.consentimientoEn) {
    if (!base.iniciadoEn) base.iniciadoEn = base.consentimientoEn;
    const c = datos.cursor;
    if (
      c &&
      ORDEN_PRUEBAS.includes(c.prueba) &&
      Number.isInteger(c.indice) &&
      c.indice >= 0 &&
      c.indice < DATOS.pruebas[c.prueba].items.length &&
      (c.fase === "intro" || c.fase === "pregunta")
    ) {
      base.cursor = { prueba: c.prueba, indice: c.fase === "intro" ? 0 : c.indice, fase: c.fase };
    }
    if (typeof datos.finalizadoEn === "string") {
      base.finalizadoEn = datos.finalizadoEn;
      base.cursor = null;
      if (
        datos.envio &&
        datos.envio.estado === "enviado" &&
        typeof datos.envio.fecha === "string" &&
        !Number.isNaN(Date.parse(datos.envio.fecha))
      ) {
        base.envio = { estado: "enviado", fecha: datos.envio.fecha };
      }
    }
  }
  return base;
}

function cargarEstado() {
  try {
    const crudo = localStorage.getItem(CLAVE);
    if (!crudo) return null;
    return normalizarEstado(JSON.parse(crudo));
  } catch {
    return null;
  }
}

function guardar() {
  estado.actualizadoEn = ahora();
  try {
    localStorage.setItem(CLAVE, JSON.stringify(estado));
    almacenamientoOk = true;
  } catch {
    almacenamientoOk = false;
  }
}

function vistaInicial() {
  if (!estado.consentimientoEn) return "inicio";
  if (estado.finalizadoEn) return "resultados";
  if (estado.cursor) return "prueba";
  return "inicio";
}

function seleccionActual() {
  return normalizarSeleccion(estado.seleccion);
}

function totalElegido() {
  return totalPreguntas(seleccionActual());
}

function textoSeleccion(seleccion) {
  if (!seleccion.length) return "Elegí al menos un cuestionario para continuar.";
  if (seleccion.length === ORDEN_PRUEBAS.length) return "Elegiste los tres cuestionarios.";
  const nombres = seleccion.map((id) => DATOS.pruebas[id].nombre);
  return `Elegiste ${seleccion.length} de 3: ${nombres.join(" y ")}.`;
}

function numeroGlobal(prueba, indice) {
  let antes = 0;
  for (const id of seleccionActual()) {
    if (id === prueba) break;
    antes += DATOS.pruebas[id].items.length;
  }
  return antes + indice + 1;
}

function avisoAlmacenamiento() {
  if (almacenamientoOk) return "";
  return (
    '<p class="aviso-almacenamiento" role="alert">Tu navegador no está permitiendo guardar los datos. ' +
    "Podés responder igual, pero si cerraste o recargaste la página vas a perder lo que hayas contestado.</p>"
  );
}

function actualizarTitulo() {
  let titulo = "Batería de evaluación · Piloto";
  if (vista === "consentimiento") titulo = "Antes de empezar · Batería de evaluación";
  if (vista === "prueba" && estado.cursor) {
    const p = DATOS.pruebas[estado.cursor.prueba];
    if (estado.cursor.fase === "intro") {
      titulo = `${p.nombre} · ${p.instrumento} · Batería de evaluación`;
    } else {
      titulo = `Pregunta ${estado.cursor.indice + 1} de ${p.items.length} · ${p.nombre} · Batería de evaluación`;
    }
  }
  if (vista === "resultados") titulo = "Tus resultados · Batería de evaluación";
  document.title = titulo;
}

/* Vistas ----------------------------------------------------------------- */

function renderInicio() {
  const seleccion = seleccionActual();
  const total = totalElegido();
  const respondidas = contarRespondidas(estado.respuestas, seleccion);
  const enCurso = Boolean(estado.consentimientoEn && !estado.finalizadoEn && estado.cursor);
  const terminado = Boolean(estado.finalizadoEn);
  const detalleElegidos = seleccion.length < ORDEN_PRUEBAS.length ? ` Elegiste ${seleccion.length} de 3 cuestionarios.` : "";

  let accionPrincipal;
  let notaAvance = "";
  if (terminado) {
    accionPrincipal = '<button class="boton boton--primario" type="button" data-accion="ver-resultados">Ver mis resultados</button>';
    notaAvance = `<p class="avance-pausa">Cuestionarios completados · ${respondidas} de ${total} respuestas.${detalleElegidos}</p>`;
  } else if (enCurso) {
    accionPrincipal = '<button class="boton boton--primario" type="button" data-accion="continuar">Continuar</button>';
    notaAvance = `<p class="avance-pausa">Vas ${respondidas} de ${total} respuestas.${detalleElegidos} Podés seguir donde dejaste.</p>`;
  } else {
    accionPrincipal = '<button class="boton boton--primario" type="button" data-accion="empezar">Comenzar</button>';
  }

  const instrumentos = ORDEN_PRUEBAS.map((id) => {
    const p = DATOS.pruebas[id];
    return `
      <li class="instrumento">
        <span class="instrumento__num" aria-hidden="true">0${p.orden}</span>
        <div class="instrumento__cuerpo">
          <p class="instrumento__nombre">${esc(p.nombre)}</p>
          <p class="instrumento__desc">${esc(p.resumen)}</p>
        </div>
        <p class="instrumento__meta"><strong>${esc(p.instrumento)}</strong><br><span class="meta-separador">${esc(p.tiempo)}</span></p>
      </li>`;
  }).join("");

  const accionSecundaria =
    enCurso || terminado
      ? '<div class="acciones" id="acciones-secundarias"><button class="boton--texto" type="button" data-accion="borrar">Borrar mis respuestas y volver a empezar</button></div>'
      : "";

  main.innerHTML = `
    <div class="vista">
      ${avisoAlmacenamiento()}
      <section class="portada">
        <div class="portada__texto">
          <p class="antetitulo">Evaluación · piloto voluntario</p>
          <h1>Tres cuestionarios, un rato para vos.</h1>
          <p class="entradilla">Personalidad, bienestar y sentido de vida. Elegí uno, dos o los tres; tus respuestas ayudan a poner a prueba esta batería de evaluación.</p>
          <div class="acciones">
            ${accionPrincipal}
            <span class="nota-acciones">Vos elegís cuáles responder.</span>
          </div>
          ${notaAvance}
          ${accionSecundaria}
        </div>
        <aside class="portada__sello" aria-hidden="true">
          <span class="sello__num">3</span>
          <span class="sello__texto">cuestionarios</span>
        </aside>
      </section>

      <section class="lista-instrumentos" aria-labelledby="titulo-instrumentos">
        <h2 id="titulo-instrumentos" class="visualmente-oculto">Qué vas a responder</h2>
        <ol class="instrumentos">${instrumentos}</ol>
      </section>

      <section class="aviso-privacidad" aria-label="Privacidad">
        <h2 class="aviso-privacidad__titulo">Vos decidís cuándo enviarlas.</h2>
        <p class="aviso-privacidad__texto">Mientras respondés, se guardan sólo en este navegador. Al terminar podés enviarlas al equipo con un clic: el envío pasa por Formspree y llega a ${esc(CORREO_EQUIPO)}. También podés descargarlas.</p>
      </section>
      <p class="letra-chica">No es un diagnóstico ni una consulta psicológica. Si necesitás ayuda urgente, acudí a un servicio de emergencia o a un profesional de salud.</p>
    </div>`;
}

function renderConsentimiento() {
  const seleccion = seleccionActual();
  const opciones = ORDEN_PRUEBAS.map((id) => {
    const p = DATOS.pruebas[id];
    const marcada = seleccion.includes(id) ? "checked" : "";
    return `<label class="prueba-elegible" for="elige-${esc(id)}">
      <input type="checkbox" id="elige-${esc(id)}" data-elegir-prueba="${esc(id)}" ${marcada}>
      <span class="prueba-elegible__cuerpo">
        <span class="prueba-elegible__nombre">${esc(p.nombre)}</span>
        <span class="prueba-elegible__meta">${esc(p.instrumento)} · ${p.items.length} preguntas · ${esc(p.tiempo)}</span>
      </span>
    </label>`;
  }).join("");

  main.innerHTML = `
    <div class="vista encuadre">
      ${avisoAlmacenamiento()}
      <p class="antetitulo">Antes de empezar</p>
      <h1>Un encuadre claro.</h1>
      <p class="entradilla">Podés elegir cuáles de estos tres cuestionarios responder. Leé con atención estas condiciones:</p>
      <ul class="lista-clara">
        <li><p><strong>Es voluntario.</strong> Podés cerrar la página cuando quieras o dejar preguntas en blanco.</p></li>
        <li><p><strong>No es un diagnóstico.</strong> Los puntajes son descriptivos y no reemplazan una consulta con un profesional de salud.</p></li>
        <li><p><strong>Podés pausar y continuar.</strong> Tus respuestas se guardan automáticamente en este dispositivo.</p></li>
        <li><p><strong>Los resultados son para el equipo.</strong> Al terminar podés enviarlos con un botón: el envío usa Formspree, un servicio externo que guarda una copia en el panel del equipo y la reenvía al correo. También podés descargarlo. Si no tocás el botón, nada sale de este dispositivo.</p></li>
        <li><p><strong>Podés pedir que se borren.</strong> El botón «Borrar mis respuestas» elimina lo guardado en este navegador.</p></li>
        <li><p><strong>No es atención de urgencia.</strong> Si estás en crisis, acudí a un servicio de emergencia o a un profesional de salud.</p></li>
      </ul>
      <fieldset class="elegir-pruebas" aria-describedby="ayuda-eleccion elegir-estado">
        <legend>¿Cuáles querés responder?</legend>
        <p class="elegir-pruebas__ayuda" id="ayuda-eleccion">Elegí uno, dos o los tres. La selección se puede cambiar acá antes de comenzar.</p>
        <div class="elegir-pruebas__opciones">${opciones}</div>
        <p class="elegir-pruebas__estado" id="elegir-estado" role="status">${esc(textoSeleccion(seleccion))}</p>
      </fieldset>
      <label class="casilla" for="acepto">
        <input type="checkbox" id="acepto" name="acepto">
        <span>Leí y entiendo lo anterior. Quiero participar de forma voluntaria.</span>
      </label>
      <div class="acciones">
        <button class="boton boton--primario" id="boton-aceptar" type="button" data-accion="aceptar" disabled>Continuar</button>
        <button class="boton--texto" type="button" data-accion="volver">Volver</button>
      </div>
      <p class="letra-chica">Los límites, las fuentes y las licencias de cada instrumento están en <button class="boton--texto" type="button" data-abrir-acerca>Acerca de</button>.</p>
    </div>`;
}

function renderIntro() {
  const cursor = estado.cursor;
  const prueba = DATOS.pruebas[cursor.prueba];
  const seleccion = seleccionActual();
  const paso = seleccion.indexOf(cursor.prueba) + 1;
  const instrucciones = prueba.intro.map((p) => `<p>${esc(p)}</p>`).join("");
  const escala = prueba.escala
    .map((o) => `<li><span class="escala-referencia__num">${esc(o.valor)}</span><span>${esc(o.etiqueta)}</span></li>`)
    .join("");

  main.innerHTML = `
    <div class="vista prueba">
      ${avisoAlmacenamiento()}
      <div class="barra-paso">
        <p class="antetitulo">Cuestionario ${paso} de ${seleccion.length}</p>
        <button class="boton--texto" type="button" data-accion="pausar">Pausar</button>
      </div>
      <h1>${esc(prueba.nombre)}.</h1>
      <p class="subtitulo-instrumento">${esc(prueba.instrumento)} · ${prueba.items.length} preguntas · ${esc(prueba.tiempo)}</p>
      <div class="instrucciones">${instrucciones}</div>
      <ul class="escala-referencia" aria-label="Opciones de respuesta">${escala}</ul>
      <div class="acciones">
        <button class="boton boton--primario" type="button" data-accion="comenzar-prueba">Comenzar</button>
      </div>
      <p class="letra-chica">Si una pregunta no aplica o preferís no contestarla, podés dejarla en blanco y seguir. Tus respuestas se guardan en este dispositivo a medida que avanzás.</p>
    </div>`;
}

function rangoDeValores(prueba) {
  const valores = prueba.escala.map((o) => o.valor);
  const min = Math.min(...valores);
  const max = Math.max(...valores);
  return min === max ? String(min) : `${min} a ${max}`;
}

function renderPregunta() {
  const cursor = estado.cursor;
  const prueba = DATOS.pruebas[cursor.prueba];
  const totalPrueba = prueba.items.length;
  const totalBateria = totalElegido();
  const item = prueba.items[cursor.indice];
  const actual = estado.respuestas[cursor.prueba][cursor.indice];
  const global = numeroGlobal(cursor.prueba, cursor.indice);
  const porcentaje = Math.round((global / totalBateria) * 100);
  const tipo = cursor.prueba === "who5" ? "Pregunta" : "Afirmación";
  const opciones = prueba.escala
    .map((o) => {
      const marcada = actual === o.valor ? "checked" : "";
      return `<label class="opcion">
        <input type="radio" name="respuesta" value="${o.valor}" ${marcada}>
        <span class="opcion__cuerpo">
          <span class="opcion__numero" aria-hidden="true">${esc(o.valor)}</span>
          <span class="opcion__texto">${esc(o.etiqueta)}</span>
        </span>
      </label>`;
    })
    .join("");

  const contexto = prueba.contexto ? `<p class="contexto">${esc(prueba.contexto)}</p>` : "";
  const botonDerecha = revisionActiva
    ? '<button class="boton--texto" type="button" data-accion="salir-revision">Volver a resultados</button>'
    : '<button class="boton--texto" type="button" data-accion="pausar">Pausar</button>';
  const botonAnterior = revisionActiva
    ? ""
    : '<button class="boton--texto" type="button" data-accion="anterior">Anterior</button>';
  const textoDejar = actual === null ? "Dejar en blanco y seguir" : "Borrar respuesta y seguir";
  const marcaRevision = revisionActiva ? " · Revisando pendientes" : "";

  main.innerHTML = `
    <div class="vista prueba" data-prueba="${esc(cursor.prueba)}">
      ${avisoAlmacenamiento()}
      <div class="cabecera-pregunta">
        <p class="cabecera-pregunta__nombre">${esc(prueba.nombre)} <span>· ${esc(prueba.instrumento)}</span></p>
        ${botonDerecha}
      </div>
      <div class="progreso">
        <div class="progreso__riel" role="progressbar" aria-label="Progreso de la batería" aria-valuemin="1" aria-valuemax="${totalBateria}" aria-valuenow="${global}">
          <span class="progreso__relleno" style="width: ${((global / totalBateria) * 100).toFixed(2)}%"></span>
        </div>
        <p class="progreso__datos"><span>Pregunta ${global} de ${totalBateria}${marcaRevision}</span><span>${porcentaje} %</span></p>
      </div>
      ${contexto}
      <fieldset class="campo-pregunta" aria-labelledby="enunciado" aria-describedby="ayuda-escala">
        <legend class="visualmente-oculto">${tipo} ${cursor.indice + 1} de ${totalPrueba}</legend>
        <p class="pregunta__numero" aria-hidden="true">${tipo} ${cursor.indice + 1} de ${totalPrueba}</p>
        <h1 class="enunciado" id="enunciado" tabindex="-1">${esc(item.texto)}</h1>
        <p id="ayuda-escala" class="visualmente-oculto">Elegí una respuesta entre ${rangoDeValores(prueba)}. Las teclas numéricas también eligen una opción.</p>
        <div class="opciones">${opciones}</div>
      </fieldset>
      <div class="acciones-pregunta">
        ${botonAnterior}
        <button class="boton--texto enlace-blanco" type="button" data-accion="saltar" id="boton-saltar">${textoDejar}</button>
        <button class="boton boton--primario" type="button" data-accion="siguiente" id="boton-siguiente" ${actual === null ? "disabled" : ""}>Siguiente</button>
      </div>
      <p class="pista-teclado">Con el teclado: las teclas ${rangoDeValores(prueba)} eligen una respuesta; Enter avanza.</p>
      <p class="letra-chica guardado">Las respuestas se guardan automáticamente en este dispositivo.</p>
    </div>`;
}

function medidorNeo(valor, clase = "") {
  const porcentaje = valor === null ? 0 : Math.max(0, Math.min(100, ((valor - 1) / 4) * 100));
  return `<div class="medidor ${clase}" aria-hidden="true"><span class="medidor__relleno" style="width: ${porcentaje.toFixed(1)}%"></span></div>`;
}

function bloqueDominioNeo(dominio, puntajes) {
  const valorDominio = puntajes.dominios[dominio.id];
  const textoDominio =
    valorDominio === null
      ? '<span aria-hidden="true">—</span><span class="visualmente-oculto">Sin datos completos</span>'
      : fmt2(valorDominio);
  const facetas = dominio.facetas
    .map((id) => {
      const faceta = NEO.facetas.find((f) => f.id === id);
      const valor = puntajes.facetas[id];
      const textoValor =
        valor === null
          ? '<span aria-hidden="true">—</span><span class="visualmente-oculto">Sin datos</span>'
          : fmt2(valor);
      return `<li class="faceta ${valor === null ? "faceta--vacia" : ""}">
        <span class="faceta__nombre">${esc(faceta.nombre)}</span>
        ${medidorNeo(valor, "medidor--facetas")}
        <span class="faceta__valor">${textoValor}</span>
      </li>`;
    })
    .join("");
  return `<article class="dominio">
      <div class="dominio__cabecera">
        <h3>${esc(dominio.nombre)}</h3>
        <p class="dominio__valor">${textoDominio}<span> / 5</span></p>
      </div>
      ${medidorNeo(valorDominio)}
      <ul class="facetas">${facetas}</ul>
    </article>`;
}

function renderResultados() {
  const seleccion = seleccionActual();
  const puntajes = calcularPuntajes(estado.respuestas);
  const faltan = faltantesGlobales(estado.respuestas, seleccion);
  const respondidas = contarRespondidas(estado.respuestas, seleccion);
  const p = puntajes;
  const fecha = fechaLarga(estado.finalizadoEn ?? ahora());

  const dominiosHtml = NEO.dominios.map((d) => bloqueDominioNeo(d, p.ipip)).join("");

  const whoNumero = p.who5.indice === null ? "—" : String(p.who5.indice);
  const whoPie =
    p.who5.indice === null
      ? "Faltan respuestas para calcular el índice."
      : "Índice de bienestar percibido en las últimas dos semanas.";
  const whoAncho = p.who5.indice === null ? 0 : p.who5.indice;

  const presencia = p.mlq.presencia === null ? "—" : String(p.mlq.presencia);
  const busqueda = p.mlq.busqueda === null ? "—" : String(p.mlq.busqueda);
  const anchoPresencia = p.mlq.presencia === null ? 0 : (p.mlq.presencia / 35) * 100;
  const anchoBusqueda = p.mlq.busqueda === null ? 0 : (p.mlq.busqueda / 35) * 100;

  const avisoFaltan =
    faltan.length > 0
      ? `<div class="aviso-faltan">
          <p><strong>${faltan.length === 1 ? "Falta 1 respuesta." : `Faltan ${faltan.length} respuestas.`}</strong> Las facetas o índices que dependen de ellas quedan sin calcular. Podés completarlas ahora, o enviar y descargar el resultado así como está.</p>
          <button class="boton boton--secundario" type="button" data-accion="completar-faltantes">Completar las que faltan</button>
        </div>`
      : "";

  const enviado = estado.envio?.estado === "enviado";
  const bloqueEnvio = enviado
    ? `<section class="envio envio--hecho" id="envio" aria-labelledby="titulo-envio">
        <div class="envio__texto">
          <p class="antetitulo">Envío al equipo</p>
          <h2 id="titulo-envio" tabindex="-1">Resultados enviados.</h2>
          <p>Se envió una copia a <strong>${esc(CORREO_EQUIPO)}</strong> el ${esc(fechaLarga(estado.envio.fecha))}.</p>
          <p class="envio__estado" id="estado-envio" role="status"></p>
        </div>
        <div class="envio__accion">
          <button class="boton boton--secundario" type="button" data-accion="enviar" id="boton-enviar">Reenviar</button>
        </div>
      </section>`
    : `<section class="envio" id="envio" aria-labelledby="titulo-envio">
        <div class="envio__texto">
          <p class="antetitulo">Envío al equipo</p>
          <h2 id="titulo-envio" tabindex="-1">Enviá tus resultados.</h2>
          <p>Cuando estés conforme con tus respuestas, enviálas a <strong>${esc(CORREO_EQUIPO)}</strong>. El envío usa Formspree y sólo sale de tu dispositivo si tocás el botón. También podés descargar una copia.</p>
          ${errorEnvio ? `<p class="envio__error" role="alert">${esc(errorEnvio)}</p>` : '<p class="envio__estado" id="estado-envio" role="status"></p>'}
        </div>
        <div class="envio__accion">
          <button class="boton boton--primario" type="button" data-accion="enviar" id="boton-enviar">${errorEnvio ? "Reintentar envío" : "Enviar resultados al equipo"}</button>
        </div>
      </section>`;

  const seccionIpip = seleccion.includes("ipip")
    ? `<section class="resultado-seccion" aria-labelledby="titulo-ipip">
        <header class="seccion-cabecera">
          <p class="antetitulo">Personalidad</p>
          <h2 id="titulo-ipip">IPIP‑NEO‑120</h2>
          <p class="seccion-nota">Media de 1 a 5 por faceta y por dominio. No son percentiles ni categorías. No hay baremos bolivianos: son descriptores provisionales.</p>
        </header>
        <div class="dominios">${dominiosHtml}</div>
        <p class="nota-final-seccion">La traducción mexicana al español no está validada en Bolivia y las facetas de Apertura requieren especial cautela. Una media alta sólo indica mayor presencia de lo que mide esa faceta, en tus propias respuestas.</p>
      </section>`
    : "";

  const seccionWho = seleccion.includes("who5")
    ? `<section class="resultado-seccion" aria-labelledby="titulo-who">
        <header class="seccion-cabecera">
          <p class="antetitulo">Bienestar</p>
          <h2 id="titulo-who">WHO‑5</h2>
        </header>
        <div class="puntaje-bienestar">
          <p class="puntaje-bienestar__numero">${whoNumero}<span>/ 100</span></p>
          <p class="puntaje-bienestar__pie">${esc(whoPie)}</p>
        </div>
        <div class="medidor medidor--grande" aria-hidden="true"><span class="medidor__relleno" style="width: ${whoAncho}%"></span></div>
        <p class="seccion-nota">Más alto indica mayor bienestar percibido en las últimas dos semanas. No es un diagnóstico de depresión ni de ningún otro cuadro.</p>
      </section>`
    : "";

  const seccionMlq = seleccion.includes("mlq")
    ? `<section class="resultado-seccion" aria-labelledby="titulo-mlq">
        <header class="seccion-cabecera">
          <p class="antetitulo">Sentido de vida</p>
          <h2 id="titulo-mlq">MLQ</h2>
          <p class="seccion-nota">Dos subescalas que se leen por separado. No son polos opuestos: una búsqueda alta no es un problema.</p>
        </header>
        <div class="mlq-rejilla">
          <div class="mlq-bloque">
            <h3>Presencia de sentido</h3>
            <p class="mlq-bloque__valor">${presencia}<span>/ 35</span></p>
            <div class="medidor" aria-hidden="true"><span class="medidor__relleno" style="width: ${anchoPresencia.toFixed(1)}%"></span></div>
          </div>
          <div class="mlq-bloque">
            <h3>Búsqueda de sentido</h3>
            <p class="mlq-bloque__valor">${busqueda}<span>/ 35</span></p>
            <div class="medidor" aria-hidden="true"><span class="medidor__relleno" style="width: ${anchoBusqueda.toFixed(1)}%"></span></div>
          </div>
        </div>
      </section>`
    : "";

  main.innerHTML = `
    <div class="vista resultados">
      <header class="resultado-cabecera">
        <p class="antetitulo">Fin de la batería</p>
        <h1>Tus resultados.</h1>
        <p class="entradilla">Gracias por participar. Revisá tus resultados y, cuando estés conforme, envialos al equipo. También podés guardar una copia.</p>
        <p class="meta-archivo">Código <strong>${esc(estado.codigo)}</strong> · ${seleccion.length} de 3 cuestionarios · ${respondidas} de ${totalElegido()} respuestas · finalizado el ${esc(fecha)}</p>
        ${avisoFaltan}
        ${bloqueEnvio}
        <div class="acciones-archivo">
          <button class="boton boton--secundario" type="button" data-accion="descargar">Descargar resultados (.json)</button>
          <button class="boton boton--secundario" type="button" data-accion="copiar">Copiar resumen</button>
          <button class="boton boton--secundario" type="button" data-accion="imprimir">Imprimir o guardar PDF</button>
        </div>
        <p class="estado-acciones" id="estado-acciones" role="status"></p>
      </header>

      ${seccionIpip}
      ${seccionWho}
      ${seccionMlq}

      <section class="como-leer" aria-labelledby="titulo-como-leer">
        <h2 id="titulo-como-leer">Para leer con cuidado</h2>
        <ul>
          <li>Son autoinformes: describen tendencias, no diagnósticos ni etiquetas.</li>
          <li>No hay baremos bolivianos para estos instrumentos en adultos de 25 a 60 años. Las medias no se convierten a percentiles.</li>
          <li>No se comparan puntajes entre instrumentos: miden cosas distintas y usan escalas distintas.</li>
          <li>La lectura clínica, si corresponde, la hace el equipo responsable. Si algo de esto te preocupa, hablá con quien te compartió el enlace.</li>
        </ul>
      </section>

      <div class="resultado-pie-acciones">
        <button class="boton boton--secundario" type="button" data-accion="descargar">Descargar resultados (.json)</button>
        <button class="boton--texto" type="button" data-accion="reiniciar">Empezar de nuevo</button>
        <button class="boton--texto" type="button" data-accion="borrar">Borrar mis respuestas de este dispositivo</button>
      </div>
    </div>`;
}

/* Render ------------------------------------------------------------------ */

function render(enfocar = true) {
  document.body.dataset.vista = vista;

  if (vista === "inicio") renderInicio();
  else if (vista === "consentimiento") renderConsentimiento();
  else if (vista === "prueba") {
    if (!estado.cursor) {
      vista = "inicio";
      document.body.dataset.vista = vista;
      renderInicio();
    } else if (estado.cursor.fase === "intro") renderIntro();
    else renderPregunta();
  } else if (vista === "resultados") renderResultados();

  actualizarTitulo();

  if (enfocar) {
    window.scrollTo(0, 0);
    if (vista === "prueba" && estado.cursor?.fase === "pregunta") {
      const enunciado = main.querySelector("#enunciado");
      if (enunciado) enunciado.focus({ preventScroll: true });
    } else {
      main.focus({ preventScroll: true });
    }
  }
}

/* Acciones --------------------------------------------------------------- */

function aceptarConsentimiento() {
  const casilla = document.getElementById("acepto");
  const seleccion = seleccionActual();
  if (!casilla?.checked || !seleccion.length) return;
  const marca = ahora();
  estado.consentimientoEn = marca;
  if (!estado.iniciadoEn) estado.iniciadoEn = marca;
  estado.seleccion = seleccion;
  estado.cursor = { prueba: seleccion[0], indice: 0, fase: "intro" };
  guardar();
  vista = "prueba";
  render();
}

function comenzarPrueba() {
  if (!estado.cursor) return;
  estado.cursor.indice = 0;
  estado.cursor.fase = "pregunta";
  guardar();
  render();
}

function irAnterior() {
  const cursor = estado.cursor;
  if (!cursor || cursor.fase !== "pregunta") return;
  if (cursor.indice > 0) {
    cursor.indice -= 1;
  } else {
    cursor.fase = "intro";
    cursor.indice = 0;
  }
  guardar();
  render();
}

function avanzar() {
  const cursor = estado.cursor;
  if (!cursor || cursor.fase !== "pregunta") return;

  if (revisionActiva) {
    indiceRevision += 1;
    if (indiceRevision < colaRevision.length) {
      const siguienteFaltante = colaRevision[indiceRevision];
      estado.cursor = {
        prueba: siguienteFaltante.prueba,
        indice: siguienteFaltante.indice,
        fase: "pregunta",
      };
      guardar();
      render();
      return;
    }
    revisionActiva = false;
    colaRevision = [];
    indiceRevision = 0;
    estado.cursor = null;
    guardar();
    vista = "resultados";
    render();
    return;
  }

  const prueba = cursor.prueba;
  const totalPrueba = DATOS.pruebas[prueba].items.length;
  if (cursor.indice + 1 < totalPrueba) {
    cursor.indice += 1;
    guardar();
    render();
    return;
  }

  const seleccion = seleccionActual();
  const pos = seleccion.indexOf(prueba);
  const siguiente = seleccion[pos + 1];
  if (siguiente) {
    estado.cursor = { prueba: siguiente, indice: 0, fase: "intro" };
    guardar();
    render();
    return;
  }

  estado.finalizadoEn = ahora();
  estado.cursor = null;
  guardar();
  vista = "resultados";
  render();
}

function saltarPregunta() {
  const cursor = estado.cursor;
  if (!cursor || cursor.fase !== "pregunta") return;
  estado.respuestas[cursor.prueba][cursor.indice] = null;
  estado.envio = null;
  errorEnvio = null;
  guardar();
  avanzar();
}

function salirRevision() {
  revisionActiva = false;
  colaRevision = [];
  indiceRevision = 0;
  estado.cursor = null;
  guardar();
  vista = "resultados";
  render();
}

function iniciarRevision() {
  const faltan = faltantesGlobales(estado.respuestas, seleccionActual());
  if (!faltan.length) return;
  revisionActiva = true;
  colaRevision = faltan;
  indiceRevision = 0;
  estado.cursor = {
    prueba: faltan[0].prueba,
    indice: faltan[0].indice,
    fase: "pregunta",
  };
  vista = "prueba";
  render();
}

function reiniciar() {
  const mensaje =
    "Se van a borrar tus respuestas y tus resultados guardados en este dispositivo. Esta acción no se puede deshacer. ¿Continuar?";
  if (!window.confirm(mensaje)) return;
  estado = estadoNuevo();
  revisionActiva = false;
  colaRevision = [];
  indiceRevision = 0;
  envioEnCurso = false;
  errorEnvio = null;
  guardar();
  vista = "inicio";
  render();
}

function actualizarControlesPregunta(valor) {
  const siguiente = document.getElementById("boton-siguiente");
  const saltar = document.getElementById("boton-saltar");
  if (siguiente) siguiente.disabled = valor === null;
  if (saltar) saltar.textContent = valor === null ? "Dejar en blanco y seguir" : "Borrar respuesta y seguir";
  const estadoAcciones = document.getElementById("estado-acciones");
  if (estadoAcciones) estadoAcciones.textContent = "";
}

function anunciar(texto) {
  let region = document.getElementById("estado-acciones");
  if (!region) {
    region = document.createElement("p");
    region.id = "estado-acciones";
    region.className = "estado-acciones";
    region.setAttribute("role", "status");
    main.prepend(region);
  }
  region.textContent = texto;
}

function construirPaquete() {
  const seleccion = seleccionActual();
  const puntajes = calcularPuntajes(estado.respuestas);
  const faltan = faltantesGlobales(estado.respuestas, seleccion);
  return {
    esquema: "bateria-piloto.resultados.v1",
    codigo: estado.codigo,
    pruebasSeleccionadas: [...seleccion],
    versionSitio: DATOS.version,
    fechaInicio: estado.iniciadoEn,
    fechaFinalizacion: estado.finalizadoEn,
    fechaGeneracion: ahora(),
    completa: faltan.length === 0,
    respondidas: contarRespondidas(estado.respuestas, seleccion),
    total: totalPreguntas(seleccion),
    faltantes: faltan.map((f) => ({ prueba: f.prueba, numero: f.numero })),
    respuestas: {
      ipip: [...estado.respuestas.ipip],
      who5: [...estado.respuestas.who5],
      mlq: [...estado.respuestas.mlq],
    },
    puntajes,
    escalas: {
      ipip: "Medias de 1 a 5; 30 facetas y 5 dominios. Ítems inversos corregidos (6 - respuesta).",
      who5: "Suma de 5 ítems (0–25) multiplicada por 4 = índice 0–100.",
      mlq: "Presencia y Búsqueda por separado, cada una de 5 a 35; el ítem 9 se invierte (8 - respuesta).",
    },
    notas: [
      "Los valores faltantes se registran como null.",
      "Si falta un ítem de una faceta, esa faceta no se calcula. Si falta una faceta de un dominio, el dominio no se calcula.",
      "Si falta un ítem de WHO-5, el índice no se calcula. Si falta un ítem de una subescala MLQ, sólo esa subescala queda sin calcular.",
      "Sólo se administraron las pruebas indicadas en pruebasSeleccionadas; las demás no cuentan como faltantes.",
      "Autoinforme descriptivo. No es diagnóstico ni consulta. Sin baremos bolivianos. No comparar escalas entre instrumentos.",
    ],
  };
}

async function enviarResultados() {
  if (envioEnCurso || !estado.finalizadoEn) return;
  const codigoEnviado = estado.codigo;
  envioEnCurso = true;
  errorEnvio = null;

  const boton = document.getElementById("boton-enviar");
  const lineaEstado = document.getElementById("estado-envio");
  const bloque = document.getElementById("envio");
  if (boton) {
    boton.disabled = true;
    boton.textContent = "Enviando…";
  }
  if (lineaEstado) {
    lineaEstado.textContent = "Enviando resultados al equipo. Puede tardar un poco; no cierres esta página.";
  }
  bloque?.setAttribute("aria-busy", "true");

  try {
    const envio = await enviarPaqueteFormspree(construirPaquete());
    envioEnCurso = false;
    if (estado.codigo !== codigoEnviado) return;
    estado.envio = { estado: "enviado", fecha: envio.fecha };
    guardar();
    if (vista === "resultados") {
      render(false);
      document.getElementById("titulo-envio")?.focus({ preventScroll: true });
    }
  } catch (error) {
    envioEnCurso = false;
    if (estado.codigo !== codigoEnviado) return;
    errorEnvio = error?.message || "No se pudo completar el envío. Revisá la conexión e intentá de nuevo.";
    if (vista === "resultados") render(false);
  }
}

function descargarResultados() {
  const paquete = construirPaquete();
  const nombre = `resultados-${estado.codigo}${paquete.completa ? "" : "-parcial"}.json`;
  const blob = new Blob([JSON.stringify(paquete, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombre;
  enlace.style.display = "none";
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  anunciar(`Archivo ${nombre} descargado. Buscalo en tu carpeta de descargas.`);
}

function construirResumenTexto() {
  const seleccion = seleccionActual();
  const p = calcularPuntajes(estado.respuestas);
  const lineas = [];
  lineas.push("BATERÍA PILOTO — RESULTADOS");
  lineas.push(`Código: ${estado.codigo}`);
  lineas.push(`Fecha: ${fechaLarga(estado.finalizadoEn ?? ahora())}`);
  lineas.push(`Cuestionarios: ${seleccion.map((id) => DATOS.pruebas[id].instrumento).join(", ")}`);
  lineas.push(`Respuestas: ${contarRespondidas(estado.respuestas, seleccion)} de ${totalPreguntas(seleccion)}`);
  lineas.push("");
  if (seleccion.includes("ipip")) {
    lineas.push("IPIP‑NEO‑120 — Personalidad (medias de 1 a 5)");
    for (const dominio of NEO.dominios) {
      lineas.push(`${dominio.nombre}: ${fmt2(p.ipip.dominios[dominio.id])}`);
      for (const id of dominio.facetas) {
        const faceta = NEO.facetas.find((f) => f.id === id);
        lineas.push(`  ${faceta.nombre}: ${fmt2(p.ipip.facetas[id])}`);
      }
      lineas.push("");
    }
  }
  if (seleccion.includes("who5")) {
    lineas.push("WHO‑5 — Bienestar");
    lineas.push(p.who5.indice === null ? "  Sin datos: faltan respuestas." : `  Índice: ${p.who5.indice}/100`);
    lineas.push("");
  }
  if (seleccion.includes("mlq")) {
    lineas.push("MLQ — Sentido de vida");
    lineas.push(`  Presencia de sentido: ${p.mlq.presencia === null ? "Sin datos" : p.mlq.presencia + "/35"}`);
    lineas.push(`  Búsqueda de sentido: ${p.mlq.busqueda === null ? "Sin datos" : p.mlq.busqueda + "/35"}`);
    lineas.push("");
  }
  lineas.push("Autoinforme descriptivo. No es diagnóstico ni consulta. Sin baremos bolivianos.");
  return lineas.join("\n");
}

async function copiarResumen() {
  const texto = construirResumenTexto();
  let copiado = false;
  try {
    await navigator.clipboard.writeText(texto);
    copiado = true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = texto;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.top = "0";
      area.style.left = "0";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      copiado = document.execCommand("copy");
      area.remove();
    } catch {
      copiado = false;
    }
  }
  anunciar(copiado ? "Resumen copiado al portapapeles." : "No se pudo copiar automáticamente. Probá con Imprimir o descargá el archivo.");
}

function enfocarDespues(callback) {
  window.setTimeout(callback, 0);
}

function actualizarBotonAceptar() {
  const boton = document.getElementById("boton-aceptar");
  const acepto = document.getElementById("acepto");
  if (boton) boton.disabled = !(acepto?.checked && seleccionActual().length > 0);
}

/* Eventos ---------------------------------------------------------------- */

document.addEventListener("click", (evento) => {
  const abrir = evento.target.closest("[data-abrir-acerca]");
  if (abrir) {
    if (!dialogoAcerca.open) {
      dialogoAcerca.showModal();
      enfocarDespues(() => dialogoAcerca.querySelector("[data-cerrar-acerca]")?.focus());
    }
    return;
  }
  const cerrar = evento.target.closest("[data-cerrar-acerca]");
  if (cerrar) {
    dialogoAcerca.close();
    return;
  }
  const boton = evento.target.closest("button[data-accion]");
  if (!boton || boton.disabled) return;
  const accion = boton.dataset.accion;

  if (accion === "empezar") {
    vista = "consentimiento";
    render();
  } else if (accion === "continuar") {
    vista = "prueba";
    render();
  } else if (accion === "ver-resultados") {
    vista = "resultados";
    render();
  } else if (accion === "volver") {
    vista = "inicio";
    render();
  } else if (accion === "aceptar") {
    aceptarConsentimiento();
  } else if (accion === "comenzar-prueba") {
    comenzarPrueba();
  } else if (accion === "pausar") {
    vista = "inicio";
    render();
  } else if (accion === "anterior") {
    irAnterior();
  } else if (accion === "siguiente") {
    avanzar();
  } else if (accion === "saltar") {
    saltarPregunta();
  } else if (accion === "reiniciar") {
    reiniciar();
  } else if (accion === "borrar") {
    reiniciar();
  } else if (accion === "descargar") {
    descargarResultados();
  } else if (accion === "enviar") {
    enviarResultados();
  } else if (accion === "copiar") {
    copiarResumen();
  } else if (accion === "imprimir") {
    window.print();
  } else if (accion === "completar-faltantes") {
    iniciarRevision();
  } else if (accion === "salir-revision") {
    salirRevision();
  }
});

dialogoAcerca.addEventListener("click", (evento) => {
  if (evento.target === dialogoAcerca) dialogoAcerca.close();
});

document.addEventListener("change", (evento) => {
  const objetivo = evento.target;
  if (objetivo.id === "acepto") {
    actualizarBotonAceptar();
    return;
  }
  if (objetivo.matches?.("input[data-elegir-prueba]")) {
    const seleccion = ORDEN_PRUEBAS.filter((id) => document.getElementById(`elige-${id}`)?.checked);
    estado.seleccion = seleccion;
    guardar();
    const estadoElegir = document.getElementById("elegir-estado");
    if (estadoElegir) estadoElegir.textContent = textoSeleccion(seleccion);
    actualizarBotonAceptar();
    return;
  }
  if (objetivo.matches?.('input[name="respuesta"]')) {
    const cursor = estado.cursor;
    if (!cursor || cursor.fase !== "pregunta") return;
    const valor = Number(objetivo.value);
    if (!esRespuestaValida(cursor.prueba, valor)) return;
    estado.respuestas[cursor.prueba][cursor.indice] = valor;
    estado.envio = null;
    errorEnvio = null;
    guardar();
    actualizarControlesPregunta(valor);
  }
});

document.addEventListener("keydown", (evento) => {
  if (dialogoAcerca.open) return;
  if (!vista || vista !== "prueba") return;
  const cursor = estado.cursor;
  if (!cursor || cursor.fase !== "pregunta") return;
  if (evento.ctrlKey || evento.metaKey || evento.altKey) return;

  if (/^[0-9]$/.test(evento.key)) {
    const input = main.querySelector(`input[name="respuesta"][value="${evento.key}"]`);
    if (!input) return;
    evento.preventDefault();
    if (!input.checked) input.click();
    input.focus({ preventScroll: true });
    return;
  }

  if (evento.key === "Enter") {
    const objetivo = evento.target;
    if (objetivo?.matches?.('input[name="respuesta"]')) {
      const respuesta = estado.respuestas[cursor.prueba][cursor.indice];
      if (respuesta !== null) {
        evento.preventDefault();
        avanzar();
      }
    }
  }
});

/* Inicio ------------------------------------------------------------------ */

document.body.dataset.vista = vista;
render(vista === "prueba");

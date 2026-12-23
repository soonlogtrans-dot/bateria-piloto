// Puntuación de los tres instrumentos. Lógica pura, sin DOM.
// Reglas: Kit Piloto v0.2 / Entrega Completa v0.3.

import { DATOS } from "./datos.js";

export const ORDEN_PRUEBAS = ["ipip", "who5", "mlq"];

/**
 * Devuelve las pruebas válidas en el orden de la batería.
 * Si la selección no es una lista (por ejemplo, un estado anterior a v0.6),
 * se conserva la batería completa.
 */
export function normalizarSeleccion(seleccion) {
  if (!Array.isArray(seleccion)) return [...ORDEN_PRUEBAS];
  return ORDEN_PRUEBAS.filter((prueba) => seleccion.includes(prueba));
}

/** Devuelve una respuesta vacía (null = en blanco) con la longitud correcta. */
export function respuestasVacias() {
  return {
    ipip: Array(DATOS.pruebas.ipip.items.length).fill(null),
    who5: Array(DATOS.pruebas.who5.items.length).fill(null),
    mlq: Array(DATOS.pruebas.mlq.items.length).fill(null),
  };
}

export function esRespuestaValida(prueba, valor) {
  if (!Number.isInteger(valor)) return false;
  if (prueba === "ipip") return valor >= 1 && valor <= 5;
  if (prueba === "who5") return valor >= 0 && valor <= 5;
  if (prueba === "mlq") return valor >= 1 && valor <= 7;
  return false;
}

export function redondear2(valor) {
  return Math.round((valor + Number.EPSILON) * 100) / 100;
}

function valorLimpio(prueba, valor) {
  return esRespuestaValida(prueba, valor) ? valor : null;
}

/**
 * IPIP-NEO-120.
 * - Ítems inversos: 6 - respuesta.
 * - Faceta: media de sus 4 ítems corregidos. Si falta alguno: null.
 * - Dominio: media de sus 6 facetas. Si falta alguna: null.
 * Las medias internas no se redondean; se redondea sólo al informar (2 decimales).
 */
export function puntuarNeo(respuestas) {
  const prueba = DATOS.pruebas.ipip;
  const crudas = prueba.items.map((item) => valorLimpio("ipip", respuestas?.[item.n - 1]));
  const faltantes = [];
  crudas.forEach((valor, i) => {
    if (valor === null) faltantes.push(i + 1);
  });

  // Puntuación corregida por ítem, indexada por número de ítem.
  const corregidas = prueba.items.map((item, i) => {
    const valor = crudas[i];
    if (valor === null) return null;
    return item.inverso ? 6 - valor : valor;
  });

  const facetas = {};
  const facetasSinRedondear = {};
  for (const faceta of prueba.facetas) {
    const numeros = [...faceta.directos, ...faceta.inversos];
    const valores = numeros.map((n) => corregidas[n - 1]);
    if (valores.every((v) => v !== null)) {
      const media = valores.reduce((a, b) => a + b, 0) / valores.length;
      facetasSinRedondear[faceta.id] = media;
      facetas[faceta.id] = redondear2(media);
    } else {
      facetasSinRedondear[faceta.id] = null;
      facetas[faceta.id] = null;
    }
  }

  const dominios = {};
  for (const dominio of prueba.dominios) {
    const valores = dominio.facetas.map((id) => facetasSinRedondear[id]);
    dominios[dominio.id] = valores.every((v) => v !== null)
      ? redondear2(valores.reduce((a, b) => a + b, 0) / valores.length)
      : null;
  }

  return {
    respondidos: prueba.items.length - faltantes.length,
    total: prueba.items.length,
    faltantes,
    facetas,
    dominios,
  };
}

/** WHO-5. Suma de los cinco valores (0–25) por 4 = índice 0–100. Si falta uno: null. */
export function puntuarWho5(respuestas) {
  const prueba = DATOS.pruebas.who5;
  const valores = prueba.items.map((item) => valorLimpio("who5", respuestas?.[item.n - 1]));
  const faltantes = [];
  valores.forEach((valor, i) => {
    if (valor === null) faltantes.push(i + 1);
  });
  if (faltantes.length > 0) {
    return { respondidos: prueba.items.length - faltantes.length, total: prueba.items.length, faltantes, suma: null, indice: null };
  }
  const suma = valores.reduce((a, b) => a + b, 0);
  return { respondidos: prueba.items.length, total: prueba.items.length, faltantes, suma, indice: suma * 4 };
}

/**
 * MLQ.
 * Presencia: ítems 1, 4, 5, 6 y 9 (el 9 se invierte: 8 - respuesta).
 * Búsqueda: ítems 2, 3, 7, 8 y 10.
 * Cada subescala se calcula por separado; rango 5–35.
 */
export function puntuarMlq(respuestas) {
  const prueba = DATOS.pruebas.mlq;
  const crudas = prueba.items.map((item) => valorLimpio("mlq", respuestas?.[item.n - 1]));
  const faltantes = [];
  crudas.forEach((valor, i) => {
    if (valor === null) faltantes.push(i + 1);
  });

  const presencia = [0, 3, 4, 5, 8]; // índices 0-based: ítems 1, 4, 5, 6, 9
  const busqueda = [1, 2, 6, 7, 9]; // índices 0-based: ítems 2, 3, 7, 8, 10
  const todosPresentes = (indices) => indices.every((i) => crudas[i] !== null);

  let valorPresencia = null;
  if (todosPresentes(presencia)) {
    valorPresencia =
      crudas[0] + crudas[3] + crudas[4] + crudas[5] + (8 - crudas[8]);
  }
  let valorBusqueda = null;
  if (todosPresentes(busqueda)) {
    valorBusqueda = busqueda.reduce((suma, i) => suma + crudas[i], 0);
  }

  return {
    respondidos: prueba.items.length - faltantes.length,
    total: prueba.items.length,
    faltantes,
    presencia: valorPresencia,
    busqueda: valorBusqueda,
  };
}

export function calcularPuntajes(respuestas) {
  return {
    ipip: puntuarNeo(respuestas?.ipip),
    who5: puntuarWho5(respuestas?.who5),
    mlq: puntuarMlq(respuestas?.mlq),
  };
}

/** Lista ordenada de preguntas en blanco: {prueba, indice, numero}. */
export function faltantesGlobales(respuestas, seleccion = ORDEN_PRUEBAS) {
  const faltan = [];
  for (const prueba of normalizarSeleccion(seleccion)) {
    const items = DATOS.pruebas[prueba].items;
    for (let i = 0; i < items.length; i++) {
      if (!esRespuestaValida(prueba, respuestas?.[prueba]?.[i])) {
        faltan.push({ prueba, indice: i, numero: items[i].n });
      }
    }
  }
  return faltan;
}

export function contarRespondidas(respuestas, seleccion = ORDEN_PRUEBAS) {
  let total = 0;
  for (const prueba of normalizarSeleccion(seleccion)) {
    const items = DATOS.pruebas[prueba].items;
    for (let i = 0; i < items.length; i++) {
      if (esRespuestaValida(prueba, respuestas?.[prueba]?.[i])) total++;
    }
  }
  return total;
}

export function totalPreguntas(seleccion = ORDEN_PRUEBAS) {
  return normalizarSeleccion(seleccion).reduce(
    (suma, prueba) => suma + DATOS.pruebas[prueba].items.length,
    0,
  );
}

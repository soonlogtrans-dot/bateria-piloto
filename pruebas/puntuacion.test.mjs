import test from "node:test";
import assert from "node:assert/strict";

import { DATOS } from "../js/datos.js";
import {
  ORDEN_PRUEBAS,
  calcularPuntajes,
  contarRespondidas,
  esRespuestaValida,
  faltantesGlobales,
  normalizarSeleccion,
  puntuarMlq,
  puntuarNeo,
  puntuarWho5,
  redondear2,
  respuestasVacias,
  totalPreguntas,
} from "../js/puntuacion.js";

const NEO = DATOS.pruebas.ipip;
const llenar = (valor) => Array(120).fill(valor);

test("la estructura de instrumentos coincide con el kit", () => {
  assert.equal(totalPreguntas(), 135);
  assert.deepEqual(ORDEN_PRUEBAS, ["ipip", "who5", "mlq"]);
  assert.equal(NEO.items.length, 120);
  assert.equal(DATOS.pruebas.who5.items.length, 5);
  assert.equal(DATOS.pruebas.mlq.items.length, 10);
  assert.equal(NEO.facetas.length, 30);
  assert.equal(NEO.dominios.length, 5);
  assert.deepEqual(NEO.dominios.map((d) => d.nombre), [
    "Neuroticismo",
    "Extraversión",
    "Apertura a la experiencia",
    "Amabilidad",
    "Responsabilidad",
  ]);

  const usados = new Set();
  for (const faceta of NEO.facetas) {
    assert.equal(faceta.directos.length + faceta.inversos.length, 4, faceta.id);
    for (const n of [...faceta.directos, ...faceta.inversos]) {
      assert.ok(!usados.has(n), `ítem duplicado: ${n}`);
      usados.add(n);
    }
    for (const n of faceta.directos) {
      assert.equal(NEO.items[n - 1].faceta, faceta.id);
      assert.equal(NEO.items[n - 1].inverso, false);
    }
    for (const n of faceta.inversos) {
      assert.equal(NEO.items[n - 1].faceta, faceta.id);
      assert.equal(NEO.items[n - 1].inverso, true);
    }
  }
  assert.equal(usados.size, 120);
  for (const dominio of NEO.dominios) {
    assert.equal(dominio.facetas.length, 6);
    for (const id of dominio.facetas) {
      assert.equal(NEO.facetas.find((f) => f.id === id).dominio, dominio.id);
    }
  }
});

test("redondear2 redondea a dos decimales", () => {
  assert.equal(redondear2(3.125), 3.13);
  assert.equal(redondear2(3.124), 3.12);
  assert.equal(redondear2(2.1666666667), 2.17);
});

test("IPIP: todo punto medio (3) da 3.00 en todas las facetas y dominios", () => {
  const r = puntuarNeo(llenar(3));
  assert.equal(r.respondidos, 120);
  assert.deepEqual(r.faltantes, []);
  for (const f of NEO.facetas) assert.equal(r.facetas[f.id], 3, f.id);
  for (const d of NEO.dominios) assert.equal(r.dominios[d.id], 3, d.id);
});

test("IPIP: todo 5 con ítems inversos da los valores esperados", () => {
  const r = puntuarNeo(llenar(5));
  const esperadoFacetas = {
    N1: 5, N2: 4, N3: 4, N4: 4, N5: 2, N6: 4,
    E1: 3, E2: 3, E3: 4, E4: 4, E5: 5, E6: 5,
    O1: 5, O2: 3, O3: 3, O4: 2, O5: 2, O6: 3,
    A1: 4, A2: 1, A3: 3, A4: 1, A5: 1, A6: 3,
    C1: 5, C2: 2, C3: 3, C4: 3, C5: 3, C6: 1,
  };
  assert.deepEqual(r.facetas, esperadoFacetas);
  assert.deepEqual(r.dominios, { N: 3.83, E: 4, O: 3, A: 2.17, C: 2.83 });
});

test("IPIP: todo 1 invierte los ítems inversos", () => {
  const r = puntuarNeo(llenar(1));
  assert.equal(r.facetas.N1, 1);
  assert.equal(r.facetas.N2, 2); // 1,1,1,5
  assert.equal(r.facetas.N5, 4); // 1,5,5,5
  assert.equal(r.facetas.E5, 1);
  assert.equal(r.facetas.A2, 5);
  assert.equal(r.facetas.C6, 5);
  assert.deepEqual(r.dominios, { N: 2.17, E: 2, O: 3, A: 3.83, C: 3.17 });
});

test("IPIP: cambiar un ítem directo o inverso afecta sólo su faceta y dominio", () => {
  const base = llenar(3);
  base[0] = 5; // ítem 1 (N1, directo)
  const r1 = puntuarNeo(base);
  assert.equal(r1.facetas.N1, 3.5);
  assert.equal(r1.dominios.N, 3.08); // (3.5 + 5×3) / 6
  assert.equal(r1.facetas.N2, 3);
  assert.equal(r1.dominios.E, 3);

  const base2 = llenar(3);
  base2[95] = 5; // ítem 96 (N2, inverso) → corregido 1
  const r2 = puntuarNeo(base2);
  assert.equal(r2.facetas.N2, 2.5); // (3+3+3+1)/4
  assert.equal(r2.dominios.N, 2.92); // (2.5 + 5×3) / 6 = 2.9166…
  assert.equal(r2.facetas.N1, 3);
});

test("IPIP: un faltante anula su faceta y su dominio, no los demás", () => {
  const r = puntuarNeo([...llenar(3)]);
  const conFaltante = [...llenar(3)];
  conFaltante[0] = null; // ítem 1 → N1
  const rf = puntuarNeo(conFaltante);
  assert.deepEqual(r.faltantes, []);
  assert.deepEqual(rf.faltantes, [1]);
  assert.equal(rf.respondidos, 119);
  assert.equal(rf.facetas.N1, null);
  assert.equal(rf.dominios.N, null);
  assert.equal(rf.facetas.N2, 3);
  assert.equal(rf.dominios.E, 3);
  assert.equal(rf.dominios.O, 3);
  assert.equal(rf.dominios.A, 3);
  assert.equal(rf.dominios.C, 3);
});

test("IPIP: un faltante en un dominio no afecta a los otros dominios", () => {
  const r = [...llenar(4)];
  r[119] = null; // ítem 120 → C6
  const out = puntuarNeo(r);
  assert.equal(out.facetas.C6, null);
  assert.equal(out.dominios.C, null);
  assert.notEqual(out.dominios.N, null);
  assert.equal(out.facetas.N1, 4);
});

test("IPIP: valores inválidos o fuera de rango se tratan como faltantes", () => {
  const r = [...llenar(3)];
  r[1] = 0;
  r[2] = 6;
  r[3] = 3.5;
  r[4] = "3";
  r[5] = NaN;
  const out = puntuarNeo(r);
  assert.deepEqual(out.faltantes, [2, 3, 4, 5, 6]);
  assert.equal(out.respondidos, 115);
  assert.equal(out.facetas.E1, null); // ítem 2
  assert.equal(out.facetas.O1, null); // ítem 3
  assert.equal(out.facetas.A1, null); // ítem 4
  assert.equal(out.facetas.C1, null); // ítem 5
  assert.equal(out.facetas.N2, null); // ítem 6
  assert.equal(out.dominios.N, null);
  assert.equal(out.dominios.E, null);
});

test("WHO-5: suma e índice con los ejemplos del kit", () => {
  assert.deepEqual(puntuarWho5([4, 3, 2, 1, 0]), {
    respondidos: 5, total: 5, faltantes: [], suma: 10, indice: 40,
  });
  assert.equal(puntuarWho5([5, 5, 5, 5, 5]).indice, 100);
  assert.equal(puntuarWho5([0, 0, 0, 0, 0]).indice, 0);
  assert.equal(puntuarWho5([1, 2, 3, 4, 5]).indice, 60);
});

test("WHO-5: si falta o es inválido un ítem no se calcula el índice", () => {
  assert.equal(puntuarWho5([5, 5, 5, 5, null]).indice, null);
  assert.equal(puntuarWho5([5, 5, 5, 5, null]).suma, null);
  assert.deepEqual(puntuarWho5([5, 5, 5, 5, null]).faltantes, [5]);
  assert.equal(puntuarWho5([6, 5, 5, 5, 5]).indice, null);
  assert.equal(puntuarWho5([5, 5, 5, 5, -1]).indice, null);
});

test("MLQ: presencia, búsqueda e inversión del ítem 9 (ejemplo del kit)", () => {
  const r = puntuarMlq([4, 4, 4, 4, 4, 4, 4, 4, 2, 4]);
  assert.equal(r.presencia, 22);
  assert.equal(r.busqueda, 20);
  assert.equal(r.respondidos, 10);
  assert.equal(puntuarMlq(llenar(7).slice(0, 10)).presencia, 29);
  assert.equal(puntuarMlq(llenar(7).slice(0, 10)).busqueda, 35);
  assert.equal(puntuarMlq(llenar(1).slice(0, 10)).presencia, 11);
  assert.equal(puntuarMlq(llenar(1).slice(0, 10)).busqueda, 5);
});

test("MLQ: cada subescala se anula por separado si falta un ítem", () => {
  const siFalta1 = [null, 4, 4, 4, 4, 4, 4, 4, 2, 4];
  const r1 = puntuarMlq(siFalta1);
  assert.equal(r1.presencia, null);
  assert.equal(r1.busqueda, 20);
  assert.deepEqual(r1.faltantes, [1]);

  const siFalta2 = [4, null, 4, 4, 4, 4, 4, 4, 2, 4];
  const r2 = puntuarMlq(siFalta2);
  assert.equal(r2.presencia, 22);
  assert.equal(r2.busqueda, null);
  assert.deepEqual(r2.faltantes, [2]);

  const siFalta7 = [4, 4, 4, 4, 4, 4, null, 4, 2, 4];
  assert.equal(puntuarMlq(siFalta7).presencia, 22);
  assert.equal(puntuarMlq(siFalta7).busqueda, null);
});

test("MLQ: valores inválidos se tratan como faltantes", () => {
  const r = puntuarMlq([8, 4, 4, 4, 4, 4, 4, 4, 2, 4]);
  assert.equal(r.presencia, null);
  assert.equal(r.busqueda, 20);
  assert.deepEqual(r.faltantes, [1]);
});

test("respuestasVacias, faltantesGlobales y contarRespondidas", () => {
  const vacias = respuestasVacias();
  assert.equal(contarRespondidas(vacias), 0);
  assert.equal(faltantesGlobales(vacias).length, 135);
  assert.deepEqual(faltantesGlobales(vacias)[0], { prueba: "ipip", indice: 0, numero: 1 });
  assert.deepEqual(faltantesGlobales(vacias)[120], { prueba: "who5", indice: 0, numero: 1 });
  assert.deepEqual(faltantesGlobales(vacias)[125], { prueba: "mlq", indice: 0, numero: 1 });

  const casi = respuestasVacias();
  casi.ipip = llenar(4);
  casi.who5 = [5, 4, 3, 2, 1];
  casi.mlq = [4, 4, 4, 4, 4, 4, 4, 4, 2, 4];
  casi.mlq[9] = null;
  assert.equal(contarRespondidas(casi), 134);
  assert.deepEqual(faltantesGlobales(casi), [{ prueba: "mlq", indice: 9, numero: 10 }]);
  assert.equal(calcularPuntajes(casi).mlq.busqueda, null);
  assert.equal(calcularPuntajes(casi).mlq.presencia, 22);
});

test("esRespuestaValida conoce los rangos de cada prueba", () => {
  assert.equal(esRespuestaValida("ipip", 1), true);
  assert.equal(esRespuestaValida("ipip", 5), true);
  assert.equal(esRespuestaValida("ipip", 0), false);
  assert.equal(esRespuestaValida("ipip", 6), false);
  assert.equal(esRespuestaValida("who5", 0), true);
  assert.equal(esRespuestaValida("who5", 5), true);
  assert.equal(esRespuestaValida("who5", 6), false);
  assert.equal(esRespuestaValida("mlq", 1), true);
  assert.equal(esRespuestaValida("mlq", 7), true);
  assert.equal(esRespuestaValida("mlq", 8), false);
  assert.equal(esRespuestaValida("mlq", null), false);
  assert.equal(esRespuestaValida("otra", 3), false);
});

test("la selección de pruebas normaliza, suma y cuenta sólo las elegidas", () => {
  assert.deepEqual(normalizarSeleccion(undefined), ORDEN_PRUEBAS);
  assert.deepEqual(normalizarSeleccion(["mlq", "ipip", "otra", "mlq"]), ["ipip", "mlq"]);
  assert.deepEqual(normalizarSeleccion([]), []);

  assert.equal(totalPreguntas(), 135);
  assert.equal(totalPreguntas(["who5"]), 5);
  assert.equal(totalPreguntas(["ipip", "mlq"]), 130);
  assert.equal(totalPreguntas([]), 0);

  const respuestas = respuestasVacias();
  respuestas.who5 = [5, 4, 3, 2, 1];
  assert.equal(contarRespondidas(respuestas, ["ipip", "who5"]), 5);
  assert.equal(contarRespondidas(respuestas), 5);
  assert.equal(faltantesGlobales(respuestas, ["ipip", "who5"]).length, 120);
  assert.equal(faltantesGlobales(respuestas, ["ipip", "who5"]).some((f) => f.prueba === "mlq"), false);
  assert.deepEqual(faltantesGlobales(respuestas, ["who5"]), []);
  assert.deepEqual(faltantesGlobales(respuestas, []), []);
});

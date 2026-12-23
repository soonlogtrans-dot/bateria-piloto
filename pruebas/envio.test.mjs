import test from "node:test";
import assert from "node:assert/strict";

import {
  CORREO_EQUIPO,
  ENDPOINT_FORMSUBMIT,
  URL_PAGINA,
  crearCargaFormSubmit,
  enviarPaqueteFormSubmit,
  esEnvioExitoso,
} from "../js/envio.js";

const paquete = {
  esquema: "bateria-piloto.resultados.v1",
  codigo: "B-ABC234",
  versionSitio: "0.5",
  fechaInicio: "2026-12-23T13:00:00.000Z",
  fechaFinalizacion: "2026-12-23T13:20:00.000Z",
  fechaGeneracion: "2026-12-23T13:21:00.000Z",
  completa: false,
  respondidas: 133,
  total: 135,
  faltantes: [{ prueba: "ipip", numero: 1 }, { prueba: "mlq", numero: 9 }],
  respuestas: { ipip: [3, null], who5: [4, 3, 2, 1, 0], mlq: [4, 4, 4, 4, 4, 4, 4, 4, 2, 4] },
  puntajes: { ipip: { dominios: { N: 3.25 }, facetas: { N1: null } } },
  notas: ["Autoinforme descriptivo."],
};

test("el destino y la URL pública son los configurados", () => {
  assert.equal(CORREO_EQUIPO, "archimistagoogo@gmail.com");
  assert.equal(URL_PAGINA, "https://soonlogtrans-dot.github.io/bateria-piloto/");
  assert.equal(ENDPOINT_FORMSUBMIT, "https://formsubmit.co/ajax/archimistagoogo@gmail.com");
});

test("la carga para FormSubmit incluye el paquete completo y los campos de control", () => {
  const carga = crearCargaFormSubmit(paquete);
  assert.equal(carga._subject, "Batería piloto · resultados B-ABC234");
  assert.equal(carga._template, "table");
  assert.equal(carga._captcha, "false");
  assert.equal(carga._honey, "");
  assert.equal(carga._url, URL_PAGINA);
  assert.equal(carga.codigo, "B-ABC234");
  assert.equal(carga.completa, "no");
  assert.equal(carga.respondidas, "133");
  assert.equal(carga.total, "135");
  assert.equal(carga.version_sitio, "0.5");
  assert.deepEqual(JSON.parse(carga.faltantes), paquete.faltantes);
  // El JSON debe poder reconstruirse exactamente a partir del correo.
  assert.deepEqual(JSON.parse(carga.resultado_json), paquete);
});

test("crearCargaFormSubmit rechaza un paquete inválido", () => {
  assert.throws(() => crearCargaFormSubmit(null), TypeError);
  assert.throws(() => crearCargaFormSubmit("texto"), TypeError);
});

test("reconoce las respuestas exitosas de FormSubmit en sus dos formatos", () => {
  assert.equal(esEnvioExitoso({ success: "true", message: "ok" }), true);
  assert.equal(esEnvioExitoso({ success: true }), true);
  assert.equal(esEnvioExitoso({ ok: true }), true);
  assert.equal(esEnvioExitoso({ success: "false", message: "error" }), false);
  assert.equal(esEnvioExitoso({ success: false }), false);
  assert.equal(esEnvioExitoso(null), false);
  assert.equal(esEnvioExitoso({ success: "1" }), false);
});

test("enviarPaqueteFormSubmit hace el POST correcto y confirma el envío", async () => {
  let llamada = null;
  const fetchFalso = async (url, opciones) => {
    llamada = { url, opciones };
    return {
      ok: true,
      status: 200,
      json: async () => ({ success: "true", message: "The form was submitted successfully." }),
    };
  };
  const resultado = await enviarPaqueteFormSubmit(paquete, { fetchImpl: fetchFalso, timeoutMs: 1000 });
  assert.equal(resultado.estado, "enviado");
  assert.ok(!Number.isNaN(Date.parse(resultado.fecha)));

  assert.equal(llamada.url, ENDPOINT_FORMSUBMIT);
  assert.equal(llamada.opciones.method, "POST");
  assert.equal(llamada.opciones.mode, "cors");
  assert.equal(llamada.opciones.credentials, "omit");
  assert.equal(llamada.opciones.referrer, URL_PAGINA);
  assert.equal(llamada.opciones.referrerPolicy, "strict-origin-when-cross-origin");
  assert.equal(llamada.opciones.keepalive, true);
  assert.equal(llamada.opciones.headers["Content-Type"], "application/json");
  assert.equal(llamada.opciones.headers.Accept, "application/json");
  assert.deepEqual(JSON.parse(llamada.opciones.body), crearCargaFormSubmit(paquete));
});

test("un success false de FormSubmit cuenta como fallo", async () => {
  const fetchFalso = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ success: "false", message: "Make sure you open this page through a web server." }),
  });
  await assert.rejects(
    enviarPaqueteFormSubmit(paquete, { fetchImpl: fetchFalso, timeoutMs: 1000 }),
    /no confirmó el envío/,
  );
});

test("un error HTTP de FormSubmit se informa como fallo", async () => {
  const fetchFalso = async () => ({ ok: false, status: 503, json: async () => ({}) });
  await assert.rejects(
    enviarPaqueteFormSubmit(paquete, { fetchImpl: fetchFalso, timeoutMs: 1000 }),
    /respondió 503/,
  );
});

test("un fallo de conexión se explica sin explosionar", async () => {
  const fetchFalso = async () => {
    throw new TypeError("Failed to fetch");
  };
  await assert.rejects(
    enviarPaqueteFormSubmit(paquete, { fetchImpl: fetchFalso, timeoutMs: 1000 }),
    /No se pudo conectar/,
  );
});

test("si el servicio tarda demasiado se aborta y se avisa", async () => {
  const fetchColgado = (url, { signal }) =>
    new Promise((resolve, reject) => {
      signal.addEventListener("abort", () => {
        const error = new Error("aborted");
        error.name = "AbortError";
        reject(error);
      });
    });
  await assert.rejects(
    enviarPaqueteFormSubmit(paquete, { fetchImpl: fetchColgado, timeoutMs: 20 }),
    /tardando demasiado/,
  );
});

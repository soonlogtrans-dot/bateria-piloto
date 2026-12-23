// Envío de resultados por correo usando Formspree.
// El servicio recibe el JSON, lo guarda en el panel del equipo y lo reenvía al correo.

export const CORREO_EQUIPO = "archimistagoogo@gmail.com";
export const URL_PAGINA = "https://soonlogtrans-dot.github.io/bateria-piloto/";
export const ENDPOINT_FORMSPREE = "https://formspree.io/f/mjyrpapv";
export const ESPERA_MAXIMA_MS = 45000;

/** Arma los campos que entiende Formspree. El resultado viaja como string JSON. */
export function crearCargaFormspree(paquete) {
  if (!paquete || typeof paquete !== "object") {
    throw new TypeError("Falta el paquete de resultados.");
  }
  return {
    _subject: `Batería piloto · resultados ${paquete.codigo}`,
    _gotcha: "",
    codigo: paquete.codigo,
    fecha_finalizacion: paquete.fechaFinalizacion ?? "",
    completa: paquete.completa ? "sí" : "no",
    respondidas: String(paquete.respondidas),
    total: String(paquete.total),
    faltantes: JSON.stringify(paquete.faltantes ?? []),
    pruebas_seleccionadas: JSON.stringify(paquete.pruebasSeleccionadas ?? []),
    version_sitio: paquete.versionSitio ?? "",
    resultado_json: JSON.stringify(paquete),
  };
}

/**
 * Formspree responde { "ok": true, "next": "/thanks" } cuando acepta el envío.
 * Aceptamos también success por compatibilidad.
 */
export function esEnvioExitoso(datos) {
  if (!datos || typeof datos !== "object") return false;
  return datos.ok === true || datos.success === true || datos.success === "true";
}

/**
 * Envía el paquete al endpoint AJAX de Formspree.
 * Lanza un Error con mensaje mostrable al usuario si no hay confirmación.
 */
export async function enviarPaqueteFormspree(
  paquete,
  { fetchImpl = globalThis.fetch, timeoutMs = ESPERA_MAXIMA_MS } = {},
) {
  if (typeof fetchImpl !== "function") {
    throw new Error("Este navegador no permite enviar los resultados.");
  }
  const control = new AbortController();
  const temporizador = setTimeout(() => control.abort(), timeoutMs);
  try {
    const respuesta = await fetchImpl(ENDPOINT_FORMSPREE, {
      method: "POST",
      mode: "cors",
      credentials: "omit",
      // La página declara no-referrer; enviamos sólo el origen de GitHub Pages
      // como Referer, igual que una navegación normal entre sitios.
      referrer: URL_PAGINA,
      referrerPolicy: "strict-origin-when-cross-origin",
      keepalive: true,
      signal: control.signal,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(crearCargaFormspree(paquete)),
    });

    let datos = null;
    try {
      datos = await respuesta.json();
    } catch {
      datos = null;
    }

    if (!respuesta.ok) {
      throw new Error(`El servicio de correo respondió ${respuesta.status}.`);
    }
    if (!esEnvioExitoso(datos)) {
      throw new Error("El servicio de correo no confirmó el envío.");
    }
    return {
      estado: "enviado",
      fecha: new Date().toISOString(),
      mensaje: typeof datos.message === "string" ? datos.message : "",
    };
  } catch (error) {
    if (error?.name === "AbortError") {
      throw new Error("El envío está tardando demasiado. Podés reintentarlo.");
    }
    if (error instanceof TypeError) {
      throw new Error("No se pudo conectar con el servicio de correo. Revisá tu conexión.");
    }
    throw error;
  } finally {
    clearTimeout(temporizador);
  }
}

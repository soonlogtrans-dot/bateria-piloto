// Envío de resultados por correo usando FormSubmit (formsubmit.co).
// El servicio recibe el JSON y lo reenvía al buzón del equipo.

export const CORREO_EQUIPO = "archimistagoogo@gmail.com";
export const URL_PAGINA = "https://soonlogtrans-dot.github.io/bateria-piloto/";
export const ENDPOINT_FORMSUBMIT = "https://formsubmit.co/ajax/" + CORREO_EQUIPO;
export const ESPERA_MAXIMA_MS = 150000;

/** Arma los campos que entiende FormSubmit. El resultado viaja como string JSON. */
export function crearCargaFormSubmit(paquete) {
  if (!paquete || typeof paquete !== "object") {
    throw new TypeError("Falta el paquete de resultados.");
  }
  return {
    _subject: `Batería piloto · resultados ${paquete.codigo}`,
    _template: "table",
    _captcha: "false",
    _honey: "",
    _url: URL_PAGINA,
    codigo: paquete.codigo,
    fecha_finalizacion: paquete.fechaFinalizacion ?? "",
    completa: paquete.completa ? "sí" : "no",
    respondidas: String(paquete.respondidas),
    total: String(paquete.total),
    faltantes: JSON.stringify(paquete.faltantes ?? []),
    version_sitio: paquete.versionSitio ?? "",
    resultado_json: JSON.stringify(paquete),
  };
}

/**
 * FormSubmit devuelve success como string ("true"/"false") en su endpoint AJAX.
 * También aceptamos booleanos por si cambia el formato.
 */
export function esEnvioExitoso(datos) {
  if (!datos || typeof datos !== "object") return false;
  return datos.success === true || datos.success === "true" || datos.ok === true;
}

/**
 * Envía el paquete al endpoint AJAX de FormSubmit.
 * Lanza un Error con mensaje mostrable al usuario si no hay confirmación.
 */
export async function enviarPaqueteFormSubmit(
  paquete,
  { fetchImpl = globalThis.fetch, timeoutMs = ESPERA_MAXIMA_MS } = {},
) {
  if (typeof fetchImpl !== "function") {
    throw new Error("Este navegador no permite enviar los resultados.");
  }
  const control = new AbortController();
  const temporizador = setTimeout(() => control.abort(), timeoutMs);
  try {
    const respuesta = await fetchImpl(ENDPOINT_FORMSUBMIT, {
      method: "POST",
      mode: "cors",
      credentials: "omit",
      // La página declara no-referrer; FormSubmit necesita un Referer de origen
      // para aceptar el envío. Sólo se revela el origen de GitHub Pages.
      referrer: URL_PAGINA,
      referrerPolicy: "strict-origin-when-cross-origin",
      keepalive: true,
      signal: control.signal,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(crearCargaFormSubmit(paquete)),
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

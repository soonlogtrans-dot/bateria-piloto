#!/usr/bin/env python3
"""Genera js/datos.js desde los formularios y claves del Kit Piloto v0.2.

La fuente de verdad son los documentos locales de Bateria_Evaluacion. Este
script no transcribe ítems a mano: los extrae y verifica contra el JSON
auditado de ítems IPIP-NEO-120.
"""

from __future__ import annotations

import json
import re
from pathlib import Path


AQUI = Path(__file__).resolve().parent
REPO = AQUI.parent
BATERIA = REPO.parent
KIT = BATERIA / "Kit_Piloto_v0.2"
FUENTES = BATERIA / "_fuentes"


def leer(ruta: Path) -> str:
    return ruta.read_text(encoding="utf-8")


def filas_de_items(markdown: str, cantidad: int) -> list[str]:
    """Extrae la columna de texto de las filas de una tabla de formulario."""
    filas = re.findall(r"^\|\s*(\d+)\s*\|\s*(.*?)\s*\|.*☐", markdown, re.M)
    items = {int(n): texto.strip() for n, texto in filas}
    if sorted(items) != list(range(1, cantidad + 1)):
        raise SystemExit(f"Se esperaban {cantidad} ítems y hay {len(items)}")
    return [items[i] for i in range(1, cantidad + 1)]


def construir_neo() -> dict:
    markdown = leer(KIT / "10_IPIP-NEO-120_Formulario_v0.2.md")
    clave = leer(KIT / "11_IPIP-NEO-120_Clave_v0.2.md")
    fuente = json.loads(leer(FUENTES / "ipip_neo_120_items.json"))
    textos = filas_de_items(markdown, 120)

    filas_clave = re.findall(
        r"^\|\s*([NEOAC][1-6])\s*\|\s*([^|]+?)\s*\|\s*([^|]*?)\s*\|\s*([^|]*?)\s*\|\s*$",
        clave,
        re.M,
    )
    if len(filas_clave) != 30:
        raise SystemExit(f"La clave debería tener 30 facetas; tiene {len(filas_clave)}")

    facetas: list[dict] = []
    por_codigo: dict[str, dict] = {}
    for codigo, nombre, directos_txt, inversos_txt in filas_clave:
        directos = [int(x) for x in re.findall(r"\d+", directos_txt)]
        inversos = [int(x) for x in re.findall(r"\d+", inversos_txt)]
        if len(directos) + len(inversos) != 4:
            raise SystemExit(f"La faceta {codigo} no tiene cuatro ítems")
        faceta = {
            "id": codigo,
            "nombre": nombre.strip(),
            "dominio": codigo[0],
            "directos": directos,
            "inversos": inversos,
        }
        facetas.append(faceta)
        por_codigo[codigo] = faceta

    # Cada ítem aparece exactamente una vez y su sentido coincide con la fuente.
    asignacion: dict[int, tuple[str, bool]] = {}
    for faceta in facetas:
        for n in faceta["directos"]:
            if n in asignacion:
                raise SystemExit(f"Ítem duplicado: {n}")
            asignacion[n] = (faceta["id"], False)
        for n in faceta["inversos"]:
            if n in asignacion:
                raise SystemExit(f"Ítem duplicado: {n}")
            asignacion[n] = (faceta["id"], True)
    if sorted(asignacion) != list(range(1, 121)):
        raise SystemExit("La clave no cubre exactamente los ítems 1–120")

    por_numero = {x["n"]: x for x in fuente}
    if sorted(por_numero) != list(range(1, 121)):
        raise SystemExit("El JSON fuente no cubre los ítems 1–120")
    for n in range(1, 121):
        esperado = por_numero[n]
        codigo, inverso = asignacion[n]
        if textos[n - 1] != esperado["es"]:
            raise SystemExit(f"Texto distinto entre formulario y JSON en el ítem {n}")
        if codigo != esperado["facet"]:
            raise SystemExit(f"Faceta distinta entre clave y JSON en el ítem {n}")
        inverso_json = esperado["direction"].strip().lower() == "inversa"
        if inverso != inverso_json:
            raise SystemExit(f"Sentido distinto entre clave y JSON en el ítem {n}")

    dominios = [
        {"id": "N", "nombre": "Neuroticismo"},
        {"id": "E", "nombre": "Extraversión"},
        {"id": "O", "nombre": "Apertura a la experiencia"},
        {"id": "A", "nombre": "Amabilidad"},
        {"id": "C", "nombre": "Responsabilidad"},
    ]
    for dominio in dominios:
        dominio["facetas"] = [f["id"] for f in facetas if f["dominio"] == dominio["id"]]
        if len(dominio["facetas"]) != 6:
            raise SystemExit(f"El dominio {dominio['id']} no tiene seis facetas")

    items = [
        {
            "n": n,
            "texto": textos[n - 1],
            "faceta": asignacion[n][0],
            "inverso": asignacion[n][1],
        }
        for n in range(1, 121)
    ]

    return {
        "id": "ipip",
        "orden": 1,
        "nombre": "Personalidad",
        "instrumento": "IPIP‑NEO‑120",
        "resumen": "120 afirmaciones sobre cómo sos en general.",
        "tiempo": "20–30 min",
        "intro": [
            "Describite como sos en general ahora, no como te gustaría ser en el futuro. "
            "Describite con sinceridad, en relación con otras personas que conocés, de edad y entorno similares.",
            "Indicá cuánto te describe cada afirmación usando esta escala:",
            "No hay respuestas correctas ni incorrectas. Si dudás, elegí la opción más cercana. "
            "Si no querés responder una pregunta, dejala en blanco. No hay que entregar este "
            "cuestionario a otra persona fuera del equipo clínico.",
        ],
        "escala": [
            {"valor": 1, "etiqueta": "Muy inexacto/a"},
            {"valor": 2, "etiqueta": "Moderadamente inexacto/a"},
            {"valor": 3, "etiqueta": "Ni exacto/a ni inexacto/a"},
            {"valor": 4, "etiqueta": "Moderadamente exacto/a"},
            {"valor": 5, "etiqueta": "Muy exacto/a"},
        ],
        "items": items,
        "facetas": facetas,
        "dominios": dominios,
    }


def construir_who5() -> dict:
    markdown = leer(KIT / "05_WHO-5_Formulario_v0.2.md")
    textos = filas_de_items(markdown, 5)
    return {
        "id": "who5",
        "orden": 2,
        "nombre": "Bienestar",
        "instrumento": "WHO‑5",
        "resumen": "5 preguntas sobre cómo te sentiste en las últimas dos semanas.",
        "tiempo": "1 min",
        "intro": [
            "Por favor, indicá para cada una de las cinco afirmaciones cuál se acerca más "
            "a cómo te has sentido durante las últimas dos semanas. Recordá que los números "
            "mayores significan mayor bienestar.",
        ],
        "contexto": "Durante las últimas dos semanas:",
        "escala": [
            {"valor": 5, "etiqueta": "Todo el tiempo"},
            {"valor": 4, "etiqueta": "La mayor parte del tiempo"},
            {"valor": 3, "etiqueta": "Más de la mitad del tiempo"},
            {"valor": 2, "etiqueta": "Menos de la mitad del tiempo"},
            {"valor": 1, "etiqueta": "De vez en cuando"},
            {"valor": 0, "etiqueta": "Nunca"},
        ],
        "items": [{"n": i + 1, "texto": t} for i, t in enumerate(textos)],
    }


def construir_mlq() -> dict:
    markdown = leer(KIT / "06_MLQ_Formulario_v0.2.md")
    textos = filas_de_items(markdown, 10)
    return {
        "id": "mlq",
        "orden": 3,
        "nombre": "Sentido de vida",
        "instrumento": "MLQ",
        "resumen": "10 afirmaciones sobre lo que le da importancia y sentido a tu vida.",
        "tiempo": "2 min",
        "intro": [
            "Por favor, dedique un momento a pensar en lo que le hace sentir que su vida es "
            "importante y tiene un significado. Con esas ideas en mente, responda a las "
            "siguientes cuestiones de la manera más sincera y exacta que pueda. Tenga en "
            "cuenta que se trata de cuestiones muy subjetivas: no hay respuestas correctas "
            "ni incorrectas. Responda utilizando la siguiente escala:",
        ],
        "escala": [
            {"valor": 1, "etiqueta": "Absolutamente falso"},
            {"valor": 2, "etiqueta": "Bastante falso"},
            {"valor": 3, "etiqueta": "Algo falso"},
            {"valor": 4, "etiqueta": "Ni verdadero ni falso"},
            {"valor": 5, "etiqueta": "Algo verdadero"},
            {"valor": 6, "etiqueta": "Bastante verdadero"},
            {"valor": 7, "etiqueta": "Absolutamente verdadero"},
        ],
        "items": [{"n": i + 1, "texto": t} for i, t in enumerate(textos)],
    }


def main() -> None:
    datos = {
        "version": "0.6",
        "actualizado": "2026-12-23",
        "pruebas": {
            "ipip": construir_neo(),
            "who5": construir_who5(),
            "mlq": construir_mlq(),
        },
    }
    salida = REPO / "js" / "datos.js"
    contenido = (
        "// Archivo generado por tools/generar_datos.py. No editar a mano.\n"
        "// Los textos de los ítems provienen del Kit Piloto v0.2 (v0.3 integrada).\n"
        "export const DATOS = "
        + json.dumps(datos, ensure_ascii=False, indent=2)
        + ";\n"
    )
    salida.write_text(contenido, encoding="utf-8")
    print("Generado:", salida)
    print("Ítems:", len(datos["pruebas"]["ipip"]["items"]), len(datos["pruebas"]["who5"]["items"]), len(datos["pruebas"]["mlq"]["items"]))
    print("Facetas:", len(datos["pruebas"]["ipip"]["facetas"]), "Dominios:", len(datos["pruebas"]["ipip"]["dominios"]))


if __name__ == "__main__":
    main()

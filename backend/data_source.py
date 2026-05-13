"""
Capa de acceso a los datos generados por `worker_descarga.py`.

Layout esperado (igual para local y HDFS, salvo el prefijo base):

  base/
    <worker_id>/
      raw/
        ubigeos/
          departamentos/departamentos.json
          provincias/<ubigeo_dep>.json
          distritos/<ubigeo_prov>.json
        locales/<ubigeo_dist>.json
        actas/
          listado/<ubigeo_dist>_consolidado.json
          detalle/<id_acta>.json
      processed/
        actas_detalle_resumen.jsonl
        actas_detalle_votos.jsonl

LocalSource  → base = <output_dir>          (storage=local del worker)
HadoopSource → base = <hdfs_base>/workers   (storage=hdfs del worker)
"""
from __future__ import annotations

import json
from abc import ABC, abstractmethod
from collections import defaultdict
from pathlib import Path
from typing import Iterator, Optional


class DataSource(ABC):
    """API común. La lógica de alto nivel vive aquí; sólo I/O es abstracto."""

    # --- I/O abstracto ---
    @abstractmethod
    def list_workers(self) -> list[str]: ...

    @abstractmethod
    def read_text(self, relpath: str) -> Optional[str]:
        """`relpath` es relativo a la carpeta del worker, ej. 'raw/.../x.json'."""

    @abstractmethod
    def iter_lines(self, relpath: str) -> Iterator[str]:
        """Itera líneas de un JSONL (vacío si no existe)."""

    # --- Búsqueda de archivos en el primer worker que los tenga ---
    def _first_json(self, relpath: str) -> Optional[dict]:
        for w in self.list_workers():
            txt = self.read_text(f"{w}/{relpath}")
            if not txt:
                continue
            try:
                return json.loads(txt)
            except json.JSONDecodeError:
                continue
        return None

    # --- Ubigeos ---
    def departamentos(self) -> list[dict]:
        doc = self._first_json("raw/ubigeos/departamentos/departamentos.json")
        items = (doc or {}).get("data") or []
        return [{"codigo": d.get("ubigeo"), "nombre": d.get("nombre")} for d in items]

    def provincias(self, ubigeo_dep: str) -> list[dict]:
        doc = self._first_json(f"raw/ubigeos/provincias/{ubigeo_dep}.json")
        items = (doc or {}).get("data") or []
        return [{"codigo": d.get("ubigeo"), "nombre": d.get("nombre")} for d in items]

    def distritos(self, ubigeo_prov: str) -> list[dict]:
        doc = self._first_json(f"raw/ubigeos/distritos/{ubigeo_prov}.json")
        items = (doc or {}).get("data") or []
        return [{"codigo": d.get("ubigeo"), "nombre": d.get("nombre")} for d in items]

    def locales(self, ubigeo_dist: str) -> list[dict]:
        doc = self._first_json(f"raw/locales/{ubigeo_dist}.json")
        items = (doc or {}).get("data") or []
        # Deduplicar por codigoLocalVotacion (suele venir 1 fila por mesa)
        seen = {}
        for l in items:
            cod = l.get("codigoLocalVotacion")
            if cod and cod not in seen:
                seen[cod] = {
                    "id": cod,
                    "nombre": l.get("nombreLocalVotacion") or "",
                    "centroPoblado": l.get("centroPoblado") or "",
                }
        return list(seen.values())

    def mesas(self, ubigeo_dist: str, codigo_local: Optional[str] = None) -> list[dict]:
        doc = self._first_json(f"raw/actas/listado/{ubigeo_dist}_consolidado.json")
        if not doc:
            return []
        content = (doc.get("data") or {}).get("content") or []
        if codigo_local is not None:
            content = [
                a for a in content
                if str(a.get("codigoLocalVotacion") or "") == str(codigo_local)
            ]
        return [
            {"id": str(a.get("id")), "codigoMesa": a.get("codigoMesa")}
            for a in content
        ]

    def acta(self, id_acta: str) -> Optional[dict]:
        return self._first_json(f"raw/actas/detalle/{id_acta}.json")

    # --- Agregaciones (estadística por nivel) ---
    _NIVEL_COL = {
        "departamento": "ubigeo_departamento",
        "provincia": "ubigeo_provincia",
        "distrito": "ubigeo_distrito",
    }

    def agregado(self, nivel: str, codigo: str) -> dict:
        """
        Suma electores/votos y consolida votos por agrupación política
        en el nivel pedido. Itera los JSONL processed/ de todos los workers.

        Devuelve un payload con la misma forma que `acta()` para que el
        mismo componente del frontend pueda renderizarlo.
        """
        if nivel not in self._NIVEL_COL:
            raise ValueError(f"nivel inválido: {nivel}")
        col = self._NIVEL_COL[nivel]
        codigo = str(codigo)

        # 1) Totales (resumen por acta)
        electores = emitidos = validos = mesas = 0
        nombre_dep = nombre_prov = nombre_dist = ""

        for w in self.list_workers():
            for line in self.iter_lines(f"{w}/processed/actas_detalle_resumen.jsonl"):
                try:
                    r = json.loads(line)
                except json.JSONDecodeError:
                    continue
                if str(r.get(col) or "") != codigo:
                    continue
                mesas += 1
                electores += int(r.get("total_electores_habiles") or 0)
                emitidos += int(r.get("total_votos_emitidos") or 0)
                validos += int(r.get("total_votos_validos") or 0)
                nombre_dep = nombre_dep or (r.get("departamento") or "")
                nombre_prov = nombre_prov or (r.get("provincia") or "")
                nombre_dist = nombre_dist or (r.get("distrito") or "")

        # 2) Votos por agrupación (detalle)
        bucket: dict = defaultdict(lambda: {
            "descripcion": "",
            "nvotos": 0,
            "nagrupacionPolitica": None,
            "ccodigo": None,
            "candidato_nombres": "",
            "candidato_apellido_paterno": "",
            "candidato_apellido_materno": "",
        })

        for w in self.list_workers():
            for line in self.iter_lines(f"{w}/processed/actas_detalle_votos.jsonl"):
                try:
                    r = json.loads(line)
                except json.JSONDecodeError:
                    continue
                if str(r.get(col) or "") != codigo:
                    continue
                key = r.get("nagrupacion_politica")
                b = bucket[key]
                b["nvotos"] += int(r.get("nvotos") or 0)
                b["descripcion"] = b["descripcion"] or (r.get("descripcion") or "")
                b["nagrupacionPolitica"] = key
                b["ccodigo"] = b["ccodigo"] or (r.get("ccodigo") or "")
                b["candidato_nombres"] = b["candidato_nombres"] or (r.get("candidato_nombres") or "")
                b["candidato_apellido_paterno"] = b["candidato_apellido_paterno"] or (r.get("candidato_apellido_paterno") or "")
                b["candidato_apellido_materno"] = b["candidato_apellido_materno"] or (r.get("candidato_apellido_materno") or "")

        total = sum(b["nvotos"] for b in bucket.values()) or 1
        validos_total = validos or sum(
            b["nvotos"] for k, b in bucket.items() if k not in (80, 81, 82, 83)
        ) or 1

        detalle = []
        for b in sorted(bucket.values(), key=lambda x: -x["nvotos"]):
            es_especial = b["nagrupacionPolitica"] in (80, 81, 82, 83)
            pct_validos = 0.0 if es_especial else (b["nvotos"] / validos_total * 100)
            detalle.append({
                "descripcion": b["descripcion"],
                "nvotos": b["nvotos"],
                "nagrupacionPolitica": b["nagrupacionPolitica"],
                "ccodigo": b["ccodigo"],
                "nporcentajeVotosValidos": round(pct_validos, 3),
                "nporcentajeVotosEmitidos": round(b["nvotos"] / total * 100, 3),
                "candidato": (
                    [{
                        "nombres": b["candidato_nombres"],
                        "apellidoPaterno": b["candidato_apellido_paterno"],
                        "apellidoMaterno": b["candidato_apellido_materno"],
                    }] if b["candidato_nombres"] else []
                ),
            })

        return {
            "success": True,
            "message": "",
            "data": {
                "codigoMesa": f"AGREGADO {nivel.upper()} {codigo}",
                "ubigeoNivel01": nombre_dep,
                "ubigeoNivel02": nombre_prov if nivel != "departamento" else "",
                "ubigeoNivel03": nombre_dist if nivel == "distrito" else "",
                "nombreLocalVotacion": f"{mesas} mesa(s) agregadas",
                "totalElectoresHabiles": electores,
                "totalVotosEmitidos": emitidos,
                "totalVotosValidos": validos,
                "totalAsistentes": emitidos,
                "porcentajeParticipacionCiudadana": round(
                    (emitidos / electores * 100) if electores else 0.0, 3
                ),
                "descripcionEstadoActa": "Agregado",
                "detalle": detalle,
            },
        }


# ============================================================
# Implementación local (filesystem)
# ============================================================

class LocalSource(DataSource):
    def __init__(self, base: Path):
        self.base = Path(base)

    def list_workers(self) -> list[str]:
        if not self.base.exists():
            return []
        return sorted(p.name for p in self.base.iterdir() if p.is_dir())

    def read_text(self, relpath: str) -> Optional[str]:
        p = self.base / relpath
        if not p.is_file():
            return None
        return p.read_text(encoding="utf-8")

    def iter_lines(self, relpath: str) -> Iterator[str]:
        p = self.base / relpath
        if not p.is_file():
            return
        with p.open("r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if line:
                    yield line


# ============================================================
# Implementación HDFS (vía WebHDFS)
# ============================================================

class HadoopSource(DataSource):
    """
    Lee directamente de HDFS usando WebHDFS. Pensado para correr en el
    nodo maestro del cluster (donde el worker subió la data con
    `--storage hdfs --hdfs-base /onpe`).

    Dependencias: `pip install hdfs`
    """

    def __init__(self, webhdfs_url: str, hdfs_base: str, user: str = "hadoop"):
        from hdfs import InsecureClient
        self.client = InsecureClient(webhdfs_url, user=user)
        # En el worker: `<hdfs_base>/workers/<worker_id>/...`
        self.workers_root = f"{hdfs_base.rstrip('/')}/workers"

    def list_workers(self) -> list[str]:
        try:
            return sorted(self.client.list(self.workers_root))
        except Exception as e:
            print(f"[HadoopSource] no se pudo listar {self.workers_root}: {e}")
            return []

    def read_text(self, relpath: str) -> Optional[str]:
        full = f"{self.workers_root}/{relpath}"
        try:
            with self.client.read(full, encoding="utf-8") as reader:
                return reader.read()
        except Exception:
            return None

    def iter_lines(self, relpath: str) -> Iterator[str]:
        full = f"{self.workers_root}/{relpath}"
        try:
            with self.client.read(full, encoding="utf-8", chunk_size=65536) as reader:
                buf = ""
                for chunk in reader:
                    buf += chunk
                    while "\n" in buf:
                        line, buf = buf.split("\n", 1)
                        line = line.strip()
                        if line:
                            yield line
                tail = buf.strip()
                if tail:
                    yield tail
        except Exception:
            return

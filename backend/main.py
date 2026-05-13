"""
ONPE Visualizer - Backend API

Lee la salida del worker_descarga.py — uno o varios workers que descargaron
ONPE y dejaron su resultado en:

  base/<worker_id>/raw/...        (jsons crudos por ubigeo y por acta)
  base/<worker_id>/processed/...  (jsonl agregados para estadísticas)

Modos (env var ONPE_DATA_SOURCE):
  - local   (default) : lee de un directorio local (worker --storage local)
  - hadoop            : lee de HDFS via WebHDFS (worker --storage hdfs)
  - mock              : usa los JSON de muestra en backend/data/ (demo offline)

Si en modo `local` no hay workers, cae a `mock` automáticamente.
"""
import json
import os
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from data_source import DataSource, LocalSource, HadoopSource

# ----------------------------------------------------------------------
# Configuración por variables de entorno
# ----------------------------------------------------------------------
MODE = os.environ.get("ONPE_DATA_SOURCE", "local").lower()

# Local
LOCAL_BASE = Path(os.environ.get(
    "ONPE_LOCAL_BASE",
    str(Path(__file__).parent.parent / "data_workers"),
))

# Hadoop (master node)
HDFS_URL = os.environ.get("ONPE_HDFS_URL", "http://localhost:9870")
HDFS_BASE = os.environ.get("ONPE_HDFS_BASE", "/onpe")
HDFS_USER = os.environ.get("ONPE_HDFS_USER", "hadoop")

# Mock fallback
MOCK_DIR = Path(__file__).parent / "data"
MOCK_ACTAS = MOCK_DIR / "actas"

# ----------------------------------------------------------------------
# Selección del DataSource
# ----------------------------------------------------------------------
source: DataSource | None = None
mode_real = MODE

if MODE == "hadoop":
    source = HadoopSource(HDFS_URL, HDFS_BASE, HDFS_USER)
elif MODE == "local":
    source = LocalSource(LOCAL_BASE)

if source and not source.list_workers():
    print(f"[ONPE] modo={MODE} sin workers en la fuente — fallback a mock.")
    source = None
    mode_real = "mock"

# Mock data (siempre cargado como red de seguridad)
UBIGEOS_MOCK = json.loads((MOCK_DIR / "ubigeos.json").read_text(encoding="utf-8"))


# ----------------------------------------------------------------------
# FastAPI
# ----------------------------------------------------------------------
app = FastAPI(title="ONPE Visualizer API", version="0.2.0")
app.add_middleware(
    CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"],
)


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "mode": mode_real,
        "workers": source.list_workers() if source else [],
        "nodes": 8,
    }


# ---------- Ubigeos ----------
@app.get("/api/departamentos")
def departamentos():
    if source:
        return source.departamentos()
    return UBIGEOS_MOCK["departamentos"]


@app.get("/api/provincias/{dep}")
def provincias(dep: str):
    if source:
        return source.provincias(dep)
    return UBIGEOS_MOCK["provincias"].get(dep, [])


@app.get("/api/distritos/{prov}")
def distritos(prov: str):
    if source:
        return source.distritos(prov)
    return UBIGEOS_MOCK["distritos"].get(prov, [])


@app.get("/api/locales/{dist}")
def locales(dist: str):
    if source:
        return source.locales(dist)
    return UBIGEOS_MOCK["locales"].get(dist, [])


@app.get("/api/mesas/{local_id}")
def mesas(local_id: str, dist: str | None = None):
    """
    Lista mesas de un local. En la data real necesitamos `dist`
    (el ubigeo del distrito) para encontrar el consolidado.
    """
    if source:
        if not dist:
            raise HTTPException(
                status_code=400,
                detail="Falta query param ?dist=<ubigeo_distrito> para localizar el consolidado",
            )
        return source.mesas(dist, codigo_local=local_id)
    return UBIGEOS_MOCK["mesas"].get(local_id, [])


# ---------- Actas ----------
@app.get("/api/acta/{acta_id}")
def acta(acta_id: str):
    if source:
        data = source.acta(acta_id)
    else:
        p = MOCK_ACTAS / f"{acta_id}.json"
        data = json.loads(p.read_text(encoding="utf-8")) if p.exists() else None

    if data is None:
        raise HTTPException(status_code=404, detail=f"Acta {acta_id} no encontrada")
    return data


# ---------- Agregados (estadística por nivel) ----------
@app.get("/api/agregado/{nivel}/{codigo}")
def agregado(nivel: str, codigo: str):
    """
    Devuelve totales y votos por agrupación política consolidados al
    nivel pedido (departamento / provincia / distrito), leyendo los
    JSONL `processed/` que dejó el worker.
    El payload tiene la misma forma que `/api/acta/{id}` para que el
    mismo componente del frontend lo renderee como otra "acta".
    """
    if not source:
        raise HTTPException(
            status_code=503,
            detail="Modo mock activo: agregados sólo disponibles con data del worker.",
        )
    try:
        return source.agregado(nivel, codigo)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.get("/api/actas-disponibles")
def actas_disponibles():
    if source:
        # Listar via processed/actas_listado_por_distrito.jsonl sería caro;
        # devolvemos los workers para introspección.
        return {"workers": source.list_workers()}
    if not MOCK_ACTAS.exists():
        return []
    return sorted(p.stem for p in MOCK_ACTAS.glob("*.json"))

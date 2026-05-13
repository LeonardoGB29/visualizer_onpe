# ONPE Visualizer — UNSA Ciencia de la Computación

Frontend (React) + backend (FastAPI) que consume la salida de
`worker_descarga.py`. El backend funciona en tres modos:

| Modo     | Lee de…                                  | Variable de entorno         |
|----------|-------------------------------------------|-----------------------------|
| `local`  | `data_workers/<worker_id>/...`           | `ONPE_DATA_SOURCE=local`    |
| `hadoop` | `<hdfs_base>/workers/<worker_id>/...`    | `ONPE_DATA_SOURCE=hadoop`   |
| `mock`   | `backend/data/` (data de ejemplo)        | fallback automático         |

En modo `local`, si no encuentra workers cae al modo `mock` automáticamente.

## Flujo completo

1. Los workers descargan ONPE (uno por chunk de departamentos):

```bash
python worker_descarga.py --ubigeos 01,02,03 --worker-id worker_chunk_01 \
       --storage hdfs --hdfs-base /onpe
```

2. Cada worker deja en HDFS bajo `/onpe/workers/<worker_id>/`:
   - `raw/`: jsons crudos de ONPE (ubigeos, locales, listado y detalle de actas)
   - `processed/*.jsonl`: filas planas para estadísticas agregadas

3. Este backend, corriendo **en el nodo maestro**, lee esa estructura y la
   sirve al frontend.

## Backend

```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt

# modo local (lee data_workers/ del proyecto)
uvicorn main:app --reload --port 8000

# modo Hadoop (en el nodo maestro)
ONPE_DATA_SOURCE=hadoop \
ONPE_HDFS_URL=http://<master>:9870 \
ONPE_HDFS_BASE=/onpe \
ONPE_HDFS_USER=hadoop \
uvicorn main:app --host 0.0.0.0 --port 8000
```

Endpoints:

| Endpoint                                | Devuelve                                          |
|-----------------------------------------|---------------------------------------------------|
| `GET /api/health`                       | modo activo + lista de workers detectados         |
| `GET /api/departamentos`                | catálogo                                          |
| `GET /api/provincias/{dep}`             | catálogo                                          |
| `GET /api/distritos/{prov}`             | catálogo                                          |
| `GET /api/locales/{dist}`               | locales únicos del distrito                       |
| `GET /api/mesas/{local}?dist={dist}`    | mesas del local                                   |
| `GET /api/acta/{id}`                    | detalle completo de una mesa                      |
| `GET /api/agregado/{nivel}/{codigo}`    | totales + votos por partido (dep/prov/distrito)   |

`/api/agregado` itera sobre `processed/actas_detalle_votos.jsonl` y
`processed/actas_detalle_resumen.jsonl` de **todos** los workers, filtra por
`ubigeo_departamento` / `ubigeo_provincia` / `ubigeo_distrito` y devuelve el
mismo payload que un acta — el frontend renderiza igual.

## Frontend

```bash
cd frontend
npm install
npm run dev   # http://localhost:5173
```

El selector en cascada deja consultar:
- una **mesa** específica → botón principal "Consultar acta"
- el **agregado** del nivel actual → botones "Departamento", "Provincia", "Distrito"

## Probar sin cluster

Si todavía no corriste el worker, el modo `mock` te da una mesa de ejemplo
(`18601020210`, Amazonas → Bagua → Aramango) para validar el frontend.

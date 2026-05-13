const BASE = '/api'

async function j(url) {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${r.status} ${r.statusText}`)
  return r.json()
}

export const api = {
  departamentos: () => j(`${BASE}/departamentos`),
  provincias: (depCod) => j(`${BASE}/provincias/${depCod}`),
  distritos: (provCod) => j(`${BASE}/distritos/${provCod}`),
  locales: (distCod) => j(`${BASE}/locales/${distCod}`),
  mesas: (localId, distCod) => j(`${BASE}/mesas/${localId}${distCod ? `?dist=${distCod}` : ''}`),
  acta: (actaId) => j(`${BASE}/acta/${actaId}`),
  agregado: (nivel, codigo) => j(`${BASE}/agregado/${nivel}/${codigo}`),
  health: () => j(`${BASE}/health`),
}

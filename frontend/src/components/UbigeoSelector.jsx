import { useEffect, useState } from 'react'
import { api } from '../api'

const empty = { dep: '', prov: '', dist: '', local: '', mesa: '' }

export default function UbigeoSelector({ onConsultar }) {
  const [deps, setDeps] = useState([])
  const [provs, setProvs] = useState([])
  const [dists, setDists] = useState([])
  const [locales, setLocales] = useState([])
  const [mesas, setMesas] = useState([])
  const [sel, setSel] = useState(empty)
  const [loading, setLoading] = useState(false)

  useEffect(() => { api.departamentos().then(setDeps).catch(() => setDeps([])) }, [])

  const pickDep = async (codigo) => {
    setSel({ ...empty, dep: codigo })
    setProvs([]); setDists([]); setLocales([]); setMesas([])
    if (!codigo) return
    setProvs(await api.provincias(codigo).catch(() => []))
  }
  const pickProv = async (codigo) => {
    setSel(s => ({ ...s, prov: codigo, dist: '', local: '', mesa: '' }))
    setDists([]); setLocales([]); setMesas([])
    if (!codigo) return
    setDists(await api.distritos(codigo).catch(() => []))
  }
  const pickDist = async (codigo) => {
    setSel(s => ({ ...s, dist: codigo, local: '', mesa: '' }))
    setLocales([]); setMesas([])
    if (!codigo) return
    setLocales(await api.locales(codigo).catch(() => []))
  }
  const pickLocal = async (id) => {
    setSel(s => ({ ...s, local: id, mesa: '' }))
    setMesas([])
    if (!id) return
    setMesas(await api.mesas(id, sel.dist).catch(() => []))
  }
  const pickMesa = (id) => setSel(s => ({ ...s, mesa: id }))

  const consultar = async () => {
    if (!sel.mesa) return
    setLoading(true)
    try {
      const data = await api.acta(sel.mesa)
      onConsultar(data)
    } catch (e) {
      onConsultar({ error: String(e) })
    } finally {
      setLoading(false)
    }
  }

  const consultarAgregado = async (nivel) => {
    const codigo = nivel === 'departamento' ? sel.dep
                 : nivel === 'provincia'    ? sel.prov
                 : sel.dist
    if (!codigo) return
    setLoading(true)
    try {
      const data = await api.agregado(nivel, codigo)
      onConsultar(data)
    } catch (e) {
      onConsultar({ error: String(e) })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="card selector">
      <h2>Consulta jerárquica de ubigeo</h2>

      <Field label="Departamento" value={sel.dep} onChange={pickDep}
        options={deps.map(d => ({ value: d.codigo, label: d.nombre }))}
        placeholder="Seleccione departamento…" />

      <Field label="Provincia" value={sel.prov} onChange={pickProv}
        options={provs.map(p => ({ value: p.codigo, label: p.nombre }))}
        placeholder={sel.dep ? (provs.length ? "Seleccione provincia…" : "Sin datos (mock)") : "Primero elija departamento"}
        disabled={!sel.dep} />

      <Field label="Distrito" value={sel.dist} onChange={pickDist}
        options={dists.map(d => ({ value: d.codigo, label: d.nombre }))}
        placeholder={sel.prov ? (dists.length ? "Seleccione distrito…" : "Sin datos (mock)") : "Primero elija provincia"}
        disabled={!sel.prov} />

      <Field label="Local de votación" value={sel.local} onChange={pickLocal}
        options={locales.map(l => ({ value: l.id, label: l.nombre }))}
        placeholder={sel.dist ? (locales.length ? "Seleccione local…" : "Sin datos (mock)") : "Primero elija distrito"}
        disabled={!sel.dist} />

      <Field label="Mesa" value={sel.mesa} onChange={pickMesa}
        options={mesas.map(m => ({ value: m.id, label: `Mesa ${m.codigoMesa} (id ${m.id})` }))}
        placeholder={sel.local ? (mesas.length ? "Seleccione mesa…" : "Sin mesas") : "Primero elija local"}
        disabled={!sel.local} />

      {sel.mesa && (
        <div className="ubigeo-chip">
          <span className="lbl">UBIGEO + MESA →</span>{sel.mesa}
        </div>
      )}

      <button className="btn" disabled={!sel.mesa || loading} onClick={consultar}>
        {loading ? 'Consultando cluster…' : 'Consultar acta'}
      </button>

      <div className="agg-row">
        <div className="agg-label">o ver agregado al nivel:</div>
        <div className="agg-buttons">
          <button className="btn-ghost" disabled={!sel.dep || loading}
                  onClick={() => consultarAgregado('departamento')}>Departamento</button>
          <button className="btn-ghost" disabled={!sel.prov || loading}
                  onClick={() => consultarAgregado('provincia')}>Provincia</button>
          <button className="btn-ghost" disabled={!sel.dist || loading}
                  onClick={() => consultarAgregado('distrito')}>Distrito</button>
        </div>
      </div>
    </div>
  )
}

function Field({ label, value, onChange, options, placeholder, disabled }) {
  return (
    <div className="field">
      <label>{label}</label>
      <select value={value} onChange={e => onChange(e.target.value)} disabled={disabled}>
        <option value="">{placeholder}</option>
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  )
}

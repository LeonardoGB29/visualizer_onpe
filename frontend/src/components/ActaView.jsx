import { useState } from 'react'

const SPECIAL = new Set([80, 81, 82, 83]) // BLANCO, NULO, etc.

// Paleta azul/verde/gris derivada del logo UNSA CC
const PALETTE = [
  '#0F2557', '#1B3A8C', '#3A5BB5', '#5E83D0',
  '#7BAE1A', '#A4D233', '#C2E266', '#6E6E6E',
  '#0B1F4A', '#2B4FA0', '#88BF2A', '#9B9B9B',
]
const colorFor = (i, special) => special ? '#9B9B9B' : PALETTE[i % PALETTE.length]

export default function ActaView({ acta }) {
  const [hover, setHover] = useState(null)   // { i, x, y }

  if (!acta) {
    return (
      <div className="card empty">
        <img src="/unsa-cc-logo.png" alt="" />
        <div className="big">Listo para consultar</div>
        <div>Seleccione una mesa para ver el acta resuelta por el cluster.</div>
      </div>
    )
  }
  if (acta.error) {
    return <div className="card empty"><div className="big">Error</div><div>{acta.error}</div></div>
  }

  const d = acta.data || acta
  const partidos = [...(d.detalle || [])].sort((a, b) => b.nvotos - a.nvotos)
  const totalVotos = partidos.reduce((s, p) => s + p.nvotos, 0) || 1

  return (
    <div className="result">
      <div className="mesa-banner">
        <h3>
          Mesa {d.codigoMesa}
          <span className="badge">{d.descripcionEstadoActa || 'Sin estado'}</span>
        </h3>
        <div className="where">
          {d.ubigeoNivel01} · {d.ubigeoNivel02} · {d.ubigeoNivel03}
          {d.nombreLocalVotacion ? ` — ${d.nombreLocalVotacion}` : ''}
        </div>
        <div className="stats">
          <Stat k="Electores hábiles" v={d.totalElectoresHabiles} />
          <Stat k="Votos emitidos" v={d.totalVotosEmitidos} />
          <Stat k="Votos válidos" v={d.totalVotosValidos} />
          <Stat k="Participación" v={`${(d.porcentajeParticipacionCiudadana ?? 0).toFixed(2)}%`} />
        </div>
      </div>

      <div className="card">
        <h2>Distribución de votos</h2>
        <div className="charts">
          <Donut partidos={partidos} totalVotos={totalVotos} hover={hover} setHover={setHover} />
          <Bars partidos={partidos} totalVotos={totalVotos} hover={hover} setHover={setHover} />
        </div>
      </div>

      <div className="card">
        <h2>Detalle por agrupación política</h2>
        <DetalleLista partidos={partidos} totalVotos={totalVotos} />
      </div>

      {hover && <Tooltip hover={hover} partidos={partidos} totalVotos={totalVotos} d={d} />}
    </div>
  )
}

/* ---------- Donut ---------- */
function Donut({ partidos, totalVotos, hover, setHover }) {
  const size = 280, r = 110, cx = size / 2, cy = size / 2, stroke = 42
  let acc = 0
  const segs = partidos.map((p, i) => {
    const frac = p.nvotos / totalVotos
    const start = acc, end = acc + frac
    acc = end
    return { p, i, start, end, frac, color: colorFor(i, SPECIAL.has(p.nagrupacionPolitica)) }
  })

  const top = partidos[0]
  return (
    <div>
      <div className="chart-title">Por agrupación (donut)</div>
      <div className="donut-wrap">
        <svg viewBox={`0 0 ${size} ${size}`}>
          <circle cx={cx} cy={cy} r={r} fill="none" stroke="rgba(27,58,140,0.08)" strokeWidth={stroke} />
          {segs.map(s => (
            <Arc key={s.i} cx={cx} cy={cy} r={r} stroke={stroke}
                 start={s.start} end={s.end} color={s.color}
                 className={`donut-seg ${hover ? (hover.i === s.i ? 'active' : 'dim') : ''}`}
                 onEnter={(e) => setHover({ i: s.i, x: e.clientX, y: e.clientY })}
                 onMove={(e) => setHover({ i: s.i, x: e.clientX, y: e.clientY })}
                 onLeave={() => setHover(null)} />
          ))}
        </svg>
        <div className="donut-center">
          <div className="lbl">Más votado</div>
          <div className="val">{top ? `${((top.nvotos / totalVotos) * 100).toFixed(1)}%` : '—'}</div>
          <div className="sub">{top?.descripcion}</div>
        </div>
      </div>
      <div className="legend">
        {segs.slice(0, 6).map(s => (
          <span key={s.i}><span className="sw" style={{ background: s.color }} />{s.p.descripcion}</span>
        ))}
        {segs.length > 6 && <span style={{ color: 'var(--muted)' }}>+{segs.length - 6} más</span>}
      </div>
    </div>
  )
}

function Arc({ cx, cy, r, stroke, start, end, color, className, onEnter, onMove, onLeave }) {
  const a0 = start * 2 * Math.PI - Math.PI / 2
  const a1 = end * 2 * Math.PI - Math.PI / 2
  const x0 = cx + r * Math.cos(a0), y0 = cy + r * Math.sin(a0)
  const x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1)
  const large = end - start > 0.5 ? 1 : 0
  // arco vacio (frac = 0) lo evitamos
  if (end - start <= 0) return null
  // arco completo (1.0) -> usar dos arcos
  if (end - start >= 0.9999) {
    return (
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={color} strokeWidth={stroke}
              className={className} onMouseEnter={onEnter} onMouseMove={onMove} onMouseLeave={onLeave} />
    )
  }
  const dPath = `M ${x0} ${y0} A ${r} ${r} 0 ${large} 1 ${x1} ${y1}`
  return (
    <path d={dPath} fill="none" stroke={color} strokeWidth={stroke}
          className={className}
          onMouseEnter={onEnter} onMouseMove={onMove} onMouseLeave={onLeave} />
  )
}

/* ---------- Bars (horizontal) ---------- */
function Bars({ partidos, totalVotos, hover, setHover }) {
  const max = partidos.reduce((m, p) => Math.max(m, p.nvotos), 1)
  return (
    <div>
      <div className="chart-title">Por agrupación (barras)</div>
      <div className="bars">
        {partidos.map((p, i) => {
          const pct = (p.nvotos / totalVotos) * 100
          const w = (p.nvotos / max) * 100
          return (
            <div key={`${p.nagrupacionPolitica}-${p.ccodigo}`}
                 className={`bar-row ${hover && hover.i !== i ? 'dim' : ''}`}
                 onMouseEnter={(e) => setHover({ i, x: e.clientX, y: e.clientY })}
                 onMouseMove={(e) => setHover({ i, x: e.clientX, y: e.clientY })}
                 onMouseLeave={() => setHover(null)}>
              <div className="pname" title={p.descripcion}>{p.descripcion}</div>
              <div className="bar-track">
                <div className="bar-fill" style={{
                  width: `${w}%`,
                  background: SPECIAL.has(p.nagrupacionPolitica)
                    ? 'linear-gradient(90deg, #6E6E6E, #9B9B9B)'
                    : undefined
                }} />
              </div>
              <div className="bar-num">
                <span className="n">{p.nvotos}</span>
                <span className="p">{pct.toFixed(1)}%</span>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/* ---------- Detalle textual debajo ---------- */
function DetalleLista({ partidos, totalVotos }) {
  return (
    <div className="partidos">
      {partidos.map(p => {
        const candidato = p.candidato?.[0]
        const pctEmitidos = (p.nvotos / totalVotos) * 100
        return (
          <div key={`${p.nagrupacionPolitica}-${p.ccodigo}`}
               className={`partido ${SPECIAL.has(p.nagrupacionPolitica) ? 'special' : ''}`}>
            <div>
              <div className="name">{p.descripcion}</div>
              {candidato && (
                <div className="meta">
                  {candidato.nombres} {candidato.apellidoPaterno} {candidato.apellidoMaterno}
                </div>
              )}
              <div className="meta" style={{ marginTop: 4 }}>
                {p.nvotos} votos · {(p.nporcentajeVotosValidos ?? 0).toFixed(2)}% de válidos
                · {pctEmitidos.toFixed(2)}% del total
              </div>
            </div>
            <div className="votos">
              <div className="n">{p.nvotos}</div>
              <div className="pct">{(p.nporcentajeVotosValidos ?? 0).toFixed(2)}% válidos</div>
            </div>
          </div>
        )
      })}
    </div>
  )
}

/* ---------- Tooltip flotante ---------- */
function Tooltip({ hover, partidos, totalVotos, d }) {
  const p = partidos[hover.i]
  if (!p) return null
  const pctEmitidos = (p.nvotos / totalVotos) * 100
  const pctValidos = p.nporcentajeVotosValidos ?? (p.nvotos / (d.totalVotosValidos || 1) * 100)
  const cand = p.candidato?.[0]
  const offset = 14
  // mantener tooltip dentro de viewport
  const x = Math.min(hover.x + offset, window.innerWidth - 280)
  const y = Math.min(hover.y + offset, window.innerHeight - 130)
  return (
    <div className="chart-tooltip" style={{ left: x, top: y }}>
      <div className="t-name">{p.descripcion}</div>
      {cand && (
        <div className="t-row" style={{ marginBottom: 6, opacity: 0.85 }}>
          {cand.nombres} {cand.apellidoPaterno} {cand.apellidoMaterno}
        </div>
      )}
      <div className="t-row"><span className="k">Votos</span><b>{p.nvotos}</b></div>
      <div className="t-row"><span className="k">% válidos</span><b>{pctValidos.toFixed(2)}%</b></div>
      <div className="t-row"><span className="k">% del total</span><b>{pctEmitidos.toFixed(2)}%</b></div>
    </div>
  )
}

function Stat({ k, v }) {
  return <div className="stat"><div className="k">{k}</div><div className="v">{v ?? '—'}</div></div>
}

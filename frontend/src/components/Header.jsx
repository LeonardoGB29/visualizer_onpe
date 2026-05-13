export default function Header() {
  return (
    <header className="header">
      <div className="logo">
        <img src="/unsa-cc-logo.png" alt="UNSA Ciencia de la Computación" />
      </div>
      <div>
        <h1>Visualizador de Actas ONPE</h1>
        <div className="subtitle">Escuela de Ciencia de la Computación · UNSA</div>
      </div>
      <div className="tag"><span className="dot" />Cluster · 8 nodos</div>
    </header>
  )
}

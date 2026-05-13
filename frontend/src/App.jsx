import { useState } from 'react'
import Header from './components/Header.jsx'
import UbigeoSelector from './components/UbigeoSelector.jsx'
import ActaView from './components/ActaView.jsx'

export default function App() {
  const [acta, setActa] = useState(null)
  return (
    <>
      <Header />
      <main className="shell">
        <UbigeoSelector onConsultar={setActa} />
        <ActaView acta={acta} />
      </main>
      <footer className="footer">
        Visualizador ONPE · Ciencia de la Computación UNSA — backend distribuido sobre 8 nodos
      </footer>
    </>
  )
}

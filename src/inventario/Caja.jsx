import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { Modal } from './Formularios'
import { Ventas } from './Pantallas'
import { dinero, hoy, PAGOS } from './Utilidades'

const num = (x) => Number(x) || 0

function calcular(caja, ventas, gastos) {
  const m = {}
  PAGOS.forEach((p) => {
    m[p] = { ent: 0, sal: 0 }
  })
  ventas.forEach((v) => {
    if (!m[v.pago]) m[v.pago] = { ent: 0, sal: 0 }
    m[v.pago].ent += num(v.cantidad) * num(v.precio)
  })
  gastos.forEach((g) => {
    if (!m[g.pago]) m[g.pago] = { ent: 0, sal: 0 }
    m[g.pago].sal += num(g.monto)
  })
  const esperado = {}
  Object.keys(m).forEach((p) => {
    esperado[p] = m[p].ent - m[p].sal + (p === 'Efectivo' ? num(caja.base) : 0)
  })
  const usados = Object.keys(m).filter((p) => p === 'Efectivo' || m[p].ent || m[p].sal)
  return { m, esperado, usados }
}

const clase = (d) => (d < 0 ? 'neg' : d > 0 ? 'aviso' : 'pos')
const texto = (d) => (d === 0 ? '✓ Cuadra' : (d > 0 ? 'Sobra ' : 'Falta ') + dinero(Math.abs(d)))

function FormCierre({ dia, usados, esperado, cerrar, listo }) {
  const [cont, setCont] = useState({})
  const [msg, setMsg] = useState('')
  const [ocupado, setOcupado] = useState(false)

  async function guardar() {
    const contado = {}
    const esp = {}
    usados.forEach((p) => {
      esp[p] = esperado[p]
      contado[p] = cont[p] === undefined || cont[p] === '' ? esperado[p] : Number(cont[p])
    })
    const n = new Date()
    const hora = String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0')
    setOcupado(true)
    const { error } = await supabase
      .from('cajas')
      .update({ contado: { contado, esperado: esp }, hora_cierre: hora })
      .eq('fecha', dia)
    setOcupado(false)
    if (error) return setMsg('No se pudo cerrar: ' + error.message)
    listo()
  }

  return (
    <Modal titulo="Cerrar caja" cerrar={cerrar}>
      <p className="etq">Cuenta lo que realmente hay y escríbelo. Si lo dejas vacío, se toma como exacto.</p>
      {usados.map((p) => (
        <div key={p}>
          <label>{p} · debería haber {dinero(esperado[p])}</label>
          <input
            type="number"
            inputMode="numeric"
            placeholder={String(esperado[p])}
            value={cont[p] === undefined ? '' : cont[p]}
            onChange={(e) => setCont({ ...cont, [p]: e.target.value })}
          />
        </div>
      ))}
      <div className="fila-fin">
        <button className="b-rojo" onClick={guardar} disabled={ocupado}>Cerrar caja</button>
        <button className="b-gris" onClick={cerrar}>Cancelar</button>
      </div>
      {msg && <p className="error">{msg}</p>}
    </Modal>
  )
}

export function Caja({ ventasMes }) {
  const dia = hoy()
  const [caja, setCaja] = useState(null)
  const [ventas, setVentas] = useState([])
  const [gastos, setGastos] = useState([])
  const [previas, setPrevias] = useState([])
  const [cargado, setCargado] = useState(false)
  const [error, setError] = useState('')
  const [base, setBase] = useState('')
  const [modal, setModal] = useState(false)

  const cargar = useCallback(async () => {
    const [c, v, g, h] = await Promise.all([
      supabase.from('cajas').select('*').eq('fecha', dia).maybeSingle(),
      supabase.from('ventas').select('pago,cantidad,precio').eq('fecha', dia),
      supabase.from('gastos').select('pago,monto').eq('fecha', dia),
      supabase
        .from('cajas')
        .select('*')
        .not('hora_cierre', 'is', null)
        .neq('fecha', dia)
        .order('fecha', { ascending: false })
        .limit(10),
    ])
    const fallo = c.error || v.error || g.error || h.error
    if (fallo) {
      setError(fallo.message)
    } else {
      setError('')
      setCaja(c.data)
      setVentas(v.data)
      setGastos(g.data)
      setPrevias(h.data)
    }
    setCargado(true)
  }, [dia])

  useEffect(() => {
    cargar()
  }, [cargar])

  async function abrir() {
    if (base === '' || Number(base) < 0) return setError('Escribe la base (puede ser 0)')
    const { error: e } = await supabase.from('cajas').insert({ fecha: dia, base: Number(base) })
    if (e) setError(e.message)
    else cargar()
  }

  const abierta = cargado && caja
  const { m, esperado, usados } = abierta
    ? calcular(caja, ventas, gastos)
    : { m: {}, esperado: {}, usados: [] }
  const cierre = abierta && caja.hora_cierre && caja.contado && caja.contado.esperado ? caja.contado : null
  const ks = cierre ? Object.keys(cierre.esperado) : []
  const dif = (p) => num(cierre.contado[p]) - num(cierre.esperado[p])
  const dTotal = cierre ? ks.reduce((a, p) => a + dif(p), 0) : 0
  const totalDebe = usados.reduce((a, p) => a + esperado[p], 0)

  return (
    <>
      <h1>Caja de hoy</h1>
      {error && <p className="error">{error}</p>}
      {!cargado && <p>Cargando…</p>}

      {cargado && !caja && (
        <div className="panel">
          <b>La caja de hoy no está abierta</b>
          <p className="etq">¿Con cuánto efectivo arrancas el día (la base)?</p>
          <div className="fila-base">
            <input
              type="number"
              inputMode="numeric"
              placeholder="Ej: 100000"
              value={base}
              onChange={(e) => setBase(e.target.value)}
            />
            <button className="b-rojo" onClick={abrir}>Abrir caja</button>
          </div>
        </div>
      )}

      {abierta && cierre && (
        <div className="panel">
          <b>Caja de hoy cerrada a las {caja.hora_cierre}</b> · base {dinero(caja.base)}
          <table className="tb">
            <thead>
              <tr><th>Medio</th><th>Debía haber</th><th>Contado</th><th>Diferencia</th></tr>
            </thead>
            <tbody>
              {ks.map((p) => (
                <tr key={p}>
                  <td>{p}</td>
                  <td>{dinero(cierre.esperado[p])}</td>
                  <td>{dinero(cierre.contado[p])}</td>
                  <td className={clase(dif(p))}>{texto(dif(p))}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className={clase(dTotal)} style={{ fontWeight: 800, marginBottom: 0 }}>
            {dTotal === 0
              ? 'La caja cuadró perfecto'
              : (dTotal < 0 ? 'Faltaron ' : 'Sobraron ') + dinero(Math.abs(dTotal)) + ' en total'}
          </p>
        </div>
      )}

      {abierta && !cierre && (
        <div className="panel">
          <b>Caja abierta</b> · base en efectivo {dinero(caja.base)}
          <table className="tb">
            <thead>
              <tr><th>Medio</th><th>Entró</th><th>Salió</th><th>Debe haber</th></tr>
            </thead>
            <tbody>
              {usados.map((p) => (
                <tr key={p}>
                  <td>{p}</td>
                  <td>{dinero(m[p].ent)}</td>
                  <td>{m[p].sal ? '−' + dinero(m[p].sal) : '$0'}</td>
                  <td><b>{dinero(esperado[p])}</b></td>
                </tr>
              ))}
              <tr className="total">
                <td>Total</td><td></td><td></td><td>{dinero(totalDebe)}</td>
              </tr>
            </tbody>
          </table>
          <p className="etq">
            Entró = ventas y abonos de hoy. Salió = gastos de hoy. El efectivo incluye la base.
          </p>
          <button className="b-rojo" style={{ width: '100%' }} onClick={() => setModal(true)}>
            Cerrar caja y contar
          </button>
        </div>
      )}

      {previas.length > 0 && (
        <>
          <h2>Cierres de caja anteriores</h2>
          <div className="lista">
            {previas.map((c) => {
              const e = c.contado && c.contado.esperado ? c.contado : null
              const d = e
                ? Object.keys(e.esperado).reduce((a, p) => a + num(e.contado[p]) - num(e.esperado[p]), 0)
                : 0
              return (
                <div className="item" key={c.fecha}>
                  <div>
                    <div className="item-titulo">{c.fecha}</div>
                    <div className="item-sub">Base {dinero(c.base)} · cerrada {c.hora_cierre}</div>
                  </div>
                  <div className={'item-precio ' + clase(d)}>
                    {d === 0 ? 'Cuadró' : (d < 0 ? 'Faltó ' : 'Sobró ') + dinero(Math.abs(d))}
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}

      <div style={{ marginTop: 28 }}>
        <Ventas ventas={ventasMes} />
      </div>

      {modal && (
        <FormCierre
          dia={dia}
          usados={usados}
          esperado={esperado}
          cerrar={() => setModal(false)}
          listo={() => {
            setModal(false)
            cargar()
          }}
        />
      )}
    </>
  )
}

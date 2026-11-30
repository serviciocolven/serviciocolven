import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { Modal } from './Formularios'
import { dinero, hoy, PAGOS } from './Utilidades'

const num = (x) => Number(x) || 0

const ESTADOS = {
  recibido: 'Recibido',
  reparando: 'En reparación',
  listo: 'Listo para entregar',
  entregado: 'Entregado',
}

const nOrd = (r) => '#' + String(r.numero).padStart(4, '0')

function sumarDias(fecha, n) {
  const d = new Date(fecha + 'T12:00:00')
  d.setDate(d.getDate() + Number(n))
  return d.toLocaleDateString('en-CA')
}

function numeroWa(tel) {
  let d = String(tel || '').replace(/\D/g, '')
  if (d.length === 10) d = '57' + d
  return d
}

function mensaje(r, tipo) {
  const saldo = num(r.precio) - num(r.abono)
  const garantia = num(r.garantia_dias)
  if (tipo === 'recibo') {
    return (
      '*SERVICIOCOLVEN*\nComprobante de recibido\n\n' +
      'Orden: ' + nOrd(r) + '\n' +
      'Fecha: ' + r.fecha + '\n' +
      'Cliente: ' + r.cliente + '\n' +
      'Equipo: ' + r.equipo + ' ' + r.modelo + '\n' +
      'Falla / trabajo: ' + (r.falla || '—') + '\n\n' +
      'Valor: ' + dinero(r.precio) + '\n' +
      'Abono: ' + dinero(r.abono) + '\n' +
      'Saldo: ' + dinero(saldo) + '\n\n' +
      'Presente este número de orden para retirar su equipo.' +
      (garantia ? '\nEl trabajo tiene garantía de ' + garantia + ' días desde la entrega.' : '')
    )
  }
  if (tipo === 'listo') {
    return (
      'Hola ' + r.cliente + ', le saludamos de *SERVICIOCOLVEN*.\n\n' +
      'Su ' + r.equipo.toLowerCase() + ' ' + r.modelo + ' (orden ' + nOrd(r) + ') ya está listo para recoger.\n' +
      'Saldo pendiente: ' + dinero(saldo) + '\n\n' +
      '¡Lo esperamos!'
    )
  }
  const fe = r.fecha_entrega || hoy()
  return (
    '*SERVICIOCOLVEN*\nComprobante de entrega\n\n' +
    'Orden: ' + nOrd(r) + '\n' +
    'Cliente: ' + r.cliente + '\n' +
    'Equipo: ' + r.equipo + ' ' + r.modelo + '\n' +
    'Trabajo: ' + (r.falla || '—') + '\n' +
    'Total pagado: ' + dinero(r.precio) + '\n' +
    'Fecha de entrega: ' + fe +
    (garantia ? '\nGarantía: ' + garantia + ' días, hasta el ' + sumarDias(fe, garantia) + '.' : '') +
    '\n\n¡Gracias por confiar en nosotros!'
  )
}

function ModalWa({ r, tipo, titulo, cerrar }) {
  const txt = mensaje(r, tipo)
  const tel = numeroWa(r.telefono)
  const [aviso, setAviso] = useState('')

  async function copiar() {
    try {
      await navigator.clipboard.writeText(txt)
      setAviso('Mensaje copiado')
    } catch (e) {
      setAviso('No se pudo copiar')
    }
  }

  return (
    <Modal titulo={titulo} cerrar={cerrar}>
      <p className="etq">Mensaje para {r.cliente}{r.telefono ? ' · ' + r.telefono : ''}</p>
      <div className="wa-texto">{txt}</div>
      <div className="fila-fin">
        {tel.length >= 11 ? (
          <a
            className="btn-wa"
            href={'https://wa.me/' + tel + '?text=' + encodeURIComponent(txt)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Enviar por WhatsApp
          </a>
        ) : (
          <span className="error">Falta un teléfono válido para WhatsApp</span>
        )}
        <button className="b-gris" onClick={copiar}>Copiar</button>
        <button className="b-gris" onClick={cerrar}>Cerrar</button>
      </div>
      {aviso && <p className="etq">{aviso}</p>}
    </Modal>
  )
}

function FormReparacion({ cerrar, listo }) {
  const [f, setF] = useState({
    cliente: '', telefono: '', equipo: 'Celular', modelo: '', falla: '',
    precio: '', abono: 0, pago: 'Efectivo', garantia: 30,
  })
  const [msg, setMsg] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const poner = (k) => (e) => setF({ ...f, [k]: e.target.value })

  async function guardar() {
    const precio = num(f.precio)
    const abono = num(f.abono)
    if (!f.cliente.trim() || !f.modelo.trim()) return setMsg('Falta el cliente o el modelo')
    if (precio > 0 && abono > precio) return setMsg('El abono no puede ser mayor al precio')
    setOcupado(true)
    const { data, error } = await supabase
      .from('reparaciones')
      .insert({
        cliente: f.cliente.trim(),
        telefono: f.telefono.trim(),
        equipo: f.equipo,
        modelo: f.modelo.trim(),
        falla: f.falla.trim(),
        precio,
        abono,
        garantia_dias: Number(f.garantia),
      })
      .select()
      .single()
    if (error) {
      setOcupado(false)
      return setMsg('No se pudo guardar: ' + error.message)
    }
    if (abono > 0) {
      const { error: e2 } = await supabase.from('ventas').insert({
        descripcion: 'Abono reparación ' + nOrd(data) + ' · ' + data.modelo,
        cantidad: 1,
        precio: abono,
        costo: 0,
        pago: f.pago,
      })
      if (e2) return setMsg('El equipo quedó guardado (' + nOrd(data) + '), pero falló el abono: ' + e2.message)
    }
    setOcupado(false)
    listo(data)
  }

  return (
    <Modal titulo="Recibir equipo" cerrar={cerrar}>
      <div className="dos">
        <div>
          <label>Cliente</label>
          <input value={f.cliente} onChange={poner('cliente')} />
        </div>
        <div>
          <label>Teléfono</label>
          <input inputMode="tel" value={f.telefono} onChange={poner('telefono')} />
        </div>
        <div>
          <label>Equipo</label>
          <select value={f.equipo} onChange={poner('equipo')}>
            <option>Celular</option>
            <option>Computador</option>
            <option>Tablet</option>
          </select>
        </div>
        <div>
          <label>Marca y modelo</label>
          <input value={f.modelo} onChange={poner('modelo')} />
        </div>
      </div>
      <label>Falla o trabajo</label>
      <input value={f.falla} onChange={poner('falla')} placeholder="Ej: no carga, cambio de pantalla" />
      <div className="dos">
        <div>
          <label>Precio</label>
          <input type="number" inputMode="numeric" value={f.precio} onChange={poner('precio')} />
        </div>
        <div>
          <label>Abono</label>
          <input type="number" inputMode="numeric" value={f.abono} onChange={poner('abono')} />
        </div>
        <div>
          <label>Abono pagado con</label>
          <select value={f.pago} onChange={poner('pago')}>
            {PAGOS.map((p) => <option key={p}>{p}</option>)}
          </select>
        </div>
        <div>
          <label>Garantía</label>
          <select value={f.garantia} onChange={poner('garantia')}>
            <option value="0">Sin garantía</option>
            <option value="15">15 días</option>
            <option value="30">30 días</option>
            <option value="60">60 días</option>
            <option value="90">90 días</option>
          </select>
        </div>
      </div>
      <div className="fila-fin">
        <button className="b-rojo" onClick={guardar} disabled={ocupado}>Guardar</button>
        <button className="b-gris" onClick={cerrar}>Cancelar</button>
      </div>
      {msg && <p className="error">{msg}</p>}
    </Modal>
  )
}

function FormEntrega({ r, cerrar, listo }) {
  const saldo = num(r.precio) - num(r.abono)
  const [pago, setPago] = useState('Efectivo')
  const [msg, setMsg] = useState('')
  const [ocupado, setOcupado] = useState(false)

  async function entregar() {
    setOcupado(true)
    const { data, error } = await supabase
      .from('reparaciones')
      .update({ estado: 'entregado', fecha_entrega: hoy() })
      .eq('id', r.id)
      .eq('estado', 'listo')
      .select()
      .single()
    if (error || !data) {
      setOcupado(false)
      return setMsg('No se pudo entregar. Recarga e intenta de nuevo.')
    }
    if (saldo > 0) {
      const { error: e2 } = await supabase.from('ventas').insert({
        descripcion: 'Reparación ' + nOrd(r) + ' · ' + r.modelo,
        cantidad: 1,
        precio: saldo,
        costo: 0,
        pago,
      })
      if (e2) return setMsg('Quedó entregado, pero falló el registro del cobro: ' + e2.message)
    }
    listo(data)
  }

  return (
    <Modal titulo={'Entregar ' + nOrd(r)} cerrar={cerrar}>
      <p>{r.cliente} · {r.modelo}</p>
      <div className="panel">
        <span className="etq">Saldo a cobrar</span>
        <div className="grande-num">{dinero(saldo)}</div>
      </div>
      {saldo > 0 && (
        <>
          <label>Pagó con</label>
          <select value={pago} onChange={(e) => setPago(e.target.value)}>
            {PAGOS.map((p) => <option key={p}>{p}</option>)}
          </select>
        </>
      )}
      <div className="fila-fin">
        <button className="b-rojo" onClick={entregar} disabled={ocupado}>Entregar equipo</button>
        <button className="b-gris" onClick={cerrar}>Cancelar</button>
      </div>
      {msg && <p className="error">{msg}</p>}
    </Modal>
  )
}

function Tarjeta({ r, avanzar, wa }) {
  const saldo = num(r.precio) - num(r.abono)
  return (
    <div className="item">
      <div>
        <div className="item-titulo">
          {nOrd(r)} · {r.modelo}
          <span className={'chip est-' + r.estado}>{ESTADOS[r.estado]}</span>
        </div>
        <div className="item-sub">
          {r.equipo} · {r.falla || 'Sin detalle'}
          <br />
          {r.cliente}{r.telefono ? ' · ' + r.telefono : ''} · {r.fecha}
          {r.estado === 'entregado' && num(r.garantia_dias) > 0 && (
            <>
              <br />
              Garantía hasta {sumarDias(r.fecha_entrega || r.fecha, r.garantia_dias)}
            </>
          )}
        </div>
      </div>
      <div className="item-precio">
        {dinero(r.precio)}
        <div className="item-sub">{r.estado === 'entregado' ? 'Pagado' : 'Debe ' + dinero(saldo)}</div>
      </div>
      <div className="item-acciones">
        {r.estado === 'recibido' && (
          <>
            <button className="b-rojo" onClick={() => avanzar(r)}>Empezar reparación</button>
            <button className="b-gris" onClick={() => wa(r, 'recibo', 'Recibo de la orden')}>Recibo por WhatsApp</button>
          </>
        )}
        {r.estado === 'reparando' && (
          <>
            <button className="b-rojo" onClick={() => avanzar(r)}>Marcar listo</button>
            <button className="b-gris" onClick={() => wa(r, 'recibo', 'Recibo de la orden')}>Recibo por WhatsApp</button>
          </>
        )}
        {r.estado === 'listo' && (
          <>
            <button className="b-rojo" onClick={() => avanzar(r)}>Entregar y cobrar</button>
            <button className="b-gris" onClick={() => wa(r, 'listo', 'Avisar que está listo')}>Avisar que está listo</button>
          </>
        )}
        {r.estado === 'entregado' && (
          <button className="b-gris" onClick={() => wa(r, 'entrega', 'Comprobante de entrega')}>Comprobante de entrega</button>
        )}
      </div>
    </div>
  )
}

export function Taller() {
  const [reps, setReps] = useState([])
  const [error, setError] = useState('')
  const [modal, setModal] = useState(null)
  const [filtro, setFiltro] = useState('activas')

  const cargar = useCallback(async () => {
    const { data, error: e } = await supabase
      .from('reparaciones')
      .select('*')
      .order('numero', { ascending: false })
      .limit(200)
    if (e) {
      setError(e.message)
    } else {
      setError('')
      setReps(data)
    }
  }, [])

  useEffect(() => {
    cargar()
  }, [cargar])

  const cerrar = () => setModal(null)
  const wa = (r, tipo, titulo) => setModal(<ModalWa r={r} tipo={tipo} titulo={titulo} cerrar={cerrar} />)

  async function avanzar(r) {
    if (r.estado === 'recibido') {
      const { error: e } = await supabase.from('reparaciones').update({ estado: 'reparando' }).eq('id', r.id)
      if (e) return setError(e.message)
      cargar()
    } else if (r.estado === 'reparando') {
      const { error: e } = await supabase.from('reparaciones').update({ estado: 'listo' }).eq('id', r.id)
      if (e) return setError(e.message)
      cargar()
      wa({ ...r, estado: 'listo' }, 'listo', '¡Listo! Avísale al cliente')
    } else if (r.estado === 'listo') {
      setModal(
        <FormEntrega
          r={r}
          cerrar={cerrar}
          listo={(x) => {
            cargar()
            wa(x, 'entrega', 'Equipo entregado ✓')
          }}
        />
      )
    }
  }

  const lista = reps.filter((r) => filtro === 'todas' || r.estado !== 'entregado')

  return (
    <>
      <h1>Taller</h1>
      <div className="filtros">
        <button className={'chip-btn' + (filtro === 'activas' ? ' on' : '')} onClick={() => setFiltro('activas')}>Activas</button>
        <button className={'chip-btn' + (filtro === 'todas' ? ' on' : '')} onClick={() => setFiltro('todas')}>Todas</button>
      </div>
      {error && <p className="error">{error}</p>}
      <div className="lista">
        {lista.length ? (
          lista.map((r) => <Tarjeta key={r.id} r={r} avanzar={avanzar} wa={wa} />)
        ) : (
          <div className="vacio">Sin reparaciones. Toca + para recibir un equipo.</div>
        )}
      </div>
      <button
        className="fab"
        aria-label="Recibir equipo"
        onClick={() =>
          setModal(
            <FormReparacion
              cerrar={cerrar}
              listo={(r) => {
                cargar()
                wa(r, 'recibo', 'Equipo recibido ✓')
              }}
            />
          )
        }
      >
        +
      </button>
      {modal}
    </>
  )
       }

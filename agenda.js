/**
 * AGENDA.JS · Lo que pasa en el celular de cada una, y en el del local.
 * La clave viene en el link, después del #. Esa parte el navegador no se la manda
 * a GitHub: solo viaja al script, que decide qué mostrar.
 * Acá no se esconde nada: si algo no se ve, es porque el script no lo mandó.
 */

const $ = id => document.getElementById(id);
const clave = location.hash.slice(1);
let nombreVariante; // 'pelo largo', 'perro grande': viene de la planilla
const NOMBRES_DE_ESTADO = { 'vino': 'Vino', 'no vino': 'No vino', 'confirmado': 'Confirmado' };

// --- Hablar con el script ---

/** Va por POST para que la clave no quede escrita en la dirección. */
async function pedir(datos, opciones = {}) {
  comprobarDireccion();
  const respuesta = await fetch(URL_SCRIPT, { method: 'POST', body: JSON.stringify({ clave, ...datos }), ...opciones });
  const { ok, datos: contenido, error } = await respuesta.json();
  if (!ok) {
    const rechazo = new Error(error);
    rechazo.delScript = true; // el script contestó: el mensaje se puede mostrar
    throw rechazo;
  }
  return contenido;
}

// --- Ayudas para mostrar ---

function avisar(texto, esError = false) {
  $('aviso').textContent = texto;
  $('aviso').classList.toggle('error', esError);
  if (esError) $('aviso').scrollIntoView({ block: 'center' });
}

function mostrarError(error) {
  avisar(error.delScript ? error.message : 'No pudimos conectarnos. Revisá tu conexión y recargá la página.', true);
}

const pesos = numero => '$' + numero.toLocaleString('es-AR');

/** Crea un elemento. Los textos se agregan como texto, nunca como HTML. */
function crear(etiqueta, clase, ...contenido) {
  const elemento = document.createElement(etiqueta);
  if (clase) elemento.className = clase;
  elemento.append(...contenido);
  return elemento;
}

/** 'aaaa-mm-dd' -> 'martes 29/12'. Se usa UTC para que la fecha no se corra un día. */
function fechaLinda(fecha) {
  const d = new Date(fecha + 'T00:00:00Z');
  return `${d.toLocaleDateString('es-AR', { weekday: 'long', timeZone: 'UTC' })} ${d.getUTCDate()}/${d.getUTCMonth() + 1}`;
}

const mayuscula = texto => texto[0].toUpperCase() + texto.slice(1);

/** '2026-12' -> 'Diciembre' */
const nombreDelMes = mes => mayuscula(new Date(mes + '-01T00:00:00Z').toLocaleDateString('es-AR', { month: 'long', timeZone: 'UTC' }));

/** Separa una lista de turnos por día: [['2026-12-29', [...]], ...] */
function porDia(turnos) {
  const dias = new Map();
  turnos.forEach(t => dias.set(t.fecha, [...(dias.get(t.fecha) || []), t]));
  return [...dias];
}

function seccion(titulo, nota, ...contenido) {
  return crear('section', '', crear('h2', '', titulo), ...(nota ? [crear('p', 'nota', nota)] : []), ...contenido);
}

function boton(texto, clase, alTocar) {
  const b = crear('button', clase, texto);
  b.type = 'button';
  b.addEventListener('click', alTocar);
  return b;
}

// --- La agenda de un profesional ---

function mostrarAgenda(agenda) {
  $('titulo').textContent = 'Agenda de ' + agenda.nombre;
  const deHoy = agenda.turnos.filter(t => t.fecha === agenda.hoy);
  const partes = [];
  if (agenda.sinMarcar.length > 0) {
    partes.push(seccion('Te falta marcar', 'Hasta que los marques, no suman a tu comisión.',
      ...agenda.sinMarcar.map(t => filaDeAgenda(t, true))));
    if (!agenda.comisiones) partes[0].querySelector('.nota').remove(); // quien no cobra comisión
  }
  partes.push(seccion('Hoy, ' + fechaLinda(agenda.hoy), deHoy.length === 0 ? 'No tenés turnos.' : '',
    ...deHoy.map(t => filaDeAgenda(t))));
  if (agenda.comisiones) partes.push(cajaDeComision(agenda.comisiones));
  porDia(agenda.turnos.filter(t => t.fecha > agenda.hoy)).forEach(([fecha, turnos]) => {
    partes.push(seccion(mayuscula(fechaLinda(fecha)), '', ...turnos.map(t => filaDeAgenda(t))));
  });
  $('contenido').replaceChildren(...partes);
}

function filaDeAgenda(t, conFecha = false) {
  const hora = crear('div', 'hora', t.hora, crear('small', '', conFecha ? fechaLinda(t.fecha).replace(/^(...)\S*/, '$1') : t.termina ? 'a ' + t.termina : ''));
  const quien = crear('div', 'quien', crear('b', '', t.cliente),
    crear('span', '', `${t.servicio}${t.conVariante ? ', ' + nombreVariante : ''} · ${pesos(t.precio)}`));
  if (t.estado === 'pendiente de sena') quien.append(crear('span', 'falta', 'Falta la seña'));
  const estado = NOMBRES_DE_ESTADO[t.estado];
  if (estado) quien.append(crear('span', '', estado + (t.estado === 'vino' ? ': pagó ' + pesos(t.cobrado) : '')));

  const fila = crear('article', 'turno', hora, quien);
  if (t.sePuedeMarcar) {
    const marcado = t.estado === 'vino' || t.estado === 'no vino';
    const b = boton(marcado ? 'Corregir' : 'Marcar', marcado ? 'accion suave' : 'accion', () => {
      const abierto = fila.querySelector('form');
      if (abierto) abierto.remove(); else fila.append(formularioParaMarcar(t));
      b.ariaExpanded = String(!abierto);
    });
    b.ariaExpanded = 'false';
    b.ariaLabel = `${b.textContent} el turno de ${t.cliente}`;
    fila.append(b);
  }
  return fila;
}

function formularioParaMarcar(t) {
  const opcion = valor => {
    const radio = crear('input');
    Object.assign(radio, { type: 'radio', name: 'estado', value: valor, required: true });
    return crear('label', 'opcion', radio, crear('span', '', valor));
  };
  const monto = crear('input');
  Object.assign(monto, { inputMode: 'decimal', autocomplete: 'off', value: String(t.cobrado ?? (t.precio || '')).replace('.', ',') });
  const cobrado = crear('label', 'cobrado', '¿Cuánto pagó en total, contando la seña?', monto);
  cobrado.hidden = true;
  const guardar = crear('button', '', 'Guardar');
  const formulario = crear('form', '', crear('div', 'dos', opcion('Vino'), opcion('No vino')), cobrado, guardar);

  formulario.addEventListener('change', () => { cobrado.hidden = formulario.elements.estado.value !== 'Vino'; });
  formulario.addEventListener('submit', async evento => {
    evento.preventDefault(); // que el formulario no recargue la página
    const estado = formulario.elements.estado.value;
    // '16.000' y '$ 16000' son 16000: se sacan los puntos y la coma pasa a ser el decimal.
    const limpio = monto.value.replace(/[$\s.]/g, '').replace(',', '.');
    if (estado === 'Vino' && !/^\d+(\.\d+)?$/.test(limpio)) {
      avisar('Revisá lo cobrado: tiene que ser un número.', true);
      return;
    }
    guardar.disabled = true;
    guardar.textContent = 'Guardando…';
    try {
      mostrar(await pedir({ accion: 'marcar', fila: t.fila, inicio: t.inicio, estado, cobrado: estado === 'Vino' ? Number(limpio) : null }));
      avisar('Guardado.');
    } catch (error) {
      mostrarError(error);
      guardar.disabled = false;
      guardar.textContent = 'Guardar';
    }
  });
  return formulario;
}

function cajaDeComision(comisiones) {
  const lista = crear('dl', '', ...comisiones.map(c => crear('div', '',
    crear('dt', '', `${nombreDelMes(c.mes)} (${c.turnos} ${c.turnos === 1 ? 'turno' : 'turnos'})`),
    crear('dd', '', pesos(c.monto)))));
  const caja = seccion('Tu comisión', '', lista, crear('p', 'nota', 'Suma los turnos marcados como "Vino".'));
  caja.className = 'comision';
  return caja;
}

// --- Los recordatorios, en el celular del local ---

function mostrarRecordatorios({ turnos }) {
  $('titulo').textContent = 'Recordatorios';
  const faltan = turnos.filter(t => !t.enviado);
  const enviados = turnos.filter(t => t.enviado);
  const partes = porDia(faltan).map(([fecha, lista]) =>
    seccion('Turnos del ' + fechaLinda(fecha), '', ...lista.map(filaDeRecordatorio)));
  if (faltan.length === 0) partes.push(seccion('No falta ninguno', 'Cuando haya turnos para recordar, aparecen acá.'));
  if (enviados.length > 0) partes.push(seccion('Ya enviados', '', ...enviados.map(filaDeRecordatorio)));
  $('contenido').replaceChildren(...partes);
}

function filaDeRecordatorio(t) {
  const quien = crear('div', 'quien', crear('b', '', t.cliente), crear('span', '', `${t.servicio} con ${t.profesional}`));
  if (t.enviado) quien.append(crear('span', '', mayuscula(fechaLinda(t.fecha))));
  if (t.faltaSenia) quien.append(crear('span', 'falta', 'Falta la seña'));
  const fila = crear('article', 'turno', crear('div', 'hora', t.hora), quien);
  if (!t.link) {
    quien.append(crear('span', 'falta', 'Revisá el teléfono en la planilla'));
    return fila;
  }
  const link = crear('a', t.enviado ? 'accion suave' : 'accion', t.enviado ? 'De nuevo' : 'Enviar');
  Object.assign(link, { href: t.link, target: '_blank', rel: 'noopener', ariaLabel: `${link.textContent} el recordatorio a ${t.cliente}` });
  if (!t.enviado) link.addEventListener('click', () => anotarEnviado(t));
  fila.append(link);
  return fila;
}

/** El link abre WhatsApp y, a la vez, se anota en la planilla. */
async function anotarEnviado(t) {
  try {
    // keepalive: el pedido se completa aunque el celular pase a WhatsApp.
    mostrar(await pedir({ accion: 'recordar', fila: t.fila, inicio: t.inicio }, { keepalive: true }));
    avisar('');
  } catch (error) {
    // Si se cortó al cambiar de aplicación, al volver la lista se carga de nuevo y muestra la verdad.
    if (error.delScript) mostrarError(error);
  }
}

// --- Arranque ---

function mostrar(datos) {
  $('negocio').textContent = datos.negocio;
  aplicarColores(datos.colores);
  nombreVariante = datos.nombreVariante;
  if (datos.tipo === 'agenda') mostrarAgenda(datos); else mostrarRecordatorios(datos);
  document.title = $('titulo').textContent + ' · ' + datos.negocio;
}

async function cargar() {
  try {
    mostrar(await pedir({ accion: 'abrir' }));
    avisar('');
  } catch (error) {
    // Si el link dejó de valer, no quedan datos viejos en pantalla.
    if (error.delScript) $('contenido').replaceChildren();
    mostrarError(error);
  }
}

// Al volver a la página se actualiza, salvo que esté marcando un turno.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !document.querySelector('.turno form')) cargar();
});
// Si pegan otro link en la misma pestaña, el navegador no recarga solo.
window.addEventListener('hashchange', () => location.reload());

cargar();

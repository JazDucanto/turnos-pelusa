/**
 * APP.JS · Lo que pasa en el navegador del cliente.
 * Muestra opciones y manda lo que eligió. Las reglas (qué horario está
 * libre, cuánto sale) las decide el script: acá no se calculan.
 */

const $ = id => document.getElementById(id);

let ajustes; // lo que vino de la planilla
let agenda = []; // días con horarios libres para lo que eligió
let numeroDePedido = 0; // para ignorar respuestas viejas (ver cargarAgenda)

// --- Hablar con el script ---

async function pedir(url, opciones) {
  comprobarDireccion();
  const respuesta = await fetch(url, opciones);
  const { ok, datos, error } = await respuesta.json();
  if (!ok) {
    const rechazo = new Error(error);
    rechazo.delScript = true; // el script contestó: el mensaje se le puede mostrar al cliente
    throw rechazo;
  }
  return datos;
}

const leer = parametros => pedir(URL_SCRIPT + '?' + new URLSearchParams(parametros));

// Sin encabezados: el navegador lo manda como texto simple. Si le pusiéramos
// "application/json" haría antes una consulta que Apps Script no sabe contestar.
const guardar = datos => pedir(URL_SCRIPT, { method: 'POST', body: JSON.stringify(datos) });

// --- Ayudas para mostrar ---

function avisar(texto, esError = false) {
  $('aviso').textContent = texto;
  $('aviso').classList.toggle('error', esError);
  if (esError) $('aviso').scrollIntoView({ block: 'center' });
}

const pesos = numero => '$' + numero.toLocaleString('es-AR');

function duracion(minutos) {
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return [h && `${h} h`, m && `${m} min`].filter(Boolean).join(' ');
}

/** 'aaaa-mm-dd' -> 'mié 23/12'. Se usa UTC para que la fecha no se corra un día. */
function fechaLinda(fecha, dia = 'short') {
  const d = new Date(fecha + 'T00:00:00Z');
  const nombre = d.toLocaleDateString('es-AR', { weekday: dia, timeZone: 'UTC' }).replace('.', '');
  return `${nombre} ${d.getUTCDate()}/${d.getUTCMonth() + 1}`;
}

/** Crea un elemento con su contenido. Los textos se agregan como texto, nunca como HTML. */
function crear(etiqueta, ...contenido) {
  const elemento = document.createElement(etiqueta);
  elemento.append(...contenido);
  return elemento;
}

/** Una opción para elegir: un radio y lo que se ve arriba de él. */
function crearOpcion(grupo, valor, contenido, disponible = true) {
  const radio = document.createElement('input');
  radio.type = 'radio';
  radio.name = grupo;
  radio.value = valor;
  radio.disabled = !disponible;
  const opcion = crear('label', radio, crear('span', ...contenido));
  opcion.className = 'opcion';
  return opcion;
}

const elegido = grupo => document.querySelector(`input[name="${grupo}"]:checked`)?.value;
const servicioElegido = () => ajustes.servicios.find(s => s.nombre === elegido('servicio'));

function linkWhatsApp(texto) {
  const link = crear('a', texto);
  link.href = 'https://wa.me/549' + ajustes.whatsapp;
  return link;
}

/** Muestra un paso y lleva la pantalla hasta ahí, si antes no se veía. */
function mostrar(id) {
  const estabaEscondido = $(id).hidden;
  $(id).hidden = false;
  if (estabaEscondido) $(id).scrollIntoView({ block: 'nearest' });
}

/** Esconde los pasos que siguen: si cambia algo arriba, lo de abajo ya no vale. */
function esconder(...ids) {
  ids.forEach(id => { $(id).hidden = true; });
}

// --- Los pasos ---

function mostrarServicios() {
  $('servicios').replaceChildren(...ajustes.servicios.map(s => {
    const precio = crear('span', pesos(s.precio));
    precio.className = 'precio';
    return crearOpcion('servicio', s.nombre, [crear('b', s.nombre, crear('small', duracion(s.duracion))), precio]);
  }));
}

function alElegirServicio() {
  const s = servicioElegido();
  const tieneVariante = Boolean(s.duracionVariante || s.precioVariante);
  $('con-variante').checked = false;
  $('caja-variante').hidden = !tieneVariante;
  $('caja-variante').querySelector('span').textContent =
    `${ajustes.textoVariante}: ${duracion(s.duracionVariante || s.duracion)}, ${pesos(s.precioVariante || s.precio)}`;
  $('nota-senia').hidden = !s.llevaSenia;
  $('nota-senia').replaceChildren(
    `Lleva una seña del ${Math.round(ajustes.senia * 100)}%. Si lo necesitás para dentro de menos de ` +
    `${ajustes.horasAnticipacionConSenia} horas, `, linkWhatsApp('escribinos por WhatsApp'), '.');
  $('extras').hidden = !tieneVariante && !s.llevaSenia;
  document.querySelector('input[name="servicio"]:checked').closest('.opcion').after($('extras'));

  const quienes = ajustes.profesionales.filter(p => p.servicios.includes(s.nombre));
  $('profesionales').replaceChildren(
    crearOpcion('profesional', '', [crear('i', dibujoHoja()), 'Me da igual']),
    ...quienes.map(p => {
      const inicial = crear('i', p.nombre[0]);
      inicial.ariaHidden = 'true'; // el lector de pantalla ya lee el nombre
      return crearOpcion('profesional', p.nombre, [inicial, p.nombre]);
    }));
  numeroDePedido++; // si había una consulta en camino, ya no sirve
  avisar('');
  esconder('paso-dia', 'paso-hora', 'paso-datos');
  mostrar('paso-profesional');
  mostrarResumen();
}

/** La hojita de "Me da igual". */
function dibujoHoja() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const trazo = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  trazo.setAttribute('d', 'M4 20C2 9 9 3 21 3c0 12-6 18-14 16l7-9-10 10z');
  svg.append(trazo);
  return svg;
}

async function cargarAgenda() {
  esconder('paso-dia', 'paso-hora', 'paso-datos');
  mostrarResumen();
  // Si el cliente cambia de opción antes de que llegue la respuesta, la vieja se descarta.
  const pedido = ++numeroDePedido;
  avisar('Buscando horarios…');
  try {
    const dias = await leer({
      accion: 'horarios',
      servicio: elegido('servicio'),
      conVariante: $('con-variante').checked ? 'si' : 'no',
      profesional: elegido('profesional'),
    });
    if (pedido !== numeroDePedido) return;
    agenda = dias;
  } catch (error) {
    if (pedido === numeroDePedido) avisar(mensajeDe(error), true);
    return;
  }
  if (!agenda.some(d => d.horarios.length > 0)) {
    avisar('No quedan horarios para esa opción. Probá con otra persona.');
    return;
  }
  avisar('');
  mostrarCalendario();
  mostrar('paso-dia');
}

function mostrarCalendario() {
  const nombres = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'].map(d => crear('abbr', d));
  // Sin los días vacíos del principio y del final: el mes se ve más corto.
  const conLugar = agenda.map(d => d.horarios.length > 0);
  const visibles = agenda.slice(conLugar.indexOf(true), conLugar.lastIndexOf(true) + 1);
  const dias = visibles.map(({ fecha, horarios }, i) => {
    const d = new Date(fecha + 'T00:00:00Z');
    const numero = d.getUTCDate();
    // El mes se escribe en el primer día que se ve y en cada día 1.
    const mes = i === 0 || numero === 1
      ? [crear('small', d.toLocaleDateString('es-AR', { month: 'short', timeZone: 'UTC' }).replace('.', ''))]
      : [];
    const opcion = crearOpcion('dia', fecha, [String(numero), ...mes], horarios.length > 0);
    opcion.querySelector('input').ariaLabel = fechaLinda(fecha, 'long');
    // El primero se ubica en la columna de su día (getUTCDay: domingo es 0). Los demás lo siguen.
    if (i === 0) opcion.style.gridColumnStart = (d.getUTCDay() + 6) % 7 + 1;
    return opcion;
  });
  $('dias').replaceChildren(...nombres, ...dias);
}

function alElegirDia() {
  const { horarios } = agenda.find(d => d.fecha === elegido('dia'));
  const grupos = [
    ['Mañana', horarios.filter(h => h < '12:00')],
    ['Tarde', horarios.filter(h => h >= '12:00')],
  ].filter(([, horas]) => horas.length > 0);
  $('horas').replaceChildren(...grupos.flatMap(([titulo, horas]) => {
    const grilla = crear('div', ...horas.map(h => crearOpcion('hora', h, [h])));
    grilla.className = 'horas';
    return [crear('h3', titulo), grilla];
  }));
  esconder('paso-datos');
  mostrar('paso-hora');
  mostrarResumen();
}

function alElegirHora() {
  mostrarResumen();
  const primeraVez = $('paso-datos').hidden;
  $('paso-datos').hidden = false;
  if (primeraVez) $('turno').scrollIntoView({ block: 'nearest' });
}

/** Arma una lista de "dato: valor". */
function dibujarDatos(lista, datos) {
  lista.replaceChildren(...datos.map(([dato, valor]) => crear('div', crear('dt', dato), crear('dd', valor))));
}

/** Lo que va eligiendo. Un paso escondido ya no cuenta, aunque siga marcado. */
function mostrarResumen() {
  const s = servicioElegido();
  const conVariante = $('con-variante').checked;
  const quien = elegido('profesional');
  const dia = !$('paso-dia').hidden && elegido('dia');
  const hora = !$('paso-hora').hidden && elegido('hora');
  dibujarDatos($('resumen'), [
    ['Servicio', s ? s.nombre + (conVariante ? ', ' + ajustes.nombreVariante : '') : 'A elegir'],
    ['Con', quien === undefined ? 'A elegir' : quien || 'Me da igual'],
    ['Día', dia ? fechaLinda(dia, 'long') : 'A elegir'],
    ['Hora', hora || 'A elegir'],
    ...(s ? [['Precio', pesos(conVariante && s.precioVariante ? s.precioVariante : s.precio)]] : []),
  ]);
}

function mensajeDe(error) {
  return error.delScript ? error.message : 'No pudimos conectarnos. Revisá tu conexión y probá de nuevo.';
}

async function alReservar(evento) {
  evento.preventDefault(); // que el formulario no recargue la página
  $('reservar').disabled = true; // evita la doble reserva por doble toque
  $('reservar').textContent = 'Reservando…';
  try {
    mostrarListo(await guardar({
      servicio: elegido('servicio'),
      conVariante: $('con-variante').checked ? 'si' : 'no',
      profesional: elegido('profesional'),
      fecha: elegido('dia'),
      hora: elegido('hora'),
      nombre: $('nombre').value,
      telefono: $('telefono').value,
    }));
  } catch (error) {
    if (error.delScript) {
      // Si el horario se ocupó, hay que mostrar los que quedan.
      if (error.message.includes('horario ya no')) await cargarAgenda();
      avisar(error.message, true);
    } else {
      // Se cortó la conexión: no sabemos si el turno llegó a guardarse.
      avisar('Se cortó la conexión y no sabemos si tu turno quedó. Escribinos antes de reservar de nuevo: ', true);
      $('aviso').append(linkWhatsApp('WhatsApp'));
    }
  } finally {
    $('reservar').disabled = false;
    $('reservar').textContent = 'Reservar';
  }
}

function mostrarListo(turno) {
  const titulo = crear('h2');
  const detalle = crear('dl');
  dibujarDatos(detalle, [
    ['Servicio', turno.servicio],
    ['Con', turno.profesional],
    ['Día', fechaLinda(turno.fecha, 'long')],
    ['Hora', turno.hora],
    ['Precio', pesos(turno.precio)],
  ]);
  $('listo').replaceChildren(titulo, detalle);
  if (turno.senia > 0) {
    titulo.textContent = 'Falta la seña';
    const senia = crear('p');
    senia.append(`Te guardamos el turno por ${turno.horasParaLaSenia} horas. Para confirmarlo, transferí ` +
      `${pesos(turno.senia)} de seña`);
    if (turno.alias) {
      senia.append(' al alias ', crear('strong', turno.alias), ' y ', linkWhatsApp('avisanos por WhatsApp'), '.');
    } else {
      // Si la planilla no tiene alias, se coordina por mensaje.
      senia.append('. ', linkWhatsApp('Escribinos por WhatsApp'), ' para coordinarla.');
    }
    $('listo').append(senia);
  } else {
    titulo.textContent = 'Tu turno está reservado';
  }
  avisar('');
  $('formulario').hidden = true;
  $('listo').hidden = false;
  $('listo').focus();
}

// --- Arranque ---

$('formulario').addEventListener('change', evento => {
  const { name, id } = evento.target;
  if (name === 'servicio') alElegirServicio();
  if (name === 'profesional') cargarAgenda();
  if (id === 'con-variante') {
    mostrarResumen();
    if (elegido('profesional') !== undefined) cargarAgenda();
  }
  if (name === 'dia') alElegirDia();
  if (name === 'hora') alElegirHora();
});
$('formulario').addEventListener('submit', alReservar);

(async () => {
  try {
    ajustes = await leer({ accion: 'ajustes' });
    aplicarColores(ajustes.colores);
    $('negocio').textContent = ajustes.negocio;
    $('pregunta-servicios').textContent = ajustes.preguntaServicios;
    document.title = 'Reservá tu turno · ' + ajustes.negocio;
    mostrarServicios();
    mostrarResumen();
    $('formulario').hidden = false;
    avisar('');
  } catch (error) {
    avisar(mensajeDe(error), true);
  }
})();

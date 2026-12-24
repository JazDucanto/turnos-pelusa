/**
 * COMUN.JS · Lo que comparten la página de reserva y la agenda.
 */

/** Si en config.js quedó el texto de ejemplo, lo dice en vez de culpar a la conexión. */
function comprobarDireccion() {
  if (/^https:\/\/script\.google\.com\/.+\/exec$/.test(URL_SCRIPT)) return;
  const error = new Error('Falta conectar la página: en config.js va la dirección del script, que termina en /exec.');
  error.delScript = true; // para que se muestre tal cual
  throw error;
}

/** '#2a6f7f' -> qué tan claro es, de 0 (negro) a 1 (blanco). Es la fórmula estándar de accesibilidad. */
function luminosidad(color) {
  const [r, g, b] = [1, 3, 5]
    .map(i => parseInt(color.slice(i, i + 2), 16) / 255)
    .map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Oscurece el color de a poco hasta que se lea bien un texto blanco encima (contraste de 4,5). */
function legibleConBlanco(color) {
  while (1.05 / (luminosidad(color) + 0.05) < 4.5) {
    color = '#' + [1, 3, 5]
      .map(i => Math.floor(parseInt(color.slice(i, i + 2), 16) * 0.95).toString(16).padStart(2, '0'))
      .join('');
  }
  return color;
}

/** Pone los dos colores de la pestaña General. Los demás tonos los arma estilos.css a partir de estos. */
function aplicarColores({ principal, acento }) {
  document.documentElement.style.setProperty('--principal', legibleConBlanco(principal));
  document.documentElement.style.setProperty('--acento', legibleConBlanco(acento));
}

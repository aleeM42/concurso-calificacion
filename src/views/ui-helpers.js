// Utilidades de interfaz para la página de jueces, Resultados e Historial.

import { escapeHtml } from './import-check.js';

const SLOW_NOTICE_MS = 8000;

/** ¿El error se debe a que no hay conexión? (Firestore o inicio de sesión) */
export function isConnectionError(error) {
  return error?.code === 'unavailable' || error?.code === 'auth/network-request-failed';
}

/** Espera la promesa y, si tarda más de 8 segundos, llama a onSlow una vez. Sigue esperando. */
export async function withSlowNotice(promise, onSlow) {
  const timer = setTimeout(onSlow, SLOW_NOTICE_MS);
  try {
    return await promise;
  } finally {
    clearTimeout(timer);
  }
}

/** Aviso de error al cargar, con "Reintentar" (id del botón: btnRetry). */
export function loadErrorHtml(error) {
  return `
    <div class="empty-state">
      <p>${isConnectionError(error) ? 'Sin conexión' : escapeHtml(error.message)}</p>
      <button class="btn btn-primary" id="btnRetry">Reintentar</button>
    </div>
  `;
}

/** Marca de empate: misma categoría, mismo total y mismos puntajes. La app no elige ganador. */
export const TIE_BADGE = '<span class="tie-badge">Empate<span class="sr-only"> con otra obra de la categoría: mismo total y mismos puntajes</span></span>';

/** Detalle de un juez: nombre, comentario y puntaje. */
export function judgeDetailHtml({ judgeName, comment, score }) {
  return `
    <div class="judge-detail">
      <span class="judge-detail-name">${escapeHtml(judgeName)}</span>
      <span class="judge-detail-comment${comment ? '' : ' is-empty'}">${escapeHtml(comment || 'Sin comentario')}</span>
      <span class="judge-detail-score">${score}</span>
    </div>`;
}

/**
 * HTML del selector "Mostrar". Abre en 5.
 * Uso: lista.slice(0, Number(select.value)); "Todos" vale Infinity.
 */
export function limitSelector(id) {
  return `
    <label for="${id}">Mostrar</label>
    <select id="${id}" class="form-control">
      <option value="5" selected>5</option>
      <option value="10">10</option>
      <option value="20">20</option>
      <option value="Infinity">Todos</option>
    </select>
  `;
}

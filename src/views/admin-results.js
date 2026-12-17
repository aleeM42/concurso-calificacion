// View JS: Admin — Resultados

import { requireAuth } from '../auth-guard.js';
import { renderNavbar, showToast, SHOW_LOCATION } from './shared.js';
import { loadResults, finalizeContest } from '../controllers/admin.controller.js';
import { isConnectionError, limitSelector, loadErrorHtml, TIE_BADGE, judgeDetailHtml } from './ui-helpers.js';
import { escapeHtml } from './import-check.js';

let allResults = [];
let judges = [];

async function init() {
  const user = await requireAuth('admin');
  renderNavbar('admin', user.name, 'results');

  document.getElementById('limitFilter').innerHTML = limitSelector('limitSelect');
  await loadAndRender();

  document.getElementById('btnFinalizeContest').addEventListener('click', finalizeFlow);
}

/** Pide los resultados al servidor y dibuja la página. Nunca se refresca sola. */
async function load() {
  ({ results: allResults, judges } = await loadResults());
  renderJudges();
  renderResults();

  // Los filtros solo funcionan con datos cargados: así un error de carga nunca se cambia por "No hay resultados"
  document.getElementById('categorySelect').onchange = renderResults;
  document.getElementById('limitSelect').onchange = renderResults;
}

async function loadAndRender() {
  try {
    await load();
  } catch (error) {
    document.getElementById('resultsTable').innerHTML = loadErrorHtml(error);
    document.getElementById('btnRetry').addEventListener('click', () => {
      document.getElementById('resultsTable').innerHTML = '<div class="spinner"></div>';
      loadAndRender();
    });
  }
}

/** Texto del estado de un juez. */
function judgeStatus(j) {
  if (j.sent) return 'Veredicto enviado';
  if (j.total > 0 && j.scored === j.total) return 'Calificó todo, falta enviar';
  if (j.scored > 0) return `${j.scored} de ${j.total} calificadas`;
  return 'No ha empezado';
}

function renderJudges() {
  const sent = judges.filter(j => j.sent).length;
  document.getElementById('judgesPanel').innerHTML = judges.length === 0 ? '' : `
    <h2 class="judges-title">Jueces: ${sent} de ${judges.length} enviaron su veredicto</h2>
    <ul class="judge-panel">
      ${judges.map(j => `
        <li class="judge-row${j.sent ? ' is-sent' : ''}">
          <b>${escapeHtml(j.name)}</b>
          <span>${j.sent ? '✓ ' : ''}${judgeStatus(j)}</span>
        </li>`).join('')}
    </ul>
  `;
}

/** "Finalizar concurso": primero datos frescos, luego el nombre y por último el aviso. */
async function finalizeFlow() {
  const btn = document.getElementById('btnFinalizeContest');
  btn.disabled = true;
  btn.textContent = 'Actualizando...';
  try {
    await load();
  } catch (error) {
    showToast(isConnectionError(error) ? 'Sin conexión: el concurso no se finalizó y no se borró nada.' : error.message, 'error');
    return;
  } finally {
    btn.disabled = false;
    btn.textContent = 'Finalizar Concurso';
  }

  if (allResults.length === 0) {
    showToast('No hay obras procesadas para finalizar', 'error');
    return;
  }

  const contestName = prompt('Ingresa el nombre del concurso para archivar los resultados:', allResults[0].contest || 'Concurso Actual');
  if (!contestName) return;

  showCloseDialog(contestName, judges.filter(j => !j.sent), async () => {
    await finalizeContest(contestName);
    showToast(`Concurso "${contestName}" finalizado. Todos los resultados quedaron guardados en el Historial.`);
    allResults = [];
    judges = [];
    renderJudges();
    renderResults();
  });
}

/**
 * Aviso antes de finalizar. "Volver" es el botón principal y tiene el foco.
 * Se cierra con Escape, el foco no sale del aviso y no se puede enviar dos veces.
 */
function showCloseDialog(contestName, missing, onConfirm) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay active';
  overlay.innerHTML = `
    <div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="closeTitle">
      <h3 id="closeTitle">${missing.length === 0 ? '¿Finalizar el concurso?' : `${missing.length === 1 ? 'Falta 1 juez' : `Faltan ${missing.length} jueces`} por enviar su veredicto`}</h3>
      ${missing.length === 0 ? '<p>Todos los jueces enviaron su veredicto.</p>' : `
        <ul class="close-missing">
          ${missing.map(j => `<li><b>${escapeHtml(j.name)}</b><span>${judgeStatus(j)}</span></li>`).join('')}
        </ul>`}
      <p>Concurso: <strong>${escapeHtml(contestName)}</strong>. ${missing.length === 0 ? '' : 'Si finalizas ahora, se guardan los puntajes actuales. '}Todos los resultados (obras, puntajes y comentarios de cada juez) se guardan en el Historial, y las obras y los puntajes del concurso actual se borran. <strong>No se puede deshacer.</strong></p>
      <p class="close-error" id="closeError" role="alert"></p>
      <div class="close-actions">
        <button class="btn btn-primary" id="btnCloseBack">Volver</button>
        <button class="btn btn-danger" id="btnCloseGo">${missing.length === 0 ? 'Finalizar concurso' : 'Finalizar de todas formas'}</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  const back = document.getElementById('btnCloseBack');
  const go = document.getElementById('btnCloseGo');
  const error = document.getElementById('closeError');
  let busy = false;
  const close = () => {
    overlay.remove();
    document.getElementById('btnFinalizeContest').focus();
  };
  back.focus();

  back.addEventListener('click', () => { if (!busy) close(); });
  go.addEventListener('click', async () => {
    if (busy) return;
    busy = true;
    error.textContent = '';
    go.setAttribute('aria-disabled', 'true');
    go.textContent = 'Procesando...';
    try {
      await onConfirm();
      close();
    } catch (err) {
      error.textContent = isConnectionError(err)
        ? 'Sin conexión: no se pudo confirmar el cierre. Revisa el Historial antes de intentarlo de nuevo.'
        : err.message;
      go.removeAttribute('aria-disabled');
      go.textContent = missing.length === 0 ? 'Finalizar concurso' : 'Finalizar de todas formas';
      busy = false;
    }
  });
  overlay.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !busy) close();
    if (e.key !== 'Tab') return;
    // El foco da la vuelta entre los dos botones
    const [first, last] = [back, go];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });
}

function renderResults() {
  const container = document.getElementById('resultsTable');

  if (allResults.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">🏆</div>
        <p>No hay resultados disponibles en el sistema.</p>
      </div>
    `;
    return;
  }

  const categories = ['infantil', 'juvenil', 'adulto'];
  const currentFilter = document.getElementById('categorySelect').value;
  const catsToRender = currentFilter === 'all' ? categories : [currentFilter];
  const limit = Number(document.getElementById('limitSelect').value);

  let html = '';

  catsToRender.forEach(cat => {
    const shown = allResults.filter(r => r.category === cat).slice(0, limit);

    if (shown.length === 0) {
      html += `
        <div class="category-section" style="margin-bottom: 2rem;">
          <h3 class="category-title" style="text-transform: capitalize; margin-top: 1rem; margin-bottom: 0.5rem; color: var(--primary-color);">Categoría: ${cat}</h3>
          <p style="padding: 1rem; color: var(--text-muted); background: var(--bg-color); border-radius: var(--radius-md);">No hay obras calificadas en esta categoría.</p>
        </div>
      `;
      return;
    }

    html += `
      <div class="category-section" style="margin-bottom: 2rem;">
        <h3 class="category-title" style="text-transform: capitalize; margin-top: 1rem; margin-bottom: 1rem; color: var(--primary-color);">🏆 Categoría: ${cat}</h3>
        <div class="table-wrapper results-table-wrapper">
          <table class="results-table">
            <thead>
              <tr>
                <th class="rt-num">Pos.</th>
                <th>Código</th>
                <th>Participante</th>
                <th>Obra</th>
                ${SHOW_LOCATION ? '<th>Locación</th>' : ''}
                <th class="rt-avg">Promedio</th>
                <th class="rt-chev" aria-label="Detalle por juez"></th>
              </tr>
            </thead>
            ${shown.map((r, i) => {
              const rank = i + 1;
              const rankClass = `rank-${Math.min(rank, 5)}`;
              const detailId = `detalle-${cat}-${i}`;
              const colCount = SHOW_LOCATION ? 7 : 6;
              const sum = r.scores.reduce((acc, s) => acc + Number(s.score || 0), 0);
              const average = r.scores.length > 0 ? formatScore(sum / r.scores.length) : '—';

              // Hallazgos 4 y 7: código y participante en columnas separadas; fila desplegable con el detalle por juez
              return `
                <tbody>
                  <tr class="result-row" tabindex="0" role="button" aria-expanded="false" aria-controls="${detailId}">
                    <td class="rt-num"><span class="rank-badge ${rankClass}">${rank}</span></td>
                    <td class="rt-code">${escapeHtml(r.participantNumber || '—')}</td>
                    <td class="rt-name">${escapeHtml(r.author || '—')}${r.isTied ? `<div class="tie-line">${TIE_BADGE}</div>` : ''}</td>
                    <td>${escapeHtml(r.title || '—')}</td>
                    ${SHOW_LOCATION ? `<td>${escapeHtml(r.location || '—')}</td>` : ''}
                    <td class="rt-avg"><span class="rt-avg-value">${average}</span> <span class="rt-avg-max">/ 10</span><small>${r.scores.length} ${r.scores.length === 1 ? 'juez' : 'jueces'}</small></td>
                    <td class="rt-chev"><svg class="rt-chev-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 8l5 5 5-5"/></svg></td>
                  </tr>
                  <tr class="result-detail-row" id="${detailId}" hidden>
                    <td colspan="${colCount}">
                      <div class="result-detail">
                        ${r.scores.length > 0
                          ? r.scores.map(judgeDetailHtml).join('')
                          : '<p class="judge-detail-comment is-empty">Sin calificaciones</p>'
                        }
                        <div class="result-detail-foot">Suma: ${sum} · Promedio: ${average} · ${r.scores.length} ${r.scores.length === 1 ? 'juez' : 'jueces'}</div>
                      </div>
                    </td>
                  </tr>
                </tbody>
              `;
            }).join('')}
          </table>
        </div>
      </div>
    `;
  });

  container.innerHTML = html;
  bindResultRows(container);
}

/** Promedio con 1 decimal en formato español (p. ej. 8,6). */
function formatScore(value) {
  return value.toLocaleString('es', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

/** Hallazgo 7: abrir/cerrar el detalle por juez con clic, Enter o Espacio. */
function bindResultRows(container) {
  if (container.dataset.rowsBound) return;
  container.dataset.rowsBound = 'true';

  const toggle = (row) => {
    const detail = document.getElementById(row.getAttribute('aria-controls'));
    if (!detail) return;
    const open = row.getAttribute('aria-expanded') !== 'true';
    row.setAttribute('aria-expanded', String(open));
    row.classList.toggle('is-open', open);
    detail.hidden = !open;
  };

  container.addEventListener('click', (e) => {
    const row = e.target.closest('.result-row');
    if (row) toggle(row);
  });
  container.addEventListener('keydown', (e) => {
    const row = e.target.closest('.result-row');
    if (row && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      toggle(row);
    }
  });
}

init();

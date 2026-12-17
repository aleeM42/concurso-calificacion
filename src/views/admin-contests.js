// View JS: Admin — Historial de Concursos

import { requireAuth } from '../auth-guard.js';
import { renderNavbar } from './shared.js';
import { getContestsHistory } from '../controllers/admin.controller.js';
import { limitSelector, loadErrorHtml, TIE_BADGE, judgeDetailHtml } from './ui-helpers.js';
import { escapeHtml } from './import-check.js';

let allContests = [];

async function init() {
  const user = await requireAuth('admin');
  renderNavbar('admin', user.name, 'contests');
  
  document.getElementById('limitFilter').innerHTML = limitSelector('limitSelect');
  await loadAndRenderContests();
}

async function loadAndRenderContests() {
  const container = document.getElementById('contestsContainer');
  container.innerHTML = '<div class="spinner"></div>';

  try {
    allContests = await getContestsHistory();
    renderContests();
    // Los filtros solo funcionan con datos cargados: así un error de carga nunca se cambia por "No hay concursos"
    document.getElementById('searchContest').oninput = renderContests;
    document.getElementById('limitSelect').onchange = renderContests;
  } catch (error) {
    container.innerHTML = loadErrorHtml(error);
    document.getElementById('btnRetry').addEventListener('click', loadAndRenderContests);
  }
}

function renderContests() {
  const container = document.getElementById('contestsContainer');
  
  const searchTerm = document.getElementById('searchContest').value.trim().toLowerCase();
  const limit = Number(document.getElementById('limitSelect').value);

  if (allContests.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">📚</div>
        <p>No hay concursos en el historial.</p>
      </div>
    `;
    return;
  }

  const filteredContests = allContests.filter(contest => 
    contest.name.toLowerCase().includes(searchTerm)
  );

  if (filteredContests.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">🔍</div>
        <p>No se encontraron concursos con ese nombre.</p>
      </div>
    `;
    return;
  }

  let html = '';
  filteredContests.forEach(contest => {
      html += `
          <div class="contest-card">
              <div class="contest-header">
                  <div>
                      <h2 class="contest-title">${escapeHtml(contest.name)}</h2>
                      <span class="contest-date">Finalizado el: ${escapeHtml(contest.date)}</span>
                  </div>
              </div>
              <div class="contest-winners">
      `;

      const categories = ['infantil', 'juvenil', 'adulto'];
      categories.forEach(cat => {
          const winnersList = (contest.winners[cat] || []).slice(0, limit);
          // Los concursos antiguos no guardan código: sin esa columna
          const hasCode = winnersList.some(w => w.code);
          if (winnersList.length > 0) {
              html += `
                  <div class="winner-category">
                      <h4>Categoría: ${cat}</h4>
                      <div class="table-wrapper">
                          <table>
                              <thead>
                                  <tr>
                                      <th style="width: 60px;">Pos.</th>
                                      ${hasCode ? '<th>Código</th>' : ''}
                                      <th>Obra</th>
                                      <th>Autor</th>
                                      <th style="width: 120px; text-align: center;">Puntaje</th>
                                  </tr>
                              </thead>
                              <tbody>
                                  ${winnersList.map((w, index) => `
                                      <tr>
                                          <td style="text-align: center;">
                                              <span class="rank-badge rank-${Math.min(index + 1, 5)}">${index + 1}</span>
                                          </td>
                                          ${hasCode ? `<td class="rt-code">${escapeHtml(w.code || '—')}</td>` : ''}
                                          <td>
                                              <strong>${escapeHtml(w.title)}</strong>${w.isTied ? `<div class="tie-line">${TIE_BADGE}</div>` : ''}
                                              ${w.scores?.length ? `
                                              <details class="hist-detail">
                                                  <summary>Detalle por juez (${w.scores.length})</summary>
                                                  ${w.scores.map(judgeDetailHtml).join('')}
                                              </details>` : ''}
                                          </td>
                                          <td>${escapeHtml(w.author)}</td>
                                          <td style="text-align: center;"><strong>${w.totalScore}</strong></td>
                                      </tr>
                                  `).join('')}
                              </tbody>
                          </table>
                      </div>
                  </div>
              `;
          }
      });

      html += `
              </div>
          </div>
      `;
  });

  container.innerHTML = html;
}

init();

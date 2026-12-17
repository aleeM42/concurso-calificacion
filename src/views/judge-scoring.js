// Vista del juez: califica las obras una por una y envía el veredicto final.
// Las obras se cargan una sola vez; después de guardar se actualiza la lista en memoria.

import { requireAuth } from '../auth-guard.js';
import { logout } from '../controllers/auth.controller.js';
import { loadJudgeWorks, saveWork, sendVerdict } from '../controllers/judge.controller.js';
import { escapeHtml } from './import-check.js';
import { isConnectionError, withSlowNotice } from './ui-helpers.js';

const CATEGORIES = [['adulto', 'Adulto'], ['infantil', 'Infantil'], ['juvenil', 'Juvenil']];
const PAUSE_MS = 400; // toques ignorados en los botones de abajo tras cambiar de obra
const MAX_COMMENT = 500;
const REVIEW_HASH = '#mis-puntajes';

let userId;
let works = []; // { id, code, title, author, category, description, locked, score, comment, unsavedScore, unsavedComment }; los dos últimos son lo que se ve en pantalla
const state = {
    view: location.hash === REVIEW_HASH ? 'review' : 'home',
    idx: 0,
    loading: true,
    loadError: null,
    saving: false,
    sending: false,
    slow: false,
    error: null,
    ask: false,
    index: false,
    openComment: null,
    pauseUntil: 0,
};

const screen = document.getElementById('screen');
const busy = () => state.saving || state.sending;
const current = () => works[state.idx];
const dirty = (w) => w.unsavedComment !== w.comment || w.unsavedScore !== w.score;
const canSave = (w) => dirty(w) && w.unsavedScore != null;
const missing = () => works.filter(w => w.score == null);
const allSent = () => works.every(w => w.locked);
const errorText = (error) => (isConnectionError(error) ? 'Sin conexión' : error.message);
const pause = () => { state.pauseUntil = Date.now() + PAUSE_MS; };

const toWork = (item) => ({
    id: item.id,
    code: item.participantNumber,
    title: item.title,
    author: item.author,
    category: item.category,
    description: item.description,
    locked: item.scoreStatus === 'enviado',
    score: item.currentScore,
    comment: item.currentComment,
    unsavedScore: item.currentScore,
    unsavedComment: item.currentComment,
});

/** Reemplaza la lista con la del servidor, pero conserva lo que el juez eligió y no guardó. */
function setWorks(list) {
    const currentId = current()?.id;
    const previous = new Map(works.map(w => [w.id, w]));
    works = list.map((item) => {
        const w = toWork(item);
        const old = previous.get(w.id);
        if (old && dirty(old)) Object.assign(w, { unsavedScore: old.unsavedScore, unsavedComment: old.unsavedComment });
        return w;
    });
    state.idx = Math.max(0, works.findIndex(w => w.id === currentId));
}

function setView(view) {
    Object.assign(state, { view, ask: false, index: false, error: null });
    history.replaceState(null, '', view === 'review' ? REVIEW_HASH : location.pathname + location.search);
}

// ─────────────────────────────────────────────────────────────────────────────
// Dibujo
// ─────────────────────────────────────────────────────────────────────────────

const categoryName = (key) => CATEGORIES.find(c => c[0] === key)[1];

function padHtml(w) {
    const readOnly = w.locked || busy();
    const buttons = Array.from({ length: 11 }, (_, n) =>
        `<button type="button" data-k="score-${n}" data-act="score" data-score="${n}" aria-pressed="${w.unsavedScore === n}" ${readOnly ? 'disabled' : ''}>${n}</button>`).join('');
    const text = w.locked ? 'Veredicto enviado. Ya no se puede cambiar.'
        : state.saving ? 'Guardando…'
            : dirty(w) ? (w.unsavedScore == null ? 'Elige un puntaje para guardar.' : 'Sin guardar todavía.')
                : w.score == null ? 'Toca un número para calificar.' : '✓ Guardado';
    const notice = state.slow
        ? '<div class="warn" role="alert"><b>Aún no se ha guardado.</b> Revisa tu conexión y no cierres esta página. Se guardará cuando vuelva.</div>'
        : state.error
            ? `<div class="warn" role="alert"><b>${escapeHtml(state.error)}</b> No se guardó. Tu puntaje sigue aquí: inténtalo otra vez.</div>`
            : `<p class="state ${!dirty(w) && w.score != null && !state.saving ? 'ok' : ''}" role="status">${text}</p>`;
    let comment;
    if (w.locked) comment = w.comment ? `<p><b>Tu comentario:</b> ${escapeHtml(w.comment)}</p>` : '';
    else if (w.unsavedComment || state.openComment === w.id) {
        comment = `<label for="cm">Comentario (opcional)</label><textarea id="cm" data-k="comment" maxlength="${MAX_COMMENT}" ${state.saving ? 'disabled' : ''}>${escapeHtml(w.unsavedComment)}</textarea>`;
    } else comment = `<button type="button" class="addc" data-k="add-comment" data-act="comment" ${state.saving ? 'disabled' : ''}>Agregar un comentario</button>`;
    return `<div class="pad" role="group" aria-label="Puntaje de ${escapeHtml(w.code)}">${buttons}</div>${notice}<div class="cm">${comment}</div>`;
}

function progressHtml() {
    const done = works.length - missing().length;
    return `<div class="prog"><b>${done} de ${works.length} calificadas</b><span>${allSent() ? 'Enviado' : ''}</span></div><div class="track"><i style="width:${done / works.length * 100}%"></i></div>`;
}

function nextButton(w) {
    if (state.saving) return '<button type="button" class="main" data-k="next" disabled>Guardando…</button>';
    if (canSave(w)) return '<button type="button" class="main" data-k="next" data-act="save">Guardar y seguir</button>';
    if (state.idx === works.length - 1 || (!missing().length && !allSent())) return '<button type="button" class="alt" data-k="next" data-act="view" data-view="review">Ver mis puntajes</button>';
    return '<button type="button" class="alt" data-k="next" data-act="go" data-step="1">Siguiente</button>';
}

function tileHtml(w) {
    const unsaved = dirty(w) && !w.locked;
    const label = unsaved ? 'sin guardar' : w.score == null ? 'falta' : `puntaje ${w.score}`;
    const mark = unsaved ? '<i>Sin guardar</i>' : w.score == null ? '<i>Falta</i>' : `<b>${w.score}</b>`;
    return `<button type="button" class="tile ${unsaved ? 'dirty' : w.score != null ? 'done' : ''} ${w === current() ? 'cur' : ''}" data-act="open" data-id="${escapeHtml(w.id)}" aria-label="${escapeHtml(w.code)}, ${escapeHtml(w.title)}, ${label}"><span>${escapeHtml(w.code)}</span>${mark}</button>`;
}

const groupsHtml = (render) => CATEGORIES.map(([key, label]) => {
    const list = works.filter(w => w.category === key);
    if (!list.length) return '';
    return `<div class="grp"><i class="dot ${key}"></i><h3>${label}</h3><span>${list.filter(w => w.score != null).length} de ${list.length} calificadas</span></div>${render(list)}`;
}).join('');

function homeHtml() {
    const w = current();
    const sheet = state.index
        ? `<div class="scrim" data-act="close"></div><section class="sheet rise" tabindex="-1" data-k="sheet" role="dialog" aria-modal="true" aria-label="Todas las obras"><div class="top"><b>Todas las obras</b><button type="button" class="close" data-act="close">Cerrar</button></div>${groupsHtml(list => `<div class="map">${list.map(tileHtml).join('')}</div>`)}</section>`
        : '';
    return `<div class="scroll" data-s="c${state.idx}"><div class="one">
        <button type="button" class="idx" data-k="index" data-act="index" ${busy() ? 'disabled' : ''}><span>Obra ${state.idx + 1} de ${works.length}</span><u>Ver todas</u></button>
        <div class="info"><div class="cat"><i class="dot ${w.category}"></i>${categoryName(w.category)}</div><span class="code">${escapeHtml(w.code)}</span><h3 class="ttl">${escapeHtml(w.title)}</h3><p class="by">${escapeHtml(w.author)}</p><p class="ds">${escapeHtml(w.description)}</p></div>
        <div class="work">${padHtml(w)}</div></div></div>
        <div class="foot">${progressHtml()}<div class="pn"><button type="button" class="alt" data-k="previous" data-act="go" data-step="-1" ${state.idx && !busy() ? '' : 'disabled'}>Anterior</button>${nextButton(w)}</div></div>${sheet}`;
}

function reviewHtml() {
    const lacking = missing();
    const unsaved = works.filter(w => w.score != null && dirty(w));
    const next = lacking[0] ?? unsaved[0];
    const error = state.error
        ? `<div class="miss" role="alert"><b>${escapeHtml(state.error)}</b><br>El veredicto no se envió. No se perdió nada: puedes intentarlo otra vez.</div>` : '';
    const top = allSent() ? '<div class="done-msg"><b>Veredicto enviado.</b><br>Gracias. Tus puntajes ya no se pueden cambiar.</div>'
        : lacking.length ? `<div class="miss"><b>${lacking.length === 1 ? 'Falta 1 obra' : `Faltan ${lacking.length} obras`} por calificar.</b><br>Cuando termines, podrás enviar tu veredicto aquí.</div>`
            : unsaved.length ? `<div class="miss"><b>Tienes cambios sin guardar en ${unsaved.map(w => escapeHtml(w.code)).join(', ')}.</b><br>Guárdalos antes de enviar tu veredicto.</div>`
                : '<div class="done-msg"><b>Calificaste todas las obras.</b><br>Revisa tus puntajes. Toca una obra si quieres cambiar algo.</div>';
    const line = (w) => `<button type="button" class="rv" data-act="open" data-id="${escapeHtml(w.id)}" ${state.sending ? 'disabled' : ''}><span class="code">${escapeHtml(w.code)}</span><span><b>${escapeHtml(w.title)}</b><small>${w.comment ? `“${escapeHtml(w.comment)}”` : escapeHtml(w.author)}</small></span>${w.score == null ? '<span class="score no" aria-label="Falta">–</span>' : `<span class="score">${w.score}</span>`}</button>`;
    const action = state.sending ? '<button type="button" class="main send" data-k="footer-action" disabled>Enviando…</button>'
        : next ? `<button type="button" class="main" data-k="footer-action" data-act="open" data-id="${escapeHtml(next.id)}">Ir a ${escapeHtml(next.code)}</button>`
            : '<button type="button" class="main send" data-k="footer-action" data-act="ask">Enviar veredicto final</button>';
    const dialog = state.ask
        ? `<div class="scrim" data-act="noask"></div><div class="dlg" role="alertdialog" aria-modal="true" aria-labelledby="dt"><h3 id="dt">¿Enviar tu veredicto final?</h3><p>Se enviarán tus ${works.length} puntajes. Después no podrás cambiarlos.</p><button type="button" class="main send" data-act="send">Sí, enviar</button><button type="button" class="alt" data-k="keep-reviewing" data-act="noask">Seguir revisando</button></div>`
        : '';
    return `<div class="scroll" data-s="r"><div class="rvw">${error}${top}${groupsHtml(list => list.map(line).join(''))}</div></div>${allSent() ? '' : `<div class="foot">${action}</div>`}${dialog}`;
}

function bodyHtml() {
    if (state.loading) return '<div class="spinner" role="status" aria-label="Cargando"></div>';
    if (state.loadError) return `<div class="scroll" data-s="e"><div class="none"><p>${escapeHtml(state.loadError)}</p><button type="button" class="main" data-k="retry" data-act="retry">Reintentar</button></div></div>`;
    if (!works.length) return '<div class="scroll" data-s="n"><p class="none">No hay obras para calificar por ahora.</p></div>';
    return state.view === 'review' ? reviewHtml() : homeHtml();
}

/** Dibuja la pantalla. Conserva el foco (por data-k) y la posición del scroll. */
function render(focus) {
    const active = document.activeElement;
    const key = focus ?? (screen.contains(active) ? active.dataset.k : null);
    const scroller = screen.querySelector('.scroll');
    const scroll = scroller && { id: scroller.dataset.s, top: scroller.scrollTop };
    for (const tab of document.querySelectorAll('.tabs button')) {
        if (tab.dataset.view === state.view) tab.setAttribute('aria-current', 'page');
        else tab.removeAttribute('aria-current');
        tab.disabled = busy();
    }
    screen.innerHTML = bodyHtml();
    const fresh = screen.querySelector('.scroll');
    if (scroll && fresh?.dataset.s === scroll.id) fresh.scrollTop = scroll.top;
    screen.querySelector('.warn')?.scrollIntoView({ block: 'nearest' });
    if (key) document.querySelector(`[data-k="${key}"]`)?.focus({ preventScroll: true });
}

// ─────────────────────────────────────────────────────────────────────────────
// Acciones
// ─────────────────────────────────────────────────────────────────────────────

async function load() {
    Object.assign(state, { loading: true, loadError: null });
    render();
    try {
        setWorks(await loadJudgeWorks(userId));
        state.idx = Math.max(0, works.findIndex(w => w.score == null));
    } catch (error) {
        state.loadError = errorText(error);
    }
    state.loading = false;
    render();
}

/** Después de guardar: a la siguiente obra, o a revisar si ya no falta ninguna. */
function advance() {
    const gap = works.findIndex(w => w.score == null);
    if (gap !== -1) {
        state.idx = state.idx < works.length - 1 ? state.idx + 1 : gap;
        return;
    }
    const unsaved = works.findIndex(dirty);
    if (unsaved === -1) setView('review');
    else state.idx = unsaved;
}

async function save() {
    const w = current();
    const score = w.unsavedScore;
    const comment = w.unsavedComment.trim();
    Object.assign(state, { saving: true, slow: false, error: null });
    render();
    try {
        await withSlowNotice(saveWork(userId, w.id, score, comment), () => { state.slow = true; render(); });
    } catch (error) {
        Object.assign(state, { saving: false, slow: false, error: errorText(error) });
        render('next');
        return;
    }
    Object.assign(w, { score, comment, unsavedComment: comment });
    Object.assign(state, { saving: false, slow: false, openComment: null });
    advance();
    pause();
    render('next');
}

async function send() {
    Object.assign(state, { ask: false, sending: true, error: null });
    render();
    try {
        const result = await sendVerdict(userId);
        if (result.sent) works.forEach((w) => { w.locked = true; });
        else setWorks(result.works);
    } catch (error) {
        state.error = errorText(error);
    }
    state.sending = false;
    render('footer-action');
}

function openWork(id) {
    state.idx = works.findIndex(w => w.id === id);
    Object.assign(state, { openComment: null, error: null });
    setView('home');
    pause();
}

const ACTIONS = {
    logout: () => logout(),
    view: (d) => { setView(d.view); render(); },
    score: (d) => { current().unsavedScore = Number(d.score); render(); },
    comment: () => { state.openComment = current().id; render('comment'); },
    save,
    go: (d) => { state.idx += Number(d.step); Object.assign(state, { openComment: null, error: null }); pause(); render(); },
    open: (d) => { openWork(d.id); render(); },
    index: () => { state.index = true; render('sheet'); },
    close: () => { state.index = false; render('index'); },
    ask: () => { state.ask = true; render('keep-reviewing'); },
    noask: () => { state.ask = false; render('footer-action'); },
    send,
    retry: load,
};

document.addEventListener('click', (event) => {
    const target = event.target.closest('[data-act]');
    if (!target || (target.closest('.foot') && Date.now() < state.pauseUntil)) return;
    ACTIONS[target.dataset.act](target.dataset);
});

// Solo hay un campo de texto: el comentario. Se redibuja únicamente si cambia el botón de abajo.
screen.addEventListener('input', (event) => {
    const w = current();
    const before = canSave(w);
    w.unsavedComment = event.target.value;
    if (before === canSave(w)) return;
    const caret = event.target.selectionStart;
    render('comment');
    document.getElementById('cm').setSelectionRange(caret, caret);
});

/** Con un diálogo abierto, Tab y Shift+Tab dan la vuelta dentro de él. */
function keepFocusInside(event) {
    const dialog = screen.querySelector('.sheet, .dlg');
    if (!dialog) return;
    const items = [...dialog.querySelectorAll('button:not(:disabled)')];
    const edge = event.shiftKey ? items[0] : items.at(-1);
    if (document.activeElement === edge || document.activeElement === dialog || !dialog.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? items.at(-1) : items[0]).focus();
    }
}

document.addEventListener('keydown', (event) => {
    if (event.key === 'Tab') return keepFocusInside(event);
    if (event.key !== 'Escape') return;
    if (state.ask) ACTIONS.noask();
    else if (state.index) ACTIONS.close();
});

window.addEventListener('hashchange', () => {
    if (busy()) return;
    setView(location.hash === REVIEW_HASH ? 'review' : 'home');
    render();
});

async function init() {
    render();
    const user = await requireAuth('judge');
    userId = user.uid;
    document.getElementById('judgeName').textContent = user.name;
    await load();
}

init();

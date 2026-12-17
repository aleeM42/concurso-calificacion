// Controller: Juez — Calificación de obras

import { getWorksFromServer } from '../models/work.model.js';
import { getScoresByJudgeFromServer, saveScore, sendScores } from '../models/score.model.js';

// ─────────────────────────────────────────────────────────────────────────────
// Utilidad: Ordenamiento Natural Alfanumérico
// Formato esperado: LETRA-NUMERO, ej: "I-01", "J-10", "A-03"
//   I = Infantil  |  J = Juvenil  |  A = Adulto
// ─────────────────────────────────────────────────────────────────────────────

/** Regex que detecta el formato de número de participante: LETRA-NUMERO */
const PARTICIPANT_REGEX = /^([A-Za-z])-(\d+)$/;

/**
 * Extrae la clave de ordenamiento de una obra.
 * Prioridad: campo `participantNumber` → campo `title` si contiene el patrón → null
 * @param {Object} work
 * @returns {{ letter: string, num: number } | null}
 */
function extractSortKey(work) {
    // 1. Intentar con el campo dedicado
    const source = (work.participantNumber || '').trim();
    const match = PARTICIPANT_REGEX.exec(source);
    if (match) {
        return { letter: match[1].toUpperCase(), num: parseInt(match[2], 10) };
    }

    // 2. Fallback: buscar el patrón dentro del título (ej: título empieza con "I-01 ...")
    if (work.title) {
        const titleMatch = PARTICIPANT_REGEX.exec(work.title.trim().split(' ')[0]);
        if (titleMatch) {
            return { letter: titleMatch[1].toUpperCase(), num: parseInt(titleMatch[2], 10) };
        }
    }

    return null;
}

/**
 * Orden de las letras de categoría.
 * A (Adulto), I (Infantil), J (Juvenil) → orden alfabético por defecto.
 * Podés modificar este array para cambiar el orden de los grupos.
 */
const LETTER_ORDER = { 'A': 0, 'I': 1, 'J': 2 };

/**
 * Ordena un array de obras por número de participante con Natural Sort.
 * - Agrupa por letra (A → I → J), luego por número creciente.
 * - Las obras sin identificador reconocible van al final, ordenadas por título.
 * @param {Array} works
 * @returns {Array}
 */
function sortWorksByParticipantNumber(works) {
    return [...works].sort((a, b) => {
        const keyA = extractSortKey(a);
        const keyB = extractSortKey(b);

        // Obras sin clave van al final
        if (!keyA && !keyB) return (a.title || '').localeCompare(b.title || '');
        if (!keyA) return 1;
        if (!keyB) return -1;

        // Ordenar por letra primero (A < I < J)
        const letterA = LETTER_ORDER[keyA.letter] ?? keyA.letter.charCodeAt(0);
        const letterB = LETTER_ORDER[keyB.letter] ?? keyB.letter.charCodeAt(0);
        if (letterA !== letterB) return letterA - letterB;

        // Dentro del mismo grupo: orden numérico natural (2 < 10)
        return keyA.num - keyB.num;
    });
}

// ─────────────────────────────────────────────────────────────────────────────
// Carga de obras
// ─────────────────────────────────────────────────────────────────────────────

/** Lee del servidor las obras, con el estado de este juez, y sus puntajes. */
async function readJudgeData(judgeId) {
    const [works, scores] = await Promise.all([
        getWorksFromServer(),
        getScoresByJudgeFromServer(judgeId),
    ]);

    // Mapa rápido: workId → score doc
    const scoreMap = {};
    scores.forEach(s => { scoreMap[s.workId] = s; });

    // Enriquecer con estado y ordenar
    const enriched = works.map(w => {
        const scoreDoc = scoreMap[w.id];
        return {
            ...w,
            scoreStatus: scoreDoc ? scoreDoc.estado_calificacion : 'sin_calificar',
            currentScore: scoreDoc ? scoreDoc.score : null, // 0 es un puntaje válido
            currentComment: scoreDoc ? scoreDoc.comment : '',
        };
    });

    return { works: sortWorksByParticipantNumber(enriched), scores };
}

/**
 * Cargar TODAS las obras del concurso junto con el estado de calificación del juez.
 * Retorna las obras enriquecidas con `scoreStatus`: 'sin_calificar' | 'borrador' | 'enviado',
 * `currentScore` (null si no hay puntaje) y `currentComment`.
 * Sin conexión da error, nunca una lista vacía.
 * @param {string} judgeId
 * @returns {Promise<Array>}
 */
export async function loadJudgeWorks(judgeId) {
    const { works } = await readJudgeData(judgeId);
    return works;
}

// ─────────────────────────────────────────────────────────────────────────────
// Guardado y envío
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Guarda el puntaje de una obra como borrador. Termina cuando la base de datos confirma;
 * sin conexión queda en espera.
 * @param {string} judgeId
 * @param {string} workId
 * @param {number} score
 * @param {string} comment
 */
export async function saveWork(judgeId, workId, score, comment) {
    await saveScore({ workId, judgeId, score, comment });
}

/**
 * Envío definitivo: pasa a 'enviado' todos los borradores del juez.
 * Si falta calificar alguna obra no envía nada y devuelve la lista actualizada.
 * @param {string} judgeId
 * @returns {Promise<{ sent: true } | { sent: false, works: Array }>}
 */
export async function sendVerdict(judgeId) {
    const { works, scores } = await readJudgeData(judgeId);
    if (works.length === 0 || works.some(w => w.scoreStatus === 'sin_calificar')) {
        return { sent: false, works };
    }

    // Solo borradores de obras que todavía existen
    const workIds = new Set(works.map(w => w.id));
    const drafts = scores.filter(s => s.estado_calificacion === 'borrador' && workIds.has(s.workId));
    await sendScores(drafts.map(s => s.id));
    return { sent: true };
}

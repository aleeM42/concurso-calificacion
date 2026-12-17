// Model: Puntajes (calificaciones de jueces)

import { db } from '../firebase-config.js';
import {
    collection, doc, setDoc, getDocsFromServer, runTransaction,
    query, where, serverTimestamp
} from 'firebase/firestore';

const scoresCol = collection(db, 'scores');

/**
 * Guarda un puntaje como borrador. Hay un solo registro por juez y obra:
 * guardar otra vez lo reemplaza, así que no puede haber duplicados.
 * Sin conexión queda en espera y se guarda cuando vuelve.
 */
export async function saveScore({ workId, judgeId, score, comment }) {
    await setDoc(doc(db, 'scores', `${judgeId}_${workId}`), {
        workId,
        judgeId,
        score: Number(score),
        comment: comment || '',
        estado_calificacion: 'borrador',
        updatedAt: serverTimestamp(),
    });
}

/**
 * Marca estos puntajes como 'enviado', todos o ninguno.
 * Usa una transacción porque sin conexión falla en vez de quedar en espera.
 * @param {string[]} scoreIds
 */
export async function sendScores(scoreIds) {
    await runTransaction(db, async (transaction) => {
        scoreIds.forEach(id => transaction.update(doc(db, 'scores', id), {
            estado_calificacion: 'enviado',
            updatedAt: serverTimestamp(),
        }));
    });
}

/**
 * Obtener todos los puntajes de un juez. Sin conexión da error, nunca una lista vacía.
 */
export async function getScoresByJudgeFromServer(judgeId) {
    const snap = await getDocsFromServer(query(scoresCol, where('judgeId', '==', judgeId)));
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

/**
 * Obtener todos los puntajes del sistema, para calcular el ranking.
 * Sin conexión da error, nunca una lista vacía.
 */
export async function getAllScoresFromServer() {
    const snap = await getDocsFromServer(scoresCol);
    return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}

// Controller: Admin — Gestión de obras, jueces y resultados

import { getWorks, getWorksFromServer, createWork, createWorksBatch, deleteWork } from '../models/work.model.js';
import { getUsersByRole, deleteUserDoc, updateUserDoc } from '../models/user.model.js';
import { getAllScoresFromServer } from '../models/score.model.js';
import { db } from '../firebase-config.js';
import { collection, serverTimestamp, runTransaction, doc, getDocsFromServer, query, where, orderBy } from 'firebase/firestore';

/** Máximo de borrados por operación (Firestore admite 500). */
const MAX_DELETES = 490;

/** Tamaño máximo del registro del concurso (Firestore admite 1 MiB). */
const MAX_CONTEST_BYTES = 900000;

/**
 * Cargar datos del dashboard: contadores básicos.
 */
export async function loadDashboard() {
    const [works, judges] = await Promise.all([
        getWorks(),
        getUsersByRole('judge'),
    ]);

    return {
        totalWorks: works.length,
        totalJudges: judges.length,
    };
}

/**
 * Agregar una obra individual.
 */
export async function addWork(data) {
    const existingWorks = await getWorks();
    const isDuplicate = existingWorks.some(w =>
        w.title.toLowerCase() === data.title.toLowerCase() &&
        w.author.toLowerCase() === data.author.toLowerCase() &&
        (w.contest?.toLowerCase() || '') === (data.contest?.toLowerCase() || '')
    );

    if (isDuplicate) {
        throw new Error(`La obra "${data.title}" del autor "${data.author}" ya está registrada.`);
    }

    return await createWork(data);
}

/**
 * Importar obras desde un array de datos (procesado de CSV o Excel).
 */
export async function importWorksBatch(dataWorks, contestName) {
    if (!dataWorks || dataWorks.length === 0) {
        throw new Error('El archivo está vacío o no contiene datos válidos');
    }

    const validCategories = ['infantil', 'juvenil', 'adulto'];

    const existingWorks = await getWorks();
    const existingKeys = new Set(existingWorks.filter(w => (w.contest?.toLowerCase() || '') === contestName.toLowerCase()).map(w => `${w.title.toLowerCase()}|${w.author.toLowerCase()}`));
    const newKeys = new Set();

    const works = [];

    dataWorks.forEach((item, index) => {
        if (!item.title || !item.author || !item.category) {
            throw new Error(`Obra ${index + 1}: faltan datos requeridos (título, autor o categoría)`);
        }

        const category = item.category.toLowerCase();
        if (!validCategories.includes(category)) {
            throw new Error(`Obra "${item.title}": categoría "${item.category}" no válida. Usar: infantil, juvenil o adulto`);
        }

        const key = `${item.title.toLowerCase()}|${item.author.toLowerCase()}`;
        if (existingKeys.has(key) || newKeys.has(key)) {
            throw new Error(`La obra "${item.title}" del autor "${item.author}" ya está registrada o existe un duplicado en el mismo archivo.`);
        }
        newKeys.add(key);

        works.push({
            title: item.title,
            author: item.author,
            category: category,
            description: item.description || '',
            contest: contestName,
            participantNumber: item.participantNumber || '',
            location: item.location || '',
        });
    });

    if (works.length === 0) {
        throw new Error('No se encontraron obras válidas en el archivo');
    }

    const count = await createWorksBatch(works);
    return count;
}

/**
 * Cargar listado de obras.
 */
export async function loadWorks() {
    return await getWorks();
}

/**
 * Eliminar una obra.
 */
export async function removeWork(workId) {
    await deleteWork(workId);
}

/**
 * Cargar listado de jueces.
 */
export async function loadJudges() {
    return await getUsersByRole('judge');
}

/**
 * Eliminar un juez (solo su documento Firestore, no la cuenta Auth).
 */
export async function removeJudge(uid) {
    await deleteUserDoc(uid);
}

/**
 * Modificar un juez (su nombre).
 */
export async function editJudge(uid, newName) {
    await updateUserDoc(uid, { name: newName });
}

/**
 * Leer del servidor y calcular resultados: sumatoria de puntajes por obra, ordenados de mayor a menor.
 * Incluye detalle de puntajes individuales por juez, empates y el avance de cada juez.
 * `scores` son todos los puntajes leídos, también los de obras que ya no existen.
 */
async function readResults() {
    const [works, scores, judgesSnap] = await Promise.all([
        getWorksFromServer(),
        getAllScoresFromServer(),
        getDocsFromServer(query(collection(db, 'users'), where('role', '==', 'judge'))),
    ]);

    // Mapa de jueces para mostrar nombres
    const judgeMap = {};
    judgesSnap.docs.forEach(d => { judgeMap[d.id] = d.data().name; });

    // Agrupar puntajes por obra
    const scoresByWork = {};
    scores.forEach(s => {
        if (!scoresByWork[s.workId]) {
            scoresByWork[s.workId] = [];
        }
        scoresByWork[s.workId].push({
            judgeId: s.judgeId,
            judgeName: judgeMap[s.judgeId] || 'Juez desconocido',
            score: s.score,
            comment: s.comment || '',
            status: s.estado_calificacion || '',
        });
    });

    // Calcular sumatoria por obra y crear ranking con parámetros de desempate
    const results = works.map(work => {
        const workScores = scoresByWork[work.id] || [];
        const totalScore = workScores.reduce((sum, s) => sum + s.score, 0);

        // Contar la cantidad de 10s, 9s, etc. para desempate
        const scoreCounts = { 10: 0, 9: 0, 8: 0, 7: 0, 6: 0, 5: 0, 4: 0, 3: 0, 2: 0, 1: 0, 0: 0 };
        workScores.forEach(s => {
            if (s.score >= 0 && s.score <= 10) {
                scoreCounts[s.score]++;
            }
        });

        // Fecha de creación para último recurso de desempate
        let createdTime = 0;
        if (work.createdAt) {
            createdTime = work.createdAt.toMillis ? work.createdAt.toMillis() : (work.createdAt.seconds || 0);
        }

        return {
            workId: work.id,
            title: work.title,
            author: work.author,
            participantNumber: work.participantNumber || '',
            description: work.description || '',
            location: work.location || '',
            category: work.category,
            contest: work.contest,
            totalScore,
            scoreCount: workScores.length,
            scores: workScores,
            scoreCounts,
            createdTime
        };
    });

    // Ordenar por sumatoria descendente y aplicar reglas de desempate
    results.sort((a, b) => {
        if (b.totalScore !== a.totalScore) {
            return b.totalScore - a.totalScore;
        }

        // 1er Desempate: Quien tenga más 10s, luego 9s, luego 8s...
        for (let i = 10; i >= 0; i--) {
            if (b.scoreCounts[i] !== a.scoreCounts[i]) {
                return b.scoreCounts[i] - a.scoreCounts[i];
            }
        }

        // 2do Desempate: La obra más antigua gana
        return a.createdTime - b.createdTime;
    });

    // Empate: otra obra de la misma categoría tiene exactamente los mismos puntajes
    const tieKey = r => `${r.category}|${r.scores.map(s => s.score).sort((a, b) => a - b)}`;
    const tieCounts = {};
    results.forEach(r => { tieCounts[tieKey(r)] = (tieCounts[tieKey(r)] || 0) + 1; });
    results.forEach(r => { r.isTied = r.scoreCount > 0 && tieCounts[tieKey(r)] > 1; });

    // Avance de cada juez, solo con obras que todavía existen
    const judges = judgesSnap.docs.map(d => {
        const own = results.map(r => r.scores.find(s => s.judgeId === d.id)).filter(Boolean);
        return {
            id: d.id,
            name: d.data().name || '',
            scored: own.length,
            total: results.length,
            sent: own.length > 0 && own.length === results.length && own.every(s => s.status === 'enviado'),
        };
    }).sort((a, b) => a.name.localeCompare(b.name));

    return { results, judges, scores };
}

/**
 * Cargar los resultados en orden de ranking y el avance de cada juez.
 * Sin conexión da error, nunca una lista vacía.
 */
export async function loadResults() {
    const { results, judges } = await readResults();
    return { results, judges };
}

/**
 * Finalizar el concurso actual.
 * Guarda todas las obras con sus puntajes en el historial y elimina las obras y calificaciones actuales.
 * Sin conexión da error y no cambia nada.
 * @param {string} contestName - Nombre del concurso para el historial.
 */
export async function finalizeContest(contestName) {
    // 1. Calcular resultados actuales
    const { results, scores } = await readResults();
    if (results.length === 0) {
        throw new Error('No hay obras para finalizar.');
    }
    if (results.length > MAX_DELETES) {
        throw new Error(`Hay ${results.length} obras y solo se puede finalizar un concurso de hasta ${MAX_DELETES}. No se cambió nada.`);
    }

    // 2. Agrupar todas las obras por categoría, en orden de ranking
    const winners = { infantil: [], juvenil: [], adulto: [] };
    results.forEach(r => {
        (winners[r.category] ??= []).push({
            title: r.title,
            author: r.author,
            totalScore: r.totalScore,
            code: r.participantNumber,
            description: r.description,
            isTied: r.isTied,
            scores: r.scores.map(({ judgeName, score, comment, status }) => ({ judgeName, score, comment, status })),
        });
    });

    // Un registro de Firestore admite 1 MiB; se deja margen.
    const size = new TextEncoder().encode(JSON.stringify({ name: contestName, winners })).length;
    if (size > MAX_CONTEST_BYTES) {
        throw new Error(`Los resultados ocupan ${size} bytes y el máximo que se puede guardar es ${MAX_CONTEST_BYTES} (suelen ser comentarios muy largos). No se cambió nada.`);
    }

    // 3. Guardar el concurso y borrar las obras leídas en un solo paso: o todo o nada.
    // La referencia se crea fuera de la transacción: si Firebase la reintenta, no se crea un segundo concurso.
    const contestRef = doc(collection(db, 'contests'));
    const workIds = new Set(results.map(r => r.workId));
    const copied = scores.filter(s => workIds.has(s.workId));
    await runTransaction(db, async (transaction) => {
        // Si un juez cambió o borró un puntaje copiado después de leerlo, no se guarda una copia vieja
        const now = await Promise.all(copied.map(s => transaction.get(doc(db, 'scores', s.id))));
        if (now.some((snap, i) => snap.data()?.updatedAt?.toMillis() !== copied[i].updatedAt?.toMillis())) {
            throw new Error('Un juez cambió un puntaje mientras se finalizaba. No se cambió nada: inténtalo de nuevo.');
        }
        transaction.set(contestRef, { name: contestName, date: serverTimestamp(), winners });
        results.forEach(r => transaction.delete(doc(db, 'works', r.workId)));
    });

    // 4. Borrar los puntajes leídos. El concurso ya está guardado: si esto falla, los que queden
    // no cuentan (sus obras ya no existen) y se borran al finalizar el próximo concurso.
    try {
        for (let i = 0; i < scores.length; i += MAX_DELETES) {
            await runTransaction(db, async (transaction) => {
                scores.slice(i, i + MAX_DELETES).forEach(s => transaction.delete(doc(db, 'scores', s.id)));
            });
        }
    } catch (error) {
        console.warn('El concurso se guardó, pero quedaron puntajes sin borrar:', error);
    }
}

/**
 * Obtener el historial de concursos finalizados. Sin conexión da error, nunca una lista vacía.
 */
export async function getContestsHistory() {
    const contestsCol = collection(db, 'contests');
    const q = query(contestsCol, orderBy('date', 'desc'));
    const snap = await getDocsFromServer(q);
    
    return snap.docs.map(d => {
        const data = d.data();
        let formattedDate = 'Fecha desconocida';
        if (data.date) {
             const dateObj = data.date.toDate ? data.date.toDate() : new Date(data.date.seconds * 1000);
             formattedDate = dateObj.toLocaleDateString('es-ES', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
        }
        return {
             id: d.id,
             name: data.name || 'Concurso sin nombre',
             date: formattedDate,
             winners: data.winners || {}
        };
    });
}

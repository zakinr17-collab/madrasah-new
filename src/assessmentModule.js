var appState = window.appState || {};
// Assessment Module: Exam Schedule, CBT Player with PiP Camera & Countdown, Live Monitoring & Evaluation

function assessmentDecodeLegacyEntities(value) {
    // QB_ENTITY_DECODE_V1: sama seperti qbDecodeLegacyEntities di cbtModules —
    // teks soal lama yang tersimpan ter-escape ("&amp;") dinormalkan ke karakter
    // aslinya sebelum di-escape ulang untuk tampilan.
    let text = String(value === undefined || value === null ? '' : value);
    if (!text || !/&(?:amp|lt|gt|quot|apos|#0*39|#x0*27);/i.test(text)) return text;
    for (let pass = 0; pass < 6; pass++) { // QB_ENTITY_DECODE_V1: sampai stabil (teks bisa ter-escape berlapis)
        const next = text
            .replace(/&amp;/gi, '&')
            .replace(/&lt;/gi, '<')
            .replace(/&gt;/gi, '>')
            .replace(/&quot;/gi, '"')
            .replace(/&apos;|&#0*39;|&#x0*27;/gi, "'");
        if (next === text) break;
        text = next;
    }
    return text;
}

function assessmentEscapeHtml(value) {
    const raw = assessmentDecodeLegacyEntities(String(value === undefined || value === null ? '' : value));
    if (typeof window.escapeHtml === 'function') return window.escapeHtml(raw);
    return raw.replace(/[&<>"']/g, ch => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
    }[ch]));
}

// Baris tabel dari converter ("• sel1 | sel2") ditampilkan kembali sebagai
// tabel HTML; baris pertama dianggap baris judul. Tanpa baris tabel, tampil
// persis seperti sebelumnya (teks biasa) — soal lain tidak berubah.
// esc: escaper modul pemanggil (default assessmentEscapeHtml).
// Q_TEXT_LINEBREAK_V1: sama seperti qbRenderQuestionText — Enter di isi soal
// dipertahankan sebagai <br> (dulu \n merapat jadi spasi di layar ujian,
// review, dan evaluasi).
function assessmentRenderQuestionText(text, esc) {
    const escFn = esc || assessmentEscapeHtml;
    const raw = String(text || '');
    const lines = raw.split('\n');
    const isRow = (line) => {
        const t = line.trim();
        return t.startsWith('• ') && t.indexOf(' | ') !== -1;
    };
    let hasTable = false;
    for (let i = 0; i + 1 < lines.length; i++) {
        if (isRow(lines[i]) && isRow(lines[i + 1])) { hasTable = true; break; }
    }
    if (!hasTable) return escFn(raw).replace(/\r\n|\r|\n/g, '<br>');
    const out = [];
    let i = 0;
    while (i < lines.length) {
        if (isRow(lines[i])) {
            const rows = [];
            while (i < lines.length && isRow(lines[i])) {
                rows.push(lines[i].trim().slice(2).split(' | ').map(c => c.trim()));
                i++;
            }
            if (rows.length >= 2) {
                let table = '<table style="border-collapse:collapse;margin:8px 0;width:100%;font-size:0.9em">';
                rows.forEach((cells, r) => {
                    table += '<tr>';
                    cells.forEach(cell => {
                        if (r === 0) table += '<th style="border:1px solid #94a3b8;padding:6px 8px;background:#f1f5f9;text-align:left;font-weight:700">' + escFn(cell) + '</th>';
                        else table += '<td style="border:1px solid #cbd5e1;padding:6px 8px;text-align:left;vertical-align:top">' + escFn(cell) + '</td>';
                    });
                    table += '</tr>';
                });
                out.push(table + '</table>');
            } else {
                out.push(escFn(rows[0].join(' | ')));
            }
        } else {
            out.push(lines[i].trim() ? escFn(lines[i]) : '');
            i++;
        }
    }
    return out.join('<br>');
}

// LOGIN_RATE_RESET_UI_V1: admin reset rate limit login dari halaman jadwal ujian
// RESET_DIALOG_V2: dialog in-page (tanpa confirm/prompt/alert native agar tidak ada domain "says")
function assessmentShowInlineDialog({ title, message, inputLabel = null, okText = 'OK', cancelText = 'Batal', danger = false, onOk }) {
    const existing = document.getElementById('assessment-inline-dialog');
    if (existing) existing.remove();
    const overlay = document.createElement('div');
    overlay.id = 'assessment-inline-dialog';
    overlay.className = 'fixed inset-0 z-[100] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4';
    overlay.innerHTML = `
        <div class="bg-white w-full max-w-sm rounded-3xl shadow-2xl border p-6 space-y-4">
            <h4 class="font-bold text-slate-800 text-base flex items-center gap-2">
                <i class="fa-solid ${danger ? 'fa-triangle-exclamation text-rose-500' : 'fa-circle-info text-sky-500'}"></i>${title}
            </h4>
            <p class="text-xs text-slate-500 leading-relaxed">${message}</p>
            ${inputLabel ? `<input id="assessment-inline-dialog-input" type="text" placeholder="${inputLabel}" class="w-full px-4 py-2.5 rounded-2xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400" />` : ''}
            <div class="flex justify-end gap-2 pt-1">
                <button id="assessment-inline-dialog-cancel" type="button" class="px-4 py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-semibold transition">${cancelText}</button>
                <button id="assessment-inline-dialog-ok" type="button" class="px-5 py-2.5 rounded-2xl ${danger ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'} text-white text-xs font-semibold shadow transition">${okText}</button>
            </div>
        </div>`;
    document.body.appendChild(overlay);
    const close = () => overlay.remove();
    const input = overlay.querySelector('#assessment-inline-dialog-input');
    if (input) setTimeout(() => input.focus(), 50);
    overlay.querySelector('#assessment-inline-dialog-cancel').onclick = close;
    overlay.querySelector('#assessment-inline-dialog-ok').onclick = () => {
        const value = input ? input.value.trim() : '';
        close();
        onOk(value);
    };
}

async function assessmentResetLoginRateLimit(mode) {
    try {
        const token = (typeof window.getStoredAuthToken === 'function' && window.getStoredAuthToken())
            || (typeof appState !== 'undefined' && appState.currentUser && appState.currentUser.token)
            || (typeof appState !== 'undefined' && appState.token) || '';
        const doReset = (username) => (async () => {
            const res = await fetch('/api/admin/reset-login-rate-limit', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
                body: JSON.stringify(username ? { username } : {})
            });
            const json = await res.json().catch(() => ({}));
            assessmentShowInlineDialog({
                title: res.ok ? 'Berhasil' : 'Gagal',
                message: json.message || (res.ok ? 'Reset berhasil.' : 'Reset gagal (HTTP ' + res.status + ').'),
                okText: 'Tutup'
            });
        })().catch(e => assessmentShowInlineDialog({ title: 'Gagal', message: 'Reset gagal: ' + (e && e.message ? e.message : e), okText: 'Tutup' }));
        if (!token) {
            assessmentShowInlineDialog({ title: 'Sesi Berakhir', message: 'Silakan login ulang terlebih dahulu.', okText: 'Tutup' });
            return;
        }
        if (mode === 'one') {
            assessmentShowInlineDialog({
                title: 'Reset 1 Siswa',
                message: 'Masukkan username siswa yang rate limit login-nya mau direset.',
                inputLabel: 'username siswa',
                okText: 'Reset',
                onOk: (username) => { if (username) doReset(username); }
            });
        } else {
            assessmentShowInlineDialog({
                title: 'Reset Semua Rate Limit Login',
                message: 'Semua penghitung percobaan login dikosongkan. Siswa yang sedang mengerjakan ujian tidak terpengaruh.',
                okText: 'Reset Semua',
                danger: true,
                onOk: () => doReset(null)
            });
        }
    } catch (e) {
        assessmentShowInlineDialog({ title: 'Gagal', message: 'Reset gagal: ' + (e && e.message ? e.message : e), okText: 'Tutup' });
    }
}
function assessmentLoginResetCard(isAdmin) {
    if (!isAdmin) return '';
    return `
                        <div class="col-span-full bg-white p-4 rounded-3xl shadow-sm border border-dashed border-slate-300 flex flex-col sm:flex-row sm:items-center gap-3">
                            <div class="flex-1">
                                <h5 class="font-bold text-slate-700 text-sm flex items-center gap-2"><i class="fa-solid fa-unlock-keyhole text-amber-500"></i>Reset Rate Limit Login</h5>
                                <p class="text-xs text-slate-400 mt-1">Buka kunci siswa yang terlalu banyak salah password. Siswa yang sedang ujian tidak terpengaruh.</p>
                            </div>
                            <div class="flex gap-2">
                                <button type="button" onclick="assessmentResetLoginRateLimit('one')" class="px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-white font-semibold rounded-2xl text-xs shadow transition flex items-center space-x-2"><i class="fa-solid fa-user-lock"></i><span>Reset 1 Siswa</span></button>
                                <button type="button" onclick="assessmentResetLoginRateLimit('all')" class="px-4 py-2.5 bg-slate-700 hover:bg-slate-800 text-white font-semibold rounded-2xl text-xs shadow transition flex items-center space-x-2"><i class="fa-solid fa-users"></i><span>Reset Semua</span></button>
                            </div>
                        </div>`;
}
window.assessmentResetLoginRateLimit = assessmentResetLoginRateLimit;
window.assessmentShowInlineDialog = assessmentShowInlineDialog;
window.assessmentLoginResetCard = assessmentLoginResetCard;
function assessmentEscapeAttr(value) {
    const raw = String(value === undefined || value === null ? '' : value);
    if (typeof window.escapeHtmlAttr === 'function') return window.escapeHtmlAttr(raw);
    return assessmentEscapeHtml(raw);
}
function assessmentSafeImageSrc(value) {
    const raw = String(value || '');
    const normalized = typeof window.getPhotoHtmlSrc === 'function' ? window.getPhotoHtmlSrc(raw) : raw;
    return assessmentEscapeAttr(normalized);
}
function assessmentInlineArg(value) {
    const literal = JSON.stringify(String(value === undefined || value === null ? '' : value))
        .replace(/</g, '\\u003c')
        .replace(/>/g, '\\u003e')
        .replace(/&/g, '\\u0026');
    return assessmentEscapeAttr(literal);
}

function safeSetStorage(key, value) {
    if (typeof window.safeSetLocalStorage === 'function') {
        window.safeSetLocalStorage(key, value);
    } else if (typeof safeSetLocalStorage === 'function') {
        safeSetLocalStorage(key, value);
    } else {
        try {
            localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
        } catch (e) {
            console.warn('Storage set fallback error for ' + key, e);
        }
    }
}
window.safeSetStorage = safeSetStorage;

let activeExamSession = null;
let examTimerInterval = null;
let examHeartbeatInFlight = false;
let examHeartbeatNextAt = 0;
let examHeartbeatBackoffMs = 0;
let examHeartbeatSessionKey = '';
const EXAM_HEARTBEAT_BASE_MS = 15000;
const EXAM_HEARTBEAT_MAX_BACKOFF_MS = 60000;
window._cbtFinalizing = false;

let cbtFullscreenOwned = false;
let cbtFullscreenGeneration = 0;

// Fullscreen belongs exclusively to the student's active CBT player.
// Other student pages, the CBT list, LKPD and staff previews must not request it.
function isStudentCbtFullscreenContext() {
    const role = String(appState.role || appState.currentUser?.role || '').toLowerCase();
    return ['student', 'siswa', 'murid', 'class_leader', 'ketua_kelas'].includes(role);
}
function exitCbtFullscreen() {
    cbtFullscreenGeneration++;
    hideCbtFullscreenGate();
    if (!cbtFullscreenOwned) return;
    cbtFullscreenOwned = false;
    // CBT_ENTRY_FIXES_V1: release the portrait pin together with the fullscreen.
    try { if (screen.orientation && typeof screen.orientation.unlock === 'function') screen.orientation.unlock(); } catch (_) {}
    if (document.fullscreenElement === document.documentElement &&
        typeof document.exitFullscreen === 'function') {
        try { Promise.resolve(document.exitFullscreen()).catch(() => {}); } catch (_) {}
    }
}
// CBT_FULLSCREEN_GATE_V1: the phone back button (or swipe) exits fullscreen
// first; without a gate the student could keep working outside fullscreen.
// While the exam screen is up and fullscreen is supported but not active, a
// blocking overlay forces a tap back into fullscreen (a tap is the user
// gesture requestFullscreen needs). The overlay only hides once fullscreen
// is actually regained, so a denied request simply keeps it up for a retry.
function cbtFullscreenSupported() {
    return !!(document.fullscreenEnabled && document.documentElement &&
        typeof document.documentElement.requestFullscreen === 'function');
}
function showCbtFullscreenGate() {
    let gate = document.getElementById('cbt-fullscreen-gate');
    if (!gate) {
        gate = document.createElement('div');
        gate.id = 'cbt-fullscreen-gate';
        gate.className = 'fixed inset-0 z-40 flex items-center justify-center bg-slate-900/90 backdrop-blur-md p-4';
        gate.innerHTML = `
            <div class="bg-white w-full max-w-md rounded-3xl shadow-2xl p-6 text-center space-y-4 border-2 border-emerald-500">
                <div class="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto text-3xl">
                    <i class="fa-solid fa-expand"></i>
                </div>
                <h3 class="font-bold text-slate-900 text-lg">Layar Penuh Terputus</h3>
                <p class="text-xs text-slate-600 leading-relaxed">
                    Ujian hanya dapat dilanjutkan dalam mode layar penuh. Ketuk tombol di bawah untuk kembali ke layar penuh.
                </p>
                <button type="button" onclick="requestCbtFullscreen()" class="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-2xl text-xs shadow-md transition cursor-pointer">
                    <i class="fa-solid fa-expand mr-1.5"></i> Kembali ke Layar Penuh
                </button>
            </div>`;
        document.body.appendChild(gate);
    }
    gate.classList.remove('hidden');
}
function hideCbtFullscreenGate() {
    const gate = document.getElementById('cbt-fullscreen-gate');
    if (gate) gate.classList.add('hidden');
}
function refreshCbtFullscreenGate() {
    const examUp = !!document.getElementById('cbt-active-exam-screen');
    if (!examUp || !activeExamSession || !cbtFullscreenSupported() || document.fullscreenElement) {
        hideCbtFullscreenGate();
        return;
    }
    const startedAt = window._cbtExamStartedAt || 0;
    // At fresh entry the fullscreen request is still in flight; do not flash.
    if (startedAt && (Date.now() - startedAt) < 3000) return;
    showCbtFullscreenGate();
}
function requestCbtFullscreen() {
    if (!activeExamSession || !isStudentCbtFullscreenContext() ||
        !document.getElementById('cbt-active-exam-screen')) return;
    const root = document.documentElement;
    if (!root?.requestFullscreen || document.fullscreenElement) return;
    const generation = ++cbtFullscreenGeneration;
    try {
        Promise.resolve(root.requestFullscreen()).then(() => {
            if (document.fullscreenElement !== root) return;
            cbtFullscreenOwned = true;
            // CBT_ENTRY_FIXES_V1: pin portrait while the exam is fullscreen so
            // entering fullscreen cannot flip the phone to landscape.
            try {
                if (screen.orientation && typeof screen.orientation.lock === 'function') {
                    Promise.resolve(screen.orientation.lock('portrait')).catch(() => {});
                }
            } catch (_) {}
            // The player could have been closed while the browser was granting permission.
            if (generation !== cbtFullscreenGeneration || !activeExamSession ||
                !document.getElementById('cbt-active-exam-screen')) exitCbtFullscreen();
        }).catch(() => {});
    } catch (_) {}
}
document.addEventListener('fullscreenchange', () => {
    refreshCbtFullscreenGate();
    if (document.fullscreenElement !== document.documentElement) {
        const wasOwned = cbtFullscreenOwned;
        cbtFullscreenOwned = false;
        // ANTI-CURANG: keluar dari fullscreen saat ujian aktif = pelanggaran tercatat
        if (wasOwned && activeExamSession && document.getElementById('cbt-active-exam-screen')) {
            setTimeout(() => {
                if (activeExamSession && !document.fullscreenElement &&
                    document.getElementById('cbt-active-exam-screen')) {
                    window.triggerExamViolation('Keluar dari Mode Layar Penuh Ujian');
                }
            }, 250);
        }
    }
});
window.requestCbtFullscreen = requestCbtFullscreen;
window.__onCbtRouteNavigation = function(nextRoute) {
    if (String(nextRoute || '') === 'asesmen_siswa') return;
    exitCbtFullscreen();
    // A student may navigate away while the attempt is still recoverable.
    // Restore the normal app chrome without deleting answers or timer state.
    if (activeExamSession) {
        const sidebar = document.getElementById('sidebar');
        const header = document.querySelector('header');
        if (sidebar) sidebar.style.display = '';
        if (header) header.style.display = '';
    }
};

function getRetryAfterMs(response) {
    if (!response || !response.headers || typeof response.headers.get !== 'function') return 0;
    const raw = response.headers.get('Retry-After');
    if (!raw) return 0;
    const seconds = Number(raw);
    if (Number.isFinite(seconds) && seconds >= 0) return Math.min(120000, seconds * 1000);
    const at = Date.parse(raw);
    if (Number.isFinite(at)) return Math.max(0, Math.min(120000, at - Date.now()));
    return 0;
}

function scheduleNextExamHeartbeat(failed = false, retryAfterMs = 0, serverIntervalMs = 0) {
    const jitterMs = Math.floor(Math.random() * 3000);
    if (failed) {
        examHeartbeatBackoffMs = examHeartbeatBackoffMs
            ? Math.min(EXAM_HEARTBEAT_MAX_BACKOFF_MS, examHeartbeatBackoffMs * 2)
            : 5000;
        examHeartbeatNextAt = Date.now() + Math.max(retryAfterMs, examHeartbeatBackoffMs) + jitterMs;
        return;
    }
    examHeartbeatBackoffMs = 0;
    // CBT_PERF_4BE_V1: interval adaptif dari server (beban tinggi = lebih jarang).
    const baseMs = serverIntervalMs >= 5000 && serverIntervalMs <= 60000
        ? serverIntervalMs
        : EXAM_HEARTBEAT_BASE_MS;
    examHeartbeatNextAt = Date.now() + baseMs + jitterMs;
}

// CBT_LOGOUT_RUNTIME_ISOLATION_V2: logout must never delete durable recovery data,
// but no in-memory exam/timer/camera/signaling state may survive into another account.
window.__resetCbtRuntimeOnLogout = function() {
    if (window.__examTimerInterval) {
        clearInterval(window.__examTimerInterval);
        window.__examTimerInterval = null;
    }
    if (examTimerInterval) {
        clearInterval(examTimerInterval);
        examTimerInterval = null;
    }
    if (window._studentSnapshotInterval) {
        clearInterval(window._studentSnapshotInterval);
        window._studentSnapshotInterval = null;
    }
    if (window.__studentWebcamStream) {
        if (window.stopCameraStreamTrack) {
            window.stopCameraStreamTrack(window.__studentWebcamStream);
        } else {
            try { window.__studentWebcamStream.getTracks().forEach(t => t.stop()); } catch(e) {}
        }
        window.__studentWebcamStream = null;
    }
    try { stopStudentLiveKit(); } catch(e) {}
    if (window._signalingWs) {
        try { window._signalingWs.close(); } catch(e) {}
        window._signalingWs = null;
    }
    if (window._studentPeerConnections) {
        Object.values(window._studentPeerConnections).forEach(pc => {
            try { pc.close(); } catch(e) {}
        });
        window._studentPeerConnections = {};
    }
    const pipContainer = document.getElementById('student-pip-container');
    if (pipContainer) pipContainer.remove();
    if (window._examWakeLock && typeof window._examWakeLock.release === 'function') {
        Promise.resolve(window._examWakeLock.release()).catch(() => {});
    }
    window._examWakeLock = null;
    exitCbtFullscreen();
    activeExamSession = null;
    examHeartbeatInFlight = false;
    examHeartbeatNextAt = 0;
    examHeartbeatBackoffMs = 0;
    examHeartbeatSessionKey = '';
    window._cbtFinalizing = false;
};

async function syncExamStateToServer(payload) {
    const role = String((appState && appState.role) || (appState.currentUser && appState.currentUser.role) || '').toLowerCase();
    if (['student', 'siswa', 'class_leader', 'ketua_kelas'].includes(role)) {
        // Student state is persisted through the dedicated server-authoritative attempt endpoints.
        return;
    }
    try {
        await fetch('/api/exam-monitoring-state', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        }).catch(() => null);
    } catch (e) {}
}
window.syncExamStateToServer = syncExamStateToServer;

function shuffleArray(arr) {
    if (!Array.isArray(arr)) return [];
    const array = [...arr];
    for (let i = array.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
}

function stripStudentQuestionSecrets(question) {
    if (!question || typeof question !== 'object') return question;
    const safe = { ...question };
    delete safe.answer;
    delete safe.answerKey;
    delete safe.correctAnswer;
    delete safe.correctOptionText;
    delete safe.originalOptions;
    delete safe.explanation;
    delete safe.solution;
    delete safe.key;
    return safe;
}

function prepareQuestionsForStudent(rawQuestions, ex) {
    if (!rawQuestions || !Array.isArray(rawQuestions) || rawQuestions.length === 0) return [];

    const shouldShuffleQ = ex ? (ex.shuffleQ !== false) : true;
    const shouldShuffleOpt = ex ? (ex.shuffleOpt !== false) : true;
    
    let selectedQuestions = [];

    if (ex && ex.type === 'pilihan_dan_esay') {
        const pgQs = rawQuestions.filter(q => q.type !== 'esay' && q.type !== 'essay');
        const essayQs = rawQuestions.filter(q => q.type === 'esay' || q.type === 'essay');

        let targetPgCount = ex && (ex.questionCount || ex.qCount) ? parseInt(ex.questionCount || ex.qCount, 10) : 0;
        if (isNaN(targetPgCount) || targetPgCount <= 0) targetPgCount = pgQs.length;

        let targetEssayCount = ex && ex.essayCount ? parseInt(ex.essayCount, 10) : 0;
        if (isNaN(targetEssayCount) || targetEssayCount <= 0) targetEssayCount = essayQs.length;

        let selectedPg = [];
        if (shouldShuffleQ) {
            selectedPg = shuffleArray(pgQs).slice(0, targetPgCount);
        } else {
            selectedPg = pgQs.slice(0, targetPgCount);
        }

        let selectedEssay = [];
        if (shouldShuffleQ) {
            selectedEssay = shuffleArray(essayQs).slice(0, targetEssayCount);
        } else {
            selectedEssay = essayQs.slice(0, targetEssayCount);
        }

        selectedQuestions = [...selectedPg, ...selectedEssay];
    } else {
        let filteredQuestions = rawQuestions;
        if (ex && ex.type === 'pilihan_ganda') {
            filteredQuestions = rawQuestions.filter(q => q.type !== 'esay' && q.type !== 'essay');
        } else if (ex && ex.type === 'esay_saja') {
            filteredQuestions = rawQuestions.filter(q => q.type === 'esay' || q.type === 'essay');
        }

        let targetCount = ex && (ex.questionCount || ex.qCount) ? parseInt(ex.questionCount || ex.qCount, 10) : 0;
        if (isNaN(targetCount) || targetCount <= 0) {
            targetCount = filteredQuestions.length;
        }

        if (shouldShuffleQ) {
            if (filteredQuestions.length >= targetCount) {
                // Shuffle full pool and pick targetCount
                const shuffledPool = shuffleArray(filteredQuestions);
                selectedQuestions = shuffledPool.slice(0, targetCount);
            } else {
                // Repeat with random selections until reaching targetCount
                while (selectedQuestions.length < targetCount) {
                    const pass = shuffleArray(filteredQuestions);
                    if (pass.length === 0) break; // Prevent infinite loop if no questions available
                    for (let q of pass) {
                        if (selectedQuestions.length < targetCount) {
                            selectedQuestions.push(q);
                        } else break;
                    }
                }
            }
        } else {
            if (filteredQuestions.length >= targetCount) {
                // Sequential first targetCount
                selectedQuestions = filteredQuestions.slice(0, targetCount);
            } else {
                // Sequential repeat until targetCount
                while (selectedQuestions.length < targetCount) {
                    if (filteredQuestions.length === 0) break; // Prevent infinite loop
                    for (let q of filteredQuestions) {
                        if (selectedQuestions.length < targetCount) {
                            selectedQuestions.push(q);
                        } else break;
                    }
                }
            }
        }
    }

    // Now clone each selected question and process options
    const processed = selectedQuestions.map((q, idx) => {
        const cloned = { 
            ...q,
            // Ensure unique ID if repeated
            id: q.id ? (q.id + (selectedQuestions.filter((item, i) => i < idx && item.id === q.id).length > 0 ? '_rep' + idx : '')) : 'Q_' + idx
        };

        if (cloned.options && Array.isArray(cloned.options) && cloned.options.length > 0) {
            if (!cloned.originalOptions) cloned.originalOptions = [...cloned.options];
            
            // Extract correct option text before option shuffling
            let correctText = cloned.correctOptionText || '';
            if (!correctText) {
                const rawKey = String(cloned.answer || '').trim();
                const letterIdx = ['a', 'b', 'c', 'd', 'e'].indexOf(rawKey.toLowerCase().replace('.', ''));
                if (letterIdx !== -1 && cloned.options[letterIdx] !== undefined) {
                    correctText = cloned.options[letterIdx];
                } else if (!isNaN(parseInt(rawKey)) && cloned.options[parseInt(rawKey)] !== undefined) {
                    correctText = cloned.options[parseInt(rawKey)];
                } else {
                    const foundOpt = cloned.options.find(o => String(o).trim().toLowerCase() === rawKey.toLowerCase());
                    correctText = foundOpt !== undefined ? foundOpt : (cloned.options[0] || rawKey);
                }
            }
            cloned.correctOptionText = correctText;

            // Shuffle choices if shuffleOpt is enabled on exam —
            // gambar opsi diacak dengan permutasi yang SAMA supaya tiap
            // gambar tetap menempel ke huruf opsinya.
            if (shouldShuffleOpt) {
                const perm = shuffleArray(cloned.options.map((_, i) => i));
                cloned.options = perm.map(i => cloned.options[i]);
                if (Array.isArray(cloned.optionImages) && cloned.optionImages.length) {
                    cloned.optionImages = perm.map(i => cloned.optionImages[i] || '');
                }
            }
        }

        return cloned;
    });

    return processed.map(stripStudentQuestionSecrets);
}

function isCorrectAnswer(q, studentAns) {
    if (studentAns === undefined || studentAns === null || String(studentAns).trim() === '') return false;
    if (!q) return false;
    if (q.type === 'esay' || q.type === 'essay') return false;

    const sAns = String(studentAns).trim();
    const rawKey = String(q.answer || '').trim();

    // 1. Direct text match with raw answer key
    if (sAns.toLowerCase() === rawKey.toLowerCase()) return true;

    // 2. Correct option text check
    let correctText = q.correctOptionText || '';
    const opts = q.originalOptions || q.options || [];

    if (!correctText) {
        const letterIdx = ['a', 'b', 'c', 'd', 'e'].indexOf(rawKey.toLowerCase().replace('.', ''));
        if (letterIdx !== -1 && opts[letterIdx] !== undefined) {
            correctText = opts[letterIdx];
        } else if (!isNaN(parseInt(rawKey)) && opts[parseInt(rawKey)] !== undefined) {
            correctText = opts[parseInt(rawKey)];
        } else {
            for (let i = 0; i < opts.length; i++) {
                const optStr = String(opts[i]).trim();
                if (optStr.toLowerCase() === rawKey.toLowerCase()) {
                    correctText = optStr;
                    break;
                }
            }
        }
    }

    if (correctText && String(correctText).trim() !== '') {
        const normCorrectText = String(correctText).trim().toLowerCase();
        
        // If student answer text matches correct text
        if (sAns.toLowerCase() === normCorrectText) return true;

        // If student answer is a letter ('A', 'B', 'C', 'D') pointing to current q.options
        const currOpts = q.options || [];
        const sLetterIdx = ['a', 'b', 'c', 'd', 'e'].indexOf(sAns.toLowerCase().replace('.', ''));
        if (sLetterIdx !== -1 && currOpts[sLetterIdx] !== undefined) {
            if (String(currOpts[sLetterIdx]).trim().toLowerCase() === normCorrectText) {
                return true;
            }
        }
    }

    // 3. Single letter match fallback if no option text could be resolved
    const sLetter = sAns.toLowerCase().replace('.', '');
    const keyLetter = rawKey.toLowerCase().replace('.', '');
    if (sLetter.length === 1 && sLetter === keyLetter && ['a','b','c','d','e'].includes(sLetter)) {
        return true;
    }

    return false;
}

function isOptionAnswerKey(q, opt) {
    if (!q || !opt) return false;
    const normOpt = String(opt).trim().toLowerCase();
    
    // 1. Check if q.correctOptionText matches opt
    if (q.correctOptionText && String(q.correctOptionText).trim().toLowerCase() === normOpt) return true;
    
    // 2. Check if q.answer matches opt
    const rawKey = String(q.answer || '').trim().toLowerCase();
    if (rawKey === normOpt) return true;
    
    // 3. Check if q.answer is letter 'a', 'b', 'c', 'd' and opt is at that index in originalOptions or options
    const opts = q.originalOptions || q.options || [];
    const letterIdx = ['a', 'b', 'c', 'd', 'e'].indexOf(rawKey.replace('.', ''));
    if (letterIdx !== -1 && opts[letterIdx] !== undefined) {
        if (String(opts[letterIdx]).trim().toLowerCase() === normOpt) return true;
    }
    
    return false;
}

function getExamQuestions(ex, studentId = null) {
    if (!ex) return appState.questionBank || [];

    // 1. If studentId is provided, check if we have saved exact exam questions for this student & exam
    if (studentId) {
        if (!appState.studentExamQuestions) {
            appState.studentExamQuestions = JSON.parse(localStorage.getItem('madrasah_student_exam_questions')) || {};
        }
        const key1 = studentId + '_' + ex.id;
        const key2 = String(studentId) + '_' + String(ex.id);
        const savedQs = appState.studentExamQuestions[key1] || appState.studentExamQuestions[key2];
        if (savedQs && Array.isArray(savedQs) && savedQs.length > 0) {
            return savedQs;
        }
    }

    // 2. Otherwise filter from questionBank by bankCode or subject
    const exCode = String(ex.bankCode || '').trim().toLowerCase();
    const exSub = String(ex.subject || '').trim().toLowerCase();

    // Check matching group from questionBankGroups
    const matchingGroups = (appState.questionBankGroups || []).filter(bg => {
        const bgCode = String(bg.code || '').trim().toLowerCase();
        return bgCode && exCode && bgCode === exCode;
    });
    const matchingGroupSubjectIds = matchingGroups.map(bg => String(bg.subjectId).toLowerCase());

    const matchingSubjectObjs = (appState.subjects || []).filter(s => {
        const sName = String(s.name || '').trim().toLowerCase();
        return sName && exSub && sName === exSub;
    });
    const matchingSubjectIds = matchingSubjectObjs.map(s => String(s.id).toLowerCase());

    let questions = (appState.questionBank || []).filter(q => {
        if (!q) return false;
        const qCode = String(q.code || q.bankCode || q.groupCode || '').trim().toLowerCase();
        const qSub = String(q.subjectId || q.subject || '').trim().toLowerCase();
        
        if (exCode && exCode !== 'undefined' && exCode !== '') {
            return qCode === exCode;
        } else if (exSub && exSub !== 'undefined' && exSub !== '') {
            return qSub === exSub || matchingSubjectIds.includes(qSub) || matchingGroupSubjectIds.includes(qSub);
        }
        return false;
    });

    // 3. No fallback questions on client-side to ensure secure server-side questions retrieval only
    if (questions.length === 0) {
        questions = [];
    }

    if (studentId) {
        questions = prepareQuestionsForStudent(questions, ex);
        const key1 = studentId + '_' + ex.id;
        const key2 = String(studentId) + '_' + String(ex.id);
        if (!appState.studentExamQuestions) appState.studentExamQuestions = {};
        appState.studentExamQuestions[key1] = questions;
        appState.studentExamQuestions[key2] = questions;
        
        // Prune older cached question keys if too large
        const qKeys = Object.keys(appState.studentExamQuestions);
        if (qKeys.length > 25) {
            qKeys.slice(0, qKeys.length - 15).forEach(k => delete appState.studentExamQuestions[k]);
        }
        safeSetStorage('madrasah_student_exam_questions', appState.studentExamQuestions);
        syncExamStateToServer({ studentQuestions: { [key1]: questions, [key2]: questions } });
        return questions;
    }

    // Apply PG and Essay count logic
    if (ex.type === 'pilihan_dan_esay') {
        const pgQs = questions.filter(q => q.type !== 'esay' && q.type !== 'essay');
        const essayQs = questions.filter(q => q.type === 'esay' || q.type === 'essay');

        const targetPgCount = ex && (ex.questionCount || ex.qCount) ? parseInt(ex.questionCount || ex.qCount, 10) : 0;
        const targetEssayCount = ex && ex.essayCount ? parseInt(ex.essayCount, 10) : 0;

        let selectedPg = [];
        if (targetPgCount > 0) {
            if (pgQs.length >= targetPgCount) {
                selectedPg = pgQs.slice(0, targetPgCount);
            } else {
                selectedPg = [...pgQs];
                if (pgQs.length > 0) {
                    while (selectedPg.length < targetPgCount) {
                        for (let q of pgQs) {
                            if (selectedPg.length < targetPgCount) {
                                selectedPg.push(q);
                            } else break;
                        }
                    }
                }
            }
        } else {
            selectedPg = [...pgQs];
        }

        let selectedEssay = [];
        if (targetEssayCount > 0) {
            if (essayQs.length >= targetEssayCount) {
                selectedEssay = essayQs.slice(0, targetEssayCount);
            } else {
                selectedEssay = [...essayQs];
                if (essayQs.length > 0) {
                    while (selectedEssay.length < targetEssayCount) {
                        for (let q of essayQs) {
                            if (selectedEssay.length < targetEssayCount) {
                                selectedEssay.push(q);
                            } else break;
                        }
                    }
                }
            }
        } else {
            selectedEssay = [...essayQs];
        }

        return [...selectedPg, ...selectedEssay];
    }

    let filteredQuestions = questions;
    if (ex.type === 'pilihan_ganda') {
        filteredQuestions = questions.filter(q => q.type !== 'esay' && q.type !== 'essay');
    } else if (ex.type === 'esay_saja') {
        filteredQuestions = questions.filter(q => q.type === 'esay' || q.type === 'essay');
    }

    let targetCount = ex && (ex.questionCount || ex.qCount) ? parseInt(ex.questionCount || ex.qCount, 10) : 0;
    if (isNaN(targetCount) || targetCount <= 0) {
        return filteredQuestions;
    }

    let generalQuestions = [];
    if (filteredQuestions.length >= targetCount) {
        generalQuestions = filteredQuestions.slice(0, targetCount);
    } else {
        if (filteredQuestions.length > 0) {
            while (generalQuestions.length < targetCount) {
                for (let q of filteredQuestions) {
                    if (generalQuestions.length < targetCount) {
                        generalQuestions.push(q);
                    } else break;
                }
            }
        }
    }
    return generalQuestions;
}

let evaluasiSyncInFlight = false;
let evaluasiSyncBackoffMs = 0;
let evaluasiNextAllowedAt = 0;
const EVALUASI_POLL_MS = 30000;
const EVALUASI_MAX_BACKOFF_MS = 120000;

function scheduleEvaluasiRetry(response = null) {
    const retryAfterMs = getRetryAfterMs(response);
    evaluasiSyncBackoffMs = evaluasiSyncBackoffMs
        ? Math.min(EVALUASI_MAX_BACKOFF_MS, evaluasiSyncBackoffMs * 2)
        : 15000;
    evaluasiNextAllowedAt = Date.now() + Math.max(retryAfterMs, evaluasiSyncBackoffMs);
}

async function syncEvaluasiStateFromServer() {
    const now = Date.now();
    if (evaluasiSyncInFlight || now < evaluasiNextAllowedAt) return false;

    const examId = String(appState.evaluasiSelectedExamId || appState.activeEvaluationExamId || '').trim();
    if (!examId) return false;

    evaluasiSyncInFlight = true;
    try {
        // EVALUATION_LIGHTWEIGHT_SUMMARY_V2:
        // Evaluasi only needs exam-scoped status/progress/aggregate grades. Raw answers
        // and question packets remain on-demand through /api/exam/review.
        const res = await fetch(`/api/exams/${encodeURIComponent(examId)}/monitor`, { cache: 'no-store' });
        const data = await res.json().catch(() => null);

        if (!res.ok || !data || !data.success || !Array.isArray(data.students)) {
            if (res.status === 429 || res.status === 503) {
                scheduleEvaluasiRetry(res);
            } else {
                evaluasiNextAllowedAt = Date.now() + EVALUASI_POLL_MS;
            }
            return false;
        }

        evaluasiSyncBackoffMs = 0;
        evaluasiNextAllowedAt = 0;

        const studentsById = {};
        const activeSessions = appState.activeExamSessions || {};
        const completed = appState.completedExams || {};
        const forceFinished = appState.forceFinishedExams || {};
        const grades = appState.studentExamGrades || {};

        data.students.forEach(row => {
            if (!row || row.studentId === undefined || row.studentId === null) return;
            const studentId = String(row.studentId);
            const publicKey = studentId + '_' + examId;
            studentsById[studentId] = row;

            if (row.status === 'in_progress') {
                activeSessions[publicKey] = {
                    status: 'active',
                    answeredCount: Number(row.answeredCount || 0),
                    totalQuestions: Number(row.totalQuestions || 0),
                    timeLeft: row.remainingTime
                };
            } else {
                delete activeSessions[publicKey];
            }

            if (row.status === 'completed' || row.status === 'force_finished') {
                completed[publicKey] = row.status === 'force_finished' ? 'force_finish' : true;
            } else {
                delete completed[publicKey];
            }

            if (row.status === 'force_finished' || row.forceFinished) {
                forceFinished[publicKey] = true;
            } else {
                delete forceFinished[publicKey];
            }

            if (row.grade && typeof row.grade === 'object') {
                grades[publicKey] = row.grade;
            }
        });

        appState.evaluasiMonitorSummary = {
            examId,
            fetchedAt: Date.now(),
            totalStudents: Number(data.totalStudents || data.students.length),
            activeCount: Number(data.activeCount || 0),
            completedCount: Number(data.completedCount || 0),
            studentsById
        };
        appState.activeExamSessions = activeSessions;
        appState.completedExams = completed;
        appState.forceFinishedExams = forceFinished;
        appState.studentExamGrades = grades;

        // Persist only compact aggregate state. Do not rewrite raw answers/questions here.
        safeSetStorage('madrasah_active_exam_sessions', activeSessions);
        safeSetStorage('madrasah_completed_exams', completed);
        safeSetStorage('madrasah_force_finished_exams', forceFinished);
        safeSetStorage('madrasah_student_exam_grades', grades);
        return true;
    } catch (e) {
        scheduleEvaluasiRetry();
        console.warn('Evaluasi summary sync gagal:', e);
        return false;
    } finally {
        evaluasiSyncInFlight = false;
    }
}

function stopEvaluasiPolling() {
    if (window.__evaluasiPollInterval) {
        clearInterval(window.__evaluasiPollInterval);
        window.__evaluasiPollInterval = null;
    }
}

function startEvaluasiPolling() {
    if (window.__evaluasiPollInterval) return;
    // Realtime exam events are the primary update path. This full tenant snapshot is
    // deliberately a slower fallback so an open Evaluasi tab cannot create a request storm.
    window.__evaluasiPollInterval = setInterval(async () => {
        if (document.visibilityState !== 'visible') return;
        if (appState.lastAssessmentSubTab !== 'evaluasi') {
            stopEvaluasiPolling();
            return;
        }
        try {
            const isModalOpen = document.querySelector('.modal-open, #koreksi-modal, #modal-container:not(.hidden)');
            const isInputActive = document.activeElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName);
            if (isModalOpen || isInputActive) return;
            const hasChanges = await syncEvaluasiStateFromServer();
            if (hasChanges) {
                const containerEl = document.getElementById('view-container');
                if (containerEl && appState.lastAssessmentSubTab === 'evaluasi') {
                    // EVALUASI_LIVE_PATCH_V1: tambal baris di tempat supaya
                    // halaman tidak loncat; gambar ulang penuh hanya bila
                    // struktur berubah (ganti ujian/kelas, mode LKPD, tabel
                    // belum ada, atau patch gagal).
                    let patched = false;
                    try {
                        patched = evaluasiPatchLiveRows();
                    } catch (e) {
                        console.warn('Patch Evaluasi gagal, gambar ulang penuh:', e);
                    }
                    if (!patched) {
                        renderAssessmentModule(containerEl, 'evaluasi', appState.evaluasiSelectedExamId);
                    }
                }
            }
        } catch (e) {
            console.warn('Evaluasi polling sync gagal:', e);
        }
    }, EVALUASI_POLL_MS);
}

async function refreshAssessmentStudentsFromServer() {
    try {
        const res = await fetch('/api/students', {
            cache: 'no-store'
        });

        const data = await res.json();

        const list = Array.isArray(data)
            ? data
            : (data.students || data.data || []);

        if (!Array.isArray(list)) return false;

        let freshStudents = list;

        if (typeof sortStudentsByNis === 'function') {
            freshStudents = sortStudentsByNis(list);
        } else if (typeof window.sortStudentsByNis === 'function') {
            freshStudents = window.sortStudentsByNis(list);
        }

        const oldStudents = appState.students || [];

        const oldIds = new Set(
            oldStudents.map(s => String(s.id))
        );

        const changed =
            oldStudents.length !== freshStudents.length ||
            freshStudents.some(s => !oldIds.has(String(s.id)));

        // RAM saja. Jangan wajibkan localStorage.
        appState.students = freshStudents;

        return changed;

    } catch (err) {
        console.warn('Gagal memperbarui roster siswa untuk CBT:', err);
        return false;
    }
}

// EVALUASI_EXAM_FILTER_V1: saringan daftar jadwal ujian di Evaluasi (waktu + pencarian).
function evaluasiExamDateMs(exam) {
    const raw = String((exam && exam.date) || '').trim();
    const parts = raw.includes('-') ? raw.split('-') : (raw.includes('/') ? raw.split('/') : []);
    if (parts.length === 3) {
        let year = 0, month = 0, day = 0;
        if (parts[0].length === 4) { year = Number(parts[0]); month = Number(parts[1]); day = Number(parts[2]); }
        else { day = Number(parts[0]); month = Number(parts[1]); year = Number(parts[2]); }
        if (Number.isInteger(year) && Number.isInteger(month) && Number.isInteger(day) && year >= 2000 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
            return new Date(year, month - 1, day).getTime();
        }
    }
    const created = exam && exam.createdAt ? new Date(exam.createdAt).getTime() : NaN;
    return Number.isFinite(created) ? created : null;
}

// MONITORING_PICKER_V1 — label kelas & tanggal untuk kartu monitoring.
// Kartu sebelumnya membaca ex.className yang tidak pernah diisi (jadwal
// hanya menyimpan ex.classes = array id kelas) sehingga selalu tampil
// "Semua Kelas". Label kini diturunkan dari ex.classes.
function monitoringExamClassLabel(ex) {
    if (ex && ex.className) return ex.className;
    const arr = (ex && Array.isArray(ex.classes)) ? ex.classes : [];
    if (!arr.length) return 'Semua Kelas';
    const low = arr.map(c => String(c).toLowerCase().trim());
    if (low.includes('all') || low.includes('semua kelas')) return 'Semua Kelas';
    const names = arr.map(id => {
        const cls = (appState.classes || []).find(c => String(c.id) === String(id));
        return cls ? cls.name : String(id);
    });
    if (names.length <= 2) return names.join(', ');
    return names.slice(0, 2).join(', ') + ' +' + (names.length - 2) + ' kelas';
}

function monitoringLkpdClassLabel(lk) {
    if (lk && lk.className) return lk.className;
    const cid = String(lk && lk.classId ? lk.classId : '').trim().toLowerCase();
    if (!cid || cid === 'all' || cid === 'semua kelas') return 'Semua Kelas';
    const cls = (appState.classes || []).find(c => String(c.id).toLowerCase() === cid);
    return cls ? cls.name : 'Semua Kelas';
}

// Hari (tengah malam lokal) dari ex.date saja — tanpa fallback createdAt,
// supaya jadwal tanpa tanggal tetap masuk kolom utama (tidak hilang).
function monitoringExamDayMs(ex) {
    const raw = String(ex && ex.date ? ex.date : '').trim();
    let m = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3]).getTime();
    m = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) return new Date(+m[3], +m[2] - 1, +m[1]).getTime();
    return null;
}

function monitoringExamDateLabel(ex) {
    const ms = monitoringExamDayMs(ex);
    const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    let datePart = 'Tanpa tanggal';
    if (ms !== null) {
        const d = new Date(ms);
        datePart = days[d.getDay()] + ', ' + d.getDate() + ' ' + months[d.getMonth()] + ' ' + d.getFullYear();
    }
    const timePart = (ex && ex.startTime) ? ' • ' + ex.startTime + (ex.endTime ? '–' + ex.endTime : '') : '';
    return datePart + timePart;
}

function evaluasiExamMatchesDateFilter(exam, filter, nowMs) {
    if (!filter || filter === 'all') return true;
    const ms = evaluasiExamDateMs(exam);
    if (ms === null) return true; // tanpa tanggal: selalu tampil
    const now = new Date(nowMs || Date.now());
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    if (filter === 'today') return ms >= startOfToday && ms < startOfToday + 86400000;
    if (filter === '7d') return ms >= startOfToday - 6 * 86400000;
    if (filter === '30d') return ms >= startOfToday - 29 * 86400000;
    if (filter === 'semester') {
        const semStart = now.getMonth() >= 6
            ? new Date(now.getFullYear(), 6, 1).getTime()
            : new Date(now.getFullYear(), 0, 1).getTime();
        return ms >= semStart;
    }
    return true;
}

// EVALUASI_CLASS_EXAM_FILTER_V1: jadwal ujian hanya untuk kelas yang dipilih.
// exam.classes berisi ID kelas dan/atau NAMA kelas, atau ['ALL'] / 'Semua
// Kelas' (= semua kelas). Cocokkan tanpa peka huruf besar-kecil terhadap ID
// dan nama kelas yang dipilih (sama longgarnya dengan filter klien di daftar
// ujian siswa); tanpa kelas dipilih, semua jadwal tampil.
// EVALUASI_CLASS_STRICT_V1: jadwal yang classes-nya kosong/tidak ada TIDAK
// cocok bila kelas dipilih (bukan "semua kelas") — supaya jadwal yang
// kelasnya tidak tercatat tidak muncul di kelas mana pun.
function evaluasiExamMatchesClass(exam, classId) {
    if (!classId) return true;
    const classes = Array.isArray(exam) ? exam : (exam && exam.classes);
    // EVALUASI_CLASS_STRICT_V1: bila kelas dipilih, jadwal yang tidak
    // punya kelas tercatat TIDAK cocok — hanya jadwal yang kelasnya cocok
    // eksplisit (ID/nama) atau 'Semua Kelas' yang tampil. Sebelumnya jadwal
    // tanpa kelas dianggap untuk semua kelas, sehingga muncul di kelas mana
    // pun (mis. jadwal kelas lain yang kelasnya hanya tertulis di judul).
    if (!classes || classes.length === 0) return false;
    const cls = (appState.classes || []).find(c => String(c.id) === String(classId));
    const targets = [String(classId)];
    if (cls && cls.name) targets.push(String(cls.name));
    const norm = (s) => String(s || '').trim().toLowerCase();
    return classes.some(t => {
        const nt = norm(t);
        if (nt === 'all' || nt === 'semua kelas') return true;
        return targets.some(x => norm(x) === nt);
    });
}

function getEvaluasiFilteredExams(exams) {
    const filter = appState.evaluasiExamDateFilter || '30d';
    const search = String(appState.evaluasiExamSearch || '').trim().toLowerCase();
    const selectedId = String(appState.evaluasiSelectedExamId || '');
    const selectedClassId = String(appState.evaluasiSelectedClassId || '');
    return (exams || []).filter(e => {
        if (!e || e.recordType === 'EVENT') return false;
        if (selectedId && String(e.id) === selectedId) return true; // pilihan aktif tidak boleh hilang
        if (!evaluasiExamMatchesClass(e, selectedClassId)) return false;
        if (!evaluasiExamMatchesDateFilter(e, filter)) return false;
        if (search && !((e.title || '') + ' ' + (e.subject || '')).toLowerCase().includes(search)) return false;
        return true;
    });
}

// Saring ulang dropdown jadwal tanpa menggambar ulang halaman (fokus ketik aman).
function applyEvaluasiExamFilter() {
    const sel = document.getElementById('eval-exam-select');
    if (!sel) return;
    if (!window._evaluasiExamOptions || window._evaluasiExamOptionsFor !== sel) {
        window._evaluasiExamOptionsFor = sel;
        window._evaluasiExamOptions = Array.from(sel.options)
            .filter(o => o.value)
            .map(o => ({
                value: o.value,
                text: o.textContent,
                date: o.getAttribute('data-date') || '',
                search: o.getAttribute('data-search') || '',
                classes: (o.getAttribute('data-classes') || '').split('|').filter(Boolean),
                selected: o.selected
            }));
    }
    const filter = appState.evaluasiExamDateFilter || '30d';
    const search = String(appState.evaluasiExamSearch || '').trim().toLowerCase();
    const selectedId = String(appState.evaluasiSelectedExamId || '');
    const selectedClassId = String(appState.evaluasiSelectedClassId || '');
    const filtered = window._evaluasiExamOptions.filter(o => {
        if (selectedId && String(o.value) === selectedId) return true;
        if (!evaluasiExamMatchesClass(o.classes, selectedClassId)) return false;
        if (!evaluasiExamMatchesDateFilter({ date: o.date }, filter)) return false;
        if (search && !o.search.includes(search)) return false;
        return true;
    });
    const escA = typeof window.escapeHtmlAttr === 'function' ? window.escapeHtmlAttr : (s) => String(s);
    const escH = typeof window.escapeHtml === 'function' ? window.escapeHtml : (s) => String(s);
    sel.innerHTML = '<option value="">-- Pilih Jadwal Ujian --</option>' + filtered.map(o =>
        `<option value="${escA(o.value)}" data-date="${escA(o.date)}" data-search="${escA(o.search)}" data-classes="${escA(o.classes.join('|'))}" ${String(o.value) === selectedId ? 'selected' : ''}>${escH(o.text)}</option>`
    ).join('');
}
window.applyEvaluasiExamFilter = applyEvaluasiExamFilter;

// EVALUASI_LIVE_PATCH_V1: hitung ringkasan status kelas dari sumber yang
// sama dengan gambar ulang penuh (ringkasan server bila ada, bila tidak
// peta lokal) — dipakai gambar ulang dan tambal per baris.
// EVAL_SCORE_COLUMNS_V1: kolom nilai menyesuaikan isi jadwal — ujian PG
// saja hanya menampilkan Nilai PG, ujian esai saja hanya Nilai Esai,
// campuran menampilkan keduanya. Bila soal tidak bisa dibaca dari bank
// (bank belum termuat), tampilkan keduanya seperti dulu (aman).
function evaluasiScoreColumns(ex) {
    const qs = getExamQuestions(ex);
    const hasPg = qs.some(q => q.type !== 'esay' && q.type !== 'essay');
    const hasEssay = qs.some(q => q.type === 'esay' || q.type === 'essay');
    const showPg = hasPg || !hasEssay;
    const showEssay = hasEssay || !hasPg;
    const weightPg = ex && ex.weightPg !== undefined ? ex.weightPg : 50;
    const weightEssay = ex && ex.weightEssay !== undefined ? ex.weightEssay : 50;
    return {
        showPg,
        showEssay,
        // PG saja: nilai akhir = nilai PG (kasus khusus di penghitung nilai),
        // jadi bobot efektif PG 100%. Esai saja: tidak ada normalisasi di
        // penghitung nilai, jadi bobot esai tetap ikut yang diisi di jadwal.
        weightPg: (showPg && !showEssay) ? 100 : weightPg,
        weightEssay,
    };
}

function evaluasiSummaryCounts(ctx) {
    const { clsStudents, evaluasiSummaryStudents, examId, forceFinishedMap, completedMap, activeSessions, storedAnswers } = ctx;
    let countWorking = 0;
    let countSelesai = 0;
    let countForceFinish = 0;
    let countBelumMulai = 0;
    clsStudents.forEach(st => {
                            const summaryRow = evaluasiSummaryStudents[String(st.id)] || null;
                            if (summaryRow) {
                                if (summaryRow.status === 'force_finished' || summaryRow.forceFinished) countForceFinish++;
                                else if (summaryRow.status === 'completed') countSelesai++;
                                else if (summaryRow.status === 'in_progress' || (summaryRow.status === 'blocked' && summaryRow.started)) countWorking++;
                                else countBelumMulai++;
                                return;
                            }

                            // Legacy/offline fallback when no lightweight summary has been fetched yet.
                            const k1 = st.id + '_' + examId;
                            const k2 = String(st.id) + '_' + String(examId);
                            const isFF = Boolean(forceFinishedMap[k1] || forceFinishedMap[k2] || completedMap[k1] === 'force_finish' || completedMap[k2] === 'force_finish');
                            const isComp = Boolean(completedMap[k1] || completedMap[k2]) || isFF;
                            const sess = activeSessions[k1] || activeSessions[k2];
                            const ans = storedAnswers[k1] || storedAnswers[k2] || (sess && sess.answers);
                            const isWork = !isComp && Boolean((sess && (sess.status === 'active' || (sess.timeLeft !== undefined && sess.timeLeft > 0) || (sess.answeredCount && sess.answeredCount > 0))) || (ans && Object.keys(ans).length > 0));

                            if (isFF) countForceFinish++;
                            else if (isComp) countSelesai++;
                            else if (isWork) countWorking++;
                            else countBelumMulai++;
    });
    return { working: countWorking, selesai: countSelesai, force: countForceFinish, belum: countBelumMulai };
}

// EVALUASI_LIVE_PATCH_V1: bangun <tr> tabel Evaluasi dari konteks yang
// sama dengan gambar ulang penuh — dipakai gambar ulang dan tambal per
// baris, supaya keduanya tidak pernah berbeda tampilan.
function evaluasiStudentTableRowsHTML(ctx) {
    const { clsStudents, examId, ex, hasEssay, evaluasiSummaryStudents, grades, forceFinishedMap, completedMap, activeSessions, storedAnswers } = ctx;
    const evalCols = evaluasiScoreColumns(ex);
    return clsStudents.map((st, idx) => {
                                                const key1 = st.id + '_' + examId;
                                                const key2 = String(st.id) + '_' + String(examId);
                                                const summaryRow = evaluasiSummaryStudents[String(st.id)] || null;

                                                let gradeObj = (summaryRow && summaryRow.grade) ||
                                                    (grades && (grades[key1] || grades[key2])) ||
                                                    (appState.studentExamGrades && (appState.studentExamGrades[key1] || appState.studentExamGrades[key2]));

                                                const isForceFinished = summaryRow
                                                    ? Boolean(summaryRow.status === 'force_finished' || summaryRow.forceFinished)
                                                    : Boolean(
                                                        forceFinishedMap[key1] ||
                                                        forceFinishedMap[key2] ||
                                                        completedMap[key1] === 'force_finish' ||
                                                        completedMap[key2] === 'force_finish' ||
                                                        (gradeObj && gradeObj.submissionType === 'force_finish')
                                                    );

                                                const isCompleted = summaryRow
                                                    ? Boolean(summaryRow.status === 'completed' || summaryRow.status === 'force_finished')
                                                    : (Boolean(completedMap[key1] || completedMap[key2]) || isForceFinished);

                                                const currentSession = summaryRow
                                                    ? (summaryRow.status === 'in_progress' ? {
                                                        status: 'active',
                                                        answeredCount: Number(summaryRow.answeredCount || 0),
                                                        totalQuestions: Number(summaryRow.totalQuestions || 0),
                                                        timeLeft: summaryRow.remainingTime
                                                    } : null)
                                                    : (activeSessions[key1] || activeSessions[key2] || null);

                                                // Raw answers/questions are intentionally bypassed when lightweight summary exists.
                                                // Preview/Koreksi fetch the authoritative attempt on demand via /api/exam/review.
                                                const studentAnswers = summaryRow
                                                    ? null
                                                    : ((storedAnswers && (storedAnswers[key1] || storedAnswers[key2])) ||
                                                        (currentSession && currentSession.answers) ||
                                                        null);

                                                const stQuestions = summaryRow ? [] : getExamQuestions(ex, st.id);
                                                const pgQuestions = stQuestions.filter(q => q.type !== 'esay' && q.type !== 'essay');
                                                const essayQuestions = stQuestions.filter(q => q.type === 'esay' || q.type === 'essay');

                                                let answeredPGCount = summaryRow ? Number(summaryRow.answeredPGCount || 0) : 0;
                                                let correctPGCount = summaryRow
                                                    ? Number(summaryRow.correctPGCount ?? gradeObj?.correctPGCount ?? 0)
                                                    : 0;
                                                if (!summaryRow) {
                                                    pgQuestions.forEach(q => {
                                                        const userAns = studentAnswers ? (studentAnswers[q.id] !== undefined ? studentAnswers[q.id] : studentAnswers[String(q.id)]) : undefined;
                                                        if (userAns !== undefined && userAns !== null && String(userAns).trim() !== '') {
                                                            answeredPGCount++;
                                                            if (isCorrectAnswer(q, userAns)) correctPGCount++;
                                                        }
                                                    });
                                                }

                                                let answeredEssayCount = summaryRow ? Number(summaryRow.answeredEssayCount || 0) : 0;
                                                if (!summaryRow) {
                                                    essayQuestions.forEach(q => {
                                                        const userAns = studentAnswers ? (studentAnswers[q.id] !== undefined ? studentAnswers[q.id] : studentAnswers[String(q.id)]) : undefined;
                                                        if (userAns !== undefined && userAns !== null && String(userAns).trim() !== '') answeredEssayCount++;
                                                    });
                                                }

                                                const storedAnsweredCount = summaryRow
                                                    ? Number(summaryRow.answeredCount || 0)
                                                    : (studentAnswers
                                                        ? Object.values(studentAnswers).filter(value => value !== undefined && value !== null && String(value).trim() !== '').length
                                                        : 0);
                                                const gradeTotalQuestions = gradeObj
                                                    ? (Number(gradeObj.totalPGCount || 0) + Number(gradeObj.totalEssayCount || 0))
                                                    : 0;

                                                const totalAnsweredCount = summaryRow
                                                    ? Number(summaryRow.answeredCount || 0)
                                                    : ((isCompleted && storedAnsweredCount > 0)
                                                        ? storedAnsweredCount
                                                        : ((currentSession && currentSession.answeredCount !== undefined && currentSession.answeredCount > 0)
                                                            ? currentSession.answeredCount
                                                            : Math.max(storedAnsweredCount, answeredPGCount + answeredEssayCount)));

                                                const totalQuestionsCount = summaryRow
                                                    ? Number(summaryRow.totalQuestions || gradeTotalQuestions || 0)
                                                    : ((currentSession && currentSession.totalQuestions)
                                                        ? currentSession.totalQuestions
                                                        : (stQuestions.length || gradeTotalQuestions || storedAnsweredCount));

                                                const isCurrentlyWorking = summaryRow
                                                    ? Boolean(summaryRow.status === 'in_progress' || (summaryRow.status === 'blocked' && summaryRow.started))
                                                    : (!isCompleted && Boolean(
                                                        (currentSession && (currentSession.status === 'active' || (currentSession.timeLeft !== undefined && currentSession.timeLeft > 0) || (currentSession.answeredCount && currentSession.answeredCount > 0))) ||
                                                        totalAnsweredCount > 0 ||
                                                        (studentAnswers && Object.keys(studentAnswers).length > 0)
                                                    ));

                                                const hasPgScore = Boolean(gradeObj && gradeObj.pgScore !== null && gradeObj.pgScore !== undefined);

                                                // Legacy/offline fallback may still derive missing grades locally.
                                                if (!summaryRow && isCompleted && studentAnswers && !hasPgScore) {
                                                    const pgScore = pgQuestions.length > 0 ? Math.round((correctPGCount / pgQuestions.length) * 100) : 100;
                                                    const isGraded = essayQuestions.length === 0;
                                                    const finalScore = isGraded ? pgScore : null;

                                                    gradeObj = {
                                                        pgScore,
                                                        essayScore: 0,
                                                        finalScore,
                                                        isGraded,
                                                        correctPGCount,
                                                        totalPGCount: pgQuestions.length,
                                                        totalEssayCount: essayQuestions.length,
                                                        essayGrades: {},
                                                        submissionType: isForceFinished ? 'force_finish' : 'normal'
                                                    };

                                                    if (!appState.studentExamGrades) appState.studentExamGrades = {};
                                                    appState.studentExamGrades[key1] = gradeObj;
                                                    appState.studentExamGrades[key2] = gradeObj;
                                                    if (grades) {
                                                        grades[key1] = gradeObj;
                                                        grades[key2] = gradeObj;
                                                    }
                                                    safeSetStorage('madrasah_student_exam_grades', appState.studentExamGrades);
                                                } else if (!summaryRow && isCompleted && gradeObj && !hasEssay && (gradeObj.finalScore === null || gradeObj.finalScore === undefined)) {
                                                    gradeObj.finalScore = gradeObj.pgScore;
                                                    gradeObj.isGraded = true;
                                                    if (!appState.studentExamGrades) appState.studentExamGrades = {};
                                                    appState.studentExamGrades[key1] = gradeObj;
                                                    appState.studentExamGrades[key2] = gradeObj;
                                                    if (grades) {
                                                        grades[key1] = gradeObj;
                                                        grades[key2] = gradeObj;
                                                    }
                                                    safeSetStorage('madrasah_student_exam_grades', appState.studentExamGrades);
                                                }

                                                const pgQuestionCount = summaryRow
                                                    ? Number(summaryRow.totalPGCount ?? gradeObj?.totalPGCount ?? 0)
                                                    : pgQuestions.length;
                                                const essayQuestionCount = summaryRow
                                                    ? Number(summaryRow.totalEssayCount ?? gradeObj?.totalEssayCount ?? 0)
                                                    : essayQuestions.length;
                                                const pctAccuracy = pgQuestionCount > 0 ? Math.round((correctPGCount / pgQuestionCount) * 100) : 0;
                                                const pctProgressTotal = totalQuestionsCount > 0 ? Math.round((totalAnsweredCount / totalQuestionsCount) * 100) : 0;

                                                let statusBadgeHTML = '';
                                                if (isForceFinished) {
                                                    statusBadgeHTML = `
                                                        <div class="flex flex-col items-center justify-center">
                                                            <span class="text-amber-800 font-bold bg-amber-100 px-2.5 py-1 rounded-xl border border-amber-300 text-[10px] flex items-center justify-center gap-1.5 shadow-xs whitespace-nowrap">
                                                                <i class="fa-solid fa-flag-checkered text-[9px] text-amber-700"></i>
                                                                <span>Force Finish</span>
                                                            </span>
                                                            <span class="text-[9px] text-amber-700/80 font-medium mt-0.5">Oleh Admin</span>
                                                        </div>
                                                    `;
                                                } else if (isCompleted) {
                                                    statusBadgeHTML = `
                                                        <div class="flex flex-col items-center justify-center">
                                                            <span class="text-emerald-700 font-bold bg-emerald-50 px-2.5 py-1 rounded-xl border border-emerald-200/80 text-[10px] flex items-center justify-center gap-1.5 shadow-xs whitespace-nowrap">
                                                                <i class="fa-solid fa-circle-check text-[9px] text-emerald-600"></i>
                                                                <span>Selesai</span>
                                                            </span>
                                                            <span class="text-[9px] text-emerald-600/80 font-medium mt-0.5">${totalAnsweredCount}/${totalQuestionsCount} Soal Terjawab</span>
                                                        </div>
                                                    `;
                                                } else if (isCurrentlyWorking) {
                                                    statusBadgeHTML = `
                                                        <div class="flex flex-col items-center justify-center">
                                                            <span class="text-blue-700 font-bold bg-blue-50 px-2.5 py-1 rounded-xl border border-blue-200/80 text-[10px] flex items-center justify-center gap-1.5 shadow-xs whitespace-nowrap animate-pulse">
                                                                <i class="fa-solid fa-spinner animate-spin text-[9px] text-blue-600"></i>
                                                                <span>Sedang Mengerjakan</span>
                                                            </span>
                                                            <span class="text-[9px] text-blue-600 font-semibold mt-0.5">
                                                                ${totalAnsweredCount}/${totalQuestionsCount} Soal (${pctProgressTotal}%)
                                                            </span>
                                                        </div>
                                                    `;
                                                } else {
                                                    statusBadgeHTML = `
                                                        <span class="text-slate-400 font-medium bg-slate-50 px-2.5 py-1 rounded-xl border border-slate-200/60 text-[10px] flex items-center justify-center gap-1.5 whitespace-nowrap">
                                                            <i class="fa-solid fa-clock text-[9px] text-slate-400"></i>
                                                            <span>Belum Mulai</span>
                                                        </span>
                                                    `;
                                                }

                                                let pgScoreDisplay = '-';
                                                if (isCompleted) {
                                                    const score = (gradeObj && gradeObj.pgScore !== undefined) ? gradeObj.pgScore : (pgQuestionCount > 0 ? Math.round((correctPGCount / pgQuestionCount) * 100) : 100);
                                                    pgScoreDisplay = `
                                                        <div class="flex flex-col items-center justify-center">
                                                            <span class="font-extrabold text-slate-800 text-xs">${score}%</span>
                                                            <span class="text-[9px] text-slate-400 mt-0.5">${gradeObj?.correctPGCount !== undefined ? gradeObj.correctPGCount : correctPGCount}/${gradeObj?.totalPGCount !== undefined ? gradeObj.totalPGCount : pgQuestionCount} Benar</span>
                                                        </div>
                                                    `;
                                                } else if (isCurrentlyWorking) {
                                                    pgScoreDisplay = `
                                                        <div class="flex flex-col items-center justify-center">
                                                            <span class="font-extrabold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-lg border border-blue-200/80 text-xs shadow-xs">
                                                                ${pctAccuracy}%
                                                            </span>
                                                            <span class="text-[9px] text-slate-500 font-semibold mt-0.5 whitespace-nowrap">
                                                                ${correctPGCount}/${pgQuestionCount} benar (${answeredPGCount} terjawab)
                                                            </span>
                                                        </div>
                                                    `;
                                                } else {
                                                    pgScoreDisplay = `<span class="text-slate-400 italic font-medium text-xs">-</span>`;
                                                }

                                                let essayScoreDisplay = '-';
                                                if (!hasEssay) {
                                                    essayScoreDisplay = `<span class="text-slate-400 italic text-[10px]">Tanpa Esai</span>`;
                                                } else if (isCompleted) {
                                                    if (gradeObj && gradeObj.isGraded) {
                                                        essayScoreDisplay = `
                                                            <div class="flex flex-col items-center justify-center">
                                                                <span class="font-extrabold text-slate-800 text-xs">${gradeObj.essayScore}%</span>
                                                                <span class="text-[9px] text-emerald-600 font-medium mt-0.5">Sudah Koreksi</span>
                                                            </div>
                                                        `;
                                                    } else if (gradeObj && gradeObj.pgScore !== undefined) {
                                                        essayScoreDisplay = '<span class="text-rose-600 font-bold bg-rose-50 px-2.5 py-0.5 rounded-full border border-rose-200 text-[10px]">Belum Koreksi</span>';
                                                    } else {
                                                        essayScoreDisplay = `<span class="text-slate-400 italic font-medium text-xs">-</span>`;
                                                    }
                                                } else if (isCurrentlyWorking) {
                                                    essayScoreDisplay = `
                                                        <div class="flex flex-col items-center justify-center">
                                                            <span class="text-amber-700 bg-amber-50 px-2 py-0.5 rounded-lg border border-amber-200/80 text-[10px] font-semibold">
                                                                ${answeredEssayCount}/${essayQuestionCount} Terjawab
                                                            </span>
                                                            <span class="text-[9px] text-slate-400 mt-0.5">Sedang Berjalan</span>
                                                        </div>
                                                    `;
                                                } else {
                                                    essayScoreDisplay = `<span class="text-slate-400 italic font-medium text-xs">-</span>`;
                                                }

                                                let finalScoreDisplay = '<span class="text-slate-400 italic font-medium">-</span>';
                                                if (isCompleted) {
                                                    const fScore = (gradeObj && gradeObj.finalScore !== null && gradeObj.finalScore !== undefined) ? gradeObj.finalScore : ((gradeObj && gradeObj.pgScore !== undefined) ? gradeObj.pgScore : null);
                                                    if (fScore !== null && fScore !== undefined) {
                                                        finalScoreDisplay = `
                                                            <div class="flex flex-col items-center justify-center">
                                                                <span class="w-9 h-9 rounded-full ${isForceFinished ? 'bg-amber-600' : 'bg-emerald-600'} text-white font-black text-xs flex items-center justify-center shadow-xs mx-auto">
                                                                    ${fScore}
                                                                </span>
                                                                <span class="text-[9px] ${isForceFinished ? 'text-amber-700' : 'text-emerald-700'} font-bold mt-0.5">
                                                                    ${isForceFinished ? 'Force Finish' : 'Final'}
                                                                </span>
                                                            </div>
                                                        `;
                                                    } else {
                                                        finalScoreDisplay = `
                                                            <div class="flex flex-col items-center justify-center">
                                                                <span class="text-amber-700 font-semibold bg-amber-50 px-2 py-1 rounded-xl text-[10px] border border-amber-200/80 inline-block whitespace-nowrap">
                                                                    Pending Koreksi
                                                                </span>
                                                            </div>
                                                        `;
                                                    }
                                                } else if (isCurrentlyWorking) {
                                                    finalScoreDisplay = `
                                                        <div class="flex flex-col items-center justify-center">
                                                            <span class="w-9 h-9 rounded-full bg-blue-600 text-white font-black text-xs flex items-center justify-center shadow-xs mx-auto">
                                                                ${pctAccuracy}
                                                            </span>
                                                            <span class="text-[9px] font-bold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200/80 mt-1 inline-block whitespace-nowrap">
                                                                Nilai Sementara
                                                            </span>
                                                        </div>
                                                    `;
                                                } else {
                                                    finalScoreDisplay = `<span class="text-slate-400 italic font-medium">-</span>`;
                                                }

                                                let actionButtonsHTML = '';
                                                if (isCompleted) {
                                                    let koreksiBtn = '';
                                                    if (hasEssay) {
                                                        if (gradeObj && gradeObj.isGraded) {
                                                            koreksiBtn = `
                                                                <button type="button" onclick="openKoreksiModal('${st.id}')" class="w-28 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-[10px] flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer">
                                                                    <i class="fa-solid fa-circle-check text-xs"></i><span>Koreksi Ulang</span>
                                                                </button>
                                                            `;
                                                        } else {
                                                            const escapedName = String(st.name || '').replace(/'/g, "\\'");
                                                            koreksiBtn = `
                                                                <button type="button" onclick="clickKoreksiBelum('${st.id}', '${escapedName}')" class="w-28 px-2.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl text-[10px] flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer">
                                                                    <i class="fa-solid fa-pen-to-square text-xs"></i><span>Koreksi</span>
                                                                </button>
                                                            `;
                                                        }
                                                    }
                                                    actionButtonsHTML = `
                                                        <div class="flex flex-col gap-1.5 items-center justify-center">
                                                            ${koreksiBtn}
                                                            <button type="button" onclick="resetStudentExam('${st.id}')" class="w-28 px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-[10px] flex items-center justify-center gap-1.5 transition cursor-pointer border border-slate-200">
                                                                <i class="fa-solid fa-rotate-left text-xs text-slate-500"></i><span>Ulang Ujian</span>
                                                            </button>
                                                            <button type="button" onclick="reopenStudentExam('${st.id}')" class="w-28 px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-700 font-bold rounded-xl text-[10px] flex items-center justify-center gap-1.5 transition cursor-pointer border border-amber-200" title="Buka kembali ujian dengan tambahan waktu, jawaban tersimpan tetap ada">
                                                                <i class="fa-solid fa-clock-rotate-left text-xs"></i><span>Buka Kembali</span>
                                                            </button>
                                                        </div>
                                                    `;
                                                } else if (isCurrentlyWorking) {
                                                    actionButtonsHTML = `
                                                        <div class="flex flex-col gap-1.5 items-center justify-center">
                                                            <button type="button" onclick="confirmAdminForceSubmitExam('${st.id}', '${examId}')" class="w-28 px-2.5 py-1.5 bg-amber-500 hover:bg-amber-600 text-white font-bold rounded-xl text-[10px] flex items-center justify-center gap-1 shadow-sm transition cursor-pointer" title="Selesaikan ujian secara paksa dengan jawaban asli siswa saat ini">
                                                                <i class="fa-solid fa-flag-checkered text-[9px]"></i><span>Force Finish</span>
                                                            </button>
                                                            <button type="button" onclick="resetStudentExam('${st.id}')" class="w-28 px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-[10px] flex items-center justify-center gap-1.5 transition cursor-pointer border border-slate-200">
                                                                <i class="fa-solid fa-rotate-left text-xs text-slate-500"></i><span>Reset Status</span>
                                                            </button>
                                                        </div>
                                                    `;
                                                } else {
                                                    actionButtonsHTML = `
                                                        <div class="flex flex-col gap-1.5 items-center justify-center">
                                                            <span class="text-slate-400 italic text-[10px] mb-0.5">Belum Ujian</span>
                                                            <button type="button" onclick="resetStudentExam('${st.id}')" class="w-28 px-2 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold rounded-xl text-[10px] flex items-center justify-center gap-1 transition cursor-pointer border border-slate-200">
                                                                <i class="fa-solid fa-rotate-left"></i><span>Reset Status</span>
                                                            </button>
                                                        </div>
                                                    `;
                                                }

                                                return `
                                                    <tr class="hover:bg-slate-50/60 transition" data-evaluasi-student-id="${st.id}">
                                                        <td class="px-3 py-4 text-center">
                                                            <input type="checkbox" class="evaluasi-student-checkbox w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer" data-student-id="${st.id}" onchange="evaluasiToggleStudent('${st.id}', this.checked)" ${evaluasiGetSelection().has(String(st.id)) ? 'checked' : ''}>
                                                        </td>
                                                        <td class="px-4 py-4 text-center font-bold text-slate-400">${idx + 1}</td>
                                                        <td class="px-4 py-4">
                                                            <div class="flex items-center space-x-2.5">
                                                                <div class="w-8 h-8 rounded-xl bg-slate-100 flex items-center justify-center font-bold text-slate-500 text-xs shrink-0 overflow-hidden">
                                                                    ${st.photo ? `<img src="${window.getPhotoHtmlSrc ? window.getPhotoHtmlSrc(st.photo) : ''}" class="w-full h-full rounded-xl object-cover" referrerPolicy="no-referrer">` : st.name.charAt(0)}
                                                                </div>
                                                                <div>
                                                                    <p class="font-bold text-slate-800 leading-none">${st.name}</p>
                                                                    <p class="text-[10px] text-slate-400 mt-1">${st.nis ? `NIS: ${st.nis}` : 'Siswa Terdaftar'}</p>
                                                                </div>
                                                            </div>
                                                        </td>
                                                        <td class="px-4 py-4 text-center font-mono font-bold text-slate-500">${st.nis || '-'}</td>
                                                        <td class="px-4 py-4 text-center">${statusBadgeHTML}</td>
                                                        ${evalCols.showPg ? `<td class="px-4 py-4 text-center">${pgScoreDisplay}</td>` : ''}
                                                        ${evalCols.showEssay ? `<td class="px-4 py-4 text-center">${essayScoreDisplay}</td>` : ''}
                                                        <td class="px-4 py-4 text-center bg-emerald-50/10 font-bold">${finalScoreDisplay}</td>
                                                        <td class="px-4 py-4 text-center">
                                                            <div class="flex flex-col items-center gap-1.5">
                                                                ${actionButtonsHTML}
                                                                <button type="button" onclick="openPreviewJawabanEvaluasi('${st.id}')" class="w-28 px-2.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold rounded-xl text-[10px] flex items-center justify-center gap-1.5 transition cursor-pointer border border-indigo-200" title="Preview jawaban siswa tanpa mengubah nilai">
                                                                    <i class="fa-solid fa-eye"></i><span>Preview Jawaban</span>
                                                                </button>
                                                            </div>
                                                        </td>
                                                    </tr>
                                                `;

    }).join('');
}

// EVALUASI_LIVE_PATCH_V1: susun ulang konteks tabel dari appState persis
// seperti yang dilakukan gambar ulang penuh (siswa kelas itu, ujian itu,
// ringkasan server bila cocok, peta lokal + localStorage).
function evaluasiBuildLiveCtx() {
    const classId = String(appState.evaluasiSelectedClassId || '');
    const examId = String(appState.evaluasiSelectedExamId || '');
    if (!classId || !examId) return null;
    const ex = (appState.exams || []).find(e => String(e.id) === String(examId));
    if (!ex) return null;
    const clsStudents = (appState.students || []).filter(st => String(st.classId) === String(classId));
    const grades = JSON.parse(localStorage.getItem('madrasah_student_exam_grades')) || {};
    const completedMap = appState.completedExams || JSON.parse(localStorage.getItem('madrasah_completed_exams') || '{}') || {};
    const forceFinishedMap = appState.forceFinishedExams || JSON.parse(localStorage.getItem('madrasah_force_finished_exams') || '{}') || {};
    const activeSessions = appState.activeExamSessions || JSON.parse(localStorage.getItem('madrasah_active_exam_sessions') || '{}') || {};
    const storedAnswers = appState.studentExamAnswers || JSON.parse(localStorage.getItem('madrasah_student_exam_answers') || '{}') || {};
    const evaluasiSummary = appState.evaluasiMonitorSummary &&
        String(appState.evaluasiMonitorSummary.examId) === String(examId)
            ? appState.evaluasiMonitorSummary
            : null;
    const evaluasiSummaryStudents = evaluasiSummary?.studentsById || {};
    const questions = getExamQuestions(ex);
    const hasEssay = questions.some(q => q.type === 'esay' || q.type === 'essay');
    return { clsStudents, examId, ex, hasEssay, evaluasiSummaryStudents, grades, forceFinishedMap, completedMap, activeSessions, storedAnswers };
}

// EVALUASI_LIVE_PATCH_V1: tambal tabel Evaluasi di tempat setelah polling
// — hanya baris yang isinya berubah yang disentuh (innerHTML-nya diganti),
// baris yang sama dibiarkan, baris baru disisipkan, baris hilang dihapus,
// angka ringkasan diperbarui bila berubah. Scroll, fokus, centang, dan
// saringan cari TIDAK disentuh, jadi halaman tidak loncat. Kembalikan true
// bila berhasil ditambal, false bila gambar ulang penuh yang harus jalan
// (tabel belum ada, mode LKPD, ujian/kelas berubah, atau ada galat).
function evaluasiPatchLiveRows() {
    try {
        const table = document.getElementById('evaluasi-student-table');
        if (!table) return false;
        if (appState.evaluasiMode === 'lkpd') return false;
        const examId = String(appState.evaluasiSelectedExamId || '');
        const classId = String(appState.evaluasiSelectedClassId || '');
        if (!examId || !classId) return false;
        if (String(table.getAttribute('data-eval-exam-id') || '') !== examId) return false;
        if (String(table.getAttribute('data-eval-class-id') || '') !== classId) return false;
        const tbody = table.querySelector('tbody');
        if (!tbody) return false;
        const ctx = evaluasiBuildLiveCtx();
        if (!ctx) return false;

        // Angka ringkasan (hanya bila berubah).
        const counts = evaluasiSummaryCounts(ctx);
        const countTargets = { working: counts.working, selesai: counts.selesai, force: counts.force, belum: counts.belum };
        Object.keys(countTargets).forEach(k => {
            const el = document.querySelector('[data-eval-count="' + k + '"]');
            if (el && el.textContent !== String(countTargets[k])) el.textContent = String(countTargets[k]);
        });

        // Baris: bangun HTML baru dari builder yang sama dengan gambar ulang,
        // lalu rekonsiliasi per baris (cocokkan data-evaluasi-student-id).
        const tmp = document.createElement('tbody');
        tmp.innerHTML = evaluasiStudentTableRowsHTML(ctx);
        const newRows = Array.from(tmp.querySelectorAll('tr[data-evaluasi-student-id]'));
        const liveById = new Map();
        Array.from(tbody.querySelectorAll('tr[data-evaluasi-student-id]')).forEach(r => {
            liveById.set(r.getAttribute('data-evaluasi-student-id'), r);
        });
        const seen = new Set();
        for (let i = 0; i < newRows.length; i++) {
            const nr = newRows[i];
            const id = nr.getAttribute('data-evaluasi-student-id');
            seen.add(id);
            let lr = liveById.get(id);
            if (!lr) {
                // Baris baru: sisipkan di posisi yang benar.
                tbody.insertBefore(nr, tbody.children[i] || null);
                continue;
            }
            // Pindah ke posisi yang benar bila urutan berubah.
            const atRightPlace = tbody.children[i] === lr;
            if (!atRightPlace) tbody.insertBefore(lr, tbody.children[i] || null);
            // Sentuh hanya bila isinya berubah.
            if (lr.innerHTML !== nr.innerHTML) lr.innerHTML = nr.innerHTML;
        }
        liveById.forEach((lr, id) => {
            if (!seen.has(id)) lr.remove();
        });

        // Saringan cari tetap berlaku untuk baris baru; centang Pilih Semua
        // ikut diperbarui (keduanya tidak menggerakkan scroll).
        const searchInput = document.getElementById('eval-search-student-input');
        if (searchInput && searchInput.value.trim()) {
            if (typeof filterEvaluasiStudentTable === 'function') filterEvaluasiStudentTable();
        } else if (typeof evaluasiUpdateBulkControls === 'function') {
            evaluasiUpdateBulkControls();
        }
        return true;
    } catch (e) {
        console.warn('Patch Evaluasi gagal, gambar ulang penuh:', e);
        return false;
    }
}

function renderAssessmentModule(container, activeSubTab = 'jadwal', examId = null) {
    // SCROLL_PRESERVE_V1: ingat posisi scroll agar update otomatis tidak melempar tampilan ke atas.
    const _prevSubTab = appState.lastAssessmentSubTab;
    const _prevScrollY = typeof window !== 'undefined' ? (window.scrollY || 0) : 0;
    const _prevContainerScroll = container ? (container.scrollTop || 0) : 0;
    appState.lastAssessmentSubTab = activeSubTab;

    // MONITORING_KEEP_EXAM_V1: render ulang otomatis (sinkron realtime /
    // roster) kadang datang tanpa examId — jangan biarkan jadwal yang sedang
    // dipantau hilang sehingga daftar berubah jadi semua murid. Hanya
    // berlaku bila memang sudah di tab Monitoring dengan jadwal aktif;
    // navigasi masuk (pemilih jadwal, LKPD, tombol Kembali) tidak
    // terpengaruh karena tombol itu mengosongkan activeMonitoringExamId dulu.
    if (activeSubTab === 'monitoring' && !examId && _prevSubTab === 'monitoring' && appState.activeMonitoringExamId) {
        console.warn('Monitoring: render ulang tanpa jadwal, pakai jadwal aktif yang tersimpan:', appState.activeMonitoringExamId);
        examId = appState.activeMonitoringExamId;
    }

    // Selalu ambil roster terbaru dari server untuk Monitoring/Evaluasi.
    // Dibatasi supaya tidak fetch berulang pada setiap render/polling.
    if (
        (activeSubTab === 'monitoring' || activeSubTab === 'evaluasi') &&
        !window.__assessmentRosterSyncInProgress
    ) {
        const now = Date.now();
        const lastSync = Number(window.__assessmentRosterSyncAt || 0);

        // Maksimal sekali tiap 30 detik
        if ((now - lastSync) > 30000) {
            window.__assessmentRosterSyncInProgress = true;
            window.__assessmentRosterSyncAt = now;

            refreshAssessmentStudentsFromServer()
                .then(changed => {
                    if (!changed) return;

                    // Jangan render ulang kalau user sudah pindah tab
                    if (appState.lastAssessmentSubTab !== activeSubTab) return;

                    const viewContainer =
                        document.getElementById('view-container');

                    if (!viewContainer) return;

                    let selectedExamId = examId;

                    if (
                        activeSubTab === 'monitoring' &&
                        !selectedExamId
                    ) {
                        selectedExamId =
                            appState.activeMonitoringExamId || null;
                    }

                    if (
                        activeSubTab === 'evaluasi' &&
                        !selectedExamId
                    ) {
                        selectedExamId =
                            appState.evaluasiSelectedExamId || null;
                    }

                    renderAssessmentModule(
                        viewContainer,
                        activeSubTab,
                        selectedExamId
                    );
                })
                .catch(err => {
                    console.warn(
                        'Sinkron roster CBT gagal:',
                        err
                    );
                })
                .finally(() => {
                    window.__assessmentRosterSyncInProgress = false;
                });
        }
    }

    if (activeSubTab === 'monitoring') {
        appState.activeMonitoringExamId = examId;
        stopEvaluasiPolling();
    } else if (activeSubTab === 'evaluasi') {
        if (examId) appState.evaluasiSelectedExamId = examId;
        appState.activeEvaluationExamId = examId;
        // EVALUASI_NO_AUTO_SELECT_V1: TIDAK ada pilih-otomatis jadwal di
        // sini. Sebelumnya, bila belum ada jadwal terpilih, jadwal PERTAMA
        // di daftar langsung dipilih sendiri (validExams[0]) — akibatnya
        // "Koding Ai" selalu muncul sebelum king memilih apa pun, dan
        // setiap ganti kelas yang mengosongkan jadwal (PR #103) langsung
        // dihidupkan lagi oleh pilih-otomatis ini, lalu dipertahankan di
        // daftar oleh force-keep. Sekarang: belum dipilih = kosong, tabel
        // menampilkan "Pilih Kelas & Jadwal Ujian" sampai king memilih.
        if (appState.evaluasiSelectedExamId && !appState.evaluasiSelectedClassId) {
            const foundEx = (appState.exams || []).find(e => String(e.id) === String(appState.evaluasiSelectedExamId));
            if (foundEx && Array.isArray(foundEx.classes) && foundEx.classes.length > 0 && foundEx.classes[0] !== 'ALL') {
                appState.evaluasiSelectedClassId = foundEx.classes[0];
            } else if (appState.classes && appState.classes.length > 0) {
                appState.evaluasiSelectedClassId = appState.classes[0].id;
            }
        }
        startEvaluasiPolling();

        // Sync immediately when entering Evaluation; the 10s poll remains only as a fallback.
        const evalSyncNow = Date.now();
        const evalLastSync = Number(window.__evaluasiImmediateSyncAt || 0);
        if (!window.__evaluasiImmediateSyncInProgress && (evalSyncNow - evalLastSync) > 1500) {
            window.__evaluasiImmediateSyncInProgress = true;
            window.__evaluasiImmediateSyncAt = evalSyncNow;
            setTimeout(() => {
                syncEvaluasiStateFromServer()
                    .then(synced => {
                        if (!synced || appState.lastAssessmentSubTab !== 'evaluasi') return;
                        const viewContainer = document.getElementById('view-container');
                        if (viewContainer) renderAssessmentModule(viewContainer, 'evaluasi', appState.evaluasiSelectedExamId || null);
                    })
                    .catch(err => console.warn('Sinkron awal Evaluasi gagal:', err))
                    .finally(() => { window.__evaluasiImmediateSyncInProgress = false; });
            }, 0);
        }
    } else {
        stopEvaluasiPolling();
    }

    const currentTab = activeSubTab;
    const isTeacher = appState.role === 'teacher';

    const getTeacherAllowedExamSubjects = () => {
        if (!isTeacher) return null;
        const currentTeacher = appState.currentUser;
        if (!currentTeacher) return [];
        const mapels = Array.isArray(currentTeacher.mapel) 
            ? currentTeacher.mapel 
            : (currentTeacher.mapel ? [currentTeacher.mapel] : []);
        
        if (appState.teachers) {
            const found = appState.teachers.find(t => String(t.id) === String(currentTeacher.id));
            if (found && Array.isArray(found.mapel)) {
                found.mapel.forEach(m => {
                    if (!mapels.includes(m)) mapels.push(m);
                });
            }
        }
        return mapels.map(m => String(m).toLowerCase().trim());
    };

    const allowedMapels = getTeacherAllowedExamSubjects();
    const displayExams = [...(appState.exams || [])]
        .filter(e => {
            if (!allowedMapels) return true;
            return e && e.subject && allowedMapels.includes(String(e.subject).toLowerCase().trim());
        })
        .sort((a, b) => {
            const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
            const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
            if (tA && tB && tA !== tB) return tB - tA;
            return (appState.exams.indexOf(b) - appState.exams.indexOf(a));
        });

    const evaluasiExamOptions = getEvaluasiFilteredExams(displayExams); // EVALUASI_EXAM_FILTER_V1
    const activeExam = displayExams.find(e => e.id === appState.activeMonitoringExamId);
    const activeEvalExam = displayExams.find(e => e.id === appState.activeEvaluationExamId);
    // MONITORING_LIVE_BADGE_V1: badge hanya menghitung sesi yang benar-benar
    // live (heartbeat < 30 detik) — ambang yang sama dipakai endpoint monitor
    // untuk isOnline. Sesi yang tidak pernah finish (tab ditutup, waktu habis,
    // soak test) tidak ikut dihitung, jadi badge 0 saat tidak ada ujian.
    const liveMonitoringCount = Object.values(appState.activeExamSessions || {}).filter(s => s && typeof s === 'object' && (Date.now() - Number(s.lastSeenAt || 0) < 30000)).length;
    // MONITORING_CLEANUP_ORPHAN_V1: tombol Bersihkan Sesi Lama hanya untuk
    // peran yang diizinkan endpoint cleanup-orphan-state.
    const canCleanupOrphanSessions = ['admin', 'bos', 'superadmin'].includes(getAssessmentActorRole());

    const currentTokens = (typeof window.getActiveMadrasahTokenBalance === 'function')
        ? window.getActiveMadrasahTokenBalance()
        : ((appState.currentUser && appState.currentUser.cbtTokenBalance) || 0);

    container.innerHTML = `
        <div class="space-y-6 pb-8">
            ${!isTeacher ? `
                <div class="bg-gradient-to-r from-amber-500 via-amber-600 to-amber-700 rounded-3xl p-5 sm:p-6 text-white shadow-lg shadow-amber-600/15 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                    <div class="flex items-center gap-4">
                        <div class="w-14 h-14 bg-white/20 backdrop-blur-md rounded-2xl flex items-center justify-center text-2xl font-black text-amber-100 shadow-inner">
                            <i class="fa-solid fa-coins"></i>
                        </div>
                        <div>
                            <span class="text-xs uppercase font-extrabold tracking-wider text-amber-200 block">Saldo Token Ujian CBT Madrasah</span>
                            <div class="flex items-baseline gap-2 mt-0.5">
                                <span id="token-balance-display-card" class="text-2xl sm:text-3xl font-black text-white">${currentTokens} Token</span>
                                <span class="text-xs text-amber-100/90 font-medium">tersedia untuk pembuatan jadwal ujian</span>
                            </div>
                        </div>
                    </div>
                    <div class="flex items-center gap-2 w-full sm:w-auto">
                        <button type="button" onclick="if (typeof openTopUpTokenModal === 'function') openTopUpTokenModal();" class="w-full sm:w-auto px-5 py-3 bg-white hover:bg-amber-50 text-amber-900 font-extrabold text-xs rounded-2xl shadow-md transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer">
                            <i class="fa-solid fa-cart-plus text-amber-700"></i> <span>Beli / Top-Up Token</span>
                        </button>
                    </div>
                </div>
            ` : `
                <div class="bg-gradient-to-r from-amber-600 via-amber-700 to-amber-800 rounded-3xl p-5 sm:p-6 text-white shadow-lg shadow-amber-700/15 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                    <div class="flex items-center gap-4">
                        <div class="w-14 h-14 bg-white/20 backdrop-blur-md rounded-2xl flex items-center justify-center text-2xl font-black text-amber-100 shadow-inner">
                            <i class="fa-solid fa-coins"></i>
                        </div>
                        <div>
                            <span class="text-xs uppercase font-extrabold tracking-wider text-amber-200 block">Saldo Token Ujian Guru (${assessmentEscapeHtml((appState.currentUser && appState.currentUser.name) || 'Akun Guru')})</span>
                            <div class="flex items-baseline gap-2 mt-0.5">
                                <span id="token-balance-display-card" class="text-2xl sm:text-3xl font-black text-white">${currentTokens} Token</span>
                                <span class="text-xs text-amber-100/90 font-medium">tersedia untuk live video monitoring ujian</span>
                            </div>
                        </div>
                    </div>
                    <div class="flex items-center gap-2 w-full sm:w-auto">
                        <button type="button" onclick="if (typeof openTopUpTokenModal === 'function') openTopUpTokenModal();" class="w-full sm:w-auto px-5 py-3 bg-white hover:bg-amber-50 text-amber-900 font-extrabold text-xs rounded-2xl shadow-md transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer">
                            <i class="fa-solid fa-cart-plus text-amber-700"></i> <span>Top-Up Token Guru</span>
                        </button>
                    </div>
                </div>
            `}

            <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-3xl shadow-sm border border-slate-100">
                <div><h1 class="text-xl sm:text-2xl font-bold text-slate-800">Asesmen & CBT Madrasah</h1><p class="text-xs text-slate-400">Jadwal Ujian, Live Monitoring, dan Evaluasi Hasil</p></div>
                <div class="flex flex-wrap gap-2 w-full sm:w-auto">
                    <button type="button" onclick="appState.activeMonitoringExamId = null; appState.activeEvaluationExamId = null; renderAssessmentModule(document.getElementById('view-container'), 'jadwal', null)" class="px-4 py-2.5 rounded-2xl text-xs font-semibold ${currentTab === 'jadwal' ? 'bg-emerald-600 text-white shadow' : 'bg-slate-100 text-slate-700'}">Jadwal Ujian</button>
                    <button type="button" id="btn-cbt-lkpd" onclick="appState.activeMonitoringExamId = null; appState.activeEvaluationExamId = null; renderAssessmentModule(document.getElementById('view-container'), 'lkpd', null);" class="px-4 py-2.5 rounded-2xl text-xs font-semibold ${currentTab === 'lkpd' ? 'bg-emerald-600 text-white shadow' : 'bg-slate-100 text-slate-700'} flex items-center gap-1.5 cursor-pointer" title="Lembar Kerja Peserta Didik (LKPD)">
                        <i class="fa-solid fa-file-pen text-amber-500"></i>
                        <span>LKPD</span>
                    </button>
                    ${!isTeacher ? `<button type="button" onclick="appState.activeMonitoringExamId = null; appState.activeEvaluationExamId = null; renderAssessmentModule(document.getElementById('view-container'), 'ruang', null)" class="px-4 py-2.5 rounded-2xl text-xs font-semibold ${currentTab === 'ruang' ? 'bg-emerald-600 text-white shadow' : 'bg-slate-100 text-slate-700'}">Ruang Ujian</button>` : ''}
                    ${!isTeacher ? `<button type="button" onclick="appState.activeMonitoringExamId = null; appState.activeEvaluationExamId = null; renderAssessmentModule(document.getElementById('view-container'), 'kartu_peserta', null)" class="px-4 py-2.5 rounded-2xl text-xs font-semibold ${currentTab === 'kartu_peserta' ? 'bg-emerald-600 text-white shadow' : 'bg-slate-100 text-slate-700'}">Generate Nomor Peserta</button>` : ''}
                    <button type="button" onclick="appState.activeEvaluationExamId = null; renderAssessmentModule(document.getElementById('view-container'), 'monitoring', null)" class="px-4 py-2.5 rounded-2xl text-xs font-semibold ${currentTab === 'monitoring' ? 'bg-emerald-600 text-white shadow' : 'bg-slate-100 text-slate-700'} flex items-center gap-1.5 relative">
                        <span>Monitoring</span>
                        ${liveMonitoringCount > 0 ? `
                            <span class="inline-flex items-center justify-center min-w-[16px] h-4 px-1 bg-rose-500 text-white text-[9px] font-black rounded-full shadow-sm animate-pulse">
                                ${liveMonitoringCount}
                            </span>
                        ` : ''}
                    </button>
                    <button type="button" onclick="appState.activeMonitoringExamId = null; renderAssessmentModule(document.getElementById('view-container'), 'evaluasi', appState.evaluasiSelectedExamId || null)" class="px-4 py-2.5 rounded-2xl text-xs font-semibold ${currentTab === 'evaluasi' ? 'bg-emerald-600 text-white shadow' : 'bg-slate-100 text-slate-700'}">Evaluasi</button>
                </div>
            </div>
 
            ${currentTab === 'lkpd' ? `
                <div id="lkpd-tab-wrapper" class="w-full"></div>
            ` : currentTab === 'jadwal' ? (() => {
                const isViewingEvent = !!appState.assessmentEventId;
                
                if (!isViewingEvent) {
                    const eventExams = displayExams.filter(e => e.recordType === 'EVENT');
                    return `
                    <div class="space-y-6">
                        <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center bg-white p-6 rounded-3xl shadow-sm border border-slate-100 gap-4">
                            <div>
                                <h3 class="font-bold text-slate-800 text-lg">Daftar & Konfigurasi Jadwal Ujian (Event)</h3>
                                <p class="text-xs text-slate-400">Jadwal dikelompokkan ke dalam event (seperti Event Harian, UTS, UAS)</p>
                            </div>
                            ${!isTeacher ? `
                                <div class="flex items-center gap-2.5 flex-wrap">
                                    <button type="button" onclick="openEventModal()" class="px-5 py-3 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white font-semibold rounded-2xl text-xs shadow transition flex items-center space-x-2 cursor-pointer">
                                        <i class="fa-solid fa-folder-plus"></i><span>Buat Event</span>
                                    </button>
                                    <button type="button" onclick="openExamModal()" class="px-5 py-3 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-semibold rounded-2xl text-xs shadow flex items-center space-x-2 transition cursor-pointer">
                                        <i class="fa-solid fa-plus"></i><span>Buat Jadwal</span>
                                    </button>
                                </div>
                            ` : ''}
                        </div>
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                            ${eventExams.map(ev => {
                                const evJadwals = displayExams.filter(ex => ex.eventId === ev.id && ex.recordType !== 'EVENT');
                                const isHarian = ev.id === 'EV_HARIAN' || String(ev.title || '').toLowerCase().includes('harian');
                                return `
                                <div class="bg-white p-6 rounded-3xl shadow-sm border border-slate-100 hover:border-indigo-200 transition space-y-4 flex flex-col justify-between">
                                    <div class="space-y-3">
                                        <div class="flex justify-between items-start">
                                            <div class="flex items-center gap-3">
                                                <div class="w-10 h-10 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold text-lg">
                                                    <i class="fa-solid fa-calendar-check"></i>
                                                </div>
                                                <div>
                                                    <h4 class="font-bold text-slate-800 text-base flex items-center gap-2">
                                                        ${assessmentEscapeHtml(ev.title)}
                                                        ${isHarian ? '<span class="text-[10px] bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded-full font-bold">Default Harian</span>' : ''}
                                                    </h4>
                                                    <p class="text-xs text-slate-400 mt-0.5 line-clamp-1">${assessmentEscapeHtml(ev.description || 'Kelompok jadwal ujian')}</p>
                                                </div>
                                            </div>
                                            ${!isTeacher ? `
                                            <div class="flex items-center space-x-2">
                                                <button type="button" onclick="openEventModal(${assessmentInlineArg(ev.id)})" class="p-2 text-slate-400 hover:text-indigo-600 hover:bg-slate-50 rounded-xl transition" title="Edit Event"><i class="fa-solid fa-pen"></i></button>
                                                ${!isHarian ? `<button type="button" onclick="deleteExam(${assessmentInlineArg(ev.id)})" class="p-2 text-rose-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition" title="Hapus Event"><i class="fa-solid fa-trash"></i></button>` : ''}
                                            </div>
                                            ` : ''}
                                        </div>
                                        <div class="flex items-center gap-2">
                                            <span class="bg-indigo-50 text-indigo-700 text-xs font-bold px-3 py-1.5 rounded-xl flex items-center gap-1.5">
                                                <i class="fa-solid fa-clipboard-list"></i> ${evJadwals.length} Jadwal Ujian
                                            </span>
                                        </div>
                                    </div>
                                    <div class="pt-2 flex gap-2">
                                        <button type="button" onclick="openEventManagement(${assessmentInlineArg(ev.id)})" class="flex-1 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-2xl text-xs shadow transition flex items-center justify-center space-x-2">
                                            <i class="fa-solid fa-layer-group"></i><span>Kelola Jadwal (${evJadwals.length})</span>
                                        </button>
                                        ${!isTeacher ? `
                                        <button type="button" onclick="openExamModal(null, ${assessmentInlineArg(ev.id)})" class="px-4 py-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-semibold rounded-2xl text-xs border border-emerald-200 transition flex items-center space-x-1.5" title="Tambah Jadwal ke Event Ini">
                                            <i class="fa-solid fa-plus"></i><span>Tambah Jadwal</span>
                                        </button>
                                        ` : ''}
                                    </div>
                                </div>
                                `;
                            }).join('')}
                            ${eventExams.length === 0 ? `
                                <div class="col-span-full bg-white p-12 rounded-3xl text-center border text-slate-400">
                                    <i class="fa-solid fa-calendar-star text-3xl mb-2"></i>
                                    <p>Belum ada event ujian yang dibuat.</p>
                                </div>
                            ` : ''}
                        </div>
                    </div>
                    `;
                } else {
                    const currentEvent = displayExams.find(e => e.id === appState.assessmentEventId);
                    const eventExamsList = displayExams
                        .filter(ex => ex.eventId === appState.assessmentEventId && ex.recordType !== 'EVENT')
                        .sort(compareEventExamsBySchedule);
                    
                    return `
                    <div class="space-y-6">
                        <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center bg-white p-6 rounded-3xl shadow-sm border border-slate-100 gap-4">
                            <div>
                                <h3 class="font-bold text-slate-800">Daftar Jadwal Ujian: ${assessmentEscapeHtml(currentEvent ? currentEvent.title : 'Event Tidak Ditemukan')}</h3>
                                <p class="text-xs text-slate-400">Atur parameter lengkap ujian</p>
                            </div>
                            <div class="flex gap-2">
                                <button type="button" onclick="appState.assessmentEventId = null; renderAssessmentModule(document.getElementById('view-container'), 'jadwal', null);" class="px-5 py-3 bg-slate-200 hover:bg-slate-300 text-slate-700 font-semibold rounded-2xl text-xs transition flex items-center space-x-2"><i class="fa-solid fa-arrow-left"></i><span>Kembali ke Event</span></button>
                                ${!isTeacher ? `<button type="button" onclick="openExamModal(null, ${assessmentInlineArg(appState.assessmentEventId)})" class="px-5 py-3 bg-emerald-600 text-white font-semibold rounded-2xl text-xs shadow flex items-center space-x-2"><i class="fa-solid fa-plus"></i><span>Buat Jadwal</span></button>` : ''}
                            </div>
                        </div>
                        ${assessmentLoginResetCard(!isTeacher)}
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                            ${eventExamsList.map(ex => `
                                <div class="bg-white p-6 rounded-3xl shadow-sm border space-y-3">
                                    <div class="flex justify-between items-start">
                                        <h4 class="font-bold text-slate-800 text-base">${assessmentEscapeHtml(ex.title)}</h4>
                                        ${!isTeacher ? `<div class="flex items-center space-x-3">
                                            <button type="button" onclick="openExamModal(${assessmentInlineArg(ex.id)}, ${assessmentInlineArg(ex.eventId)})" class="text-slate-400 hover:text-emerald-500 transition" title="Edit Jadwal"><i class="fa-solid fa-pen"></i></button>
                                            <button type="button" onclick="deleteExam(${assessmentInlineArg(ex.id)})" class="text-rose-400 hover:text-rose-600 transition" title="Hapus Jadwal"><i class="fa-solid fa-trash"></i></button>
                                        </div>` : ''}
                                    </div>
                                    <div class="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs text-slate-600 bg-slate-50 p-3 rounded-2xl">
                                        <div class="col-span-full"><span class="text-slate-400">Exam ID:</span> <b class="font-mono font-bold text-slate-700 select-all break-all">${assessmentEscapeHtml(ex.id || '')}</b></div>
                                        <div><span class="text-slate-400">Mapel:</span> <b class="block truncate">${assessmentEscapeHtml(ex.subject || '')}</b></div>
                                        <div><span class="text-slate-400">Bank Soal:</span> <b class="block font-mono font-bold">${assessmentEscapeHtml(ex.bankCode || '')}</b></div>
                                        <div><span class="text-slate-400">Tanggal & Jam:</span> <b class="block">${assessmentEscapeHtml(ex.date || '')} (${assessmentEscapeHtml(ex.startTime || '07:30')})</b></div>
                                        <div><span class="text-slate-400">Durasi:</span> <b class="block">${assessmentEscapeHtml(ex.duration ?? '')} Mins</b></div>
                                        <div><span class="text-slate-400">Jml Soal:</span> <b class="block text-emerald-600 font-bold">${ex.questionCount || ex.qCount ? (ex.questionCount || ex.qCount) + ' Soal' : getExamQuestions(ex).length + ' Soal'}</b></div>
                                        <div><span class="text-slate-400">Status Schedule:</span> <b class="block">${(() => {
                                            const sInfo = getExamScheduleInfo(ex);
                                            if (sInfo.status === 'not_started') return '<span class="text-sky-600 font-bold">Belum Dimulai</span>';
                                            if (sInfo.status === 'expired') return '<span class="text-rose-600 font-bold">Jadwal Berakhir</span>';
                                            return '<span class="text-emerald-600 font-bold">Ujian Aktif</span>';
                                        })()}</b></div>
                                    </div>
                                </div>
                            `).join('')}
                            ${eventExamsList.length === 0 ? `
                                <div class="col-span-full bg-white p-12 rounded-3xl text-center border text-slate-400">
                                    <i class="fa-solid fa-clipboard-list text-3xl mb-2"></i>
                                    <p>Belum ada jadwal ujian di dalam event ini.</p>
                                </div>
                            ` : ''}
                        </div>
                    </div>
                    `;
                }
            })() : currentTab === 'ruang' ? `
                <div class="space-y-6">
                    <div class="flex justify-between items-center bg-white p-6 rounded-3xl shadow-sm border border-slate-100">
                        <div><h3 class="font-bold text-slate-800">Daftar Ruang Ujian</h3><p class="text-xs text-slate-400">Atur ruangan dan anggota peserta ujian</p></div>
                        <button type="button" onclick="openRoomModal()" class="px-5 py-3 bg-emerald-600 text-white font-semibold rounded-2xl text-xs shadow flex items-center space-x-2"><i class="fa-solid fa-plus"></i><span>Tambah Ruang</span></button>
                    </div>
                    <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        ${(appState.rooms || []).map(room => `
                            <div class="bg-white p-6 rounded-3xl shadow-sm border space-y-4">
                                <div class="flex justify-between items-start">
                                    <div>
                                        <h4 class="font-bold text-slate-800 text-base">${room.name}</h4>
                                        <p class="text-xs text-slate-400 mt-1">${(room.members || []).length} Anggota Peserta</p>
                                    </div>
                                    <button type="button" onclick="deleteRoom('${room.id}')" class="text-rose-400 hover:text-rose-600"><i class="fa-solid fa-trash"></i></button>
                                </div>
                                <div class="pt-2 flex gap-2">
                                    <button type="button" onclick="openManageRoomModal('${room.id}')" class="flex-1 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-2xl text-xs shadow flex items-center justify-center space-x-2 transition">
                                        <i class="fa-solid fa-users-gear"></i><span>Kelola Ruang & Anggota</span>
                                    </button>
                                    <button type="button" onclick="openAttendanceModal('${room.id}')" class="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-2xl text-xs shadow flex items-center justify-center space-x-2 transition">
                                        <i class="fa-solid fa-file-word"></i><span>Cetak Daftar Hadir</span>
                                    </button>
                                </div>
                            </div>
                        `).join('')}
                        ${(!appState.rooms || appState.rooms.length === 0) ? `
                            <div class="col-span-full bg-white p-12 rounded-3xl text-center border text-slate-400">
                                <i class="fa-solid fa-door-closed text-3xl mb-2"></i>
                                <p>Belum ada ruang ujian yang dibuat.</p>
                            </div>
                        ` : ''}
                    </div>
                </div>
            ` : currentTab === 'kartu_peserta' ? (() => {
                initKartuPesertaConfigIfNeeded();
                
                const classes = appState.classes || [];
                const rooms = appState.rooms || [];
                const students = appState.students || [];
                
                let filtered = [...students];
                if (window.kartuPesertaConfig.selectedClassIds && window.kartuPesertaConfig.selectedClassIds.length > 0) {
                    filtered = filtered.filter(s => window.kartuPesertaConfig.selectedClassIds.includes(String(s.classId || s.class_id)));
                } else if (window.kartuPesertaConfig.filterClassId) {
                    filtered = filtered.filter(s => String(s.classId || s.class_id) === String(window.kartuPesertaConfig.filterClassId));
                }
                if (window.kartuPesertaConfig.filterRoomId) {
                    const selectedRoom = rooms.find(r => String(r.id) === String(window.kartuPesertaConfig.filterRoomId));
                    if (selectedRoom) {
                        filtered = filtered.filter(s => (selectedRoom.members || []).some(mId => String(mId) === String(s.id)));
                    }
                }
                
                const logoKiriSrc = getLogoKiri();
                const logoKananSrc = getLogoKanan();
                const stampSvg = getStempelSvg(window.kartuPesertaConfig.kop3);
                const ttdHtml = getTtdHtml();
                
                const previewLimit = 4;
                const previewStudents = filtered.slice(0, previewLimit);
                
                return `
                <div class="space-y-6">
                    <div class="bg-white p-6 rounded-3xl shadow-sm border border-slate-100 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                        <div>
                            <h3 class="font-extrabold text-lg text-slate-800">Generate & Download PDF Kartu Peserta Ujian</h3>
                            <p class="text-xs text-slate-400 mt-0.5">Konfigurasi Kop, Logo, Stempel, TTD, dan Download Kartu Peserta dalam Format PDF (Pilih 'Save as PDF' saat dialog cetak muncul)</p>
                        </div>
                        <button type="button" onclick="cetakKartuUjian()" class="px-5 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-2xl text-xs shadow flex items-center space-x-2 transition duration-150 cursor-pointer">
                            <i class="fa-solid fa-file-pdf"></i><span>Download PDF (${filtered.length} Kartu)</span>
                        </button>
                    </div>
                    
                    <div class="flex flex-col lg:flex-row gap-6">
                        <!-- Left Column: Form Settings -->
                        <div class="w-full lg:w-[350px] shrink-0 bg-white p-6 rounded-3xl border border-slate-100 shadow-sm space-y-5">
                            <div class="flex items-center justify-between border-b pb-2">
                                <h4 class="font-bold text-slate-800 text-sm">Pengaturan Kartu</h4>
                            </div>
                            
                            <!-- Tab Header Buttons -->
                            <div class="flex bg-slate-100 p-1 rounded-xl gap-1">
                                <button type="button" onclick="window.kartuPesertaActiveTab = 'konten'; renderAssessmentModule(document.getElementById('view-container'), 'kartu_peserta');" 
                                    class="flex-1 text-[10px] font-bold py-1.5 px-1 rounded-lg transition-all duration-150 cursor-pointer ${window.kartuPesertaActiveTab === 'konten' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}">
                                    Konten
                                </button>
                                <button type="button" onclick="window.kartuPesertaActiveTab = 'media'; renderAssessmentModule(document.getElementById('view-container'), 'kartu_peserta');" 
                                    class="flex-1 text-[10px] font-bold py-1.5 px-1 rounded-lg transition-all duration-150 cursor-pointer ${window.kartuPesertaActiveTab === 'media' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}">
                                    Logo/TTD
                                </button>
                                <button type="button" onclick="window.kartuPesertaActiveTab = 'ukuran'; renderAssessmentModule(document.getElementById('view-container'), 'kartu_peserta');" 
                                    class="flex-1 text-[10px] font-bold py-1.5 px-1 rounded-lg transition-all duration-150 cursor-pointer ${window.kartuPesertaActiveTab === 'ukuran' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}">
                                    Atur Ukuran
                                </button>
                            </div>

                            <!-- Tab 1: Konten -->
                            ${window.kartuPesertaActiveTab === 'konten' ? `
                            <div class="space-y-4">
                                <!-- Filters -->
                                <div class="space-y-3">
                                    <div>
                                        <label class="block text-[11px] font-bold uppercase text-slate-500 mb-1">Tambah Kelas</label>
                                        <select id="kartu-class-filter" onchange="addClassToPrint(this.value); this.value = '';" class="w-full px-3 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500">
                                            <option value="" selected disabled>+ Tambah Kelas...</option>
                                            ${classes.filter(c => !(window.kartuPesertaConfig.selectedClassIds || []).includes(String(c.id))).map(c => `
                                                <option value="${c.id}">${c.name}</option>
                                            `).join('')}
                                        </select>
                                        
                                        <!-- Selected Classes Badges -->
                                        <div class="flex flex-wrap gap-1.5 mt-2">
                                            ${(window.kartuPesertaConfig.selectedClassIds || []).map(id => {
                                                const c = classes.find(cls => String(cls.id) === String(id));
                                                if (!c) return '';
                                                return `
                                                    <span class="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 px-2 py-1 rounded-lg text-[10px] font-bold border border-emerald-100">
                                                        <span>${c.name}</span>
                                                        <button type="button" onclick="removeClassFromPrint('${c.id}')" class="hover:text-emerald-900 focus:outline-none font-bold cursor-pointer">
                                                            <i class="fa-solid fa-xmark text-[9px]"></i>
                                                        </button>
                                                    </span>
                                                `;
                                            }).join('') || `
                                                <span class="text-[10px] text-slate-400 italic">Semua kelas terpilih. Silakan tambah kelas untuk mencetak per kelas.</span>
                                            `}
                                        </div>
                                    </div>
                                    <div>
                                        <label class="block text-[11px] font-bold uppercase text-slate-500 mb-1">Filter Ruang Ujian</label>
                                        <select id="kartu-room-filter" onchange="updateKartuConfig('filterRoomId', this.value)" class="w-full px-3 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500">
                                            <option value="">Semua Ruang</option>
                                            ${rooms.map(r => `<option value="${r.id}" ${window.kartuPesertaConfig.filterRoomId === String(r.id) ? 'selected' : ''}>${r.name}</option>`).join('')}
                                        </select>
                                    </div>
                                </div>
                                
                                <hr class="border-slate-100">
                                
                                <!-- Header Config -->
                                <div class="space-y-3">
                                    <div>
                                        <label class="block text-[11px] font-bold uppercase text-slate-500 mb-1">Kop Baris 1 (Yayasan)</label>
                                        <input type="text" id="cfg-kop1" value="${window.kartuPesertaConfig.kop1}" oninput="updateKartuConfig('kop1', this.value)" class="w-full px-3 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500">
                                    </div>
                                    <div>
                                        <label class="block text-[11px] font-bold uppercase text-slate-500 mb-1">Kop Baris 2 (Nama Sekolah)</label>
                                        <input type="text" id="cfg-kop2" value="${window.kartuPesertaConfig.kop2}" oninput="updateKartuConfig('kop2', this.value)" class="w-full px-3 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500">
                                    </div>
                                    <div>
                                        <label class="block text-[11px] font-bold uppercase text-slate-500 mb-1">Kop Baris 3 (Nama Madrasah)</label>
                                        <input type="text" id="cfg-kop3" value="${window.kartuPesertaConfig.kop3}" oninput="updateKartuConfig('kop3', this.value)" class="w-full px-3 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500">
                                    </div>
                                    <div>
                                        <label class="block text-[11px] font-bold uppercase text-slate-500 mb-1">Alamat Sekolah</label>
                                        <textarea id="cfg-alamat" oninput="updateKartuConfig('alamat', this.value)" rows="2" class="w-full px-3 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-none">${window.kartuPesertaConfig.alamat}</textarea>
                                    </div>
                                </div>
                                
                                <hr class="border-slate-100">
                                
                                <!-- Signatures Config -->
                                <div class="space-y-3">
                                    <div>
                                        <label class="block text-[11px] font-bold uppercase text-slate-500 mb-1">Judul Kartu Peserta</label>
                                        <input type="text" id="cfg-titleText" value="${window.kartuPesertaConfig.titleText || 'KARTU PESERTA'}" oninput="updateKartuConfig('titleText', this.value)" class="w-full px-3 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500">
                                    </div>
                                    <div>
                                        <label class="block text-[11px] font-bold uppercase text-slate-500 mb-1">Tanggal & Tempat Kartu</label>
                                        <input type="text" id="cfg-tanggalUjian" value="${window.kartuPesertaConfig.tanggalUjian}" oninput="updateKartuConfig('tanggalUjian', this.value)" class="w-full px-3 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500">
                                    </div>
                                    <div>
                                        <label class="block text-[11px] font-bold uppercase text-slate-500 mb-1">Nama Kepala Sekolah</label>
                                        <input type="text" id="cfg-kepalaSekolah" value="${window.kartuPesertaConfig.kepalaSekolah}" oninput="updateKartuConfig('kepalaSekolah', this.value)" class="w-full px-3 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500">
                                    </div>
                                    <div class="pt-1">
                                        <label class="flex items-center gap-2 text-[11px] font-bold uppercase text-slate-500 mb-1 cursor-pointer select-none">
                                            <input type="checkbox" id="cfg-showPassword" 
                                                ${window.kartuPesertaConfig.showPassword !== false ? 'checked' : ''} 
                                                onchange="updateKartuConfig('showPassword', this.checked)" 
                                                class="rounded text-emerald-600 focus:ring-emerald-500 w-3.5 h-3.5">
                                            <span>Tampilkan Password Siswa</span>
                                        </label>
                                    </div>
                                </div>
                            </div>
                            ` : ''}

                            <!-- Tab 2: Media/Upload -->
                            ${window.kartuPesertaActiveTab === 'media' ? `
                            <div class="space-y-4">
                                <div class="space-y-3">
                                    <div>
                                        <label class="block text-[11px] font-bold uppercase text-slate-500 mb-1 flex justify-between">
                                            <span>Logo Kiri (Yayasan)</span>
                                            ${window.kartuPesertaConfig.logoKiri ? `<button onclick="updateKartuConfig('logoKiri', '')" class="text-rose-500 text-[9px] font-semibold underline">Reset</button>` : ''}
                                        </label>
                                        <input type="file" accept="image/*" onchange="handleKartuImageUpload(event, 'logoKiri')" class="w-full text-xs text-slate-500 file:mr-2 file:py-1 file:px-2 file:rounded-lg file:border-0 file:text-[10px] file:font-bold file:bg-emerald-50 file:text-emerald-700 hover:file:bg-emerald-100 cursor-pointer">
                                    </div>
                                    <div>
                                        <label class="block text-[11px] font-bold uppercase text-slate-500 mb-1 flex justify-between">
                                            <span>Logo Kanan (Madrasah)</span>
                                            ${window.kartuPesertaConfig.logoKanan ? `<button onclick="updateKartuConfig('logoKanan', '')" class="text-rose-500 text-[9px] font-semibold underline">Reset</button>` : ''}
                                        </label>
                                        <input type="file" accept="image/*" onchange="handleKartuImageUpload(event, 'logoKanan')" class="w-full text-xs text-slate-500 file:mr-2 file:py-1 file:px-2 file:rounded-lg file:border-0 file:text-[10px] file:font-bold file:bg-emerald-50 file:text-emerald-700 hover:file:bg-emerald-100 cursor-pointer">
                                    </div>
                                    <div>
                                        <label class="block text-[11px] font-bold uppercase text-slate-500 mb-1 flex justify-between">
                                            <span>Stempel Sekolah (Unggah)</span>
                                            ${window.kartuPesertaConfig.stempel ? `<button onclick="updateKartuConfig('stempel', '')" class="text-rose-500 text-[9px] font-semibold underline">Reset</button>` : ''}
                                        </label>
                                        <input type="file" accept="image/*" onchange="handleKartuImageUpload(event, 'stempel')" class="w-full text-xs text-slate-500 file:mr-2 file:py-1 file:px-2 file:rounded-lg file:border-0 file:text-[10px] file:font-bold file:bg-emerald-50 file:text-emerald-700 hover:file:bg-emerald-100 cursor-pointer">
                                    </div>
                                    <div>
                                        <label class="block text-[11px] font-bold uppercase text-slate-500 mb-1 flex justify-between">
                                            <span>Tanda Tangan (Unggah)</span>
                                            ${window.kartuPesertaConfig.ttd ? `<button onclick="updateKartuConfig('ttd', '')" class="text-rose-500 text-[9px] font-semibold underline">Reset</button>` : ''}
                                        </label>
                                        <input type="file" accept="image/*" onchange="handleKartuImageUpload(event, 'ttd')" class="w-full text-xs text-slate-500 file:mr-2 file:py-1 file:px-2 file:rounded-lg file:border-0 file:text-[10px] file:font-bold file:bg-emerald-50 file:text-emerald-700 hover:file:bg-emerald-100 cursor-pointer">
                                    <label class="flex items-center gap-2 text-[11px] font-bold text-slate-600 cursor-pointer mt-2">
                                        <input type="checkbox" ${window.kartuPesertaConfig.showTtd !== false ? 'checked' : ''} onchange="updateKartuConfig('showTtd', this.checked)" class="accent-emerald-600 w-3.5 h-3.5"> Tampilkan TTD
                                    </label>
                                    <label class="flex items-center gap-2 text-[11px] font-bold text-slate-600 cursor-pointer">
                                        <input type="checkbox" ${window.kartuPesertaConfig.showStempel !== false ? 'checked' : ''} onchange="updateKartuConfig('showStempel', this.checked)" class="accent-emerald-600 w-3.5 h-3.5"> Tampilkan Stempel
                                    </label>
                                    </div>
                                </div>
                            </div>
                            ` : ''}

                            <!-- Tab 3: Ukuran & Posisi -->
                            ${window.kartuPesertaActiveTab === 'ukuran' ? `
                            <div class="space-y-4">
                                <div class="space-y-3.5">
                                    <div>
                                        <label class="block text-[11px] font-bold uppercase text-slate-500 mb-1">Layout Cetak PDF (Kolom &times; Baris)</label>
                                        <div class="flex items-center gap-2">
                                            <input type="number" id="cfg-printCols" min="1" max="10" value="${window.kartuPesertaConfig.printCols ?? 2}" onchange="updateKartuConfig('printCols', Math.max(1, Math.min(10, parseInt(this.value)||2)))" class="w-16 px-2 py-1.5 bg-white border border-slate-300 rounded-xl text-xs font-bold text-center focus:ring-2 focus:ring-emerald-500" title="Jumlah kolom"/>
                                            <span class="text-slate-400 font-bold">&times;</span>
                                            <input type="number" id="cfg-printRows" min="1" max="20" value="${window.kartuPesertaConfig.printRows ?? 5}" onchange="updateKartuConfig('printRows', Math.max(1, Math.min(20, parseInt(this.value)||5)))" class="w-16 px-2 py-1.5 bg-white border border-slate-300 rounded-xl text-xs font-bold text-center focus:ring-2 focus:ring-emerald-500" title="Jumlah baris"/>
                                            <span class="text-[10px] text-slate-400 leading-tight">kolom &times; baris<br>per halaman A4</span>
                                        </div>
                                        <label class="flex items-center gap-2 mt-2 text-[11px] font-bold text-slate-600 cursor-pointer">
                                            <input type="checkbox" id="cfg-printAuto" ${window.kartuPesertaConfig.printAuto !== false ? 'checked' : ''} onchange="updateKartuConfig('printAuto', this.checked)" class="accent-emerald-600"/>
                                            Auto (2 &times; 4, kartu diskalakan agar muat satu halaman)
                                        </label>
                                        <p class="text-[10px] text-slate-400 mt-1">Bila Auto dimatikan, kartu otomatis diskalakan mengisi penuh halaman A4 sesuai kolom &times; baris di atas — tidak ada sisa kertas terbuang.</p>
                                    </div>

                                    <hr class="border-slate-100">

                                    <div>
                                        <div class="flex justify-between text-[11px] font-bold uppercase text-slate-500 mb-1">
                                            <span>Lebar Kartu (Seret Pinggir / Geser)</span>
                                            <span id="cfg-cardWidth-val" class="text-emerald-600 font-bold">${window.kartuPesertaConfig.cardWidth}px</span>
                                        </div>
                                        <input type="range" id="cfg-cardWidth" min="280" max="600" value="${window.kartuPesertaConfig.cardWidth}" 
                                            oninput="kartuSizeSliderInput('cardWidth', parseInt(this.value))" onchange="updateKartuConfig('cardWidth', parseInt(this.value))" class="w-full accent-emerald-600 h-1.5 bg-slate-100 rounded-lg appearance-none cursor-pointer">
                                    </div>
                                    <div>
                                        <div class="flex justify-between text-[11px] font-bold uppercase text-slate-500 mb-1">
                                            <span>Tinggi Kartu (Seret Bawah / Geser)</span>
                                            <span id="cfg-cardHeight-val" class="text-emerald-600 font-bold">${window.kartuPesertaConfig.cardHeight}px</span>
                                        </div>
                                        <input type="range" id="cfg-cardHeight" min="180" max="450" value="${window.kartuPesertaConfig.cardHeight}" 
                                            oninput="kartuSizeSliderInput('cardHeight', parseInt(this.value))" onchange="updateKartuConfig('cardHeight', parseInt(this.value))" class="w-full accent-emerald-600 h-1.5 bg-slate-100 rounded-lg appearance-none cursor-pointer">
                                    </div>
                                    
                                    <hr class="border-slate-100">

                                    <div>
                                        <div class="flex justify-between text-[11px] font-bold uppercase text-slate-500 mb-1">
                                            <span>Ukuran Logo</span>
                                            <span class="text-emerald-600 font-bold">${window.kartuPesertaConfig.logoSize}px</span>
                                        </div>
                                        <input type="range" id="cfg-logoSize" min="30" max="80" value="${window.kartuPesertaConfig.logoSize}" 
                                            oninput="kartuSizeSliderInput('logoSize', parseInt(this.value))" onchange="updateKartuConfig('logoSize', parseInt(this.value))" class="w-full accent-emerald-600 h-1.5 bg-slate-100 rounded-lg appearance-none cursor-pointer">
                                    </div>
                                    
                                    <hr class="border-slate-100">
                                    
                                    <div>
                                        <div class="flex justify-between text-[11px] font-bold uppercase text-slate-500 mb-1">
                                            <span>Ukuran Stempel</span>
                                            <span class="text-emerald-600 font-bold">${window.kartuPesertaConfig.stempelSize}px</span>
                                        </div>
                                        <input type="range" id="cfg-stempelSize" min="40" max="140" value="${window.kartuPesertaConfig.stempelSize}" 
                                            oninput="kartuSizeSliderInput('stempelSize', parseInt(this.value))" onchange="updateKartuConfig('stempelSize', parseInt(this.value))" class="w-full accent-emerald-600 h-1.5 bg-slate-100 rounded-lg appearance-none cursor-pointer">
                                    </div>
                                    <div>
                                        <div class="flex justify-between text-[11px] font-bold uppercase text-slate-500 mb-1">
                                            <span>Geser Stempel Kiri/Kanan</span>
                                            <span class="text-emerald-600 font-bold">${window.kartuPesertaConfig.stempelOffsetLeft}px</span>
                                        </div>
                                        <input type="range" id="cfg-stempelOffsetLeft" min="-80" max="40" value="${window.kartuPesertaConfig.stempelOffsetLeft}" 
                                            oninput="kartuSizeSliderInput('stempelOffsetLeft', parseInt(this.value))" onchange="updateKartuConfig('stempelOffsetLeft', parseInt(this.value))" class="w-full accent-emerald-600 h-1.5 bg-slate-100 rounded-lg appearance-none cursor-pointer">
                                    </div>
                                    <div>
                                        <div class="flex justify-between text-[11px] font-bold uppercase text-slate-500 mb-1">
                                            <span>Geser Stempel Atas/Bawah</span>
                                            <span class="text-emerald-600 font-bold">${window.kartuPesertaConfig.stempelOffsetTop}px</span>
                                        </div>
                                        <input type="range" id="cfg-stempelOffsetTop" min="-60" max="40" value="${window.kartuPesertaConfig.stempelOffsetTop}" 
                                            oninput="kartuSizeSliderInput('stempelOffsetTop', parseInt(this.value))" onchange="updateKartuConfig('stempelOffsetTop', parseInt(this.value))" class="w-full accent-emerald-600 h-1.5 bg-slate-100 rounded-lg appearance-none cursor-pointer">
                                    </div>

                                    <hr class="border-slate-100">

                                    <div>
                                        <div class="flex justify-between text-[11px] font-bold uppercase text-slate-500 mb-1">
                                            <span>Ukuran Tanda Tangan</span>
                                            <span class="text-emerald-600 font-bold">${window.kartuPesertaConfig.ttdSize}px</span>
                                        </div>
                                        <input type="range" id="cfg-ttdSize" min="30" max="120" value="${window.kartuPesertaConfig.ttdSize}" 
                                            oninput="kartuSizeSliderInput('ttdSize', parseInt(this.value))" onchange="updateKartuConfig('ttdSize', parseInt(this.value))" class="w-full accent-emerald-600 h-1.5 bg-slate-100 rounded-lg appearance-none cursor-pointer">
                                    </div>
                                    <div>
                                        <div class="flex justify-between text-[11px] font-bold uppercase text-slate-500 mb-1">
                                            <span>Geser TTD Kiri/Kanan</span>
                                            <span class="text-emerald-600 font-bold">${window.kartuPesertaConfig.ttdOffsetLeft}px</span>
                                        </div>
                                        <input type="range" id="cfg-ttdOffsetLeft" min="-40" max="60" value="${window.kartuPesertaConfig.ttdOffsetLeft}" 
                                            oninput="kartuSizeSliderInput('ttdOffsetLeft', parseInt(this.value))" onchange="updateKartuConfig('ttdOffsetLeft', parseInt(this.value))" class="w-full accent-emerald-600 h-1.5 bg-slate-100 rounded-lg appearance-none cursor-pointer">
                                    </div>
                                    <div>
                                        <div class="flex justify-between text-[11px] font-bold uppercase text-slate-500 mb-1">
                                            <span>Geser TTD Atas/Bawah</span>
                                            <span class="text-emerald-600 font-bold">${window.kartuPesertaConfig.ttdOffsetTop}px</span>
                                        </div>
                                        <input type="range" id="cfg-ttdOffsetTop" min="-40" max="40" value="${window.kartuPesertaConfig.ttdOffsetTop}" 
                                            oninput="kartuSizeSliderInput('ttdOffsetTop', parseInt(this.value))" onchange="updateKartuConfig('ttdOffsetTop', parseInt(this.value))" class="w-full accent-emerald-600 h-1.5 bg-slate-100 rounded-lg appearance-none cursor-pointer">
                                    </div>
                                    
                                    <hr class="border-slate-100">
                                    
                                    <div>
                                        <div class="flex justify-between text-[11px] font-bold uppercase text-slate-500 mb-1">
                                            <span>Geser Kelompok TTD Kiri/Kanan</span>
                                            <span class="text-emerald-600 font-bold">${window.kartuPesertaConfig.signatureGroupOffsetLeft}px</span>
                                        </div>
                                        <input type="range" id="cfg-signatureGroupOffsetLeft" min="-60" max="60" value="${window.kartuPesertaConfig.signatureGroupOffsetLeft}" 
                                            oninput="kartuSizeSliderInput('signatureGroupOffsetLeft', parseInt(this.value))" onchange="updateKartuConfig('signatureGroupOffsetLeft', parseInt(this.value))" class="w-full accent-emerald-600 h-1.5 bg-slate-100 rounded-lg appearance-none cursor-pointer">
                                    </div>
                                    <div>
                                        <div class="flex justify-between text-[11px] font-bold uppercase text-slate-500 mb-1">
                                            <span>Geser Kelompok TTD Atas/Bawah</span>
                                            <span class="text-emerald-600 font-bold">${window.kartuPesertaConfig.signatureGroupOffsetTop}px</span>
                                        </div>
                                        <input type="range" id="cfg-signatureGroupOffsetTop" min="-60" max="60" value="${window.kartuPesertaConfig.signatureGroupOffsetTop}" 
                                            oninput="kartuSizeSliderInput('signatureGroupOffsetTop', parseInt(this.value))" onchange="updateKartuConfig('signatureGroupOffsetTop', parseInt(this.value))" class="w-full accent-emerald-600 h-1.5 bg-slate-100 rounded-lg appearance-none cursor-pointer">
                                    </div>
                                    
                                    <hr class="border-slate-100">

                                    <div>
                                        <div class="flex justify-between text-[11px] font-bold uppercase text-slate-500 mb-1">
                                            <span>Margin Atas Kop Kartu</span>
                                            <span class="text-emerald-600 font-bold">${window.kartuPesertaConfig.paddingTop}px</span>
                                        </div>
                                        <input type="range" id="cfg-paddingTop" min="0" max="24" value="${window.kartuPesertaConfig.paddingTop}" 
                                            oninput="kartuSizeSliderInput('paddingTop', parseInt(this.value))" onchange="updateKartuConfig('paddingTop', parseInt(this.value))" class="w-full accent-emerald-600 h-1.5 bg-slate-100 rounded-lg appearance-none cursor-pointer">
                                    </div>
                                    <div>
                                        <div class="flex justify-between text-[11px] font-bold uppercase text-slate-500 mb-1">
                                            <span>Margin Bawah TTD Kartu</span>
                                            <span class="text-emerald-600 font-bold">${window.kartuPesertaConfig.paddingBottom}px</span>
                                        </div>
                                        <input type="range" id="cfg-paddingBottom" min="0" max="24" value="${window.kartuPesertaConfig.paddingBottom}" 
                                            oninput="kartuSizeSliderInput('paddingBottom', parseInt(this.value))" onchange="updateKartuConfig('paddingBottom', parseInt(this.value))" class="w-full accent-emerald-600 h-1.5 bg-slate-100 rounded-lg appearance-none cursor-pointer">
                                    </div>

                                    <hr class="border-slate-100">

                                    <div>
                                        <label class="flex items-center gap-2 text-[11px] font-bold uppercase text-slate-500 mb-1 cursor-pointer select-none">
                                            <input type="checkbox" id="cfg-showStudentPhoto" 
                                                ${window.kartuPesertaConfig.showStudentPhoto ? 'checked' : ''} 
                                                onchange="updateKartuConfig('showStudentPhoto', this.checked)" 
                                                class="rounded text-emerald-600 focus:ring-emerald-500 w-3.5 h-3.5">
                                            <span>Tampilkan Foto Siswa</span>
                                        </label>
                                    </div>

                                    ${window.kartuPesertaConfig.showStudentPhoto ? `
                                    <div>
                                         <div class="flex justify-between text-[11px] font-bold uppercase text-slate-500 mb-1">
                                             <span>Lebar Foto Siswa</span>
                                             <span class="text-emerald-600 font-bold">${window.kartuPesertaConfig.studentPhotoWidth}px</span>
                                         </div>
                                         <input type="range" id="cfg-studentPhotoWidth" min="20" max="100" value="${window.kartuPesertaConfig.studentPhotoWidth}" 
                                             oninput="kartuSizeSliderInput('studentPhotoWidth', parseInt(this.value))" onchange="updateKartuConfig('studentPhotoWidth', parseInt(this.value))" class="w-full accent-emerald-600 h-1.5 bg-slate-100 rounded-lg appearance-none cursor-pointer">
                                    </div>
                                    <div>
                                         <div class="flex justify-between text-[11px] font-bold uppercase text-slate-500 mb-1">
                                             <span>Tinggi Foto Siswa</span>
                                             <span class="text-emerald-600 font-bold">${window.kartuPesertaConfig.studentPhotoHeight}px</span>
                                         </div>
                                         <input type="range" id="cfg-studentPhotoHeight" min="30" max="120" value="${window.kartuPesertaConfig.studentPhotoHeight}" 
                                             oninput="kartuSizeSliderInput('studentPhotoHeight', parseInt(this.value))" onchange="updateKartuConfig('studentPhotoHeight', parseInt(this.value))" class="w-full accent-emerald-600 h-1.5 bg-slate-100 rounded-lg appearance-none cursor-pointer">
                                    </div>
                                    <div>
                                         <div class="flex justify-between text-[11px] font-bold uppercase text-slate-500 mb-1">
                                             <span>Geser Foto Kiri/Kanan</span>
                                             <span class="text-emerald-600 font-bold">${window.kartuPesertaConfig.studentPhotoOffsetLeft}px</span>
                                         </div>
                                         <input type="range" id="cfg-studentPhotoOffsetLeft" min="-180" max="60" value="${window.kartuPesertaConfig.studentPhotoOffsetLeft}" 
                                             oninput="kartuSizeSliderInput('studentPhotoOffsetLeft', parseInt(this.value))" onchange="updateKartuConfig('studentPhotoOffsetLeft', parseInt(this.value))" class="w-full accent-emerald-600 h-1.5 bg-slate-100 rounded-lg appearance-none cursor-pointer">
                                    </div>
                                    <div>
                                         <div class="flex justify-between text-[11px] font-bold uppercase text-slate-500 mb-1">
                                             <span>Geser Foto Atas/Bawah</span>
                                             <span class="text-emerald-600 font-bold">${window.kartuPesertaConfig.studentPhotoOffsetTop}px</span>
                                         </div>
                                         <input type="range" id="cfg-studentPhotoOffsetTop" min="-80" max="80" value="${window.kartuPesertaConfig.studentPhotoOffsetTop}" 
                                             oninput="kartuSizeSliderInput('studentPhotoOffsetTop', parseInt(this.value))" onchange="updateKartuConfig('studentPhotoOffsetTop', parseInt(this.value))" class="w-full accent-emerald-600 h-1.5 bg-slate-100 rounded-lg appearance-none cursor-pointer">
                                    </div>
                                    ` : ''}
                                </div>
                            </div>
                            ` : ''}
                        </div>
                        
                        <!-- Right Column: Live Interactive Preview -->
                        <div class="flex-1 space-y-4">
                            <div class="bg-amber-50 border border-amber-200 text-amber-800 p-4 rounded-2xl flex items-start space-x-3 text-xs">
                                <i class="fa-solid fa-circle-info text-base text-amber-600 mt-0.5 shrink-0"></i>
                                <div>
                                    <p class="font-bold">Pratinjau Hasil Cetak</p>
                                    <p class="mt-0.5 opacity-90 leading-relaxed">Berikut adalah contoh tampilan langsung kartu peserta ujian. Ketika Anda menekan <b>Download PDF</b>, sistem mencetak seluruh <b>${filtered.length} siswa</b> yang cocok dengan filter di atas. Jumlah kartu per halaman A4 <b>dapat diatur bebas</b> di tab <b>Atur Ukuran</b> &rarr; <b>Layout Cetak PDF (Kolom &times; Baris)</b> — saat ini <b>${window.kartuPesertaConfig.printAuto !== false ? 'Auto (2 &times; 4, kartu diskalakan agar muat halaman)' : (window.kartuPesertaConfig.printCols||2) + ' &times; ' + (window.kartuPesertaConfig.printRows||5) + ' (kartu diskalakan mengisi halaman)'}</b>.</p>
                                </div>
                            </div>
                            
                            <div class="flex flex-wrap gap-6 justify-center items-start p-4 bg-slate-50/60 rounded-3xl border border-slate-100/80 overflow-auto min-h-[300px]">
                                ${previewStudents.length > 0 ? previewStudents.map(st => {
                                    const cls = classes.find(c => String(c.id) === String(st.classId || st.class_id));
                                    const className = cls ? cls.name : '-';
                                    
                                    const room = (rooms || []).find(r => (r.members || []).some(mId => String(mId) === String(st.id)));
                                    const roomName = room ? room.name : '-';
                                    
                                    return getKartuPesertaHtml(st, className, roomName, false);
                                }).join('') : `
                                    <div class="w-full bg-white p-12 rounded-3xl border border-slate-100 text-center space-y-3 shadow-sm">
                                        <div class="w-16 h-16 bg-slate-50 text-slate-400 rounded-full flex items-center justify-center mx-auto text-xl animate-pulse">
                                            <i class="fa-solid fa-user-slash"></i>
                                        </div>
                                        <h4 class="font-bold text-slate-700 text-sm">Tidak Ada Siswa Terpilih</h4>
                                        <p class="text-xs text-slate-400 leading-relaxed">Tidak ditemukan data siswa yang cocok dengan filter kelas dan ruang yang dipilih.</p>
                                    </div>
                                `}
                            </div>
                        </div>
                    </div>
                </div>
                `;
            })() : currentTab === 'monitoring' ? `
                <div class="space-y-6">
                    ${appState.activeMonitoringLkpdId ? `
                        <div class="flex items-center justify-between">
                            <button type="button" onclick="appState.activeMonitoringLkpdId = null; renderAssessmentModule(document.getElementById('view-container'), 'monitoring', null);" class="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-2xl text-xs flex items-center gap-1.5 transition cursor-pointer">
                                <i class="fa-solid fa-arrow-left"></i> <span>Kembali ke Pilihan Monitoring</span>
                            </button>
                        </div>
                        <div id="lkpd-monitoring-container"></div>
                    ` : !activeExam ? `
                        <div class="space-y-6">
                            ${!appState.selectedMonitoringType ? `
                                <!-- DUA KARTU UTAMA MONITORING BERDAMPINGAN -->
                                <div class="bg-white p-6 rounded-3xl shadow-sm border border-slate-100 space-y-6">
                                    <div class="space-y-1">
                                        <h3 class="font-extrabold text-slate-800 text-lg sm:text-xl flex items-center gap-2">
                                            <i class="fa-solid fa-desktop text-emerald-600"></i> Pusat Monitoring Terpadu
                                        </h3>
                                        <p class="text-xs text-slate-400">Pilih tipe monitoring aktivitas madrasah yang ingin Anda pantau secara live real-time.</p>
                                    </div>

                                    <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
                                        <!-- KARTU 1: MONITORING ASESMEN CBT -->
                                        <div onclick="appState.selectedMonitoringType = 'cbt'; renderAssessmentModule(document.getElementById('view-container'), 'monitoring', null);" class="group relative bg-gradient-to-br from-indigo-900 to-slate-900 text-white p-8 rounded-3xl border border-indigo-800 hover:border-indigo-500 shadow-xl hover:shadow-indigo-950/20 hover:scale-[1.02] transition-all duration-300 flex flex-col justify-between min-h-[220px] cursor-pointer">
                                            <div class="absolute top-5 right-5 w-16 h-16 bg-white/5 group-hover:bg-white/10 rounded-2xl flex items-center justify-center text-3xl transition duration-300">
                                                <i class="fa-solid fa-laptop text-indigo-400"></i>
                                            </div>
                                            <div class="space-y-2 max-w-[75%]">
                                                <span class="px-3 py-1 bg-indigo-500/20 text-indigo-300 font-black text-[10px] rounded-full border border-indigo-400/30 uppercase tracking-widest">
                                                    Asesmen CBT
                                                </span>
                                                <h4 class="font-black text-lg sm:text-xl text-white">Monitoring Asesmen CBT</h4>
                                                <p class="text-xs text-indigo-100/70 leading-relaxed">Pantau pengerjaan ujian, kecurangan siswa keluar tab, livecam snapshot, dan force-finish kontrol ujian.</p>
                                            </div>
                                            <div class="flex items-center justify-between border-t border-indigo-800/60 pt-4 mt-4">
                                                <span class="text-xs font-extrabold text-indigo-300">${displayExams.filter(ex => ex.recordType !== 'EVENT').length} Ujian Terjadwal</span>
                                                <span class="text-[10px] bg-indigo-600 text-white font-extrabold px-3 py-1 rounded-full uppercase tracking-wider group-hover:bg-indigo-500 transition">PILIH &rarr;</span>
                                            </div>
                                        </div>

                                        <!-- KARTU 2: MONITORING LKPD -->
                                        <div onclick="appState.selectedMonitoringType = 'lkpd'; renderAssessmentModule(document.getElementById('view-container'), 'monitoring', null);" class="group relative bg-gradient-to-br from-emerald-900 to-teal-950 text-white p-8 rounded-3xl border border-emerald-800 hover:border-emerald-500 shadow-xl hover:shadow-emerald-950/20 hover:scale-[1.02] transition-all duration-300 flex flex-col justify-between min-h-[220px] cursor-pointer">
                                            <div class="absolute top-5 right-5 w-16 h-16 bg-white/5 group-hover:bg-white/10 rounded-2xl flex items-center justify-center text-3xl transition duration-300">
                                                <i class="fa-solid fa-file-signature text-emerald-400"></i>
                                            </div>
                                            <div class="space-y-2 max-w-[75%]">
                                                <span class="px-3 py-1 bg-emerald-500/20 text-emerald-300 font-black text-[10px] rounded-full border border-emerald-400/30 uppercase tracking-widest">
                                                    LKPD Siswa
                                                </span>
                                                <h4 class="font-black text-lg sm:text-xl text-white">Monitoring Lembar Kerja (LKPD)</h4>
                                                <p class="text-xs text-emerald-100/70 leading-relaxed">Pantau pengumpulan lembar kerja, letak nomor koordinat, live absen foto, dan ulasan penilaian jawaban siswa.</p>
                                            </div>
                                            <div class="flex items-center justify-between border-t border-emerald-800/60 pt-4 mt-4">
                                                <span class="text-xs font-extrabold text-emerald-300">${(Array.isArray(appState.lkpdList) ? appState.lkpdList.length : 0)} LKPD Aktif</span>
                                                <span class="text-[10px] bg-emerald-600 text-white font-extrabold px-3 py-1 rounded-full uppercase tracking-wider group-hover:bg-emerald-500 transition">PILIH &rarr;</span>
                                            </div>
                                        </div>
                                    </div>
                                    ${canCleanupOrphanSessions ? `
                                    <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3">
                                        <div>
                                            <p class="text-xs font-bold text-slate-700">Bersihkan Sesi Lama</p>
                                            <p class="text-[11px] text-slate-500 leading-relaxed">Hapus sesi ujian dari jadwal yang sudah tidak ada (mis. sisa soak test). Tidak menyentuh ujian yang masih ada.</p>
                                        </div>
                                        <button type="button" id="btn-cleanup-orphan-sessions" onclick="cleanupMonitoringOrphanSessions(true)" class="px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-2xl text-xs shadow transition cursor-pointer whitespace-nowrap">Bersihkan Sesi Lama</button>
                                    </div>
                                    ` : ''}
                                </div>
                            ` : `
                                <!-- DETAIL SELECTION BERDASARKAN TIPE MONITORING -->
                                <div class="bg-white p-6 rounded-3xl shadow-sm border space-y-6">
                                    <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b border-slate-100 pb-4 gap-4">
                                        <div>
                                            <h3 class="font-extrabold text-slate-800 text-base sm:text-lg">
                                                ${appState.selectedMonitoringType === 'cbt' ? 'Pilih Ujian CBT yang Dipantau' : 'Pilih Lembar Kerja (LKPD) yang Dipantau'}
                                            </h3>
                                            <p class="text-xs text-slate-400">${appState.selectedMonitoringType === 'cbt' ? 'Pilih filter di bawah — daftar siswa muncul sesuai filter. Jadwal wajib dipilih; Kelas & Ruang boleh dikosongkan.' : 'Silakan pilih salah satu LKPD aktif di bawah untuk memulai sesi pemantauan.'}</p>
                                        </div>
                                        <button type="button" onclick="appState.selectedMonitoringType = null; renderAssessmentModule(document.getElementById('view-container'), 'monitoring', null);" class="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs flex items-center gap-1.5 transition cursor-pointer">
                                            <i class="fa-solid fa-arrow-left"></i> <span>Ganti Tipe Monitoring</span>
                                        </button>
                                    </div>

                                    ${appState.selectedMonitoringType === 'lkpd' ? `
                                        <!-- DAFTAR LKPD -->
                                        ${(Array.isArray(appState.lkpdList) && appState.lkpdList.length > 0) ? `
                                            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                ${(typeof window.sortLkpdNewestFirst === 'function' ? window.sortLkpdNewestFirst(appState.lkpdList) : appState.lkpdList).map(lk => `
                                                    <div class="bg-slate-900 text-white p-6 rounded-3xl shadow-lg border border-slate-800 space-y-4 flex flex-col justify-between">
                                                        <div>
                                                            <div class="flex items-center gap-2 mb-2">
                                                                <span class="px-2.5 py-0.5 bg-emerald-500/20 text-emerald-300 font-black text-[10px] rounded-full border border-emerald-400/30">
                                                                    LKPD Interaktif
                                                                </span>
                                                                <span class="text-xs text-emerald-200 font-semibold">${assessmentEscapeHtml(monitoringLkpdClassLabel(lk))}</span>
                                                            </div>
                                                            <h4 class="font-black text-base text-white">${assessmentEscapeHtml(lk.title)}</h4>
                                                            <p class="text-xs text-slate-400 line-clamp-1 mt-1">${lk.markers?.length || 0} Titik Penanda Soal &bull; ${lk.submissions?.length || 0} Jawaban Siswa Masuk</p>
                                                        </div>
                                                        <button type="button" onclick="appState.activeMonitoringLkpdId = ${assessmentInlineArg(lk.id)}; renderAssessmentModule(document.getElementById('view-container'), 'monitoring', null);" class="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-black rounded-2xl text-xs shadow-md transition flex items-center justify-center gap-2 cursor-pointer">
                                                            <i class="fa-solid fa-desktop"></i> <span>Mulai Live Monitoring LKPD</span>
                                                        </button>
                                                    </div>
                                                `).join('')}
                                            </div>
                                        ` : `
                                            <div class="p-8 text-center text-slate-400 bg-slate-50 rounded-2xl border border-dashed text-xs">Belum ada LKPD terdaftar untuk kelas ini.</div>
                                        `}
                                    ` : `
                                        <!-- MONITORING_FILTER_PAGE_V1: pemilih jadwal jadi filter; daftar siswa muncul di bawah bila jadwal dipilih -->
                                        ${monitoringFilterBarHTML(displayExams)}
                                        <div class="p-8 text-center text-slate-400 bg-slate-50 rounded-2xl border border-dashed text-sm">Pilih jadwal dulu untuk melihat daftar siswa.<br><span class="text-xs">Kelas dan Ruang boleh dikosongkan (Semua).</span></div>
                                        </div>
                                    `}
                                </div>
                            `}
                        </div>
                    ` : (() => {
                        if (appState.monitoringFilterClassId === undefined) appState.monitoringFilterClassId = '';
                        if (appState.monitoringFilterRoomId === undefined) appState.monitoringFilterRoomId = '';
                        if (!appState.livecamMode) appState.livecamMode = 'gambar';
                        const isTeacherMonitor = isTeacherMonitoringActor();
                        const canUseVideoLive = canUseAssessmentLivecam();
                        const adminSpotlightEnabled = canUseVideoLive && appState.settings?.adminLivecamEnabled !== false;
                        // Grid monitoring is permanently image-only. Video opens only as one Spotlight stream.
                        appState.livecamMode = 'gambar';
                        appState.livecamModes = {};
                        window._globalLivecamStudentIds = [];

                        // Poin 11: Event-Driven Monitoring - remove heavy 10-second full page polling
                        if (window.__monitoringPollInterval) {
                            clearInterval(window.__monitoringPollInterval);
                            window.__monitoringPollInterval = null;
                        }

                        // Attach event listener for real-time surgical updates from SSE/WS
                        window.__onExamMonitoringEvent = function(event) {
                            if (!event || !event.studentId) return;
                            if (appState.lastAssessmentSubTab !== 'monitoring') return;
                            if (event.examId && appState.activeMonitoringExamId && String(event.examId) !== String(appState.activeMonitoringExamId)) {
                                return;
                            }
                            if (typeof window.updateStudentMonitoringCard === 'function') {
                                window.updateStudentMonitoringCard(event);
                            }
                        };

                        const activeSessions = appState.activeExamSessions || JSON.parse(localStorage.getItem('madrasah_active_exam_sessions')) || {};
                        const completedExams = appState.completedExams || JSON.parse(localStorage.getItem('madrasah_completed_exams')) || {};
                        const forceFinishedExams = appState.forceFinishedExams || JSON.parse(localStorage.getItem('madrasah_force_finished_exams')) || {};
                        const tabSwitchesMap = appState.studentTabSwitches || JSON.parse(localStorage.getItem('madrasah_student_tab_switches')) || {};
                        const outOfTabMap = appState.studentOutOfTab || JSON.parse(localStorage.getItem('madrasah_student_out_of_tab')) || {};
                        const blockedMap = JSON.parse(localStorage.getItem('madrasah_blocked_students')) || {};
                        const livecamFrames = appState.runtimeLivecamFrames || {};

                        // MONITORING_FILTER_PAGE_V1: filter Kelas/Jadwal/Ruang/cari ada di
                        // halaman pilih di atas; daftar di bawah disaring langkah 1 (kelas
                        // jadwal), 1b (kelas filter), 2 (ruang), 3 (cari nama/NIS).
                        // Filter the students list
                        let filteredStudentsForMonitor = appState.students || [];

                        // 1. First, only show students who are in the classes assigned to this exam
                        if (activeExam.classes && activeExam.classes.length > 0 && !activeExam.classes.includes('ALL')) {
                            filteredStudentsForMonitor = filteredStudentsForMonitor.filter(st => {
                                return activeExam.classes.some(cId => String(cId) === String(st.classId));
                            });
                        }

                        // 1b. Filter by Kelas yang dipilih di filter (bila ada)
                        if (appState.monitoringFilterClassId) {
                            filteredStudentsForMonitor = filteredStudentsForMonitor.filter(st => String(st.classId) === String(appState.monitoringFilterClassId));
                        }


                        // 2. Filter by Room if selected
                        if (appState.monitoringFilterRoomId) {
                            const selectedRoomObj = (appState.rooms || []).find(r => String(r.id) === String(appState.monitoringFilterRoomId));
                            if (selectedRoomObj) {
                                const roomMembers = selectedRoomObj.members || [];
                                filteredStudentsForMonitor = filteredStudentsForMonitor.filter(st => roomMembers.includes(st.id) || roomMembers.includes(String(st.id)));
                            } else {
                                filteredStudentsForMonitor = [];
                            }
                        }

                        // 3. Filter by Search Query (Nama / NIS)
                        if (appState.monitoringFilterSearch && appState.monitoringFilterSearch.trim() !== '') {
                            const q = appState.monitoringFilterSearch.trim().toLowerCase();
                            filteredStudentsForMonitor = filteredStudentsForMonitor.filter(st => {
                                const name = (st.name || '').toLowerCase();
                                const nis = (st.nis || '').toLowerCase();
                                return name.includes(q) || nis.includes(q);
                            });
                        }


                        // MONITORING_FILTER_PAGE_V1: hitungan ringkas untuk chip di atas daftar.
                        const monitorCounts = { active: 0, done: 0, idle: 0, blocked: 0 };
                        filteredStudentsForMonitor.forEach(st => {
                            const ck1 = st.id + '_' + activeExam.id;
                            const ck2 = String(st.id) + '_' + String(activeExam.id);
                            const cDone = (completedExams[ck1] === true || completedExams[ck2] === true) || Boolean(forceFinishedExams[ck1] || forceFinishedExams[ck2] || completedExams[ck1] === 'force_finish' || completedExams[ck2] === 'force_finish');
                            const cBlocked = isStudentBlocked(activeExam.id, st.id);
                            const cActive = (activeSessions[ck1] !== undefined || activeSessions[ck2] !== undefined);
                            if (cBlocked) monitorCounts.blocked++;
                            else if (cDone) monitorCounts.done++;
                            else if (cActive) monitorCounts.active++;
                            else monitorCounts.idle++;
                        });

                        return `
                            <div class="space-y-4">
                                <div class="bg-white p-6 rounded-3xl shadow-sm border space-y-6">
                                    <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b border-slate-100 pb-4 gap-4">
                                        <div>
                                            <h3 class="font-extrabold text-slate-800 text-base sm:text-lg">Pilih Ujian CBT yang Dipantau</h3>
                                            <p class="text-xs text-slate-400">Pilih filter di bawah — daftar siswa muncul sesuai filter. Jadwal wajib dipilih; Kelas &amp; Ruang boleh dikosongkan.</p>
                                        </div>
                                        <button type="button" onclick="appState.selectedMonitoringType = null; renderAssessmentModule(document.getElementById('view-container'), 'monitoring', null);" class="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs flex items-center gap-1.5 transition cursor-pointer">
                                            <i class="fa-solid fa-arrow-left"></i> <span>Ganti Tipe Monitoring</span>
                                        </button>
                                    </div>
                                    ${monitoringFilterBarHTML(displayExams)}
                                </div>

                                <div class="bg-white p-6 rounded-3xl shadow-sm border flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
                                    <div>
                                        <h3 class="font-extrabold text-slate-800 text-lg">Live Monitoring: ${activeExam.title}</h3>
                                        <p class="text-xs text-slate-400">Pantau kehadiran, status pengerjaan, livecam, pelanggaran keluar tab, dan kontrol peserta.</p>
                                    </div>
                                    <div class="flex flex-wrap items-center gap-3 w-full lg:w-auto">
                                        <!-- Kirim Pesan ke Semua -->
                                        <button type="button" onclick="openBroadcastMessageModal('${activeExam.id}')" class="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-2xl text-xs shadow flex items-center space-x-1.5 transition cursor-pointer">
                                            <i class="fa-solid fa-bullhorn text-[11px]"></i><span>Kirim Pesan</span>
                                        </button>
                                        <div style="${isTeacherMonitor ? '' : 'display:none'}" class="px-4 py-2.5 bg-slate-100 text-slate-700 font-bold rounded-2xl text-xs border border-slate-200 flex items-center space-x-1.5">
                                            <i class="fa-solid fa-image text-[11px] text-emerald-600"></i><span>Mode Gambar</span>
                                        </div>
                                        <!-- Log Pelanggaran Anti-Cheat -->
                                        <button type="button" onclick="openViolationsLogModal('${activeExam.id}')" class="px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-2xl text-xs shadow flex items-center space-x-1.5 transition cursor-pointer">
                                            <i class="fa-solid fa-triangle-exclamation text-[11px]"></i><span>Log Pelanggaran</span>
                                        </button>
                                        <button type="button" onclick="window.openCheatingReportModal()" class="px-4 py-2.5 bg-slate-700 hover:bg-slate-800 text-white font-bold rounded-2xl text-xs shadow flex items-center space-x-1.5 transition cursor-pointer">
                                            <i class="fa-solid fa-clipboard-list text-[11px]"></i><span>Laporan Kecurangan</span>
                                        </button>
                                    </div>
                                </div>

                                <div class="flex flex-wrap gap-2">
                                    <span class="px-3 py-1.5 bg-emerald-100 text-emerald-800 font-bold rounded-full text-[11px]">Mengerjakan: ${monitorCounts.active}</span>
                                    <span class="px-3 py-1.5 bg-slate-100 text-slate-700 font-bold rounded-full text-[11px]">Selesai: ${monitorCounts.done}</span>
                                    <span class="px-3 py-1.5 bg-amber-100 text-amber-800 font-bold rounded-full text-[11px]">Belum Mulai: ${monitorCounts.idle}</span>
                                    ${monitorCounts.blocked ? `<span class="px-3 py-1.5 bg-rose-100 text-rose-800 font-bold rounded-full text-[11px]">Diblokir: ${monitorCounts.blocked}</span>` : ''}
                                    <span class="px-3 py-1.5 bg-slate-100 text-slate-700 font-bold rounded-full text-[11px]">Total: ${filteredStudentsForMonitor.length} siswa</span>
                                </div>

                                <!-- Local IP / Offline WebRTC Expose Helper Banner -->
                                <div id="admin-local-ip-bypass-banner" style="${adminSpotlightEnabled ? '' : 'display:none'}" class="bg-amber-50/70 border border-amber-200 rounded-3xl p-5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 shadow-sm">
                                    <div class="space-y-1">
                                        <h4 class="text-xs font-extrabold text-amber-800 flex items-center gap-1.5">
                                            <i class="fa-solid fa-shield-halved text-amber-600 text-sm"></i>
                                            Kelancaran Video Live P2P (Jaringan Offline / Lokal)
                                        </h4>
                                        <p class="text-[11px] text-amber-700/90 leading-relaxed max-w-xl">
                                            Untuk menghubungkan video live WebRTC langsung di jaringan lokal tanpa internet, Chrome membutuhkan izin kamera agar dapat membaca IP lokal asli komputer pengawas. Kamera pengawas <strong>tidak akan disiarkan</strong> ke mana pun.
                                        </p>
                                    </div>
                                    <div class="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                                                                                <button type="button" onclick="event.stopPropagation(); triggerAdminCameraPermissionBypass()" id="admin-bypass-btn" class="px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white rounded-2xl text-[10px] font-bold shadow-md flex items-center space-x-1.5 transition whitespace-nowrap cursor-pointer">
                                            <i class="fa-solid fa-key"></i>
                                            <span>Buka Akses IP Lokal</span>
                                        </button>
                                    </div>
                                </div>
                                <script>
                                    // Auto-check if already authorized in background
                                    if (${adminSpotlightEnabled ? 'true' : 'false'} && navigator.permissions && navigator.permissions.query) {
                                        navigator.permissions.query({ name: 'camera' }).then(res => {
                                            if (res.state === 'granted') {
                                                navigator.mediaDevices.getUserMedia({ video: true, audio: false })
                                                    .then(stream => {
                                                        stream.getTracks().forEach(t => t.stop());
                                                        const btn = document.getElementById('admin-bypass-btn');
                                                        if (btn) {
                                                            btn.className = "px-4 py-2.5 bg-emerald-600 text-white rounded-2xl text-[10px] font-bold shadow-md flex items-center space-x-1.5 transition cursor-pointer";
                                                            btn.innerHTML = \`<i class="fa-solid fa-circle-check"></i><span>Akses IP Lokal Aktif</span>\`;
                                                        }
                                                    }).catch(()=>{});
                                            }
                                        }).catch(()=>{});
                                    }
                                </script>

                                ${filteredStudentsForMonitor.length === 0 ? `
                                    <div class="bg-white p-12 rounded-3xl border border-slate-100 text-center space-y-3 max-w-md mx-auto shadow-sm">
                                        <div class="w-16 h-16 bg-slate-50 text-slate-400 rounded-full flex items-center justify-center mx-auto text-xl animate-pulse">
                                            <i class="fa-solid fa-user-slash"></i>
                                        </div>
                                        <h4 class="font-bold text-slate-700 text-sm">Tidak Ada Siswa Terpantau</h4>
                                        <p class="text-xs text-slate-400 leading-relaxed">Tidak ditemukan peserta ujian yang terdaftar untuk filter Kelas atau Ruang yang Anda pilih.</p>
                                    </div>
                                ` : `
                                    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                                        ${filteredStudentsForMonitor.map((st, idx) => {
                                            const k1 = st.id + '_' + activeExam.id;
                                            const k2 = String(st.id) + '_' + String(activeExam.id);
                                            const tabSwitches = tabSwitchesMap[k1] || tabSwitchesMap[k2] || 0;
                                            const isBlocked = isStudentBlocked(activeExam.id, st.id);
                                            const forceFinishedMap = appState.forceFinishedExams || JSON.parse(localStorage.getItem('madrasah_force_finished_exams') || '{}') || {};
                                            const isForceDone = Boolean(forceFinishedMap[k1] || forceFinishedMap[k2] || completedExams[k1] === 'force_finish' || completedExams[k2] === 'force_finish');
                                            const isDone = (completedExams[k1] === true || completedExams[k2] === true) || isForceDone;
                                            const sessionData = activeSessions[k1] || activeSessions[k2];
                                            const isActive = sessionData !== undefined;
                                            const answeredCount = sessionData ? (sessionData.answeredCount || 0) : 0;
                                            const totalQs = sessionData ? (sessionData.totalQuestions || 0) : 0;
                                            const isStudentVideo = false;
                                            const isCurrentlyOutOfTab = isActive && !isDone && (outOfTabMap[k1] === true || outOfTabMap[k2] === true);
                                            
                                            // Get student's latest attendance photo for Mode Gambar
                                            const attRecord = (appState.attendance || []).slice().reverse().find(a => 
                                                String(a.studentId || a.student_id) === String(st.id) || 
                                                (st.nis && String(a.nis) === String(st.nis))
                                            );
                                            const attPhoto = attRecord ? (attRecord.photo || attRecord.imageUrl || attRecord.facePhoto || attRecord.photoUrl || attRecord.image) : null;
                                            const studentPhoto = attPhoto || st.photo || st.facePhoto || st.image || st.avatar;
                                            
                                            let progressHtml = '';
                                            if (isActive && totalQs > 0) {
                                                const pct = Math.round((answeredCount / totalQs) * 100);
                                                progressHtml = `
                                                    <div class="w-full">
                                                        <div class="w-full bg-slate-950/80 border border-white/10 h-1.5 rounded-full overflow-hidden">
                                                            <div class="bg-emerald-400 h-full transition-all duration-300" style="width: ${pct}%"></div>
                                                        </div>
                                                        <div class="text-[9px] text-slate-300 mt-1 flex justify-between font-mono">
                                                            <span>${pct}%</span>
                                                            <span>Terjawab: ${answeredCount}/${totalQs}</span>
                                                        </div>
                                                    </div>
                                                `;
                                            } else if (isForceDone) {
                                                progressHtml = `
                                                    <div class="w-full">
                                                        <div class="w-full bg-slate-950/80 border border-white/10 h-1.5 rounded-full overflow-hidden">
                                                            <div class="bg-amber-500 h-full w-full"></div>
                                                        </div>
                                                        <div class="text-[9px] text-amber-400 mt-1 text-center font-bold flex items-center justify-center gap-1">
                                                            <i class="fa-solid fa-flag-checkered text-[8px]"></i><span>Force Finish oleh Admin</span>
                                                        </div>
                                                    </div>
                                                `;
                                            } else if (isDone) {
                                                progressHtml = `
                                                    <div class="w-full">
                                                        <div class="w-full bg-slate-950/80 border border-white/10 h-1.5 rounded-full overflow-hidden">
                                                            <div class="bg-emerald-500 h-full w-full"></div>
                                                        </div>
                                                        <div class="text-[9px] text-emerald-400 mt-1 text-center font-bold">100% Selesai</div>
                                                    </div>
                                                `;
                                            } else {
                                                progressHtml = `
                                                    <div class="w-full text-center py-1">
                                                        <span class="text-[10px] text-slate-400 font-sans">Belum Memulai Ujian</span>
                                                    </div>
                                                `;
                                            }

                                            return `
                                                <div id="monitor-card-${st.id}" onclick="${isTeacherMonitor ? `openTeacherStudentPhoto('${st.id}')` : `openAdminStudentPhoto('${st.id}')`}" class="relative bg-slate-900 text-white rounded-3xl shadow-xl flex flex-col justify-between overflow-hidden border ${isBlocked ? 'border-rose-500 ring-2 ring-rose-500/30' : (isCurrentlyOutOfTab ? 'border-amber-500 ring-2 ring-amber-500/30' : 'border-slate-800')} min-h-[300px] cursor-pointer hover:scale-[1.02] transition-transform duration-300">
                                                    <!-- Full Card Background Image / Video Frame -->
                                                    <div class="absolute inset-0 z-0 bg-slate-950 overflow-hidden">
                                                        ${isStudentVideo ? (isActive ? `
                                                            <video id="webrtc-video-${st.id}" autoplay playsinline muted class="w-full h-full object-cover"></video>
                                                            <div id="webrtc-fallback-${st.id}" class="absolute inset-0 flex items-center justify-center pointer-events-none transition-opacity duration-500 bg-slate-950 overflow-hidden">
                                                                ${(livecamFrames[st.id + '_' + activeExam.id] || studentPhoto) ? `
                                                                    <img src="${window.getPhotoHtmlSrc ? window.getPhotoHtmlSrc(livecamFrames[st.id + '_' + activeExam.id] || studentPhoto) : ''}" alt="Snapshot" class="w-full h-full object-cover opacity-80">
                                                                    <div class="absolute inset-0 bg-slate-950/40"></div>
                                                                ` : `
                                                                    <div class="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-slate-900">
                                                                        <i class="fa-solid fa-video text-emerald-400 animate-pulse text-3xl mb-2"></i>
                                                                    </div>
                                                                `}
                                                                <div class="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 bg-slate-900/85 backdrop-blur-md text-emerald-300 border border-emerald-500/30 text-[10px] font-bold rounded-full flex items-center space-x-1.5 shadow-lg">
                                                                    <i class="fa-solid fa-circle-notch fa-spin text-emerald-400"></i>
                                                                    <span>Menghubungkan Video Live...</span>
                                                                </div>
                                                            </div>
                                                        ` : `
                                                            <div class="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-slate-900">
                                                                <i class="fa-solid fa-video text-slate-600 text-4xl mb-2"></i>
                                                                <span class="text-xs font-bold text-slate-500">${isForceDone ? 'Force Finish' : (isDone ? 'Selesai' : 'Belum Mulai')}</span>
                                                            </div>
                                                        `) : `
                                                            ${studentPhoto ? `
                                                                <img src="${window.getPhotoHtmlSrc ? window.getPhotoHtmlSrc(studentPhoto) : ''}" alt="Foto Absen" class="w-full h-full object-cover">
                                                            ` : `
                                                                <div class="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-slate-900">
                                                                    <div class="w-14 h-14 rounded-full bg-slate-800 border-2 border-slate-700 flex items-center justify-center text-slate-300 text-xl font-bold uppercase mb-2 shadow">
                                                                        ${st.name ? st.name.charAt(0) : '?'}
                                                                    </div>
                                                                    <span class="text-xs text-slate-300 font-bold">${st.name}</span>
                                                                    <span class="text-[10px] text-slate-400 mt-1 bg-slate-800/80 px-2 py-0.5 rounded-full border border-slate-700">Foto Absen Siswa</span>
                                                                </div>
                                                            `}
                                                        `}
                                                        <!-- Subtle gradient overlay for card readability -->
                                                        <div class="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/30 to-slate-950/70 pointer-events-none"></div>
                                                    </div>

                                                    <!-- Floating Card Content Overlay (z-10) -->
                                                    <div class="relative z-10 p-4 flex flex-col justify-between h-full space-y-3 min-h-[300px]">
                                                        <!-- Top Bar: Student Name (Left) & Corner Badges (Right) -->
                                                        <div class="flex justify-between items-start gap-2">
                                                            <div class="bg-slate-950/85 backdrop-blur-md px-3 py-1.5 rounded-2xl border border-white/10 shadow-md max-w-[65%] flex items-center space-x-2">
                                                                <span id="monitor-hb-${st.id}" title="Indikator Komunikasi Siswa" class="w-2 h-2 rounded-full bg-emerald-400 ${isActive ? 'opacity-100' : 'opacity-30'} transition-all duration-300 shrink-0"></span>
                                                                <div class="min-w-0">
                                                                    <span class="text-xs text-emerald-300 font-bold block truncate" title="${st.name}">${st.name}</span>
                                                                    <span class="text-[10px] text-slate-300 font-mono block truncate">NIS: ${st.nis || '-'}</span>
                                                                </div>
                                                            </div>

                                                            <!-- Notifikasi Pojok -->
                                                            <div id="monitor-corner-${st.id}" class="flex items-center space-x-1.5">
                                                                ${isCurrentlyOutOfTab ? `
                                                                    <span id="monitor-tab-badge-${st.id}" title="Keluar Tab (${tabSwitches}x)" class="min-w-7 h-7 px-2 rounded-full bg-rose-600 text-white flex items-center justify-center gap-1 text-[10px] font-black shadow-lg animate-pulse backdrop-blur-md border border-rose-400">
                                                                        <i class="fa-solid fa-triangle-exclamation"></i><span>${tabSwitches}</span>
                                                                    </span>
                                                                ` : (tabSwitches > 0 ? `
                                                                    <span id="monitor-tab-badge-${st.id}" title="Total Keluar Tab: ${tabSwitches}x" class="min-w-7 h-7 px-2 rounded-full bg-rose-600 text-white flex items-center justify-center gap-1 text-[10px] font-black shadow backdrop-blur-md border border-rose-400">
                                                                        <i class="fa-solid fa-triangle-exclamation"></i><span>${tabSwitches}</span>
                                                                    </span>
                                                                ` : '')}

                                                                <!-- Status Icon Badge -->
                                                                <span id="monitor-status-icon-${st.id}" class="monitor-status-badge w-7 h-7 rounded-full flex items-center justify-center text-xs shadow-lg backdrop-blur-md ${isBlocked ? 'bg-rose-600 text-white border border-rose-400' : (isForceDone ? 'bg-amber-600 text-white border border-amber-400' : (isActive ? 'bg-emerald-500 text-slate-900 font-bold animate-pulse border border-emerald-300' : (isDone ? 'bg-emerald-800 text-emerald-200' : 'bg-slate-900/80 text-slate-300 border border-white/10')))}">
                                                                    <i class="fa-solid ${isBlocked ? 'fa-ban' : (isForceDone ? 'fa-flag-checkered' : (isActive ? 'fa-circle-dot' : (isDone ? 'fa-check' : 'fa-clock')))}"></i>
                                                                </span>
                                                            </div>
                                                        </div>

                                                        <!-- Space Filler & Blocked Status -->
                                                        <div id="monitor-blocked-filler-${st.id}" class="my-auto monitor-blocked-filler">
                                                            ${isBlocked ? `<span class="px-2.5 py-1 bg-rose-600 text-white text-[10px] font-bold rounded-full shadow-lg border border-rose-400">Diblokir</span>` : ''}
                                                        </div>

                                                        <!-- Bottom Section: Progress Bar & Buttons -->
                                                        <div class="space-y-2 bg-slate-950/85 backdrop-blur-md p-3 rounded-2xl border border-white/10 shadow-lg">
                                                            <div id="monitor-progress-${st.id}">
                                                                ${progressHtml}
                                                            </div>

                                                            <div id="monitor-actions-${st.id}" class="flex gap-2 pt-1">
                                                                <button type="button" title="${isBlocked ? 'Unblock Siswa' : 'Blokir Siswa'}" onclick="event.stopPropagation(); toggleBlockStudent('${activeExam.id}', '${st.id}')" class="flex-1 py-2 rounded-xl text-xs font-semibold ${isBlocked ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : 'bg-rose-600 hover:bg-rose-700 text-white'} shadow flex items-center justify-center gap-1.5 cursor-pointer transition">
                                                                    <i class="fa-solid ${isBlocked ? 'fa-user-check' : 'fa-ban'}"></i>
                                                                    ${isBlocked ? '<span class="text-[10px] font-bold">Unblok</span>' : ''}
                                                                </button>
                                                                <button type="button" id="monitor-live-btn-${st.id}" title="Buka Spotlight Video Live" onclick="event.stopPropagation(); focusStudentLivecam('${st.id}')" style="${adminSpotlightEnabled && isActive && !isDone && !isBlocked ? '' : 'display:none'}" class="flex-1 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-white border border-white/10 shadow flex items-center justify-center cursor-pointer transition">
                                                                    <i class="fa-solid fa-video"></i>
                                                                </button>
                                                                <button type="button" title="Kirim Pesan" onclick="event.stopPropagation(); openSendMessageModal('${activeExam.id}', '${st.id}')" class="flex-1 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow flex items-center justify-center cursor-pointer transition">
                                                                    <i class="fa-solid fa-comment-dots"></i>
                                                                </button>
                                                                ${(isActive && !isDone) ? `
                                                                <button type="button" title="Force Finish Siswa" onclick="event.stopPropagation(); confirmAdminForceSubmitExam('${st.id}', '${activeExam.id}')" class="flex-1 py-2 rounded-xl text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white shadow flex items-center justify-center cursor-pointer transition">
                                                                    <i class="fa-solid fa-flag-checkered"></i>
                                                                </button>
                                                                ` : ''}
                                                            </div>
                                                        </div>
                                                    </div>
                                                </div>
                                            `;
                                        }).join('')}
                                    </div>
                                `}
                            </div>
                        `;
                    })()}
                </div>
            ` : `
                <div class="space-y-6">
                    <!-- Section Header -->
                    <div class="bg-white p-6 rounded-3xl shadow-sm border border-slate-100 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                        <div>
                            <h3 class="font-extrabold text-lg text-slate-800">Evaluasi Hasil & Koreksi Nilai</h3>
                            <p class="text-xs text-slate-400 mt-0.5">Koreksi lembar jawaban siswa, input nilai, dan cetak laporan hasil.</p>
                        </div>
                        <div class="flex items-center gap-2 bg-slate-100 p-1.5 rounded-2xl">
                                                        <button type="button" onclick="appState.evaluasiMode = 'cbt'; renderAssessmentModule(document.getElementById('view-container'), 'evaluasi', appState.evaluasiSelectedExamId || null);" class="px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer flex items-center gap-1.5 ${(!appState.evaluasiMode || appState.evaluasiMode === 'cbt') ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-900'}">
                                <i class="fa-solid fa-laptop text-indigo-600"></i> <span>Ujian CBT</span>
                            </button>
                            <button type="button" onclick="appState.evaluasiMode = 'lkpd'; renderAssessmentModule(document.getElementById('view-container'), 'evaluasi', null);" class="px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer flex items-center gap-1.5 ${appState.evaluasiMode === 'lkpd' ? 'bg-emerald-600 text-white shadow-sm' : 'text-slate-500 hover:text-slate-900'}">
                                <i class="fa-solid fa-file-pen text-amber-400"></i> <span>Lembar Kerja (LKPD)</span>
                            </button>
                        </div>
                    </div>

                    ${appState.evaluasiMode === 'lkpd' ? `
                        <div id="lkpd-evaluation-container" class="w-full"></div>
                    ` : `
                        <!-- Filter Toolbar -->
                        <div class="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-sm space-y-4 max-w-4xl mx-auto">
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                            <div>
                                <label class="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">Saringan Waktu Jadwal</label>
                                <select id="eval-exam-date-filter" onchange="appState.evaluasiExamDateFilter = this.value; applyEvaluasiExamFilter()" class="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500 text-slate-700">
                                    <option value="today" ${(appState.evaluasiExamDateFilter || '30d') === 'today' ? 'selected' : ''}>Hari Ini</option>
                                    <option value="7d" ${(appState.evaluasiExamDateFilter || '30d') === '7d' ? 'selected' : ''}>7 Hari Terakhir</option>
                                    <option value="30d" ${(appState.evaluasiExamDateFilter || '30d') === '30d' ? 'selected' : ''}>30 Hari Terakhir</option>
                                    <option value="semester" ${(appState.evaluasiExamDateFilter || '30d') === 'semester' ? 'selected' : ''}>Semester Ini</option>
                                    <option value="all" ${(appState.evaluasiExamDateFilter || '30d') === 'all' ? 'selected' : ''}>Semua Jadwal</option>
                                </select>
                            </div>
                            <div>
                                <label class="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">Cari Jadwal Ujian</label>
                                <div class="relative">
                                    <input type="text" id="eval-exam-search-input" oninput="appState.evaluasiExamSearch = this.value; applyEvaluasiExamFilter()" value="${assessmentEscapeAttr(appState.evaluasiExamSearch || '')}" placeholder="Ketik nama ujian / mapel..." class="w-full pl-9 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500 text-slate-700">
                                    <i class="fa-solid fa-magnifying-glass absolute left-3 top-3 text-slate-400 text-xs"></i>
                                </div>
                            </div>
                        </div>
                        <div class="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div>
                                <label class="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">1. Pilih Rombel / Kelas</label>
                                <select id="eval-class-select" onchange="onEvaluasiFilterChange()" class="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500 text-slate-700">
                                    <option value="">-- Pilih Kelas --</option>
                                    ${appState.classes.map(c => `<option value="${assessmentEscapeAttr(c.id)}" ${String(appState.evaluasiSelectedClassId) === String(c.id) ? 'selected' : ''}>${assessmentEscapeHtml(c.name)}</option>`).join('')}
                                </select>
                            </div>
                            <div>
                                <label class="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">2. Pilih Jadwal Ujian CBT</label>
                                <select id="eval-exam-select" onchange="onEvaluasiFilterChange()" class="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500 text-slate-700">
                                    <option value="">-- Pilih Jadwal Ujian --</option>
                                    ${evaluasiExamOptions.map(e => `<option value="${assessmentEscapeAttr(e.id)}" data-date="${assessmentEscapeAttr(e.date || '')}" data-search="${assessmentEscapeAttr(((e.title || '') + ' ' + (e.subject || '')).toLowerCase())}" data-classes="${assessmentEscapeAttr(((e.classes || []).join('|')))}" ${String(appState.evaluasiSelectedExamId) === String(e.id) ? 'selected' : ''}>${assessmentEscapeHtml(e.title)}</option>`).join('')}
                                </select>
                            </div>
                            <div>
                                <label class="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">3. Cari Nama / NIS Siswa</label>
                                <div class="relative">
                                    <input type="text" id="eval-search-student-input" onkeyup="filterEvaluasiStudentTable()" placeholder="Ketik nama / NIS siswa..." class="w-full pl-9 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500 text-slate-700">
                                    <i class="fa-solid fa-magnifying-glass absolute left-3 top-3 text-slate-400 text-xs"></i>
                                </div>
                            </div>
                        </div>
                    </div>

                    <!-- List of Students and Grading Panel -->
                    ${(() => {
                        const classId = appState.evaluasiSelectedClassId;
                        const examId = appState.evaluasiSelectedExamId;
                        if (!classId || !examId) {
                            return `
                                <div class="bg-white p-12 rounded-3xl border border-slate-100 text-center space-y-3 max-w-xl mx-auto shadow-sm">
                                    <div class="w-16 h-16 bg-slate-50 text-slate-400 rounded-full flex items-center justify-center mx-auto text-xl">
                                        <i class="fa-solid fa-folder-open"></i>
                                    </div>
                                    <h4 class="font-bold text-slate-700 text-sm">Pilih Kelas & Jadwal Ujian</h4>
                                    <p class="text-xs text-slate-400 max-w-sm mx-auto leading-relaxed">Silakan gunakan pilihan kelas dan jadwal ujian di atas untuk membuka lembar evaluasi siswa.</p>
                                </div>
                            `;
                        }

                        // Ensure realistic mock data is populated for seamless UX
                        ensureEvaluasiDataPopulated(classId, examId);

                        const cls = appState.classes.find(c => String(c.id) === String(classId));
                        const ex = appState.exams.find(e => String(e.id) === String(examId));
                        
                        if (!cls || !ex) {
                            return `
                                <div class="bg-white p-12 rounded-3xl border border-slate-100 text-center space-y-3 max-w-xl mx-auto shadow-sm">
                                    <div class="w-16 h-16 bg-rose-50 text-rose-500 rounded-full flex items-center justify-center mx-auto text-xl">
                                        <i class="fa-solid fa-triangle-exclamation"></i>
                                    </div>
                                    <h4 class="font-bold text-slate-700 text-sm">Data Ujian / Kelas Tidak Ditemukan</h4>
                                    <p class="text-xs text-slate-400 max-w-sm mx-auto leading-relaxed">Silakan pilih kelas dan jadwal ujian lain dari menu di atas.</p>
                                </div>
                            `;
                        }

                        const clsStudents = appState.students.filter(st => String(st.classId) === String(classId));
                        const grades = JSON.parse(localStorage.getItem('madrasah_student_exam_grades')) || {};
                        const completedMap = appState.completedExams || JSON.parse(localStorage.getItem('madrasah_completed_exams') || '{}') || {};
                        const forceFinishedMap = appState.forceFinishedExams || JSON.parse(localStorage.getItem('madrasah_force_finished_exams') || '{}') || {};
                        const activeSessions = appState.activeExamSessions || JSON.parse(localStorage.getItem('madrasah_active_exam_sessions') || '{}') || {};
                        const storedAnswers = appState.studentExamAnswers || JSON.parse(localStorage.getItem('madrasah_student_exam_answers') || '{}') || {};
                        const evaluasiSummary = appState.evaluasiMonitorSummary &&
                            String(appState.evaluasiMonitorSummary.examId) === String(examId)
                                ? appState.evaluasiMonitorSummary
                                : null;
                        const evaluasiSummaryStudents = evaluasiSummary?.studentsById || {};

                        // Check if exam has essay questions once per exam, never once per student.
                        let questions = getExamQuestions(ex);
                        const hasEssay = questions.some(q => q.type === 'esay' || q.type === 'essay');
                        const evalCols = evaluasiScoreColumns(ex);

                        // EVALUASI_LIVE_PATCH_V1: konteks baris tabel dipakai bersama
                        // oleh gambar ulang penuh dan tambal per baris.
                        const evaluasiTableCtx = { clsStudents, examId, ex, hasEssay, evaluasiSummaryStudents, grades, forceFinishedMap, completedMap, activeSessions, storedAnswers };
                        const { working: countWorking, selesai: countSelesai, force: countForceFinish, belum: countBelumMulai } = evaluasiSummaryCounts(evaluasiTableCtx);



                        return `
                            <div class="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden space-y-6 p-6">
                                <!-- Top Action Panel -->
                                <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-slate-50 border border-slate-200/60 p-4 rounded-2xl">
                                    <div class="space-y-1">
                                        <h4 class="font-bold text-slate-800 text-sm flex items-center gap-2">
                                            <span>Tindakan Evaluasi Kelas</span>
                                            <span class="text-[10px] font-semibold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full border border-emerald-300">Live Sync</span>
                                        </h4>
                                        <p class="text-[10px] text-slate-400 font-medium">Lakukan pengoreksian lembar jawaban esai, refresh nilai, force finish, atau ekspor laporan PDF / Excel</p>
                                    </div>
                                    <div class="flex flex-wrap gap-2">
                                        <!-- Refresh Nilai -->
                                        <button type="button" onclick="refreshEvaluasiData('${classId}', '${examId}')" class="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-md shadow-blue-600/10 transition cursor-pointer" title="Perbarui Data Nilai Tanpa Keluar Halaman">
                                            <i class="fa-solid fa-rotate"></i><span>Refresh Nilai</span>
                                        </button>
                                        <!-- Import ke Nilai Harian -->
                                        <button type="button" onclick="openImportToHarianModal('${classId}', '${examId}')" class="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-md shadow-indigo-600/10 transition cursor-pointer" title="Impor nilai evaluasi ini ke rekap Nilai Harian siswa">
                                            <i class="fa-solid fa-file-import"></i><span>Import ke Harian</span>
                                        </button>
                                        <!-- Cetak Nilai PDF -->
                                        <button type="button" onclick="cetakNilaiEvaluasi()" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-md shadow-emerald-600/10 transition cursor-pointer">
                                            <i class="fa-solid fa-file-pdf"></i><span>Cetak PDF</span>
                                        </button>
                                        <label class="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 bg-white/70 border border-slate-200 rounded-xl px-2.5 py-2 cursor-pointer select-none" title="Tambahkan kolom Keterangan: jumlah keluar tab saat ujian">
                                            <input type="checkbox" id="evx-ket-toggle" class="w-3.5 h-3.5 text-teal-600 rounded cursor-pointer" ${evaluasiKetColumnStored() ? 'checked' : ''} onchange="evaluasiSaveKetColumn(this.checked)"/>
                                            <span>Ket. keluar tab</span>
                                        </label>
                                        <!-- Cetak Nilai Excel -->
                                        <button type="button" onclick="exportNilaiExcelEvaluasi()" class="px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-md shadow-teal-600/10 transition cursor-pointer">
                                            <i class="fa-solid fa-file-excel"></i><span>Ekspor Excel (.xlsx)</span>
                                        </button>
                                        <!-- Cetak Jawaban -->
                                        <button type="button" onclick="openCetakJawabanModal()" class="px-4 py-2 bg-slate-700 hover:bg-slate-800 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-md shadow-slate-700/10 transition cursor-pointer">
                                            <i class="fa-solid fa-download"></i><span>Download Jawaban</span>
                                        </button>
                                    </div>
                                </div>


                      <!-- Bulk Actions for Selected Students -->
                      <div id="evaluasi-bulk-actions" class="bg-indigo-50/70 border border-indigo-200/80 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                          <div class="flex items-center gap-3">
                              <div class="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
                                  <i class="fa-solid fa-list-check"></i>
                              </div>
                              <div>
                                  <p class="font-extrabold text-indigo-950 text-xs">Proses Siswa Terpilih</p>
                                  <p class="text-[10px] text-indigo-700"><span id="evaluasi-selected-count" class="font-black">${evaluasiGetSelection().size}</span> siswa dipilih. Centang siswa pada tabel atau gunakan Pilih Semua.</p>
                              </div>
                          </div>
                          <div class="flex flex-wrap gap-2">
                              <button type="button" data-evaluasi-bulk onclick="bulkResetEvaluasiSelected()" class="px-3 py-2 bg-slate-700 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl font-bold text-[10px] flex items-center gap-1.5 transition" ${evaluasiGetSelection().size === 0 ? 'disabled' : ''}>
                                  <i class="fa-solid fa-rotate-left"></i><span>Reset Ujian</span>
                              </button>
                              <button type="button" data-evaluasi-bulk onclick="bulkForceFinishEvaluasiSelected()" class="px-3 py-2 bg-amber-500 hover:bg-amber-600 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl font-bold text-[10px] flex items-center gap-1.5 transition" ${evaluasiGetSelection().size === 0 ? 'disabled' : ''}>
                                  <i class="fa-solid fa-flag-checkered"></i><span>Force Finish</span>
                              </button>
                              <button type="button" data-evaluasi-bulk onclick="bulkReopenEvaluasiSelected()" class="px-3 py-2 bg-sky-600 hover:bg-sky-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl font-bold text-[10px] flex items-center gap-1.5 transition" ${evaluasiGetSelection().size === 0 ? 'disabled' : ''} title="Buka kembali ujian siswa terpilih dengan tambahan waktu, jawaban tersimpan tetap ada">
                                  <i class="fa-solid fa-clock-rotate-left"></i><span>Buka Kembali</span>
                              </button>
                              ${hasEssay ? `
                              <button type="button" data-evaluasi-bulk onclick="bulkKoreksiEvaluasiSelected('keyword')" class="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl font-bold text-[10px] flex items-center gap-1.5 transition" ${evaluasiGetSelection().size === 0 ? 'disabled' : ''}>
                                  <i class="fa-solid fa-calculator"></i><span>Koreksi Non-AI</span>
                              </button>
                              <button type="button" data-evaluasi-bulk onclick="bulkKoreksiEvaluasiSelected('ai')" class="px-3 py-2 bg-purple-600 hover:bg-purple-700 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl font-bold text-[10px] flex items-center gap-1.5 transition" ${evaluasiGetSelection().size === 0 ? 'disabled' : ''}>
                                  <i class="fa-solid fa-wand-magic-sparkles"></i><span>Koreksi AI</span>
                              </button>
                              ` : ''}
                              <button type="button" data-evaluasi-bulk onclick="downloadSelectedEvaluasiAnswers()" class="px-3 py-2 bg-indigo-700 hover:bg-indigo-800 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl font-bold text-[10px] flex items-center gap-1.5 transition" ${evaluasiGetSelection().size === 0 ? 'disabled' : ''}>
                                  <i class="fa-solid fa-download"></i><span>Download Jawaban</span>
                              </button>
                              <button type="button" data-evaluasi-bulk onclick="evaluasiClearSelection(); renderAssessmentModule(document.getElementById('view-container'), 'evaluasi', appState.evaluasiSelectedExamId || null)" class="px-3 py-2 bg-white hover:bg-indigo-100 disabled:opacity-40 disabled:cursor-not-allowed text-indigo-800 border border-indigo-200 rounded-xl font-bold text-[10px] flex items-center gap-1.5 transition" ${evaluasiGetSelection().size === 0 ? 'disabled' : ''}>
                                  <i class="fa-solid fa-xmark"></i><span>Batal Pilih</span>
                              </button>
                          </div>
                      </div>

                                <!-- Summary Cards -->
                                <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                                    <div class="bg-blue-50/60 border border-blue-200/80 rounded-2xl p-3.5 flex items-center justify-between">
                                        <div>
                                            <p class="text-[10px] font-semibold text-blue-600 uppercase tracking-wider">Sedang Mengerjakan</p>
                                            <p class="text-xl font-extrabold text-blue-800 mt-0.5"><span data-eval-count="working">${countWorking}</span> <span class="text-xs font-normal text-blue-600">siswa</span></p>
                                        </div>
                                        <div class="w-9 h-9 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center text-sm shadow-xs">
                                            <i class="fa-solid fa-spinner animate-spin"></i>
                                        </div>
                                    </div>
                                    <div class="bg-emerald-50/60 border border-emerald-200/80 rounded-2xl p-3.5 flex items-center justify-between">
                                        <div>
                                            <p class="text-[10px] font-semibold text-emerald-600 uppercase tracking-wider">Selesai (Normal)</p>
                                            <p class="text-xl font-extrabold text-emerald-800 mt-0.5"><span data-eval-count="selesai">${countSelesai}</span> <span class="text-xs font-normal text-emerald-600">siswa</span></p>
                                        </div>
                                        <div class="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center text-sm shadow-xs">
                                            <i class="fa-solid fa-circle-check"></i>
                                        </div>
                                    </div>
                                    <div class="bg-amber-50/60 border border-amber-200/80 rounded-2xl p-3.5 flex items-center justify-between">
                                        <div>
                                            <p class="text-[10px] font-semibold text-amber-700 uppercase tracking-wider">Force Finish (Admin)</p>
                                            <p class="text-xl font-extrabold text-amber-800 mt-0.5"><span data-eval-count="force">${countForceFinish}</span> <span class="text-xs font-normal text-amber-700">siswa</span></p>
                                        </div>
                                        <div class="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center text-sm shadow-xs">
                                            <i class="fa-solid fa-flag-checkered"></i>
                                        </div>
                                    </div>
                                    <div class="bg-slate-50 border border-slate-200/80 rounded-2xl p-3.5 flex items-center justify-between">
                                        <div>
                                            <p class="text-[10px] font-semibold text-slate-500 uppercase tracking-wider">Belum Mulai</p>
                                            <p class="text-xl font-extrabold text-slate-700 mt-0.5"><span data-eval-count="belum">${countBelumMulai}</span> <span class="text-xs font-normal text-slate-500">siswa</span></p>
                                        </div>
                                        <div class="w-9 h-9 rounded-xl bg-slate-200/80 text-slate-600 flex items-center justify-center text-sm shadow-xs">
                                            <i class="fa-solid fa-clock"></i>
                                        </div>
                                    </div>
                                </div>

                                <!-- Student List Table -->
                                <div class="overflow-x-auto">
                                    <table id="evaluasi-student-table" data-eval-exam-id="${examId}" data-eval-class-id="${classId}" class="w-full text-xs text-left text-slate-600">
                                        <thead class="text-[10px] uppercase tracking-wider text-slate-400 bg-slate-50/60 border-b">
                                            <tr>
                                                <th class="px-3 py-3.5 font-bold text-center w-10">
                                                    <input type="checkbox" id="evaluasi-select-all" onchange="evaluasiToggleSelectAll(this.checked)" class="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer" title="Pilih semua siswa yang sedang terlihat">
                                                </th>
                                                <th class="px-4 py-3.5 font-bold text-center w-12">No</th>
                                                <th class="px-4 py-3.5 font-bold">Nama Siswa</th>
                                                <th class="px-4 py-3.5 font-bold text-center w-28">NIS</th>
                                                <th class="px-4 py-3.5 font-bold text-center w-36">Status</th>
                                                ${evalCols.showPg ? `<th class="px-4 py-3.5 font-bold text-center w-36">Nilai PG (${evalCols.weightPg}%)</th>` : ''}
                                                ${evalCols.showEssay ? `<th class="px-4 py-3.5 font-bold text-center w-32">Nilai Esay (${evalCols.weightEssay}%)</th>` : ''}
                                                <th class="px-4 py-3.5 font-bold text-center w-28 bg-emerald-50/40 text-emerald-800">Nilai Akhir</th>
                                                <th class="px-4 py-3.5 font-bold text-center w-32">Aksi</th>
                                            </tr>
                                        </thead>
                                        <tbody class="divide-y divide-slate-100">
                        ${evaluasiStudentTableRowsHTML(evaluasiTableCtx)}

                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        `;
                    })()}
                </div>
                `}
            `}
        </div>
    `;

    if (currentTab === 'lkpd') {
        const lkpdWrapper = document.getElementById('lkpd-tab-wrapper');
        if (lkpdWrapper && typeof window.renderLkpdCardsView === 'function') {
            window.renderLkpdCardsView(lkpdWrapper);
        }
    }

    if (currentTab === 'monitoring' && appState.activeMonitoringLkpdId) {
        const monContainer = document.getElementById('lkpd-monitoring-container');
        if (monContainer && typeof window.renderLkpdMonitoringSection === 'function') {
            window.renderLkpdMonitoringSection(monContainer, appState.activeMonitoringLkpdId);
        }
    }

    if (currentTab === 'evaluasi' && appState.evaluasiMode === 'lkpd') {
        const evalContainer = document.getElementById('lkpd-evaluation-container');
        if (evalContainer && typeof window.renderLkpdEvaluationSection === 'function') {
            window.renderLkpdEvaluationSection(evalContainer, appState.activeEvaluationLkpdId || null);
        }
    }

    if (currentTab === 'monitoring' && appState.activeMonitoringExamId) {
        setTimeout(() => {
            if (typeof window.refreshMonitoringState === 'function') {
                window.refreshMonitoringState(appState.activeMonitoringExamId).catch(err => console.warn("Auto-monitoring state sync failed:", err));
            }
        }, 50);
    }

    // SCROLL_PRESERVE_V1: pulihkan scroll bila tab yang sama digambar ulang (update otomatis).
    if (_prevSubTab === activeSubTab && (_prevScrollY > 0 || _prevContainerScroll > 0)) {
        requestAnimationFrame(() => {
            try {
                if (container) container.scrollTop = _prevContainerScroll;
                window.scrollTo(0, _prevScrollY);
            } catch (_) {}
        });
    }
}

let tempExamClasses = [];

function openExamModal(editId = null, eventId = null) {
    if (editId) {
        renderExamModalForm(editId, eventId);
        return;
    }

    const tokenBalance = (typeof window.getActiveMadrasahTokenBalance === 'function')
        ? window.getActiveMadrasahTokenBalance()
        : ((appState.currentUser && appState.currentUser.cbtTokenBalance) || 0);

    const modal = document.getElementById('modal-container');
    if (!modal) return;

    // 1. If Token is 0, BLOCK and show popup warning
    if (tokenBalance <= 0) {
        modal.innerHTML = `
            <div class="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/60 backdrop-blur-sm p-4 overflow-y-auto animate-in fade-in duration-200">
                <div class="bg-white w-full max-w-md rounded-3xl shadow-2xl p-6 sm:p-7 space-y-5 text-center border border-rose-100 my-8">
                    <div class="w-16 h-16 bg-rose-100 text-rose-600 rounded-3xl flex items-center justify-center text-3xl mx-auto shadow-inner">
                        <i class="fa-solid fa-ban"></i>
                    </div>
                    <div class="space-y-2">
                        <span class="px-3 py-1 bg-rose-50 border border-rose-200 text-rose-700 font-extrabold rounded-xl text-xs uppercase tracking-wider inline-block">Saldo: 0 Token</span>
                        <h3 class="text-lg font-bold text-slate-800">Saldo Token Ujian Kosong</h3>
                        <p class="text-xs text-slate-600 leading-relaxed">
                            Anda tidak dapat membuat jadwal ujian baru karena saldo token madrasah Anda kosong (<strong class="text-rose-600 font-bold">0 Token</strong>). 
                            Setiap pembuatan 1 jadwal ujian CBT membutuhkan <strong class="text-slate-800">1 Token Ujian</strong>.
                        </p>
                    </div>
                    <div class="bg-amber-50 border border-amber-200/80 rounded-2xl p-3.5 text-xs text-amber-900 text-left flex items-start gap-2.5">
                        <i class="fa-solid fa-lightbulb text-amber-600 text-sm mt-0.5"></i>
                        <span>Silakan ajukan <strong>Top-Up Token</strong> sekarang. Permintaan akan langsung dikonfirmasi oleh Super Admin (Bos).</span>
                    </div>
                    <div class="flex gap-2 pt-2">
                        <button type="button" onclick="closeModal()" class="flex-1 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-2xl transition">
                            Tutup
                        </button>
                        <button type="button" onclick="closeModal(); if (typeof openTopUpTokenModal === 'function') openTopUpTokenModal();" class="flex-1 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-bold text-xs rounded-2xl shadow-md transition flex items-center justify-center gap-1.5 cursor-pointer">
                            <i class="fa-solid fa-cart-plus"></i> <span>Top-Up Sekarang</span>
                        </button>
                    </div>
                </div>
            </div>
        `;
        return;
    }

    // 2. If Token > 0, show Early Confirmation Popup
    modal.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
            <div class="bg-white w-full max-w-md rounded-3xl shadow-2xl p-6 sm:p-7 space-y-5 border border-amber-100">
                <div class="flex items-center gap-3.5 border-b border-slate-100 pb-4">
                    <div class="w-12 h-12 bg-amber-100 text-amber-700 rounded-2xl flex items-center justify-center text-xl font-black">
                        <i class="fa-solid fa-coins"></i>
                    </div>
                    <div>
                        <h3 class="text-base font-bold text-slate-800">Peringatan Konsumsi Token</h3>
                        <p class="text-xs text-slate-500">Konfirmasi Pembuatan Jadwal Ujian CBT</p>
                    </div>
                </div>
                <div class="bg-amber-50/70 border border-amber-200 rounded-2xl p-4 space-y-2.5">
                    <div class="flex justify-between items-center text-xs pb-2 border-b border-amber-200/60">
                        <span class="text-slate-600 font-medium">Saldo Token Anda Saat Ini:</span>
                        <span class="font-black text-amber-950 px-2 py-0.5 bg-amber-200/70 rounded-lg">${tokenBalance} Token</span>
                    </div>
                    <div class="flex justify-between items-center text-xs pb-2 border-b border-amber-200/60">
                        <span class="text-slate-600 font-medium">Biaya Pembuatan Jadwal:</span>
                        <span class="font-bold text-rose-600">-1 Token</span>
                    </div>
                    <div class="flex justify-between items-center text-xs font-bold">
                        <span class="text-slate-700">Sisa Token Setelah Dibuat:</span>
                        <span class="font-black text-emerald-700">${tokenBalance - 1} Token</span>
                    </div>
                </div>
                <p class="text-xs text-slate-600 leading-relaxed">
                    Membuat 1 jadwal ujian akan memotong <strong>1 token</strong> secara otomatis saat jadwal disimpan. Apakah Anda ingin melanjutkan ke formulir pembuatan jadwal?
                </p>
                <div class="flex gap-2 pt-2">
                    <button type="button" onclick="closeModal()" class="flex-1 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-2xl transition">
                        Batal
                    </button>
                    <button type="button" onclick="renderExamModalForm(null, '${eventId || ''}')" class="flex-1 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-bold text-xs rounded-2xl shadow-md transition flex items-center justify-center gap-1.5 cursor-pointer">
                        <span>Lanjutkan Buat Jadwal</span> <i class="fa-solid fa-arrow-right text-xs"></i>
                    </button>
                </div>
            </div>
        </div>
    `;
}

function renderExamModalForm(editId = null, eventId = null) {
    const modal = document.getElementById('modal-container');
    if (!modal) return;
    const subjects = appState.subjects || [];
    const classes = appState.classes || [];
    let questionBankGroups = Array.isArray(appState.questionBankGroups) ? [...appState.questionBankGroups] : [];
    if (questionBankGroups.length === 0 && Array.isArray(appState.questionBank)) {
        const uniqueCodes = Array.from(new Set(appState.questionBank.map(q => q && q.code).filter(Boolean)));
        uniqueCodes.forEach(c => {
            questionBankGroups.push({ code: c, subjectId: '', classId: '' });
        });
    }
    if (questionBankGroups.length === 0 && typeof window.loadQuestionBankFromServer === 'function' && !appState._questionBankLoaded && !appState._examBankReloadPending) {
        appState._examBankReloadPending = true;
        window.loadQuestionBankFromServer().finally(() => {
            appState._examBankReloadPending = false;
            if (document.getElementById('modal-container')) renderExamModalForm(editId, eventId);
        });
    }
    
    let ex = null;
    if (editId) {
        ex = appState.exams.find(e => String(e.id) === String(editId));
    }
    
    tempExamClasses = ex ? [...(ex.classes || [])] : [];
    window._examBankCodeOptions = null; // QB_COLLECTIONS_V1
    const bankCollections = Array.isArray(appState.questionBankCollections) ? appState.questionBankCollections : [];
    const examBankGroup = ex ? questionBankGroups.find(bg => String(bg.code) === String(ex.bankCode || '')) : null;
    const preselectedCollectionId = examBankGroup ? String(examBankGroup.collectionId || '') : '';
    
    const defaultDate = new Date().toISOString().split('T')[0];

    modal.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/50 backdrop-blur-sm p-4 overflow-y-auto">
            <div class="bg-white w-full max-w-lg rounded-3xl shadow-2xl p-6 space-y-4 my-8 max-h-none sm:max-h-none overflow-visible">
                <div class="flex justify-between items-center shrink-0"><h3 class="font-bold text-slate-800">${ex ? 'Edit Jadwal Ujian CBT' : 'Buat Jadwal Ujian CBT'}</h3><button type="button" onclick="closeModal()"><i class="fa-solid fa-xmark"></i></button></div>
                <form onsubmit="saveExam(event)" class="space-y-3 text-xs sm:text-sm">
                    <input type="hidden" id="ex-edit-id" value="${assessmentEscapeAttr(editId || '')}">
                    <div>
                        <label class="block text-xs uppercase text-slate-500 mb-1">Pilih Event Ujian</label>
                        <select id="ex-event-id" class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl text-xs font-semibold focus:ring-2 focus:ring-indigo-500">
                            ${(appState.exams || []).filter(e => e.recordType === 'EVENT').map(ev => {
                                const isSel = (eventId && String(eventId) === String(ev.id)) || (ex && String(ex.eventId) === String(ev.id)) || (!eventId && !ex && ev.id === 'EV_HARIAN');
                                return `<option value="${assessmentEscapeAttr(ev.id)}" ${isSel ? 'selected' : ''}>${assessmentEscapeHtml(ev.title)}</option>`;
                            }).join('')}
                        </select>
                    </div>
                    <div><label class="block text-xs uppercase text-slate-500 mb-1">Nama Ujian</label><input type="text" id="ex-title" value="${assessmentEscapeAttr(ex ? ex.title : '')}" required class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl" placeholder="Contoh: UTS Fikih Semester Genap"></div>
                    
                    <div>
                        <label class="block text-xs uppercase text-slate-500 mb-1">Mata Pelajaran</label>
                        <select id="ex-subject" class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl" required>
                            ${subjects.map(s => `<option value="${assessmentEscapeAttr(s.name)}" ${ex && ex.subject === s.name ? 'selected' : ''}>${assessmentEscapeHtml(s.name)}</option>`).join('')}
                        </select>
                    </div>

                    <div>
                        <label class="block text-xs uppercase text-slate-500 mb-1">Pilih Kelas (Bisa Lebih Dari Satu)</label>
                        <div class="mb-2">
                            <select id="ex-class-dropdown" onchange="addExamClass(this.value)" class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl text-xs sm:text-sm cursor-pointer focus:ring-2 focus:ring-emerald-500">
                                <option value="">-- Pilih Kelas untuk Ditambahkan --</option>
                                <option value="ALL">Semua Kelas / Semua Tingkat</option>
                                ${buildGradeClassOptions(classes)}
                            </select>
                        </div>
                        <div id="ex-selected-classes-container" class="flex flex-wrap gap-2 p-3 bg-slate-50 rounded-2xl border min-h-[48px] items-center">
                            <span class="text-slate-400 text-xs italic">Belum ada kelas dipilih (Default: Semua Kelas)</span>
                        </div>
                    </div>

                    ${bankCollections.length > 0 ? `
                    <div>
                        <label class="block text-xs uppercase text-slate-500 mb-1">Grup Bank Soal</label>
                        <select id="ex-bank-collection" onchange="filterExamBankCodesByCollection()" class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl">
                            <option value="">Semua Grup</option>
                            ${bankCollections.map(c => `<option value="${assessmentEscapeAttr(c.id)}" ${preselectedCollectionId === String(c.id) ? 'selected' : ''}>${assessmentEscapeHtml(c.name)}</option>`).join('')}
                            <option value="NONE" ${ex && examBankGroup && !preselectedCollectionId ? 'selected' : ''}>(Tanpa Grup)</option>
                        </select>
                    </div>` : ''}
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label class="block text-xs uppercase text-slate-500 mb-1">Kode Bank Soal</label>
                            <select id="ex-bank-code" class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl" required>
                                ${questionBankGroups.length === 0 ? '<option value="">Belum ada kode bank soal</option>' : questionBankGroups.map(bg => {
                                    const subObj = subjects.find(s => String(s.id) === String(bg.subjectId));
                                    const label = subObj ? `${bg.code} (${subObj.name})` : bg.code;
                                    const safeValue = typeof window.escapeHtmlAttr === 'function' ? window.escapeHtmlAttr(String(bg.code || '')) : String(bg.code || '');
                                    const safeLabel = typeof window.escapeHtml === 'function' ? window.escapeHtml(String(label || '')) : String(label || '');
                                    const safeCollection = typeof window.escapeHtmlAttr === 'function' ? window.escapeHtmlAttr(String(bg.collectionId || '')) : String(bg.collectionId || '');
                                    return `<option value="${safeValue}" data-collection="${safeCollection}" ${ex && ex.bankCode === bg.code ? 'selected' : ''}>${safeLabel}</option>`;
                                }).join('')}
                            </select>
                        </div>
                        <div>
                            <label id="q-count-label" class="block text-xs uppercase text-slate-500 mb-1">Jumlah Soal${ex && ex.type === 'pilihan_dan_esay' ? ' Pilihan Ganda' : ''}</label>
                            <input type="number" id="ex-question-count" value="${ex && (ex.questionCount || ex.qCount) ? (ex.questionCount || ex.qCount) : ''}" min="1" placeholder="Kosongkan jika semua (misal: 10)" class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl">
                        </div>
                    </div>

                    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div><label class="block text-xs uppercase text-slate-500 mb-1">Durasi (Menit)</label><input type="number" id="ex-duration" value="${ex && ex.duration ? ex.duration : '60'}" min="5" required class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl"></div>
                        <div><label class="block text-xs uppercase text-slate-500 mb-1">Minimal Waktu Mengerjakan (Menit)</label><input type="number" id="ex-min-duration" value="${ex && ex.minDuration !== undefined && ex.minDuration !== null ? ex.minDuration : '0'}" min="0" placeholder="0 = tanpa batas" class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl"><p class="text-[10px] text-slate-400 mt-1">Siswa baru dapat mengakhiri ujian setelah waktu minimal ini tercapai.</p></div>
                        <div><label class="block text-xs uppercase text-slate-500 mb-1">Tanggal</label><input type="date" id="ex-date" value="${ex && ex.date ? ex.date : defaultDate}" required class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl"></div>
                        <div><label class="block text-xs uppercase text-slate-500 mb-1">Waktu Mulai</label><input type="time" id="ex-time" value="${ex && ex.startTime ? ex.startTime : '07:30'}" required class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl"></div>
                        <div><label class="block text-xs uppercase text-slate-500 mb-1">Waktu Selesai (Opsional)</label><input type="time" id="ex-end-time" value="${ex && ex.endTime ? ex.endTime : ''}" placeholder="23:59" class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl"></div>
                    </div>

                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label class="block text-xs uppercase text-slate-500 mb-1">Tipe Soal Ujian</label>
                            <select id="ex-type" onchange="toggleEssayCountField(this.value)" class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl">
                                <option value="pilihan_ganda" ${ex && ex.type === 'pilihan_ganda' ? 'selected' : ''}>Pilihan Ganda Saja</option>
                                <option value="esay_saja" ${ex && ex.type === 'esay_saja' ? 'selected' : ''}>Esay Saja</option>
                                <option value="pilihan_dan_esay" ${ex && ex.type === 'pilihan_dan_esay' ? 'selected' : ''}>Pilihan Ganda & Esay</option>
                            </select>
                        </div>
                        <div id="essay-count-container" class="${ex && ex.type === 'pilihan_dan_esay' ? '' : 'hidden'}">
                            <label class="block text-xs uppercase text-slate-500 mb-1">Jumlah Soal Esay</label>
                            <input type="number" id="ex-essay-count" value="${ex && ex.essayCount ? ex.essayCount : ''}" min="1" placeholder="Misal: 5" class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl">
                        </div>
                    </div>

                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label class="block text-xs uppercase text-slate-500 mb-1">Bobot Nilai</label>
                            <select id="ex-weight-type" onchange="toggleCustomWeight(this.value)" class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl">
                                <option value="auto" ${ex && ex.weightType === 'auto' ? 'selected' : ''}>Otomatis (Sistem)</option>
                                <option value="custom" ${ex && ex.weightType === 'custom' ? 'selected' : ''}>Kustom Bobot Manual</option>
                            </select>
                        </div>
                        <div>
                            <label class="block text-xs uppercase text-slate-500 mb-1">Blokir Otomatis Pelanggaran</label>
                            <select id="ex-auto-block" class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl">
                                <option value="0" ${ex && ex.autoBlock == 0 ? 'selected' : ''}>Nonaktif (Hanya Peringatan)</option>
                                <option value="3" ${ex && ex.autoBlock == 3 ? 'selected' : ''}>Blokir Setelah 3x Peringatan</option>
                                <option value="5" ${ex && ex.autoBlock == 5 ? 'selected' : ''}>Blokir Setelah 5x Peringatan</option>
                            </select>
                        </div>
                    </div>

                    <div id="custom-weight-fields" class="grid grid-cols-2 gap-3 ${ex && ex.weightType === 'custom' ? '' : 'hidden'}">
                        <div>
                            <label class="block text-xs uppercase text-slate-500 mb-1">Bobot PG (%)</label>
                            <input type="number" id="ex-weight-pg" value="${ex && ex.weightPg !== undefined ? ex.weightPg : '50'}" min="0" max="100" class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl">
                        </div>
                        <div>
                            <label class="block text-xs uppercase text-slate-500 mb-1">Bobot Esay (%)</label>
                            <input type="number" id="ex-weight-essay" value="${ex && ex.weightEssay !== undefined ? ex.weightEssay : '50'}" min="0" max="100" class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl">
                        </div>
                    </div>

                    <div class="space-y-2 pt-2">
                        <label class="flex items-center space-x-2 text-xs text-slate-600">
                            <input type="checkbox" id="ex-shuffle-q" ${ex && ex.shuffleQ ? 'checked' : ''} class="rounded text-emerald-600 focus:ring-emerald-500">
                            <span>Acak Urutan Soal</span>
                        </label>
                        <label class="flex items-center space-x-2 text-xs text-slate-600">
                            <input type="checkbox" id="ex-shuffle-opt" ${ex && ex.shuffleOpt ? 'checked' : ''} class="rounded text-emerald-600 focus:ring-emerald-500">
                            <span>Acak Pilihan Jawaban (Opsi)</span>
                        </label>
                        <label class="flex items-center space-x-2 text-xs text-slate-600">
                            <input type="checkbox" id="ex-show-score" ${ex && ex.showScore ? 'checked' : ''} class="rounded text-emerald-600 focus:ring-emerald-500">
                            <span>Tampilkan Nilai ke Siswa Setelah Selesai</span>
                        </label>
                        <label class="flex items-center space-x-2 text-xs text-slate-600">
                            <input type="checkbox" id="ex-review-open" ${ex && ex.reviewOpen ? 'checked' : ''} class="rounded text-emerald-600 focus:ring-emerald-500">
                            <span>Buka Review Jawaban Siswa Sekarang (tanpa menunggu ujian berakhir untuk semua)</span>
                        </label>
                        <label class="flex items-center space-x-2 text-xs text-slate-600">
                            <input type="checkbox" id="ex-allow-download" ${ex && ex.allowDownloadResult ? 'checked' : ''} class="rounded text-emerald-600 focus:ring-emerald-500">
                            <span>Izinkan Siswa Unduh Hasil Jawaban/Sertifikat</span>
                        </label>
                    </div>

                    <div class="pt-4 flex justify-end space-x-2">
                        <button type="button" onclick="closeModal()" class="px-4 py-2 bg-slate-100 text-slate-600 rounded-2xl">Batal</button>
                        <button type="submit" id="btn-save-exam-submit" class="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-bold rounded-2xl shadow flex items-center gap-1.5 cursor-pointer">
                            <i class="fa-solid fa-floppy-disk"></i> <span>Simpan Jadwal Ujian</span>
                        </button>
                    </div>
                </form>
            </div>
        </div>
    `;

    renderExamClassChips();
    // QB_COLLECTIONS_V1: terapkan saringan grup awal (mis. saat edit jadwal).
    if (document.getElementById('ex-bank-collection')) filterExamBankCodesByCollection();
}

// QB_COLLECTIONS_V1: saring dropdown kode bank soal pada form jadwal berdasarkan grup terpilih.
function filterExamBankCodesByCollection() {
    const filterSel = document.getElementById('ex-bank-collection');
    const codeSel = document.getElementById('ex-bank-code');
    if (!filterSel || !codeSel) return;
    if (!window._examBankCodeOptions) {
        window._examBankCodeOptions = Array.from(codeSel.options).map(o => ({
            value: o.value,
            text: o.textContent,
            collection: o.getAttribute('data-collection') || '',
            selected: o.selected
        }));
    }
    const wanted = filterSel.value || '';
    const filtered = window._examBankCodeOptions.filter(o => {
        if (!wanted) return true;
        if (wanted === 'NONE') return !o.collection;
        return String(o.collection) === String(wanted);
    });
    const escA = typeof window.escapeHtmlAttr === 'function' ? window.escapeHtmlAttr : (s) => String(s);
    const escH = typeof window.escapeHtml === 'function' ? window.escapeHtml : (s) => String(s);
    codeSel.innerHTML = filtered.length > 0
        ? filtered.map(o => `<option value="${escA(o.value)}" data-collection="${escA(o.collection)}" ${o.selected ? 'selected' : ''}>${escH(o.text)}</option>`).join('')
        : '<option value="">Tidak ada kode bank soal di grup ini</option>';
}
window.filterExamBankCodesByCollection = filterExamBankCodesByCollection;

function buildGradeClassOptions(classes) {
    const grades = typeof window.getClassGrades === 'function' ? window.getClassGrades() : [];
    const known = new Set(grades.map(g => String(g)));
    const seen = new Set(known);
    // tingkat yang ada di kelas tapi belum terdaftar (mis. kelas tanpa grade) tetap tampil
    (classes || []).forEach(c => { const g = String(c.grade || '').trim(); if (g && !seen.has(g)) { seen.add(g); known.add(g); } });
    const gradeList = Array.from(known);
    return gradeList.map(g => {
        const inGrade = (classes || []).filter(c => String(c.grade || '').trim() === g);
        if (!inGrade.length) return '';
        const gAttr = assessmentEscapeAttr(g);
        const opts = inGrade.map(c => `<option value="${assessmentEscapeAttr(c.id)}">${assessmentEscapeHtml(c.name)}</option>`).join('');
        return `<optgroup label="Tingkat ${assessmentEscapeHtml(g)}">
            <option value="GRADE:${gAttr}">+ Tambah SEMUA Kelas ${assessmentEscapeHtml(g)} (${inGrade.length} kelas)</option>
            ${opts}
        </optgroup>`;
    }).join('') + (classes || []).filter(c => !String(c.grade || '').trim()).map(c => `<option value="${assessmentEscapeAttr(c.id)}">${assessmentEscapeHtml(c.name)}</option>`).join('');
}

function addExamClassByGrade(gradeVal) {
    if (!gradeVal) return;
    const classes = (appState.classes || []).filter(c => String(c.grade || '').trim() === String(gradeVal));
    if (tempExamClasses.includes('ALL')) tempExamClasses = [];
    classes.forEach(c => {
        if (!tempExamClasses.includes(String(c.id))) tempExamClasses.push(String(c.id));
    });
    renderExamClassChips();
}

function addExamClass(paramVal = null) {
    const dropdown = document.getElementById('ex-class-dropdown');
    const val = paramVal || (dropdown ? dropdown.value : '');
    if (!val) return;
    if (val === 'ALL') {
        tempExamClasses = ['ALL'];
    } else if (val.startsWith('GRADE:')) {
        addExamClassByGrade(val.slice(6));
        if (dropdown) dropdown.value = '';
        return;
    } else {
        if (tempExamClasses.includes('ALL')) {
            tempExamClasses = [];
        }
        if (!tempExamClasses.includes(val)) {
            tempExamClasses.push(val);
        }
    }
    renderExamClassChips();
    if (dropdown) dropdown.value = '';
}

function removeExamClass(val) {
    tempExamClasses = tempExamClasses.filter(c => c !== val);
    renderExamClassChips();
}

function renderExamClassChips() {
    const container = document.getElementById('ex-selected-classes-container');
    if (!container) return;
    if (tempExamClasses.length === 0) {
        container.innerHTML = `<span class="text-slate-400 text-xs italic">Belum ada kelas dipilih (Default: Semua Kelas)</span>`;
        return;
    }
    const classes = appState.classes || [];
    container.innerHTML = tempExamClasses.map(id => {
        if (id === 'ALL') {
            return `<span class="inline-flex items-center px-3 py-1 bg-emerald-100 text-emerald-800 rounded-full text-xs font-semibold">Semua Kelas <button type="button" onclick="removeExamClass('ALL')" class="ml-1.5 text-emerald-600 hover:text-emerald-900 font-bold">&times;</button></span>`;
        }
        const cls = classes.find(c => String(c.id) === String(id));
        const name = cls ? cls.name : id;
        return `<span class="inline-flex items-center px-3 py-1 bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-full text-xs font-semibold">${assessmentEscapeHtml(name)} <button type="button" onclick="removeExamClass('${id}')" class="ml-1.5 text-indigo-500 hover:text-indigo-900 font-bold">&times;</button></span>`;
    }).join('');
}

function toggleCustomWeight(val) {
    const container = document.getElementById('custom-weight-fields');
    if (!container) return;
    if (val === 'custom') {
        container.classList.remove('hidden');
    } else {
        container.classList.add('hidden');
    }
}
const toggleCustomWeights = toggleCustomWeight;

function toggleEssayCountField(val) {
    const container = document.getElementById('essay-count-container');
    const qCountLabel = document.getElementById('q-count-label');
    if (!container) return;
    if (val === 'pilihan_dan_esay') {
        container.classList.remove('hidden');
        if (qCountLabel) qCountLabel.textContent = 'Jumlah Soal Pilihan Ganda';
    } else {
        container.classList.add('hidden');
        if (qCountLabel) qCountLabel.textContent = 'Jumlah Soal';
    }
}

async function saveExam(e) {
    e.preventDefault();
    const editId = document.getElementById('ex-edit-id') ? document.getElementById('ex-edit-id').value : '';
    const eventId = document.getElementById('ex-event-id') ? document.getElementById('ex-event-id').value : '';
    const title = document.getElementById('ex-title').value;
    const subject = document.getElementById('ex-subject').value;
    const bankCode = document.getElementById('ex-bank-code').value;
    const duration = document.getElementById('ex-duration').value;
    const minDurationVal = document.getElementById('ex-min-duration')?.value;
    const minDuration = minDurationVal && !isNaN(parseInt(minDurationVal, 10)) ? Math.max(0, parseInt(minDurationVal, 10)) : 0;
    const date = document.getElementById('ex-date').value;
    const startTime = document.getElementById('ex-time') ? document.getElementById('ex-time').value : '07:30';
    const endTime = document.getElementById('ex-end-time') ? document.getElementById('ex-end-time').value : '';
    const type = document.getElementById('ex-type').value;
    const weightType = document.getElementById('ex-weight-type').value;
    const autoBlock = document.getElementById('ex-auto-block') ? document.getElementById('ex-auto-block').value : 0;
    
    const shuffleQ = document.getElementById('ex-shuffle-q').checked;
    const shuffleOpt = document.getElementById('ex-shuffle-opt').checked;
    const showScore = document.getElementById('ex-show-score').checked;
    const reviewOpen = document.getElementById('ex-review-open') ? document.getElementById('ex-review-open').checked : false;
    const allowDownloadResult = document.getElementById('ex-allow-download') ? document.getElementById('ex-allow-download').checked : false;

    let weightPg = 50;
    let weightEssay = 50;
    if (weightType === 'custom') {
        weightPg = parseFloat(document.getElementById('ex-weight-pg').value) || 0;
        weightEssay = parseFloat(document.getElementById('ex-weight-essay').value) || 0;
    }

    const qCountVal = document.getElementById('ex-question-count')?.value;
    const questionCount = qCountVal && !isNaN(parseInt(qCountVal, 10)) && parseInt(qCountVal, 10) > 0 ? parseInt(qCountVal, 10) : null;

    const essayCountVal = document.getElementById('ex-essay-count')?.value;
    const essayCount = essayCountVal && !isNaN(parseInt(essayCountVal, 10)) && parseInt(essayCountVal, 10) > 0 ? parseInt(essayCountVal, 10) : null;

    const finalClasses = tempExamClasses.length === 0 ? ['ALL'] : tempExamClasses;
    const existingExamForEdit = editId
        ? (appState.exams || []).find(ex => String(ex.id) === String(editId))
        : null;
    const existingEditStatus = String(existingExamForEdit?.status || '').trim().toLowerCase();
    const activatingDraft = Boolean(existingExamForEdit && ['draft', 'inactive'].includes(existingEditStatus));

    // Consume a token only when creating a normal exam or when a learning-created
    // draft is completed and activated for the first time. Merely creating the
    // draft from Materi never consumes a token.
    if (!editId || activatingDraft) {
        const tokenBalance = (typeof window.getActiveMadrasahTokenBalance === 'function')
            ? window.getActiveMadrasahTokenBalance()
            : ((appState.currentUser && appState.currentUser.cbtTokenBalance) || 0);

        if (tokenBalance <= 0) {
            if (window.showToast) window.showToast('Saldo Token Ujian habis (0 Token)! Anda tidak dapat membuat jadwal ujian baru.', 'error');
            openExamModal(null); // Show the blocking popup
            return;
        }

        const role = String(appState.role || '').toLowerCase().trim();
        const isTeacher = role === 'teacher' || role === 'guru';
        const teacherId = isTeacher ? appState.currentUser?.id : null;

        const currentMadrasah = (appState.madrasahs && appState.madrasahs.find(m => String(m.id) === String(appState.currentUser?.madrasahId) || String(m.slug) === String(appState.currentUser?.madrasahSlug))) || (appState.madrasahs && appState.madrasahs[0]) || {};
        const madrasahId = currentMadrasah.id || (appState.currentUser && appState.currentUser.madrasahId) || 'default';

        try {
            const deductRes = await fetch('/api/deduct-cbt-token', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ madrasahId, teacherId, amount: 1 })
            });
            const deductData = await deductRes.json();
            if (!deductData.success) {
                if (window.showToast) window.showToast(deductData.message || 'Gagal mengonsumsi token ujian.', 'error');
                return;
            }
            const remaining = typeof deductData.remainingTokens === 'number' ? deductData.remainingTokens : (typeof deductData.cbtTokenBalance === 'number' ? deductData.cbtTokenBalance : 0);
            if (isTeacher) {
                if (appState.currentUser) {
                    appState.currentUser.cbtTokenBalance = remaining;
                    if (window.safeSetLocalStorage) window.safeSetLocalStorage('madrasah_current_user', appState.currentUser);
                }
                if (appState.teachers && appState.currentUser) {
                    const tchIdx = appState.teachers.findIndex(t => String(t.id) === String(appState.currentUser.id));
                    if (tchIdx >= 0) appState.teachers[tchIdx].cbtTokenBalance = remaining;
                }
            } else {
                if (currentMadrasah) currentMadrasah.cbtTokenBalance = remaining;
                if (appState.madrasah) appState.madrasah.cbtTokenBalance = remaining;
                if (appState.currentUser) appState.currentUser.cbtTokenBalance = remaining;
            }
            if (window.updateHeaderTokenBadge) window.updateHeaderTokenBadge();
        } catch (err) {
            console.error('Error deduct token:', err);
            if (window.showToast) window.showToast('Gagal memproses konsumsi token ke server.', 'error');
            return;
        }
    }

    const examData = {
        title,
        eventId,
        subject,
        bankCode,
        questionCount,
        qCount: questionCount,
        essayCount,
        duration,
        minDuration,
        date,
        startTime,
        endTime,
        type,
        weightType,
        weightPg,
        weightEssay,
        autoBlock,
        classes: finalClasses,
        shuffleQ,
        shuffleOpt,
        showScore,
        reviewOpen,
        allowDownloadResult,
        status: 'Active'
    };

    if (editId) {
        const idx = appState.exams.findIndex(ex => String(ex.id) === String(editId));
        if (idx !== -1) {
            const oldExam = existingExamForEdit || appState.exams[idx];
            const originalStatus = oldExam.status || 'Active';
            const oldDuration = parseInt(oldExam.duration || 60, 10);
            const newDuration = parseInt(duration || 60, 10);
            const durationDiffSec = (newDuration - oldDuration) * 60;

            // Preserve all active sessions and dynamically extend timeLeft if duration was increased
            if (!appState.activeExamSessions) {
                appState.activeExamSessions = JSON.parse(localStorage.getItem('madrasah_active_exam_sessions')) || {};
            }
            const batchToSync = {};
            let extendedCount = 0;
            Object.keys(appState.activeExamSessions).forEach(sessKey => {
                const sess = appState.activeExamSessions[sessKey];
                if (!sess) return;
                // CBT_SERVER_TIME_EXTENSION_V3: session keys may be namespaced
                // (v2::tenant::student::exam) or legacy (student_exam); match both.
                const keyExamId = sessKey.includes('::') ? sessKey.split('::').pop() : sessKey.split('_').pop();
                const isMatch = String(sess.examId) === String(editId) || String(keyExamId) === String(editId) || (sess.exam && String(sess.exam.id) === String(editId));
                if (isMatch) {
                    if (durationDiffSec > 0) {
                        sess.timeLeft = Math.max(10, (sess.timeLeft || 0) + durationDiffSec);
                        sess.duration = newDuration;
                        sess.extraTimeAdded = (sess.extraTimeAdded || 0) + durationDiffSec;
                        // CBT_LOCAL_TIME_EXTENSION_V2: keep the browser countdown aligned
                        // immediately; the server independently derives the authoritative endsAt.
                        const currentEndsAt = Number(sess.endsAt);
                        if (Number.isFinite(currentEndsAt) && currentEndsAt > 0) {
                            sess.endsAt = currentEndsAt + (durationDiffSec * 1000);
                        }
                        if (sess.exam) sess.exam.duration = newDuration;
                        batchToSync[sessKey] = sess;
                        extendedCount++;
                    } else {
                        sess.duration = newDuration;
                        if (sess.exam) sess.exam.duration = newDuration;
                        batchToSync[sessKey] = sess;
                    }
                }
            });

            if (Object.keys(batchToSync).length > 0) {
                safeSetStorage('madrasah_active_exam_sessions', appState.activeExamSessions);
                fetch('/api/exam-monitoring-state', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ activeExamSessionsBatch: batchToSync })
                }).catch(err => console.warn('Error syncing active exam session duration:', err));
            }

            appState.exams[idx] = { 
                ...oldExam, 
                ...examData, 
                status: activatingDraft ? 'Active' : originalStatus,
                activatedAt: activatingDraft ? new Date().toISOString() : oldExam.activatedAt,
                addedTimeSec: (oldExam.addedTimeSec || 0) + (durationDiffSec > 0 ? durationDiffSec : 0),
                lastScheduleEdit: Date.now()
            };

            if (activatingDraft) {
                showToast('Draft asesmen sudah dilengkapi dan diaktifkan. 1 Token Ujian dikonsumsi saat aktivasi.', 'success');
            } else if (durationDiffSec > 0) {
                showToast(`Jadwal ujian diperbarui! Durasi bertambah ${Math.round(durationDiffSec / 60)} menit & waktu pengerjaan ${extendedCount} siswa aktif otomatis bertambah.`, 'success');
            } else {
                showToast('Jadwal ujian berhasil diperbarui! Seluruh data pengerjaan, nilai, dan siswa tetap aman terjaga.', 'success');
            }
        }
    } else {
        appState.exams.push({ id: 'EX' + Date.now(), ...examData, createdAt: new Date().toISOString() });
        showToast('Jadwal ujian CBT berhasil dibuat! 1 Token Ujian telah dikonsumsi.', 'success');
    }

    saveState('exams');
    fetch('/api/exams', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(appState.exams)
    }).catch(err => console.warn('Error syncing exams API:', err));

    closeModal();
    renderAssessmentModule(document.getElementById('view-container'), 'jadwal');
}

function deleteExam(id) {
    showConfirmModal('Apakah Anda yakin ingin menghapus jadwal ujian ini?', async () => {
        const examId = String(id || '').trim();
        if (!examId) {
            showToast('ID ujian tidak valid.', 'error');
            return;
        }

        const onlineServerAuthoritative = typeof window.isOnlineServerAuthoritativeStorage === 'function'
            && window.isOnlineServerAuthoritativeStorage();

        // Pertahankan perilaku online yang sudah stabil. Pada mode online,
        // omission dari /api/sync-state bukan sinyal delete; DELETE khusus tetap
        // melakukan penghapusan seperti sebelumnya.
        if (onlineServerAuthoritative) {
            appState.exams = (appState.exams || []).filter(e => String(e?.id) !== examId);
            saveState('exams');
            fetch(`/api/exams/${encodeURIComponent(examId)}`, { method: 'DELETE' })
                .catch(err => console.warn('Error deleting exam API:', err));
            showToast('Jadwal ujian berhasil dihapus!', 'success');
            renderAssessmentModule(document.getElementById('view-container'), 'jadwal');
            return;
        }

        const syncExamListFromServer = async () => {
            const refreshRes = await fetch('/api/exams', { cache: 'no-store' });
            const refreshData = await refreshRes.json().catch(() => null);
            if (!refreshRes.ok || !refreshData?.success || !Array.isArray(refreshData.exams)) {
                throw new Error(refreshData?.message || `Gagal menyinkronkan daftar ujian (HTTP ${refreshRes.status}).`);
            }
            appState.exams = refreshData.exams;
            if (typeof window.safeSetLocalStorage === 'function') {
                window.safeSetLocalStorage('madrasah_exams', appState.exams);
            }
            return refreshData.exams;
        };

        try {
            // OFFLINE ONLY: DELETE adalah satu-satunya jalur destruktif.
            // Jangan panggil saveState('exams') sebelum DELETE karena /api/sync-state
            // offline memakai replace-list dan dapat menghapus item lebih dulu.
            const deleteRes = await fetch(`/api/exams/${encodeURIComponent(examId)}`, {
                method: 'DELETE'
            });
            const deleteData = await deleteRes.json().catch(() => null);

            if (deleteRes.ok) {
                appState.exams = (appState.exams || []).filter(ex => String(ex?.id) !== examId);
                if (typeof window.safeSetLocalStorage === 'function') {
                    window.safeSetLocalStorage('madrasah_exams', appState.exams);
                }
                showToast('Jadwal ujian berhasil dihapus!', 'success');
                renderAssessmentModule(document.getElementById('view-container'), 'jadwal');
                return;
            }

            if (deleteRes.status !== 404) {
                throw new Error(deleteData?.message || `Gagal menghapus ujian (HTTP ${deleteRes.status}).`);
            }

            // 404 offline dapat berarti state sudah lebih dulu terhapus/stale.
            // Rekonsiliasi dan anggap sukses hanya jika server memastikan ID sudah hilang.
            const examsAfterDelete = await syncExamListFromServer();
            const stillExists = examsAfterDelete.some(ex => String(ex?.id) === examId);
            if (stillExists) {
                throw new Error('Ujian masih ditemukan setelah penghapusan. Silakan coba lagi.');
            }

            showToast('Jadwal ujian sudah tidak ada dan daftar telah disinkronkan.', 'success');
            renderAssessmentModule(document.getElementById('view-container'), 'jadwal');
        } catch (err) {
            console.warn('Error deleting exam API:', err);
            showToast(err?.message || 'Gagal menghapus jadwal ujian.', 'error');
        }
    });
}

// EVENT_EXAM_ORDER_V1: urutkan jadwal dalam satu event berdasarkan waktu
// pelaksanaan (tanggal + jam mulai), bukan kapan dibuat — yang paling
// dekat di atas, yang sudah lewat di bawah (yang baru lewat paling atas
// di kelompok bawah). Jadwal tanpa tanggal dianggap aktif dan ditaruh
// setelah yang bertanggal di kelompok atas. Seri waktu yang sama kembali
// ke urutan pembuatan (terbaru dulu), seperti sebelumnya.
function compareEventExamsBySchedule(a, b) {
    const infoA = getExamScheduleInfo(a);
    const infoB = getExamScheduleInfo(b);
    const aExpired = infoA.status === 'expired';
    const bExpired = infoB.status === 'expired';
    if (aExpired !== bExpired) return aExpired ? 1 : -1;
    const aStart = infoA.startDate ? infoA.startDate.getTime() : null;
    const bStart = infoB.startDate ? infoB.startDate.getTime() : null;
    if (aStart === null && bStart === null) return compareEventExamsByCreation(a, b);
    if (aStart === null) return 1;
    if (bStart === null) return -1;
    if (aStart !== bStart) return aExpired ? (bStart - aStart) : (aStart - bStart);
    return compareEventExamsByCreation(a, b);
}

function compareEventExamsByCreation(a, b) {
    const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    if (tA && tB && tA !== tB) return tB - tA;
    return (appState.exams.indexOf(b) - appState.exams.indexOf(a));
}

function getExamScheduleInfo(ex) {
    if (!ex) return { status: 'open', canStart: true, message: 'Ujian Aktif' };
    if (!ex.date) return { status: 'open', canStart: true, message: 'Ujian Aktif' };

    let year = 0, month = 0, day = 0;
    const dateStr = String(ex.date).trim();
    if (dateStr.includes('-')) {
        const parts = dateStr.split('-');
        year = parseInt(parts[0], 10);
        month = parseInt(parts[1], 10) - 1;
        day = parseInt(parts[2], 10);
    } else if (dateStr.includes('/')) {
        const parts = dateStr.split('/');
        if (parts[0].length === 4) { // YYYY/MM/DD
            year = parseInt(parts[0], 10);
            month = parseInt(parts[1], 10) - 1;
            day = parseInt(parts[2], 10);
        } else { // DD/MM/YYYY
            day = parseInt(parts[0], 10);
            month = parseInt(parts[1], 10) - 1;
            year = parseInt(parts[2], 10);
        }
    }

    if (!year || isNaN(month) || !day) {
        return { status: 'open', canStart: true, message: 'Ujian Aktif' };
    }

    let startHour = 7, startMinute = 30;
    if (ex.startTime && String(ex.startTime).includes(':')) {
        const tParts = String(ex.startTime).split(':');
        startHour = parseInt(tParts[0], 10) || 0;
        startMinute = parseInt(tParts[1], 10) || 0;
    }

    const startDate = new Date(year, month, day, startHour, startMinute, 0, 0);

    let endYear = year, endMonth = month, endDay = day;
    if (ex.endDate && String(ex.endDate).trim().includes('-')) {
        const eParts = String(ex.endDate).trim().split('-');
        endYear = parseInt(eParts[0], 10);
        endMonth = parseInt(eParts[1], 10) - 1;
        endDay = parseInt(eParts[2], 10);
    }

    let endHour = 23, endMinute = 59, endSecond = 59;
    if (ex.endTime && String(ex.endTime).includes(':')) {
        const eParts = String(ex.endTime).split(':');
        endHour = parseInt(eParts[0], 10) || 23;
        endMinute = parseInt(eParts[1], 10) || 59;
        endSecond = 0;
    }

    const endDate = new Date(endYear, endMonth, endDay, endHour, endMinute, endSecond, 999);

    const now = new Date();
    const nowMs = now.getTime();
    const startMs = startDate.getTime();
    const endMs = endDate.getTime();

    if (nowMs < startMs) {
        const formattedDate = `${day < 10 ? '0' + day : day}/${(month + 1) < 10 ? '0' + (month + 1) : (month + 1)}/${year}`;
        const formattedTime = `${startHour < 10 ? '0' + startHour : startHour}:${startMinute < 10 ? '0' + startMinute : startMinute}`;
        return {
            status: 'not_started',
            canStart: false,
            message: `Belum Dimulai (Jadwal: ${ex.date || formattedDate} jam ${ex.startTime || formattedTime})`,
            startDate,
            endDate
        };
    } else if (nowMs > endMs) {
        return {
            status: 'expired',
            canStart: false,
            message: `Jadwal Berakhir (Sampai ${ex.endDate || ex.date} ${ex.endTime || '23:59'})`,
            startDate,
            endDate
        };
    } else {
        return {
            status: 'open',
            canStart: true,
            message: 'Ujian Aktif / Siap Dikerjakan',
            startDate,
            endDate
        };
    }
}

window.getExamScheduleInfo = getExamScheduleInfo;

window.showScheduleNotStartedAlert = function(examId) {
    const ex = (appState.exams || []).find(e => String(e.id) === String(examId));
    if (!ex) return;
    const modal = document.getElementById('modal-container');
    if (modal) {
        modal.innerHTML = `
            <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/80 backdrop-blur-sm p-4">
                <div class="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden p-6 text-center space-y-4">
                    <div class="w-16 h-16 bg-sky-100 text-sky-600 rounded-full flex items-center justify-center mx-auto text-2xl">
                        <i class="fa-solid fa-clock-rotate-left"></i>
                    </div>
                    <div>
                        <h3 class="font-bold text-slate-800 text-lg">Ujian Belum Bisa Dikerjakan</h3>
                        <p class="text-xs text-slate-500 mt-1">Ujian ini dijadwalkan pada waktu tertentu.</p>
                    </div>
                    <div class="bg-sky-50 border border-sky-100 p-4 rounded-2xl text-xs text-sky-800 text-left space-y-1.5">
                        <p><span class="font-bold">Mata Pelajaran:</span> ${assessmentEscapeHtml(ex.subject || '-')}</p>
                        <p><span class="font-bold">Judul Ujian:</span> ${assessmentEscapeHtml(ex.title)}</p>
                        <p><span class="font-bold">Tanggal Ujian:</span> ${assessmentEscapeHtml(ex.date || '-')}</p>
                        <p><span class="font-bold">Waktu Mulai:</span> ${assessmentEscapeHtml(ex.startTime || '07:30')} WIB</p>
                    </div>
                    <p class="text-xs text-slate-400">Silakan kembali saat waktu ujian telah tiba sesuai jadwal di atas.</p>
                    <button type="button" onclick="document.getElementById('modal-container').innerHTML=''" class="w-full py-3 bg-sky-600 hover:bg-sky-700 text-white font-semibold rounded-2xl text-xs transition cursor-pointer">Mengerti</button>
                </div>
            </div>
        `;
    }
};

window.showScheduleExpiredAlert = function(examId) {
    const ex = (appState.exams || []).find(e => String(e.id) === String(examId));
    if (!ex) return;
    const modal = document.getElementById('modal-container');
    if (modal) {
        modal.innerHTML = `
            <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/80 backdrop-blur-sm p-4">
                <div class="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden p-6 text-center space-y-4">
                    <div class="w-16 h-16 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto text-2xl">
                        <i class="fa-solid fa-calendar-xmark"></i>
                    </div>
                    <div>
                        <h3 class="font-bold text-slate-800 text-lg">Jadwal Ujian Telah Berakhir</h3>
                        <p class="text-xs text-slate-500 mt-1">Batas waktu pelaksanaan ujian ini sudah melewati jadwal.</p>
                    </div>
                    <div class="bg-rose-50 border border-rose-100 p-4 rounded-2xl text-xs text-rose-800 text-left space-y-1.5">
                        <p><span class="font-bold">Mata Pelajaran:</span> ${assessmentEscapeHtml(ex.subject || '-')}</p>
                        <p><span class="font-bold">Judul Ujian:</span> ${assessmentEscapeHtml(ex.title)}</p>
                        <p><span class="font-bold">Tanggal Pelaksanaan:</span> ${assessmentEscapeHtml(ex.date || '-')}</p>
                        <p><span class="font-bold">Waktu Mulai:</span> ${assessmentEscapeHtml(ex.startTime || '07:30')} WIB</p>
                        ${ex.endTime ? `<p><span class="font-bold">Batas Waktu Selesai:</span> ${assessmentEscapeHtml(ex.endTime)} WIB</p>` : ''}
                    </div>
                    <p class="text-xs text-slate-400">Apabila Anda belum mengerjakan, silakan hubungi guru / proktor untuk memperbarui jadwal ujian.</p>
                    <button type="button" onclick="document.getElementById('modal-container').innerHTML=''" class="w-full py-3 bg-slate-700 hover:bg-slate-800 text-white font-semibold rounded-2xl text-xs transition cursor-pointer">Tutup</button>
                </div>
            </div>
        `;
    }
};

window.openStudentExamReviewModal = async function(examId) {
    const ex = (appState.exams || []).find(e => String(e.id) === String(examId));
    if (!ex) {
        showToast('Ujian tidak ditemukan!', 'error');
        return;
    }
    const currUser = appState.currentUser || {};
    const st = (appState.students || []).find(s => 
        String(s.id) === String(currUser.id) || 
        (currUser.username && String(s.username).toLowerCase() === String(currUser.username).toLowerCase()) ||
        (currUser.nis && String(s.nis) === String(currUser.nis)) ||
        (currUser.id && String(s.id).toLowerCase() === String(currUser.id).toLowerCase())
    ) || currUser || {};

    const stId = st.id || currUser.id || '';
    const key1 = stId + '_' + ex.id;
    const key2 = String(stId) + '_' + String(ex.id);
    
    // Load the authoritative completed attempt from the server. The response contains
    // only the assigned question packet plus this student's submitted answers.
    let reviewData = null;
    try {
        const reviewResponse = await fetch(`/api/exam/my-review?examId=${encodeURIComponent(ex.id)}`, { cache: 'no-store' });
        reviewData = await reviewResponse.json().catch(() => null);
        if (!reviewResponse.ok || !reviewData || reviewData.success !== true) {
            throw new Error(reviewData?.message || 'Gagal memuat jawaban ujian.');
        }
    } catch (error) {
        console.error('Gagal memuat review jawaban siswa:', error);
        showToast(error.message || 'Gagal memuat jawaban ujian.', 'error');
        return;
    }

    const questions = Array.isArray(reviewData.questions) ? reviewData.questions : [];
    const answers = {};
    questions.forEach((question) => {
        if (question && question.id !== undefined && question.studentAnswer !== undefined && question.studentAnswer !== null) {
            answers[String(question.id)] = question.studentAnswer;
        }
    });
    const scoreText = reviewData.showScore === false
        ? 'Disembunyikan Guru'
        : (reviewData.finalScore !== null && reviewData.finalScore !== undefined ? `${reviewData.finalScore} / 100` : 'Sedang Dikoreksi');

    const modal = document.getElementById('modal-container');
    if (!modal) return;

    let questionItemsHtml = '';
    if (!questions || questions.length === 0) {
        questionItemsHtml = `
            <div class="p-8 text-center text-slate-400 bg-slate-50 rounded-3xl border border-dashed border-slate-200">
                <i class="fa-solid fa-folder-open text-4xl mb-2 text-slate-300"></i>
                <p class="text-xs font-bold">Tidak ada soal yang terdata pada ujian ini.</p>
            </div>
        `;
    } else {
        questionItemsHtml = questions.map((q, idx) => {
            const studentAns = answers[q.id] !== undefined ? answers[q.id] : answers[String(q.id)];
            const hasAnswered = studentAns !== undefined && studentAns !== null && String(studentAns).trim() !== '';
            
            const statusBadge = hasAnswered
                ? `<span class="px-2.5 py-1 bg-indigo-100 text-indigo-800 rounded-xl text-[10px] font-bold"><i class="fa-solid fa-floppy-disk mr-1"></i> Jawaban Tersimpan</span>`
                : `<span class="px-2.5 py-1 bg-slate-100 text-slate-500 rounded-xl text-[10px] font-bold"><i class="fa-solid fa-circle-minus mr-1"></i> Tidak Dijawab</span>`;

            // Options display
            let optionsHtml = '';
            if (q.type !== 'esay' && q.type !== 'essay') {
                const opts = q.options || [];
                optionsHtml = `
                    <div class="grid grid-cols-1 gap-2.5 mt-3">
                        ${opts.map((opt, oIdx) => {
                            const optLetter = String.fromCharCode(65 + oIdx);
                            const isStudentSelection = String(studentAns).trim().toLowerCase() === optLetter.toLowerCase() || String(studentAns).trim() === String(opt).trim();
                            
                            let optClass = 'bg-slate-50 border-slate-200 text-slate-700';
                            let iconHtml = `<span class="w-6 h-6 rounded-lg bg-slate-200 text-slate-600 flex items-center justify-center text-xs font-black">${optLetter}</span>`;
                            
                            if (isStudentSelection) {
                                optClass = 'bg-indigo-50 border-indigo-300 text-indigo-950 font-semibold ring-1 ring-indigo-200';
                                iconHtml = `<span class="w-6 h-6 rounded-lg bg-indigo-600 text-white flex items-center justify-center text-xs font-black">${optLetter}</span>`;
                            }
                            
                            return `
                                <div class="p-3 rounded-2xl border flex items-center gap-3 text-xs transition ${optClass}">
                                    ${iconHtml}
                                    <div class="flex-1 leading-relaxed">${assessmentEscapeHtml(opt)}</div>
                                    ${isStudentSelection ? '<span class="px-2 py-1 rounded-lg bg-indigo-100 text-indigo-700 text-[9px] font-black uppercase tracking-wide">Pilihan Anda</span>' : ''}
                                </div>
                            `;
                        }).join('')}
                    </div>
                `;
            } else {
                // Essay
                optionsHtml = `
                    <div class="mt-3 space-y-2">
                        <p class="text-[10px] uppercase tracking-wider font-bold text-slate-400">Jawaban Anda:</p>
                        <div class="p-4 bg-slate-50 rounded-2xl border border-slate-200 text-xs text-slate-800 leading-relaxed font-medium whitespace-pre-wrap">
                            ${hasAnswered ? assessmentEscapeHtml(studentAns) : '<span class="text-slate-400 italic font-normal">Tidak ada jawaban esay yang diserahkan.</span>'}
                        </div>
                    </div>
                `;
            }

            // Image display
            const imgHtml = (q.imageUrl || q.image) ? `
                <div class="mt-3">
                    <img src="${assessmentSafeImageSrc(q.imageUrl || q.image)}" class="max-h-48 rounded-2xl border border-slate-200 object-contain bg-slate-50 p-1" />
                </div>
            ` : '';

            // Student review intentionally never displays answer keys or explanations.
            const explainHtml = '';

            return `
                <div class="bg-white p-5 sm:p-6 rounded-3xl border border-slate-100 shadow-xs space-y-3">
                    <div class="flex items-center justify-between gap-2 flex-wrap">
                        <span class="px-3 py-1 bg-slate-800 text-white rounded-xl text-[10px] font-black">Soal No. ${idx + 1}</span>
                        ${statusBadge}
                    </div>
                    
                    <div class="text-xs font-bold text-slate-800 leading-relaxed">${assessmentRenderQuestionText(q.question || q.text || '')}</div>
                    
                    ${imgHtml}
                    ${optionsHtml}
                    ${explainHtml}
                </div>
            `;
        }).join('');
    }

    modal.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/80 backdrop-blur-sm p-3 sm:p-6">
            <div class="bg-slate-50 w-full max-w-4xl h-[90vh] rounded-3xl shadow-2xl overflow-hidden flex flex-col border border-slate-200 animate-fade-in">
                <!-- Header -->
                <div class="p-5 sm:p-6 bg-white border-b border-slate-200 flex items-center justify-between shrink-0">
                    <div>
                        <h3 class="font-extrabold text-slate-800 text-sm sm:text-base flex items-center gap-2">
                            <i class="fa-solid fa-clipboard-check text-indigo-600"></i> Review Jawaban Ujian Anda
                        </h3>
                        <p class="text-[11px] text-slate-500 font-medium mt-0.5">${assessmentEscapeHtml(ex.title)} &nbsp;|&nbsp; Mapel: ${assessmentEscapeHtml(ex.subject || '-')}</p>
                    </div>
                    <button type="button" onclick="document.getElementById('modal-container').innerHTML=''" class="w-9 h-9 bg-slate-100 hover:bg-rose-100 hover:text-rose-600 text-slate-500 rounded-full flex items-center justify-center transition cursor-pointer">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>

                <!-- Info Banner -->
                <div class="bg-white px-5 sm:px-6 py-4 border-b border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-4 shrink-0 text-xs font-bold text-slate-700">
                    <div class="space-y-0.5">
                        <p class="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Nama Peserta</p>
                        <p class="text-slate-900 font-black truncate">${st.name || currUser.name || 'Siswa Contoh'}</p>
                    </div>
                    <div class="space-y-0.5">
                        <p class="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Kelas</p>
                        <p class="text-slate-900 font-black">${st.className || 'Semua Kelas'}</p>
                    </div>
                    <div class="space-y-0.5">
                        <p class="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Jawaban Tersimpan</p>
                        <p class="text-slate-900 font-black">${Number(reviewData.answeredCount || 0)} / ${questions.length} Soal</p>
                    </div>
                    <div class="space-y-0.5">
                        <p class="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Nilai Perolehan</p>
                        <p class="text-emerald-700 font-black text-sm">${scoreText}</p>
                    </div>
                </div>

                <!-- Content Area -->
                <div class="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4" id="exam-review-scroll-container">
                    <div class="p-4 bg-indigo-50 border border-indigo-100 rounded-2xl text-[11px] text-indigo-800 font-medium flex items-start gap-2">
                        <i class="fa-solid fa-circle-info mt-0.5"></i>
                        <span>Review ini hanya menampilkan soal dan jawaban yang Anda kirimkan. Kunci jawaban, pembahasan, serta penanda benar/salah tidak ditampilkan.</span>
                    </div>
                    ${questionItemsHtml}
                </div>

                <!-- Footer -->
                <div class="p-4 sm:p-5 bg-white border-t border-slate-200 flex justify-end shrink-0">
                    <button type="button" onclick="document.getElementById('modal-container').innerHTML=''" class="px-6 py-2.5 bg-slate-800 hover:bg-slate-900 text-white font-extrabold text-xs rounded-xl shadow transition cursor-pointer">
                        Selesai Meninjau
                    </button>
                </div>
            </div>
        </div>
    `;

    // Process KaTeX math typesetting
    if (window.renderMathInElementSafely) {
        window.renderMathInElementSafely(document.getElementById('exam-review-scroll-container'));
    }
};

function reconcileStudentCbtServerSummary(studentId, examList, summary) {
    // CBT_SERVER_SUMMARY_AUTHORITY_V2: once the server summary succeeds, it is
    // authoritative for this student's attempt lifecycle. This prevents a teacher
    // reset from being undone by stale browser localStorage.
    const stId = String(studentId || '').trim();
    if (!stId || !summary || summary.success !== true) return false;

    if (!appState.completedExams) appState.completedExams = JSON.parse(localStorage.getItem('madrasah_completed_exams') || '{}') || {};
    if (!appState.activeExamSessions) appState.activeExamSessions = JSON.parse(localStorage.getItem('madrasah_active_exam_sessions') || '{}') || {};
    if (!appState.studentExamGrades) appState.studentExamGrades = JSON.parse(localStorage.getItem('madrasah_student_exam_grades') || '{}') || {};
    if (!appState.studentExamAnswers) appState.studentExamAnswers = JSON.parse(localStorage.getItem('madrasah_student_exam_answers') || '{}') || {};
    if (!appState.studentExamQuestions) appState.studentExamQuestions = JSON.parse(localStorage.getItem('madrasah_student_exam_questions') || '{}') || {};

    const completedIds = new Set((Array.isArray(summary.completedExams) ? summary.completedExams : []).map(id => String(id)));
    const completedMap = summary.completedMap && typeof summary.completedMap === 'object' ? summary.completedMap : {};
    const activeMap = summary.activeSessions && typeof summary.activeSessions === 'object' ? summary.activeSessions : {};
    const gradeMap = summary.grades && typeof summary.grades === 'object' ? summary.grades : {};
    let pendingQueue = getPendingOfflineQueue();

    (Array.isArray(examList) ? examList : []).forEach(ex => {
        if (!ex || ex.recordType === 'EVENT' || ex.id === undefined || ex.id === null) return;
        const examId = String(ex.id);
        const key = stId + '_' + examId;
        const hasCompletedMap = Object.prototype.hasOwnProperty.call(completedMap, key);
        const serverCompleted = completedIds.has(examId) || hasCompletedMap;
        const serverActive = Object.prototype.hasOwnProperty.call(activeMap, key);

        if (serverCompleted) {
            appState.completedExams[key] = hasCompletedMap ? completedMap[key] : true;
        } else {
            delete appState.completedExams[key];
        }

        if (serverActive) {
            const serverSession = activeMap[key] && typeof activeMap[key] === 'object' ? activeMap[key] : {};
            const queuedAnswers = {};
            pendingQueue.forEach(item => {
                if (pendingOfflineAnswerMatches(item, stId, examId) && item?.questionId !== undefined) {
                    queuedAnswers[String(item.questionId)] = item.answer;
                }
            });
            // CBT_RESUME_PENDING_ANSWER_PRECEDENCE_V2: confirmed server state wins over
            // ordinary local cache; only still-pending write-ahead answers may override it.
            const mergedAnswers = { ...(serverSession.answers || {}), ...queuedAnswers };
            appState.activeExamSessions[key] = {
                ...serverSession,
                answers: mergedAnswers,
                answeredCount: Object.keys(mergedAnswers).length
            };
            appState.studentExamAnswers[key] = mergedAnswers;
        } else {
            delete appState.activeExamSessions[key];
            // No server-side active attempt means queued writes for this old attempt
            // must never be replayed into a future reset attempt.
            pendingQueue = pendingQueue.filter(item =>
                !pendingOfflineAnswerMatches(item, stId, examId)
            );
        }

        if (Object.prototype.hasOwnProperty.call(gradeMap, key)) {
            appState.studentExamGrades[key] = gradeMap[key];
        } else {
            delete appState.studentExamGrades[key];
        }

        if (!serverCompleted && !serverActive) {
            delete appState.studentExamAnswers[key];
            delete appState.studentExamQuestions[key];
        }
    });

    safeSetStorage('madrasah_completed_exams', appState.completedExams);
    safeSetStorage('madrasah_active_exam_sessions', appState.activeExamSessions);
    safeSetStorage('madrasah_student_exam_grades', appState.studentExamGrades);
    safeSetStorage('madrasah_student_exam_answers', appState.studentExamAnswers);
    safeSetStorage('madrasah_student_exam_questions', appState.studentExamQuestions);
    setPendingOfflineQueue(pendingQueue);
    window._pendingOfflineAnswers = pendingQueue;
    return true;
}

// The assessment MENU remains freely accessible. Only the individual
// schedule linked to a published, student-visible required material gets a
// visual prerequisite notice. Click-time and server attempt gates stay authoritative.
async function annotateStudentSchedulePrerequisites(container, studentId) {
    if (!container || !container.isConnected) return;
    try {
        const response = await fetch('/api/learning/materials', { cache: 'no-store' });
        if (!response.ok) return;
        const data = await response.json();
        if (data.success === false) return;
        const materials = Array.isArray(data.materials) ? data.materials : [];
        const progress = Array.isArray(data.progress) ? data.progress : [];
        const sid = String(studentId || '');
        const completeIds = new Set(progress.filter(row =>
            String(row.studentId || '') === sid &&
            (row.status === 'completed' || Number(row.progressPercent || 0) >= 100)
        ).map(row => String(row.materialId || '')));
        container.querySelectorAll('[data-learning-exam-schedule]').forEach(card => {
            if (!card.isConnected || !container.contains(card)) return;
            const scheduleId = String(card.getAttribute('data-learning-exam-schedule') || '');
            const target = card.querySelector('[data-learning-schedule-notice]');
            if (!scheduleId || !target) return;
            const missing = materials.filter(material =>
                String(material.scheduleId || material.examId || '').trim() === scheduleId &&
                material.requiresCompletionForLinks !== false &&
                !completeIds.has(String(material.id || '')) &&
                !(material.progress && (material.progress.status === 'completed' ||
                    Number(material.progress.progressPercent || 0) >= 100))
            );
            if (!missing.length) return;
            target.innerHTML = '<div class="mt-3 p-2.5 rounded-xl border border-amber-200 bg-amber-50 text-amber-800 text-xs font-bold">' +
                '<i class="fa-solid fa-lock mr-1.5"></i>Jadwal ini memerlukan penyelesaian materi: ' +
                assessmentEscapeHtml(missing.map(item => String(item.title || 'Materi Pembelajaran')).join(', ')) +
                '</div>';
            target.classList.remove('hidden');
        });
    } catch (error) {
        console.warn('Gagal memuat informasi prasyarat per jadwal:', error);
    }
}

async function renderStudentCBTList(container, isRefresh = false) {
    if (!container) return;

    // Helper to get current student context consistently
    const currUser = appState.currentUser || {};
    const st = (appState.students || []).find(s => 
        String(s.id) === String(currUser.id) || 
        (currUser.username && String(s.username).toLowerCase() === String(currUser.username).toLowerCase()) ||
        (currUser.nis && String(s.nis) === String(currUser.nis)) ||
        (currUser.id && String(s.id).toLowerCase() === String(currUser.id).toLowerCase())
    ) || currUser || {};

    // 1. If an exam session is actively running for this student, stay in active exam view!
    if (activeExamSession && activeExamSession.exam && activeExamSession.timeLeft > 0) {
        renderActiveExamScreen();
        return;
    }

    // The CBT session has ended; clear only its supplementary learning panel.
    if (typeof window.onLearningCbtSessionEnded === 'function') window.onLearningCbtSessionEnded();

    // Clean up streams only if no active exam session is running
    if (window.__studentWebcamStream) {
        if (window.stopCameraStreamTrack) {
            window.stopCameraStreamTrack(window.__studentWebcamStream);
        } else {
            try {
                window.__studentWebcamStream.getTracks().forEach(t => t.stop());
            } catch(e) {}
        }
        window.__studentWebcamStream = null;
    }
    try { stopStudentLiveKit(); } catch(e){}
    const pipContainer = document.getElementById('student-pip-container');
    if (pipContainer) pipContainer.remove();
    if (window.__examTimerInterval) {
        clearInterval(window.__examTimerInterval);
        window.__examTimerInterval = null;
    }
    activeExamSession = null;
    exitCbtFullscreen();
    // Performance Optimization: Non-blocking data refresh
    // We fetch fresh data in the background while showing the student the list instantly
    const refreshData = async () => {
        try {
            const stId = String(st.id || currUser.id || '');
            const [exRes, lkRes, mySumRes] = await Promise.all([
                fetch('/api/exams').then(r => r.json()).catch(() => ({ success: false })),
                fetch('/api/lkpds').then(r => r.json()).catch(() => ({ success: false })),
                stId ? fetch(`/api/exam/my-summary?studentId=${encodeURIComponent(stId)}`).then(r => r.json()).catch(() => ({ success: false })) : Promise.resolve({ success: false })
            ]);
            
            let changed = false;
            if (exRes.success) { appState.exams = exRes.exams || []; changed = true; }
            if (lkRes.success) { appState.lkpdList = lkRes.lkpdList || []; changed = true; }
            if (mySumRes.success) {
                const authoritativeExamList = exRes.success ? (exRes.exams || []) : (appState.exams || []);
                reconcileStudentCbtServerSummary(stId, authoritativeExamList, mySumRes);
                // After authenticated login/reload, retry any write-ahead answers for
                // sessions that still exist on the server.
                if (window.flushPendingOfflineAnswers) {
                    window.flushPendingOfflineAnswers().catch(() => {});
                }
                changed = true;
            }
            if (changed) {
                // If data changed significantly, re-render to show updates
                const containerNow = document.getElementById('view-container');
                if (containerNow && containerNow.querySelector('h1')?.innerText?.includes('Ujian')) {
                    renderStudentCBTList(containerNow, true);
                }
            }
        } catch (e) {}
    };

    if (!isRefresh) {
        refreshData(); 
    }

    const stClassId = String(st.classId || st.class_id || st.class || currUser.classId || currUser.class_id || '').trim();
    const stClassObj = (appState.classes || []).find(c => 
        String(c.id).toLowerCase() === stClassId.toLowerCase() || 
        String(c.name).toLowerCase() === stClassId.toLowerCase()
    );
    const stClassName = stClassObj ? stClassObj.name : '';

    if (!appState.completedExams) appState.completedExams = JSON.parse(localStorage.getItem('madrasah_completed_exams')) || {};
    if (!appState.activeExamSessions) appState.activeExamSessions = JSON.parse(localStorage.getItem('madrasah_active_exam_sessions')) || {};

    // Opening the assessment MENU must always show its schedule list.
    // A previously stored CBT attempt belongs to its individual schedule card,
    // where students may explicitly choose "Lanjutkan Ujian". Auto-resuming
    // any saved attempt here used to trigger that schedule's prerequisite popup
    // before other unrelated schedules were even visible.
    // Do not discard stored attempts during menu navigation; the original CBT
    // resume path still handles them once the student selects that schedule.

    // Filter exams assigned to ALL or to the student's specific class (exclude event containers)
    const displayExams = (appState.exams || []).filter(ex => {
        if (ex.recordType === 'EVENT') return false;
        if (!ex.classes || !Array.isArray(ex.classes) || ex.classes.length === 0) return true;
        const clsArr = ex.classes;
        if (clsArr.includes('ALL') || clsArr.includes('Semua Kelas')) return true;
        if (!stClassId && !stClassName) return true; // If student class is unassigned, show exams so list isn't blank
        return clsArr.some(c => {
            const cStr = String(c).toLowerCase().trim();
            return cStr === 'all' ||
                   cStr === 'semua kelas' ||
                   cStr === stClassId.toLowerCase() || 
                   (stClassName && cStr === stClassName.toLowerCase()) || 
                   (stClassObj && cStr === String(stClassObj.id).toLowerCase());
        });
    });

    // Fetch LKPDs assigned to student class & active
    let studentLkpds = [];
    try {
        const storageKey = typeof window.getLkpdStorageKey === 'function' ? window.getLkpdStorageKey() : 'madrasah_lkpdList';
        const lkpdList = typeof initLkpdState === 'function' ? initLkpdState() : (JSON.parse(localStorage.getItem(storageKey)) || []);
        studentLkpds = (lkpdList || []).filter(lk => {
            if (lk.status === 'inactive') return false;
            const rawClassId = String(lk.classId || '').toLowerCase().trim();
            const rawClassName = String(lk.className || '').toLowerCase().trim();
            
            if (!lk.classId || rawClassId === 'all' || rawClassName === 'semua kelas') return true;
            if (!stClassId && !stClassName) return true;
            
            const sIdStr = stClassId.toLowerCase();
            const sNameStr = (stClassName || '').toLowerCase().trim();

            return rawClassId === 'all' ||
                   rawClassId === 'semua kelas' ||
                   rawClassId === sIdStr ||
                   rawClassName === sIdStr ||
                   (sNameStr && rawClassName === sNameStr) ||
                   (sNameStr && rawClassId === sNameStr) ||
                   (stClassObj && rawClassId === String(stClassObj.id).toLowerCase());
        });
    } catch(e) {
        console.warn('Gagal memuat LKPD:', e);
    }

    // Sort newest created exams first
    displayExams.sort((a, b) => {
        const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        if (tA && tB && tA !== tB) return tB - tA;
        return (appState.exams.indexOf(b) - appState.exams.indexOf(a));
    });

    // 1. Helper to check LKPD expiry (by date only)
    const isLkpdExpired = (lk) => {
        if (!lk.date) return false;
        const now = new Date();
        now.setHours(0,0,0,0);
        let lkDate;
        if (lk.date.includes('-')) {
            const p = lk.date.split('-');
            lkDate = new Date(parseInt(p[0]), parseInt(p[1])-1, parseInt(p[2]));
        } else {
            return false;
        }
        lkDate.setHours(0,0,0,0);
        return lkDate.getTime() < now.getTime();
    };

    const activeCards = [];
    const historyCards = [];

    displayExams.forEach(ex => {
        const stId = st.id || currUser.id || '';
        const key1 = stId + '_' + ex.id;
        const key2 = String(stId) + '_' + String(ex.id);

        const isDone = Boolean(
            (appState.completedExams && (appState.completedExams[key1] || appState.completedExams[key2])) ||
            (localStorage.getItem('madrasah_completed_exams') && (JSON.parse(localStorage.getItem('madrasah_completed_exams'))[key1] || JSON.parse(localStorage.getItem('madrasah_completed_exams'))[key2]))
        );

        const activeSessions = appState.activeExamSessions || JSON.parse(localStorage.getItem('madrasah_active_exam_sessions') || '{}') || {};
        const hasActiveSession = Boolean(
            (activeSessions[key1] && activeSessions[key1].status === 'active' && activeSessions[key1].timeLeft > 0) ||
            (activeSessions[key2] && activeSessions[key2].status === 'active' && activeSessions[key2].timeLeft > 0)
        );

        const schedInfo = getExamScheduleInfo(ex);

        // STUDENT_LIST_HIDE_FUTURE_V1: jadwal yang waktunya belum tiba tidak
        // tampil sama sekali di daftar siswa (bukan cuma tombol dikunci).
        // Ujian yang sudah dikerjakan (isDone) atau sedang berjalan
        // (hasActiveSession) tetap tampil.
        if (!isDone && !hasActiveSession && schedInfo.status === 'not_started') return;

        const grades = appState.studentExamGrades || JSON.parse(localStorage.getItem('madrasah_student_exam_grades') || '{}') || {};
        const gr = grades[key1] || grades[key2];
        // SHOW_SCORE_HIDE_V1: centang "Tampilkan Nilai ke Siswa" mati ->
        // angka nilai tidak ditampilkan di kartu siswa (sama seperti review).
        const scoreText = ex.showScore === false
            ? 'Nilai: Disembunyikan Guru'
            : (gr ? (gr.finalScore !== null && gr.finalScore !== undefined ? `Nilai: ${gr.finalScore}` : 'Nilai: Sedang Dikoreksi') : 'Selesai');

        let badgeHtml = '';
        let actionBtnHtml = '';
        let statusNoticeHtml = '';

        if (isDone) {
            badgeHtml = `<span class="px-2.5 py-1 bg-slate-100 text-slate-600 rounded-xl text-[10px] font-bold">Sudah Dikerjakan</span>`;
            let downloadBtnHtml = '';
            // SHOW_SCORE_HIDE_V1: nilai tersamar dari server (finalScore null)
            // tetap berarti koreksi selesai bila showScore mati.
            const resultIsFinal = Boolean(gr && gr.isGraded === true && (ex.showScore === false || (gr.finalScore !== null && gr.finalScore !== undefined)));
            if (ex.allowDownloadResult && resultIsFinal) {
                downloadBtnHtml = `
                    <button type="button" onclick="downloadStudentExamPDF('${ex.id}')" class="mt-2 w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs transition cursor-pointer flex items-center justify-center gap-1.5 shadow-sm">
                        <i class="fa-solid fa-file-pdf"></i> Download Hasil Ujian
                    </button>
                `;
            } else if (ex.allowDownloadResult && !resultIsFinal) {
                downloadBtnHtml = `
                    <div class="mt-2 w-full py-2.5 px-3 bg-amber-50 border border-amber-100 text-amber-700 font-semibold rounded-xl text-[11px] text-center">
                        <i class="fa-solid fa-hourglass-half mr-1"></i> PDF hasil tersedia setelah koreksi selesai
                    </div>
                `;
            }
            // CBT_REVIEW_GATE_V1: review opens after the exam window ends for
            // everyone (window end + duration) or when the teacher opens it.
            const reviewOpenNow = ex.reviewOpen === true ||
                (schedInfo.endDate && Date.now() > schedInfo.endDate.getTime() + (Math.max(1, parseInt(ex.duration || 60, 10) || 60) * 60000));
            const reviewBtnHtml = reviewOpenNow ? `
                    <button type="button" onclick="window.openStudentExamReviewModal('${ex.id}')" class="w-full py-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-extrabold rounded-2xl text-xs transition cursor-pointer flex items-center justify-center gap-1.5 border border-emerald-200">
                        <i class="fa-solid fa-eye"></i> Lihat & Review Soal
                    </button>` : `
                    <div class="w-full py-2.5 px-3 bg-slate-50 border border-slate-200 text-slate-500 font-semibold rounded-2xl text-[11px] text-center flex items-center justify-center gap-1.5">
                        <i class="fa-solid fa-lock"></i> Review dibuka setelah ujian berakhir untuk semua siswa
                    </div>`;
            actionBtnHtml = `
                <div class="space-y-2 w-full">
                    <div class="p-3 bg-slate-50 rounded-2xl text-xs font-bold text-emerald-700 text-center border border-slate-100">✓ Ujian Selesai. ${scoreText}</div>
                    ${reviewBtnHtml}
                    ${downloadBtnHtml}
                </div>
            `;
        } else if (hasActiveSession) {
            badgeHtml = `<span class="px-2.5 py-1 bg-amber-100 text-amber-800 rounded-xl text-[10px] font-bold animate-pulse">Sedang Berlangsung</span>`;
            actionBtnHtml = `<button type="button" onclick="confirmStartStudentExam('${ex.id}')" class="w-full py-3 bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded-2xl text-xs shadow transition cursor-pointer flex items-center justify-center gap-1.5"><i class="fa-solid fa-play"></i> Lanjutkan Ujian</button>`;
        } else if (!schedInfo.canStart) {
            if (schedInfo.status === 'not_started') {
                badgeHtml = `<span class="px-2.5 py-1 bg-sky-100 text-sky-800 rounded-xl text-[10px] font-bold">Belum Dimulai</span>`;
                actionBtnHtml = `<button type="button" onclick="showScheduleNotStartedAlert('${ex.id}')" class="w-full py-3 bg-slate-100 hover:bg-slate-200 text-slate-600 font-semibold rounded-2xl text-xs transition cursor-pointer flex items-center justify-center gap-1.5"><i class="fa-solid fa-lock text-sky-600"></i> Belum Waktu Ujian</button>`;
                statusNoticeHtml = `<div class="p-2.5 bg-sky-50 border border-sky-100 rounded-2xl text-[11px] text-sky-700 flex items-center gap-1.5"><i class="fa-solid fa-clock text-sky-500"></i> Dimulai tanggal <b>${ex.date || '-'}</b> pukul <b>${ex.startTime || '07:30'} WIB</b></div>`;
            } else {
                badgeHtml = `<span class="px-2.5 py-1 bg-rose-100 text-rose-800 rounded-xl text-[10px] font-bold">Jadwal Berakhir</span>`;
                actionBtnHtml = `
                    <div class="space-y-2 w-full">
                        <button type="button" onclick="showScheduleExpiredAlert('${ex.id}')" class="w-full py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-500 font-semibold rounded-2xl text-xs transition cursor-pointer flex items-center justify-center gap-1.5"><i class="fa-solid fa-calendar-xmark text-rose-500"></i> Jadwal Sudah Lewat</button>
                        <div class="w-full py-2 px-3 bg-slate-50 border border-slate-100 text-slate-500 font-semibold rounded-2xl text-[11px] text-center">
                            Review jawaban tersedia hanya untuk ujian yang sudah dikerjakan.
                        </div>
                    </div>
                `;
                statusNoticeHtml = `<div class="p-2.5 bg-rose-50 border border-rose-100 rounded-2xl text-[11px] text-rose-700 flex items-center gap-1.5"><i class="fa-solid fa-triangle-exclamation text-rose-500"></i> Batas jadwal pelaksanaan ujian ini telah berakhir</div>`;
            }
        } else {
            badgeHtml = `<span class="px-2.5 py-1 bg-emerald-100 text-emerald-800 rounded-xl text-[10px] font-bold">Ujian Aktif</span>`;
            actionBtnHtml = `<button type="button" onclick="confirmStartStudentExam('${ex.id}')" class="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-2xl text-xs shadow transition cursor-pointer flex items-center justify-center gap-1.5"><i class="fa-solid fa-pen-to-square"></i> Kerjakan Ujian</button>`;
        }

        const html = `
            <div data-learning-exam-schedule="${assessmentEscapeAttr(ex.id)}" class="bg-white p-6 rounded-3xl shadow-sm border border-slate-100 space-y-4 flex flex-col justify-between hover:border-emerald-200 transition">
                <div>
                    <div class="flex justify-between items-start gap-2">
                        ${badgeHtml}
                        <span class="text-xs font-mono text-slate-400"><i class="fa-solid fa-clock mr-1 text-slate-400"></i>${ex.duration} Menit</span>
                    </div>
                    <h3 class="font-bold text-slate-800 text-lg mt-2">${assessmentEscapeHtml(ex.title)}</h3>
                    <p class="text-xs text-slate-500 mt-1"><i class="fa-solid fa-calendar-days mr-1.5 text-emerald-600"></i>${ex.date || '-'} &nbsp;|&nbsp; <i class="fa-solid fa-clock mr-1 text-emerald-600"></i>${ex.startTime || '07:30'}${ex.endTime ? ' - ' + ex.endTime : ''} WIB</p>
                    ${ex.subject ? `<p class="text-xs text-slate-400 mt-1 font-medium"><i class="fa-solid fa-book mr-1.5 text-slate-400"></i>${ex.subject}</p>` : ''}
                    ${statusNoticeHtml ? `<div class="mt-3">${statusNoticeHtml}</div>` : ''}
                    <div data-learning-schedule-notice class="hidden"></div>
                </div>
                ${actionBtnHtml}
            </div>
        `;

        if (isDone || schedInfo.status === 'expired') {
            historyCards.push(html);
        } else {
            activeCards.push(html);
        }
    });

    studentLkpds.forEach(lk => {
        const safeStId = String(st.id || currUser.id || '');
        const safeStName = String(st.name || currUser.name || currUser.username || '').toLowerCase();
        
        const isLkpdDone = (lk.submissions || []).some(s => 
            String(s.studentId) === safeStId || 
            (safeStName && String(s.studentName || '').toLowerCase() === safeStName)
        );
        const sub = (lk.submissions || []).find(s => 
            String(s.studentId) === safeStId || 
            (safeStName && String(s.studentName || '').toLowerCase() === safeStName)
        );
        const scoreStr = sub && sub.score !== undefined ? `Nilai: ${sub.score}` : 'Selesai';
        const expired = isLkpdExpired(lk);

        const html = `
            <div class="bg-white p-6 rounded-3xl shadow-sm border border-slate-100 space-y-4 flex flex-col justify-between hover:border-teal-200 transition">
                <div>
                    <div class="flex justify-between items-start gap-2">
                        <span class="px-2.5 py-1 bg-teal-100 text-teal-800 rounded-xl text-[10px] font-bold">LKPD Interaktif</span>
                        <span class="text-xs font-mono text-slate-400"><i class="fa-solid fa-clock mr-1 text-slate-400"></i>${lk.durationMinutes || 45} Menit</span>
                    </div>
                    <h3 class="font-bold text-slate-800 text-lg mt-2">${assessmentEscapeHtml(lk.title)}</h3>
                    <p class="text-xs text-slate-500 mt-1"><i class="fa-solid fa-calendar-days mr-1.5 text-teal-600"></i>${lk.date || '-'} &nbsp;|&nbsp; <i class="fa-solid fa-book mr-1.5 text-teal-600"></i>${lk.subjectName || lk.subjectId || 'Mata Pelajaran'} &nbsp;|&nbsp; <i class="fa-solid fa-users mr-1 text-teal-600"></i>${lk.className || 'Kelas'}</p>
                    <p class="text-xs text-slate-400 mt-2 line-clamp-2">${lk.description || 'Lembar kerja peserta didik interaktif.'}</p>
                </div>
                ${isLkpdDone ? `
                    <div class="space-y-2 w-full">
                        <div class="p-3 bg-slate-50 rounded-2xl text-xs font-bold text-teal-700 text-center border border-slate-100">✓ LKPD Selesai. ${scoreStr}</div>
                        ${sub && sub.isGraded ? `
                            <button type="button" onclick="window.downloadLkpdStudentPdf('${lk.id}', '${safeStId}')" class="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs transition cursor-pointer flex items-center justify-center gap-1.5 shadow-sm">
                                <i class="fa-solid fa-file-pdf"></i> Download Hasil LKPD
                            </button>
                        ` : ''}
                        <button type="button" onclick="window.openStudentLkpdWorksheetModal('${lk.id}', '${safeStId}')" class="w-full py-2.5 bg-slate-800 hover:bg-slate-900 text-white font-bold rounded-xl text-xs transition cursor-pointer flex items-center justify-center gap-1.5">
                            <i class="fa-solid fa-eye"></i> Lihat Hasil Pengerjaan
                        </button>
                    </div>
                ` : (expired ? `
                     <div class="space-y-2 w-full">
                        <div class="p-3 bg-rose-50 rounded-2xl text-xs font-bold text-rose-700 text-center border border-rose-100"><i class="fa-solid fa-calendar-xmark mr-1.5"></i> Batas Waktu Terlewati</div>
                        <button type="button" onclick="window.openStudentLkpdWorksheetModal('${lk.id}', '${safeStId}')" class="w-full py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold rounded-xl text-xs transition cursor-pointer flex items-center justify-center gap-1.5">
                            <i class="fa-solid fa-eye"></i> Lihat Soal LKPD
                        </button>
                    </div>
                ` : `
                    <button type="button" onclick="openStudentLkpdWorksheetModal('${lk.id}', '${st.id}')" class="w-full py-3 bg-teal-600 hover:bg-teal-700 text-white font-semibold rounded-2xl text-xs shadow transition cursor-pointer flex items-center justify-center gap-1.5">
                        <i class="fa-solid fa-pen-nib"></i> Kerjakan LKPD
                    </button>
                `)}
            </div>
        `;

        if (isLkpdDone || expired) {
            historyCards.push(html);
        } else {
            activeCards.push(html);
        }
    });

    // Tab switch: 'aktif' (default) vs 'selesai'
    if (!window.__studentCbtTab) window.__studentCbtTab = 'aktif';
    const currentTab = window.__studentCbtTab;

    const tabButtonsHtml = `
        <div class="flex bg-slate-100 p-1 rounded-2xl gap-1 w-fit">
            <button type="button" onclick="switchStudentCbtTab('aktif')"
                class="px-5 py-2.5 rounded-xl text-xs font-bold transition-all duration-150 cursor-pointer flex items-center gap-2 ${currentTab === 'aktif' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'}">
                <i class="fa-solid fa-calendar-check"></i> Daftar Ujian Aktif
                ${activeCards.length > 0 ? `<span class="px-1.5 py-0.5 bg-emerald-100 text-emerald-700 rounded-lg text-[10px] font-black">${activeCards.length}</span>` : ''}
            </button>
            <button type="button" onclick="switchStudentCbtTab('selesai')"
                class="px-5 py-2.5 rounded-xl text-xs font-bold transition-all duration-150 cursor-pointer flex items-center gap-2 ${currentTab === 'selesai' ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}">
                <i class="fa-solid fa-clock-rotate-left"></i> Ujian Dikerjakan / Selesai
                ${historyCards.length > 0 ? `<span class="px-1.5 py-0.5 bg-slate-200 text-slate-600 rounded-lg text-[10px] font-black">${historyCards.length}</span>` : ''}
            </button>
        </div>
    `;

    const activeSectionHtml = (activeCards.length > 0 && currentTab === 'aktif') ? `
        <div class="space-y-4">
            <h2 class="text-sm font-black text-slate-800 flex items-center gap-2 uppercase tracking-wider">
                <span class="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center"><i class="fa-solid fa-calendar-check"></i></span>
                Jadwal Ujian & LKPD Aktif
            </h2>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                ${activeCards.join('')}
            </div>
        </div>
    ` : (currentTab === 'aktif' ? `
        <div class="bg-white p-12 rounded-3xl text-center text-slate-400 text-sm border border-slate-100 space-y-3">
            <i class="fa-solid fa-calendar-check text-4xl text-slate-200"></i>
            <p class="font-bold text-slate-600">Tidak ada ujian/LKPD aktif saat ini.</p>
            <p class="text-xs text-slate-400">Jadwal baru dari guru akan tampil di tab ini.</p>
        </div>
    ` : '');

    const historySectionHtml = (historyCards.length > 0 && currentTab === 'selesai') ? `
        <div class="space-y-4">
            <div class="flex items-center justify-between">
                <h2 class="text-sm font-black text-slate-500 flex items-center gap-2 uppercase tracking-wider">
                    <span class="w-8 h-8 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center"><i class="fa-solid fa-clock-rotate-left"></i></span>
                    Kartu Jadwal yang Sudah Dikerjakan / Selesai
                </h2>
                <span class="text-[10px] font-bold text-slate-400 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-100">${historyCards.length} Item Terdata</span>
            </div>
            <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                ${historyCards.join('')}
            </div>
        </div>
    ` : (currentTab === 'selesai' ? `
        <div class="bg-white p-12 rounded-3xl text-center text-slate-400 text-sm border border-slate-100 space-y-3">
            <i class="fa-solid fa-clock-rotate-left text-4xl text-slate-200"></i>
            <p class="font-bold text-slate-600">Belum ada ujian yang dikerjakan.</p>
            <p class="text-xs text-slate-400">Ujian yang sudah selesai akan terdata di tab ini.</p>
        </div>
    ` : '');

    container.innerHTML = `
        <div class="space-y-6 pb-8">
            <!-- Back to Dashboard Header -->
            <div class="flex items-center justify-between pb-3 border-b border-slate-200/60 mb-2">
                <button type="button" ${appState.settings?.studentExamFocusMode === true ? 'style="display:none"' : ''} onclick="window.studentGoBackToDashboard && window.studentGoBackToDashboard()" class="flex items-center gap-2 text-slate-600 hover:text-slate-850 transition font-bold text-xs sm:text-sm cursor-pointer">
                    <i class="fa-solid fa-arrow-left"></i>
                    <span>Kembali ke Dashboard Utama</span>
                </button>
                <span class="text-xs font-bold text-slate-400">Portal Ujian CBT & LKPD</span>
            </div>

            <div class="bg-white p-6 rounded-3xl shadow-sm border border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h1 class="text-xl sm:text-2xl font-bold text-slate-800">CBT / Ujian Online & LKPD Murid</h1>
                    <p class="text-xs text-slate-400 mt-0.5">Daftar ujian dan LKPD aktif yang siap dikerjakan untuk kelas: <span class="font-bold text-emerald-600">${assessmentEscapeHtml(stClassName || stClassId || 'Semua Kelas')}</span></p>
                </div>
                ${tabButtonsHtml}
                <button type="button" onclick="renderStudentCBTList(document.getElementById('view-container'))" class="self-start sm:self-auto px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-2xl transition flex items-center gap-2 cursor-pointer">
                    <i class="fa-solid fa-rotate mr-1"></i> Refresh Jadwal
                </button>
            </div>

            <div class="space-y-10">
                ${activeCards.length === 0 && historyCards.length === 0 ? `
                    <div class="bg-white p-12 rounded-3xl text-center text-slate-400 text-sm border border-slate-100 space-y-3">
                        <i class="fa-solid fa-calendar-xmark text-4xl text-slate-200"></i>
                        <div>
                            <p class="font-bold text-slate-600">Belum ada jadwal ujian atau LKPD.</p>
                            <p class="text-xs text-slate-400">Jadwal yang dibuat oleh guru akan muncul di sini secara otomatis.</p>
                        </div>
                    </div>
                ` : `
                    ${activeSectionHtml}
                    ${historySectionHtml}
                `}
            </div>
        </div>
    `;
    // Inform students on the precise linked schedule; never block this menu.
    void annotateStudentSchedulePrerequisites(container, st.id || currUser.id || '');
}

async function enforceLearningScheduleMaterialGate(schedule, studentId) {
    const scheduleId = String(schedule?.id || '').trim();
    if (!scheduleId) return { allowed: true, checked: false, linked: false };
    try {
        const response = await fetch('/api/learning/materials', { cache: 'no-store' });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || data.success === false) return { allowed: true, checked: false, linked: false };
        const materials = Array.isArray(data.materials) ? data.materials : [];
        const progressRows = Array.isArray(data.progress) ? data.progress : [];
        const sid = String(studentId || '');
        const linked = materials.filter(material =>
            // Legacy materials stored the selected CBT schedule in examId.
            String(material?.scheduleId || material?.examId || '') === scheduleId &&
            material?.requiresCompletionForLinks !== false
        );
        if (!linked.length) return { allowed: true, checked: true, linked: false };
        const incomplete = linked.filter(material => {
            const progress = progressRows.find(row =>
                String(row?.materialId || '') === String(material?.id || '') &&
                (!sid || String(row?.studentId || '') === sid)
            ) || material?.progress || null;
            return !(progress && (progress.status === 'completed' || Number(progress.progressPercent || 0) >= 100));
        });
        if (!incomplete.length) return { allowed: true, checked: true, linked: true };
        return {
            allowed: false, checked: true, linked: true,
            materialId: incomplete[0]?.id || '',
            materialTitle: incomplete[0]?.title || 'Materi pembelajaran',
            message: incomplete.length === 1
                ? 'Selesaikan materi pembelajaran "' + String(incomplete[0].title || 'materi pembelajaran') + '" terlebih dahulu sebelum mengerjakan jadwal asesmen ini.'
                : 'Selesaikan semua materi pembelajaran yang menjadi prasyarat jadwal asesmen ini terlebih dahulu.'
        };
    } catch (err) {
        console.warn('Prasyarat materi pada jadwal tidak dapat diperiksa:', err);
        return { allowed: true, checked: false, linked: false };
    }
}
function openLearningMaterialPrerequisitePopup(gate) {
    const materialId = String(gate?.materialId || '');
    const materialTitle = String(gate?.materialTitle || 'Materi pembelajaran');
    const message = String(gate?.message || 'Selesaikan materi pembelajaran terlebih dahulu sebelum mengerjakan jadwal asesmen ini.');
    const container = document.getElementById('modal-container') || document.body;
    const existing = document.getElementById('learning-material-prerequisite-modal');
    if (existing) existing.remove();
    const overlay = document.createElement('div');
    overlay.id = 'learning-material-prerequisite-modal';
    overlay.className = 'fixed inset-0 z-[120] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4';
    overlay.innerHTML = `
        <div class="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden">
            <div class="p-6 text-center">
                <div class="mx-auto w-16 h-16 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center text-2xl mb-4"><i class="fa-solid fa-lock"></i></div>
                <h3 class="text-xl font-black text-slate-900">Jadwal Asesmen Terkunci</h3>
                <p class="mt-2 text-sm text-slate-600 leading-relaxed">${assessmentEscapeHtml(message)}</p>
                <div class="mt-4 px-4 py-3 rounded-2xl bg-emerald-50 border border-emerald-100 text-emerald-800 text-xs font-bold"><i class="fa-solid fa-book-open mr-1.5"></i>${assessmentEscapeHtml(materialTitle)}</div>
            </div>
            <div class="px-6 pb-6">
                <button type="button" id="learning-prerequisite-open-btn" class="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm shadow-lg transition"><i class="fa-solid fa-arrow-right mr-2"></i>Selesaikan Materi Sekarang</button>
            </div>
        </div>`;
    container.appendChild(overlay);
    const btn = overlay.querySelector('#learning-prerequisite-open-btn');
    if (btn) btn.addEventListener('click', async () => {
        overlay.remove();
        if (!materialId) {
            if (typeof window.navigateTo === 'function') window.navigateTo('learning_student');
            return;
        }
        if (typeof window.openLearningMaterial === 'function') await window.openLearningMaterial(materialId);
        else if (typeof window.navigateTo === 'function') window.navigateTo('learning_student');
    });
}
window.openLearningMaterialPrerequisitePopup = openLearningMaterialPrerequisitePopup;

window.confirmStartStudentExam = async function(examId) {
    const ex = appState.exams.find(e => String(e.id) === String(examId));
    if (!ex) return;
    
    const currUser = appState.currentUser || {};
    const st = (appState.students || []).find(s => 
        String(s.id) === String(currUser.id) || 
        (currUser.username && String(s.username).toLowerCase() === String(currUser.username).toLowerCase()) ||
        (currUser.nis && String(s.nis) === String(currUser.nis))
    ) || currUser || {};

    const stId = st.id || currUser.id || '';
    const key1 = stId + '_' + ex.id;
    const key2 = String(stId) + '_' + String(ex.id);

    const activeSessions = appState.activeExamSessions || JSON.parse(localStorage.getItem('madrasah_active_exam_sessions') || '{}') || {};
    const hasActiveSession = Boolean(
        (activeSessions[key1] && activeSessions[key1].status === 'active' && activeSessions[key1].timeLeft > 0) ||
        (activeSessions[key2] && activeSessions[key2].status === 'active' && activeSessions[key2].timeLeft > 0)
    );

    const schedInfo = getExamScheduleInfo(ex);

    if (!hasActiveSession && !schedInfo.canStart) {
        if (schedInfo.status === 'not_started') {
            showScheduleNotStartedAlert(examId);
        } else {
            showScheduleExpiredAlert(examId);
        }
        return;
    }
    
    // Prerequisites apply only when starting this schedule for the first time.
    // An already-running attempt must remain resumable.
    if (!hasActiveSession) {
        const learningGate = await enforceLearningScheduleMaterialGate(ex, stId);
        if (!learningGate.allowed) {
            openLearningMaterialPrerequisitePopup(learningGate);
            return;
        }
    }

    const modal = document.getElementById('modal-container');
    if (modal) {
        modal.innerHTML = `
            <div class="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/80 backdrop-blur-sm p-4 overflow-y-auto">
                <div class="bg-white w-full max-w-md rounded-3xl shadow-2xl overflow-hidden my-8 flex flex-col max-h-[calc(100vh-4rem)]">
                    <div class="p-6 border-b border-slate-100 flex items-center space-x-4 shrink-0">
                        <div class="w-12 h-12 bg-emerald-100 text-emerald-600 rounded-2xl flex items-center justify-center text-xl">
                            <i class="fa-solid fa-laptop-file"></i>
                        </div>
                        <div>
                            <h3 class="font-bold text-slate-800 text-lg">Mulai Ujian CBT</h3>
                            <p class="text-xs text-slate-500">Konfirmasi kesiapan Anda</p>
                        </div>
                    </div>
                    <div class="p-6 space-y-4 text-sm text-slate-700 overflow-y-auto flex-1 custom-scrollbar">
                        <div class="grid grid-cols-2 gap-4">
                            <div>
                                <p class="text-xs text-slate-400">Mata Pelajaran</p>
                                <p class="font-bold text-slate-800">${assessmentEscapeHtml(ex.subject || 'Ujian Madrasah')}</p>
                            </div>
                            <div>
                                <p class="text-xs text-slate-400">Judul Ujian</p>
                                <p class="font-bold text-slate-800">${assessmentEscapeHtml(ex.title)}</p>
                            </div>
                            <div>
                                <p class="text-xs text-slate-400">Jadwal</p>
                                <p class="font-bold text-slate-800">${assessmentEscapeHtml(ex.date || '')} - ${assessmentEscapeHtml(ex.startTime || '07:30')}</p>
                            </div>
                            <div>
                                <p class="text-xs text-slate-400">Durasi Waktu</p>
                                <p class="font-bold text-slate-800">${assessmentEscapeHtml(ex.duration ?? '')} Menit</p>
                            </div>
                        </div>
                        <div class="bg-rose-50 border border-rose-100 p-4 rounded-2xl text-xs text-rose-700 space-y-1">
                            <p class="font-bold"><i class="fa-solid fa-triangle-exclamation mr-1"></i> Peraturan Ujian:</p>
                            <ul class="list-disc list-inside space-y-0.5 ml-1">
                                <li>Dilarang berdiskusi.</li>
                                <li>Dilarang keluar tab atau membuka aplikasi lain.</li>
                                <li>Pelanggaran akan otomatis dilaporkan ke pengawas.</li>
                            </ul>
                        </div>
                    </div>
                    <div class="p-6 bg-slate-50 flex justify-end gap-3 rounded-b-3xl">
                        <button type="button" onclick="document.getElementById('modal-container').innerHTML=''; window.onLearningCbtSessionEnded?.()" class="px-5 py-2.5 text-xs font-semibold text-slate-600 bg-white border border-slate-200 rounded-xl hover:bg-slate-100 transition">Batal</button>
                        <button type="button" onclick="document.getElementById('modal-container').innerHTML=''; startStudentExam(${assessmentInlineArg(ex.id)});" class="px-5 py-2.5 text-xs font-semibold text-white bg-emerald-600 rounded-xl hover:bg-emerald-700 shadow-sm transition">Mulai Ujian</button>
                    </div>
                </div>
            </div>
        `;
    }
}

function showExamMessageModal(title, message, examId = '', studentId = '', isBroadcast = false) {
    const container = document.body;
    let modal = document.getElementById('exam-message-overlay');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'exam-message-overlay';
        modal.className = 'fixed inset-0 z-[100] flex items-center justify-center bg-blue-900/60 backdrop-blur-md p-4';
        container.appendChild(modal);
    }
    
    modal.innerHTML = `
        <div class="bg-blue-600 w-full max-w-lg rounded-3xl shadow-2xl p-8 space-y-6 text-center border border-blue-400">
            <div class="w-20 h-20 bg-blue-500 rounded-full flex items-center justify-center mx-auto text-4xl text-white shadow-inner">
                <i class="fa-solid fa-bell"></i>
            </div>
            <div>
                <h3 class="text-2xl font-bold text-white mb-2">${assessmentEscapeHtml(title)}</h3>
                <p class="text-blue-100 text-lg leading-relaxed">${assessmentEscapeHtml(message)}</p>
            </div>
            <button type="button" onclick="dismissStudentExamMessage(${assessmentInlineArg(examId)}, ${assessmentInlineArg(studentId)}, ${Boolean(isBroadcast)}); const el = document.getElementById('exam-message-overlay'); if (el) el.remove();" class="px-8 py-3 bg-white text-blue-700 font-bold rounded-2xl shadow hover:bg-blue-50 transition w-full cursor-pointer">Mengerti</button>
        </div>
    `;
}

// CBT_ENTRY_FIXES_V1: attempt-start preflight with a realistic timeout and one
// automatic retry. A busy server (many students starting at once) regularly
// needs more than the old 4s, which surfaced as a bogus "check connection".
async function cbtStartAttemptWithRetry(st, ex) {
    let lastError = null;
    for (let attempt = 0; attempt < 2; attempt++) {
        if (attempt > 0) await new Promise(resolve => setTimeout(resolve, 800));
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 10000);
        try {
            const res = await fetch('/api/exam/attempt/start', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ studentId: st.id, examId: ex.id, deviceSessionId: getCbtDeviceSessionId() }),
                signal: controller.signal
            });
            const data = await res.json().catch(() => ({ success: false }));
            if (!data.success) {
                return { ok: false, rejected: true, message: data.message || 'Ujian tidak dapat dimulai atau dilanjutkan.' };
            }
            return { ok: true, session: data.session && typeof data.session === 'object' ? data.session : null };
        } catch (err) {
            lastError = err;
        } finally {
            clearTimeout(timeout);
        }
    }
    return { ok: false, rejected: false, error: lastError };
}

async function startStudentExam(examId) {
    const ex = appState.exams.find(e => String(e.id) === String(examId));
    if (!ex) {
        showToast('Ujian tidak ditemukan!', 'error');
        return;
    }

    const currUser = appState.currentUser || {};
    const st = appState.currentUser && appState.currentUser.id ? 
        (appState.students.find(s => String(s.id) === String(appState.currentUser.id)) || appState.currentUser) : 
        (appState.students[0] || { id: 'STU001', name: 'Siswa Contoh' });

    const stId = st.id || currUser.id || '';



    const key1 = stId + '_' + ex.id;
    const key2 = String(stId) + '_' + String(ex.id);

    const activeSessions = appState.activeExamSessions || JSON.parse(localStorage.getItem('madrasah_active_exam_sessions') || '{}') || {};
    const hadLocalSession = Boolean(activeSessions[key1] || activeSessions[key2]);
    const hasActiveSession = Boolean(
        (activeSessions[key1] && activeSessions[key1].status === 'active' && activeSessions[key1].timeLeft > 0) ||
        (activeSessions[key2] && activeSessions[key2].status === 'active' && activeSessions[key2].timeLeft > 0)
    );

    // Gate the selected schedule, never access to the assessment menu or
    // resumption of an already-running attempt.
    if (!hasActiveSession) {
        const learningGate = await enforceLearningScheduleMaterialGate(ex, stId);
        if (!learningGate.allowed) {
            openLearningMaterialPrerequisitePopup(learningGate);
            return;
        }
    }

    const schedInfo = getExamScheduleInfo(ex);

    if (!hasActiveSession && !schedInfo.canStart) {
        if (schedInfo.status === 'not_started') {
            showScheduleNotStartedAlert(examId);
        } else {
            showScheduleExpiredAlert(examId);
        }
        return;
    }
    
    // CBT_LOAD_ORDER_V2: activate/restore the authoritative attempt before requesting its question packet.
    // The server intentionally refuses /start-questions until an active attempt exists.
    let serverAttemptReady = false;
    let preflightSession = null;
    const preflight = await cbtStartAttemptWithRetry(st, ex);
    if (preflight.ok) {
        serverAttemptReady = true;
        preflightSession = preflight.session;
    } else if (preflight.rejected) {
        showToast(preflight.message, 'error');
        return;
    } else if (!hasActiveSession) {
        // Preserve offline-first continuation only for an already-active local attempt.
        console.warn('Gagal mengaktifkan attempt CBT di server:', preflight.error);
        showToast('Gagal memulai ujian. Periksa koneksi lalu coba lagi.', 'error');
        return;
    } else {
        console.warn('Server attempt sementara tidak terjangkau; mencoba cache CBT yang sudah disanitasi.', preflight.error);
    }

    // 1. Fetch server-generated, server-shuffled, and sanitized questions.
    // Legacy browser caches are sanitized again before any offline continuation.
    if (!appState.studentExamQuestions) appState.studentExamQuestions = JSON.parse(localStorage.getItem('madrasah_student_exam_questions')) || {};
    if (!appState.studentExamAnswers) appState.studentExamAnswers = JSON.parse(localStorage.getItem('madrasah_student_exam_answers') || '{}') || {};
    if (!appState.completedExams) appState.completedExams = JSON.parse(localStorage.getItem('madrasah_completed_exams') || '{}') || {};
    if (!appState.studentExamGrades) appState.studentExamGrades = JSON.parse(localStorage.getItem('madrasah_student_exam_grades') || '{}') || {};
    if (!appState.activeExamSessions) appState.activeExamSessions = activeSessions;

    const examQuestionKey = st.id + '_' + ex.id;
    const serverAnswerCount = preflightSession?.answers && typeof preflightSession.answers === 'object'
        ? Object.keys(preflightSession.answers).length : 0;
    const serverQuestionCount = Number(preflightSession?.totalQuestions || 0);

    if (serverAttemptReady && hadLocalSession && preflightSession && serverAnswerCount === 0 && serverQuestionCount === 0) {
        // CBT_RESET_RECONCILE_V2: the browser believed an attempt was active, but
        // the authoritative server has just created a fresh empty attempt. Treat
        // all matching local state/queued writes as belonging to the old reset attempt.
        delete appState.activeExamSessions[examQuestionKey];
        delete appState.studentExamAnswers[examQuestionKey];
        delete appState.studentExamQuestions[examQuestionKey];
        delete appState.completedExams[examQuestionKey];
        delete appState.studentExamGrades[examQuestionKey];

        const cleanedQueue = getPendingOfflineQueue().filter(item =>
            !(String(item?.studentId) === String(st.id) && String(item?.examId) === String(ex.id))
        );
        setPendingOfflineQueue(cleanedQueue);
        window._pendingOfflineAnswers = cleanedQueue;

        safeSetStorage('madrasah_active_exam_sessions', appState.activeExamSessions);
        safeSetStorage('madrasah_student_exam_answers', appState.studentExamAnswers);
        safeSetStorage('madrasah_student_exam_questions', appState.studentExamQuestions);
        safeSetStorage('madrasah_completed_exams', appState.completedExams);
        safeSetStorage('madrasah_student_exam_grades', appState.studentExamGrades);
    }

    let questions = appState.studentExamQuestions[examQuestionKey];
    if (Array.isArray(questions) && questions.length > 0) {
        questions = questions.map(stripStudentQuestionSecrets).filter(Boolean);
    } else {
        questions = [];
    }

    if (serverAttemptReady) {
        try {
            const qRes = await fetch('/api/exam/attempt/start-questions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ studentId: st.id, examId: ex.id })
            });
            const qData = await qRes.json().catch(() => ({ success: false }));
            if (!qData.success) {
                showToast(qData.message || 'Paket soal ujian gagal dimuat.', 'error');
                return;
            }
            if (Array.isArray(qData.questions) && qData.questions.length > 0) {
                questions = qData.questions.map(stripStudentQuestionSecrets).filter(Boolean);
            }
        } catch (err) {
            if (questions.length === 0) {
                console.warn('Network error fetching server questions:', err);
                showToast('Paket soal ujian belum dapat dimuat. Periksa koneksi lalu coba lagi.', 'error');
                return;
            }
            console.warn('Network error fetching server questions, using sanitized resume cache:', err);
        }
    }

    if (!Array.isArray(questions) || questions.length === 0) {
        showToast('Paket soal ujian kosong. Hubungi guru atau administrator ujian.', 'error');
        return;
    }
    appState.studentExamQuestions[examQuestionKey] = questions;
    safeSetStorage('madrasah_student_exam_questions', appState.studentExamQuestions);

    // 2. Ensure active exam session & answers & timer continuation
    if (!appState.activeExamSessions) appState.activeExamSessions = JSON.parse(localStorage.getItem('madrasah_active_exam_sessions')) || {};
    let sessionData = appState.activeExamSessions[st.id + '_' + ex.id];
    const durationSec = parseInt(ex.duration || 60) * 60;

    if (!sessionData) {
        sessionData = {
            startTime: Date.now(),
            startedAt: Date.now(),
            endsAt: Date.now() + (durationSec * 1000),
            durationSec: durationSec,
            duration: ex.duration,
            minDuration: Math.max(0, parseInt(ex.minDuration || 0, 10)) || 0,
            startedAt: Date.now(),
            status: 'active',
            answers: {},
            flagged: {},
            fontScale: 1,
            currentIndex: 0,
            totalQuestions: questions.length,
            answeredCount: 0,
            timeLeft: durationSec
        };
        appState.activeExamSessions[st.id + '_' + ex.id] = sessionData;
        safeSetStorage('madrasah_active_exam_sessions', appState.activeExamSessions);
        
        // Poin 10: Authoritative attempt start with answer & state recovery
        try {
            const startController = new AbortController();
            const startTimeout = setTimeout(() => startController.abort(), 2500);
            const startRes = await fetch('/api/exam/attempt/start', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ studentId: st.id, examId: ex.id, totalQuestions: questions.length, deviceSessionId: getCbtDeviceSessionId() }),
                signal: startController.signal
            });
            clearTimeout(startTimeout);
            const res = await startRes.json();
            if (res.success && res.session) {
                if (res.session.endsAt) sessionData.endsAt = res.session.endsAt;
                if (res.session.startedAt) sessionData.startedAt = new Date(res.session.startedAt).getTime() || Number(res.session.startedAt) || sessionData.startedAt;
                if (typeof res.session.remainingTime === 'number') sessionData.timeLeft = res.session.remainingTime;
                if (res.session.answers && Object.keys(res.session.answers).length > 0) {
                    // Server wins over ordinary local cache; only write-ahead answers
                    // that are still pending may override the server snapshot.
                    const pendingResumeAnswers = getPendingAnswersForExam(st.id, ex.id);
                    sessionData.answers = { ...sessionData.answers, ...res.session.answers, ...pendingResumeAnswers };
                    sessionData.answeredCount = Object.keys(sessionData.answers).length;
                }
                if (typeof res.session.currentIndex === 'number') {
                    sessionData.currentIndex = res.session.currentIndex;
                }
                safeSetStorage('madrasah_active_exam_sessions', appState.activeExamSessions);
            }
        } catch (e) {}
    } else {
        // Continue from existing session: accurately preserve timeLeft and apply any schedule duration additions
        const oldDurSec = sessionData.durationSec || (parseInt(sessionData.duration || 60, 10) * 60);
        if (durationSec > oldDurSec) {
            const addedSec = durationSec - oldDurSec;
            sessionData.timeLeft = Math.max(10, (sessionData.timeLeft || 0) + addedSec);
            sessionData.durationSec = durationSec;
            sessionData.duration = ex.duration;
            sessionData.extraTimeAdded = (sessionData.extraTimeAdded || 0) + addedSec;
            if (sessionData.endsAt) sessionData.endsAt += (addedSec * 1000);
        } else if (!sessionData.durationSec) {
            sessionData.durationSec = durationSec;
            sessionData.duration = ex.duration;
        }

        if (sessionData.timeLeft === undefined || sessionData.timeLeft === null) {
            sessionData.timeLeft = durationSec;
        }

        // Re-align startTime and endsAt
        if (!sessionData.endsAt) {
            sessionData.endsAt = Date.now() + (sessionData.timeLeft * 1000);
        }
        if (!sessionData.startedAt) {
            sessionData.startedAt = Date.now() - Math.max(0, (durationSec - sessionData.timeLeft) * 1000);
        }
        sessionData.minDuration = Math.max(0, parseInt(ex.minDuration || 0, 10)) || 0;
        sessionData.startTime = sessionData.startedAt;

        if (!sessionData.answers) sessionData.answers = {};
        if (sessionData.currentIndex === undefined) sessionData.currentIndex = 0;
        sessionData.totalQuestions = questions.length;
        sessionData.answeredCount = Object.keys(sessionData.answers).length;
        safeSetStorage('madrasah_active_exam_sessions', appState.activeExamSessions);
        
        // Poin 10: Sync attempt continuation & restore answers from server
        try {
            const startController = new AbortController();
            const startTimeout = setTimeout(() => startController.abort(), 2500);
            const startRes = await fetch('/api/exam/attempt/start', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ studentId: st.id, examId: ex.id, totalQuestions: questions.length, deviceSessionId: getCbtDeviceSessionId() }),
                signal: startController.signal
            });
            clearTimeout(startTimeout);
            const res = await startRes.json();
            if (res.success && res.session) {
                if (res.session.endsAt) sessionData.endsAt = res.session.endsAt;
                if (typeof res.session.remainingTime === 'number') sessionData.timeLeft = res.session.remainingTime;
                if (res.session.answers && Object.keys(res.session.answers).length > 0) {
                    // Server wins over ordinary local cache; only write-ahead answers
                    // that are still pending may override the server snapshot.
                    const pendingResumeAnswers = getPendingAnswersForExam(st.id, ex.id);
                    sessionData.answers = { ...sessionData.answers, ...res.session.answers, ...pendingResumeAnswers };
                    sessionData.answeredCount = Object.keys(sessionData.answers).length;
                }
                if (typeof res.session.currentIndex === 'number') {
                    sessionData.currentIndex = res.session.currentIndex;
                }
                safeSetStorage('madrasah_active_exam_sessions', appState.activeExamSessions);
            }
        } catch (e) {}
    }

    activeExamSession = {
        exam: ex,
        questions: questions,
        currentIndex: sessionData.currentIndex || 0,
        answers: sessionData.answers || {},
        flagged: sessionData.flagged || {},
        fontScale: sessionData.fontScale || 1,
        durationSec: sessionData.durationSec || durationSec,
        timeLeft: sessionData.timeLeft
    };
    window._cbtTakenOverHandled = false;

    // If remaining time is already expired, trigger immediate submit
    if (activeExamSession.timeLeft <= 0) {
        showToast('Waktu ujian telah habis.', 'info');
        submitExamFinal();
        return;
    }

    // Hide UI layout chrome
    const sidebar = document.getElementById('sidebar');
    const header = document.querySelector('header');
    if (sidebar) sidebar.style.display = 'none';
    if (header) header.style.display = 'none';

    // 3. DND & Screen Protection Init
    window._examInitWidth = window.innerWidth;
    window._examInitHeight = window.innerHeight;

    if ('wakeLock' in navigator) {
        navigator.wakeLock.request('screen').then(lock => {
            window._examWakeLock = lock;
        }).catch(() => {});
    }

    // The CBT player requests fullscreen only after its actual screen renders.

    // CBT_ANTI_COPY_V1: block right-click menu, copying/cutting question text,
    // and dragging question images out of the exam screen. The student's own
    // essay textarea stays exempt so they can manage their own text.
    if (!window._cbtAntiCopyAdded) {
        window._cbtAntiCopyAdded = true;
        const inExamScreen = (el) => !!(el && el.closest && el.closest('#cbt-active-exam-screen'));
        const isOwnTextField = (el) => !!(el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT'));
        document.addEventListener('contextmenu', (e) => {
            if (activeExamSession && inExamScreen(e.target)) e.preventDefault();
        });
        document.addEventListener('copy', (e) => {
            if (activeExamSession && inExamScreen(e.target) && !isOwnTextField(e.target)) e.preventDefault();
        });
        document.addEventListener('cut', (e) => {
            if (activeExamSession && inExamScreen(e.target) && !isOwnTextField(e.target)) e.preventDefault();
        });
        document.addEventListener('dragstart', (e) => {
            if (activeExamSession && inExamScreen(e.target) && e.target.tagName === 'IMG') e.preventDefault();
        });
    }

    // Global Violation Handler
    window.triggerExamViolation = function(reason) {
        if (!activeExamSession) return;
        const now = Date.now();
        // CBT_ENTRY_FIXES_V1: entry grace — the camera permission prompt and the
        // fullscreen transition fire blur/visibility events that are not cheating.
        if (window._cbtExamStartedAt && (now - window._cbtExamStartedAt) < 10000) return;
        if (window._lastViolationTime && (now - window._lastViolationTime < 3500)) return;
        window._lastViolationTime = now;

        const currentStudent = appState.currentUser && appState.currentUser.id ? appState.currentUser : (appState.students[0] || {});
        const key = currentStudent.id + '_' + activeExamSession.exam.id;

        if (!appState.studentTabSwitches) appState.studentTabSwitches = JSON.parse(localStorage.getItem('madrasah_student_tab_switches')) || {};
        if (!appState.studentOutOfTab) appState.studentOutOfTab = JSON.parse(localStorage.getItem('madrasah_student_out_of_tab')) || {};

        appState.studentTabSwitches[key] = (appState.studentTabSwitches[key] || 0) + 1;
        appState.studentOutOfTab[key] = true;
        safeSetStorage('madrasah_student_tab_switches', appState.studentTabSwitches);
        safeSetStorage('madrasah_student_out_of_tab', appState.studentOutOfTab);

        const count = appState.studentTabSwitches[key];
        showToast(`PERINGATAN: ${reason} (${count}x)!`, 'error');
        
        // Structured Violation Logger API call
        fetch('/api/exam/violation', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                studentId: currentStudent.id,
                examId: activeExamSession.exam.id,
                reason: reason,
                clientTimestamp: now
            })
        }).then(r => r.json()).then(res => {
            if (res.success && res.autoBlocked) {
                setStudentBlockState(activeExamSession.exam.id, currentStudent.id, true);
                showToast('Ujian diblokir otomatis oleh sistem karena melanggar batas aturan.', 'error');
                renderActiveExamScreen();
            }
        }).catch(() => {
            fetch('/api/exam/presence', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ examId: activeExamSession.exam.id, outOfTab: true })
            }).catch(() => {});
        });

        const autoBlock = parseInt(activeExamSession.exam.autoBlock) || 0;
        if (autoBlock > 0 && count >= autoBlock) {
            setStudentBlockState(activeExamSession.exam.id, currentStudent.id, true);
            syncExamStateToServer({ blocked: { [activeExamSession.exam.id + '_' + currentStudent.id]: true, [currentStudent.id + '_' + activeExamSession.exam.id]: true } });
            showToast('Ujian diblokir otomatis oleh sistem karena melanggar batas aturan.', 'error');
            renderActiveExamScreen();
            return;
        }

        const modal = document.getElementById('modal-container');
        if (modal) {
            modal.innerHTML = `
                <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/90 backdrop-blur-md p-4 animate-fade-in">
                    <div class="bg-white w-full max-w-md rounded-3xl shadow-2xl p-6 text-center space-y-4 border-2 border-rose-500">
                        <div class="w-16 h-16 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto text-3xl">
                            <i class="fa-solid fa-triangle-exclamation"></i>
                        </div>
                        <h3 class="font-bold text-slate-900 text-lg">Peringatan Pelanggaran Layar Ujian!</h3>
                        <div class="p-3 bg-rose-50 rounded-2xl text-xs text-rose-800 font-semibold space-y-1 text-left border border-rose-200">
                            <p><i class="fa-solid fa-circle-info mr-1"></i> <strong>Jenis Pelanggaran:</strong> ${assessmentEscapeHtml(reason)}</p>
                            <p><i class="fa-solid fa-clock-rotate-left mr-1"></i> <strong>Jumlah Pelanggaran:</strong> Pelanggaran ke-${count}</p>
                        </div>
                        <p class="text-xs text-slate-600 leading-relaxed">
                            Sistem mendeteksi bahwa layar Anda di-split screen, diubah ukurannya, atau Anda meninggalkan aplikasi ujian. Harap gunakan <strong>layar penuh (Fullscreen)</strong> dan tidak membuka aplikasi lain!
                        </p>
                        <button type="button" onclick="document.getElementById('modal-container').innerHTML=''; requestCbtFullscreen();" class="w-full py-3.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-2xl text-xs shadow-md transition cursor-pointer">
                            <i class="fa-solid fa-expand mr-1.5"></i> Saya Mengerti & Kembalikan Layar Penuh
                        </button>
                    </div>
                </div>
            `;
        }
    };

    if (!window._cbtVisibilityListenerAdded) {
        window._cbtVisibilityListenerAdded = true;

        // CBT_KEYBOARD_GUARD_V1: remember recent typing focus for the guard above.
        document.addEventListener('focusin', (e) => {
            if (e.target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || e.target.isContentEditable)) {
                window._cbtLastInputFocusAt = Date.now();
            }
        });
        document.addEventListener('focusout', (e) => {
            if (e.target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || e.target.isContentEditable)) {
                window._cbtLastInputBlurAt = Date.now();
            }
        });
        // CBT_KEYBOARD_GUARD_V2: real keystrokes in the page prove the student
        // is typing the exam answer, not interacting elsewhere.
        document.addEventListener('input', () => {
            window._cbtLastInputAt = Date.now();
        });
        
        document.addEventListener('visibilitychange', () => {
            if (!activeExamSession) return;
            if (document.hidden) {
                window.triggerExamViolation('Keluar Tab / Aplikasi Ujian');
            } else {
                const currentStudent = appState.currentUser && appState.currentUser.id ? appState.currentUser : (appState.students[0] || {});
                const key = currentStudent.id + '_' + activeExamSession.exam.id;
                appState.studentOutOfTab[key] = false;
                safeSetStorage('madrasah_student_out_of_tab', appState.studentOutOfTab);
                fetch('/api/exam/presence', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ examId: activeExamSession.exam.id, outOfTab: false })
                }).catch(() => {});
                showToast('Anda telah kembali ke tab ujian. Tetap fokus!', 'success');
            }
        });

        window.addEventListener('blur', () => {
            if (!activeExamSession) return;
            if (document.hidden) return; // Handled by visibilitychange

            const trustedReference = typeof window.isTrustedLearningReferenceFocus === 'function' &&
                window.isTrustedLearningReferenceFocus(String(activeExamSession.exam.id));
            if (trustedReference) return; // Focus inside explicitly authorized learning PDF/video only.

            // CBT_KEYBOARD_GUARD_V1: IME/keyboard window blur is not a violation.
            if (!cbtKeyboardLikely()) {
                window.triggerExamViolation('Keluar Fokus / Aplikasi Melayang (Pop-up/Floating)');
            } else {
                setTimeout(() => {
                    if (!document.hasFocus() && !document.hidden && !cbtKeyboardLikely()) {
                        window.triggerExamViolation('Keluar Fokus / Aplikasi Melayang (Pop-up/Floating)');
                    }
                }, 800);
            }
        });

        window.addEventListener('resize', () => {
            if (!activeExamSession) return;
            checkMultiWindowOrFloatingApp();
        });
    }

    // CBT_KEYBOARD_GUARD_V1: the virtual keyboard must never look like a
    // split-screen / focus-loss violation. Typing focus, the keyboard
    // open/close animation, IME window blur, and a shrunk visualViewport all
    // count as "keyboard likely".
    function cbtKeyboardLikely() {
        const el = document.activeElement;
        if (el && (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable)) return true;
        const now = Date.now();
        if (window._cbtLastInputFocusAt && (now - window._cbtLastInputFocusAt) < 2000) return true;
        if (window._cbtLastInputBlurAt && (now - window._cbtLastInputBlurAt) < 2000) return true;
        const vv = window.visualViewport;
        if (vv && vv.height < window.innerHeight - 100) return true;
        return false;
    }

    // Helper function to detect Multi-Window, Split-Screen, Floating Pop-up Apps, and Picture-in-Picture
    function checkMultiWindowOrFloatingApp() {
        if (!activeExamSession || document.hidden) return;

        // 1. Detect Split-Screen / Multi-Window / Pop-up View by viewport dimension shrinkage
        const screenW = screen.width || window.outerWidth || 360;
        const screenH = screen.height || window.outerHeight || 640;
        const currW = window.innerWidth;
        const currH = window.innerHeight;

        // Virtual keyboard on mobile reduces height, but width NEVER changes!
        // Therefore, width reduction < 82% of screen width indicates split-screen or pop-up view.
        const isWidthShrunk = currW < (screenW * 0.82);
        // Height reduction indicates top/bottom split-screen. With the virtual
        // keyboard up, only an extreme shrink (< 35% left) still counts.
        const isHeightShrunk = currH < (screenH * (cbtKeyboardLikely() ? 0.35 : 0.55));

        if (isWidthShrunk || isHeightShrunk) {
            if (!window._lastSplitScreenViolationTime || (Date.now() - window._lastSplitScreenViolationTime > 4000)) {
                window._lastSplitScreenViolationTime = Date.now();
                window.triggerExamViolation('Tampilan Multi-Window / Split-Screen / Pop-up View Terdeteksi');
            }
        }

        // 2. Detect Picture-in-Picture
        if (document.pictureInPictureElement) {
            window.triggerExamViolation('Picture-in-Picture (PiP) Terdeteksi');
        }

        // 3. Keep monitoring external focus loss; allow only a currently focused
        // trusted reference iframe within this same CBT page.
        const trustedReference = typeof window.isTrustedLearningReferenceFocus === 'function' &&
            window.isTrustedLearningReferenceFocus(String(activeExamSession.exam.id));
        if (!document.hasFocus() && !trustedReference) {
            if (!window._focusLostStartTime) {
                window._focusLostStartTime = Date.now();
            } else {
                const lostMs = Date.now() - window._focusLostStartTime;
                // CBT_KEYBOARD_GUARD_V2: even with the essay keyboard up, a
                // sustained focus loss with no typing in the page means the
                // student is interacting elsewhere (e.g. notification shade).
                const typingRecently = window._cbtLastInputAt && (Date.now() - window._cbtLastInputAt) < 3000;
                if ((lostMs > 1000 && !cbtKeyboardLikely()) || (lostMs > 3000 && !typingRecently)) {
                    window._focusLostStartTime = null;
                    window.triggerExamViolation('Aplikasi Melayang / Pop-up View Terdeteksi');
                }
            }
        } else {
            window._focusLostStartTime = null;
        }
    }

    if (window.__examTimerInterval) clearInterval(window.__examTimerInterval);
    window.__examTimerInterval = setInterval(() => {
        if (activeExamSession && activeExamSession.timeLeft > 0) {
            checkMultiWindowOrFloatingApp();
            activeExamSession.timeLeft--;
            updateCbtTimerDisplay();

            // Synchronize the server-authoritative timer with a backpressure-aware heartbeat.
            // A 15s base cadence plus jitter avoids hundreds of students hitting the service
            // on the same second. 429/503 responses use exponential backoff instead of retry storms.
            const heartbeatNow = Date.now();
            const heartbeatKey = String(st.id) + '_' + String(ex.id);
            if (examHeartbeatSessionKey !== heartbeatKey) {
                examHeartbeatSessionKey = heartbeatKey;
                examHeartbeatBackoffMs = 0;
                examHeartbeatNextAt = heartbeatNow + 1000 + Math.floor(Math.random() * 3000);
            }

            if (!examHeartbeatInFlight && heartbeatNow >= examHeartbeatNextAt) {
                examHeartbeatInFlight = true;
                const heartbeatController = typeof AbortController !== 'undefined' ? new AbortController() : null;
                const heartbeatTimeout = heartbeatController
                    ? setTimeout(() => heartbeatController.abort(), 8000)
                    : null;

                fetch('/api/exam/heartbeat', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        studentId: st.id,
                        examId: ex.id,
                        currentIndex: activeExamSession.currentIndex,
                        deviceSessionId: getCbtDeviceSessionId()
                    }),
                    ...(heartbeatController ? { signal: heartbeatController.signal } : {})
                })
                    .then(async res => {
                        const data = await res.json().catch(() => null);
                        if (!res.ok || !data || !data.success) {
                            scheduleNextExamHeartbeat(true, (res.status === 429 || res.status === 503) ? getRetryAfterMs(res) : 0);
                            return null;
                        }
                        scheduleNextExamHeartbeat(false, 0, Number(data.nextHeartbeatMs) || 0);
                        return data;
                    })
                    .then(data => {
                        if (!data || !activeExamSession) return;

                        // CBT_ONE_SESSION_V1: this exam was opened on another device.
                        if (data.sessionTakenOver) {
                            handleCbtSessionTakenOver();
                            return;
                        }

                        // CBT_RESET_EXIT_V1: pengawas me-reset attempt ini.
                        if (data.sessionReset) {
                            handleCbtSessionReset();
                            return;
                        }

                        // Server-authoritative timer synchronization
                        if (data.remainingTime !== null && data.remainingTime !== undefined) {
                            const diff = Math.abs(data.remainingTime - activeExamSession.timeLeft);
                            if (diff > 4) { // Re-align if local clock drifted by > 4s or was modified
                                activeExamSession.timeLeft = data.remainingTime;
                                if (appState.activeExamSessions && appState.activeExamSessions[st.id + '_' + ex.id]) {
                                    appState.activeExamSessions[st.id + '_' + ex.id].timeLeft = data.remainingTime;
                                    safeSetStorage('madrasah_active_exam_sessions', appState.activeExamSessions);
                                }
                                updateCbtTimerDisplay();
                            }
                        }

                        // Check blocked state
                        const wasBlocked = isStudentBlocked(ex.id, st.id);
                        if (!appState.blockedStudents) appState.blockedStudents = {};
                        appState.blockedStudents[st.id + '_' + ex.id] = data.blocked;
                        safeSetStorage('madrasah_blocked_students', appState.blockedStudents);

                        if (data.blocked && !wasBlocked) {
                            showToast('Ujian diblokir oleh pengawas.', 'error');
                            renderActiveExamScreen();
                            return;
                        } else if (!data.blocked && wasBlocked) {
                            const modalContainer = document.getElementById('modal-container');
                            if (modalContainer) modalContainer.innerHTML = '';
                            const msgOverlay = document.getElementById('exam-message-overlay');
                            if (msgOverlay) msgOverlay.remove();
                            const blockModal = document.getElementById('exam-blocked-modal');
                            if (blockModal) blockModal.remove();
                            showToast('Akses ujian Anda telah dibuka kembali oleh pengawas.', 'success');
                            renderActiveExamScreen();
                        }

                        // Check force finish state
                        if (data.forceFinished) {
                            showToast('Ujian diselesaikan oleh pengawas.', 'info');
                            submitExamFinal();
                            return;
                        }

                        // Check broadcast and personal messages
                        if (!appState.examMessages) appState.examMessages = {};

                        if (data.messageBroadcast) {
                            const bKey = 'broadcast_' + ex.id;
                            if (shouldShowExamMessage(bKey, data.messageBroadcast)) {
                                appState.examMessages[bKey] = data.messageBroadcast;
                                safeSetStorage('madrasah_exam_messages', appState.examMessages);
                                showExamMessageModal('Pengumuman Ujian', data.messageBroadcast, ex.id, st.id, true);
                            }
                        }
                        if (data.messagePersonal) {
                            const pKey = st.id + '_' + ex.id;
                            if (shouldShowExamMessage(pKey, data.messagePersonal)) {
                                appState.examMessages[pKey] = data.messagePersonal;
                                safeSetStorage('madrasah_exam_messages', appState.examMessages);
                                showExamMessageModal('Pesan dari Pengawas', data.messagePersonal, ex.id, st.id, false);
                            }
                        }
                    })
                    .catch(() => {
                        scheduleNextExamHeartbeat(true);
                    })
                    .finally(() => {
                        if (heartbeatTimeout) clearTimeout(heartbeatTimeout);
                        examHeartbeatInFlight = false;
                    });

                if (window.flushPendingOfflineAnswers) {
                    window.flushPendingOfflineAnswers();
                }
            }

            // WebRTC P2P Livecam Monitoring Signaling Poller (Zero-storage fallback when WebSocket is not active and LiveKit is not configured)
            if (!isLiveKitConfigured() && (!window._signalingWs || window._signalingWs.readyState !== 1)) {
                fetch(`/api/exam/signaling?recipientId=${String(st.id)}`)
                    .then(res => res.json())
                    .then(async data => {
                        if (data.success && data.signals && data.signals.length > 0) {
                            for (const item of data.signals) {
                                await window.handleSingleIncomingSignalForStudent(item.senderId, item.signal, st.id);
                            }
                        }
                    }).catch(e => {});
            }
        } else if (activeExamSession && activeExamSession.timeLeft <= 0) {
            clearInterval(window.__examTimerInterval);
            window.__examTimerInterval = null;
            freezeExpiredCbtSessionForFinalization();
            renderActiveExamScreen();
            submitExamFinal();
        }
    }, 1000);

    // Setup PiP webcam (Hidden completely on student side but active for admin monitoring)
    let pipContainer = document.getElementById('student-pip-container');
    if (!pipContainer) {
        pipContainer = document.createElement('div');
        pipContainer.id = 'student-pip-container';
        pipContainer.className = 'fixed left-[-9999px] top-[-9999px] w-[1px] h-[1px] opacity-0 pointer-events-none overflow-hidden select-none';
        pipContainer.innerHTML = `
            <video id="student-webcam-preview" autoplay muted playsinline class="w-full h-full object-cover" style="transform: scaleX(-1);"></video>
        `;
        document.body.appendChild(pipContainer);

        let isDragging = false;
        let startX, startY, initialX, initialY;

        const dragStart = (e) => {
            isDragging = true;
            const clientX = e.clientX || (e.touches && e.touches[0].clientX);
            const clientY = e.clientY || (e.touches && e.touches[0].clientY);
            startX = clientX;
            startY = clientY;
            const rect = pipContainer.getBoundingClientRect();
            initialX = rect.left;
            initialY = rect.top;
            pipContainer.style.bottom = 'auto';
            pipContainer.style.right = 'auto';
            pipContainer.style.left = initialX + 'px';
            pipContainer.style.top = initialY + 'px';
            pipContainer.style.cursor = 'grabbing';
            if (e.type === 'touchstart') e.preventDefault();
        };

        const dragMove = (e) => {
            if (!isDragging) return;
            const clientX = e.clientX || (e.touches && e.touches[0].clientX);
            const clientY = e.clientY || (e.touches && e.touches[0].clientY);
            const dx = clientX - startX;
            const dy = clientY - startY;
            pipContainer.style.left = (initialX + dx) + 'px';
            pipContainer.style.top = (initialY + dy) + 'px';
            if (e.cancelable) e.preventDefault();
        };

        const dragEnd = () => {
            isDragging = false;
            pipContainer.style.cursor = 'grab';
        };

        pipContainer.addEventListener('mousedown', dragStart);
        window.addEventListener('mousemove', dragMove);
        window.addEventListener('mouseup', dragEnd);

        pipContainer.addEventListener('touchstart', dragStart, { passive: false });
        window.addEventListener('touchmove', dragMove, { passive: false });
        window.addEventListener('touchend', dragEnd);

        window.initStudentExamCamera();
    }

    // CBT_ENTRY_FIXES_V1: start of the entry grace window (see triggerExamViolation).
    window._cbtExamStartedAt = Date.now();
    renderActiveExamScreen();
    requestCbtFullscreen();
}

window.sendStudentSingleSnapshot = function() {
    if (window.__studentWebcamStream && activeExamSession && activeExamSession.exam) {
        const st = appState.currentUser && appState.currentUser.id ? appState.currentUser : (appState.students[0] || {});
        const previewEl = document.getElementById('student-webcam-preview');
        if (previewEl && previewEl.videoWidth > 0 && previewEl.videoHeight > 0) {
            try {
                const canvas = document.createElement('canvas');
                canvas.width = 280;
                canvas.height = 210;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(previewEl, 0, 0, canvas.width, canvas.height);
                const frameData = canvas.toDataURL('image/jpeg', 0.5);
                const key = st.id + '_' + activeExamSession.exam.id;
                if (!appState.runtimeLivecamFrames) appState.runtimeLivecamFrames = {};
                appState.runtimeLivecamFrames[key] = frameData;
                fetch('/api/exam/livecam/snapshot', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        examId: activeExamSession.exam.id,
                        livecamFrame: frameData
                    })
                }).catch(() => {});
                console.log("Attendance snapshot sent successfully");
            } catch (e) {}
        }
    }
};

window.startStudentConnectingSnapshots = function() {
    if (window._studentSnapshotInterval) clearInterval(window._studentSnapshotInterval);
    console.log("Starting connecting snapshots (3s interval)...");
    // Capture immediately so the monitoring side has a frame during the first
    // WebRTC handshake instead of showing an empty livecam for up to 3 seconds.
    window.sendStudentSingleSnapshot();
    window._studentSnapshotInterval = setInterval(() => {
        window.sendStudentSingleSnapshot();
    }, 3000); // 3-second rapid snapshot interval during WebRTC handshakes
};

window.stopStudentSnapshots = function() {
    if (window._studentSnapshotInterval) {
        console.log("Stopping snapshots completely to maximize bandwidth savings");
        clearInterval(window._studentSnapshotInterval);
        window._studentSnapshotInterval = null;
    }
};

window.initStudentExamCamera = function() {
    const pipContainer = document.getElementById('student-pip-container');
    if (!pipContainer) return;

    if (window.__studentWebcamStream) {
        if (window.stopCameraStreamTrack) {
            window.stopCameraStreamTrack(window.__studentWebcamStream);
        } else {
            try {
                window.__studentWebcamStream.getTracks().forEach(t => t.stop());
            } catch(e) {}
        }
        window.__studentWebcamStream = null;
    }

    pipContainer.innerHTML = `
        <video id="student-webcam-preview" autoplay muted playsinline class="w-full h-full object-cover" style="transform: scaleX(-1);"></video>
    `;

    const requestFn = window.requestCameraStream || function() {
        return navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    };

    requestFn()
        .then(stream => {
            const videoEl = document.getElementById('student-webcam-preview');
            if (videoEl) {
                videoEl.srcObject = stream;
                videoEl.muted = true;
                videoEl.play().catch(e => console.warn('Exam video play err:', e));
            }
            window.__studentWebcamStream = stream;

            // Clear any active snapshots by default
            if (window._studentSnapshotInterval) {
                clearInterval(window._studentSnapshotInterval);
                window._studentSnapshotInterval = null;
            }

            // Capture only a single initial snapshot ("Foto Absen") after 2.5s as attendance photo
            setTimeout(() => {
                window.sendStudentSingleSnapshot();
            }, 2500);
            
            // P2P_ONLY_LIVECAM_V5: student always registers for direct WebRTC signaling.
            const st = appState.currentUser && appState.currentUser.id ? appState.currentUser : (appState.students[0] || {});
            if (activeExamSession && activeExamSession.exam && st.id) {
                window.initSignalingWebSocket(String(st.id), (senderId, signal) => {
                    window.handleSingleIncomingSignalForStudent(senderId, signal, st.id);
                });
            }
        })
        .catch(err => {
            const getErrFn = window.getCameraErrorMessage || function(e) { return { msg: 'Kamera Tidak Aktif', solution: 'Izin kamera ditolak atau tidak tersedia.' }; };
            const errInfo = getErrFn(err);
            pipContainer.innerHTML = `
                <div class="text-[9px] text-amber-300 text-center p-1 leading-tight flex flex-col items-center justify-center h-full space-y-1">
                    <i class="fa-solid fa-triangle-exclamation text-amber-400 text-base"></i>
                    <span class="font-bold">${errInfo.msg}</span>
                    <button type="button" onclick="initStudentExamCamera()" class="px-2 py-0.5 bg-amber-600 hover:bg-amber-700 text-white rounded text-[8px] font-bold cursor-pointer shadow">
                        <i class="fa-solid fa-arrows-rotate mr-0.5"></i> Coba Lagi
                    </button>
                </div>
            `;
        });
};

function getCbtMinimumWorkTimeInfo(session = activeExamSession) {
    if (!session || !session.exam) return { requiredSec: 0, elapsedSec: 0, remainingSec: 0, met: true };
    const requiredSec = Math.max(0, parseInt(session.exam.minDuration ?? session.minDuration ?? 0, 10) || 0) * 60;
    const rawStartedAt = session.startedAt || session.startTime;
    let startedAtMs = Number(rawStartedAt);
    if (!Number.isFinite(startedAtMs) || startedAtMs <= 0) {
        const parsed = Date.parse(String(rawStartedAt || ''));
        startedAtMs = Number.isFinite(parsed) ? parsed : (Date.now() - Math.max(0, (Number(session.duration || session.exam.duration || 60) * 60) - Number(session.timeLeft || 0)) * 1000);
    }
    const elapsedSec = Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000));
    const remainingSec = Math.max(0, requiredSec - elapsedSec);
    return { requiredSec, elapsedSec, remainingSec, met: remainingSec <= 0 };
}

function formatCbtSeconds(totalSec) {
    const sec = Math.max(0, Number(totalSec) || 0);
    const min = Math.floor(sec / 60);
    const rem = sec % 60;
    return min > 0 ? `${min} menit ${String(rem).padStart(2, '0')} detik` : `${rem} detik`;
}

function isCbtSessionFrozen(session = activeExamSession) {
    if (!session) return false;
    const timeLeft = Number(session.timeLeft);
    return session.isExpiredFrozen === true ||
        session.status === 'expired_pending_submit' ||
        (Number.isFinite(timeLeft) && timeLeft <= 0);
}

function freezeExpiredCbtSessionForFinalization() {
    if (!activeExamSession) return;
    // CBT_EXPIRED_FINALIZATION_FREEZE_V3: capture once and make the deadline state
    // immutable in the browser. Retrying finalization always reuses this snapshot.
    if (!activeExamSession.finalAnswersSnapshot) {
        activeExamSession.finalAnswersSnapshot = { ...(activeExamSession.answers || {}) };
    }
    activeExamSession.answers = { ...activeExamSession.finalAnswersSnapshot };
    activeExamSession.timeLeft = 0;
    activeExamSession.status = 'expired_pending_submit';
    activeExamSession.isExpiredFrozen = true;

    const st = appState.currentUser && appState.currentUser.id ? appState.currentUser : (appState.students[0] || {});
    const key = st.id && activeExamSession.exam?.id ? String(st.id) + '_' + String(activeExamSession.exam.id) : '';
    if (key) {
        if (!appState.activeExamSessions) appState.activeExamSessions = JSON.parse(localStorage.getItem('madrasah_active_exam_sessions') || '{}') || {};
        appState.activeExamSessions[key] = {
            ...(appState.activeExamSessions[key] || {}),
            examId: activeExamSession.exam.id,
            status: 'expired_pending_submit',
            answers: { ...activeExamSession.finalAnswersSnapshot },
            currentIndex: activeExamSession.currentIndex || 0,
            timeLeft: 0,
            answeredCount: Object.keys(activeExamSession.finalAnswersSnapshot).length,
            totalQuestions: activeExamSession.questions?.length || 0
        };
        safeSetStorage('madrasah_active_exam_sessions', appState.activeExamSessions);
    }
}

// CBT_UI_V2: helpers for the redesigned student exam screen (progress bar,
// circular timer, ragu-ragu flags, font size, mobile navigation sheet,
// image zoom, watermark, one-session-per-student device token).
function cbtAnsweredCount(sess) {
    if (!sess || !Array.isArray(sess.questions)) return 0;
    return sess.questions.filter(qItem => sess.answers[qItem.id] && String(sess.answers[qItem.id]).trim() !== '').length;
}

function cbtNavGridHtml(sess) {
    return sess.questions.map((qItem, idx) => {
        const isCurrent = idx === sess.currentIndex;
        const isAnswered = Boolean(sess.answers[qItem.id] && String(sess.answers[qItem.id]).trim() !== '');
        const isFlagged = Boolean(sess.flagged && sess.flagged[qItem.id]);
        let navClass;
        if (isFlagged) {
            navClass = isCurrent
                ? 'bg-amber-500 text-white ring-2 ring-amber-300 shadow'
                : 'bg-amber-500 hover:bg-amber-600 text-white shadow-sm';
        } else if (isAnswered) {
            navClass = isCurrent
                ? 'bg-emerald-800 text-white border border-emerald-900 ring-2 ring-emerald-300 shadow'
                : 'bg-emerald-800 hover:bg-emerald-900 text-white border border-emerald-900 shadow-sm';
        } else {
            navClass = isCurrent
                ? 'bg-emerald-600 text-white ring-2 ring-emerald-300 shadow'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200';
        }
        return `
            <button type="button" onclick="jumpToExamQuestion(${idx})" class="w-9 h-9 rounded-xl text-xs font-bold transition flex items-center justify-center cursor-pointer ${navClass}">
                ${idx + 1}
            </button>
        `;
    }).join('');
}

function cbtNavLegendHtml() {
    return `
        <div class="flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] font-semibold text-slate-500">
            <span class="flex items-center gap-1.5"><span class="w-3.5 h-3.5 rounded bg-emerald-800 inline-block"></span> Sudah dijawab</span>
            <span class="flex items-center gap-1.5"><span class="w-3.5 h-3.5 rounded bg-emerald-600 inline-block"></span> Soal saat ini</span>
            <span class="flex items-center gap-1.5"><span class="w-3.5 h-3.5 rounded bg-amber-500 inline-block"></span> Ragu-ragu</span>
            <span class="flex items-center gap-1.5"><span class="w-3.5 h-3.5 rounded bg-slate-100 border border-slate-200 inline-block"></span> Belum dijawab</span>
        </div>
    `;
}

function persistCbtSessionExtras() {
    if (!activeExamSession) return;
    const st = appState.currentUser && appState.currentUser.id ? appState.currentUser : (appState.students[0] || {});
    const key = st.id + '_' + activeExamSession.exam.id;
    if (!appState.activeExamSessions) appState.activeExamSessions = JSON.parse(localStorage.getItem('madrasah_active_exam_sessions')) || {};
    if (appState.activeExamSessions[key]) {
        appState.activeExamSessions[key].flagged = activeExamSession.flagged || {};
        appState.activeExamSessions[key].fontScale = activeExamSession.fontScale || 1;
        appState.activeExamSessions[key].currentIndex = activeExamSession.currentIndex;
        safeSetStorage('madrasah_active_exam_sessions', appState.activeExamSessions);
    }
}

function toggleCbtFlag() {
    if (!activeExamSession || isCbtSessionFrozen(activeExamSession)) return;
    const q = activeExamSession.questions[activeExamSession.currentIndex];
    if (!q) return;
    if (!activeExamSession.flagged) activeExamSession.flagged = {};
    if (activeExamSession.flagged[q.id]) delete activeExamSession.flagged[q.id];
    else activeExamSession.flagged[q.id] = true;
    persistCbtSessionExtras();
    renderActiveExamScreen();
}

function adjustCbtFontSize(delta) {
    if (!activeExamSession) return;
    const cur = activeExamSession.fontScale || 1;
    activeExamSession.fontScale = Math.min(1.4, Math.max(0.85, Math.round((cur + delta) * 100) / 100));
    persistCbtSessionExtras();
    renderActiveExamScreen();
}

function toggleCbtNavSheet(show) {
    const sheet = document.getElementById('cbt-nav-sheet');
    if (!sheet) return;
    if (show) sheet.classList.remove('hidden');
    else sheet.classList.add('hidden');
}

function openCbtImageZoom(src) {
    const wrap = document.getElementById('cbt-image-zoom');
    const img = document.getElementById('cbt-image-zoom-img');
    if (!wrap || !img || !src) return;
    img.src = src;
    wrap.classList.remove('hidden');
    wrap.classList.add('flex');
}

function closeCbtImageZoom() {
    const wrap = document.getElementById('cbt-image-zoom');
    if (!wrap) return;
    wrap.classList.add('hidden');
    wrap.classList.remove('flex');
}

function updateCbtTimerDisplay() {
    if (!activeExamSession) return;
    refreshCbtFullscreenGate();
    const t = Math.max(0, activeExamSession.timeLeft || 0);
    const m = Math.floor(t / 60);
    const s = String(t % 60).padStart(2, '0');
    const timerDisplay = document.getElementById('exam-timer-display');
    if (timerDisplay) timerDisplay.textContent = `${m}:${s}`;
    const ring = document.getElementById('exam-timer-ring');
    if (ring) {
        const total = activeExamSession.durationSec || (parseInt(activeExamSession.exam.duration || 60, 10) * 60) || 3600;
        const C = 188.5;
        const frac = total > 0 ? Math.min(1, Math.max(0, t / total)) : 0;
        ring.style.strokeDashoffset = String(C * (1 - frac));
        ring.style.stroke = t <= 300 ? '#e11d48' : (t <= 600 ? '#f59e0b' : '#f43f5e');
    }
    const wrap = document.getElementById('exam-timer-wrap');
    if (wrap) wrap.classList.toggle('animate-pulse', t <= 300 && t > 0);
    if (t <= 600 && t > 300 && !activeExamSession._warned10) {
        activeExamSession._warned10 = true;
        showToast('Waktu ujian tersisa 10 menit.', 'warning');
    }
    if (t <= 300 && t > 0 && !activeExamSession._warned5) {
        activeExamSession._warned5 = true;
        showToast('Waktu ujian tersisa 5 menit! Segera selesaikan jawaban Anda.', 'error');
    }
}

function getCbtDeviceSessionId() {
    try {
        let tok = localStorage.getItem('madrasah_cbt_device_token');
        if (!tok) {
            const arr = new Uint8Array(16);
            if (window.crypto && typeof window.crypto.getRandomValues === 'function') window.crypto.getRandomValues(arr);
            else for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256);
            tok = Array.from(arr).map(b => b.toString(16).padStart(2, '0')).join('');
            localStorage.setItem('madrasah_cbt_device_token', tok);
        }
        return tok;
    } catch (e) { return ''; }
}

function handleCbtSessionTakenOver() {
    if (window._cbtTakenOverHandled) return;
    window._cbtTakenOverHandled = true;
    const sess = activeExamSession;
    const st = appState.currentUser && appState.currentUser.id ? appState.currentUser : (appState.students[0] || {});
    // Drop queued writes from this (stale) device so they never replay later.
    try {
        const cleaned = getPendingOfflineQueue().filter(item =>
            !(String(item?.studentId) === String(st.id) && String(item?.examId) === String(sess?.exam?.id))
        );
        setPendingOfflineQueue(cleaned);
        window._pendingOfflineAnswers = cleaned;
    } catch (e) {}
    if (window.__examTimerInterval) { clearInterval(window.__examTimerInterval); window.__examTimerInterval = null; }
    exitCbtFullscreen();
    activeExamSession = null;
    const sidebar = document.getElementById('sidebar');
    const header = document.querySelector('header');
    if (sidebar) sidebar.style.display = '';
    if (header) header.style.display = '';
    const modal = document.getElementById('modal-container');
    if (modal) {
        modal.innerHTML = `
            <div class="fixed inset-0 z-[999] flex items-center justify-center bg-slate-900/80 backdrop-blur-md p-4">
                <div class="bg-white w-full max-w-md rounded-3xl shadow-2xl p-6 text-center space-y-4 border-2 border-amber-400">
                    <div class="w-16 h-16 bg-amber-100 text-amber-600 rounded-full flex items-center justify-center mx-auto text-3xl">
                        <i class="fa-solid fa-mobile-screen"></i>
                    </div>
                    <h3 class="font-bold text-slate-900 text-lg">Ujian Dibuka di Perangkat Lain</h3>
                    <p class="text-xs text-slate-600 leading-relaxed">
                        Ujian ini sedang dibuka dengan akun Anda di perangkat lain, sehingga sesi di perangkat ini dihentikan.
                        Jawaban yang sudah tersinkron tetap tersimpan dan ujian dilanjutkan di perangkat tersebut.
                    </p>
                    <button type="button" onclick="document.getElementById('modal-container').innerHTML=''; window._cbtTakenOverHandled=false; renderStudentCBTList(document.getElementById('view-container'))" class="w-full py-3 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-2xl text-xs shadow cursor-pointer">Kembali ke Daftar Ujian</button>
                </div>
            </div>
        `;
    }
    showToast('Ujian ini dibuka di perangkat lain. Sesi di perangkat ini dihentikan.', 'error');
}

// CBT_RESET_EXIT_V1: pengawas me-reset attempt ini — keluarkan siswa dari tab
// soal dan bersihkan sisa attempt lokal supaya mulai lagi dari bersih.
function handleCbtSessionReset() {
    if (window._cbtResetHandled) return;
    window._cbtResetHandled = true;
    const sess = activeExamSession;
    const st = appState.currentUser && appState.currentUser.id ? appState.currentUser : (appState.students[0] || {});
    const examId = sess?.exam?.id;
    const key = String(st.id) + '_' + String(examId);
    try {
        const cleaned = getPendingOfflineQueue().filter(item =>
            !(String(item?.studentId) === String(st.id) && String(item?.examId) === String(examId))
        );
        setPendingOfflineQueue(cleaned);
        window._pendingOfflineAnswers = cleaned;
    } catch (e) {}
    try {
        if (appState.activeExamSessions) { delete appState.activeExamSessions[key]; safeSetStorage('madrasah_active_exam_sessions', appState.activeExamSessions); }
        if (appState.studentExamAnswers) { delete appState.studentExamAnswers[key]; safeSetStorage('madrasah_student_exam_answers', appState.studentExamAnswers); }
        if (appState.studentExamQuestions) { delete appState.studentExamQuestions[key]; safeSetStorage('madrasah_student_exam_questions', appState.studentExamQuestions); }
        if (appState.studentExamGrades) { delete appState.studentExamGrades[key]; safeSetStorage('madrasah_student_exam_grades', appState.studentExamGrades); }
        if (appState.completedExams) { delete appState.completedExams[key]; safeSetStorage('madrasah_completed_exams', appState.completedExams); }
    } catch (e) {}
    if (window.__examTimerInterval) { clearInterval(window.__examTimerInterval); window.__examTimerInterval = null; }
    if (window.__studentWebcamStream) {
        if (window.stopCameraStreamTrack) window.stopCameraStreamTrack(window.__studentWebcamStream);
        else { try { window.__studentWebcamStream.getTracks().forEach(t => t.stop()); } catch (e) {} }
        window.__studentWebcamStream = null;
    }
    try { stopStudentLiveKit(); } catch (e) {}
    const pipContainer = document.getElementById('student-pip-container');
    if (pipContainer) pipContainer.remove();
    exitCbtFullscreen();
    activeExamSession = null;
    const sidebar = document.getElementById('sidebar');
    const header = document.querySelector('header');
    if (sidebar) sidebar.style.display = '';
    if (header) header.style.display = '';
    const modal = document.getElementById('modal-container');
    if (modal) {
        modal.innerHTML = `
            <div class="fixed inset-0 z-[999] flex items-center justify-center bg-slate-900/80 backdrop-blur-md p-4">
                <div class="bg-white w-full max-w-md rounded-3xl shadow-2xl p-6 text-center space-y-4 border-2 border-rose-400">
                    <div class="w-16 h-16 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto text-3xl">
                        <i class="fa-solid fa-rotate-left"></i>
                    </div>
                    <h3 class="font-bold text-slate-900 text-lg">Ujian Di-reset Pengawas</h3>
                    <p class="text-xs text-slate-600 leading-relaxed">
                        Percobaan ujian Anda telah di-reset oleh pengawas, sehingga sesi ini dihentikan dan jawaban pada percobaan ini tidak disimpan.
                        Silakan mulai lagi dari daftar ujian.
                    </p>
                    <button type="button" onclick="document.getElementById('modal-container').innerHTML=''; window._cbtResetHandled=false; renderStudentCBTList(document.getElementById('view-container')); if (window.updateGlobalBackBar) window.updateGlobalBackBar();" class="w-full py-3 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-2xl text-xs shadow cursor-pointer">Kembali ke Daftar Ujian</button>
                </div>
            </div>
        `;
    }
    showToast('Ujian Anda telah di-reset oleh pengawas.', 'error');
}

function renderActiveExamScreen() {
    const container = document.getElementById('view-container');
    const sess = activeExamSession;
    if (!sess) return;
    // CBT_FOCUS_CHROME_V1: while the question page is up, no app chrome may
    // show (sidebar, header with logout, global back bar) on ANY entry path.
    const _cbtSidebar = document.getElementById('sidebar');
    if (_cbtSidebar) _cbtSidebar.style.display = 'none';
    const _cbtHeader = document.querySelector('header');
    if (_cbtHeader) _cbtHeader.style.display = 'none';
    const _cbtBackBar = document.getElementById('global-back-bar');
    if (_cbtBackBar) _cbtBackBar.classList.add('hidden');
    refreshCbtFullscreenGate();
    const q = sess.questions[sess.currentIndex];
    const isExpiredFrozen = isCbtSessionFrozen(sess);
    if (!sess.flagged) sess.flagged = {};
    const fontScale = sess.fontScale || 1;
    const qFontPx = Math.round(16 * fontScale * 10) / 10;
    const optFontPx = Math.round(14 * fontScale * 10) / 10;
    const answeredCount = cbtAnsweredCount(sess);
    const totalQ = sess.questions.length;
    const progressPct = totalQ > 0 ? Math.round((answeredCount / totalQ) * 100) : 0;
    const totalSec = sess.durationSec || (parseInt(sess.exam.duration || 60, 10) * 60) || 3600;
    const ringC = 188.5;
    const ringOffset = ringC * (1 - Math.min(1, Math.max(0, (sess.timeLeft || 0) / totalSec)));
    const isCurrentFlagged = Boolean(sess.flagged[q.id]);

    const st = appState.currentUser && appState.currentUser.id ? appState.currentUser : (appState.students[0] || {});
    const firstName = String(st.name || '').trim().split(/\s+/)[0] || '';
    const watermarkText = assessmentEscapeHtml(String(st.name || 'Siswa'));
    const watermarkHtml = Array.from({ length: 30 }).map(() => `<span class="mx-4 whitespace-nowrap">${watermarkText}</span>`).join('');
    const isBlocked = isStudentBlocked(sess.exam.id, st.id);
    if (isBlocked) {
        exitCbtFullscreen();
        if (typeof window.onLearningCbtSessionEnded === 'function') window.onLearningCbtSessionEnded();
        container.innerHTML = `
            <div class="max-w-md mx-auto mt-20 bg-white p-8 rounded-3xl shadow-2xl text-center space-y-4 border border-rose-200">
                <div class="w-16 h-16 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto text-2xl"><i class="fa-solid fa-ban"></i></div>
                <h2 class="text-lg font-bold text-slate-800">Ujian Diblokir</h2>
                <p class="text-xs text-slate-500">Anda telah diblokir oleh pengawas untuk ujian ini. Silakan hubungi pengawas ruang.</p>
                <button type="button" onclick="renderStudentCBTList(document.getElementById('view-container'))" class="px-6 py-2.5 bg-slate-900 text-white rounded-2xl text-xs font-semibold">Keluar Ujian</button>
            </div>
        `;
        return;
    }

    if (!appState.examMessages) appState.examMessages = JSON.parse(localStorage.getItem('madrasah_exam_messages')) || {};
    const msgKey = st.id + '_' + sess.exam.id;
    const broadcastKey = 'broadcast_' + sess.exam.id;
    const activeMsg = appState.examMessages[msgKey] || appState.examMessages[broadcastKey];

    let modalOverlay = '';
    if (activeMsg) {
        modalOverlay = `
            <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/80 backdrop-blur-md p-4">
                <div class="bg-white w-full max-w-md rounded-3xl shadow-2xl p-6 text-center space-y-4 border">
                    <div class="w-14 h-14 bg-amber-100 text-amber-600 rounded-full flex items-center justify-center mx-auto text-2xl"><i class="fa-solid fa-triangle-exclamation"></i></div>
                    <h3 class="font-bold text-slate-800 text-lg">Pesan Penting dari Pengawas</h3>
                    <p class="text-sm text-slate-600 bg-slate-50 p-4 rounded-2xl border">${assessmentEscapeHtml(activeMsg)}</p>
                    <button type="button" onclick="dismissStudentExamMessage('${sess.exam.id}', '${st.id}', ${Boolean(appState.examMessages[broadcastKey])})" class="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-2xl text-xs shadow">OK / Mengerti</button>
                </div>
            </div>
        `;
    }

    const isLast = sess.currentIndex >= sess.questions.length - 1;
    const prevBtnHtml = `<button type="button" onclick="prevExamQuestion()" ${sess.currentIndex === 0 ? 'disabled class="px-5 py-2.5 bg-slate-100 text-slate-400 rounded-2xl text-xs font-semibold cursor-not-allowed"' : 'class="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-2xl text-xs font-semibold cursor-pointer"'}>Sebelumnya</button>`;
    const nextBtnHtml = !isLast
        ? `<button type="button" onclick="nextExamQuestion()" class="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl text-xs font-semibold shadow cursor-pointer">Selanjutnya</button>`
        : `<button type="button" onclick="confirmStudentExamSubmit()" class="px-6 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-2xl text-xs font-semibold shadow cursor-pointer">Selesai & Kirim</button>`;

    container.innerHTML = `
        <div id="cbt-active-exam-screen" class="space-y-4 max-w-6xl mx-auto pb-24 lg:pb-16 relative">
            ${modalOverlay}

            <!-- DND & Protection Status Banner -->
            <div class="bg-slate-900 text-white p-3 rounded-2xl flex flex-wrap items-center justify-between text-xs font-medium border border-slate-700 shadow-sm gap-2">
                <div class="flex items-center gap-2">
                    <span class="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse"></span>
                    <span class="font-bold text-emerald-300"><i class="fa-solid fa-shield-halved mr-1"></i> Mode Bebas Gangguan (DND) Aktif</span>
                    <span class="text-slate-400 text-[11px] hidden sm:inline">| Deteksi Split-Screen & Layar Nyala</span>
                </div>
                <div class="flex items-center gap-2 text-[11px]">
                    <button type="button" onclick="requestCbtFullscreen()" class="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-emerald-300 rounded-xl border border-slate-600 cursor-pointer">
                        <i class="fa-solid fa-expand mr-1"></i> Fullscreen
                    </button>
                </div>
            </div>

            <!-- Sticky Header: title, progress, sync, circular timer -->
            <div class="bg-white p-4 sm:p-5 rounded-3xl shadow-sm border flex justify-between items-center gap-4 sticky top-2 z-20">
                <div class="min-w-0 flex-1">
                    <h2 class="text-xs sm:text-sm font-bold text-slate-800 truncate">${assessmentEscapeHtml(sess.exam.title)}</h2>
                    <p class="text-[11px] text-slate-500 font-medium">${firstName ? `Semangat, <span class="font-bold text-emerald-600">${assessmentEscapeHtml(firstName)}</span>! ` : ''}Soal Ke-${sess.currentIndex + 1} dari ${totalQ}</p>
                    <div class="mt-2.5 max-w-sm">
                        <div class="flex justify-between text-[10px] font-bold text-slate-500 mb-1">
                            <span>Progress jawaban</span>
                            <span>${answeredCount}/${totalQ} terjawab (${progressPct}%)</span>
                        </div>
                        <div class="h-2 bg-slate-200 rounded-full overflow-hidden">
                            <div class="h-full bg-gradient-to-r from-emerald-500 to-emerald-600 rounded-full transition-all" style="width:${progressPct}%"></div>
                        </div>
                    </div>
                </div>
                <div class="flex items-center gap-2 sm:gap-3 shrink-0">
                    <div id="cbt-sync-status-badge" class="px-2.5 py-1.5 rounded-2xl text-[10px] font-bold flex items-center space-x-1.5 border ${(window._pendingOfflineAnswers && window._pendingOfflineAnswers.length > 0) ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-emerald-50 text-emerald-700 border-emerald-200'}">
                        <span class="w-1.5 h-1.5 rounded-full ${(window._pendingOfflineAnswers && window._pendingOfflineAnswers.length > 0) ? 'bg-amber-500 animate-pulse' : 'bg-emerald-500'}"></span>
                        <span id="cbt-sync-status-text">${(window._pendingOfflineAnswers && window._pendingOfflineAnswers.length > 0) ? `Menunggu server (${window._pendingOfflineAnswers.length})...` : 'Tersinkron'}</span>
                    </div>
                    <div id="exam-timer-wrap" class="relative w-[72px] h-[72px] shrink-0" title="Sisa waktu">
                        <svg width="72" height="72" class="-rotate-90">
                            <circle cx="36" cy="36" r="30" fill="none" stroke="#ffe4e6" stroke-width="6"/>
                            <circle id="exam-timer-ring" cx="36" cy="36" r="30" fill="none" stroke="#f43f5e" stroke-width="6" stroke-linecap="round" stroke-dasharray="${ringC}" stroke-dashoffset="${ringOffset}"/>
                        </svg>
                        <div class="absolute inset-0 flex flex-col items-center justify-center">
                            <span id="exam-timer-display" class="text-sm font-mono font-extrabold text-rose-700">${Math.floor(sess.timeLeft / 60)}:${String(sess.timeLeft % 60).padStart(2, '0')}</span>
                            <span class="text-[7px] font-bold tracking-wide text-slate-400">SISA WAKTU</span>
                        </div>
                    </div>
                </div>
            </div>

            ${isExpiredFrozen ? `
                <div class="bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl p-3 text-xs font-semibold">
                    <i class="fa-solid fa-lock mr-1.5"></i> Waktu ujian sudah habis. Jawaban dikunci; sistem hanya mencoba menyelesaikan pengiriman hasil yang telah tersimpan.
                </div>
            ` : ''}

            <div class="grid lg:grid-cols-[1fr_300px] gap-4 items-start">
                <!-- Question Box -->
                <div class="bg-white p-6 sm:p-8 rounded-3xl shadow-sm border space-y-5 relative overflow-hidden">
                    <div aria-hidden="true" class="absolute inset-0 pointer-events-none select-none overflow-hidden z-10">
                        <div class="absolute -inset-10 flex flex-wrap content-center justify-center gap-y-10 text-slate-900 font-extrabold text-lg opacity-[0.05] -rotate-[18deg] scale-125">${watermarkHtml}</div>
                    </div>
                    <div class="relative z-0 flex items-center justify-between gap-2">
                        <span class="bg-emerald-600 text-white text-xs font-extrabold rounded-xl px-3 py-1.5">Soal ${sess.currentIndex + 1}</span>
                        <div class="flex items-center gap-1.5">
                            <button type="button" onclick="adjustCbtFontSize(-0.1)" class="px-2.5 py-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-[11px] font-extrabold text-slate-600 cursor-pointer" title="Perkecil huruf">A−</button>
                            <button type="button" onclick="adjustCbtFontSize(0.1)" class="px-2.5 py-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-xl text-[11px] font-extrabold text-slate-600 cursor-pointer" title="Perbesar huruf">A+</button>
                            <button type="button" onclick="toggleCbtFlag()" ${isExpiredFrozen ? 'disabled' : ''} class="px-3 py-1.5 rounded-xl text-[11px] font-extrabold border cursor-pointer ${isCurrentFlagged ? 'bg-amber-500 text-white border-amber-600 shadow-sm' : 'bg-amber-50 hover:bg-amber-100 text-amber-700 border-amber-200'} ${isExpiredFrozen ? 'opacity-60 cursor-not-allowed' : ''}"><i class="fa-solid fa-flag mr-1"></i> Ragu-ragu</button>
                        </div>
                    </div>
                    <div class="relative z-0 font-semibold text-slate-800 leading-relaxed select-none" style="font-size:${qFontPx}px">${assessmentRenderQuestionText(q.question)}</div>
                    ${((q.imageUrl || q.image) && (!q.question || !q.question.includes(q.imageUrl || q.image))) ? `<div class="relative z-0 my-3 flex justify-center"><img src="${assessmentSafeImageSrc(q.imageUrl || q.image)}" onclick="openCbtImageZoom(this.src)" class="max-h-64 rounded-2xl border border-slate-200 object-contain shadow-sm cursor-zoom-in" alt="Gambar Soal" title="Ketuk untuk memperbesar"/></div>` : ''}
                    <div class="relative z-0 space-y-3">
                        ${(q.type === 'esay' || q.type === 'essay') ? `
                            <textarea onchange="saveExamAnswer('${q.id}', this.value)" ${isExpiredFrozen ? 'disabled' : ''} rows="6" class="w-full p-4 border rounded-2xl bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 transition resize-none text-sm ${isExpiredFrozen ? 'opacity-70 cursor-not-allowed' : ''}" placeholder="Ketik jawaban esay Anda di sini...">${assessmentEscapeHtml(sess.answers[q.id] || '')}</textarea>
                        ` : (q.options || []).map((opt, oIdx) => `
                            <div onclick="selectExamOption(${oIdx})" class="flex items-center space-x-3 p-4 rounded-2xl border-2 transition select-none ${isExpiredFrozen ? 'cursor-not-allowed opacity-75' : 'cursor-pointer'} ${sess.answers[q.id] === opt ? 'bg-emerald-50 border-emerald-500 font-bold text-emerald-900 shadow-sm' : 'bg-slate-50 hover:bg-slate-100 border-slate-200'}">
                                <span class="w-8 h-8 shrink-0 rounded-xl flex items-center justify-center text-xs font-extrabold ${sess.answers[q.id] === opt ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-700'}">${String.fromCharCode(65 + oIdx)}</span>
                                <span class="flex-1" style="font-size:${optFontPx}px">${assessmentEscapeHtml(opt)}${((q.optionImages || [])[oIdx]) ? `<img src="${assessmentSafeImageSrc((q.optionImages || [])[oIdx])}" onclick="event.stopPropagation(); openCbtImageZoom(this.src)" class="block mt-2 max-h-40 rounded-xl border object-contain cursor-zoom-in" alt="Gambar Opsi ${String.fromCharCode(65 + oIdx)}" title="Ketuk untuk memperbesar"/>` : ''}</span>
                                ${sess.answers[q.id] === opt ? '<span class="w-6 h-6 shrink-0 rounded-full bg-emerald-600 text-white flex items-center justify-center text-[11px] font-black"><i class="fa-solid fa-check"></i></span>' : ''}
                            </div>
                        `).join('')}
                    </div>

                    <div class="relative z-0 hidden lg:flex justify-between items-center pt-4 border-t">
                        ${prevBtnHtml}
                        ${nextBtnHtml}
                    </div>
                </div>

                <!-- Desktop side navigation -->
                <div class="hidden lg:block space-y-4">
                    <div class="bg-white p-5 rounded-3xl shadow-sm border space-y-3">
                        <div class="text-xs font-extrabold text-slate-700"><i class="fa-solid fa-list-ol text-emerald-600 mr-1.5"></i> Navigasi Soal</div>
                        <div class="text-[11px] text-slate-500 font-medium">${answeredCount} dari ${totalQ} soal terjawab</div>
                        <div class="flex flex-wrap gap-1.5">${cbtNavGridHtml(sess)}</div>
                        <div class="pt-2 border-t border-slate-100">${cbtNavLegendHtml()}</div>
                    </div>
                    <div class="bg-amber-50 border border-amber-200 rounded-3xl p-4 text-xs text-amber-900 leading-relaxed">
                        <span class="font-extrabold text-amber-700">Tips:</span> Tandai soal yang belum yakin dengan tombol <span class="font-extrabold">Ragu-ragu</span>, lalu kembali lagi setelah semua soal terjawab. Jawaban tersimpan otomatis.
                    </div>
                </div>
            </div>

            <!-- Mobile bottom bar -->
            <div class="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-slate-200 shadow-[0_-4px_18px_rgba(15,23,42,0.08)] px-3 py-2.5 flex gap-2">
                <button type="button" onclick="prevExamQuestion()" ${sess.currentIndex === 0 ? 'disabled class="flex-1 py-3 bg-slate-100 text-slate-400 rounded-2xl text-xs font-extrabold cursor-not-allowed"' : 'class="flex-1 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-2xl text-xs font-extrabold cursor-pointer"'}>← Sebelumnya</button>
                <button type="button" onclick="toggleCbtNavSheet(true)" class="flex-[1.3] py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-2xl text-xs font-extrabold shadow cursor-pointer"><i class="fa-solid fa-list-ol mr-1.5"></i> Navigasi (${answeredCount}/${totalQ})</button>
                ${!isLast
                    ? '<button type="button" onclick="nextExamQuestion()" class="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl text-xs font-extrabold shadow cursor-pointer">Selanjutnya →</button>'
                    : '<button type="button" onclick="confirmStudentExamSubmit()" class="flex-1 py-3 bg-rose-600 hover:bg-rose-700 text-white rounded-2xl text-xs font-extrabold shadow cursor-pointer">Selesai & Kirim</button>'}
            </div>

            <!-- Mobile navigation sheet -->
            <div id="cbt-nav-sheet" class="lg:hidden fixed inset-0 z-[60] hidden">
                <div class="absolute inset-0 bg-slate-900/60" onclick="toggleCbtNavSheet(false)"></div>
                <div class="absolute bottom-0 left-0 right-0 bg-white rounded-t-3xl p-5 pb-7 max-h-[78vh] overflow-y-auto shadow-2xl">
                    <div class="w-11 h-1.5 rounded-full bg-slate-300 mx-auto mb-4"></div>
                    <div class="flex items-center justify-between mb-1">
                        <div class="text-sm font-extrabold text-slate-800">Navigasi Soal</div>
                        <button type="button" onclick="toggleCbtNavSheet(false)" class="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 text-sm font-black flex items-center justify-center cursor-pointer" aria-label="Tutup navigasi">✕</button>
                    </div>
                    <div class="text-[11px] text-slate-500 font-medium mb-3">${answeredCount} dari ${totalQ} soal terjawab — ketuk nomor untuk pindah soal</div>
                    <div class="flex flex-wrap gap-1.5 mb-4">${cbtNavGridHtml(sess)}</div>
                    <div class="pt-3 border-t border-slate-100">${cbtNavLegendHtml()}</div>
                </div>
            </div>

            <!-- Image zoom lightbox -->
            <div id="cbt-image-zoom" class="fixed inset-0 z-[70] hidden items-center justify-center bg-slate-900/90 p-4" onclick="closeCbtImageZoom()">
                <button type="button" onclick="event.stopPropagation(); closeCbtImageZoom()" class="absolute top-4 right-4 w-11 h-11 rounded-full bg-white text-slate-800 text-lg font-black shadow-lg flex items-center justify-center cursor-pointer z-10" aria-label="Tutup gambar">✕</button>
                <img id="cbt-image-zoom-img" src="" alt="Gambar diperbesar" class="max-w-full max-h-[88vh] rounded-2xl object-contain shadow-2xl" onclick="event.stopPropagation()"/>
            </div>
        </div>
    `;

    if (window.renderMathInElementSafely) {
        window.renderMathInElementSafely(container);
    }
    // Presentation hook only: CBT remains authoritative for attempts,
    // monitoring, time, answers, blocking and proctoring.
    if (typeof window.onLearningCbtScreenReady === 'function') {
        window.onLearningCbtScreenReady(String(sess.exam.id));
    }
}

window.jumpToExamQuestion = function(idx) {
    if (activeExamSession && idx >= 0 && idx < activeExamSession.questions.length) {
        activeExamSession.currentIndex = idx;
        const st = appState.currentUser && appState.currentUser.id ? appState.currentUser : (appState.students[0] || {});
        const key = st.id + '_' + activeExamSession.exam.id;
        if (appState.activeExamSessions && appState.activeExamSessions[key]) {
            appState.activeExamSessions[key].currentIndex = idx;
            appState.activeExamSessions[key].flagged = activeExamSession.flagged || {};
            appState.activeExamSessions[key].fontScale = activeExamSession.fontScale || 1;
            safeSetStorage('madrasah_active_exam_sessions', appState.activeExamSessions);
        }
        renderActiveExamScreen();
        toggleCbtNavSheet(false);
    }
};

// Phase 6: Persistent Offline Resiliency & Queue Auto-Resync (Poin 12)
function getPendingOfflineQueue() {
    try {
        return JSON.parse(localStorage.getItem('cbt_pending_offline_answers') || '[]') || [];
    } catch(e) { return []; }
}

function setPendingOfflineQueue(q) {
    try {
        if (!q || q.length === 0) {
            localStorage.removeItem('cbt_pending_offline_answers');
        } else {
            localStorage.setItem('cbt_pending_offline_answers', JSON.stringify(q));
        }
    } catch(e) {}
}

function getCurrentCbtQueueOwner() {
    const role = String((appState && appState.role) || (appState.currentUser && appState.currentUser.role) || '').toLowerCase();
    if (!['student', 'siswa', 'class_leader', 'ketua_kelas'].includes(role)) return null;
    const studentId = String(appState.currentUser?.id || '').trim();
    if (!studentId) return null;
    const tenantId = String(
        appState.currentUser?.madrasahId ||
        appState.currentUser?.madrasahSlug ||
        window.__activeTenant?.id ||
        window.__activeTenant?.slug ||
        ''
    ).trim();
    return { studentId, tenantId };
}

function pendingOfflineAnswerMatches(item, studentId, examId = null, questionId = null, tenantId = null) {
    if (String(item?.studentId) !== String(studentId)) return false;
    if (examId !== null && String(item?.examId) !== String(examId)) return false;
    if (questionId !== null && String(item?.questionId) !== String(questionId)) return false;
    const itemTenant = String(item?.tenantId || '').trim();
    const targetTenant = String(tenantId ?? getCurrentCbtQueueOwner()?.tenantId ?? '').trim();
    // Legacy queue rows did not have tenantId. They remain recoverable only for the
    // same student id; all new rows are tenant-scoped as well.
    if (itemTenant && targetTenant && itemTenant !== targetTenant) return false;
    return true;
}

function getPendingAnswersForExam(studentId, examId) {
    const pending = {};
    const owner = getCurrentCbtQueueOwner();
    getPendingOfflineQueue().forEach(item => {
        if (pendingOfflineAnswerMatches(item, studentId, examId, null, owner?.tenantId) &&
            item?.questionId !== undefined) {
            pending[String(item.questionId)] = item.answer;
        }
    });
    return pending;
}

function upsertPendingOfflineAnswer(payload) {
    // CBT_ANSWER_WRITE_AHEAD_V2: queue before network I/O so logout, refresh,
    // auth rotation, or a dropped request cannot erase the student's latest answer.
    const queue = getPendingOfflineQueue();
    const existingIdx = queue.findIndex(item =>
        pendingOfflineAnswerMatches(
            item,
            payload?.studentId,
            payload?.examId,
            payload?.questionId,
            payload?.tenantId
        )
    );
    if (existingIdx >= 0) queue[existingIdx] = payload;
    else queue.push(payload);
    setPendingOfflineQueue(queue);
    window._pendingOfflineAnswers = queue;
    return queue;
}

function removePendingOfflineAnswer(payload) {
    const queue = getPendingOfflineQueue().filter(item =>
        !pendingOfflineAnswerMatches(
            item,
            payload?.studentId,
            payload?.examId,
            payload?.questionId,
            payload?.tenantId
        )
    );
    setPendingOfflineQueue(queue);
    window._pendingOfflineAnswers = queue;
    return queue;
}

function removePendingOfflineAnswersForAttempt(studentId, examId, tenantId = null) {
    const queue = getPendingOfflineQueue().filter(item =>
        !pendingOfflineAnswerMatches(item, studentId, examId, null, tenantId)
    );
    setPendingOfflineQueue(queue);
    window._pendingOfflineAnswers = queue;
    return queue;
}

window._pendingOfflineAnswers = getPendingOfflineQueue();

window.updateCbtSyncBadge = function(status) {
    const badge = document.getElementById('cbt-sync-status-badge');
    const text = document.getElementById('cbt-sync-status-text');
    if (!badge || !text) return;
    const owner = getCurrentCbtQueueOwner();
    const queueLen = owner
        ? (window._pendingOfflineAnswers || []).filter(item => pendingOfflineAnswerMatches(item, owner.studentId, null, null, owner.tenantId)).length
        : 0;
    if (status === 'syncing') {
        badge.className = 'px-2.5 py-1.5 bg-amber-50 text-amber-700 rounded-2xl text-[10px] font-bold flex items-center space-x-1.5 border border-amber-200';
        badge.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse"></span><span id="cbt-sync-status-text">Menyinkron (${queueLen})...</span>`;
    } else if (status === 'offline' || queueLen > 0) {
        // CBT_SYNC_BADGE_V2: "Offline" only when the device really lost its
        // connection; online-but-unconfirmed (server/DB busy) is amber.
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
            badge.className = 'px-2.5 py-1.5 bg-rose-50 text-rose-700 rounded-2xl text-[10px] font-bold flex items-center space-x-1.5 border border-rose-200';
            badge.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-rose-500"></span><span id="cbt-sync-status-text">Offline (Tersimpan Lokal ${queueLen})</span>`;
        } else {
            badge.className = 'px-2.5 py-1.5 bg-amber-50 text-amber-700 rounded-2xl text-[10px] font-bold flex items-center space-x-1.5 border border-amber-200';
            badge.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse"></span><span id="cbt-sync-status-text">Menunggu server (${queueLen})...</span>`;
        }
    } else {
        badge.className = 'px-2.5 py-1.5 bg-emerald-50 text-emerald-700 rounded-2xl text-[10px] font-bold flex items-center space-x-1.5 border border-emerald-200';
        badge.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span><span id="cbt-sync-status-text">Tersinkron</span>`;
    }
};

window.flushPendingOfflineAnswers = async function() {
    // CBT_PERF_4BE_V1 (poin 4e): server meminta jeda lewat Retry-After;
    // jangan mengetuk lagi sebelum jeda itu lewat (jawaban tetap di antrean lokal).
    if (window._answerRetryNotBefore && Date.now() < window._answerRetryNotBefore) return;
    const queue = getPendingOfflineQueue();
    if (!queue || queue.length === 0) {
        window._pendingOfflineAnswers = [];
        window.updateCbtSyncBadge('synced');
        return;
    }

    // CBT_QUEUE_ACCOUNT_ISOLATION_V2: never replay one student's queued answer
    // using another account's JWT on a shared computer.
    const owner = getCurrentCbtQueueOwner();
    if (!owner) {
        window._pendingOfflineAnswers = queue;
        return;
    }

    window.updateCbtSyncBadge('syncing');
    const remaining = [];
    for (const item of queue) {
        if (!pendingOfflineAnswerMatches(item, owner.studentId, null, null, owner.tenantId)) {
            remaining.push(item);
            continue;
        }
        try {
            const res = await fetch('/api/exam/attempt/answer', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(item)
            });
            const data = await res.json().catch(() => ({ success: false }));
            if (data && data.code === 'SESSION_TAKEN_OVER') {
                // Stale device: drop this queued write and stop the local session.
                handleCbtSessionTakenOver();
                continue;
            }
            if (data && data.code === 'SESSION_NOT_ACTIVE') {
                // CBT_RESET_EXIT_V1: attempt di-reset pengawas — buang antrean
                // jawaban attempt ini dan keluarkan siswa dari tab soal.
                handleCbtSessionReset();
                continue;
            }
            if (res.status === 429 || res.status === 503) {
                const retryAfterMs = getRetryAfterMs(res);
                if (retryAfterMs > 0) {
                    window._answerRetryNotBefore = Date.now() + retryAfterMs + Math.floor(Math.random() * 1000);
                }
            }
            if (!res.ok || !data.success) throw new Error(data.message || 'Sync failed');

            const key = String(item.studentId) + '_' + String(item.examId);
            if (!appState.studentExamAnswers) appState.studentExamAnswers = JSON.parse(localStorage.getItem('madrasah_student_exam_answers') || '{}') || {};
            if (!appState.studentExamAnswers[key]) appState.studentExamAnswers[key] = {};
            appState.studentExamAnswers[key][item.questionId] = item.answer;
            safeSetStorage('madrasah_student_exam_answers', appState.studentExamAnswers);

            if (activeExamSession &&
                String(activeExamSession.exam?.id) === String(item.examId)) {
                activeExamSession.answers[item.questionId] = item.answer;
            }
        } catch(e) {
            remaining.push(item);
        }
    }

    setPendingOfflineQueue(remaining);
    window._pendingOfflineAnswers = remaining;
    const ownRemaining = remaining.filter(item => pendingOfflineAnswerMatches(item, owner.studentId, null, null, owner.tenantId));
    if (ownRemaining.length === 0) {
        window.updateCbtSyncBadge('synced');
    } else {
        window.updateCbtSyncBadge('offline');
    }
};

if (!window._offlineSyncListenerAdded) {
    window._offlineSyncListenerAdded = true;
    window.addEventListener('online', () => {
        window.flushPendingOfflineAnswers();
    });
    // Check and flush any pending queue on startup
    setTimeout(() => {
        if (getPendingOfflineQueue().length > 0) {
            window.flushPendingOfflineAnswers();
        }
    }, 1500);
}

function saveExamAnswer(qId, val) {
    if (isCbtSessionFrozen(activeExamSession)) {
        showToast('Waktu ujian sudah habis. Jawaban telah dikunci.', 'warning');
        return;
    }
    if (activeExamSession) {
        activeExamSession.answers[qId] = val;
        
        // Save progress to global state so admin can monitor & persist across refreshes
        const st = appState.currentUser && appState.currentUser.id ? appState.currentUser : (appState.students[0] || {});
        const key = st.id + '_' + activeExamSession.exam.id;
        if (!appState.activeExamSessions) appState.activeExamSessions = JSON.parse(localStorage.getItem('madrasah_active_exam_sessions')) || {};
        
        if (appState.activeExamSessions[key]) {
             appState.activeExamSessions[key].answeredCount = Object.keys(activeExamSession.answers).length;
             appState.activeExamSessions[key].totalQuestions = activeExamSession.questions.length;
             appState.activeExamSessions[key].answers = activeExamSession.answers;
             appState.activeExamSessions[key].flagged = activeExamSession.flagged || {};
             appState.activeExamSessions[key].fontScale = activeExamSession.fontScale || 1;
             appState.activeExamSessions[key].currentIndex = activeExamSession.currentIndex;
             safeSetStorage('madrasah_active_exam_sessions', appState.activeExamSessions);
        }

        if (!appState.studentExamAnswers) appState.studentExamAnswers = JSON.parse(localStorage.getItem('madrasah_student_exam_answers') || '{}') || {};
        if (!appState.studentExamAnswers[key]) appState.studentExamAnswers[key] = {};
        appState.studentExamAnswers[key][qId] = val;
        safeSetStorage('madrasah_student_exam_answers', appState.studentExamAnswers);

        const payload = {
            studentId: st.id,
            tenantId: String(
                appState.currentUser?.madrasahId ||
                appState.currentUser?.madrasahSlug ||
                window.__activeTenant?.id ||
                window.__activeTenant?.slug ||
                ''
            ).trim(),
            examId: activeExamSession.exam.id,
            questionId: qId,
            answer: val,
            currentIndex: activeExamSession.currentIndex,
            deviceSessionId: getCbtDeviceSessionId()
        };

        // Instant Micro-Payload Answer Sync with persistent write-ahead queue.
        upsertPendingOfflineAnswer(payload);
        window.updateCbtSyncBadge('syncing');
        fetch('/api/exam/attempt/answer', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        }).then(async r => {
            if (r.status === 429 || r.status === 503) {
                const retryAfterMs = getRetryAfterMs(r);
                if (retryAfterMs > 0) {
                    window._answerRetryNotBefore = Date.now() + retryAfterMs + Math.floor(Math.random() * 1000);
                }
            }
            const res = await r.json().catch(() => ({ success: false }));
            if (res && res.code === 'SESSION_TAKEN_OVER') {
                removePendingOfflineAnswer(payload);
                handleCbtSessionTakenOver();
                return { _takenOver: true };
            }
            if (!r.ok || !res.success) throw new Error(res.message || 'Answer sync failed');
            return res;
        }).then(res => {
            if (res && res._takenOver) return;
            if (res.remainingTime !== undefined && res.remainingTime !== null) {
                activeExamSession.timeLeft = res.remainingTime;
            }
            const curQ = removePendingOfflineAnswer(payload);
            const owner = getCurrentCbtQueueOwner();
            const ownPending = owner
                ? curQ.filter(item => pendingOfflineAnswerMatches(item, owner.studentId, null, null, owner.tenantId))
                : [];
            if (ownPending.length === 0) {
                window.updateCbtSyncBadge('synced');
            } else {
                window.updateCbtSyncBadge('offline');
            }
        }).catch(() => {
            // The item was queued before fetch and remains there until the server confirms it.
            window._pendingOfflineAnswers = getPendingOfflineQueue();
            window.updateCbtSyncBadge('offline');
        });
        
        renderActiveExamScreen();
    }
}

function selectExamOption(oIdx) {
    if (activeExamSession) {
        const q = activeExamSession.questions[activeExamSession.currentIndex];
        if (q && q.options && q.options[oIdx] !== undefined) {
            saveExamAnswer(q.id, q.options[oIdx]);
        }
    }
}

function nextExamQuestion() {
    if (activeExamSession && activeExamSession.currentIndex < activeExamSession.questions.length - 1) {
        window.jumpToExamQuestion(activeExamSession.currentIndex + 1);
    }
}

function prevExamQuestion() {
    if (activeExamSession && activeExamSession.currentIndex > 0) {
        window.jumpToExamQuestion(activeExamSession.currentIndex - 1);
    }
}

async function confirmCbtCompletionOnServer(studentId, examId) {
    try {
        const response = await fetch(`/api/exam/my-summary?studentId=${encodeURIComponent(studentId)}`);
        const data = await response.json().catch(() => ({ success: false }));
        if (!response.ok || !data.success) return { completed: false, grade: null, completionValue: null };
        const examKey = String(studentId) + '_' + String(examId);
        const completedIds = new Set((Array.isArray(data.completedExams) ? data.completedExams : []).map(id => String(id)));
        const completedMap = data.completedMap && typeof data.completedMap === 'object' ? data.completedMap : {};
        const grades = data.grades && typeof data.grades === 'object' ? data.grades : {};
        const hasMapValue = Object.prototype.hasOwnProperty.call(completedMap, examKey);
        return {
            completed: completedIds.has(String(examId)) || hasMapValue,
            grade: Object.prototype.hasOwnProperty.call(grades, examKey) ? grades[examKey] : null,
            completionValue: hasMapValue ? completedMap[examKey] : true
        };
    } catch(e) {
        return { completed: false, grade: null, completionValue: null };
    }
}

async function submitExamFinal() {
    if (!activeExamSession || window._cbtFinalizing) return;
    // CBT_SUBMIT_QUEUE_WARN_V1: peringatkan bila masih ada jawaban yang
    // belum terkonfirmasi server (antrean offline). Jawaban tetap ikut
    // terkirim di payload finish bila siswa memilih lanjut.
    if (!window._cbtSubmitQueueWarned && !isCbtSessionFrozen(activeExamSession)) {
        const __owner = getCurrentCbtQueueOwner();
        const __pending = __owner ? getPendingOfflineQueue().filter(item =>
            pendingOfflineAnswerMatches(item, __owner.studentId, activeExamSession.exam?.id, null, __owner.tenantId)).length : 0;
        if (__pending > 0) {
            const __msg = `Masih ada ${__pending} jawaban yang belum terkonfirmasi server (tersimpan di HP ini). Tetap kirim ujian sekarang? Jawaban itu ikut dikirim bersama hasil akhir.`;
            window._cbtSubmitQueueWarned = true;
            if (typeof window.showConfirmModal === 'function') {
                window.showConfirmModal(__msg, () => submitExamFinal());
                return;
            }
            if (!window.confirm(__msg)) { window._cbtSubmitQueueWarned = false; return; }
        }
    }
    if (!isCbtSessionFrozen(activeExamSession)) {
        const minimumInfo = getCbtMinimumWorkTimeInfo(activeExamSession);
        if (!minimumInfo.met) {
            showToast(`Ujian belum dapat dikirim. Sisa minimal waktu mengerjakan: ${formatCbtSeconds(minimumInfo.remainingSec)}.`, 'warning');
            return;
        }
    }
    window._cbtFinalizing = true;

    const st = appState.currentUser && appState.currentUser.id
        ? (appState.students.find(s => String(s.id) === String(appState.currentUser.id)) || appState.currentUser)
        : (appState.students[0] || {});
    const sessionSnapshot = activeExamSession;
    const ex = sessionSnapshot.exam;
    if (!st?.id || !ex?.id) {
        window._cbtFinalizing = false;
        showToast('Data sesi ujian tidak lengkap. Muat ulang halaman sebelum mengirim.', 'error');
        return;
    }

    const key = String(st.id) + '_' + String(ex.id);
    const expiredFinalization = isCbtSessionFrozen(sessionSnapshot);
    if (expiredFinalization && !sessionSnapshot.finalAnswersSnapshot) {
        sessionSnapshot.finalAnswersSnapshot = { ...(sessionSnapshot.answers || {}) };
    }
    const answers = {
        ...(expiredFinalization ? sessionSnapshot.finalAnswersSnapshot : (sessionSnapshot.answers || {}))
    };
    const questions = Array.isArray(sessionSnapshot.questions)
        ? sessionSnapshot.questions
        : (appState.studentExamQuestions ? (appState.studentExamQuestions[key] || []) : []);

    try {
        // CBT_FINALIZE_SERVER_ACK_V2: never mark the browser completed until the
        // authoritative finish endpoint (or a follow-up summary) confirms completion.
        const response = await fetch('/api/exam/attempt/finish', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                studentId: st.id,
                examId: ex.id,
                answers,
                minDuration: Math.max(0, parseInt(ex.minDuration || 0, 10)) || 0
            })
        });
        let res = await response.json().catch(() => ({ success: false, message: 'Respons server tidak valid.' }));
        let completionValue = true;

        if (!response.ok || !res.success) {
            // A retry can legitimately race with a finish that the server already
            // committed. Trust that case only after /my-summary proves completion.
            if (response.status === 409) {
                const confirmed = await confirmCbtCompletionOnServer(st.id, ex.id);
                if (confirmed.completed) {
                    res = { success: true, grade: confirmed.grade, alreadyCompleted: true };
                    completionValue = confirmed.completionValue ?? true;
                } else if (res.code === 'SESSION_NOT_ACTIVE') {
                    // CBT_RESET_EXIT_V1: attempt di-reset pengawas di tengah
                    // finalisasi — keluar dari tab soal, bukan pesan galat.
                    handleCbtSessionReset();
                    return;
                }
            }
        }
        if (!res.success) {
            throw new Error(res.message || 'Server belum mengonfirmasi penyelesaian ujian.');
        }

        if (!appState.completedExams) appState.completedExams = {};
        appState.completedExams[key] = completionValue;
        safeSetStorage('madrasah_completed_exams', appState.completedExams);

        if (!appState.studentExamAnswers) appState.studentExamAnswers = JSON.parse(localStorage.getItem('madrasah_student_exam_answers') || '{}') || {};
        appState.studentExamAnswers[key] = answers;
        safeSetStorage('madrasah_student_exam_answers', appState.studentExamAnswers);

        if (!appState.studentExamQuestions) appState.studentExamQuestions = JSON.parse(localStorage.getItem('madrasah_student_exam_questions') || '{}') || {};
        appState.studentExamQuestions[key] = questions;
        safeSetStorage('madrasah_student_exam_questions', appState.studentExamQuestions);

        if (res.grade) {
            if (!appState.studentExamGrades) appState.studentExamGrades = JSON.parse(localStorage.getItem('madrasah_student_exam_grades') || '{}') || {};
            appState.studentExamGrades[key] = res.grade;
            safeSetStorage('madrasah_student_exam_grades', appState.studentExamGrades);
        }

        if (!appState.activeExamSessions) appState.activeExamSessions = JSON.parse(localStorage.getItem('madrasah_active_exam_sessions') || '{}') || {};
        delete appState.activeExamSessions[key];
        safeSetStorage('madrasah_active_exam_sessions', appState.activeExamSessions);

        removePendingOfflineAnswersForAttempt(st.id, ex.id, getCurrentCbtQueueOwner()?.tenantId);

        if (window.__studentWebcamStream) {
            if (window.stopCameraStreamTrack) {
                window.stopCameraStreamTrack(window.__studentWebcamStream);
            } else {
                try { window.__studentWebcamStream.getTracks().forEach(t => t.stop()); } catch(e) {}
            }
            window.__studentWebcamStream = null;
        }
        try { stopStudentLiveKit(); } catch(e) {}
        const pipContainer = document.getElementById('student-pip-container');
        if (pipContainer) pipContainer.remove();
        if (window.__examTimerInterval) {
            clearInterval(window.__examTimerInterval);
            window.__examTimerInterval = null;
        }

        activeExamSession = null;
        exitCbtFullscreen();
        const sidebar = document.getElementById('sidebar');
        const header = document.querySelector('header');
        if (sidebar) sidebar.style.display = '';
        if (header) header.style.display = '';
        showToast(res.alreadyCompleted ? 'Ujian sudah tercatat selesai di server.' : 'Ujian berhasil diselesaikan dan dikirim!', 'success');
        renderStudentCBTList(document.getElementById('view-container'));
        if (window.updateGlobalBackBar) window.updateGlobalBackBar();
    } catch (err) {
        // Preserve the recovery snapshot exactly when finalization is not confirmed.
        if (!appState.activeExamSessions) appState.activeExamSessions = JSON.parse(localStorage.getItem('madrasah_active_exam_sessions') || '{}') || {};
        appState.activeExamSessions[key] = {
            ...(appState.activeExamSessions[key] || {}),
            examId: ex.id,
            status: expiredFinalization ? 'expired_pending_submit' : 'active',
            answers,
            currentIndex: sessionSnapshot.currentIndex || 0,
            timeLeft: expiredFinalization ? 0 : sessionSnapshot.timeLeft,
            endsAt: appState.activeExamSessions[key]?.endsAt || null,
            answeredCount: Object.keys(answers).length,
            totalQuestions: questions.length,
            isExpiredFrozen: expiredFinalization,
            ...(expiredFinalization ? { finalAnswersSnapshot: { ...answers } } : {})
        };
        if (expiredFinalization && activeExamSession) {
            activeExamSession.status = 'expired_pending_submit';
            activeExamSession.timeLeft = 0;
            activeExamSession.isExpiredFrozen = true;
            activeExamSession.finalAnswersSnapshot = { ...answers };
            activeExamSession.answers = { ...answers };
            renderActiveExamScreen();
        }
        safeSetStorage('madrasah_active_exam_sessions', appState.activeExamSessions);
        const message = String(err?.message || 'Server belum mengonfirmasi penyelesaian ujian.');
        showToast(`Pengiriman belum dikonfirmasi server. ${message} Jawaban tetap tersimpan dan dapat dikirim ulang.`, 'error');
    } finally {
        window._cbtFinalizing = false;
    }
}

// Room Management Functions
function openRoomModal() {
    const modal = document.getElementById('modal-container');
    modal.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
            <div class="bg-white w-full max-w-sm rounded-3xl shadow-2xl p-6 space-y-4">
                <div class="flex justify-between items-center"><h3 class="font-bold text-slate-800">Tambah Ruang Ujian</h3><button type="button" onclick="closeModal()"><i class="fa-solid fa-xmark"></i></button></div>
                <form onsubmit="saveRoom(event)" class="space-y-3 text-xs sm:text-sm">
                    <div>
                        <label class="block text-xs uppercase text-slate-500 mb-1">Nama Ruang</label>
                        <input type="text" id="room-name-input" required class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl" placeholder="Contoh: Ruang 01 / Lab Komputer A">
                    </div>
                    <div class="flex justify-end space-x-2 pt-2">
                        <button type="button" onclick="closeModal()" class="px-4 py-2 bg-slate-100 rounded-xl">Batal</button>
                        <button type="submit" class="px-4 py-2 bg-emerald-600 text-white rounded-xl font-semibold">Simpan</button>
                    </div>
                </form>
            </div>
        </div>
    `;
}

function saveRoom(e) {
    e.preventDefault();
    const name = document.getElementById('room-name-input').value.trim();
    if (!name) return;

    if (!appState.rooms) appState.rooms = [];
    const newRoom = {
        id: 'ROOM_' + Date.now(),
        name,
        members: []
    };
    appState.rooms.push(newRoom);
    saveState('rooms');
    closeModal();
    showToast('Ruang ujian berhasil ditambahkan!', 'success');
    renderAssessmentModule(document.getElementById('view-container'), 'ruang');
}

function deleteRoom(roomId) {
    showConfirmModal('Hapus ruang ujian ini?', async () => {
        appState.rooms = (appState.rooms || []).filter(r => String(r.id) !== String(roomId));
        saveState('rooms');
        try {
            const response = await fetch(`/api/rooms/${encodeURIComponent(roomId)}`, { method: 'DELETE' });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
        } catch (err) {
            console.warn('Gagal menghapus ruang di server:', err);
        }
        showToast('Ruang ujian dihapus', 'success');
        renderAssessmentModule(document.getElementById('view-container'), 'ruang');
    });
}

function openManageRoomModal(roomId) {
    const room = (appState.rooms || []).find(r => String(r.id) === String(roomId));
    if (!room) return;

    const modal = document.getElementById('modal-container');
    const students = appState.students || [];

    modal.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 overflow-y-auto">
            <div class="bg-white w-full max-w-2xl rounded-3xl shadow-2xl p-6 space-y-5 my-8 max-h-[90vh] overflow-y-auto">
                <div class="flex justify-between items-center">
                    <div>
                        <h3 class="font-bold text-slate-800 text-lg">Kelola Anggota: ${assessmentEscapeHtml(room.name)}</h3>
                        <p class="text-xs text-slate-400">Tambah anggota manual atau import via Excel / CSV template</p>
                    </div>
                    <button type="button" onclick="closeModal()"><i class="fa-solid fa-xmark text-lg"></i></button>
                </div>

                <div class="grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50 p-4 rounded-2xl border">
                    <div class="space-y-2">
                        <label class="block text-xs uppercase font-bold text-slate-600">Tambah Anggota Manual (Centang Siswa)</label>
                        <div class="flex flex-wrap gap-2 items-center">
                            <select id="room-filter-class" onchange="filterRoomCandidateList(${assessmentInlineArg(room.id)})" class="flex-1 min-w-0 px-3 py-2 bg-white border rounded-xl text-xs">
                                <option value="">-- Semua Kelas --</option>
                                ${(appState.classes || []).map(c => `<option value="${assessmentEscapeAttr(c.id)}">${assessmentEscapeHtml(c.name)}</option>`).join('')}
                            </select>
                            <label class="flex items-center gap-1 text-[11px] font-semibold text-slate-600 bg-white border rounded-xl px-3 py-2 cursor-pointer select-none">
                                <input type="checkbox" id="room-check-all" onchange="toggleRoomCheckAll(${assessmentInlineArg(room.id)})" class="accent-emerald-600"> Centang Semua
                            </label>
                            <div class="flex items-center gap-1 text-[11px] font-semibold text-slate-600 bg-white border rounded-xl px-3 py-2">
                                <span>Ambil</span>
                                <input type="number" min="0" id="room-import-count" placeholder="0" onchange="applyRoomImportCount()" oninput="applyRoomImportCount()" class="w-14 px-1.5 py-0.5 border rounded-lg text-xs text-center" title="Centang otomatis N siswa pertama pada daftar">
                                <span>anak pertama</span>
                            </div>
                        </div>
                        <div id="room-candidate-list" class="max-h-56 overflow-y-auto border rounded-2xl p-2 bg-white space-y-1"></div>
                        <button type="button" onclick="addCheckedStudentsToRoom(${assessmentInlineArg(room.id)})" class="w-full px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold">
                            <i class="fa-solid fa-plus"></i> Masukkan Yang Dicentang
                        </button>
                    </div>
                    <div class="space-y-2">
                        <label class="block text-xs uppercase font-bold text-slate-600">Import Anggota (Excel / Template)</label>
                        <div class="flex flex-wrap items-center gap-2">
                            <button type="button" onclick="downloadRoomTemplate()" class="px-3 py-2 bg-white hover:bg-slate-100 border rounded-xl text-xs font-semibold text-slate-700 flex items-center space-x-1">
                                <i class="fa-solid fa-download text-emerald-600"></i><span>Template</span>
                            </button>
                            <input type="file" id="room-excel-file" accept=".csv, .xlsx, .xls" onchange="handleRoomExcelImport(event, '${room.id}')" class="min-w-0 max-w-full text-xs text-slate-500 file:mr-2 file:py-2 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-emerald-50 file:text-emerald-700 hover:file:bg-emerald-100"/>
                        </div>
                    </div>
                </div>

                <div class="space-y-3">
                    <h4 class="font-bold text-slate-700 text-sm">Daftar Anggota di Ruang Ini (<span id="room-member-count">${(room.members || []).length}</span>)</h4>
                    <div id="room-member-list" class="max-h-60 overflow-y-auto space-y-2 border rounded-2xl p-3 bg-white">
                        ${roomMemberListHTML(room, students)}
                    </div>
                </div>

                <div class="flex justify-end pt-2">
                    <button type="button" onclick="closeModal(); renderAssessmentModule(document.getElementById('view-container'), 'ruang');" class="px-5 py-2.5 bg-slate-800 text-white rounded-xl text-xs font-semibold">Tutup</button>
                </div>
            </div>
        </div>
    `;
    // ROOM_MEMBER_LIST_V1: render kandidat langsung (sinkron) — daftar tidak
    // boleh muncul belakangan dan menggeser isi modal ke bawah.
    renderRoomCandidateList(roomId);
}

function addStudentToRoom(roomId) {
    const select = document.getElementById('room-select-student');
    const studentId = select ? select.value : '';
    if (!studentId) {
        showToast('Pilih siswa terlebih dahulu!', 'error');
        return;
    }

    const room = (appState.rooms || []).find(r => String(r.id) === String(roomId));
    if (!room) return;

    if (!room.members) room.members = [];
    if (room.members.includes(studentId)) {
        showToast('Siswa sudah ada di dalam ruang ini.', 'info');
        return;
    }

    room.members.push(studentId);
    saveState('rooms');
    showToast('Siswa berhasil ditambahkan ke ruang!', 'success');
    // ROOM_MEMBER_LIST_V1: update di tempat, jangan bangun ulang modal.
    renderRoomMemberList(room);
    renderRoomCandidateList(roomId);
}

function removeStudentFromRoom(roomId, studentId) {
    const room = (appState.rooms || []).find(r => String(r.id) === String(roomId));
    if (!room) return;

    room.members = (room.members || []).filter(id => String(id) !== String(studentId));
    saveState('rooms');
    showToast('Siswa dikeluarkan dari ruang', 'success');
    // ROOM_MEMBER_LIST_V1: update di tempat — jangan bangun ulang modal,
    // supaya scroll tidak loncat ke atas (siswa yang dihapus kembali muncul
    // di daftar kandidat).
    renderRoomMemberList(room);
    renderRoomCandidateList(roomId);
}

async function downloadRoomTemplate() {
    try { await window.ensureVendor('xlsx'); } catch (_) {}
    if (typeof XLSX === 'undefined') {
        showToast('Library XLSX belum dimuat.', 'error');
        return;
    }
    const ws_data = [
        ["NIS", "Nama Siswa"],
        ["1001", "Muhammad Al Fatih"],
        ["1002", "Fatimah Az-Zahra"]
    ];
    const ws = XLSX.utils.aoa_to_sheet(ws_data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Anggota_Ruang");
    XLSX.writeFile(wb, "template_anggota_ruang.xlsx");
    showToast('Template Excel (.xlsx) berhasil diunduh!', 'success');
}

async function handleRoomExcelImport(e, roomId) {
    try { await window.ensureVendor('xlsx'); } catch (_) {}
    const file = e.target.files[0];
    if (!file) return;

    if (typeof XLSX === 'undefined') {
        showToast('Library XLSX belum dimuat.', 'error');
        return;
    }

    const reader = new FileReader();
    reader.onload = function(evt) {
        const data = new Uint8Array(evt.target.result);
        const workbook = XLSX.read(data, {type: 'array'});
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        const rows = XLSX.utils.sheet_to_json(worksheet, {header: 1});

        const room = (appState.rooms || []).find(r => String(r.id) === String(roomId));
        if (!room) return;
        if (!room.members) room.members = [];

        // ROOM_UNIQUE_MEMBER_V1: nama yang sudah masuk ruang LAIN tidak ikut
        // ter-import ke ruang ini (aturan yang sama dengan daftar centang).
        const taken = getRoomTakenMemberIds(room);
        let addedCount = 0;
        let skippedTaken = 0;
        for (let i = 1; i < rows.length; i++) {
            const row = rows[i];
            if (!row || row.length === 0) continue;
            
            const nis = row[0] ? String(row[0]).trim() : '';
            const name = row[1] ? String(row[1]).trim() : '';

            if (!nis && !name) continue;

            const st = (appState.students || []).find(s => (s.nis && String(s.nis) === nis) || (s.name && s.name.toLowerCase() === name.toLowerCase()));
            if (!st) continue;
            if (taken.has(String(st.id))) { skippedTaken++; continue; }
            if (!room.members.some(m => String(m) === String(st.id))) {
                room.members.push(st.id);
                addedCount++;
            }
        }

        saveState('rooms');
        showToast(`Berhasil import ${addedCount} anggota ke ruang!` + (skippedTaken > 0 ? ` (${skippedTaken} dilewati: sudah di ruang lain.)` : ''), 'success');
        // ROOM_MEMBER_LIST_V1: update di tempat, jangan bangun ulang modal.
        renderRoomMemberList(room);
        renderRoomCandidateList(roomId);
    };
    reader.readAsArrayBuffer(file);
}

// Monitoring & Messaging Control Functions
function isStudentBlocked(examId, studentId) {
    if (!examId || !studentId) return false;
    const map = appState.blockedStudents || JSON.parse(localStorage.getItem('madrasah_blocked_students')) || {};
    const eId = String(examId);
    const sId = String(studentId);
    const k1 = eId + '_' + sId;
    const k2 = sId + '_' + eId;
    return map[k1] === true || map[k1] === 'true' || map[k2] === true || map[k2] === 'true';
}

function setStudentBlockState(examId, studentId, blockState) {
    if (!appState.blockedStudents) appState.blockedStudents = JSON.parse(localStorage.getItem('madrasah_blocked_students')) || {};
    const eId = String(examId);
    const sId = String(studentId);
    const k1 = eId + '_' + sId;
    const k2 = sId + '_' + eId;
    
    if (blockState) {
        appState.blockedStudents[k1] = true;
        appState.blockedStudents[k2] = true;
    } else {
        delete appState.blockedStudents[k1];
        delete appState.blockedStudents[k2];
        appState.blockedStudents[k1] = false;
        appState.blockedStudents[k2] = false;

        if (!appState.studentOutOfTab) appState.studentOutOfTab = JSON.parse(localStorage.getItem('madrasah_student_out_of_tab')) || {};
        delete appState.studentOutOfTab[k1];
        delete appState.studentOutOfTab[k2];
        appState.studentOutOfTab[k1] = false;
        appState.studentOutOfTab[k2] = false;
        safeSetStorage('madrasah_student_out_of_tab', appState.studentOutOfTab);
    }
    safeSetStorage('madrasah_blocked_students', appState.blockedStudents);
}

function toggleBlockStudent(examId, studentId) {
    const currentlyBlocked = isStudentBlocked(examId, studentId);
    const nextState = !currentlyBlocked;
    setStudentBlockState(examId, studentId, nextState);

    const k1 = examId + '_' + studentId;
    const k2 = studentId + '_' + examId;

    if (!nextState) {
        if (!appState.examMessages) appState.examMessages = JSON.parse(localStorage.getItem('madrasah_exam_messages')) || {};
        delete appState.examMessages[k1];
        delete appState.examMessages[k2];
        safeSetStorage('madrasah_exam_messages', appState.examMessages);
    }

    syncExamStateToServer({ 
        blocked: { [k1]: nextState, [k2]: nextState },
        outOfTab: { [k1]: false, [k2]: false },
        messages: appState.examMessages || {},
        replaceMessages: true
    });

    showToast(nextState ? 'Siswa berhasil diblokir dari ujian' : 'Siswa di-unblock (Akses dibuka kembali)', nextState ? 'error' : 'success');
    const containerEl = document.getElementById('view-container');
    if (containerEl) renderAssessmentModule(containerEl, 'monitoring', examId);
}

function openSendMessageModal(examId, studentId) {
    const st = (appState.students || []).find(s => String(s.id) === String(studentId)) || { name: 'Siswa' };
    const modal = document.getElementById('modal-container');
    modal.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
            <div class="bg-white w-full max-w-md rounded-3xl shadow-2xl p-6 space-y-4">
                <div class="flex justify-between items-center"><h3 class="font-bold text-slate-800">Kirim Pesan ke ${assessmentEscapeHtml(st.name)}</h3><button type="button" onclick="closeModal()"><i class="fa-solid fa-xmark"></i></button></div>
                <form onsubmit="sendStudentExamMessage(event, ${assessmentInlineArg(examId)}, ${assessmentInlineArg(studentId)})" class="space-y-3 text-xs sm:text-sm">
                    <div>
                        <label class="block text-xs uppercase text-slate-500 mb-1">Isi Pesan Peringatan / Instruksi</label>
                        <textarea id="exam-msg-text" required rows="3" class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl" placeholder="Contoh: Jangan melihat ke samping atau mencontek!"></textarea>
                    </div>
                    <div class="flex justify-end space-x-2 pt-2">
                        <button type="button" onclick="closeModal()" class="px-4 py-2 bg-slate-100 rounded-xl">Batal</button>
                        <button type="submit" class="px-4 py-2 bg-blue-600 text-white rounded-xl font-semibold">Kirim Pesan</button>
                    </div>
                </form>
            </div>
        </div>
    `;
}

function sendStudentExamMessage(e, examId, studentId) {
    e.preventDefault();
    const text = document.getElementById('exam-msg-text').value.trim();
    if (!text) return;
    if (!appState.examMessages) appState.examMessages = {};
    appState.examMessages[studentId + '_' + examId] = text;
    safeSetStorage('madrasah_exam_messages', appState.examMessages);
    syncExamStateToServer({ messages: { [studentId + '_' + examId]: text } });
    closeModal();
    showToast('Pesan berhasil dikirim ke siswa!', 'success');
}

function openBroadcastMessageModal(examId) {
    const modal = document.getElementById('modal-container');
    modal.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
            <div class="bg-white w-full max-w-md rounded-3xl shadow-2xl p-6 space-y-4">
                <div class="flex justify-between items-center"><h3 class="font-bold text-slate-800">Kirim Pesan ke Semua Peserta Ujian</h3><button type="button" onclick="closeModal()"><i class="fa-solid fa-xmark"></i></button></div>
                <form onsubmit="sendBroadcastExamMessage(event, ${assessmentInlineArg(examId)})" class="space-y-3 text-xs sm:text-sm">
                    <div>
                        <label class="block text-xs uppercase text-slate-500 mb-1">Isi Pesan Broadcast</label>
                        <textarea id="exam-broadcast-text" required rows="3" class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl" placeholder="Contoh: Sisa waktu ujian tinggal 10 menit lagi!"></textarea>
                    </div>
                    <div class="flex justify-end space-x-2 pt-2">
                        <button type="button" onclick="closeModal()" class="px-4 py-2 bg-slate-100 rounded-xl">Batal</button>
                        <button type="submit" class="px-4 py-2 bg-blue-600 text-white rounded-xl font-semibold">Kirim ke Semua</button>
                    </div>
                </form>
            </div>
        </div>
    `;
}

function sendBroadcastExamMessage(e, examId) {
    e.preventDefault();
    const text = document.getElementById('exam-broadcast-text').value.trim();
    if (!text) return;
    if (!appState.examMessages) appState.examMessages = {};
    appState.examMessages['broadcast_' + examId] = text;
    safeSetStorage('madrasah_exam_messages', appState.examMessages);
    syncExamStateToServer({ messages: { ['broadcast_' + examId]: text } });
    closeModal();
    showToast('Pesan broadcast berhasil dikirim ke semua siswa!', 'success');
}

// CBT_EXAM_MESSAGE_ACK_V1: penanda pesan yang sudah dibaca di perangkat
// siswa — dipakai penjaga heartbeat agar pesan yang sama tidak ditampilkan
// ulang. Pesan pribadi juga dihapus dari server lewat /api/exam/message/ack
// (syncExamStateToServer menolak peran siswa, jadi tidak bisa lewat situ).
function rememberDismissedExamMessage(key, text) {
    try {
        const dismissed = JSON.parse(localStorage.getItem('madrasah_exam_messages_dismissed') || '{}');
        dismissed[key] = text;
        safeSetStorage('madrasah_exam_messages_dismissed', dismissed);
    } catch (e) {}
}

function isDismissedExamMessage(key, text) {
    try {
        const dismissed = JSON.parse(localStorage.getItem('madrasah_exam_messages_dismissed') || '{}');
        return Boolean(text) && dismissed[key] === text;
    } catch (e) { return false; }
}

function shouldShowExamMessage(key, text) {
    if (!text) return false;
    const oldMessages = JSON.parse(localStorage.getItem('madrasah_exam_messages') || '{}');
    if (oldMessages[key] === text) return false;
    return !isDismissedExamMessage(key, text);
}

function dismissStudentExamMessage(examId, studentId, isBroadcast) {
    if (!appState.examMessages) appState.examMessages = {};
    const key = isBroadcast ? 'broadcast_' + examId : studentId + '_' + examId;
    const dismissedText = appState.examMessages[key] || (isBroadcast ? null : appState.examMessages[examId + '_' + studentId]);
    if (isBroadcast) {
        delete appState.examMessages['broadcast_' + examId];
    } else {
        if (studentId && examId) {
            delete appState.examMessages[studentId + '_' + examId];
            delete appState.examMessages[examId + '_' + studentId];
        }
    }
    safeSetStorage('madrasah_exam_messages', appState.examMessages);
    if (dismissedText) rememberDismissedExamMessage(key, dismissedText);
    if (!isBroadcast && examId) {
        fetch('/api/exam/message/ack', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ examId })
        }).catch(() => null);
    }
    
    const overlay = document.getElementById('exam-message-overlay');
    if (overlay) overlay.remove();
    renderActiveExamScreen();
}

// Phase 5: Interactive Real-time Violation Audit Modal
window.openViolationsLogModal = async function(examId) {
    const modal = document.getElementById('modal-container');
    modal.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
            <div class="bg-white w-full max-w-2xl rounded-3xl shadow-2xl p-6 space-y-4 max-h-[85vh] flex flex-col border border-slate-100">
                <div class="flex justify-between items-center pb-3 border-b border-slate-100">
                    <div>
                        <h3 class="font-bold text-slate-800 text-base flex items-center gap-2">
                            <i class="fa-solid fa-triangle-exclamation text-rose-600"></i>
                            Log Pelanggaran Anti-Cheat Peserta
                        </h3>
                        <p class="text-xs text-slate-500">Catatan riwayat keluar tab, multi-window, dan tindakan pengamanan otomatis.</p>
                    </div>
                    <button type="button" onclick="closeModal()" class="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition cursor-pointer">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>
                <div class="flex items-center justify-between gap-3">
                    <div class="relative flex-1">
                        <i class="fa-solid fa-search absolute left-3 top-2.5 text-slate-400 text-xs"></i>
                        <input type="text" id="violation-search-input" onkeyup="filterViolationsTable()" placeholder="Cari nama siswa atau alasan..." class="w-full pl-8 pr-4 py-2 bg-slate-50 border rounded-2xl text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500 transition"/>
                    </div>
                    <button type="button" onclick="openViolationsLogModal('${examId}')" class="px-3.5 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-2xl text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm">
                        <i class="fa-solid fa-arrows-rotate text-[10px]"></i>
                        <span>Refresh</span>
                    </button>
                </div>
                <div class="flex-1 overflow-y-auto space-y-2 pr-1" id="violations-log-list">
                    <div class="text-center py-10 text-slate-400 text-xs">
                        <i class="fa-solid fa-spinner animate-spin text-lg mb-2"></i>
                        <p>Memuat riwayat pelanggaran...</p>
                    </div>
                </div>
            </div>
        </div>
    `;

    try {
        const res = await fetch(`/api/exams/${encodeURIComponent(examId)}/violations`);
        const data = await res.json();
        const container = document.getElementById('violations-log-list');
        if (!container) return;

        window.__currentViolationsList = (data.success && Array.isArray(data.violations)) ? data.violations : [];
        renderViolationsListUI(window.__currentViolationsList);
    } catch(e) {
        const container = document.getElementById('violations-log-list');
        if (container) container.innerHTML = `<div class="text-center py-8 text-rose-500 text-xs">Gagal memuat log pelanggaran.</div>`;
    }
};

window.renderViolationsListUI = function(list) {
    const container = document.getElementById('violations-log-list');
    if (!container) return;
    if (!list || list.length === 0) {
        container.innerHTML = `
            <div class="text-center py-12 text-slate-400 text-xs space-y-2">
                <i class="fa-solid fa-shield-halved text-emerald-500 text-3xl"></i>
                <p class="font-bold text-slate-600">Belum ada pelanggaran yang terdeteksi.</p>
                <p class="text-[11px]">Seluruh peserta ujian masih disiplin berada dalam tab ujian.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = list.map((v, i) => {
        const d = new Date(v.timestamp);
        const timeStr = d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        return `
            <div class="violation-row-item p-3 rounded-2xl border ${v.autoBlocked ? 'bg-rose-50/80 border-rose-200' : 'bg-slate-50 hover:bg-slate-100 border-slate-200/80'} flex items-center justify-between gap-3 text-xs transition">
                <div class="flex items-center gap-3">
                    <div class="w-8 h-8 rounded-xl ${v.autoBlocked ? 'bg-rose-600 text-white' : 'bg-amber-100 text-amber-700'} flex items-center justify-center text-xs font-bold shrink-0">
                        ${v.autoBlocked ? '<i class="fa-solid fa-lock text-[11px]"></i>' : (v.tabSwitches || i + 1)}
                    </div>
                    <div>
                        <div class="font-bold text-slate-800 flex items-center gap-1.5">
                            <span>${assessmentEscapeHtml(v.studentName || 'Peserta Ujian')}</span>
                            ${v.className ? `<span class="px-2 py-0.5 bg-slate-200 text-slate-700 rounded-lg text-[10px]">${assessmentEscapeHtml(v.className)}</span>` : ''}
                            ${v.autoBlocked ? `<span class="px-2 py-0.5 bg-rose-600 text-white rounded-lg text-[9px] font-bold">DIBLOKIR OTOMATIS</span>` : ''}
                        </div>
                        <p class="text-[11px] text-slate-500 mt-0.5">
                            <i class="fa-solid fa-triangle-exclamation text-amber-500 mr-1"></i>
                            ${assessmentEscapeHtml(v.reason || 'Keluar Tab / Aplikasi Ujian')} &bull; Pelanggaran ke-${v.tabSwitches || 1}
                        </p>
                    </div>
                </div>
                <div class="text-right shrink-0">
                    <span class="px-2.5 py-1 bg-white border rounded-xl text-[10px] font-mono text-slate-600 shadow-sm">${timeStr}</span>
                </div>
            </div>
        `;
    }).join('');
};

window.filterViolationsTable = function() {
    const query = (document.getElementById('violation-search-input')?.value || '').toLowerCase();
    if (!window.__currentViolationsList) return;
    const filtered = window.__currentViolationsList.filter(v => 
        (v.studentName || '').toLowerCase().includes(query) || 
        (v.reason || '').toLowerCase().includes(query) ||
        (v.className || '').toLowerCase().includes(query)
    );
    window.renderViolationsListUI(filtered);
};

function getAssessmentActorRole() {
    return String((appState && appState.role) || (appState && appState.currentUser && appState.currentUser.role) || '').toLowerCase().trim();
}

function isTeacherMonitoringActor() {
    const role = getAssessmentActorRole();
    return role === 'teacher' || role === 'guru';
}

function canUseAssessmentLivecam() {
    const role = getAssessmentActorRole();
    return role === 'admin' || role === 'administrator' || role === 'bos' || role === 'superadmin';
}

async function deductTokenForVideo(usage = 'video') {
    const role = String(appState.role || '').toLowerCase().trim();
    const isTeacher = role === 'teacher' || role === 'guru';
    const teacherId = isTeacher ? appState.currentUser?.id : null;
    const isTeacherPhotoAccess = usage === 'teacher_photo';

    const tokenBalance = (typeof window.getActiveMadrasahTokenBalance === 'function')
        ? window.getActiveMadrasahTokenBalance()
        : ((appState.currentUser && appState.currentUser.cbtTokenBalance) || 0);

    if (tokenBalance <= 0) {
        if (window.showToast) {
            window.showToast(isTeacher 
                ? 'Saldo Token Ujian Guru habis (0 Token)! Harap isi ulang token Anda dengan Kode Aktivasi Token dari Bos.' 
                : 'Saldo Token Ujian habis (0 Token)! Harap isi ulang token Anda untuk menggunakan fitur Video Live.', 'error');
        } else {
            alert('Saldo Token Ujian habis (0 Token)! Harap isi ulang token Anda.');
        }
        return false;
    }

    const currentMadrasah = (appState.madrasahs && appState.madrasahs.find(m => String(m.id) === String(appState.currentUser?.madrasahId) || String(m.slug) === String(appState.currentUser?.madrasahSlug))) || (appState.madrasahs && appState.madrasahs[0]) || {};
    const madrasahId = currentMadrasah.id || (appState.currentUser && appState.currentUser.madrasahId) || 'default';

    try {
        const deductRes = await fetch('/api/deduct-cbt-token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ madrasahId, teacherId })
        });
        const deductData = await deductRes.json();
        if (!deductData.success) {
            if (window.showToast) {
                window.showToast(deductData.message || 'Gagal mengonsumsi token ujian.', 'error');
            } else {
                alert(deductData.message || 'Gagal mengonsumsi token.');
            }
            return false;
        }
        const remaining = typeof deductData.remainingTokens === 'number' ? deductData.remainingTokens : (typeof deductData.cbtTokenBalance === 'number' ? deductData.cbtTokenBalance : 0);
        
        if (isTeacher) {
            if (appState.currentUser) {
                appState.currentUser.cbtTokenBalance = remaining;
                if (window.safeSetLocalStorage) window.safeSetLocalStorage('madrasah_current_user', appState.currentUser);
            }
            if (appState.teachers && appState.currentUser) {
                const tchIdx = appState.teachers.findIndex(t => String(t.id) === String(appState.currentUser.id));
                if (tchIdx >= 0) {
                    appState.teachers[tchIdx].cbtTokenBalance = remaining;
                }
            }
        } else {
            if (currentMadrasah) currentMadrasah.cbtTokenBalance = remaining;
            if (appState.madrasah) appState.madrasah.cbtTokenBalance = remaining;
            if (appState.currentUser) appState.currentUser.cbtTokenBalance = remaining;
            if (appState.madrasahs) {
                const fm = appState.madrasahs.find(m => String(m.id) === String(madrasahId));
                if (fm) fm.cbtTokenBalance = remaining;
            }
        }

        if (window.updateHeaderTokenBadge) window.updateHeaderTokenBadge();

        const tokenDisplay = document.getElementById('token-balance-display-card');
        if (tokenDisplay) {
            tokenDisplay.innerHTML = `<span class="text-2xl sm:text-3xl font-black text-white">${remaining} Token</span>`;
        }

        if (window.showToast) {
            window.showToast(
                isTeacherPhotoAccess
                    ? '1 Token Ujian Guru digunakan untuk membuka foto siswa.'
                    : '1 Token Ujian dikonsumsi untuk mengaktifkan Video Live.',
                'success'
            );
        }
        return true;
    } catch (err) {
        console.error('Error deduct token for video:', err);
        if (window.showToast) {
            window.showToast('Gagal memproses konsumsi token ke server.', 'error');
        } else {
            alert('Gagal memproses konsumsi token.');
        }
        return false;
    }
}


window.promptVideoDurationAndDeductTokens = function(onSuccess) {
    const role = String(appState.role || '').toLowerCase().trim();
    const isTeacher = role === 'teacher' || role === 'guru';
    const tokenBalance = (typeof window.getActiveMadrasahTokenBalance === 'function')
        ? window.getActiveMadrasahTokenBalance()
        : ((appState.currentUser && appState.currentUser.cbtTokenBalance) || 0);

    if (tokenBalance <= 0) {
        if (window.showToast) {
            window.showToast('Saldo Token Ujian habis (0 Token)! Harap isi ulang token Anda untuk menggunakan fitur Video Live (1 Token = 1 Menit).', 'error');
        } else {
            alert('Saldo Token Ujian habis (0 Token)! Harap isi ulang token Anda.');
        }
        return;
    }

    const modal = document.getElementById('modal-container');
    if (!modal) {
        if (onSuccess) onSuccess(1);
        return;
    }
    if (modal.classList.contains('hidden')) {
        modal.classList.remove('hidden');
    }
    modal.innerHTML = `
        <div class="fixed inset-0 z-[999] flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-4 animate-fade-in">
            <div class="bg-white w-full max-w-md rounded-3xl shadow-2xl p-6 space-y-4 border border-slate-100 text-slate-800">
                <div class="w-12 h-12 bg-amber-100 text-amber-600 rounded-2xl flex items-center justify-center mx-auto text-xl shadow-inner">
                    <i class="fa-solid fa-video"></i>
                </div>
                <div class="text-center space-y-1">
                    <h3 class="font-black text-lg">Konfirmasi Mode Video Live</h3>
                    <p class="text-xs text-slate-500">Ketentuan: <strong>1 Token = 1 Menit Video Live</strong> (Bisa Custom)</p>
                </div>
                <div class="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-3">
                    <div class="flex justify-between items-center text-xs font-bold text-slate-600 pb-1 border-b border-slate-200/80">
                        <span>Saldo Token Anda:</span>
                        <span class="text-amber-600 font-black bg-amber-50 px-2.5 py-1 rounded-full border border-amber-200/80">${tokenBalance} Token</span>
                    </div>

                    <div class="space-y-1.5">
                        <label class="block text-xs font-black text-slate-700">Durasi Video Live (Menit):</label>
                        <div class="relative flex items-center">
                            <input type="number" id="video-duration-minutes-input" min="1" max="${tokenBalance}" value="1" placeholder="Tulis durasi menit..." class="w-full pl-4 pr-24 py-2.5 bg-white border border-slate-300 rounded-xl font-black text-sm text-slate-800 focus:ring-2 focus:ring-amber-500 focus:outline-none shadow-sm">
                            <span class="absolute right-3 text-xs font-bold text-slate-500 pointer-events-none">Menit / Token</span>
                        </div>
                    </div>

                    <div class="p-2.5 bg-amber-50/80 rounded-xl border border-amber-200/60 text-[11px] text-amber-900 flex justify-between items-center font-medium">
                        <span>Total Pemotongan Token:</span>
                        <strong class="text-amber-700 font-black text-xs"><span id="total-tokens-preview">1</span> Token (<span id="total-minutes-preview">1</span> Menit)</strong>
                    </div>
                </div>

                <div class="flex space-x-3 pt-1">
                    <button type="button" onclick="closeModal()" class="flex-1 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-2xl text-xs transition cursor-pointer">
                        Batal
                    </button>
                    <button type="button" id="confirm-video-token-btn" class="flex-1 py-3 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-2xl text-xs shadow-md transition cursor-pointer flex items-center justify-center gap-1.5">
                        <i class="fa-solid fa-check"></i> <span>Konfirmasi & Potong Token</span>
                    </button>
                </div>
            </div>
        </div>
    `;

    const inputEl = document.getElementById('video-duration-minutes-input');
    const previewEl = document.getElementById('total-tokens-preview');
    const minPreviewEl = document.getElementById('total-minutes-preview');

    const updateUI = (val) => {
        let num = parseInt(val) || 1;
        if (num < 1) num = 1;
        if (num > tokenBalance) num = tokenBalance;
        if (inputEl) inputEl.value = num;
        if (previewEl) previewEl.textContent = num;
        if (minPreviewEl) minPreviewEl.textContent = num;

        // Highlight active preset button
        const presetBtns = document.querySelectorAll('.preset-token-btn');
        presetBtns.forEach(btn => {
            btn.className = "preset-token-btn px-2.5 py-2 bg-white text-slate-700 border border-slate-200 hover:border-amber-400 rounded-xl font-bold text-xs transition cursor-pointer";
        });

        const activePreset = document.getElementById(`preset-token-btn-${num}`);
        if (activePreset) {
            activePreset.className = "preset-token-btn px-2.5 py-2 bg-amber-500 text-white border border-amber-500 rounded-xl font-bold text-xs shadow-sm transition cursor-pointer";
        } else {
            const customBtn = document.getElementById('preset-token-btn-custom');
            if (customBtn) customBtn.className = "preset-token-btn px-2.5 py-2 bg-amber-500 text-white border border-amber-500 rounded-xl font-bold text-xs shadow-sm transition cursor-pointer";
        }
    };

    window._setPresetVideoToken = (preset) => {
        if (preset === 'custom') {
            if (inputEl) {
                inputEl.focus();
                inputEl.select();
            }
            updateUI(inputEl ? inputEl.value : 1);
        } else {
            updateUI(preset);
        }
    };

    if (inputEl) {
        inputEl.oninput = () => {
            updateUI(inputEl.value);
        };
    }

    // Default selection: 1 Menit (1 Token)
    updateUI(1);

    const btn = document.getElementById('confirm-video-token-btn');
    if (btn) {
        btn.onclick = async () => {
            const minutes = parseInt(inputEl?.value) || 1;
            if (minutes > tokenBalance) {
                if (window.showToast) window.showToast('Durasi melebihi saldo token Anda!', 'error');
                return;
            }
            closeModal();

            let successCount = 0;
            for (let i = 0; i < minutes; i++) {
                const res = await deductTokenForVideo();
                if (res) {
                    successCount++;
                } else {
                    break;
                }
            }

            if (successCount > 0) {
                if (window.showToast) window.showToast(`${successCount} Token berhasil dipotong untuk durasi video ${successCount} menit.`, 'success');
                if (onSuccess) onSuccess(successCount);

                // Set automatic revert timer to photo mode when duration expires
                if (window._videoModeTimer) clearTimeout(window._videoModeTimer);
                window._videoModeTimer = setTimeout(() => {
                    appState.livecamMode = 'gambar';
                    appState.gameMonitoringLivecamMode = 'gambar';
                    appState.lkpdLivecamMode = 'gambar';
                    if (appState.livecamModes) appState.livecamModes = {};
                    window._globalLivecamStudentIds = [];
                    closeAllAdminPeerConnections();
                    if (window._focusedStudentId && typeof window.closeStudentLivecamFocus === 'function') {
                        window.closeStudentLivecamFocus();
                    }
                    if (appState.gameMonitoringStudentModes) appState.gameMonitoringStudentModes = {};
                    if (appState.lkpdLivecamModes) appState.lkpdLivecamModes = {};

                    // MONITORING_VIDEO_TIMER_EXAM_V1: saat menit video habis,
                    // JANGAN pindah jadwal — render ulang dengan jadwal yang
                    // sedang dipantau. Sebelumnya memakai appState.activeExamId
                    // yang tidak pernah diisi di mana pun, sehingga selalu
                    // jatuh ke jadwal PERTAMA (exams[0]); bila jadwal itu
                    // tidak punya kelas tercatat, saringan kelas dilewati dan
                    // SEMUA murid tampil tidak sinkron. Hanya render ulang
                    // bila memang sedang di tab Monitoring dengan jadwal aktif.
                    if (typeof renderAssessmentModule === 'function' && document.getElementById('view-container') && appState.lastAssessmentSubTab === 'monitoring' && appState.activeMonitoringExamId) {
                        renderAssessmentModule(document.getElementById('view-container'), 'monitoring', appState.activeMonitoringExamId);
                    }
                    if (typeof renderGameMonitoringDashboard === 'function') renderGameMonitoringDashboard();
                    if (typeof window.renderLkpdMonitoringSection === 'function' && document.getElementById('lkpd-monitoring-container')) {
                        window.renderLkpdMonitoringSection(document.getElementById('lkpd-monitoring-container'), appState.activeMonitoringLkpdId);
                    }
                    if (window.showToast) {
                        window.showToast(`Waktu video live (${successCount} menit) telah habis. Kamera otomatis dikembalikan ke mode foto absen.`, 'info');
                    }
                }, successCount * 60 * 1000);
            }
        };
    }
};

function getMonitoringStudentPhoto(studentId) {
    const id = String(studentId);
    const student = (appState.students || []).find(st => String(st.id) === id);
    if (!student) return { student: null, photo: '' };
    const attRecord = (appState.attendance || []).slice().reverse().find(a =>
        String(a.studentId || a.student_id) === id ||
        (student.nis && String(a.nis) === String(student.nis))
    );
    const photo = (attRecord && (attRecord.photo || attRecord.imageUrl || attRecord.facePhoto || attRecord.photoUrl || attRecord.image)) ||
        student.photo || student.facePhoto || student.image || student.avatar || '';
    return { student, photo };
}

window.closeAdminStudentPhoto = function() {
    const modal = document.getElementById('admin-photo-focus-modal');
    if (modal) modal.classList.add('pointer-events-none', 'opacity-0');
};

window.openAdminStudentPhoto = function(studentId) {
    const data = getMonitoringStudentPhoto(studentId);
    const student = data.student;
    const photo = data.photo;
    if (!student || !photo) {
        if (window.showToast) window.showToast('Foto siswa belum tersedia.', 'info');
        return;
    }
    let modal = document.getElementById('admin-photo-focus-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'admin-photo-focus-modal';
        modal.className = 'fixed inset-0 bg-slate-950/90 backdrop-blur-md z-[9999] flex items-center justify-center p-4 transition-all opacity-0 pointer-events-none duration-200';
        modal.onclick = event => { if (event.target === modal) window.closeAdminStudentPhoto(); };
        document.body.appendChild(modal);
    }
    const safeSrc = assessmentSafeImageSrc(photo);
    const safeName = assessmentEscapeHtml(student.name || 'Siswa');
    modal.innerHTML = '<div onclick="event.stopPropagation()" class="bg-slate-900 border border-white/10 rounded-3xl w-full max-w-2xl overflow-hidden shadow-2xl">' +
        '<div class="p-4 border-b border-white/10 flex items-center justify-between"><div><h3 class="text-sm font-black text-white">' + safeName + '</h3><p class="text-[10px] text-slate-400 mt-0.5">Foto siswa</p></div>' +
        '<button type="button" onclick="window.closeAdminStudentPhoto()" class="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"><i class="fa-solid fa-xmark"></i></button></div>' +
        '<div class="bg-black min-h-[280px] max-h-[72vh] flex items-center justify-center"><img src="' + safeSrc + '" alt="Foto siswa" class="w-full max-h-[72vh] object-contain"></div></div>';
    modal.classList.remove('pointer-events-none', 'opacity-0');
};

window.closeTeacherStudentPhoto = function() {
    const modal = document.getElementById('teacher-photo-focus-modal');
    if (modal) modal.classList.add('pointer-events-none', 'opacity-0');
};

window.openTeacherStudentPhoto = async function(studentId) {
    if (!isTeacherMonitoringActor()) return;
    const data = getMonitoringStudentPhoto(studentId);
    const student = data.student;
    const photo = data.photo;
    if (!student || !photo) {
        if (window.showToast) window.showToast('Foto siswa belum tersedia. Token tidak dipotong.', 'info');
        return;
    }
    if (window._teacherPhotoTokenInFlight) return;
    window._teacherPhotoTokenInFlight = true;
    try {
        const deducted = await deductTokenForVideo('teacher_photo');
        if (!deducted) return;
        let modal = document.getElementById('teacher-photo-focus-modal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'teacher-photo-focus-modal';
            modal.className = 'fixed inset-0 bg-slate-950/90 backdrop-blur-md z-[9999] flex items-center justify-center p-4 transition-all opacity-0 pointer-events-none duration-200';
            modal.onclick = event => { if (event.target === modal) window.closeTeacherStudentPhoto(); };
            document.body.appendChild(modal);
        }
        const safeSrc = assessmentSafeImageSrc(photo);
        const safeName = assessmentEscapeHtml(student.name || 'Siswa');
        modal.innerHTML = '<div onclick="event.stopPropagation()" class="bg-slate-900 border border-white/10 rounded-3xl w-full max-w-2xl overflow-hidden shadow-2xl">' +
            '<div class="p-4 border-b border-white/10 flex items-center justify-between">' +
            '<div><h3 class="text-sm font-black text-white">' + safeName + '</h3><p class="text-[10px] text-slate-400 mt-0.5">Foto siswa • 1 Token Guru</p></div>' +
            '<button type="button" onclick="window.closeTeacherStudentPhoto()" class="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"><i class="fa-solid fa-xmark"></i></button></div>' +
            '<div class="bg-black min-h-[280px] max-h-[72vh] flex items-center justify-center"><img src="' + safeSrc + '" alt="Foto siswa" class="w-full max-h-[72vh] object-contain"></div></div>';
        modal.classList.remove('pointer-events-none', 'opacity-0');
    } finally {
        window._teacherPhotoTokenInFlight = false;
    }
};

function showTokenDeductionConfirmModal(message, onConfirm) {
    const modal = document.getElementById('modal-container');
    if (!modal) {
        if (onConfirm) onConfirm();
        return;
    }
    if (modal.classList.contains('hidden')) {
        modal.classList.remove('hidden');
    }
    modal.innerHTML = `
        <div class="fixed inset-0 z-[999] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-fade-in">
            <div class="bg-white w-full max-w-sm rounded-3xl shadow-2xl p-6 text-center space-y-4 border border-slate-100">
                <div class="w-12 h-12 bg-amber-100 text-amber-600 rounded-2xl flex items-center justify-center mx-auto text-xl">
                    <i class="fa-solid fa-coins"></i>
                </div>
                <h3 class="font-bold text-slate-800 text-base">Konfirmasi Akses Video Live</h3>
                <p class="text-xs text-slate-500 leading-relaxed">${assessmentEscapeHtml(message)}</p>
                <div class="flex space-x-3 pt-2">
                    <button type="button" onclick="closeModal()" class="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-2xl text-xs transition cursor-pointer">
                        Batal
                    </button>
                    <button type="button" id="confirm-token-deduct-btn" class="flex-1 py-2.5 bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded-2xl text-xs shadow transition cursor-pointer">
                        Ya, Aktifkan
                    </button>
                </div>
            </div>
        </div>
    `;
    const btn = document.getElementById('confirm-token-deduct-btn');
    if (btn) {
        btn.onclick = () => {
            closeModal();
            if (onConfirm) onConfirm();
        };
    }
}

async function toggleLivecamMode(examId) {
    appState.livecamMode = 'gambar';
    appState.livecamModes = {};
    window._globalLivecamStudentIds = [];
    if (window.showToast) window.showToast('Mode grup video dinonaktifkan. Gunakan Spotlight Video Live per siswa.', 'info');
}

async function toggleStudentLivecamMode(examId, studentId) {
    if (canUseAssessmentLivecam() && appState.settings?.adminLivecamEnabled !== false) {
        window.focusStudentLivecam(studentId);
    } else if (window.showToast) {
        window.showToast('Spotlight Video Live sedang dinonaktifkan.', 'info');
    }
}

// MONITORING_FILTER_PAGE_V1: halaman pilih Monitoring jadi filter (Kelas/Jadwal/
// Ruang/cari). Kartu siswa TIDAK diubah — daftar live di bawah filter memakai
// markup kartu yang sama persis seperti live view lama. Tombol Refresh Data
// sengaja tidak ada di halaman ini (daftar sudah update live otomatis).
// MONITORING_CLEANUP_ORPHAN_V1: tombol "Bersihkan Sesi Lama" — memanggil
// POST /api/exams/cleanup-orphan-state. Langkah 1 selalu dry-run (cek dulu);
// bila ada ujian yatim, tampilkan konfirmasi berisi jumlahnya, baru hapus beneran.
async function cleanupMonitoringOrphanSessions(dryRun) {
    const btn = document.getElementById('btn-cleanup-orphan-sessions');
    if (btn) { btn.disabled = true; btn.textContent = dryRun ? 'Memeriksa...' : 'Menghapus...'; }
    try {
        const res = await fetch('/api/exams/cleanup-orphan-state', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ dryRun: dryRun === true })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.success === false) {
            throw new Error(data.message || ('Server menolak (HTTP ' + res.status + ')'));
        }
        if (dryRun === true) {
            if (!data.orphanExamCount) {
                if (typeof window.showToast === 'function') window.showToast('Tidak ada sesi lama — semua sesi milik ujian yang masih ada.', 'success');
                return;
            }
            const ids = (data.orphanExamIds || []).slice(0, 3).join(', ');
            const more = (data.orphanExamIds || []).length > 3 ? ' (+' + ((data.orphanExamIds || []).length - 3) + ' lagi)' : '';
            const msg = 'Ditemukan ' + data.orphanExamCount + ' ujian tanpa jadwal dengan ' + (data.removedTotalKeys || 0) + ' data sesi lama (' + ids + more + '). Hapus permanen?';
            if (typeof window.showConfirmModal === 'function') {
                window.showConfirmModal(msg, () => cleanupMonitoringOrphanSessions(false));
            } else if (window.confirm(msg)) {
                cleanupMonitoringOrphanSessions(false);
            }
            return;
        }
        if (typeof window.showToast === 'function') window.showToast('Sesi lama dibersihkan: ' + (data.removedTotalKeys || 0) + ' data dari ' + (data.orphanExamCount || 0) + ' ujian.', 'success');
        if (typeof renderAssessmentModule === 'function' && document.getElementById('view-container')) {
            renderAssessmentModule(document.getElementById('view-container'), 'monitoring', null);
        }
    } catch (err) {
        if (typeof window.showToast === 'function') window.showToast('Gagal membersihkan sesi lama: ' + (err && err.message ? err.message : err), 'error');
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = 'Bersihkan Sesi Lama'; }
    }
}

function monitoringPickerExamOptionsHTML(exams, classId) {
    const selectedId = String(appState.activeMonitoringExamId || '');
    // MONITORING_FILTER_ACTIVE_ONLY_V1: dropdown Jadwal hanya menampilkan
    // jadwal yang sedang aktif (jendela waktunya sedang buka) — yang belum
    // mulai dan yang sudah lewat tidak tampil.
    let list = (exams || []).filter(ex => ex && ex.recordType !== 'EVENT' && evaluasiExamMatchesClass(ex, classId || '') && getExamScheduleInfo(ex).status === 'open');
    // Pilihan aktif tidak boleh hilang dari dropdown (mis. render ulang otomatis).
    if (selectedId && !list.some(ex => String(ex.id) === selectedId)) {
        const cur = (exams || []).find(ex => ex && String(ex.id) === selectedId);
        if (cur) list = [cur, ...list];
    }
    return '<option value="">-- Pilih Jadwal Ujian --</option>' + list.map(ex =>
        `<option value="${assessmentEscapeAttr(String(ex.id))}" ${String(ex.id) === selectedId ? 'selected' : ''}>${assessmentEscapeHtml(ex.title)} — ${assessmentEscapeHtml(monitoringExamDateLabel(ex))} (Kelas ${assessmentEscapeHtml(monitoringExamClassLabel(ex))})</option>`
    ).join('');
}

function monitoringFilterBarHTML(exams) {
    if (appState.monitoringFilterClassId === undefined) appState.monitoringFilterClassId = '';
    if (appState.monitoringFilterRoomId === undefined) appState.monitoringFilterRoomId = '';
    if (appState.monitoringFilterSearch === undefined) appState.monitoringFilterSearch = '';
    const classId = appState.monitoringFilterClassId || '';
    return `
    <div class="flex flex-wrap items-end gap-3 pt-1">
        <div>
            <label class="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">Kelas</label>
            <select id="monitor-filter-kelas" onchange="onMonitoringFilterChange()" class="px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-700 min-w-[150px]">
                <option value="">Semua Kelas</option>
                ${(appState.classes || []).map(c => `<option value="${assessmentEscapeAttr(String(c.id))}" ${String(classId) === String(c.id) ? 'selected' : ''}>${assessmentEscapeHtml(c.name)}</option>`).join('')}
            </select>
        </div>
        <div>
            <label class="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">Jadwal Ujian</label>
            <select id="monitor-filter-jadwal" onchange="onMonitoringFilterChange()" class="px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-700 min-w-[220px]">
                ${monitoringPickerExamOptionsHTML(exams, classId)}
            </select>
        </div>
        <div>
            <label class="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">Ruang</label>
            <select id="monitor-filter-ruang" onchange="onMonitoringFilterChange()" class="px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-700 min-w-[150px]">
                <option value="">Semua Ruang</option>
                ${(appState.rooms || []).map(r => `<option value="${assessmentEscapeAttr(String(r.id))}" ${String(appState.monitoringFilterRoomId || '') === String(r.id) ? 'selected' : ''}>${assessmentEscapeHtml(r.name)}</option>`).join('')}
            </select>
        </div>
        <div>
            <label class="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">Cari Nama / NIS</label>
            <div class="relative">
                <i class="fa-solid fa-magnifying-glass absolute left-3 top-3 text-slate-400 text-xs"></i>
                <input type="text" id="monitor-search-input" value="${assessmentEscapeAttr(appState.monitoringFilterSearch || '')}" oninput="onMonitoringFilterChange()" placeholder="Cari Nama / NIS..." class="pl-9 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-700 min-w-[180px]">
            </div>
        </div>
        <button type="button" onclick="onMonitoringPickerReset()" class="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-2xl text-xs transition cursor-pointer">Reset Filter</button>
    </div>`;
}


function onMonitoringExamSwitch(examId) {
    if (!examId || String(examId) === String(appState.activeMonitoringExamId)) return;
    appState.activeMonitoringExamId = examId;
    // Reset filter kelas/ruang karena daftar kelas & anggota ruang berbeda per ujian
    appState.monitoringFilterClassId = '';
    appState.monitoringFilterRoomId = '';
    renderAssessmentModule(document.getElementById('view-container'), 'monitoring', examId);
}

function onMonitoringFilterChange() {
    const classIdEl = document.getElementById('monitor-filter-kelas');
    const jadwalEl = document.getElementById('monitor-filter-jadwal');
    const roomIdEl = document.getElementById('monitor-filter-ruang');
    const searchInputEl = document.getElementById('monitor-search-input');

    const classId = classIdEl ? classIdEl.value : (appState.monitoringFilterClassId || '');
    let jadwalId = jadwalEl ? jadwalEl.value : (appState.activeMonitoringExamId || '');
    const roomId = roomIdEl ? roomIdEl.value : (appState.monitoringFilterRoomId || '');
    const searchVal = searchInputEl ? searchInputEl.value : (appState.monitoringFilterSearch || '');

    appState.monitoringFilterClassId = classId;
    appState.monitoringFilterRoomId = roomId;
    appState.monitoringFilterSearch = searchVal;

    // Bila kelas berubah dan jadwal yang sedang aktif tidak lagi cocok dengan
    // kelas itu, kosongkan jadwal (pilihannya tidak ada lagi di dropdown).
    if (jadwalId) {
        const cur = (appState.exams || []).find(e => String(e.id) === String(jadwalId));
        if (cur && !evaluasiExamMatchesClass(cur, classId)) jadwalId = '';
    }
    appState.activeMonitoringExamId = jadwalId || null;

    // Refresh monitoring view
    renderAssessmentModule(document.getElementById('view-container'), 'monitoring', appState.activeMonitoringExamId || null);

    // Restore focus and cursor position if user was searching
    const newSearchInput = document.getElementById('monitor-search-input');
    if (newSearchInput && searchVal) {
        newSearchInput.focus();
        newSearchInput.setSelectionRange(searchVal.length, searchVal.length);
    }
}

function onMonitoringPickerReset() {
    appState.monitoringFilterClassId = '';
    appState.monitoringFilterRoomId = '';
    appState.monitoringFilterSearch = '';
    appState.activeMonitoringExamId = null;
    renderAssessmentModule(document.getElementById('view-container'), 'monitoring', null);
}

// ==========================================
// KARTU PESERTA / NOMOR PESERTA GENERATOR
// ==========================================

function initKartuPesertaConfigIfNeeded() {
    if (!window.kartuPesertaConfig) {
        window.kartuPesertaConfig = {
            kop1: 'YAYASAN PENDIDIKAN ISLAM',
            kop2: 'MADRASAH TSANAWIYAH',
            kop3: 'SABILUL MUTTAQIN',
            alamat: 'Dsn simpang raya Ds Karya Maju Kec. Pengabuan Kab. Tanjung Jabung Barat, Jambi',
            kepalaSekolah: 'M. Zainal Fausi, S.Pd.I',
            tanggalUjian: 'Pengabuan, 04 Desember 2024',
            logoKiri: '',
            logoKanan: '',
            stempel: '',
            ttd: '',
            filterClassId: '',
            filterRoomId: '',
            selectedClassIds: [],
            logoSize: 44,
            stempelSize: 85,
            stempelOffsetLeft: -32,
            stempelOffsetTop: -12,
            ttdSize: 75,
            ttdOffsetLeft: 10,
            ttdOffsetTop: 1,
            paddingTop: 4,
            paddingBottom: 4,
            studentPhotoWidth: 50,
            studentPhotoHeight: 65,
            studentPhotoOffsetLeft: -115,
            studentPhotoOffsetTop: -5,
            showStudentPhoto: true,
            titleText: 'KARTU PESERTA',
            showPassword: true,
            signatureGroupOffsetLeft: 0,
            signatureGroupOffsetTop: 0,
            cardWidth: 380,
            cardHeight: 260,
            printCols: 2,
            printRows: 5,
            printAuto: true
        };
    } else {
        if (!window.kartuPesertaConfig.selectedClassIds) window.kartuPesertaConfig.selectedClassIds = [];
        if (window.kartuPesertaConfig.cardWidth === undefined) window.kartuPesertaConfig.cardWidth = 380;
        if (window.kartuPesertaConfig.cardHeight === undefined) window.kartuPesertaConfig.cardHeight = 260;
        if (window.kartuPesertaConfig.printCols === undefined) window.kartuPesertaConfig.printCols = 2;
        if (window.kartuPesertaConfig.printRows === undefined) window.kartuPesertaConfig.printRows = 5;
        if (window.kartuPesertaConfig.printAuto === undefined) window.kartuPesertaConfig.printAuto = true;
        // PRINT_LAYOUT_PERSIST_V1: layout cetak disimpan terpisah agar bertahan setelah reload.
        try {
            const savedLayout = JSON.parse(localStorage.getItem('madrasah_kartu_print_layout') || 'null');
            if (savedLayout && typeof savedLayout === 'object') {
                if (Number.isFinite(savedLayout.cols)) window.kartuPesertaConfig.printCols = savedLayout.cols;
                if (Number.isFinite(savedLayout.rows)) window.kartuPesertaConfig.printRows = savedLayout.rows;
                if (typeof savedLayout.auto === 'boolean') window.kartuPesertaConfig.printAuto = savedLayout.auto;
            }
        } catch (e) {}
        if (window.kartuPesertaConfig.logoSize === undefined) window.kartuPesertaConfig.logoSize = 44;
        if (window.kartuPesertaConfig.stempelSize === undefined) window.kartuPesertaConfig.stempelSize = 85;
        if (window.kartuPesertaConfig.stempelOffsetLeft === undefined) window.kartuPesertaConfig.stempelOffsetLeft = -32;
        if (window.kartuPesertaConfig.stempelOffsetTop === undefined) window.kartuPesertaConfig.stempelOffsetTop = -12;
        if (window.kartuPesertaConfig.showStempel === undefined) window.kartuPesertaConfig.showStempel = true;
        if (window.kartuPesertaConfig.showTtd === undefined) window.kartuPesertaConfig.showTtd = true;
        if (window.kartuPesertaConfig.ttdSize === undefined) window.kartuPesertaConfig.ttdSize = 75;
        if (window.kartuPesertaConfig.ttdOffsetLeft === undefined) window.kartuPesertaConfig.ttdOffsetLeft = 10;
        if (window.kartuPesertaConfig.ttdOffsetTop === undefined) window.kartuPesertaConfig.ttdOffsetTop = 1;
        if (window.kartuPesertaConfig.paddingTop === undefined) window.kartuPesertaConfig.paddingTop = 4;
        if (window.kartuPesertaConfig.paddingBottom === undefined) window.kartuPesertaConfig.paddingBottom = 4;
        if (window.kartuPesertaConfig.studentPhotoWidth === undefined) window.kartuPesertaConfig.studentPhotoWidth = 50;
        if (window.kartuPesertaConfig.studentPhotoHeight === undefined) window.kartuPesertaConfig.studentPhotoHeight = 65;
        if (window.kartuPesertaConfig.studentPhotoOffsetLeft === undefined) window.kartuPesertaConfig.studentPhotoOffsetLeft = -115;
        if (window.kartuPesertaConfig.studentPhotoOffsetTop === undefined) window.kartuPesertaConfig.studentPhotoOffsetTop = -5;
        if (window.kartuPesertaConfig.showStudentPhoto === undefined) window.kartuPesertaConfig.showStudentPhoto = true;
        if (window.kartuPesertaConfig.titleText === undefined) window.kartuPesertaConfig.titleText = 'KARTU PESERTA';
        if (window.kartuPesertaConfig.showPassword === undefined) window.kartuPesertaConfig.showPassword = true;
        if (window.kartuPesertaConfig.signatureGroupOffsetLeft === undefined) window.kartuPesertaConfig.signatureGroupOffsetLeft = 0;
        if (window.kartuPesertaConfig.signatureGroupOffsetTop === undefined) window.kartuPesertaConfig.signatureGroupOffsetTop = 0;
    }
    if (!window.kartuPesertaActiveTab) {
        window.kartuPesertaActiveTab = 'konten';
    }
}

function getLogoKiri(scale) {
    initKartuPesertaConfigIfNeeded();
    const size = Math.round((window.kartuPesertaConfig.logoSize || 44) * (scale || 1) * 100) / 100;
    if (window.kartuPesertaConfig.logoKiri) {
        return `<img src="${window.kartuPesertaConfig.logoKiri}" style="max-width: 100%; max-height: ${size}px; object-fit: contain;" />`;
    }
    return `
    <svg viewBox="0 0 100 100" style="width: ${size}px; height: ${size}px; display: inline-block;">
        <!-- Green outer shield with golden/white border -->
        <path d="M 15,15 C 35,12 40,5 50,15 C 60,5 65,12 85,15 C 85,50 78,75 50,92 C 22,75 15,50 15,15 Z" fill="#22c55e" stroke="#15803d" stroke-width="1.5" />
        <path d="M 18,18 C 35,15 40,9 50,18 C 60,9 65,15 82,18 C 82,48 75,71 50,87 C 25,71 18,48 18,18 Z" fill="none" stroke="#ffffff" stroke-width="1" />
        <!-- Book/Al-Quran inside -->
        <path d="M 32,55 C 40,50 48,53 50,55 C 52,53 60,50 68,55 L 68,43 C 60,38 52,41 50,43 C 48,41 40,38 32,43 Z" fill="#ffffff" stroke="#15803d" stroke-width="0.5" />
        <line x1="50" y1="43" x2="50" y2="55" stroke="#15803d" stroke-width="1" />
        <!-- Star on top -->
        <path d="M 50,22 L 52,27 L 57,27 L 53,30 L 55,35 L 50,32 L 45,35 L 47,30 L 43,27 L 48,27 Z" fill="#f59e0b" />
        <!-- Wheat/Paddy leaves around circle -->
        <path d="M 28,52 A 22,22 0 0,0 50,74 A 22,22 0 0,0 72,52" fill="none" stroke="#f59e0b" stroke-width="1.5" stroke-dasharray="2,2" />
        <!-- Letters "YPISM" or similar inside -->
        <text x="50" y="66" font-family="sans-serif" font-weight="extrabold" font-size="6.5" fill="#ffffff" text-anchor="middle">YPISM</text>
    </svg>
    `;
}

function getLogoKanan(scale) {
    initKartuPesertaConfigIfNeeded();
    const size = Math.round((window.kartuPesertaConfig.logoSize || 44) * (scale || 1) * 100) / 100;
    if (window.kartuPesertaConfig.logoKanan) {
        return `<img src="${window.kartuPesertaConfig.logoKanan}" style="max-width: 100%; max-height: ${size}px; object-fit: contain;" />`;
    }
    return `
    <svg viewBox="0 0 100 100" style="width: ${size}px; height: ${size}px; display: inline-block;">
        <!-- Pentagon Outer -->
        <polygon points="50,5 92,36 76,86 24,86 8,36" fill="#15803d" stroke="#f59e0b" stroke-width="2" />
        <polygon points="50,9 88,38 73,83 27,83 12,38" fill="none" stroke="#ffffff" stroke-width="1" />
        <!-- Inner circle/emblem -->
        <circle cx="50" cy="50" r="24" fill="#166534" stroke="#f59e0b" stroke-width="1.5" />
        <!-- Star at the top of the circle -->
        <path d="M 50,30 L 52,34 L 56,34 L 53,36 L 54,40 L 50,38 L 46,40 L 47,36 L 44,34 L 48,34 Z" fill="#f59e0b" />
        <!-- Rehal (book stand) with Al-Quran inside -->
        <path d="M 38,58 L 62,58 M 38,58 L 50,50 L 62,58 M 50,50 L 50,58" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round" />
        <path d="M 42,48 C 46,45 49,47 50,48 C 51,47 54,45 58,48" fill="none" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round" />
        <!-- Leaves left and right -->
        <path d="M 32,50 A 18,18 0 0,0 50,68 A 18,18 0 0,0 68,50" fill="none" stroke="#f59e0b" stroke-width="1.2" stroke-dasharray="1.5,1.5" />
        <!-- Text "IKHLAS BERAMAL" at bottom -->
        <rect x="30" y="71" width="40" height="6" rx="1" fill="#f59e0b" />
        <text x="50" y="75.5" font-family="sans-serif" font-weight="bold" font-size="4" fill="#15803d" text-anchor="middle">IKHLAS BERAMAL</text>
    </svg>
    `;
}

function getStempelSvg(schoolName, scale) {
    initKartuPesertaConfigIfNeeded();
    if (window.kartuPesertaConfig.showStempel === false) return '';
    const size = Math.round((window.kartuPesertaConfig.stempelSize || 85) * (scale || 1) * 100) / 100;
    if (window.kartuPesertaConfig.stempel) {
        return `<img src="${window.kartuPesertaConfig.stempel}" style="max-width: 100%; max-height: ${size}px; object-fit: contain;" />`;
    }
    return `
    <svg viewBox="0 0 120 120" style="width: ${size}px; height: ${size}px; opacity: 0.85; display: inline-block;">
        <circle cx="60" cy="60" r="54" fill="none" stroke="#2b3094" stroke-width="2" />
        <circle cx="60" cy="60" r="50" fill="none" stroke="#2b3094" stroke-width="1" />
        <circle cx="60" cy="60" r="32" fill="none" stroke="#2b3094" stroke-width="1.5" />
        
        <!-- Parallel lines in the middle -->
        <line x1="28" y1="46" x2="92" y2="46" stroke="#2b3094" stroke-width="1.5" />
        <line x1="28" y1="74" x2="92" y2="74" stroke="#2b3094" stroke-width="1.5" />
        
        <!-- Text inside middle section -->
        <text x="60" y="57" font-family="sans-serif" font-weight="900" font-size="10" fill="#2b3094" text-anchor="middle" letter-spacing="0.5">MTs</text>
        <text x="60" y="69" font-family="sans-serif" font-weight="800" font-size="5" fill="#2b3094" text-anchor="middle" letter-spacing="0.2">SABILUL MUTTAQIN</text>
        
        <!-- Text inside lower section of inner circle -->
        <text x="60" y="87" font-family="sans-serif" font-weight="bold" font-size="5.5" fill="#2b3094" text-anchor="middle" letter-spacing="0.5">TERDAFTAR</text>
        
        <!-- Text inside upper section of inner circle (Registration/NSM Number) -->
        <text x="60" y="38" font-family="sans-serif" font-weight="bold" font-size="5" fill="#2b3094" text-anchor="middle">121215060027</text>
        
        <!-- Circular texts on the outer rings -->
        <g fill="#2b3094" font-family="sans-serif" font-weight="bold" font-size="7.2" text-anchor="middle">
            <path id="stampTextPathUpper" d="M 15,60 A 45,45 0 0,1 105,60" fill="none" />
            <path id="stampTextPathLower" d="M 105,60 A 45,45 0 0,1 15,60" fill="none" />
            <text><textPath href="#stampTextPathUpper" startOffset="50%">MADRASAH TSANAWIYAH</textPath></text>
            <text><textPath href="#stampTextPathLower" startOffset="50%">* KEC. PENGABUAN *</textPath></text>
        </g>
    </svg>
    `;
}

function getTtdHtml(scale) {
    initKartuPesertaConfigIfNeeded();
    if (window.kartuPesertaConfig.showTtd === false) return '';
    const size = Math.round((window.kartuPesertaConfig.ttdSize || 75) * (scale || 1) * 100) / 100;
    if (window.kartuPesertaConfig.ttd) {
        return `<img src="${window.kartuPesertaConfig.ttd}" style="max-width: 100%; max-height: ${Math.round(size * 0.53)}px; object-fit: contain;" />`;
    }
    return `
    <svg viewBox="0 0 100 50" style="width: ${size}px; height: ${Math.round(size * 0.5)}px; display: inline-block; pointer-events: none; opacity: 0.95;">
        <!-- Clean hand drawn cursive signature path matching 'Jmy' signature in reference image -->
        <path d="M 12,28 C 22,25 35,22 42,24 C 48,26 45,35 42,40 C 38,45 32,45 35,38 C 38,30 48,15 54,20 C 60,25 58,35 62,38 C 66,40 76,30 84,32 M 52,26 L 76,44 M 26,34 C 36,34 46,32 56,32" fill="none" stroke="#1e3a8a" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
    `;
}

function getKartuPesertaHtml(st, className, roomName, isPrintMode) {
    initKartuPesertaConfigIfNeeded();

    const widthVal = window.kartuPesertaConfig.cardWidth || 380;
    const heightVal = window.kartuPesertaConfig.cardHeight || 260;
    // KARTU_SCALE_V1: isi kartu diskalakan proporsional terhadap lebar kartu di
    // mode pratinjau (desain acuan 380px). Di mode cetak k=1 sehingga output
    // cetak tidak berubah sama sekali (jalur cetak sudah menskalakan sendiri
    // lewat transform di cetakKartuUjian).
    const kartuScaleK = isPrintMode ? 1 : (widthVal / 380);
    const S = (n) => Math.round(n * kartuScaleK * 100) / 100;
    const contentHeight = heightVal - Math.round(100 * kartuScaleK);
    
    const logoKiriSrc = getLogoKiri(kartuScaleK);
    const logoKananSrc = getLogoKanan(kartuScaleK);
    const stampSvg = getStempelSvg(window.kartuPesertaConfig.kop3, kartuScaleK);
    const ttdHtml = getTtdHtml(kartuScaleK);
    
    const atts = (appState.attendance || []).filter(a => 
        (String(a.studentId) === String(st.id) || String(a.studentId) === String(st.name)) && 
        a.photo && a.photo.trim() !== ''
    );
    atts.sort((a, b) => {
        const dateA = a.date || '';
        const dateB = b.date || '';
        return dateB.localeCompare(dateA);
    });
    const lastAttPhoto = atts.length > 0 ? atts[0].photo : '';
    const studentPhoto = lastAttPhoto || st.photo || '';
    
    const studentPhotoHtml = studentPhoto 
        ? `<img src="${window.getPhotoHtmlSrc ? window.getPhotoHtmlSrc(studentPhoto) : ''}" style="width: 100%; height: 100%; object-fit: cover;" referrerPolicy="no-referrer" />`
        : `<div style="width: 100%; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; background-color: #fafafa; border: 1px solid #ddd; text-align: center; font-size: ${S(7)}px; line-height: 1.1; font-weight: bold; color: #94a3b8; box-sizing: border-box; padding: 2px;"><div style="font-size: ${S(11)}px; margin-bottom: 2px; color: #cbd5e1;">👤</div>No Foto<br>Absensi</div>`;

    const cardStyle = isPrintMode 
        ? `box-sizing: border-box; border: 1.5px solid #000; width: ${widthVal}px; height: ${heightVal}px; float: left; margin: 5px; padding-top: ${window.kartuPesertaConfig.paddingTop}px; padding-bottom: ${window.kartuPesertaConfig.paddingBottom}px; padding-left: 14px; padding-right: 14px; position: relative; font-family: Arial, sans-serif; page-break-inside: avoid; background-color: #fff; overflow: hidden; display: flex; flex-direction: column; justify-content: space-between;`
        : `box-sizing: border-box; border: 1.5px solid #000; width: ${widthVal}px; height: ${heightVal}px; padding-top: ${window.kartuPesertaConfig.paddingTop}px; padding-bottom: ${window.kartuPesertaConfig.paddingBottom}px; padding-left: 14px; padding-right: 14px; position: relative; font-family: Arial, sans-serif; background-color: #fff; overflow: hidden; display: flex; flex-direction: column; justify-content: space-between; user-select: none;`;

    const cardClass = isPrintMode ? 'card' : 'card preview-card-item shadow-md hover:shadow-lg transition-shadow';

    return `
    <div class="${cardClass}" style="${cardStyle}">
      <!-- KOP -->
      <div style="display: flex; align-items: center; justify-content: space-between; padding-bottom: 2px;">
         <div style="width: 15%; text-align: left; display: flex; align-items: center; justify-content: center;">
            ${!isPrintMode ? `
               <div class="relative group cursor-col-resize select-none" 
                    title="Seret kiri-kanan untuk mengubah ukuran logo" 
                    onmousedown="initCardElementDrag(event, 'logoSize')" 
                    ontouchstart="initCardElementDrag(event, 'logoSize')"
                    style="display: flex; align-items: center; justify-content: center; position: relative;">
                  <div class="absolute -inset-1 border border-dashed border-emerald-400 opacity-0 group-hover:opacity-100 rounded transition-opacity pointer-events-none"></div>
                  <div class="absolute -top-5 bg-emerald-600 text-white text-[7px] font-bold px-1 py-0.5 rounded shadow opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap z-50">↔ Logo: ${window.kartuPesertaConfig.logoSize}px</div>
                  ${logoKiriSrc}
               </div>
            ` : logoKiriSrc}
         </div>
         <div style="width: 70%; text-align: center; line-height: 1.1;">
            <div style="font-size: ${S(8)}pt; font-weight: bold; letter-spacing: 0.1px; font-family: 'Times New Roman', Times, serif; color: #000; text-transform: uppercase; word-break: break-word;">${window.kartuPesertaConfig.kop1}</div>
            <div style="font-size: ${S(9.5)}pt; font-weight: bold; font-family: 'Times New Roman', Times, serif; color: #000; text-transform: uppercase; word-break: break-word;">${window.kartuPesertaConfig.kop2}</div>
            <div style="font-size: ${S(11)}pt; font-weight: bold; color: #065f46; letter-spacing: 0.1px; font-family: 'Times New Roman', Times, serif; text-transform: uppercase; word-break: break-word;">${window.kartuPesertaConfig.kop3}</div>
            <div style="font-size: ${S(5.5)}pt; font-weight: bold; margin-top: 1px; font-family: Arial, sans-serif; color: #000; line-height: 1.1; word-break: break-word;">${window.kartuPesertaConfig.alamat}</div>
         </div>
         <div style="width: 15%; text-align: right; display: flex; align-items: center; justify-content: center;">
            ${!isPrintMode ? `
               <div class="relative group cursor-col-resize select-none" 
                    title="Seret kiri-kanan untuk mengubah ukuran logo" 
                    onmousedown="initCardElementDrag(event, 'logoSize')" 
                    ontouchstart="initCardElementDrag(event, 'logoSize')"
                    style="display: flex; align-items: center; justify-content: center; position: relative;">
                  <div class="absolute -inset-1 border border-dashed border-emerald-400 opacity-0 group-hover:opacity-100 rounded transition-opacity pointer-events-none"></div>
                  <div class="absolute -top-5 bg-emerald-600 text-white text-[7px] font-bold px-1 py-0.5 rounded shadow opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none whitespace-nowrap z-50">↔ Logo: ${window.kartuPesertaConfig.logoSize}px</div>
                  ${logoKananSrc}
               </div>
            ` : logoKananSrc}
         </div>
      </div>
      <div style="width: 100%; height: 4px; background-color: #000; margin-bottom: 5px;"></div>
      
      <!-- TITLE -->
      <div style="text-align: center; font-size: ${S(9)}pt; font-weight: bold; margin-bottom: 5px; letter-spacing: 1px; color: #000; text-transform: uppercase;">${window.kartuPesertaConfig.titleText || 'KARTU PESERTA'}</div>
      
      <!-- CONTENT -->
      <div class="card-content-area" style="display: flex; flex-direction: column; height: ${contentHeight}px; overflow: hidden; position: relative;">
         <!-- Nama Siswa selebar penuh (KARTU_NAMA_FULLWIDTH_V1): baris nama di atas,
              memakai lebar penuh area konten sehingga nama panjang mentok ke tepi
              kartu sebelum melipat. Kelompok foto/TTD/stempel di kolom kanan menempati
              bagian bawah, jadi tidak ada yang tertabrak. Label 19.2% + titik dua 3%
              sejajar dengan kolom tabel di bawah (32% dari 60% = 19.2%, 5% dari 60% = 3%). -->
         <div style="display: flex; font-size: ${S(8)}pt; line-height: 1.35; color: #000; margin-bottom: 3px;">
            <span style="width: 19.2%; flex-shrink: 0; white-space: nowrap; font-weight: bold;">Nama Siswa</span>
            <span style="width: 3%; flex-shrink: 0; text-align: center; font-weight: bold;">:</span>
            <span style="flex: 1; min-width: 0; font-weight: 900; text-transform: uppercase; word-break: break-word;" title="${st.name}">${st.name}</span>
         </div>
         <div style="display: flex; justify-content: space-between; flex: 1; min-height: 0;">
         <!-- Left Details (60%) -->
         <div style="width: 60%; font-size: ${S(8)}pt; line-height: 1.35; display: flex; flex-direction: column; justify-content: start; gap: 3px;">
            <table style="width: 100%; border-collapse: collapse; font-size: ${S(8)}pt; color: #000; table-layout: fixed;">
               <tr>
                  <td style="width: 32%; white-space: nowrap; font-weight: bold; vertical-align: top;">Kelas</td>
                  <td style="width: 5%; text-align: center; font-weight: bold; vertical-align: top;">:</td>
                  <td style="font-weight: 900; vertical-align: top; text-transform: uppercase; word-break: break-word;">${className}</td>
               </tr>
               <tr>
                  <td style="white-space: nowrap; font-weight: bold; vertical-align: top;">User Name</td>
                  <td style="text-align: center; font-weight: bold; vertical-align: top;">:</td>
                  <td style="font-weight: 900; font-family: monospace; font-size: ${S(8.5)}pt; vertical-align: top; word-break: break-all;">${st.username}</td>
               </tr>
               ${(() => {
                  if (window.kartuPesertaConfig.showPassword === false) return '';
                  let displayPassword = st.password || st.passwordDisplay || '';
                  try {
                      const storedCreds = JSON.parse(sessionStorage.getItem('cbt_print_credentials') || '[]');
                      if (Array.isArray(storedCreds)) {
                          const match = storedCreds.find(c => String(c.studentId) === String(st.id));
                          if (match && match.temporaryPassword) {
                              displayPassword = match.temporaryPassword;
                          }
                      }
                  } catch(e) {}
                  if (displayPassword && (displayPassword.startsWith('scrypt$') || displayPassword.startsWith('sha256$'))) {
                      displayPassword = "Sandi Terenkripsi";
                  }
                  return `
                  <tr>
                     <td style="white-space: nowrap; font-weight: bold; vertical-align: top;">Password</td>
                     <td style="text-align: center; font-weight: bold; vertical-align: top;">:</td>
                     <td style="font-weight: 900; font-family: monospace; font-size: ${S(8.5)}pt; vertical-align: top; word-break: break-all;">${displayPassword}</td>
                  </tr>
                  `;
               })()}
               <tr>
                  <td style="white-space: nowrap; font-weight: bold; vertical-align: top;">Ruang</td>
                  <td style="text-align: center; font-weight: bold; vertical-align: top;">:</td>
                  <td style="font-weight: 900; vertical-align: top; text-transform: uppercase; word-break: break-word;">${roomName}</td>
               </tr>
            </table>
         </div>
         
         <!-- Right Signature (40%) -->
         <div class="${!isPrintMode ? 'group relative border border-dashed border-transparent hover:border-amber-400 p-0.5 rounded transition-colors' : ''}"
              style="width: 40%; position: relative; display: flex; flex-direction: column; justify-content: flex-end; align-items: flex-end; padding-bottom: 0px; padding-left: ${S(15)}px; box-sizing: border-box; height: 100%; transform: translate(${S(window.kartuPesertaConfig.signatureGroupOffsetLeft || 0)}px, ${S(window.kartuPesertaConfig.signatureGroupOffsetTop || 0)}px);">
            
            ${!isPrintMode ? `
            <div class="absolute inset-x-0 top-0 h-4.5 cursor-move flex items-center justify-center bg-amber-500/10 hover:bg-amber-500/20 opacity-0 group-hover:opacity-100 transition-opacity z-30 border-b border-dashed border-amber-300"
                 onmousedown="initCardElementDrag(event, \'sigGroup\')"
                 ontouchstart="initCardElementDrag(event, \'sigGroup\')"
                 title="Seret baris ini untuk menggeser seluruh Kelompok TTD">
               <span style="font-size: 6px; font-weight: bold; color: #b45309; text-transform: uppercase; letter-spacing: 0.3px;">↔ Geser Kelompok TTD ↕</span>
            </div>
            ` : ''}

            <!-- Place & Date -->
            <div style="font-size: ${S(8)}pt; line-height: 1.1; text-align: right; color: #000; white-space: nowrap;">${window.kartuPesertaConfig.tanggalUjian}</div>
            <div style="font-size: ${S(8)}pt; font-weight: bold; line-height: 1.1; margin-top: 2px; text-align: right; color: #000; white-space: nowrap;">Kepala Sekolah,</div>
            
            <!-- Overlapping container for TTD, Stamp and Name -->
            <div style="position: relative; width: 100%; height: ${S(70)}px; margin-top: 2px;">
               <!-- Student Photo (Diambil dari absensi terakhir / profil) -->
               ${window.kartuPesertaConfig.showStudentPhoto ? (
                  !isPrintMode ? `
                  <div class="absolute group/photo cursor-move select-none" 
                       title="Seret untuk memindahkan Foto Siswa" 
                       onmousedown="initCardElementDrag(event, \'studentPhoto\')" 
                       ontouchstart="initCardElementDrag(event, \'studentPhoto\')"
                       style="position: absolute; border: 1.5px dashed #10b981; overflow: visible; z-index: 25; background-color: #fff; box-sizing: border-box; 
                               left: ${S(window.kartuPesertaConfig.studentPhotoOffsetLeft)}px; 
                               top: ${S(window.kartuPesertaConfig.studentPhotoOffsetTop)}px; 
                               width: ${S(window.kartuPesertaConfig.studentPhotoWidth)}px; 
                               height: ${S(window.kartuPesertaConfig.studentPhotoHeight)}px;">
                     <!-- Hover tooltip -->
                     <div class="absolute -top-4.5 left-1/2 -translate-x-1/2 bg-emerald-600 text-white text-[6px] font-bold px-1 py-0.2 rounded shadow opacity-0 group-hover/photo:opacity-100 transition-opacity pointer-events-none whitespace-nowrap z-50">↕ Geser Foto</div>
                     
                     <div style="width: 100%; height: 100%; overflow: hidden;">
                        ${studentPhotoHtml}
                     </div>
                     
                     <!-- Mini Corner Resize Handle for Photo Width/Height -->
                     <div class="absolute right-0 bottom-0 w-3 h-3 cursor-se-resize bg-emerald-500 rounded-tl-sm border border-white z-40 flex items-center justify-center opacity-0 group-hover/photo:opacity-100 transition-opacity" 
                          onmousedown="initCardElementDrag(event, \'studentPhotoResize\')" 
                          ontouchstart="initCardElementDrag(event, \'studentPhotoResize\')">
                        <svg class="w-1.5 h-1.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="3">
                           <path stroke-linecap="round" stroke-linejoin="round" d="M19 19H5M19 19V5M19 19L5 5" />
                        </svg>
                     </div>
                  </div>
                  ` : `
                  <div style="position: absolute; border: 1px solid #000; overflow: hidden; z-index: 12; background-color: #fff; box-sizing: border-box; 
                               left: ${S(window.kartuPesertaConfig.studentPhotoOffsetLeft)}px; 
                               top: ${S(window.kartuPesertaConfig.studentPhotoOffsetTop)}px; 
                               width: ${S(window.kartuPesertaConfig.studentPhotoWidth)}px; 
                               height: ${S(window.kartuPesertaConfig.studentPhotoHeight)}px;">
                     ${studentPhotoHtml}
                  </div>
                  `
               ) : ''}

               <!-- Stamp (Stempel) - Shifted left and overlapping everything heavily, placed on top -->
               ${!isPrintMode ? `
               <div class="absolute group/stempel cursor-move select-none" 
                    title="Seret untuk memindahkan Stempel" 
                    onmousedown="initCardElementDrag(event, \'stempel\')" 
                    ontouchstart="initCardElementDrag(event, \'stempel\')"
                    style="position: absolute; left: ${S(window.kartuPesertaConfig.stempelOffsetLeft)}px; top: ${S(window.kartuPesertaConfig.stempelOffsetTop)}px; width: ${S(window.kartuPesertaConfig.stempelSize)}px; height: ${S(window.kartuPesertaConfig.stempelSize)}px; opacity: 0.95; z-index: 20; display: flex; align-items: center; justify-content: center;">
                  <div class="absolute -inset-1 border border-dashed border-emerald-400 opacity-0 group-hover/stempel:opacity-100 rounded-full transition-opacity pointer-events-none"></div>
                  <div class="absolute -top-4.5 left-1/2 -translate-x-1/2 bg-emerald-600 text-white text-[6px] font-bold px-1 py-0.2 rounded shadow opacity-0 group-hover/stempel:opacity-100 transition-opacity pointer-events-none whitespace-nowrap z-50">↕ Geser Stempel</div>
                  ${stampSvg}
                  
                  <!-- Mini corner handle for Stamp resizing -->
                  <div class="absolute right-0 bottom-0 w-3 h-3 cursor-se-resize bg-emerald-500 rounded-full border border-white z-40 flex items-center justify-center opacity-0 group-hover/stempel:opacity-100 transition-opacity" 
                       onmousedown="initCardElementDrag(event, \'stempelResize\')" 
                       ontouchstart="initCardElementDrag(event, \'stempelResize\')">
                     <svg class="w-1.5 h-1.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="3">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M19 19H5M19 19V5M19 19L5 5" />
                     </svg>
                  </div>
               </div>
               ` : `
               <div style="position: absolute; left: ${S(window.kartuPesertaConfig.stempelOffsetLeft)}px; top: ${S(window.kartuPesertaConfig.stempelOffsetTop)}px; width: ${S(window.kartuPesertaConfig.stempelSize)}px; height: ${S(window.kartuPesertaConfig.stempelSize)}px; opacity: 0.9; pointer-events: none; z-index: 20; display: flex; align-items: center; justify-content: center;">
                  ${stampSvg}
               </div>
               `}

               <!-- TTD (Signature) - Positioned centrally, overlapping -->
               ${!isPrintMode ? `
               <div class="absolute group/ttd cursor-move select-none" 
                    title="Seret untuk memindahkan Tanda Tangan" 
                    onmousedown="initCardElementDrag(event, \'ttd\')" 
                    ontouchstart="initCardElementDrag(event, \'ttd\')"
                    style="position: absolute; left: ${S(window.kartuPesertaConfig.ttdOffsetLeft)}px; top: ${S(window.kartuPesertaConfig.ttdOffsetTop)}px; width: ${S(window.kartuPesertaConfig.ttdSize)}px; height: ${S(Math.round(window.kartuPesertaConfig.ttdSize * 0.5))}px; z-index: 10; display: flex; align-items: center; justify-content: center;">
                  <div class="absolute -inset-1 border border-dashed border-emerald-400 opacity-0 group-hover/ttd:opacity-100 rounded transition-opacity pointer-events-none"></div>
                  <div class="absolute -top-4.5 left-1/2 -translate-x-1/2 bg-emerald-600 text-white text-[6px] font-bold px-1 py-0.2 rounded shadow opacity-0 group-hover/ttd:opacity-100 transition-opacity pointer-events-none whitespace-nowrap z-50">↕ Geser TTD</div>
                  ${ttdHtml}
                  
                  <!-- Mini corner handle for TTD resizing -->
                  <div class="absolute right-0 bottom-0 w-3 h-3 cursor-se-resize bg-emerald-500 rounded-full border border-white z-40 flex items-center justify-center opacity-0 group-hover/ttd:opacity-100 transition-opacity" 
                       onmousedown="initCardElementDrag(event, \'ttdResize\')" 
                       ontouchstart="initCardElementDrag(event, \'ttdResize\')">
                     <svg class="w-1.5 h-1.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="3">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M19 19H5M19 19V5M19 19L5 5" />
                     </svg>
                  </div>
               </div>
               ` : `
               <div style="position: absolute; left: ${S(window.kartuPesertaConfig.ttdOffsetLeft)}px; top: ${S(window.kartuPesertaConfig.ttdOffsetTop)}px; width: ${S(window.kartuPesertaConfig.ttdSize)}px; height: ${S(Math.round(window.kartuPesertaConfig.ttdSize * 0.5))}px; z-index: 10; display: flex; align-items: center; justify-content: center;">
                  ${ttdHtml}
               </div>
               `}

               <!-- Principal Name - Positioned at the bottom, overlapping signature and stamp, NO underline -->
               <div style="position: absolute; left: auto; right: 0; bottom: 0px; font-size: ${S(9.5)}pt; font-weight: bold; white-space: nowrap; z-index: 15; text-align: right; color: #000;">
                  ${window.kartuPesertaConfig.kepalaSekolah}
               </div>
            </div>
         </div>
         </div>
      </div>
      ${!isPrintMode ? `
      <!-- Dynamic Resize Drag Handles -->
      <!-- Right Edge Resize Handle -->
      <div class="absolute right-0 top-0 w-1.5 h-full cursor-col-resize hover:bg-emerald-500/30 active:bg-emerald-500/50 z-30 transition-colors" onmousedown="initCardResize(event, 'width')" ontouchstart="initCardResize(event, 'width')"></div>
      <!-- Bottom Edge Resize Handle -->
      <div class="absolute left-0 bottom-0 w-full h-1.5 cursor-row-resize hover:bg-emerald-500/30 active:bg-emerald-500/50 z-30 transition-colors" onmousedown="initCardResize(event, 'height')" ontouchstart="initCardResize(event, 'height')"></div>
      <!-- Both Edge (Bottom-Right) Resize Handle -->
      <div class="absolute right-0 bottom-0 w-4.5 h-4.5 cursor-se-resize flex items-end justify-end p-0.5 z-40 bg-emerald-50 hover:bg-emerald-100 border-l border-t border-emerald-200 rounded-tl-lg" onmousedown="initCardResize(event, 'both')" ontouchstart="initCardResize(event, 'both')">
          <svg class="w-2.5 h-2.5 text-emerald-600 opacity-60 hover:opacity-100" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="3">
              <path stroke-linecap="round" stroke-linejoin="round" d="M19 19H5M19 19V5M19 19L5 5" />
          </svg>
      </div>
      ` : ''}
    </div>
    `;
}

// KARTU_SCALE_V1: tambal pratinjau kartu secara langsung tanpa re-render penuh.
// Dipakai slider "Atur Ukuran" (oninput) dan drag elemen kartu — supaya slider
// tidak hancur di tengah drag (updateKartuConfig membangun ulang seluruh modul,
// termasuk slider yang sedang dipegang, sehingga drag mati di tick pertama) dan
// pratinjau tetap benar di semua lebar kartu.
function patchKartuPreviewLive() {
    initKartuPesertaConfigIfNeeded();
    const cfg = window.kartuPesertaConfig;
    const W = cfg.cardWidth || 380;
    const H = cfg.cardHeight || 260;
    const k = W / 380;
    const S = (n) => Math.round(n * k * 100) / 100;
    document.querySelectorAll('.preview-card-item').forEach(card => {
        card.style.width = W + 'px';
        card.style.height = H + 'px';
        card.style.paddingTop = (cfg.paddingTop ?? 4) + 'px';
        card.style.paddingBottom = (cfg.paddingBottom ?? 4) + 'px';
        const contentArea = card.querySelector('.card-content-area');
        if (contentArea) contentArea.style.height = (H - Math.round(100 * k)) + 'px';
        card.querySelectorAll('[title="Seret kiri-kanan untuk mengubah ukuran logo"]').forEach(logo => {
            const img = logo.querySelector('img, svg');
            if (img) {
                img.style.maxHeight = S(cfg.logoSize || 44) + 'px';
                img.style.width = S(cfg.logoSize || 44) + 'px';
                img.style.height = S(cfg.logoSize || 44) + 'px';
            }
            const textBadge = logo.querySelector('.absolute.-top-5');
            if (textBadge) textBadge.innerText = `↔ Logo: ${cfg.logoSize || 44}px`;
        });
        const stempelEl = card.querySelector('[title="Seret untuk memindahkan Stempel"]');
        if (stempelEl) {
            stempelEl.style.left = S(cfg.stempelOffsetLeft || 0) + 'px';
            stempelEl.style.top = S(cfg.stempelOffsetTop || 0) + 'px';
            stempelEl.style.width = S(cfg.stempelSize || 85) + 'px';
            stempelEl.style.height = S(cfg.stempelSize || 85) + 'px';
            const img = stempelEl.querySelector('img, svg');
            if (img) {
                img.style.maxHeight = S(cfg.stempelSize || 85) + 'px';
                img.style.width = S(cfg.stempelSize || 85) + 'px';
                img.style.height = S(cfg.stempelSize || 85) + 'px';
            }
        }
        const ttdEl = card.querySelector('[title="Seret untuk memindahkan Tanda Tangan"]');
        if (ttdEl) {
            ttdEl.style.left = S(cfg.ttdOffsetLeft || 0) + 'px';
            ttdEl.style.top = S(cfg.ttdOffsetTop || 0) + 'px';
            ttdEl.style.width = S(cfg.ttdSize || 75) + 'px';
            ttdEl.style.height = S(Math.round((cfg.ttdSize || 75) * 0.5)) + 'px';
            const img = ttdEl.querySelector('img, svg');
            if (img) {
                img.style.maxHeight = S(Math.round((cfg.ttdSize || 75) * 0.53)) + 'px';
                img.style.width = S(cfg.ttdSize || 75) + 'px';
                img.style.height = S(Math.round((cfg.ttdSize || 75) * 0.5)) + 'px';
            }
        }
        const photoEl = card.querySelector('[title="Seret untuk memindahkan Foto Siswa"]');
        if (photoEl) {
            photoEl.style.left = S(cfg.studentPhotoOffsetLeft || 0) + 'px';
            photoEl.style.top = S(cfg.studentPhotoOffsetTop || 0) + 'px';
            photoEl.style.width = S(cfg.studentPhotoWidth || 50) + 'px';
            photoEl.style.height = S(cfg.studentPhotoHeight || 65) + 'px';
        }
        const sigGroupEl = card.querySelector('[title="Seret baris ini untuk menggeser seluruh Kelompok TTD"]');
        if (sigGroupEl && sigGroupEl.parentNode) {
            sigGroupEl.parentNode.style.transform = `translate(${S(cfg.signatureGroupOffsetLeft || 0)}px, ${S(cfg.signatureGroupOffsetTop || 0)}px)`;
        }
    });
}

window.kartuSizeSliderInput = function(key, val) {
    initKartuPesertaConfigIfNeeded();
    window.kartuPesertaConfig[key] = val;
    const slider = document.getElementById('cfg-' + key);
    if (slider) {
        const container = slider.parentNode;
        if (container) {
            const labelSpan = container.querySelector('.text-emerald-600');
            if (labelSpan) labelSpan.innerText = val + 'px';
        }
    }
    patchKartuPreviewLive();
};

function updateKartuConfig(key, val) {
    initKartuPesertaConfigIfNeeded();
    window.kartuPesertaConfig[key] = val;
    if (key === 'printCols' || key === 'printRows' || key === 'printAuto') {
        try {
            localStorage.setItem('madrasah_kartu_print_layout', JSON.stringify({
                cols: parseInt(window.kartuPesertaConfig.printCols, 10) || 2,
                rows: parseInt(window.kartuPesertaConfig.printRows, 10) || 5,
                auto: window.kartuPesertaConfig.printAuto !== false
            }));
        } catch (e) {}
    }
    
    const viewContainer = document.getElementById('view-container');
    const scrollTop = viewContainer ? viewContainer.scrollTop : 0;
    
    const activeEl = document.activeElement;
    let activeId = null;
    let selectionStart = null;
    let selectionEnd = null;
    
    if (activeEl) {
        activeId = activeEl.id || null;
        if (activeId) {
            try {
                selectionStart = activeEl.selectionStart;
                selectionEnd = activeEl.selectionEnd;
            } catch (e) {}
        }
    }
    
    renderAssessmentModule(viewContainer, 'kartu_peserta');
    
    if (viewContainer) {
        viewContainer.scrollTop = scrollTop;
    }
    
    if (activeId) {
        const restoredEl = document.getElementById(activeId);
        if (restoredEl) {
            restoredEl.focus();
            if (selectionStart !== null && selectionEnd !== null) {
                try {
                    restoredEl.setSelectionRange(selectionStart, selectionEnd);
                } catch (e) {}
            }
        }
    }
}

window.initCardResize = function(e, direction) {
    e.preventDefault();
    e.stopPropagation();
    
    const startX = e.clientX || (e.touches && e.touches[0] ? e.touches[0].clientX : 0);
    const startY = e.clientY || (e.touches && e.touches[0] ? e.touches[0].clientY : 0);
    
    initKartuPesertaConfigIfNeeded();
    const startWidth = window.kartuPesertaConfig.cardWidth || 380;
    const startHeight = window.kartuPesertaConfig.cardHeight || 260;
    
    // Create an overlay so dragging over iframe or other components stays responsive
    const overlay = document.createElement('div');
    overlay.style.position = 'fixed';
    overlay.style.top = '0';
    overlay.style.left = '0';
    overlay.style.width = '100vw';
    overlay.style.height = '100vh';
    overlay.style.zIndex = '99999';
    overlay.style.cursor = direction === 'width' ? 'col-resize' : (direction === 'height' ? 'row-resize' : 'se-resize');
    document.body.appendChild(overlay);
    
    function onMove(moveEvent) {
        // Prevent default touch scroll when dragging
        if (moveEvent.cancelable) {
            moveEvent.preventDefault();
        }
        const currentX = moveEvent.clientX || (moveEvent.touches && moveEvent.touches[0] ? moveEvent.touches[0].clientX : 0);
        const currentY = moveEvent.clientY || (moveEvent.touches && moveEvent.touches[0] ? moveEvent.touches[0].clientY : 0);
        
        const deltaX = currentX - startX;
        const deltaY = currentY - startY;
        
        if (direction === 'width' || direction === 'both') {
            const newWidth = Math.max(280, Math.min(600, startWidth + deltaX));
            window.kartuPesertaConfig.cardWidth = newWidth;
        }
        if (direction === 'height' || direction === 'both') {
            const newHeight = Math.max(180, Math.min(450, startHeight + deltaY));
            window.kartuPesertaConfig.cardHeight = newHeight;
        }
        
        // Instant visual feedback for ALL preview cards (tanpa re-render)
        patchKartuPreviewLive();
        
        // Dynamically update the display texts in settings panel if currently open
        const widthDisplay = document.getElementById('cfg-cardWidth-val');
        if (widthDisplay) widthDisplay.innerText = (window.kartuPesertaConfig.cardWidth || 380) + 'px';
        const heightDisplay = document.getElementById('cfg-cardHeight-val');
        if (heightDisplay) heightDisplay.innerText = (window.kartuPesertaConfig.cardHeight || 260) + 'px';
        
        const widthSlider = document.getElementById('cfg-cardWidth');
        if (widthSlider) widthSlider.value = window.kartuPesertaConfig.cardWidth || 380;
        const heightSlider = document.getElementById('cfg-cardHeight');
        if (heightSlider) heightSlider.value = window.kartuPesertaConfig.cardHeight || 260;
    }
    
    function onEnd() {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onEnd);
        document.removeEventListener('touchmove', onMove);
        document.removeEventListener('touchend', onEnd);
        if (overlay.parentNode) {
            overlay.parentNode.removeChild(overlay);
        }
        updateKartuConfig('cardWidth', window.kartuPesertaConfig.cardWidth || 380);
    }
    
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onEnd);
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('touchend', onEnd);
};

window.initCardElementDrag = function(e, type) {
    e.preventDefault();
    e.stopPropagation();
    
    const startX = e.clientX || (e.touches && e.touches[0] ? e.touches[0].clientX : 0);
    const startY = e.clientY || (e.touches && e.touches[0] ? e.touches[0].clientY : 0);
    
    initKartuPesertaConfigIfNeeded();
    
    // Store original values
    const startStempelLeft = window.kartuPesertaConfig.stempelOffsetLeft || 0;
    const startStempelTop = window.kartuPesertaConfig.stempelOffsetTop || 0;
    const startStempelSize = window.kartuPesertaConfig.stempelSize || 85;
    
    const startTtdLeft = window.kartuPesertaConfig.ttdOffsetLeft || 0;
    const startTtdTop = window.kartuPesertaConfig.ttdOffsetTop || 0;
    const startTtdSize = window.kartuPesertaConfig.ttdSize || 75;
    
    const startPhotoLeft = window.kartuPesertaConfig.studentPhotoOffsetLeft || 0;
    const startPhotoTop = window.kartuPesertaConfig.studentPhotoOffsetTop || 0;
    const startPhotoWidth = window.kartuPesertaConfig.studentPhotoWidth || 50;
    const startPhotoHeight = window.kartuPesertaConfig.studentPhotoHeight || 65;
    
    const startSigGroupLeft = window.kartuPesertaConfig.signatureGroupOffsetLeft || 0;
    const startSigGroupTop = window.kartuPesertaConfig.signatureGroupOffsetTop || 0;
    
    const startLogoSize = window.kartuPesertaConfig.logoSize || 44;
    
    // Create drag overlay
    const overlay = document.createElement('div');
    overlay.style.position = 'fixed';
    overlay.style.top = '0';
    overlay.style.left = '0';
    overlay.style.width = '100vw';
    overlay.style.height = '100vh';
    overlay.style.zIndex = '99999';
    overlay.style.cursor = type.includes('Resize') || type === 'logoSize' ? 'se-resize' : 'move';
    document.body.appendChild(overlay);
    
    function onMove(moveEvent) {
        if (moveEvent.cancelable) {
            moveEvent.preventDefault();
        }
        const currentX = moveEvent.clientX || (moveEvent.touches && moveEvent.touches[0] ? moveEvent.touches[0].clientX : 0);
        const currentY = moveEvent.clientY || (moveEvent.touches && moveEvent.touches[0] ? moveEvent.touches[0].clientY : 0);
        
        const deltaX = currentX - startX;
        const deltaY = currentY - startY;
        
        if (type === 'stempel') {
            window.kartuPesertaConfig.stempelOffsetLeft = Math.max(-150, Math.min(150, startStempelLeft + deltaX));
            window.kartuPesertaConfig.stempelOffsetTop = Math.max(-150, Math.min(150, startStempelTop + deltaY));
        } else if (type === 'stempelResize') {
            window.kartuPesertaConfig.stempelSize = Math.max(40, Math.min(160, startStempelSize + deltaX));
        } else if (type === 'ttd') {
            window.kartuPesertaConfig.ttdOffsetLeft = Math.max(-150, Math.min(150, startTtdLeft + deltaX));
            window.kartuPesertaConfig.ttdOffsetTop = Math.max(-150, Math.min(150, startTtdTop + deltaY));
        } else if (type === 'ttdResize') {
            window.kartuPesertaConfig.ttdSize = Math.max(30, Math.min(150, startTtdSize + deltaX));
        } else if (type === 'studentPhoto') {
            window.kartuPesertaConfig.studentPhotoOffsetLeft = Math.max(-250, Math.min(150, startPhotoLeft + deltaX));
            window.kartuPesertaConfig.studentPhotoOffsetTop = Math.max(-150, Math.min(150, startPhotoTop + deltaY));
        } else if (type === 'studentPhotoResize') {
            window.kartuPesertaConfig.studentPhotoWidth = Math.max(20, Math.min(150, startPhotoWidth + deltaX));
            window.kartuPesertaConfig.studentPhotoHeight = Math.max(30, Math.min(180, startPhotoHeight + deltaY));
        } else if (type === 'sigGroup') {
            window.kartuPesertaConfig.signatureGroupOffsetLeft = Math.max(-100, Math.min(100, startSigGroupLeft + deltaX));
            window.kartuPesertaConfig.signatureGroupOffsetTop = Math.max(-100, Math.min(100, startSigGroupTop + deltaY));
        } else if (type === 'logoSize') {
            window.kartuPesertaConfig.logoSize = Math.max(25, Math.min(100, startLogoSize + deltaX));
        }
        
        // Instant visual feedback for ALL preview cards (tanpa re-render)
        patchKartuPreviewLive();

        
        // Dynamically update corresponding slider and text inside sidebar settings panel if open
        if (type === 'stempel' || type === 'stempelResize') {
            updateSliderDisplay('cfg-stempelOffsetLeft', window.kartuPesertaConfig.stempelOffsetLeft);
            updateSliderDisplay('cfg-stempelOffsetTop', window.kartuPesertaConfig.stempelOffsetTop);
            updateSliderDisplay('cfg-stempelSize', window.kartuPesertaConfig.stempelSize);
        } else if (type === 'ttd' || type === 'ttdResize') {
            updateSliderDisplay('cfg-ttdOffsetLeft', window.kartuPesertaConfig.ttdOffsetLeft);
            updateSliderDisplay('cfg-ttdOffsetTop', window.kartuPesertaConfig.ttdOffsetTop);
            updateSliderDisplay('cfg-ttdSize', window.kartuPesertaConfig.ttdSize);
        } else if (type === 'studentPhoto' || type === 'studentPhotoResize') {
            updateSliderDisplay('cfg-studentPhotoOffsetLeft', window.kartuPesertaConfig.studentPhotoOffsetLeft);
            updateSliderDisplay('cfg-studentPhotoOffsetTop', window.kartuPesertaConfig.studentPhotoOffsetTop);
            updateSliderDisplay('cfg-studentPhotoWidth', window.kartuPesertaConfig.studentPhotoWidth);
            updateSliderDisplay('cfg-studentPhotoHeight', window.kartuPesertaConfig.studentPhotoHeight);
        } else if (type === 'sigGroup') {
            updateSliderDisplay('cfg-signatureGroupOffsetLeft', window.kartuPesertaConfig.signatureGroupOffsetLeft);
            updateSliderDisplay('cfg-signatureGroupOffsetTop', window.kartuPesertaConfig.signatureGroupOffsetTop);
        } else if (type === 'logoSize') {
            updateSliderDisplay('cfg-logoSize', window.kartuPesertaConfig.logoSize);
        }
    }
    
    function updateSliderDisplay(id, value) {
        const slider = document.getElementById(id);
        if (slider) {
            slider.value = value;
            const container = slider.parentNode;
            if (container) {
                const labelSpan = container.querySelector('.text-emerald-600');
                if (labelSpan) {
                    labelSpan.innerText = value + 'px';
                }
            }
        }
    }
    
    function onEnd() {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onEnd);
        document.removeEventListener('touchmove', onMove);
        document.removeEventListener('touchend', onEnd);
        if (overlay.parentNode) {
            overlay.parentNode.removeChild(overlay);
        }
        
        // Persist all updated values to storage/db
        if (type === 'stempel') {
            updateKartuConfig('stempelOffsetLeft', window.kartuPesertaConfig.stempelOffsetLeft);
            updateKartuConfig('stempelOffsetTop', window.kartuPesertaConfig.stempelOffsetTop);
        } else if (type === 'stempelResize') {
            updateKartuConfig('stempelSize', window.kartuPesertaConfig.stempelSize);
        } else if (type === 'ttd') {
            updateKartuConfig('ttdOffsetLeft', window.kartuPesertaConfig.ttdOffsetLeft);
            updateKartuConfig('ttdOffsetTop', window.kartuPesertaConfig.ttdOffsetTop);
        } else if (type === 'ttdResize') {
            updateKartuConfig('ttdSize', window.kartuPesertaConfig.ttdSize);
        } else if (type === 'studentPhoto') {
            updateKartuConfig('studentPhotoOffsetLeft', window.kartuPesertaConfig.studentPhotoOffsetLeft);
            updateKartuConfig('studentPhotoOffsetTop', window.kartuPesertaConfig.studentPhotoOffsetTop);
        } else if (type === 'studentPhotoResize') {
            updateKartuConfig('studentPhotoWidth', window.kartuPesertaConfig.studentPhotoWidth);
            updateKartuConfig('studentPhotoHeight', window.kartuPesertaConfig.studentPhotoHeight);
        } else if (type === 'sigGroup') {
            updateKartuConfig('signatureGroupOffsetLeft', window.kartuPesertaConfig.signatureGroupOffsetLeft);
            updateKartuConfig('signatureGroupOffsetTop', window.kartuPesertaConfig.signatureGroupOffsetTop);
        } else if (type === 'logoSize') {
            updateKartuConfig('logoSize', window.kartuPesertaConfig.logoSize);
        }
    }
    
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onEnd);
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('touchend', onEnd);
};

function addClassToPrint(classId) {
    if (!classId) return;
    initKartuPesertaConfigIfNeeded();
    if (!window.kartuPesertaConfig.selectedClassIds) {
        window.kartuPesertaConfig.selectedClassIds = [];
    }
    if (!window.kartuPesertaConfig.selectedClassIds.includes(String(classId))) {
        window.kartuPesertaConfig.selectedClassIds.push(String(classId));
    }
    renderAssessmentModule(document.getElementById('view-container'), 'kartu_peserta');
}

function removeClassFromPrint(classId) {
    initKartuPesertaConfigIfNeeded();
    if (window.kartuPesertaConfig.selectedClassIds) {
        window.kartuPesertaConfig.selectedClassIds = window.kartuPesertaConfig.selectedClassIds.filter(id => id !== String(classId));
    }
    renderAssessmentModule(document.getElementById('view-container'), 'kartu_peserta');
}

function handleKartuImageUpload(event, key) {
    initKartuPesertaConfigIfNeeded();
    const file = event.target.files[0];
    if (file) {
        const reader = new FileReader();
        reader.onload = function(e) {
            window.kartuPesertaConfig[key] = e.target.result;
            renderAssessmentModule(document.getElementById('view-container'), 'kartu_peserta');
        };
        reader.readAsDataURL(file);
    }
}

function cetakKartuUjian() {
    initKartuPesertaConfigIfNeeded();
    
    const students = appState.students || [];
    const rooms = appState.rooms || [];
    const classes = appState.classes || [];
    
    let filtered = [...students];
    if (window.kartuPesertaConfig.selectedClassIds && window.kartuPesertaConfig.selectedClassIds.length > 0) {
        filtered = filtered.filter(s => window.kartuPesertaConfig.selectedClassIds.includes(String(s.classId || s.class_id)));
    } else if (window.kartuPesertaConfig.filterClassId) {
        filtered = filtered.filter(s => String(s.classId || s.class_id) === String(window.kartuPesertaConfig.filterClassId));
    }
    if (window.kartuPesertaConfig.filterRoomId) {
        const selectedRoom = rooms.find(r => String(r.id) === String(window.kartuPesertaConfig.filterRoomId));
        if (selectedRoom) {
            filtered = filtered.filter(s => (selectedRoom.members || []).some(mId => String(mId) === String(s.id)));
        }
    }
    
    if (filtered.length === 0) {
        alert('Tidak ada siswa yang terpilih untuk dicetak.');
        return;
    }
    
    const printWin = window.open('', '_blank');
    if (!printWin) {
        alert('Gagal membuka jendela cetak. Pastikan pop-up diblokir dinonaktifkan.');
        return;
    }
    
    const logoKiriSrc = getLogoKiri();
    const logoKananSrc = getLogoKanan();
    const stampSvg = getStempelSvg(window.kartuPesertaConfig.kop3);
    const ttdHtml = getTtdHtml();
    
    // PRINT_GRID_V1: layout cetak custom (kolom x baris). Auto = 2x4.
    // PRINT_FIT_V1: skala Auto dulu dipaksa 1 ("ukuran kartu apa adanya") — padahal
    // 2 kolom x 390px = 786px melebihi lebar halaman 733px dan 5 baris x 270px =
    // 1374px melebihi tinggi halaman 1032px; grid yang meluber itu terpotong oleh
    // overflow:hidden di .print-page (kiri-kanan karena grid di tengah, bawah karena
    // baris ke-4/5 tidak muat). Kini skala Auto juga dibatasi rasio muat halaman
    // (tetap 1 bila kartunya memang muat), jadi grid selalu utuh dalam satu halaman.
    let cols = Math.max(1, Math.min(10, parseInt(window.kartuPesertaConfig.printCols, 10) || 2));
    let rows = Math.max(1, Math.min(20, parseInt(window.kartuPesertaConfig.printRows, 10) || 5));
    const autoMode = window.kartuPesertaConfig.printAuto !== false;
    if (autoMode) { cols = 2; rows = 4; }
    
    // PRINT_UNIFORM_SCALE_V1: skala dihitung SEKALI dari grid penuh (cols x rows),
    // bukan per halaman dari baris yang terpakai — dulu halaman terakhir yang
    // kartunya sedikit diskalakan lebih besar (1 kartu -> 0,932) daripada halaman
    // penuh (0,747), jadi ukuran kartu beda-beda antar halaman. Kini semua halaman
    // satu ukuran kartu dan satu margin. Auto 2x4 dipilih karena 4 baris adalah
    // jumlah terbanyak yang masih muat dengan skala selebar halaman (0,932,
    // dibatasi lebar) — seukuran kartu di halaman terakhir 2x5 dulu; 5 baris
    // memaksa skala turun ke 0,747.
    const cardW = window.kartuPesertaConfig.cardWidth || 380;
    const cardH = window.kartuPesertaConfig.cardHeight || 260;
    const cardBoxW = cardW + 10; // termasuk margin 5px kiri/kanan
    const cardBoxH = cardH + 10;
    const gap = 6;
    // PRINT_MARGIN_V1: margin halaman dirapatkan 8mm -> 5mm (area cetak 200x287mm)
    // supaya kartu lebih besar dan memenuhi halaman; 5mm masih aman untuk printer
    // (0mm berisiko terpotong perangkat keras printer).
    const pageWpx = Math.round(200 / 25.4 * 96);
    const pageHpx = Math.round(287 / 25.4 * 96);
    const perPage = cols * rows;
    const autoMode2 = window.kartuPesertaConfig.printAuto !== false;
    const baseScale = autoMode2 ? 1 : 1.6;
    const cellW = (pageWpx - (cols - 1) * gap) / cols;
    const cellH = (pageHpx - (rows - 1) * gap) / rows;
    const scale = autoMode2 ? Math.min(1, cellW / cardBoxW, cellH / cardBoxH) : Math.min(cellW / cardBoxW, cellH / cardBoxH, baseScale);
    const pages = [];
    for (let p0 = 0; p0 < filtered.length; p0 += perPage) {
        const chunk = filtered.slice(p0, p0 + perPage);
        let cells = '';
        chunk.forEach((st) => {
            const cls = classes.find(c => String(c.id) === String(st.classId || st.class_id));
            const className = cls ? cls.name : '-';
            const room = (rooms || []).find(r => (r.members || []).some(mId => String(mId) === String(st.id)));
            const roomName = room ? room.name : '-';
            cells += `<div style="width: ${Math.floor(cardBoxW * scale)}px; height: ${Math.floor(cardBoxH * scale)}px; position: relative; overflow: hidden;">`
                   + `<div style="transform: scale(${scale}); transform-origin: top left; width: ${cardBoxW}px; height: ${cardBoxH}px;">`
                   + getKartuPesertaHtml(st, className, roomName, true)
                   + `</div></div>`;
        });
        pages.push(
            `<div class="print-page" style="width: ${pageWpx}px; height: ${pageHpx}px; overflow: hidden;">`
          + `<div style="display: grid; grid-template-columns: repeat(${cols}, ${Math.floor(cardBoxW * scale)}px); gap: ${gap}px; justify-content: center; align-content: start;">${cells}</div>`
          + `</div>`
        );
    }
    const pagesHtml = pages.join('\n');
    
    printWin.document.write(`
    <html>
    <head>
        <title>Cetak Kartu Ujian</title>
        <style>
            @page {
                size: A4;
                margin: 5mm 5mm 5mm 5mm;
            }
            body {
                margin: 0;
                padding: 0;
                font-family: Arial, sans-serif;
                background-color: #fff;
            }
            .print-container {
                width: 100%;
                max-width: 200mm;
                margin: 0 auto;
                box-sizing: border-box;
            }
            /* PRINT_SCALE_V1: kartu diskalakan per halaman agar mengisi penuh A4 */
            .print-page { page-break-after: always; break-after: page; }
            .print-page:last-child { page-break-after: auto; break-after: auto; }
            @media print {
                .print-page { overflow: hidden; }
            }
            @media print {
                body {
                    -webkit-print-color-adjust: exact;
                }
                .card {
                    border: 1.5px solid #000 !important;
                }
            }
        </style>
    </head>
    <body>
        <div class="print-container">
            ${pagesHtml}
        </div>
        <script>
            window.onload = function() {
                setTimeout(function() {
                    window.print();
                    window.onafterprint = function() {
                        window.close();
                    };
                }, 600);
            };
        </script>
    </body>
    </html>
    `);
    
    printWin.document.close();
}

// ==========================================
// EVALUASI & GRADING MODULE HELPERS
// ==========================================

function toggleEvaluasiSelectForm() {
    const panel = document.getElementById('evaluasi-filter-panel');
    const chevron = document.getElementById('evaluasi-chevron');
    if (panel) {
        if (panel.classList.contains('hidden')) {
            panel.classList.remove('hidden');
            if (chevron) chevron.classList.add('rotate-180');
            appState.evaluasiPanelOpen = true;
        } else {
            panel.classList.add('hidden');
            if (chevron) chevron.classList.remove('rotate-180');
            appState.evaluasiPanelOpen = false;
        }
    }
}

function onEvaluasiFilterChange() {
    const classId = document.getElementById('eval-class-select').value;
    let examId = document.getElementById('eval-exam-select').value;
    // Kelas adalah saringan 1, jadwal adalah saringan 2 (turunan): ganti
    // kelas dan jadwal lama bukan jadwal kelas itu -> kosongkan jadwal
    // supaya tidak tertahan di jadwal kelas lain yang tidak ada di daftar.
    if (classId && examId) {
        const ex = (appState.exams || []).find(e => String(e.id) === String(examId));
        if (ex && !evaluasiExamMatchesClass(ex, classId)) examId = '';
    }
    appState.evaluasiSelectedClassId = classId;
    appState.evaluasiSelectedExamId = examId;
    evaluasiClearSelection();
    
    // Refresh evaluation view
    renderAssessmentModule(document.getElementById('view-container'), 'evaluasi', null);
}

function filterEvaluasiStudentTable() {
    const input = document.getElementById('eval-search-student-input');
    if (!input) return;
    const filter = input.value.toLowerCase().trim();
    const table = document.getElementById('evaluasi-student-table');
    if (!table) return;
    const rows = table.getElementsByTagName('tr');

    for (let i = 1; i < rows.length; i++) {
        const row = rows[i];
        const text = row.textContent || row.innerText;
        if (text.toLowerCase().indexOf(filter) > -1) {
            row.style.display = '';
        } else {
            row.style.display = 'none';
        }
    }
    evaluasiUpdateBulkControls();
}


function evaluasiGetSelection() {
    if (!(window.__evaluasiSelectedStudentIds instanceof Set)) {
        window.__evaluasiSelectedStudentIds = new Set();
    }
    return window.__evaluasiSelectedStudentIds;
}

function evaluasiGetSelectedIds() {
    return Array.from(evaluasiGetSelection()).map(String);
}

function evaluasiUpdateBulkControls() {
    const count = evaluasiGetSelection().size;
    const countEl = document.getElementById('evaluasi-selected-count');
    if (countEl) countEl.textContent = String(count);
    document.querySelectorAll('[data-evaluasi-bulk]').forEach(btn => {
        btn.disabled = count === 0;
    });
    const visibleBoxes = Array.from(document.querySelectorAll('.evaluasi-student-checkbox')).filter(cb => {
        const row = cb.closest('tr');
        return row && row.style.display !== 'none';
    });
    const selectAll = document.getElementById('evaluasi-select-all');
    if (selectAll) {
        const checkedVisible = visibleBoxes.filter(cb => cb.checked).length;
        selectAll.checked = visibleBoxes.length > 0 && checkedVisible === visibleBoxes.length;
        selectAll.indeterminate = checkedVisible > 0 && checkedVisible < visibleBoxes.length;
    }
}

function evaluasiToggleStudent(studentId, checked) {
    const set = evaluasiGetSelection();
    const id = String(studentId);
    if (checked) set.add(id); else set.delete(id);
    evaluasiUpdateBulkControls();
}

function evaluasiToggleSelectAll(checked) {
    const set = evaluasiGetSelection();
    document.querySelectorAll('.evaluasi-student-checkbox').forEach(cb => {
        const row = cb.closest('tr');
        if (!row || row.style.display === 'none') return;
        cb.checked = Boolean(checked);
        const id = String(cb.dataset.studentId || '');
        if (!id) return;
        if (checked) set.add(id); else set.delete(id);
    });
    evaluasiUpdateBulkControls();
}

function evaluasiClearSelection() {
    evaluasiGetSelection().clear();
    document.querySelectorAll('.evaluasi-student-checkbox').forEach(cb => { cb.checked = false; });
    evaluasiUpdateBulkControls();
}

async function evaluasiRunConcurrent(ids, worker, concurrency = 4) {
    const queue = [...ids];
    const results = [];
    const count = Math.max(1, Math.min(Number(concurrency) || 4, 5, queue.length || 1));
    const runners = Array.from({ length: count }, async () => {
        while (queue.length > 0) {
  const id = queue.shift();
  try {
      results.push(await worker(id));
  } catch (error) {
      results.push({ id, ok: false, error });
  }
        }
    });
    await Promise.all(runners);
    return results;
}

function evaluasiConfirmBulk(message, callback) {
    if (typeof showConfirmModal === 'function') {
        showConfirmModal(message, callback);
    } else if (window.confirm(String(message).replace(/<[^>]+>/g, ''))) {
        callback();
    }
}

function evaluasiClearLocalAttempt(studentId, examId) {
    const keys = [String(studentId) + '_' + String(examId)];
    const maps = [
        'completedExams', 'forceFinishedExams', 'studentExamAnswers', 'studentExamQuestions',
        'studentExamGrades', 'activeExamSessions', 'studentTabSwitches', 'studentOutOfTab',
        'blockedStudents', 'studentLivecamFrames'
    ];
    maps.forEach(name => {
        if (!appState[name]) return;
        keys.forEach(key => delete appState[name][key]);
        if (name === 'blockedStudents') delete appState[name][String(examId) + '_' + String(studentId)];
    });
    safeSetStorage('madrasah_completed_exams', appState.completedExams || {});
    safeSetStorage('madrasah_force_finished_exams', appState.forceFinishedExams || {});
    safeSetStorage('madrasah_student_exam_answers', appState.studentExamAnswers || {});
    safeSetStorage('madrasah_student_exam_questions', appState.studentExamQuestions || {});
    safeSetStorage('madrasah_student_exam_grades', appState.studentExamGrades || {});
    safeSetStorage('madrasah_active_exam_sessions', appState.activeExamSessions || {});
}

async function evaluasiFinishBulkRefresh(message, type = 'success') {
    try { await syncEvaluasiStateFromServer(); } catch (_) {}
    evaluasiClearSelection();
    const container = document.getElementById('view-container');
    if (container) renderAssessmentModule(container, 'evaluasi', appState.evaluasiSelectedExamId || null);
    if (message) showToast(message, type);
}

function bulkResetEvaluasiSelected() {
    const ids = evaluasiGetSelectedIds();
    const examId = appState.evaluasiSelectedExamId;
    if (!examId || ids.length === 0) return showToast('Pilih siswa terlebih dahulu.', 'warning');
    evaluasiConfirmBulk(`Reset ujian untuk <b>${ids.length} siswa terpilih</b>? Jawaban, status, pelanggaran, dan nilai attempt tersebut akan dihapus sehingga siswa dapat mengulang dari awal.`, async () => {
        showToast(`Memproses reset ${ids.length} siswa...`, 'info');
        const results = await evaluasiRunConcurrent(ids, async id => {
  const response = await fetch('/api/reset-student-exam', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentId: id, examId })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.success === false) return { id, ok: false, message: data.message || `HTTP ${response.status}` };
  evaluasiClearLocalAttempt(id, examId);
  return { id, ok: true };
        }, 4);
        const ok = results.filter(r => r && r.ok).length;
        const fail = results.length - ok;
        await evaluasiFinishBulkRefresh(`Reset selesai: ${ok} berhasil${fail ? `, ${fail} gagal` : ''}.`, fail ? 'warning' : 'success');
    });
}

function bulkForceFinishEvaluasiSelected() {
    const ids = evaluasiGetSelectedIds();
    const examId = appState.evaluasiSelectedExamId;
    if (!examId || ids.length === 0) return showToast('Pilih siswa terlebih dahulu.', 'warning');
    evaluasiConfirmBulk(`Force Finish untuk <b>${ids.length} siswa terpilih</b>? Server hanya mempertahankan dan menilai jawaban yang sudah tersimpan; jawaban kosong tidak akan dibuat-buat.`, async () => {
        showToast(`Memproses Force Finish ${ids.length} siswa...`, 'info');
        const completed = appState.completedExams || {};
        const results = await evaluasiRunConcurrent(ids, async id => {
  const key = String(id) + '_' + String(examId);
  if (completed[key]) return { id, ok: true, skipped: true };
  const response = await fetch('/api/exam/attempt/finish', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentId: id, examId, forceFinish: true })
  });
  const data = await response.json().catch(() => ({}));
  if (response.status === 409 && /sudah/i.test(String(data.message || ''))) return { id, ok: true, skipped: true };
  if (!response.ok || !data.success) return { id, ok: false, message: data.message || `HTTP ${response.status}` };
  return { id, ok: true };
        }, 4);
        const ok = results.filter(r => r && r.ok && !r.skipped).length;
        const skipped = results.filter(r => r && r.skipped).length;
        const fail = results.length - ok - skipped;
        await evaluasiFinishBulkRefresh(`Force Finish selesai: ${ok} berhasil${skipped ? `, ${skipped} dilewati (sudah selesai)` : ''}${fail ? `, ${fail} gagal` : ''}.`, fail ? 'warning' : 'success');
    });
}

// CBT_REOPEN_EXAM_V1: bulk reopen for checkbox-selected students.
function bulkReopenEvaluasiSelected() {
    const ids = evaluasiGetSelectedIds();
    const examId = appState.evaluasiSelectedExamId;
    if (!examId || ids.length === 0) return showToast('Pilih siswa terlebih dahulu.', 'warning');
    const modal = document.getElementById('modal-container');
    if (!modal) return;
    modal.innerHTML = `
        <div class="fixed inset-0 z-[999] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-fade-in">
            <div class="bg-white w-full max-w-sm rounded-3xl shadow-2xl p-6 space-y-4 border border-slate-100">
                <div class="text-center space-y-2">
                    <div class="w-12 h-12 bg-sky-100 text-sky-600 rounded-2xl flex items-center justify-center mx-auto text-xl">
                        <i class="fa-solid fa-clock-rotate-left"></i>
                    </div>
                    <h3 class="font-bold text-slate-800 text-base">Buka Kembali Ujian</h3>
                    <p class="text-xs text-slate-500 leading-relaxed"><b>${ids.length} siswa terpilih</b> akan dibuka kembali ujiannya. Jawaban yang sudah tersimpan tetap ada, siswa melanjutkan dari posisi terakhir dengan tambahan waktu di bawah ini. Siswa yang belum pernah memulai ujian akan dilewati.</p>
                </div>
                <div>
                    <label class="block text-xs uppercase text-slate-500 mb-1">Tambahan Waktu (menit)</label>
                    <input type="number" id="bulk-reopen-added-minutes" value="30" min="1" max="240" class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl text-center font-bold">
                </div>
                <div class="flex space-x-3 pt-1">
                    <button type="button" onclick="closeModal()" class="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-2xl text-xs transition cursor-pointer">Batal</button>
                    <button type="button" onclick="confirmBulkReopenEvaluasi()" class="flex-1 py-2.5 bg-sky-600 hover:bg-sky-700 text-white font-semibold rounded-2xl text-xs shadow transition cursor-pointer">Buka Kembali</button>
                </div>
            </div>
        </div>
    `;
}

async function confirmBulkReopenEvaluasi() {
    const ids = evaluasiGetSelectedIds();
    const examId = appState.evaluasiSelectedExamId;
    if (!examId || ids.length === 0) return;
    const input = document.getElementById('bulk-reopen-added-minutes');
    const addedMinutes = Math.min(240, Math.max(1, parseInt(input ? input.value : '30', 10) || 30));
    closeModal();
    showToast(`Membuka kembali ujian ${ids.length} siswa (+${addedMinutes} menit)...`, 'info');
    const results = await evaluasiRunConcurrent(ids, async id => {
        const response = await fetch('/api/reopen-student-exam', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ studentId: id, examId, addedMinutes })
        });
        const data = await response.json().catch(() => ({}));
        if (response.status === 404) return { id, ok: true, skipped: true };
        if (!response.ok || !data.success) return { id, ok: false, message: data.message || `HTTP ${response.status}` };
        const key = String(id) + '_' + String(examId);
        if (appState.completedExams) delete appState.completedExams[key];
        if (appState.forceFinishedExams) delete appState.forceFinishedExams[key];
        if (appState.studentExamGrades) delete appState.studentExamGrades[key];
        if (appState.blockedStudents) delete appState.blockedStudents[key];
        return { id, ok: true };
    }, 4);
    const ok = results.filter(r => r && r.ok && !r.skipped).length;
    const skipped = results.filter(r => r && r.skipped).length;
    const fail = results.length - ok - skipped;
    await evaluasiFinishBulkRefresh(`Buka kembali selesai: ${ok} berhasil (+${addedMinutes} menit)${skipped ? `, ${skipped} dilewati (belum pernah ujian)` : ''}${fail ? `, ${fail} gagal` : ''}.`, fail ? 'warning' : 'success');
}

function bulkKoreksiEvaluasiSelected(method = 'ai') {
    const ids = evaluasiGetSelectedIds();
    const classId = appState.evaluasiSelectedClassId;
    const examId = appState.evaluasiSelectedExamId;
    if (!classId || !examId || ids.length === 0) return showToast('Pilih siswa terlebih dahulu.', 'warning');
    const ex = (appState.exams || []).find(e => String(e.id) === String(examId));
    const hasEssay = ex && getExamQuestions(ex).some(q => q.type === 'esay' || q.type === 'essay');
    if (!hasEssay) return showToast('Ujian ini tidak memiliki soal esai. Nilai pilihan ganda sudah dinilai otomatis oleh server.', 'info');
    const isNonAI = method === 'keyword';
    evaluasiConfirmBulk(`Jalankan <b>${isNonAI ? 'Koreksi Non-AI' : 'Koreksi AI'}</b> untuk ${ids.length} siswa terpilih?`, async () => {
        showToast(`Memproses ${isNonAI ? 'Koreksi Non-AI' : 'Koreksi AI'} untuk ${ids.length} siswa...`, 'info');
        const results = await evaluasiRunConcurrent(ids, async id => {
  const payload = { classId, examId, studentId: id };
  if (isNonAI) payload.method = 'keyword';
  const response = await fetch('/api/gemini/auto-koreksi', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.success) return { id, ok: false, message: data.message || `HTTP ${response.status}` };
  return { id, ok: true };
        }, isNonAI ? 4 : 3);
        const ok = results.filter(r => r && r.ok).length;
        const fail = results.length - ok;
        await evaluasiFinishBulkRefresh(`${isNonAI ? 'Koreksi Non-AI' : 'Koreksi AI'} selesai: ${ok} berhasil${fail ? `, ${fail} gagal` : ''}.`, fail ? 'warning' : 'success');
    });
}

function evaluasiEscapeHtml(value) {
    // QB_ENTITY_DECODE_V1: normalkan entitas lama ("&amp;") dulu — permukaan
    // koreksi/preview evaluasi memakai escape ini, bukan assessmentEscapeHtml.
    return assessmentDecodeLegacyEntities(String(value === undefined || value === null ? '' : value))
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

async function evaluasiPrefetchReviews(classId, examId, studentIds) {
    // Ambil review authoritative dari server utk tiap siswa (jawaban & kunci sinkron)
    const ids = Array.isArray(studentIds) ? studentIds : [];
    const map = {};
    if (!window.__evaluasiReviewCache) window.__evaluasiReviewCache = {};
    const runners = ids.map(async id => {
        try {
            const review = await fetchEvaluasiReview(id, examId);
            window.__evaluasiReviewCache[String(id) + '_' + String(examId)] = review;
            map[String(id)] = review;
        } catch (error) {
            console.warn('[Evaluasi Download] Review gagal utk siswa', id, error?.message || error);
        }
    });
    await Promise.all(runners);
    return map;
}

async function fetchEvaluasiReview(studentId, examId) {
    const response = await fetch(`/api/exam/review?studentId=${encodeURIComponent(studentId)}&examId=${encodeURIComponent(examId)}`);
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.success) {
        throw new Error(data.message || `HTTP ${response.status}`);
    }
    return data;
}

function evaluasiReviewOptionState(question, option, optionIndex) {
    const studentRaw = String(question.studentAnswer ?? '').trim();
    const letter = String.fromCharCode(65 + optionIndex);
    const selected = studentRaw === String(option).trim() || studentRaw.toUpperCase() === letter;
    const isKey = Number(question.correctOptionIndex) === optionIndex || String(question.correctAnswer || '').trim().toLowerCase() === String(option).trim().toLowerCase();
    return { selected, isKey, letter };
}

async function openPreviewJawabanEvaluasi(studentId) {
    const examId = appState.evaluasiSelectedExamId;
    const st = (appState.students || []).find(s => String(s.id) === String(studentId));
    const ex = (appState.exams || []).find(e => String(e.id) === String(examId));
    if (!st || !ex) return showToast('Data siswa atau ujian tidak ditemukan.', 'error');

    try {
        const review = await fetchEvaluasiReview(st.id, examId);
        const questions = Array.isArray(review.questions) ? review.questions : [];
        const items = questions.length ? questions.map((q, idx) => {
            const isEssay = q.type === 'esay' || q.type === 'essay';
            let statusLabel = q.answered ? 'Terjawab' : 'Kosong';
            let statusClass = q.answered ? 'text-amber-700 bg-amber-50 border-amber-200' : 'text-slate-500 bg-slate-50 border-slate-200';
            let responseHtml = '';

            if (isEssay) {
                responseHtml = `
                    <div class="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3">
                        <div class="p-4 bg-amber-50/60 border border-amber-200 rounded-2xl text-xs text-slate-800">
                            <p class="text-[9px] font-black uppercase tracking-wider text-amber-700 mb-2">Jawaban Siswa</p>
                            <div class="whitespace-pre-wrap leading-relaxed">${q.answered ? evaluasiEscapeHtml(q.studentAnswer) : '<span class="text-slate-400 italic">Tidak dijawab</span>'}</div>
                        </div>
                        <div class="p-4 bg-emerald-50/60 border border-emerald-200 rounded-2xl text-xs text-slate-800">
                            <p class="text-[9px] font-black uppercase tracking-wider text-emerald-700 mb-2">Kunci Jawaban / Rujukan Guru</p>
                            <div class="whitespace-pre-wrap leading-relaxed">${q.correctAnswer ? evaluasiEscapeHtml(q.correctAnswer) : '<span class="text-slate-400 italic">Kunci kosong</span>'}</div>
                        </div>
                    </div>`;
            } else {
                if (q.answered) {
                    statusLabel = q.isCorrect ? 'Benar' : 'Salah';
                    statusClass = q.isCorrect ? 'text-emerald-700 bg-emerald-50 border-emerald-200' : 'text-rose-700 bg-rose-50 border-rose-200';
                }
                responseHtml = `<div class="mt-3 grid grid-cols-1 gap-2">${(q.options || []).map((opt, oIdx) => {
                    const state = evaluasiReviewOptionState(q, opt, oIdx);
                    let cls = 'bg-slate-50 border-slate-200 text-slate-600';
                    if (state.selected && state.isKey) cls = 'bg-emerald-50 border-emerald-400 text-emerald-950 font-bold';
                    else if (state.selected) cls = 'bg-rose-50 border-rose-400 text-rose-950 font-bold';
                    else if (state.isKey) cls = 'bg-emerald-50/70 border-emerald-300 text-emerald-900 font-semibold';
                    const badge = state.selected && state.isKey
                        ? '<span class="text-[9px] uppercase text-emerald-700 font-black">Dipilih • Kunci</span>'
                        : (state.selected
                            ? '<span class="text-[9px] uppercase text-rose-700 font-black">Dipilih</span>'
                            : (state.isKey ? '<span class="text-[9px] uppercase text-emerald-700 font-black">Kunci Jawaban</span>' : ''));
                    return `<div class="p-3 rounded-2xl border flex items-center gap-3 text-xs ${cls}"><span class="w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${state.isKey ? 'bg-emerald-600 text-white' : (state.selected ? 'bg-rose-600 text-white' : 'bg-slate-200 text-slate-600')}">${state.letter}</span><span class="flex-1">${evaluasiEscapeHtml(opt)}${((q.optionImages || [])[oIdx]) ? `<img src="${assessmentSafeImageSrc((q.optionImages || [])[oIdx])}" class="block mt-2 max-h-40 rounded-xl border object-contain" alt="Gambar Opsi ${state.letter}"/>` : ''}</span>${badge}</div>`;
                }).join('')}</div>`;
            }

            return `<div class="bg-white border border-slate-200 rounded-3xl p-5"><div class="flex items-center justify-between gap-2"><span class="text-[10px] font-black px-2.5 py-1 bg-slate-800 text-white rounded-xl">Soal ${idx + 1}</span><span class="text-[10px] font-bold ${statusClass} border px-2.5 py-1 rounded-xl">${statusLabel}</span></div><div class="mt-3 text-xs font-bold text-slate-800 leading-relaxed">${assessmentRenderQuestionText(q.question || '', evaluasiEscapeHtml)}</div>${responseHtml}</div>`;
        }).join('') : `<div class="p-8 text-center text-slate-400 text-xs">Paket review siswa belum tersedia.</div>`;

        const modal = document.getElementById('modal-container');
        if (!modal) return;
        modal.innerHTML = `<div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-sm p-3 sm:p-6"><div class="bg-slate-50 w-full max-w-4xl h-[90vh] rounded-3xl shadow-2xl overflow-hidden flex flex-col border border-slate-200"><div class="p-5 bg-white border-b flex items-center justify-between shrink-0"><div><h3 class="font-extrabold text-slate-800 text-sm flex items-center gap-2"><i class="fa-solid fa-eye text-indigo-600"></i> Preview Jawaban: ${evaluasiEscapeHtml(st.name)}</h3><p class="text-[10px] text-slate-500 mt-1">${evaluasiEscapeHtml(ex.title)} &bull; ${review.answeredCount || 0}/${questions.length} soal terjawab &bull; PG benar ${review.correctPGCount || 0}/${review.totalPGCount || 0}</p></div><button type="button" onclick="closeModal()" class="w-9 h-9 rounded-full bg-slate-100 hover:bg-rose-100 text-slate-600"><i class="fa-solid fa-xmark"></i></button></div><div class="px-5 py-3 bg-indigo-50 border-b border-indigo-100 text-[10px] text-indigo-800 font-semibold">Review ini memakai kunci authoritative server. Pilihan hijau adalah kunci jawaban; pilihan merah adalah jawaban siswa yang salah. Mode baca saja dan tidak mengubah nilai.</div><div class="flex-1 overflow-y-auto p-5 space-y-4" id="evaluasi-answer-preview-content">${items}</div><div class="p-4 bg-white border-t flex justify-end"><button type="button" onclick="closeModal()" class="px-5 py-2.5 bg-slate-800 text-white rounded-xl text-xs font-bold">Tutup</button></div></div></div>`;
        if (typeof window.renderMathInElementSafely === 'function') window.renderMathInElementSafely(document.getElementById('evaluasi-answer-preview-content'));
    } catch (error) {
        console.error('[Evaluasi Review Error]:', error);
        showToast(`Gagal memuat review jawaban: ${error.message || error}`, 'error');
    }
}

async function downloadSelectedEvaluasiAnswers() {
    const selectedIds = evaluasiGetSelectedIds();
    const classId = appState.evaluasiSelectedClassId;
    const examId = appState.evaluasiSelectedExamId;
    const cls = (appState.classes || []).find(c => String(c.id) === String(classId));
    const ex = (appState.exams || []).find(e => String(e.id) === String(examId));
    if (!cls || !ex || selectedIds.length === 0) return showToast('Pilih siswa terlebih dahulu.', 'warning');
    const includeExplanation = window.__printIncludeExplanation !== false;
    try {
        showToast('Mengambil jawaban terbaru dari server...', 'info');
        await evaluasiPrefetchReviews(classId, examId, selectedIds);
    } catch (error) {
        console.error('[Download Jawaban] Gagal sinkron review:', error);
        showToast('Gagal mengambil jawaban dari server: ' + (error.message || error) + '. Menggunakan data lokal.', 'warning');
    }
    window.__printIncludeExplanation = includeExplanation;
    window.__activePrintType = 'jawaban';
    window.__activePrintParams = { scope: 'SELECTED', selectedIds, classId, examId };
    const teacher = (appState.teachers || []).find(t => {
        const mapels = Array.isArray(t.mapel) ? t.mapel : (t.mapel ? [t.mapel] : []);
        return mapels.some(m => String(m).toLowerCase() === String(ex.subject || '').toLowerCase());
    });
    window.__printSettings = {
        kopLine1: 'Yayasan Pendidikan Islam Madrasah',
        kopLine2: appState.settings?.schoolName || 'Madrasah',
        kopLine3: 'Portal Madrasah Terintegrasi',
        footerPlaceDate: `Madrasah, ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}`,
        footerRole: 'Guru Mata Pelajaran',
        footerTeacherName: teacher ? teacher.name : (appState.currentUser?.name || 'Dewan Guru'),
        footerTeacherNip: teacher?.nip || appState.currentUser?.nip || '-'
    };
    openDownloadPreviewModal();
}

function ensureEvaluasiDataPopulated(classId, examId) {
    if (!appState.completedExams) {
        appState.completedExams = JSON.parse(localStorage.getItem('madrasah_completed_exams')) || {};
    }
    if (!appState.studentExamAnswers) {
        appState.studentExamAnswers = JSON.parse(localStorage.getItem('madrasah_student_exam_answers')) || {};
    }
    if (!appState.studentExamGrades) {
        appState.studentExamGrades = JSON.parse(localStorage.getItem('madrasah_student_exam_grades')) || {};
    }
}

function resetStudentExam(studentId) {
    const classId = appState.evaluasiSelectedClassId;
    const examId = appState.evaluasiSelectedExamId;
    const st = appState.students.find(s => String(s.id) === String(studentId));
    if (!st) return;

    showConfirmModal(`Apakah Anda yakin ingin menyetel ulang (reset) ujian untuk <b>${st.name}</b>? Semua jawaban, rekaman kecurangan, dan nilai saat ini akan dihapus permanen, dan siswa dapat mengikuti ujian ini kembali dari awal.`, () => {
        const keysToDelete = [
            studentId + '_' + examId,
            st.id + '_' + examId,
            String(studentId) + '_' + String(examId),
            String(st.id) + '_' + String(examId)
        ];

        keysToDelete.forEach(key => {
            if (appState.completedExams) delete appState.completedExams[key];
            if (appState.studentExamAnswers) delete appState.studentExamAnswers[key];
            if (appState.studentExamQuestions) delete appState.studentExamQuestions[key];
            if (appState.studentExamGrades) delete appState.studentExamGrades[key];
            if (appState.activeExamSessions) delete appState.activeExamSessions[key];
            if (appState.studentTabSwitches) delete appState.studentTabSwitches[key];
            if (appState.studentOutOfTab) delete appState.studentOutOfTab[key];
            if (appState.blockedStudents) delete appState.blockedStudents[key];
            if (appState.studentLivecamFrames) delete appState.studentLivecamFrames[key];
        });

        safeSetStorage('madrasah_completed_exams', appState.completedExams || {});
        safeSetStorage('madrasah_student_exam_answers', appState.studentExamAnswers || {});
        safeSetStorage('madrasah_student_exam_questions', appState.studentExamQuestions || {});
        safeSetStorage('madrasah_student_exam_grades', appState.studentExamGrades || {});
        safeSetStorage('madrasah_active_exam_sessions', appState.activeExamSessions || {});

        fetch('/api/reset-student-exam', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ studentId: st.id, examId })
        })
        .then(res => res.json())
        .then(data => {
            showToast(`Sesi ujian ${st.name} berhasil disetel ulang!`, 'success');
            renderAssessmentModule(document.getElementById('view-container'), 'evaluasi', null);
        })
        .catch(err => {
            console.error(err);
            showToast(`Sesi ujian ${st.name} berhasil disetel ulang!`, 'success');
            renderAssessmentModule(document.getElementById('view-container'), 'evaluasi', null);
        });
    });
}

// CBT_REOPEN_EXAM_V1: reopen a finished/expired attempt with extra time.
// Saved answers stay intact; only the deadline is new.
function reopenStudentExam(studentId) {
    const examId = appState.evaluasiSelectedExamId;
    const st = appState.students.find(s => String(s.id) === String(studentId));
    if (!st || !examId) return;

    const modal = document.getElementById('modal-container');
    if (!modal) return;
    modal.innerHTML = `
        <div class="fixed inset-0 z-[999] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-fade-in">
            <div class="bg-white w-full max-w-sm rounded-3xl shadow-2xl p-6 space-y-4 border border-slate-100">
                <div class="text-center space-y-2">
                    <div class="w-12 h-12 bg-amber-100 text-amber-600 rounded-2xl flex items-center justify-center mx-auto text-xl">
                        <i class="fa-solid fa-clock-rotate-left"></i>
                    </div>
                    <h3 class="font-bold text-slate-800 text-base">Buka Kembali Ujian</h3>
                    <p class="text-xs text-slate-500 leading-relaxed">Ujian <b>${st.name}</b> akan dibuka kembali. Jawaban yang sudah tersimpan tetap ada, siswa melanjutkan dari posisi terakhir dengan tambahan waktu di bawah ini.</p>
                </div>
                <div>
                    <label class="block text-xs uppercase text-slate-500 mb-1">Tambahan Waktu (menit)</label>
                    <input type="number" id="reopen-added-minutes" value="30" min="1" max="240" class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl text-center font-bold">
                </div>
                <div class="flex space-x-3 pt-1">
                    <button type="button" onclick="closeModal()" class="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-2xl text-xs transition cursor-pointer">Batal</button>
                    <button type="button" onclick="confirmReopenStudentExam('${st.id}')" class="flex-1 py-2.5 bg-amber-500 hover:bg-amber-600 text-white font-semibold rounded-2xl text-xs shadow transition cursor-pointer">Buka Kembali</button>
                </div>
            </div>
        </div>
    `;
}

async function confirmReopenStudentExam(studentId) {
    const examId = appState.evaluasiSelectedExamId;
    const st = appState.students.find(s => String(s.id) === String(studentId));
    if (!st || !examId) return;
    const input = document.getElementById('reopen-added-minutes');
    const addedMinutes = Math.min(240, Math.max(1, parseInt(input ? input.value : '30', 10) || 30));
    closeModal();

    try {
        const response = await fetch('/api/reopen-student-exam', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ studentId: st.id, examId, addedMinutes })
        });
        const data = await response.json().catch(() => null);
        if (!response.ok || !data || data.success !== true) {
            showToast((data && data.message) || 'Gagal membuka kembali ujian.', 'error');
            return;
        }
        const key = String(st.id) + '_' + String(examId);
        if (appState.completedExams) delete appState.completedExams[key];
        if (appState.studentExamGrades) delete appState.studentExamGrades[key];
        if (appState.blockedStudents) delete appState.blockedStudents[key];
        showToast(`Ujian ${st.name} dibuka kembali (+${addedMinutes} menit). Jawaban tersimpan tetap ada.`, 'success');
        renderAssessmentModule(document.getElementById('view-container'), 'evaluasi', null);
    } catch (err) {
        console.error(err);
        showToast('Gagal membuka kembali ujian. Periksa koneksi lalu coba lagi.', 'error');
    }
}

async function adminForceSubmitExam(studentId, explicitExamId = null) {
    const examId = explicitExamId || appState.evaluasiSelectedExamId || appState.activeMonitoringExamId;
    if (!examId) {
        showToast('Ujian tidak ditemukan!', 'error');
        return;
    }

    const st = (appState.students || []).find(s => String(s.id) === String(studentId));
    if (!st) {
        showToast('Siswa tidak ditemukan!', 'error');
        return;
    }

    try {
        // Do not send answers from browser cache. The server merges its persisted answers
        // with the authoritative live session and scores that exact saved state.
        const response = await fetch('/api/exam/attempt/finish', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                studentId: st.id,
                examId,
                forceFinish: true
            })
        });
        const data = await response.json().catch(() => null);
        if (!response.ok || !data || !data.success) {
            showToast((data && data.message) || 'Force Finish gagal. Jawaban siswa tidak diubah.', 'error');
            return;
        }

        await syncEvaluasiStateFromServer().catch(() => false);

        const answered = Number.isFinite(Number(data.answeredCount)) ? Number(data.answeredCount) : null;
        const total = Number.isFinite(Number(data.totalQuestions)) ? Number(data.totalQuestions) : null;
        const progressText = answered !== null && total !== null ? ` (${answered}/${total} jawaban tersimpan)` : '';
        showToast(`Ujian ${st.name} berhasil di-Force Finish dan dinilai dari jawaban yang tersimpan${progressText}.`, 'success');

        const containerEl = document.getElementById('view-container');
        if (containerEl) {
            if (appState.lastAssessmentSubTab === 'monitoring' && appState.activeMonitoringExamId) {
                renderAssessmentModule(containerEl, 'monitoring', appState.activeMonitoringExamId);
            } else {
                renderAssessmentModule(containerEl, 'evaluasi', examId);
            }
        }
    } catch (e) {
        console.error('Force Finish gagal:', e);
        showToast('Force Finish gagal terhubung ke server. Jawaban siswa tetap aman dan tidak dihapus.', 'error');
    }
}

function confirmAdminForceSubmitExam(studentId, explicitExamId = null) {
    const examId = explicitExamId || appState.evaluasiSelectedExamId || appState.activeMonitoringExamId;
    const st = (appState.students || []).find(s => String(s.id) === String(studentId));
    const stName = st ? st.name : 'siswa ini';

    if (typeof showConfirmModal === 'function') {
        showConfirmModal(`Apakah Anda yakin ingin menyelesaikan ujian secara paksa (<b>Force Finish</b>) untuk <b>${stName}</b>? Semua jawaban yang SUDAH tersimpan akan dipertahankan dan dinilai oleh server. Soal yang belum dijawab tetap dianggap kosong; jawaban yang ada tidak akan dihapus.`, async () => {
            await adminForceSubmitExam(studentId, examId);
        });
    } else {
        if (confirm(`Apakah Anda yakin ingin menyelesaikan ujian secara paksa (Force Finish) untuk ${stName}?`)) {
            adminForceSubmitExam(studentId, examId);
        }
    }
}

function confirmStudentExamSubmit() {
    if (activeExamSession && !isCbtSessionFrozen(activeExamSession)) {
        const minimumInfo = getCbtMinimumWorkTimeInfo(activeExamSession);
        if (!minimumInfo.met) {
            const modal = document.getElementById('modal-container');
            if (!modal) return;
            modal.innerHTML = `
                <div class="fixed inset-0 z-[999] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-fade-in">
                    <div class="bg-white w-full max-w-sm rounded-3xl shadow-2xl p-6 text-center space-y-4 border border-amber-100">
                        <div class="w-16 h-16 bg-amber-100 text-amber-600 rounded-full flex items-center justify-center mx-auto text-2xl">
                            <i class="fa-solid fa-hourglass-half"></i>
                        </div>
                        <h3 class="font-extrabold text-slate-800 text-base">Belum Bisa Mengakhiri Ujian</h3>
                        <p class="text-xs text-slate-600 leading-relaxed">
                            Ujian ini memiliki minimal waktu mengerjakan <strong>${formatCbtSeconds(minimumInfo.requiredSec)}</strong>.
                            Silakan lanjutkan mengerjakan sampai waktu minimal terpenuhi.
                        </p>
                        <div class="p-3 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-800 font-bold">
                            Sisa waktu minimal: <span id="cbt-min-time-remaining">${formatCbtSeconds(minimumInfo.remainingSec)}</span>
                        </div>
                        <button type="button" onclick="closeModal()" class="w-full py-2.5 bg-slate-800 hover:bg-slate-900 text-white font-semibold rounded-2xl text-xs transition cursor-pointer">Kembali ke Ujian</button>
                    </div>
                </div>
            `;
            return;
        }
    }
    const modal = document.getElementById('modal-container');
    if (!modal) {
        submitExamFinal();
        return;
    }

    // CBT_UI_V2: pre-submit summary — unanswered and ragu-ragu question numbers,
    // tappable to jump straight to that question before submitting.
    let summaryHtml = '';
    if (activeExamSession && Array.isArray(activeExamSession.questions)) {
        const sess = activeExamSession;
        const unansweredIdx = sess.questions
            .map((qq, i) => ({ qq, i }))
            .filter(x => !(sess.answers[x.qq.id] && String(sess.answers[x.qq.id]).trim() !== ''));
        const flaggedIdx = sess.questions
            .map((qq, i) => ({ qq, i }))
            .filter(x => sess.flagged && sess.flagged[x.qq.id]);
        const chip = (i, cls) => `<button type="button" onclick="closeModal(); jumpToExamQuestion(${i})" class="w-8 h-8 rounded-lg text-[11px] font-extrabold ${cls} cursor-pointer">${i + 1}</button>`;
        if (unansweredIdx.length === 0 && flaggedIdx.length === 0) {
            summaryHtml = `
                <div class="p-3 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs font-bold text-emerald-800">
                    <i class="fa-solid fa-circle-check mr-1"></i> Semua soal sudah dijawab. Siap dikumpulkan!
                </div>`;
        } else {
            summaryHtml = `
                <div class="p-3.5 bg-slate-50 border border-slate-200 rounded-2xl text-left space-y-2.5">
                    ${unansweredIdx.length > 0 ? `
                        <div>
                            <div class="text-[11px] font-extrabold text-rose-600 mb-1.5"><i class="fa-solid fa-circle-exclamation mr-1"></i> Belum dijawab (${unansweredIdx.length} soal) — ketuk untuk mengerjakan:</div>
                            <div class="flex flex-wrap gap-1.5">${unansweredIdx.map(x => chip(x.i, 'bg-rose-100 text-rose-700 hover:bg-rose-200')).join('')}</div>
                        </div>` : ''}
                    ${flaggedIdx.length > 0 ? `
                        <div>
                            <div class="text-[11px] font-extrabold text-amber-600 mb-1.5"><i class="fa-solid fa-flag mr-1"></i> Ditandai ragu-ragu (${flaggedIdx.length} soal) — ketuk untuk memeriksa:</div>
                            <div class="flex flex-wrap gap-1.5">${flaggedIdx.map(x => chip(x.i, 'bg-amber-100 text-amber-700 hover:bg-amber-200')).join('')}</div>
                        </div>` : ''}
                </div>`;
        }
    }

    modal.innerHTML = `
        <div class="fixed inset-0 z-[999] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-fade-in">
            <div class="bg-white w-full max-w-sm rounded-3xl shadow-2xl p-6 text-center space-y-4 border border-slate-100">
                <div class="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto text-2xl">
                    <i class="fa-solid fa-circle-check"></i>
                </div>
                <h3 class="font-extrabold text-slate-800 text-base">Konfirmasi Selesai Ujian</h3>
                <p class="text-xs text-slate-500 leading-relaxed">
                    Apakah Anda yakin sudah menyelesaikan seluruh soal dengan benar dan jujur serta ingin mengakhiri ujian sekarang?
                </p>
                ${summaryHtml}
                <div class="p-3.5 bg-slate-50 border border-slate-100 rounded-2xl flex items-start space-x-3 text-left">
                    <input type="checkbox" id="chk-confirm-selesai" class="mt-0.5 h-4 w-4 text-emerald-600 border-slate-300 rounded cursor-pointer" onchange="toggleConfirmSelesaiBtn(this.checked)">
                    <label for="chk-confirm-selesai" class="text-xs font-bold text-slate-600 cursor-pointer select-none">
                        Saya menyatakan telah selesai mengerjakan dan siap mengumpulkan ujian ini.
                    </label>
                </div>
                <div class="flex space-x-3 pt-2">
                    <button type="button" onclick="closeModal()" class="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-2xl text-xs transition cursor-pointer">
                        Kembali
                    </button>
                    <button type="button" id="btn-submit-cbt-final" disabled class="flex-1 py-2.5 bg-slate-300 text-slate-500 font-semibold rounded-2xl text-xs transition cursor-not-allowed opacity-50">
                        Oke, Selesai
                    </button>
                </div>
            </div>
        </div>
    `;

    window.toggleConfirmSelesaiBtn = function(checked) {
        const btn = document.getElementById('btn-submit-cbt-final');
        if (btn) {
            if (checked) {
                btn.removeAttribute('disabled');
                btn.className = "flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-2xl text-xs shadow transition cursor-pointer";
            } else {
                btn.setAttribute('disabled', 'true');
                btn.className = "flex-1 py-2.5 bg-slate-300 text-slate-500 font-semibold rounded-2xl text-xs transition cursor-not-allowed opacity-50";
            }
        }
    };

    const btn = document.getElementById('btn-submit-cbt-final');
    if (btn) {
        btn.onclick = () => {
            if (activeExamSession && !isCbtSessionFrozen(activeExamSession) && !getCbtMinimumWorkTimeInfo(activeExamSession).met) {
                closeModal();
                confirmStudentExamSubmit();
                return;
            }
            closeModal();
            submitExamFinal();
        };
    }
}

async function openKoreksiModal(studentId) {
    const classId = appState.evaluasiSelectedClassId;
    const examId = appState.evaluasiSelectedExamId;
    const st = appState.students.find(s => String(s.id) === String(studentId));
    const ex = appState.exams.find(e => String(e.id) === String(examId));
    if (!st || !ex) return;

    const key1 = studentId + '_' + examId;
    const key2 = String(studentId) + '_' + String(examId);
    const grades = appState.studentExamGrades || JSON.parse(localStorage.getItem('madrasah_student_exam_grades') || '{}') || {};
    let gradeObj = grades[key1] || grades[key2] || { essayGrades: {} };

    try {
        const review = await fetchEvaluasiReview(st.id, examId);
        const questions = Array.isArray(review.questions) ? review.questions : [];
        if (review.grade) {
            gradeObj = { ...gradeObj, ...review.grade };
            if (!appState.studentExamGrades) appState.studentExamGrades = {};
            appState.studentExamGrades[key1] = gradeObj;
            appState.studentExamGrades[key2] = gradeObj;
        }
        const currentEssayGrades = gradeObj.essayGrades || {};
        const currentEssayExplanations = gradeObj.essayExplanations || {};

        let modalHTML = `
            <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 overflow-y-auto">
                <div class="bg-white w-full max-w-2xl rounded-3xl shadow-2xl p-6 space-y-4 my-8 max-h-[90vh] overflow-y-auto">
                    <div class="flex justify-between items-center pb-2 border-b border-slate-100">
                        <div>
                            <h3 class="font-extrabold text-slate-800 text-sm uppercase tracking-wide">Koreksi Jawaban: ${evaluasiEscapeHtml(st.name)}</h3>
                            <p class="text-[10px] text-slate-400 font-medium">Ujian: ${evaluasiEscapeHtml(ex.title)} • PG benar ${review.correctPGCount || 0}/${review.totalPGCount || 0}</p>
                        </div>
                        <button type="button" onclick="closeModal()"><i class="fa-solid fa-xmark text-slate-400 hover:text-slate-600"></i></button>
                    </div>

                    <div class="p-3 bg-indigo-50 border border-indigo-100 rounded-2xl text-[10px] text-indigo-800 font-semibold">Status Benar/Salah dan kunci pilihan ganda di bawah dihitung langsung dari paket master authoritative server, sama dengan penilaian final CBT.</div>

                    <form onsubmit="saveKoreksi(event, '${st.id}')" class="space-y-4 text-xs sm:text-sm">
                        <div class="space-y-4">
                            ${questions.map((q, idx) => {
                                const ansVal = q.studentAnswer ?? '';
                                const isEssay = q.type === 'esay' || q.type === 'essay';
                                let qBody = '';

                                if (!isEssay) {
                                    qBody = `
                                        <div class="mt-2 space-y-1.5 pl-4 border-l-2 border-slate-200">
                                            ${(q.options || []).map((opt, oIdx) => {
                                                const state = evaluasiReviewOptionState(q, opt, oIdx);
                                                let bgClass = 'bg-slate-50 border-slate-100';
                                                if (state.selected && state.isKey) bgClass = 'bg-emerald-50 border-emerald-300 font-bold text-emerald-900';
                                                else if (state.selected) bgClass = 'bg-rose-50 border-rose-300 font-bold text-rose-900';
                                                else if (state.isKey) bgClass = 'bg-emerald-50/70 border-emerald-200 text-emerald-800 font-semibold';
                                                return `
                                                    <div class="p-2.5 rounded-xl border flex justify-between items-center gap-2 text-xs ${bgClass}">
                                                        <span class="flex-1"><b>${state.letter}.</b> ${evaluasiEscapeHtml(opt)}${((q.optionImages || [])[oIdx]) ? `<img src="${assessmentSafeImageSrc((q.optionImages || [])[oIdx])}" class="block mt-2 max-h-40 rounded-xl border object-contain" alt="Gambar Opsi ${state.letter}"/>` : ''}</span>
                                                        <span class="shrink-0">
                                                            ${state.selected ? `<span class="text-[9px] font-bold uppercase ${q.isCorrect ? 'text-emerald-700' : 'text-rose-700'}">${q.isCorrect ? 'Benar (✓)' : 'Salah (✗)'}</span>` : ''}
                                                            ${state.isKey ? '<span class="ml-2 text-[9px] text-emerald-700 font-black uppercase">Kunci Jawab</span>' : ''}
                                                        </span>
                                                    </div>`;
                                            }).join('')}
                                        </div>`;
                                } else {
                                    const expText = currentEssayExplanations[q.id] || currentEssayExplanations[String(q.id)];
                                    qBody = `
                                        <div class="mt-2 space-y-3 pl-4 border-l-2 border-slate-200">
                                            <div class="p-3 bg-amber-50/50 border border-amber-100 rounded-2xl text-xs">
                                                <p class="font-bold text-amber-800 uppercase tracking-wider text-[9px] mb-1">Jawaban Siswa (Esai):</p>
                                                <p class="leading-relaxed whitespace-pre-wrap">${q.answered ? evaluasiEscapeHtml(ansVal) : '<span class="italic text-slate-400">Tidak menjawab</span>'}</p>
                                            </div>
                                            <div class="p-3 bg-emerald-50/40 border border-emerald-100 rounded-2xl text-xs">
                                                <p class="font-bold text-emerald-800 uppercase tracking-wider text-[9px] mb-1">Kunci Jawaban Guru / Bahan Rujukan:</p>
                                                <p class="leading-relaxed whitespace-pre-wrap">${q.correctAnswer ? evaluasiEscapeHtml(q.correctAnswer) : '-'}</p>
                                            </div>
                                            ${expText ? `
                                            <div class="p-3 bg-purple-50 border border-purple-100 rounded-2xl text-xs space-y-1">
                                                <p class="font-bold text-purple-800 uppercase tracking-wider text-[9px] flex items-center gap-1"><i class="fa-solid fa-wand-magic-sparkles text-purple-600"></i> Penjelasan AI Auto-Koreksi:</p>
                                                <p class="leading-relaxed italic text-slate-700">${evaluasiEscapeHtml(expText)}</p>
                                            </div>` : ''}
                                            <div class="flex items-center space-x-3 bg-slate-50 border border-slate-100 p-3 rounded-xl">
                                                <label class="text-[10px] font-bold text-slate-600 uppercase">Beri Nilai Esai (0-100):</label>
                                                <div class="relative w-24">
                                                    <input type="number" min="0" max="100" name="essay-grade-${q.id}" required value="${(currentEssayGrades[q.id] !== undefined ? currentEssayGrades[q.id] : (currentEssayGrades[String(q.id)] !== undefined ? currentEssayGrades[String(q.id)] : ''))}" class="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-xl font-bold focus:outline-none focus:ring-1 focus:ring-emerald-500 text-xs text-center" placeholder="0 - 100">
                                                    <span class="absolute right-3 top-2 text-[10px] font-bold text-slate-400">%</span>
                                                </div>
                                                <span class="text-[10px] text-slate-400">Persentase kontribusi</span>
                                            </div>
                                        </div>`;
                                }

                                return `
                                    <div class="bg-white border border-slate-100 p-4 rounded-2xl space-y-2">
                                        <div class="flex justify-between items-center text-[10px] font-semibold text-slate-400">
                                            <span>PERTANYAAN ${idx + 1}</span>
                                            <span class="px-2 py-0.5 bg-slate-100 rounded text-[9px] font-bold uppercase tracking-wide text-slate-600">${isEssay ? 'Esai' : 'Pilihan Ganda'}</span>
                                        </div>
                                        <div class="font-bold text-slate-800 text-xs leading-relaxed">${assessmentRenderQuestionText(q.question || '', evaluasiEscapeHtml)}</div>
                                        ${qBody}
                                    </div>`;
                            }).join('')}
                        </div>

                        <div class="flex justify-end space-x-2 pt-2 border-t border-slate-100">
                            <button type="button" onclick="closeModal()" class="px-4 py-2 bg-slate-100 rounded-xl text-xs font-bold text-slate-600">Batal</button>
                            <button type="submit" class="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-md shadow-emerald-600/10 cursor-pointer transition">
                                <i class="fa-solid fa-cloud-arrow-up"></i><span>Simpan Koreksi Esai</span>
                            </button>
                        </div>
                    </form>
                </div>
            </div>`;

        const modal = document.getElementById('modal-container');
        if (modal) {
            modal.innerHTML = modalHTML;
            if (typeof window.renderMathInElementSafely === 'function') window.renderMathInElementSafely(modal);
        }
    } catch (error) {
        console.error('[Open Koreksi Review Error]:', error);
        showToast(`Gagal memuat kunci authoritative: ${error.message || error}`, 'error');
    }
}

function saveKoreksi(e, studentId) {
    e.preventDefault();
    const classId = appState.evaluasiSelectedClassId;
    const examId = appState.evaluasiSelectedExamId;
    const st = appState.students.find(s => String(s.id) === String(studentId));
    const ex = appState.exams.find(e => String(e.id) === String(examId));
    if (!ex) return;

    const stId = st ? st.id : studentId;
    const key1 = stId + '_' + examId;
    const key2 = String(stId) + '_' + String(examId);

    const questions = getExamQuestions(ex, stId);

    const grades = appState.studentExamGrades || JSON.parse(localStorage.getItem('madrasah_student_exam_grades') || '{}') || {};
    const gradeObj = grades[key1] || grades[key2] || { essayGrades: {} };

    const essayQuestions = questions.filter(q => q.type === 'esay' || q.type === 'essay');
    const newEssayGrades = {};

    essayQuestions.forEach(q => {
        const input = document.getElementsByName(`essay-grade-${q.id}`)[0];
        if (input) {
            const val = parseFloat(input.value) || 0;
            newEssayGrades[q.id] = val;
            newEssayGrades[String(q.id)] = val;
        }
    });

    gradeObj.essayGrades = newEssayGrades;

    let essayScore = 0;
    if (essayQuestions.length > 0) {
        let sum = 0;
        essayQuestions.forEach(q => {
            sum += newEssayGrades[q.id] !== undefined ? newEssayGrades[q.id] : (newEssayGrades[String(q.id)] || 0);
        });
        essayScore = sum / essayQuestions.length;
    }
    gradeObj.essayScore = Math.round(essayScore);
    gradeObj.isGraded = true;

    const weightPg = ex.weightPg !== undefined ? ex.weightPg : 50;
    const weightEssay = ex.weightEssay !== undefined ? ex.weightEssay : 50;
    
    gradeObj.finalScore = Math.round((gradeObj.pgScore * weightPg / 100) + (gradeObj.essayScore * weightEssay / 100));

    if (!appState.studentExamGrades) appState.studentExamGrades = {};
    appState.studentExamGrades[key1] = gradeObj;
    appState.studentExamGrades[key2] = gradeObj;

    safeSetStorage('madrasah_student_exam_grades', appState.studentExamGrades);
    syncExamStateToServer({ gradesObj: { [key1]: gradeObj, [key2]: gradeObj } });

    closeModal();
    showToast('Berhasil mengoreksi dan memberikan nilai esay!', 'success');
    renderAssessmentModule(document.getElementById('view-container'), 'evaluasi', null);
}

function clickKoreksiBelum(studentId, studentName) {
    const modal = document.getElementById('modal-container');
    if (!modal) return;

    modal.innerHTML = `
        <div class="fixed inset-0 z-[999] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-fade-in">
            <div class="bg-white w-full max-w-sm rounded-3xl shadow-2xl p-6 text-center space-y-4 border border-slate-100">
                <div class="w-12 h-12 bg-purple-100 text-purple-600 rounded-2xl flex items-center justify-center mx-auto text-xl">
                    <i class="fa-solid fa-wand-magic-sparkles animate-pulse"></i>
                </div>
                <h3 class="font-bold text-slate-800 text-base">Metode Koreksi Esai</h3>
                <p class="text-xs text-slate-500 leading-relaxed">
                    Jawaban esai milik <b>${assessmentEscapeHtml(studentName)}</b> belum dikoreksi. Silakan pilih metode pengoreksian di bawah ini:
                </p>
                <div class="flex flex-col gap-2 pt-2">
                    <button type="button" id="single-auto-koreksi-non-ai-btn" class="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-2xl text-xs shadow-md shadow-emerald-600/10 transition cursor-pointer flex items-center justify-center gap-1.5" title="Mendukung Bahasa Indonesia, Arab (Harakat/Gundul), Inggris & Rumus Matematika">
                        <i class="fa-solid fa-calculator"></i><span>Auto Koreksi Non-AI (Indo / Arab / Eng / Math)</span>
                    </button>
                    <button type="button" id="single-auto-koreksi-btn" class="w-full py-3 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-2xl text-xs shadow-md shadow-purple-600/10 transition cursor-pointer flex items-center justify-center gap-1.5">
                        <i class="fa-solid fa-wand-magic-sparkles"></i><span>Auto Koreksi dengan AI (Gemini)</span>
                    </button>
                    <button type="button" id="single-manual-koreksi-btn" class="w-full py-3 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-2xl text-xs shadow transition cursor-pointer flex items-center justify-center gap-1.5">
                        <i class="fa-solid fa-pen-to-square"></i><span>Koreksi Manual / Isi Sendiri</span>
                    </button>
                    <button type="button" onclick="closeModal()" class="w-full py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-2xl text-xs transition cursor-pointer flex items-center justify-center">
                        Batal
                    </button>
                </div>
            </div>
        </div>
    `;

    const btnManual = document.getElementById('single-manual-koreksi-btn');
    if (btnManual) {
        btnManual.onclick = () => {
            closeModal();
            openKoreksiModal(studentId);
        };
    }

    const btnAutoAI = document.getElementById('single-auto-koreksi-btn');
    if (btnAutoAI) {
        btnAutoAI.onclick = () => {
            runSingleStudentAutoKoreksiAI(studentId);
        };
    }

    const btnAutoNonAI = document.getElementById('single-auto-koreksi-non-ai-btn');
    if (btnAutoNonAI) {
        btnAutoNonAI.onclick = () => {
            runSingleStudentAutoKoreksiNonAI(studentId);
        };
    }
}

async function runSingleStudentAutoKoreksiNonAI(studentId) {
    const classId = appState.evaluasiSelectedClassId;
    const examId = appState.evaluasiSelectedExamId;
    const btn = document.getElementById('single-auto-koreksi-non-ai-btn');
    let originalHtml = '';
    if (btn) {
        originalHtml = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = `<i class="fa-solid fa-spinner animate-spin"></i> Memproses...`;
    }
    showToast('Memulai koreksi otomatis esai Non-AI...', 'info');

    try {
        const res = await fetch('/api/gemini/auto-koreksi', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ classId, examId, studentId, method: 'keyword' })
        }).then(r => r.json());

        if (res && res.success) {
            showToast('Koreksi otomatis Non-AI berhasil disimpan!', 'success');
            closeModal();
            await refreshEvaluasiData(classId, examId);
        } else {
            showToast(res ? res.message : 'Gagal melakukan auto koreksi.', 'error');
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = originalHtml;
            }
        }
    } catch (err) {
        console.error('[runSingleStudentAutoKoreksiNonAI Error]:', err);
        showToast('Terjadi kesalahan saat menghubungi server.', 'error');
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = originalHtml;
        }
    }
}

async function runSingleStudentAutoKoreksiAI(studentId) {
    const classId = appState.evaluasiSelectedClassId;
    const examId = appState.evaluasiSelectedExamId;
    const btn = document.getElementById('single-auto-koreksi-btn');
    let originalHtml = '';
    if (btn) {
        originalHtml = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = `<i class="fa-solid fa-spinner animate-spin"></i> Memproses Auto Koreksi...`;
    }
    showToast('Memulai koreksi otomatis esai dengan AI...', 'info');

    try {
        const res = await fetch('/api/gemini/auto-koreksi', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ classId, examId, studentId })
        }).then(r => r.json());

        if (res && res.success) {
            showToast('Koreksi otomatis dengan AI berhasil disimpan!', 'success');
            closeModal();
            await refreshEvaluasiData(classId, examId);
        } else {
            showToast(res ? res.message : 'Gagal melakukan auto koreksi.', 'error');
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = originalHtml;
            }
        }
    } catch (err) {
        console.error('[runSingleStudentAutoKoreksiAI Error]:', err);
        showToast('Terjadi kesalahan saat menghubungi server.', 'error');
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = originalHtml;
        }
    }
}

async function refreshEvaluasiData(classId, examId) {
    showToast('Memperbarui data nilai dari server...', 'info');
    let synced = false;
    try {
        synced = await syncEvaluasiStateFromServer();
    } catch (e) {
        console.warn('Refresh error:', e);
    }
    if (classId) appState.evaluasiSelectedClassId = classId;
    if (examId) appState.evaluasiSelectedExamId = examId;
    renderAssessmentModule(document.getElementById('view-container'), 'evaluasi', examId || null);
    showToast(synced ? 'Data nilai berhasil diperbarui!' : 'Data server belum dapat diperbarui. Menampilkan cache terakhir.', synced ? 'success' : 'warning');
}


function generateNilaiEvaluasi() {
    const classId = appState.evaluasiSelectedClassId;
    const examId = appState.evaluasiSelectedExamId;
    const ex = appState.exams.find(e => String(e.id) === String(examId));
    if (!classId || !examId || !ex) return;

    showConfirmModal('Apakah Anda juga ingin menghasilkan (generate) nilai simulasi otomatis bagi siswa yang belum mengikuti ujian?', () => {
        const clsStudents = appState.students.filter(st => String(st.classId) === String(classId));
        
        if (!appState.completedExams) appState.completedExams = {};
        if (!appState.studentExamAnswers) appState.studentExamAnswers = {};
        if (!appState.studentExamGrades) appState.studentExamGrades = {};

        let changed = false;
        let simulatedCount = 0;
        let gradedCount = 0;

        clsStudents.forEach(st => {
            const key = st.id + '_' + examId;
            let questions = getExamQuestions(ex, st.id);
            
            if (!appState.completedExams[key] || !appState.studentExamAnswers[key]) {
                // Generate simulated data
                appState.completedExams[key] = true;
                
                const answers = {};
                questions.forEach(q => {
                    if (q.type === 'esay' || q.type === 'essay') {
                        if (q.question.toLowerCase().includes('rukun') || q.question.toLowerCase().includes('islam')) {
                            answers[q.id] = `Rukun shalat/rukun Islam merupakan pilar utama yang sangat krusial dalam beribadah bagi saya sebagai muslim. Menurut pandangan saya, hal ini harus dilaksanakan secara runtut, tulus, dan khusyu agar ibadah kita diridhai Allah SWT.`;
                        } else if (q.question.toLowerCase().includes('tajwid') || q.question.toLowerCase().includes('baca')) {
                            answers[q.id] = `Tajwid adalah hukum tata cara membaguskan bacaan kitab suci Al-Quran. Mempelajari ilmunya adalah fardhu kifayah, namun melafalkannya sesuai tajwid saat shalat adalah fardhu ain agar terhindar dari salah tafsir.`;
                        } else {
                            answers[q.id] = `Jawaban esay sistematis siswa ${st.name}. Melalui analisis fikih mendalam, hal ini merujuk pada ketentuan syar'i tentang syarat sah wajib suatu amalan.`;
                        }
                    } else {
                        const isCorrect = Math.random() < 0.85;
                        const correctOpt = q.correctOptionText || q.answer;
                        if (isCorrect) {
                            answers[q.id] = correctOpt;
                        } else {
                            const wrongOpts = (q.options || []).filter(o => o !== correctOpt);
                            answers[q.id] = wrongOpts.length > 0 ? wrongOpts[Math.floor(Math.random() * wrongOpts.length)] : correctOpt;
                        }
                    }
                });
                appState.studentExamAnswers[key] = answers;

                let pgQuestions = questions.filter(q => q.type !== 'esay' && q.type !== 'essay');
                let essayQuestions = questions.filter(q => q.type === 'esay' || q.type === 'essay');

                let correctPGCount = 0;
                pgQuestions.forEach(q => {
                    if (isCorrectAnswer(q, answers[q.id])) {
                        correctPGCount++;
                    }
                });

                let pgScore = pgQuestions.length > 0 ? (correctPGCount / pgQuestions.length) * 100 : 100;

                const isGraded = Math.random() < 0.5;
                const essayGrades = {};
                let essayScore = 0;

                essayQuestions.forEach(q => {
                    essayGrades[q.id] = isGraded ? Math.floor(75 + Math.random() * 21) : 0;
                });

                if (essayQuestions.length > 0) {
                    if (isGraded) {
                        const sum = Object.values(essayGrades).reduce((a, b) => a + b, 0);
                        essayScore = sum / essayQuestions.length;
                    } else {
                        essayScore = 0;
                    }
                }

                const weightPg = ex.weightPg !== undefined ? ex.weightPg : 50;
                const weightEssay = ex.weightEssay !== undefined ? ex.weightEssay : 50;

                let finalScore = null;
                if (essayQuestions.length === 0) {
                    finalScore = Math.round(pgScore);
                } else if (isGraded) {
                    finalScore = Math.round((pgScore * weightPg / 100) + (essayScore * weightEssay / 100));
                }

                appState.studentExamGrades[key] = {
                    pgScore: Math.round(pgScore),
                    essayScore: Math.round(essayScore),
                    finalScore: finalScore,
                    isGraded: essayQuestions.length > 0 ? isGraded : true,
                    correctPGCount,
                    totalPGCount: pgQuestions.length,
                    essayGrades: essayGrades
                };

                simulatedCount++;
                changed = true;
            } else {
                // For actual completed students, recalculate/ensure final score
                const gradeObj = appState.studentExamGrades[key];
                if (gradeObj && (gradeObj.finalScore === null || gradeObj.finalScore === undefined || !gradeObj.isGraded)) {
                    const weightPg = ex.weightPg !== undefined ? ex.weightPg : 50;
                    const weightEssay = ex.weightEssay !== undefined ? ex.weightEssay : 50;
                    const pgPart = gradeObj.pgScore * weightPg / 100;
                    const essayPart = (gradeObj.essayScore || 0) * weightEssay / 100;
                    gradeObj.finalScore = Math.round(pgPart + essayPart);
                    gradeObj.isGraded = true;
                    appState.studentExamGrades[key] = gradeObj;
                    gradedCount++;
                    changed = true;
                }
            }
        });

        if (changed) {
            safeSetStorage('madrasah_completed_exams', appState.completedExams);
            safeSetStorage('madrasah_student_exam_answers', appState.studentExamAnswers);
            safeSetStorage('madrasah_student_exam_grades', appState.studentExamGrades);
            syncExamStateToServer({
                completed: appState.completedExams,
                answers: appState.studentExamAnswers,
                gradesObj: appState.studentExamGrades
            });
        }

        let toastMsg = 'Berhasil memproses final score!';
        if (simulatedCount > 0 && gradedCount > 0) {
            toastMsg = `Berhasil menghasilkan ${simulatedCount} nilai simulasi & memperbarui ${gradedCount} skor final!`;
        } else if (simulatedCount > 0) {
            toastMsg = `Berhasil menghasilkan nilai simulasi untuk ${simulatedCount} siswa!`;
        } else if (gradedCount > 0) {
            toastMsg = `Berhasil memperbarui skor final untuk ${gradedCount} siswa!`;
        }
        
        showToast(toastMsg, 'success');
        renderAssessmentModule(document.getElementById('view-container'), 'evaluasi', null);
    }, () => {
        // Callback if they press cancel on simulation generation: only calculate final scores of actual finished students!
        const clsStudents = appState.students.filter(st => String(st.classId) === String(classId));
        if (!appState.studentExamGrades) appState.studentExamGrades = {};
        
        let changed = false;
        let count = 0;

        clsStudents.forEach(st => {
            const key = st.id + '_' + examId;
            const gradeObj = appState.studentExamGrades[key];
            if (gradeObj) {
                const weightPg = ex.weightPg !== undefined ? ex.weightPg : 50;
                const weightEssay = ex.weightEssay !== undefined ? ex.weightEssay : 50;

                const pgPart = gradeObj.pgScore * weightPg / 100;
                const essayPart = (gradeObj.essayScore || 0) * weightEssay / 100;

                gradeObj.finalScore = Math.round(pgPart + essayPart);
                gradeObj.isGraded = true;
                appState.studentExamGrades[key] = gradeObj;
                count++;
                changed = true;
            }
        });

        if (changed) {
            safeSetStorage('madrasah_student_exam_grades', appState.studentExamGrades);
            syncExamStateToServer({
                gradesObj: appState.studentExamGrades
            });
            showToast(`Berhasil menggenerasi final score untuk ${count} siswa yang sudah ujian!`, 'success');
            renderAssessmentModule(document.getElementById('view-container'), 'evaluasi', null);
        } else {
            showToast('Tidak ada data siswa ujian baru untuk dikalkulasi.', 'info');
        }
    });
}

function openCetakJawabanModal() {
    const classId = appState.evaluasiSelectedClassId;
    const cls = appState.classes.find(c => c.id === classId);
    if (!cls) return;

    const clsStudents = appState.students.filter(st => String(st.classId) === String(classId));
    const modal = document.getElementById('modal-container');
    modal.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
            <div class="bg-white w-full max-w-md rounded-3xl shadow-2xl p-6 space-y-4">
                <div class="flex justify-between items-center">
                    <h3 class="font-extrabold text-slate-800 text-sm uppercase tracking-wide">Cetak Lembar Jawaban</h3>
                    <button type="button" onclick="closeModal()"><i class="fa-solid fa-xmark text-slate-400"></i></button>
                </div>
                <div class="space-y-4 text-xs sm:text-sm">
                    <p class="text-slate-500 leading-relaxed text-xs">Pilih apakah Anda ingin mencetak lembar jawaban lengkap beserta kunci jawaban untuk satu siswa saja atau seluruh siswa dalam kelas ini.</p>
                    <label class="flex items-center gap-2.5 p-3 bg-emerald-50/60 border border-emerald-200 rounded-2xl cursor-pointer">
                        <input type="checkbox" id="print-include-explanation" checked class="w-4 h-4 accent-emerald-600 cursor-pointer">
                        <span class="text-xs font-semibold text-slate-700">Sertakan kunci jawaban &amp; pembahasan</span>
                    </label>
                    <p class="text-[10px] text-slate-400 leading-relaxed">Data jawaban diambil langsung dari server saat dicetak, jadi selalu sinkron dengan jawaban siswa terbaru.</p>
                    
                    <div>
                        <label class="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">Metode Cetak</label>
                        <select id="print-scope-select" class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500">
                            <option value="ALL">Cetak Seluruh Kelas (${clsStudents.length} Siswa)</option>
                            ${clsStudents.map(st => `<option value="${assessmentEscapeAttr(st.id)}">Cetak Khusus: ${assessmentEscapeHtml(st.name)}</option>`).join('')}
                        </select>
                    </div>

                    <div class="flex justify-end space-x-2 pt-2">
                        <button type="button" onclick="closeModal()" class="px-4 py-2 bg-slate-100 rounded-xl text-xs font-bold text-slate-600">Batal</button>
                        <button type="button" onclick="cetakJawabanEvaluasi()" class="px-5 py-2 bg-emerald-600 text-white rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-md shadow-emerald-600/10 cursor-pointer">
                            <i class="fa-solid fa-print"></i><span>Mulai Cetak</span>
                        </button>
                    </div>
                </div>
            </div>
        </div>
    `;
}

function updatePrintSetting(key, val) {
    if (!window.__printSettings) window.__printSettings = {};
    window.__printSettings[key] = val;
    
    // Regenerate report
    const newContent = generateReportHTML();
    window.__currentPrintPayload = newContent;
    
    // Update live preview paper
    const rawContainer = document.getElementById('raw-print-payload');
    if (rawContainer) {
        rawContainer.innerHTML = newContent;
    }
}

// EVAL_KET_TAB_SERVER_V1: jumlah keluar tab dibaca dari server, bukan dari
// memori lokal browser guru. Urutan sumber: cache refresh (live fetch
// /api/exams/:examId/monitor) -> ringkasan Evaluasi (poll 30 detik) ->
// peta Monitoring lokal (SSE/snapshot) -> localStorage. Export & cetak
// sebelumnya hanya membaca peta lokal, yang di halaman Evaluasi selalu
// kosong sehingga kolom Keterangan tidak pernah terisi walau dicentang.
function evaluasiTabCountForStudent(examId, studentId) {
    const exId = String(examId || '');
    const sId = String(studentId || '');
    if (!exId || !sId) return 0;
    const asNum = (v) => {
        const n = Number(v);
        return Number.isFinite(n) ? n : null;
    };
    const cache = (typeof appState !== 'undefined' && appState) ? appState.evaluasiTabCountsCache : null;
    if (cache && String(cache.examId) === exId && cache.byStudent &&
        (Date.now() - Number(cache.fetchedAt || 0)) < 60000) {
        const n = asNum(cache.byStudent[sId]);
        if (n !== null) return n;
    }
    const summary = (typeof appState !== 'undefined' && appState) ? appState.evaluasiMonitorSummary : null;
    if (summary && String(summary.examId) === exId && summary.studentsById) {
        const row = summary.studentsById[sId];
        if (row) {
            const n = asNum(row.tabSwitches);
            if (n !== null) return n;
        }
    }
    const local = (typeof appState !== 'undefined' && appState) ? (appState.studentTabSwitches || {}) : {};
    const k1 = sId + '_' + exId;
    const k2 = exId + '_' + sId;
    let n = asNum(local[k1]);
    if (n !== null) return n;
    n = asNum(local[k2]);
    if (n !== null) return n;
    try {
        const stored = JSON.parse(localStorage.getItem('madrasah_student_tab_switches') || '{}') || {};
        n = asNum(stored[k1]);
        if (n !== null) return n;
        n = asNum(stored[k2]);
        if (n !== null) return n;
    } catch (e) {}
    return 0;
}

function evaluasiKetText(count) {
    const n = Number(count) || 0;
    return n > 0 ? (n + 'x keluar tab') : '';
}

// EVAL_KET_TAB_SERVER_V1: centang di salah satu checkbox sudah cukup.
// Sebelumnya export membaca getElementById('evx-ket-toggle') ||
// getElementById('evx-ket-toggle-2') sehingga checkbox di modal pratinjau
// diabaikan selama checkbox header Evaluasi ada di DOM. Pilihan juga
// disimpan supaya tidak hilang setiap kali halaman di-render ulang.
function evaluasiIncludeKetColumn() {
    try {
        const a = document.getElementById('evx-ket-toggle');
        const b = document.getElementById('evx-ket-toggle-2');
        if ((a && a.checked) || (b && b.checked)) return true;
        return localStorage.getItem('madrasah_evx_ket_tab') === '1';
    } catch (e) {
        return false;
    }
}

function evaluasiSaveKetColumn(enabled) {
    try {
        localStorage.setItem('madrasah_evx_ket_tab', enabled ? '1' : '0');
    } catch (e) {}
}

function evaluasiKetColumnStored() {
    try {
        return localStorage.getItem('madrasah_evx_ket_tab') === '1';
    } catch (e) {
        return false;
    }
}

// EVAL_KET_TAB_SERVER_V1: tarik angka keluar tab terbaru dari server
// (endpoint monitor yang sama dengan poll Evaluasi). Dipanggil sebelum
// export/cetak supaya angkanya segar walau ringkasan belum ada. Gagal
// (offline/timeout) = diam-diam pakai ringkasan/peta lokal.
async function evaluasiRefreshTabCounts(examId) {
    const exId = String(examId || '');
    if (!exId || typeof fetch !== 'function') return false;
    const cache = (typeof appState !== 'undefined' && appState) ? appState.evaluasiTabCountsCache : null;
    if (cache && String(cache.examId) === exId && (Date.now() - Number(cache.fetchedAt || 0)) < 60000) return true;
    const summary = (typeof appState !== 'undefined' && appState) ? appState.evaluasiMonitorSummary : null;
    if (summary && String(summary.examId) === exId && summary.studentsById &&
        (Date.now() - Number(summary.fetchedAt || 0)) < 60000) return true;
    let timer = null;
    try {
        const timeoutP = new Promise((resolve) => { timer = setTimeout(() => resolve(null), 8000); });
        const res = await Promise.race([
            fetch(`/api/exams/${encodeURIComponent(exId)}/monitor`, { cache: 'no-store' }),
            timeoutP
        ]);
        if (timer) clearTimeout(timer);
        if (!res || !res.ok) return false;
        const data = await res.json().catch(() => null);
        if (!data || !data.success || !Array.isArray(data.students)) return false;
        const byStudent = {};
        data.students.forEach((row) => {
            if (!row || row.studentId === undefined || row.studentId === null) return;
            const n = Number(row.tabSwitches);
            if (Number.isFinite(n)) byStudent[String(row.studentId)] = n;
        });
        if (typeof appState !== 'undefined' && appState) {
            appState.evaluasiTabCountsCache = { examId: exId, fetchedAt: Date.now(), byStudent };
        }
        return true;
    } catch (e) {
        if (timer) clearTimeout(timer);
        return false;
    }
}

// EVAL_KET_TAB_SERVER_V1: gambar ulang pratinjau cetak saat checkbox
// "Ket. keluar tab" di modal diubah, supaya kolom Keterangan langsung
// terlihat sebelum Download PDF diklik. Juga samakan centang header.
function refreshPrintPreviewKet() {
    const modalCb = document.getElementById('evx-ket-toggle-2');
    const headCb = document.getElementById('evx-ket-toggle');
    if (modalCb && headCb) headCb.checked = modalCb.checked;
    if (modalCb) evaluasiSaveKetColumn(modalCb.checked);
    const newContent = generateReportHTML();
    window.__currentPrintPayload = newContent;
    const rawContainer = document.getElementById('raw-print-payload');
    if (rawContainer) {
        rawContainer.innerHTML = newContent;
    }
}

function generateReportHTML() {
    const type = window.__activePrintType;
    const params = window.__activePrintParams;
    if (!type || !params) return '';

    const settings = window.__printSettings || {};
    const classId = params.classId;
    const examId = params.examId;
    const cls = appState.classes.find(c => String(c.id) === String(classId));
    const ex = appState.exams.find(e => String(e.id) === String(examId));
    if (!cls || !ex) return '';

    const kopHTML = `
        <!-- Kop Surat Madrasah -->
        <div class="text-center border-b-4 border-double border-gray-800 pb-4 mb-6" style="text-align: center; border-bottom: 4px double #1f2937; padding-bottom: 16px; margin-bottom: 24px;">
            <h1 style="font-family: 'Plus Jakarta Sans', sans-serif; font-size: 16px; font-weight: 800; line-height: 1.25; margin: 0; text-transform: uppercase; color: #111827;">${settings.kopLine1 || ''}</h1>
            <h2 style="font-family: 'Plus Jakarta Sans', sans-serif; font-size: 20px; font-weight: 900; line-height: 1.25; margin: 4px 0 0 0; text-transform: uppercase; color: #047857;">${settings.kopLine2 || ''}</h2>
            <p style="font-family: 'Plus Jakarta Sans', sans-serif; font-size: 11px; margin: 4px 0 0 0; color: #6b7280;">${settings.kopLine3 || ''}</p>
        </div>
    `;

    const footerHTML = `
        <!-- Penutup & Tanda Tangan Guru Mapel saja (Tanpa Kepala Sekolah) -->
        <div class="flex justify-end pt-12 text-sm" style="display: flex; justify-content: flex-end; padding-top: 48px; font-size: 14px; font-family: 'Plus Jakarta Sans', sans-serif;">
            <div style="text-align: right; width: 256px;">
                <p style="margin: 0; color: #374151;">${settings.footerPlaceDate || ''}</p>
                <p style="font-weight: bold; margin: 4px 0 0 0; color: #111827;">${settings.footerRole || ''}</p>
                <div style="height: 64px;"></div>
                <p style="font-weight: bold; text-decoration: underline; margin: 0; color: #111827;">${settings.footerTeacherName || ''}</p>
                <p style="font-size: 12px; margin: 2px 0 0 0; color: #6b7280;">NIP. ${settings.footerTeacherNip || ''}</p>
            </div>
        </div>
    `;

    if (type === 'nilai') {
        const evalCols = evaluasiScoreColumns(ex);
        const includeKet = evaluasiIncludeKetColumn();
        const clsStudents = appState.students.filter(st => String(st.classId) === String(classId));
        const grades = JSON.parse(localStorage.getItem('madrasah_student_exam_grades')) || {};
        const completedMap = appState.completedExams || JSON.parse(localStorage.getItem('madrasah_completed_exams') || '{}') || {};
        const forceFinishedMap = appState.forceFinishedExams || JSON.parse(localStorage.getItem('madrasah_force_finished_exams') || '{}') || {};
        const activeSessions = appState.activeExamSessions || JSON.parse(localStorage.getItem('madrasah_active_exam_sessions') || '{}') || {};
        const storedAnswers = appState.studentExamAnswers || JSON.parse(localStorage.getItem('madrasah_student_exam_answers') || '{}') || {};

        let tableRows = clsStudents.map((st, idx) => {
            const k1 = st.id + '_' + examId;
            const k2 = String(st.id) + '_' + String(examId);
            const gradeObj = grades[k1] || grades[k2] || {};
            const isFF = Boolean(forceFinishedMap[k1] || forceFinishedMap[k2] || completedMap[k1] === 'force_finish' || completedMap[k2] === 'force_finish' || gradeObj.submissionType === 'force_finish');
            const isComp = Boolean(completedMap[k1] || completedMap[k2]) || isFF;
            const sess = activeSessions[k1] || activeSessions[k2];
            const ans = storedAnswers[k1] || storedAnswers[k2] || (sess && sess.answers);
            const isWork = !isComp && Boolean((sess && (sess.status === 'active' || (sess.timeLeft !== undefined && sess.timeLeft > 0))) || (ans && Object.keys(ans).length > 0));

            let status = 'Belum Mulai';
            if (isFF) status = 'Force Finish (Admin)';
            else if (isComp) status = 'Selesai';
            else if (isWork) status = 'Sedang Mengerjakan';

            const pgVal = gradeObj.pgScore !== undefined ? gradeObj.pgScore : '-';
            const essayVal = gradeObj.isGraded ? gradeObj.essayScore : (gradeObj.pgScore !== undefined ? 'Belum Dikoreksi' : '-');
            const finalVal = gradeObj.finalScore !== null && gradeObj.finalScore !== undefined ? gradeObj.finalScore : '-';
            const ketText = includeKet ? evaluasiKetText(evaluasiTabCountForStudent(examId, st.id)) : '';
            
            return `
                <tr style="border-bottom: 1px solid #e5e7eb;">
                    <td style="border: 1px solid #d1d5db; padding: 10px; text-align: center; font-family: monospace; color: #374151;">${idx + 1}</td>
                    <td style="border: 1px solid #d1d5db; padding: 10px; font-weight: 600; color: #111827;">${st.name}</td>
                    <td style="border: 1px solid #d1d5db; padding: 10px; text-align: center; font-family: monospace; color: #374151;">${st.nis || '-'}</td>
                    ${evalCols.showPg ? `<td style="border: 1px solid #d1d5db; padding: 10px; text-align: center; color: #374151;">${pgVal !== '-' ? pgVal + '%' : '-'}</td>` : ''}
                    ${evalCols.showEssay ? `<td style="border: 1px solid #d1d5db; padding: 10px; text-align: center; color: #374151;">${essayVal !== '-' && gradeObj.isGraded ? essayVal + '%' : essayVal}</td>` : ''}
                    <td style="border: 1px solid #d1d5db; padding: 10px; text-align: center; font-weight: bold; color: ${isFF ? '#d97706' : '#047857'}; background-color: ${isFF ? 'rgba(254, 243, 199, 0.4)' : 'rgba(236, 253, 245, 0.4)'};">${finalVal}</td>
                    ${includeKet ? `<td style="border: 1px solid #d1d5db; padding: 10px; text-align: center; color: #b91c1c; font-weight: 600;">${ketText}</td>` : ''}
                </tr>
            `;
        }).join('');

        return `
            <div style="color: #1f2937; font-family: 'Plus Jakarta Sans', sans-serif;">
                ${kopHTML}

                <!-- Judul Laporan -->
                <div style="margin-bottom: 24px;">
                    <h3 style="font-size: 16px; font-weight: bold; text-align: center; text-transform: uppercase; letter-spacing: 0.05em; color: #1f2937; margin: 0 0 12px 0;">DAFTAR NILAI CBT (COMPUTER BASED TEST)</h3>
                    <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); background-color: #f9fafb; padding: 16px; border-radius: 12px; border: 1px solid #f3f4f6; font-size: 14px; color: #4b5563;">
                        <div>
                            <p style="margin: 0 0 4px 0;"><strong>Ujian:</strong> ${assessmentEscapeHtml(ex.title)}</p>
                            <p style="margin: 0;"><strong>Mata Pelajaran:</strong> ${ex.subject}</p>
                        </div>
                        <div style="text-align: right;">
                            <p style="margin: 0 0 4px 0;"><strong>Kelas:</strong> ${cls.name}</p>
                            <p style="margin: 0;"><strong>Tanggal Cetak:</strong> ${new Date().toLocaleDateString('id-ID', { year: 'numeric', month: 'long', day: 'numeric' })}</p>
                        </div>
                    </div>
                </div>

                <!-- Tabel Nilai -->
                <table style="width: 100%; border-collapse: collapse; border: 1px solid #d1d5db; font-size: 13px; margin-bottom: 24px;">
                    <thead>
                        <tr style="background-color: #f3f4f6;">
                            <th style="border: 1px solid #d1d5db; padding: 10px; text-align: center; width: 48px; color: #374151;">No</th>
                            <th style="border: 1px solid #d1d5db; padding: 10px; text-align: left; color: #374151;">Nama Lengkap Siswa</th>
                            <th style="border: 1px solid #d1d5db; padding: 10px; text-align: center; width: 112px; color: #374151;">NIS</th>
                            ${evalCols.showPg ? `<th style="border: 1px solid #d1d5db; padding: 10px; text-align: center; width: 96px; color: #374151;">Nilai PG (${evalCols.weightPg}%)</th>` : ''}
                            ${evalCols.showEssay ? `<th style="border: 1px solid #d1d5db; padding: 10px; text-align: center; width: 112px; color: #374151;">Nilai Esay (${evalCols.weightEssay}%)</th>` : ''}
                            <th style="border: 1px solid #d1d5db; padding: 10px; text-align: center; width: 96px; background-color: #ecfdf5; color: #047857;">Nilai Akhir</th>
                            ${includeKet ? `<th style="border: 1px solid #d1d5db; padding: 10px; text-align: center; width: 128px; color: #374151;">Keterangan</th>` : ''}
                        </tr>
                    </thead>
                    <tbody>
                        ${tableRows}
                    </tbody>
                </table>

                ${footerHTML}
            </div>
        `;
    } else if (type === 'jawaban') {
        const scope = params.scope;
        const clsStudents = appState.students.filter(st => String(st.classId) === String(classId));
        const selectedIds = Array.isArray(params.selectedIds) ? new Set(params.selectedIds.map(String)) : null;
        const targetStudents = scope === 'ALL'
            ? clsStudents
            : (scope === 'SELECTED' && selectedIds
                ? clsStudents.filter(st => selectedIds.has(String(st.id)))
                : clsStudents.filter(st => String(st.id) === String(scope)));

        // Data jawaban AUTHORITATIVE dari server (cache hasil prefetch saat tombol cetak ditekan)
        const reviewCache = window.__evaluasiReviewCache || {};
        const includeExplanation = window.__printIncludeExplanation !== false;
        const grades = appState.studentExamGrades || JSON.parse(localStorage.getItem('madrasah_student_exam_grades') || '{}') || {};

        let printableHTML = '';
        let missingReviewCount = 0;

        targetStudents.forEach((st, idx) => {
            const review = reviewCache[String(st.id) + '_' + String(examId)];
            const questions = review && Array.isArray(review.questions) ? review.questions : (getExamQuestions(ex, st.id) || []);
            if (!review) missingReviewCount++;
            const studentGr = grades[st.id + '_' + examId] || grades[String(st.id) + '_' + String(examId)] || (review && review.grade) || {};

            let questionsHTML = questions.map((q, qIdx) => {
                const isEssay = q.type === 'esay' || q.type === 'essay';
                const rawUserAns = q.studentAnswer !== undefined && q.studentAnswer !== null ? q.studentAnswer : (q.answer !== undefined && q.answer !== null ? undefined : undefined);
                const studentAnsRaw = q.studentAnswer !== undefined && q.studentAnswer !== null ? q.studentAnswer : null;
                const hasAnswer = studentAnsRaw !== null && String(studentAnsRaw).trim() !== '';
                const ansVal = hasAnswer
                    ? assessmentEscapeHtml(String(studentAnsRaw))
                    : '<span style="color: #ef4444; font-style: italic;">Tidak menjawab</span>';
                const isCorrect = !isEssay && hasAnswer && q.isCorrect === true;
                const isWrong = !isEssay && hasAnswer && q.isCorrect === false;
                const essayPoints = isEssay
                    ? ((studentGr.essayGrades && (studentGr.essayGrades[q.id] !== undefined ? studentGr.essayGrades[q.id] : studentGr.essayGrades[String(q.id)])) ?? null)
                    : null;
                const keyDisplay = q.correctAnswer || q.correctOptionText || q.answer || '-';
                const explanation = q.explanation ? String(q.explanation).trim() : '';

                let optionsHtml = '';
                if (!isEssay && Array.isArray(q.options) && q.options.length > 0) {
                    const studentRaw = String(studentAnsRaw ?? '').trim();
                    const keyLetter = q.correctOptionLetter || '';
                    optionsHtml = '<div style="margin-top: 10px; display: flex; flex-direction: column; gap: 6px;">' + q.options.map((opt, oIdx) => {
                        const letter = String.fromCharCode(65 + oIdx);
                        const selected = hasAnswer && (studentRaw === String(opt).trim() || studentRaw.toUpperCase() === letter);
                        const isKey = keyLetter ? letter === keyLetter : (q.correctAnswer && String(opt).trim().toLowerCase() === String(q.correctAnswer).trim().toLowerCase());
                        let bg = '#f9fafb', border = '#e5e7eb', color = '#374151';
                        if (selected && isKey) { bg = 'rgba(236,253,245,0.9)'; border = '#34d399'; color = '#065f46'; }
                        else if (selected) { bg = 'rgba(255,241,242,0.9)'; border = '#f87171'; color = '#991b1b'; }
                        else if (isKey) { bg = 'rgba(236,253,245,0.55)'; border = '#a7f3d0'; color = '#047857'; }
                        const optImg = (q.optionImages || [])[oIdx] || '';
                        return '<div style="display: flex; align-items: center; gap: 10px; background-color: ' + bg + '; border: 1px solid ' + border + '; padding: 8px 12px; border-radius: 10px; font-size: 12px; color: ' + color + ';">' +
                            '<span style="width: 22px; height: 22px; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center; font-weight: bold; font-size: 11px; flex-shrink: 0; background-color: ' + (isKey ? '#059669' : (selected ? '#dc2626' : '#e5e7eb')) + '; color: ' + (isKey || selected ? '#fff' : '#4b5563') + ';">' + letter + '</span>' +
                            '<span style="flex: 1;">' + assessmentEscapeHtml(String(opt)) + (optImg ? '<img src="' + assessmentSafeImageSrc(optImg) + '" style="display: block; margin-top: 6px; max-height: 160px; border-radius: 8px; border: 1px solid #e5e7eb;" alt="Gambar Opsi ' + letter + '"/>' : '') + '</span>' +
                            (selected && isKey ? '<span style="font-size: 9px; font-weight: bold; color: #047857; text-transform: uppercase;">Dipilih &bull; Kunci</span>' :
                             (selected ? '<span style="font-size: 9px; font-weight: bold; color: #dc2626; text-transform: uppercase;">Dipilih</span>' :
                              (isKey ? '<span style="font-size: 9px; font-weight: bold; color: #047857; text-transform: uppercase;">Kunci</span>' : ''))) +
                        '</div>';
                    }).join('') + '</div>';
                }

                let statusBadge = '';
                if (!isEssay) {
                    if (!hasAnswer) statusBadge = '<span style="font-size: 10px; font-weight: bold; color: #dc2626; background-color: rgba(254,226,226,0.6); border: 1px solid #fca5a5; padding: 2px 10px; border-radius: 999px;">Tidak Menjawab</span>';
                    else if (isCorrect) statusBadge = '<span style="font-size: 10px; font-weight: bold; color: #047857; background-color: #ecfdf5; border: 1px solid #6ee7b7; padding: 2px 10px; border-radius: 999px;">Benar</span>';
                    else if (isWrong) statusBadge = '<span style="font-size: 10px; font-weight: bold; color: #dc2626; background-color: rgba(254,226,226,0.6); border: 1px solid #fca5a5; padding: 2px 10px; border-radius: 999px;">Salah</span>';
                } else if (essayPoints !== null && essayPoints !== undefined) {
                    statusBadge = '<span style="font-size: 10px; font-weight: bold; color: #047857; background-color: #ecfdf5; border: 1px solid #6ee7b7; padding: 2px 10px; border-radius: 999px;">Nilai: ' + essayPoints + '%</span>';
                } else if (!hasAnswer) {
                    statusBadge = '<span style="font-size: 10px; font-weight: bold; color: #dc2626; background-color: rgba(254,226,226,0.6); border: 1px solid #fca5a5; padding: 2px 10px; border-radius: 999px;">Tidak Menjawab</span>';
                } else {
                    statusBadge = '<span style="font-size: 10px; font-weight: bold; color: #92400e; background-color: rgba(254,243,199,0.6); border: 1px solid #fcd34d; padding: 2px 10px; border-radius: 999px;">Belum Dinilai</span>';
                }

                // Jawaban siswa & kunci (di bawah pilihan utk PG, atau blok teks utk esay)
                let studentAnswerBlock = '';
                if (isEssay) {
                    studentAnswerBlock = '<div style="margin-top: 10px; background-color: rgba(254,243,199,0.5); border: 1px solid #fde68a; padding: 12px; border-radius: 10px; font-size: 13px; color: #374151;">' +
                        '<strong>Jawaban Siswa:</strong>' +
                        '<p style="margin: 4px 0 0 0; white-space: pre-wrap; word-wrap: break-word;">' + ansVal + '</p></div>';
                }

                let keyBlock = '';
                if (includeExplanation) {
                    const keyLabel = isEssay ? 'Kunci Jawaban / Acuan Penilaian' : 'Kunci Jawaban';
                    keyBlock = '<div style="margin-top: 10px; background-color: rgba(209,250,229,0.5); border: 1px solid #a7f3d0; padding: 12px; border-radius: 10px; font-size: 13px; color: #047857;">' +
                        '<strong>' + keyLabel + ':</strong>' +
                        '<p style="margin: 4px 0 0 0; white-space: pre-wrap; word-wrap: break-word;">' + assessmentEscapeHtml(String(keyDisplay)) + '</p></div>';
                    if (explanation) {
                        keyBlock += '<div style="margin-top: 8px; background-color: rgba(239,246,255,0.7); border: 1px solid #bfdbfe; padding: 12px; border-radius: 10px; font-size: 13px; color: #1e40af;">' +
                            '<strong>Pembahasan:</strong>' +
                            '<p style="margin: 4px 0 0 0; white-space: pre-wrap; word-wrap: break-word;">' + assessmentEscapeHtml(explanation) + '</p></div>';
                    }
                }

                return `
                    <div style="background-color: #fff; border: 1px solid #e5e7eb; padding: 16px; border-radius: 12px; margin-bottom: 16px;">
                        <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 6px;">
                            <p style="font-weight: bold; font-size: 13px; color: #1f2937; margin: 0;">Soal No. ${qIdx + 1} (${isEssay ? 'Esay' : 'Pilihan Ganda'})</p>
                            ${statusBadge}
                        </div>
                        <div style="font-size: 13px; line-height: 1.625; color: #374151; margin: 0;">${assessmentRenderQuestionText(q.question || '')}</div>
                        ${q.imageUrl || q.image ? '<img src="' + assessmentEscapeAttr(String(q.imageUrl || q.image)) + '" style="max-width: 60%; border: 1px solid #e5e7eb; border-radius: 8px; margin-top: 8px;" />' : ''}
                        ${optionsHtml}
                        ${studentAnswerBlock}
                        ${keyBlock}
                    </div>
                `;
            }).join('');

            const nilaiAkhir = (studentGr && studentGr.finalScore !== null && studentGr.finalScore !== undefined) ? studentGr.finalScore
                : (review && review.grade && review.grade.finalScore !== null && review.grade.finalScore !== undefined) ? review.grade.finalScore
                : (review ? ((review.pgScore !== undefined) ? review.pgScore : 'Proses') : 'Proses');
            // EVAL_KET_TAB_SERVER_V1: keterangan keluar tab di lembar jawaban.
            const ketTabJawaban = evaluasiIncludeKetColumn() ? evaluasiKetText(evaluasiTabCountForStudent(examId, st.id)) : null;

            printableHTML += `
                <div class="${idx > 0 ? 'page-break mt-12' : ''}" style="color: #1f2937; font-family: 'Plus Jakarta Sans', sans-serif; margin-bottom: 48px;">
                    ${kopHTML}

                    <!-- Info Lembar Jawaban -->
                    <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); background-color: #f9fafb; padding: 16px; border-radius: 12px; border: 1px solid #f3f4f6; font-size: 13px; color: #4b5563; gap: 16px; margin-bottom: 24px;">
                        <div>
                            <p style="margin: 0 0 4px 0;"><strong>Nama Lengkap:</strong> ${st.name}</p>
                            <p style="margin: 0 0 4px 0;"><strong>NIS:</strong> ${st.nis || '-'}</p>
                            <p style="margin: 0;"><strong>Kelas / Rombel:</strong> ${cls.name}</p>
                        </div>
                        <div style="text-align: right;">
                            <p style="margin: 0 0 4px 0;"><strong>Ujian CBT:</strong> ${assessmentEscapeHtml(ex.title)}</p>
                            <p style="margin: 0 0 4px 0;"><strong>Mata Pelajaran:</strong> ${ex.subject}</p>
                            <p style="margin: 0;"><strong>Nilai Akhir:</strong> <span style="font-weight: bold; color: #047857; background-color: #ecfdf5; padding: 2px 8px; border-radius: 4px; border: 1px solid #a7f3d0;">${nilaiAkhir}</span></p>
                            ${ketTabJawaban !== null ? `<p style="margin: 4px 0 0 0;"><strong>Keluar Tab:</strong> ${ketTabJawaban || '-'}</p>` : ''}
                        </div>
                    </div>

                    <!-- Lembar Jawaban List -->
                    <div style="margin-top: 16px; margin-bottom: 24px;">
                        <h4 style="font-size: 13px; font-weight: bold; text-transform: uppercase; color: #374151; letter-spacing: 0.05em; margin: 0 0 12px 0;">Rincian Soal, Jawaban Siswa${includeExplanation ? ', Kunci & Pembahasan' : ' & Kunci'}</h4>
                        ${questionsHTML}
                    </div>

                    ${footerHTML}
                </div>
            `;
        });

        if (missingReviewCount > 0) {
            printableHTML += '<p style="font-size: 11px; color: #b45309; background-color: rgba(254,243,199,0.6); border: 1px solid #fcd34d; padding: 10px 14px; border-radius: 10px;">Catatan: jawaban ' + missingReviewCount + ' siswa tidak dapat diambil dari server dan ditampilkan dari data lokal (mungkin belum tersinkron).</p>';
        }

        return printableHTML;
    }

    return '';
}

function openDownloadPreviewModal() {
    const modalContainer = document.getElementById('modal-container');
    if (!modalContainer) return;

    modalContainer.innerHTML = `
        <div class="fixed inset-0 z-50 flex flex-col bg-slate-900/60 backdrop-blur-md p-4 sm:p-6 overflow-y-auto">
            <div class="bg-white w-full max-w-6xl mx-auto rounded-3xl shadow-2xl flex flex-col h-full max-h-[90vh] overflow-hidden border border-slate-100">
                <!-- Header -->
                <div class="bg-slate-50 px-6 py-4 border-b border-slate-200/60 flex justify-between items-center shrink-0">
                    <div>
                        <h3 class="font-extrabold text-slate-800 text-sm uppercase tracking-wide flex items-center gap-2">
                            <i class="fa-solid fa-file-pdf text-emerald-600"></i>
                            Pratinjau Unduh Laporan / Hasil CBT
                        </h3>
                        <p class="text-[10px] text-slate-400 font-semibold mt-0.5">Silakan tinjau dan sesuaikan pengaturan download sebelum mengunduh PDF.</p>
                    </div>
                    <div class="flex items-center space-x-2">
                        <label class="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 bg-white border border-slate-200 rounded-xl px-2.5 py-2 cursor-pointer select-none" title="Tambahkan kolom Keterangan: jumlah keluar tab saat ujian">
                            <input type="checkbox" id="evx-ket-toggle-2" class="w-3.5 h-3.5 text-teal-600 rounded cursor-pointer" ${evaluasiIncludeKetColumn() ? 'checked' : ''} onchange="evaluasiSaveKetColumn(this.checked); refreshPrintPreviewKet();"/>
                            <span>Ket. keluar tab</span>
                        </label>
                        <button type="button" onclick="exportNilaiExcelEvaluasi()" class="px-3.5 py-2 bg-teal-600 hover:bg-teal-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md transition cursor-pointer">
                            <i class="fa-solid fa-file-excel"></i><span>Ekspor Excel</span>
                        </button>
                        <button type="button" onclick="triggerDirectPrint()" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 shadow-md shadow-emerald-600/10 transition cursor-pointer">
                            <i class="fa-solid fa-download"></i><span>Download PDF</span>
                        </button>
                        <button type="button" onclick="closeModal()" class="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold rounded-xl text-xs transition cursor-pointer">
                            Tutup
                        </button>
                    </div>
                </div>

                <!-- Main Content (Two Columns) -->
                <div class="flex-1 flex flex-col md:flex-row overflow-hidden">
                    <!-- Left Column: Download Settings (Inputs) -->
                    <div class="w-full md:w-80 bg-slate-50 border-r border-slate-200/60 p-5 overflow-y-auto shrink-0 flex flex-col space-y-4">
                        <div class="space-y-1">
                            <h4 class="font-extrabold text-slate-700 text-xs uppercase tracking-wider flex items-center gap-1.5">
                                <i class="fa-solid fa-sliders text-indigo-500"></i>
                                Download Setting
                            </h4>
                            <p class="text-[10px] text-slate-400">Atur tulisan kop surat dan info tanda tangan dewan guru secara instan.</p>
                        </div>

                        <div class="border-t border-slate-200/60 pt-3 space-y-3">
                            <span class="text-[10px] font-extrabold text-slate-400 uppercase tracking-widest block">Bagian Kop Surat</span>
                            
                            <div>
                                <label class="block text-[9px] font-bold text-slate-500 uppercase tracking-wider mb-1">Baris 1 (Instansi/Yayasan)</label>
                                <input type="text" id="setting-kop-1" value="${window.__printSettings.kopLine1}" oninput="updatePrintSetting('kopLine1', this.value)" class="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500">
                            </div>
                            
                            <div>
                                <label class="block text-[9px] font-bold text-slate-500 uppercase tracking-wider mb-1">Baris 2 (Nama Madrasah)</label>
                                <input type="text" id="setting-kop-2" value="${window.__printSettings.kopLine2}" oninput="updatePrintSetting('kopLine2', this.value)" class="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500">
                            </div>
                            
                            <div>
                                <label class="block text-[9px] font-bold text-slate-500 uppercase tracking-wider mb-1">Baris 3 (Akreditasi/Sub-detail)</label>
                                <input type="text" id="setting-kop-3" value="${window.__printSettings.kopLine3}" oninput="updatePrintSetting('kopLine3', this.value)" class="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500">
                            </div>
                        </div>

                        <div class="border-t border-slate-200/60 pt-3 space-y-3">
                            <span class="text-[10px] font-extrabold text-slate-400 uppercase tracking-widest block">Bagian Tanda Tangan</span>
                            
                            <div>
                                <label class="block text-[9px] font-bold text-slate-500 uppercase tracking-wider mb-1">Tempat & Tanggal</label>
                                <input type="text" id="setting-footer-dated" value="${window.__printSettings.footerPlaceDate}" oninput="updatePrintSetting('footerPlaceDate', this.value)" class="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500">
                            </div>

                            <div>
                                <label class="block text-[9px] font-bold text-slate-500 uppercase tracking-wider mb-1">Jabatan Peran</label>
                                <input type="text" id="setting-footer-role" value="${window.__printSettings.footerRole}" oninput="updatePrintSetting('footerRole', this.value)" class="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500">
                            </div>

                            <div>
                                <label class="block text-[9px] font-bold text-slate-500 uppercase tracking-wider mb-1">Nama Guru Mapel</label>
                                <input type="text" id="setting-footer-name" value="${window.__printSettings.footerTeacherName}" oninput="updatePrintSetting('footerTeacherName', this.value)" class="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500">
                            </div>

                            <div>
                                <label class="block text-[9px] font-bold text-slate-500 uppercase tracking-wider mb-1">NIP Guru</label>
                                <input type="text" id="setting-footer-nip" value="${window.__printSettings.footerTeacherNip}" oninput="updatePrintSetting('footerTeacherNip', this.value)" class="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500">
                            </div>
                        </div>
                        
                        <div class="bg-indigo-50 border border-indigo-100 p-3 rounded-2xl space-y-1 mt-auto">
                            <h5 class="text-[9px] font-extrabold text-indigo-800 uppercase tracking-wider flex items-center gap-1">
                                <i class="fa-solid fa-circle-info"></i> Info Guru Mapel
                            </h5>
                            <p class="text-[9px] text-indigo-950/80 leading-relaxed font-semibold">Sistem mendeteksi guru yang ditugaskan untuk mapel ini secara otomatis. Sesuai instruksi, tanda tangan Kepala Sekolah ditiadakan.</p>
                        </div>
                    </div>

                    <!-- Right Column: Live Paper Preview -->
                    <div class="flex-1 overflow-y-auto bg-slate-100 p-4 sm:p-10" id="print-preview-content-area">
                        <div class="bg-white p-8 sm:p-16 shadow-lg rounded-xl border border-slate-200/80 max-w-3xl mx-auto text-slate-800" id="raw-print-payload">
                            <!-- Dynamic Content Rendered Here -->
                        </div>
                    </div>
                </div>
            </div>
        </div>
    `;

    // Populate initial content
    const initialContent = generateReportHTML();
    window.__currentPrintPayload = initialContent;
    const rawContainer = document.getElementById('raw-print-payload');
    if (rawContainer) {
        rawContainer.innerHTML = initialContent;
    }
}

function printHTML(content) {
    // Legacy fallback, we now use openDownloadPreviewModal() directly
    openDownloadPreviewModal();
}

function triggerDirectPrint() {
    // EVAL_KET_TAB_SERVER_V1: gambar ulang saat tombol diklik supaya
    // centang "Ket. keluar tab" yang diubah setelah modal dibuka ikut tercetak.
    const fresh = generateReportHTML();
    if (fresh) window.__currentPrintPayload = fresh;
    const content = window.__currentPrintPayload;
    if (!content) return;

    const printSectionId = 'print-section';
    const printStyleId = 'print-style';

    const oldSection = document.getElementById(printSectionId);
    if (oldSection) oldSection.remove();
    const oldStyle = document.getElementById(printStyleId);
    if (oldStyle) oldStyle.remove();

    const style = document.createElement('style');
    style.id = printStyleId;
    style.innerHTML = `
        @media print {
            body > *:not(#${printSectionId}) {
                display: none !important;
            }
            #${printSectionId} {
                display: block !important;
                position: absolute;
                left: 0;
                top: 0;
                width: 100%;
                background: white !important;
                color: black !important;
                padding: 20px !important;
            }
            .page-break {
                page-break-after: always;
                page-break-inside: avoid;
            }
        }
    `;
    document.head.appendChild(style);

    const printSection = document.createElement('div');
    printSection.id = printSectionId;
    printSection.innerHTML = content;
    document.body.appendChild(printSection);

    if (typeof window.renderMathInElementSafely === 'function') {
        window.renderMathInElementSafely(printSection);
    }

    setTimeout(() => {
        try {
            window.print();
        } catch (e) {
            console.error("Print error:", e);
            showToast("Gagal mendownload. Harap gunakan tombol 'Buka di Tab Baru' di kanan atas layar untuk hasil terbaik.", "error");
        }
        
        setTimeout(() => {
            if (printSection) printSection.remove();
            if (style) style.remove();
        }, 1000);
    }, 250);
}

function cetakNilaiEvaluasi() {
    const classId = appState.evaluasiSelectedClassId;
    const examId = appState.evaluasiSelectedExamId;
    const cls = appState.classes.find(c => String(c.id) === String(classId));
    const ex = appState.exams.find(e => String(e.id) === String(examId));
    if (!cls || !ex) return;

    window.__activePrintType = 'nilai';
    window.__activePrintParams = { classId, examId };
    // Automatic assigned teacher search
    const teacher = (appState.teachers || []).find(t => {
        const tMapels = Array.isArray(t.mapel) ? t.mapel : (t.mapel ? [t.mapel] : []);
        return tMapels.some(m => String(m).toLowerCase() === String(ex.subject).toLowerCase());
    });
    const defaultTeacherName = teacher ? teacher.name : (appState.currentUser ? appState.currentUser.name : 'Dewan Guru');
    const defaultTeacherNip = teacher ? teacher.nip : (appState.currentUser && appState.currentUser.nip ? appState.currentUser.nip : '198501012010011001');

    window.__printSettings = {
        kopLine1: "Yayasan Pendidikan Islam Madrasah",
        kopLine2: appState.settings.schoolName || "MA Al-Ukhuwah",
        kopLine3: "Status Terakreditasi A &middot; Portal Madrasah Terintegrasi",
        footerPlaceDate: `Madrasah Aliyah, ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}`,
        footerRole: "Guru Mata Pelajaran",
        footerTeacherName: defaultTeacherName,
        footerTeacherNip: defaultTeacherNip
    };

    // EVAL_KET_TAB_SERVER_V1: tarik angka keluar tab terbaru sebelum modal
    // pratinjau dibuka, supaya kolom Keterangan langsung terisi.
    evaluasiRefreshTabCounts(examId).finally(() => {
        openDownloadPreviewModal();
    });
}

async function cetakJawabanEvaluasi() {
    const scopeSelect = document.getElementById('print-scope-select');
    const scope = scopeSelect ? scopeSelect.value : 'ALL';
    const classId = appState.evaluasiSelectedClassId;
    const examId = appState.evaluasiSelectedExamId;
    const cls = appState.classes.find(c => String(c.id) === String(classId));
    const ex = appState.exams.find(e => String(e.id) === String(examId));
    if (!cls || !ex) return;

    const includeExplanation = (() => {
        const cb = document.getElementById('print-include-explanation');
        return cb ? cb.checked : true;
    })();

    closeModal();
    try {
        showToast('Mengambil jawaban terbaru dari server...', 'info');
        await evaluasiPrefetchReviews(classId, examId, scope === 'ALL'
            ? appState.students.filter(st => String(st.classId) === String(classId)).map(st => st.id)
            : [scope]);
    } catch (error) {
        console.error('[Cetak Jawaban] Gagal sinkron review:', error);
        showToast('Gagal mengambil jawaban dari server: ' + (error.message || error) + '. Menggunakan data lokal.', 'warning');
    }
    // EVAL_KET_TAB_SERVER_V1: angka keluar tab terbaru untuk keterangan di lembar jawaban.
    await evaluasiRefreshTabCounts(examId);
    window.__printIncludeExplanation = includeExplanation;

    window.__activePrintType = 'jawaban';
    window.__activePrintParams = { scope, classId, examId };

    // Automatic assigned teacher search
    const teacher = (appState.teachers || []).find(t => {
        const tMapels = Array.isArray(t.mapel) ? t.mapel : (t.mapel ? [t.mapel] : []);
        return tMapels.some(m => String(m).toLowerCase() === String(ex.subject).toLowerCase());
    });
    const defaultTeacherName = teacher ? teacher.name : (appState.currentUser ? appState.currentUser.name : 'Dewan Guru');
    const defaultTeacherNip = teacher ? teacher.nip : (appState.currentUser && appState.currentUser.nip ? appState.currentUser.nip : '198501012010011001');

    window.__printSettings = {
        kopLine1: "Yayasan Pendidikan Islam Madrasah",
        kopLine2: appState.settings.schoolName || "MA Al-Ukhuwah",
        kopLine3: "Status Terakreditasi A &middot; Portal Madrasah Terintegrasi",
        footerPlaceDate: `Madrasah Aliyah, ${new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}`,
        footerRole: "Guru Mata Pelajaran",
        footerTeacherName: defaultTeacherName,
        footerTeacherNip: defaultTeacherNip
    };

    openDownloadPreviewModal();
}

// Window Globals
window.updatePrintSetting = updatePrintSetting;
window.generateReportHTML = generateReportHTML;
window.openDownloadPreviewModal = openDownloadPreviewModal;
window.renderAssessmentModule = renderAssessmentModule;
window.openExamModal = openExamModal;
window.addExamClass = addExamClass;
window.removeExamClass = removeExamClass;
window.toggleCustomWeight = toggleCustomWeight;
window.toggleEssayCountField = toggleEssayCountField;
window.saveExam = saveExam;
window.deleteExam = deleteExam;
window.openRoomModal = openRoomModal;
window.saveRoom = saveRoom;
window.deleteRoom = deleteRoom;
window.openManageRoomModal = openManageRoomModal;
window.addStudentToRoom = addStudentToRoom;

// ROOM_UNIQUE_MEMBER_V1: id siswa yang sudah masuk ruang LAIN (bukan ruang ini)
function getRoomTakenMemberIds(room) {
    const taken = new Set();
    (appState.rooms || []).forEach(r => {
        if (String(r.id) === String(room.id)) return;
        (r.members || []).forEach(m => taken.add(String(m)));
    });
    return taken;
}

// ROOM_MEMBER_LIST_V1: HTML daftar anggota ruang — dipakai saat modal dibuka
// dan saat tambah/hapus anggota (update di tempat, modal tidak dibangun ulang).
function roomMemberListHTML(room, students) {
    const members = room.members || [];
    if (members.length === 0) {
        return `
            <div class="text-center py-6 text-xs text-slate-400">
                <i class="fa-solid fa-user-group text-xl mb-1"></i>
                <p>Belum ada anggota dalam ruang ini.</p>
            </div>
        `;
    }
    return members.map(mId => {
        const st = students.find(s => String(s.id) === String(mId)) || { name: mId, nis: '-' };
        return `
            <div class="flex justify-between items-center p-2.5 bg-slate-50 rounded-xl border text-xs">
                <div>
                    <p class="font-bold text-slate-800">${assessmentEscapeHtml(st.name)}</p>
                    <p class="text-[10px] text-slate-400">NIS: ${assessmentEscapeHtml(st.nis || '-')}</p>
                </div>
                <button type="button" onclick="removeStudentFromRoom('${room.id}', '${mId}')" class="text-rose-400 hover:text-rose-600 px-2 py-1"><i class="fa-solid fa-trash"></i></button>
            </div>
        `;
    }).join('');
}

// Update daftar anggota + hitungan di tempat tanpa membangun ulang modal,
// supaya posisi scroll modal tidak loncat setiap tambah/hapus anggota.
function renderRoomMemberList(room) {
    const listEl = document.getElementById('room-member-list');
    if (!listEl) return;
    const countEl = document.getElementById('room-member-count');
    if (countEl) countEl.textContent = String((room.members || []).length);
    const prevScroll = listEl.scrollTop;
    listEl.innerHTML = roomMemberListHTML(room, appState.students || []);
    listEl.scrollTop = prevScroll;
}

function getRoomCandidates(room) {
    const members = new Set((room.members || []).map(m => String(m)));
    // ROOM_UNIQUE_MEMBER_V1: siswa yang sudah masuk ruang LAIN tidak ditampilkan lagi
    const taken = getRoomTakenMemberIds(room);
    return (appState.students || []).filter(st => !members.has(String(st.id)) && !taken.has(String(st.id)));
}

// ROOM_UNIQUE_MEMBER_V1: centang otomatis N siswa pertama pada daftar kandidat
function applyRoomImportCount() {
    const el = document.getElementById('room-import-count');
    const n = Math.max(0, parseInt(el && el.value, 10) || 0);
    const boxes = [...document.querySelectorAll('#room-candidate-list .room-candidate-check')];
    boxes.forEach((cb, i) => { cb.checked = i < n; });
    const checkAll = document.getElementById('room-check-all');
    if (checkAll) checkAll.checked = boxes.length > 0 && boxes.every(cb => cb.checked);
}

function renderRoomCandidateList(roomId) {
    const room = (appState.rooms || []).find(r => String(r.id) === String(roomId));
    if (!room) return;
    const listEl = document.getElementById('room-candidate-list');
    if (!listEl) return;
    const classSel = document.getElementById('room-filter-class');
    const classId = classSel ? classSel.value : '';
    let candidates = getRoomCandidates(room);
    if (classId) candidates = candidates.filter(st => String(st.classId || st.class_id) === String(classId));
    // ROOM_MEMBER_LIST_V1: daftar kandidat ikut digambar ulang, tapi posisi
    // scroll-nya dipertahankan supaya tidak loncat ke atas.
    const prevScroll = listEl.scrollTop;
    if (candidates.length === 0) {
        listEl.innerHTML = `<div class="text-center py-4 text-[11px] text-slate-400">Tidak ada siswa yang bisa ditambahkan${classId ? ' di kelas ini' : ''}.</div>`;
        listEl.scrollTop = prevScroll;
        return;
    }
    listEl.innerHTML = candidates.map(st => `
        <label class="flex items-center gap-2 p-2 rounded-xl hover:bg-emerald-50 cursor-pointer text-xs">
            <input type="checkbox" class="room-candidate-check accent-emerald-600" data-student-id="${assessmentEscapeAttr(st.id)}">
            <span class="font-semibold text-slate-700">${assessmentEscapeHtml(st.name)}</span>
            <span class="text-[10px] text-slate-400">NIS: ${assessmentEscapeHtml(st.nis || '-')}</span>
        </label>
    `).join('');
    listEl.scrollTop = prevScroll;
    const checkAll = document.getElementById('room-check-all');
    if (checkAll) checkAll.checked = false;
}

function filterRoomCandidateList(roomId) {
    renderRoomCandidateList(roomId);
}

function toggleRoomCheckAll(roomId) {
    const checkAll = document.getElementById('room-check-all');
    if (!checkAll) return;
    document.querySelectorAll('#room-candidate-list .room-candidate-check').forEach(cb => { cb.checked = checkAll.checked; });
}

function addCheckedStudentsToRoom(roomId) {
    const room = (appState.rooms || []).find(r => String(r.id) === String(roomId));
    if (!room) return;
    const checked = [...document.querySelectorAll('#room-candidate-list .room-candidate-check:checked')].map(cb => cb.getAttribute('data-student-id'));
    if (checked.length === 0) {
        showToast('Centang dulu siswa yang mau dimasukkan.', 'error');
        return;
    }
    if (!room.members) room.members = [];
    // ROOM_UNIQUE_MEMBER_V1: daftar kandidat sudah menyaring ruang lain, tapi
    // periksa lagi di sini — modal bisa kedaluwarsa bila ruang diubah di tempat lain.
    const taken = getRoomTakenMemberIds(room);
    let added = 0;
    let skippedTaken = 0;
    checked.forEach(id => {
        if (taken.has(String(id))) { skippedTaken++; return; }
        if (!room.members.some(m => String(m) === String(id))) { room.members.push(id); added++; }
    });
    saveState('rooms');
    showToast(added + ' siswa berhasil dimasukkan ke ruang!' + (skippedTaken > 0 ? ` (${skippedTaken} dilewati: sudah di ruang lain.)` : ''), 'success');
    // ROOM_MEMBER_LIST_V1: update di tempat — jangan bangun ulang modal,
    // supaya scroll tidak loncat ke atas.
    renderRoomMemberList(room);
    renderRoomCandidateList(roomId);
}
window.applyRoomImportCount = applyRoomImportCount;
window.filterRoomCandidateList = filterRoomCandidateList;
window.toggleRoomCheckAll = toggleRoomCheckAll;
window.addCheckedStudentsToRoom = addCheckedStudentsToRoom;
window.removeStudentFromRoom = removeStudentFromRoom;
window.downloadRoomTemplate = downloadRoomTemplate;
window.handleRoomExcelImport = handleRoomExcelImport;
window.toggleBlockStudent = toggleBlockStudent;
window.openSendMessageModal = openSendMessageModal;
window.sendStudentExamMessage = sendStudentExamMessage;
window.openBroadcastMessageModal = openBroadcastMessageModal;
window.sendBroadcastExamMessage = sendBroadcastExamMessage;
window.dismissStudentExamMessage = dismissStudentExamMessage;
window.onMonitoringFilterChange = onMonitoringFilterChange;
window.onMonitoringPickerReset = onMonitoringPickerReset;
window.cleanupMonitoringOrphanSessions = cleanupMonitoringOrphanSessions;
window.onMonitoringExamSwitch = onMonitoringExamSwitch;
window.renderStudentCBTList = renderStudentCBTList;

function switchStudentCbtTab(tab) {
    window.__studentCbtTab = tab === 'selesai' ? 'selesai' : 'aktif';
    renderStudentCBTList(document.getElementById('view-container'));
}
window.switchStudentCbtTab = switchStudentCbtTab;
window.startStudentExam = startStudentExam;
window.saveExamAnswer = saveExamAnswer;
window.nextExamQuestion = nextExamQuestion;
window.prevExamQuestion = prevExamQuestion;
window.submitExamFinal = submitExamFinal;
window.toggleLivecamMode = toggleLivecamMode;
window.toggleStudentLivecamMode = toggleStudentLivecamMode;

// Evaluasi window globals
window.toggleEvaluasiSelectForm = toggleEvaluasiSelectForm;
window.onEvaluasiFilterChange = onEvaluasiFilterChange;
window.evaluasiToggleStudent = evaluasiToggleStudent;
window.evaluasiToggleSelectAll = evaluasiToggleSelectAll;
window.evaluasiClearSelection = evaluasiClearSelection;
window.bulkResetEvaluasiSelected = bulkResetEvaluasiSelected;
window.bulkForceFinishEvaluasiSelected = bulkForceFinishEvaluasiSelected;
window.bulkReopenEvaluasiSelected = bulkReopenEvaluasiSelected;
window.confirmBulkReopenEvaluasi = confirmBulkReopenEvaluasi;
window.bulkKoreksiEvaluasiSelected = bulkKoreksiEvaluasiSelected;
window.openPreviewJawabanEvaluasi = openPreviewJawabanEvaluasi;
window.downloadSelectedEvaluasiAnswers = downloadSelectedEvaluasiAnswers;
window.openKoreksiModal = openKoreksiModal;
window.clickKoreksiBelum = clickKoreksiBelum;
window.runSingleStudentAutoKoreksiNonAI = runSingleStudentAutoKoreksiNonAI;
window.runSingleStudentAutoKoreksiAI = runSingleStudentAutoKoreksiAI;
window.saveKoreksi = saveKoreksi;
window.generateNilaiEvaluasi = generateNilaiEvaluasi;
window.openCetakJawabanModal = openCetakJawabanModal;
window.cetakNilaiEvaluasi = cetakNilaiEvaluasi;
window.cetakJawabanEvaluasi = cetakJawabanEvaluasi;
window.triggerDirectPrint = triggerDirectPrint;

// Kartu Peserta global functions
window.updateKartuConfig = updateKartuConfig;
window.addClassToPrint = addClassToPrint;
window.removeClassFromPrint = removeClassFromPrint;
window.handleKartuImageUpload = handleKartuImageUpload;
window.cetakKartuUjian = cetakKartuUjian;



async function exportNilaiExcelEvaluasi() {
    try { await window.ensureVendor('xlsx'); } catch (_) {}
    const classId = appState.evaluasiSelectedClassId;
    const examId = appState.evaluasiSelectedExamId;
    const cls = (appState.classes || []).find(c => String(c.id) === String(classId));
    const ex = (appState.exams || []).find(e => String(e.id) === String(examId));
    if (!cls || !ex) {
        showToast('Pilih Kelas dan Jadwal Ujian terlebih dahulu.', 'warning');
        return;
    }

    // EVAL_KET_TAB_SERVER_V1: tarik angka keluar tab terbaru dari server
    // sebelum membangun baris, supaya kolom Keterangan terisi walau guru
    // tidak pernah membuka Monitoring untuk ujian ini.
    await evaluasiRefreshTabCounts(examId);

    const evalCols = evaluasiScoreColumns(ex);

    const clsStudents = (appState.students || []).filter(st => String(st.classId || st.class_id) === String(classId));
    const grades = JSON.parse(localStorage.getItem('madrasah_student_exam_grades')) || {};
    const completedMap = appState.completedExams || JSON.parse(localStorage.getItem('madrasah_completed_exams') || '{}') || {};
    const forceFinishedMap = appState.forceFinishedExams || JSON.parse(localStorage.getItem('madrasah_force_finished_exams') || '{}') || {};
    const activeSessions = appState.activeExamSessions || JSON.parse(localStorage.getItem('madrasah_active_exam_sessions') || '{}') || {};
    const storedAnswers = appState.studentExamAnswers || JSON.parse(localStorage.getItem('madrasah_student_exam_answers') || '{}') || {};

    const includeKet = evaluasiIncludeKetColumn();
    const data = clsStudents.map((st, idx) => {
        const k1 = st.id + '_' + examId;
        const k2 = String(st.id) + '_' + String(examId);
        const gradeObj = grades[k1] || grades[k2] || {};
        const isFF = Boolean(forceFinishedMap[k1] || forceFinishedMap[k2] || completedMap[k1] === 'force_finish' || completedMap[k2] === 'force_finish' || gradeObj.submissionType === 'force_finish');
        const isComp = Boolean(completedMap[k1] || completedMap[k2]) || isFF;
        const sess = activeSessions[k1] || activeSessions[k2];
        const ans = storedAnswers[k1] || storedAnswers[k2] || (sess && sess.answers);
        const isWork = !isComp && Boolean((sess && (sess.status === 'active' || (sess.timeLeft !== undefined && sess.timeLeft > 0))) || (ans && Object.keys(ans).length > 0));

        let statusStr = 'Belum Mulai';
        if (isFF) statusStr = 'Force Finish (Admin)';
        else if (isComp) statusStr = 'Selesai';
        else if (isWork) statusStr = 'Sedang Mengerjakan';

        const pgVal = gradeObj.pgScore !== undefined ? gradeObj.pgScore : '-';
        const essayVal = gradeObj.isGraded ? gradeObj.essayScore : (gradeObj.pgScore !== undefined ? 'Belum Koreksi' : '-');
        const finalVal = gradeObj.finalScore !== null && gradeObj.finalScore !== undefined ? gradeObj.finalScore : '-';

        const row = {
            'No': idx + 1,
            'NIS': st.nis || '-',
            'Nama Siswa': st.name,
            'Kelas': cls.name,
            'Mata Pelajaran': ex.subject || '-',
            'Judul Ujian': ex.title || '-',
            ...(evalCols.showPg ? { [`Nilai PG (${evalCols.weightPg}%)`]: pgVal } : {}),
            ...(evalCols.showEssay ? { [`Nilai Essay (${evalCols.weightEssay}%)`]: essayVal } : {}),
            'Nilai Akhir': finalVal
        };
        if (includeKet) {
            // EVAL_KET_TAB_SERVER_V1: angka dari server (cache/ringkasan),
            // bukan dari peta lokal browser guru yang di Evaluasi kosong.
            row['Keterangan'] = evaluasiKetText(evaluasiTabCountForStudent(examId, st.id));
        }
        return row;
    });

    if (window.XLSX) {
        const worksheet = XLSX.utils.json_to_sheet(data);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, "Hasil Evaluasi CBT");
        
        const max_width = data.reduce((w, r) => Math.max(w, String(r['Nama Siswa'] || '').length), 10);
        worksheet['!cols'] = [
            { wch: 5 }, { wch: 12 }, { wch: Math.max(max_width, 22) }, { wch: 12 }, { wch: 18 }, { wch: 22 },
            ...(evalCols.showPg ? [{ wch: 14 }] : []),
            ...(evalCols.showEssay ? [{ wch: 14 }] : []),
            { wch: 12 },
            ...(data.length && data[0]['Keterangan'] !== undefined ? [{ wch: 20 }] : [])
        ];

        XLSX.writeFile(workbook, `Nilai_Evaluasi_CBT_${cls.name}_${ex.subject || 'Ujian'}.xlsx`);
        showToast('File Excel Nilai Evaluasi berhasil diunduh!', 'success');
    } else {
        const ketOn = data.length && data[0]['Keterangan'] !== undefined;
        const csvCols = ['No', 'NIS', 'Nama Siswa', 'Kelas', 'Mata Pelajaran', 'Judul Ujian'];
        if (evalCols.showPg) csvCols.push('Nilai PG');
        if (evalCols.showEssay) csvCols.push('Nilai Essay');
        csvCols.push('Nilai Akhir');
        if (ketOn) csvCols.push('Keterangan');
        let csvContent = "data:text/csv;charset=utf-8," + csvCols.join(',') + "\n";
        data.forEach(r => {
            const cells = [r['No'], `"${r['NIS']}"`, `"${r['Nama Siswa']}"`, `"${r['Kelas']}"`, `"${r['Mata Pelajaran']}"`, `"${r['Judul Ujian']}"`];
            if (evalCols.showPg) cells.push(`"${r[`Nilai PG (${evalCols.weightPg}%)`]}"`);
            if (evalCols.showEssay) cells.push(`"${r[`Nilai Essay (${evalCols.weightEssay}%)`]}"`);
            cells.push(`"${r['Nilai Akhir']}"`);
            if (ketOn) cells.push(`"${r['Keterangan'] || ''}"`);
            csvContent += cells.join(',') + "\n";
        });
        const encodedUri = encodeURI(csvContent);
        const link = document.createElement("a");
        link.setAttribute("href", encodedUri);
        link.setAttribute("download", `Nilai_Evaluasi_CBT_${cls.name}_${ex.subject || 'Ujian'}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        showToast('File CSV Nilai Evaluasi berhasil diunduh!', 'success');
    }
}

window.openImportToHarianModal = function(classId, examId) {
    const cls = appState.classes.find(c => String(c.id) === String(classId));
    const ex = appState.exams.find(e => String(e.id) === String(examId));
    if (!cls || !ex) {
        showToast('Data kelas atau ujian tidak ditemukan!', 'error');
        return;
    }

    const clsStudents = appState.students.filter(st => String(st.classId) === String(classId));
    const grades = JSON.parse(localStorage.getItem('madrasah_student_exam_grades')) || appState.studentExamGrades || {};

    let gradedCount = 0;
    clsStudents.forEach(st => {
        const key1 = st.id + '_' + examId;
        const key2 = String(st.id) + '_' + String(examId);
        const gr = grades[key1] || grades[key2];
        if (gr && (gr.finalScore !== null && gr.finalScore !== undefined || gr.pgScore !== null && gr.pgScore !== undefined)) {
            gradedCount++;
        }
    });

    const defaultTitle = ex.title || `Nilai CBT ${ex.subject || ''}`;
    const defaultSubject = ex.subject || (appState.subjects && appState.subjects[0] ? appState.subjects[0].name : 'Mata Pelajaran');

    const modal = document.getElementById('modal-container');
    if (!modal) return;

    modal.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
            <div class="bg-white w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden border border-slate-100">
                <div class="p-6 bg-gradient-to-r from-indigo-600 to-indigo-700 text-white flex items-center justify-between">
                    <div class="flex items-center space-x-3">
                        <div class="w-10 h-10 bg-white/20 rounded-2xl flex items-center justify-center text-xl">
                            <i class="fa-solid fa-file-import"></i>
                        </div>
                        <div>
                            <h3 class="font-bold text-base">Import Nilai Evaluasi ke Nilai Harian</h3>
                            <p class="text-xs text-indigo-100">Kirim nilai hasil ujian secara otomatis ke Rekap Nilai Harian</p>
                        </div>
                    </div>
                    <button type="button" onclick="document.getElementById('modal-container').innerHTML=''" class="text-white/80 hover:text-white text-lg cursor-pointer">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>

                <div class="p-6 space-y-4 text-xs text-slate-700">
                    <div class="bg-indigo-50 border border-indigo-100 p-4 rounded-2xl space-y-2">
                        <div class="flex justify-between items-center text-indigo-900 font-semibold">
                            <span><i class="fa-solid fa-users mr-1.5 text-indigo-600"></i> Kelas: <b>${assessmentEscapeHtml(cls.name)}</b></span>
                            <span class="bg-indigo-200/80 text-indigo-800 px-2.5 py-1 rounded-xl text-[11px] font-bold">${clsStudents.length} Siswa (${gradedCount} Memiliki Nilai)</span>
                        </div>
                        <p class="text-[11px] text-indigo-700">
                            Nilai akhir dari evaluasi ujian <b>"${assessmentEscapeHtml(ex.title)}"</b> akan otomatis dimasukkan ke dalam daftar Penilaian Harian seluruh siswa kelas ${assessmentEscapeHtml(cls.name)}.
                        </p>
                    </div>

                    <div>
                        <label class="block text-xs font-bold uppercase text-slate-500 mb-1">Judul Penilaian Harian <span class="text-rose-500">*</span></label>
                        <input type="text" id="import-harian-title" value="${assessmentEscapeAttr(defaultTitle)}" placeholder="Contoh: UH 1 Bahasa Indonesia, PH Bab 2, Assesmen Sumatif 1" class="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"/>
                        <p class="text-[10px] text-slate-400 mt-1">Judul ini akan menjadi nama kolom pada tabel Rekap Nilai Harian / e-Rapor.</p>
                    </div>

                    <div>
                        <label class="block text-xs font-bold uppercase text-slate-500 mb-1">Mata Pelajaran <span class="text-rose-500">*</span></label>
                        <input type="text" id="import-harian-subject" value="${assessmentEscapeAttr(defaultSubject)}" placeholder="Contoh: Bahasa Indonesia, Matematika" class="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"/>
                    </div>
                </div>

                <div class="p-6 bg-slate-50 border-t border-slate-100 flex justify-end gap-3">
                    <button type="button" onclick="document.getElementById('modal-container').innerHTML=''" class="px-5 py-2.5 text-xs font-bold text-slate-600 bg-white border border-slate-200 rounded-2xl hover:bg-slate-100 transition cursor-pointer">
                        Batal
                    </button>
                    <button type="button" onclick="confirmImportEvaluasiToHarian(${assessmentInlineArg(classId)}, ${assessmentInlineArg(examId)})" class="px-5 py-2.5 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-md shadow-indigo-600/20 rounded-2xl transition cursor-pointer flex items-center gap-1.5">
                        <i class="fa-solid fa-check"></i><span>OK / Impor Nilai</span>
                    </button>
                </div>
            </div>
        </div>
    `;
};

window.confirmImportEvaluasiToHarian = async function(classId, examId) {
    const titleInput = document.getElementById('import-harian-title');
    const subjectInput = document.getElementById('import-harian-subject');

    const categoryTitle = titleInput ? titleInput.value.trim() : '';
    const subjectName = subjectInput ? subjectInput.value.trim() : '';

    if (!categoryTitle) {
        showToast('Judul nilai harian tidak boleh kosong!', 'error');
        return;
    }

    const cls = appState.classes.find(c => String(c.id) === String(classId));
    const ex = appState.exams.find(e => String(e.id) === String(examId));
    if (!cls || !ex) {
        showToast('Data kelas atau ujian tidak ditemukan!', 'error');
        return;
    }

    const clsStudents = appState.students.filter(st => String(st.classId) === String(classId));
    const grades = JSON.parse(localStorage.getItem('madrasah_student_exam_grades')) || appState.studentExamGrades || {};

    if (!appState.gradeCategories) {
        appState.gradeCategories = JSON.parse(localStorage.getItem('madrasah_gradeCategories') || localStorage.getItem('madrasah_grade_categories') || '["Harian 1"]');
    }
    if (!appState.gradeCategories.some(c => String(c).toLowerCase() === String(categoryTitle).toLowerCase())) {
        appState.gradeCategories.push(categoryTitle);
        if (typeof saveState === 'function') saveState('gradeCategories');
        safeSetLocalStorage('madrasah_gradeCategories', appState.gradeCategories);
        safeSetLocalStorage('madrasah_grade_categories', appState.gradeCategories);
        try {
            await fetch('/api/grade-categories', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ category: categoryTitle, gradeCategories: appState.gradeCategories })
            });
        } catch(e) {}
    }

    if (!appState.grades) {
        appState.grades = JSON.parse(localStorage.getItem('madrasah_grades')) || [];
    }

    let count = 0;
    const payloadItems = [];

    clsStudents.forEach(st => {
        const key1 = st.id + '_' + examId;
        const key2 = String(st.id) + '_' + String(examId);
        const gr = grades[key1] || grades[key2];

        let scoreVal = null;
        if (gr && gr.finalScore !== null && gr.finalScore !== undefined) {
            scoreVal = Math.round(Number(gr.finalScore));
        } else if (gr && gr.pgScore !== null && gr.pgScore !== undefined) {
            scoreVal = Math.round(Number(gr.pgScore));
        }

        if (scoreVal !== null && !isNaN(scoreVal)) {
            const finalSubject = subjectName || ex.subject || 'Mata Pelajaran';
            const activeKey = String(classId) + '_' + String(finalSubject);
            
            if (!appState.customGradeColumns) appState.customGradeColumns = {};
            if (!appState.customGradeColumns[activeKey]) appState.customGradeColumns[activeKey] = [];
            if (!appState.customGradeColumns[activeKey].some(c => String(c).toLowerCase() === String(categoryTitle).toLowerCase())) {
                appState.customGradeColumns[activeKey].push(categoryTitle);
                safeSetLocalStorage('madrasah_customGradeColumns', appState.customGradeColumns);
                if (typeof saveState === 'function') saveState('customGradeColumns');
            }

            const existingIdx = appState.grades.findIndex(g => 
                String(g.classId) === String(classId) &&
                (String(g.studentId) === String(st.id) || String(g.studentId) === String(st.nis)) &&
                String(g.subjectName || '').trim().toLowerCase() === String(finalSubject).trim().toLowerCase() &&
                String(g.category || '').trim().toLowerCase() === String(categoryTitle).trim().toLowerCase()
            );

            const gradeObj = {
                id: existingIdx >= 0 ? appState.grades[existingIdx].id : ('GRD_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6)),
                classId: String(classId),
                studentId: String(st.id),
                studentName: st.name,
                className: cls.name,
                subjectName: finalSubject,
                category: categoryTitle,
                score: scoreVal
            };

            if (existingIdx >= 0) {
                appState.grades[existingIdx] = gradeObj;
            } else {
                appState.grades.push(gradeObj);
            }

            payloadItems.push(gradeObj);
            count++;
        }
    });

    if (count === 0) {
        showToast('Tidak ada siswa dengan nilai yang siap diimpor!', 'warning');
        return;
    }

    // Update active class and subject so user immediately sees imported grades in Rekap Nilai
    appState.activeGradeClassId = String(classId);
    appState.activeGradeSubject = subjectName || ex.subject || 'ALL';
    safeSetLocalStorage('madrasah_activeGradeClassId', String(classId));
    safeSetLocalStorage('madrasah_activeGradeSubject', appState.activeGradeSubject);

    safeSetLocalStorage('madrasah_grades', appState.grades);
    if (typeof saveState === 'function') saveState('grades');

    try {
        await fetch('/api/grades', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payloadItems)
        });
    } catch(e) {}

    const modalContainer = document.getElementById('modal-container');
    if (modalContainer) modalContainer.innerHTML = '';

    showToast(`Berhasil mengimpor ${count} nilai siswa ke Nilai Harian ("${categoryTitle}") untuk ${cls.name}!`, 'success');

    // If currently on grades/nilai view, re-render
    const viewContainer = document.getElementById('view-container');
    if (viewContainer && typeof renderGradesModule === 'function' && appState.currentRoute === 'nilai') {
        renderGradesModule(viewContainer);
    }
};

window._adminPeerConnections = window._adminPeerConnections || {};
window._adminPendingCandidates = window._adminPendingCandidates || {};
window._adminRemoteStreams = window._adminRemoteStreams || {};
window._adminPeerPollIntervals = window._adminPeerPollIntervals || {};
window._globalLivecamStudentIds = window._globalLivecamStudentIds || [];
window._signalingWs = null;

// P2P_ONLY_LIVECAM_V5: Livecam runs directly browser-to-browser.
// Bound simultaneous video streams to protect proctor CPU and network bandwidth.
const MAX_P2P_LIVECAM_STREAMS = 4;

function isStudentLivecamVideoRequested(studentId) {
    const id = String(studentId);
    const explicit = appState.livecamModes && appState.livecamModes[id];
    if (explicit === 'video') return true;
    if (explicit === 'gambar') return false;
    return appState.livecamMode === 'video' && (window._globalLivecamStudentIds || []).map(String).includes(id);
}

function getRequestedLivecamStudentIds() {
    return (appState.students || []).map(st => String(st.id)).filter(id => isStudentLivecamVideoRequested(id));
}

function getOccupiedLivecamSlotIds() {
    const occupied = new Set();
    Object.entries(window._adminPeerConnections || {}).forEach(([id, pc]) => {
        if (pc && pc.connectionState !== 'closed' && pc.connectionState !== 'failed') occupied.add(String(id));
    });
    document.querySelectorAll('[id^="webrtc-video-"]').forEach(video => {
        const id = String(video.id || '').replace('webrtc-video-', '');
        if (id) occupied.add(id);
    });
    if (window._focusedStudentId && document.getElementById('focus-livecam-video')) {
        occupied.add(String(window._focusedStudentId));
    }
    return occupied;
}

function getVisibleActiveMonitorStudentIds(examId) {
    const visible = Array.from(document.querySelectorAll('[id^="monitor-card-"]'))
        .map(el => String(el.id || '').replace('monitor-card-', ''))
        .filter(Boolean);
    const sessions = appState.activeExamSessions || {};
    const completed = appState.completedExams || {};
    const forced = appState.forceFinishedExams || {};
    return visible.filter(id => {
        const key = id + '_' + String(examId);
        return Boolean(sessions[key]) && !completed[key] && !forced[key];
    });
}

function activeAdminPeerCount() {
    return Object.values(window._adminPeerConnections || {}).filter(pc =>
        pc && pc.connectionState !== 'closed' && pc.connectionState !== 'failed'
    ).length;
}

function canStartAdminPeer(studentId) {
    const id = String(studentId);
    const existing = window._adminPeerConnections && window._adminPeerConnections[id];
    if (existing && existing.connectionState !== 'closed' && existing.connectionState !== 'failed') return true;
    return activeAdminPeerCount() < MAX_P2P_LIVECAM_STREAMS;
}

function bindAdminRemoteStream(studentId, stream) {
    if (!stream) return false;
    const id = String(studentId);
    window._adminRemoteStreams[id] = stream;
    const targets = [];
    const gridVideo = document.getElementById(`webrtc-video-${id}`);
    if (gridVideo) targets.push(gridVideo);
    if (window._focusedStudentId === id) {
        const focusVideo = document.getElementById('focus-livecam-video');
        if (focusVideo) targets.push(focusVideo);
    }
    targets.forEach(video => {
        try {
            if (video.srcObject !== stream) video.srcObject = stream;
            video.muted = true;
            const playPromise = video.play();
            if (playPromise && typeof playPromise.catch === 'function') playPromise.catch(err => console.warn('WebRTC video play blocked:', err));
        } catch (err) { console.warn('Gagal memasang remote WebRTC stream:', err); }
    });
    const fallbackEl = document.getElementById(`webrtc-fallback-${id}`);
    if (fallbackEl) fallbackEl.style.opacity = '0';
    if (window._focusedStudentId === id) {
        const focusLoader = document.getElementById('focus-livecam-loader');
        if (focusLoader) focusLoader.style.display = 'none';
    }
    return targets.length > 0;
}

function startFocusLivecamStats(studentId) {
    if (window._focusStatsInterval) clearInterval(window._focusStatsInterval);
    window._focusStatsInterval = setInterval(() => {
        if (window._focusedStudentId !== String(studentId)) {
            clearInterval(window._focusStatsInterval);
            window._focusStatsInterval = null;
            return;
        }
        const video = document.getElementById('focus-livecam-video');
        const stats = document.getElementById('focus-livecam-stats');
        if (video && stats && video.videoWidth > 0) stats.innerText = `Resolusi: ${video.videoWidth}x${video.videoHeight} | P2P WebRTC`;
    }, 1500);
}

function closeAdminPeerConnection(studentId, notifyStudent = true) {
    const id = String(studentId);
    if (window._adminPeerPollIntervals && window._adminPeerPollIntervals[id]) {
        clearInterval(window._adminPeerPollIntervals[id]);
        delete window._adminPeerPollIntervals[id];
    }
    const pc = window._adminPeerConnections && window._adminPeerConnections[id];
    if (pc) {
        if (notifyStudent) { try { sendSignalingMessage(id, 'admin', { type: 'stop_stream' }); } catch (_) {} }
        try { pc.close(); } catch (_) {}
        delete window._adminPeerConnections[id];
    }
    if (window._adminPendingCandidates) delete window._adminPendingCandidates[id];
    if (window._adminRemoteStreams) delete window._adminRemoteStreams[id];
}

function closeAllAdminPeerConnections() {
    Object.keys(window._adminPeerConnections || {}).forEach(id => closeAdminPeerConnection(id, true));
}

// Helper to get WebSocket URL for signaling
function getWebSocketUrl() {
    const loc = window.location;
    let new_uri;
    if (loc.protocol === "https:") {
        new_uri = "wss:";
    } else {
        new_uri = "ws:";
    }
    new_uri += "//" + loc.host;
    return new_uri;
}

// Client-side persistent WebSocket signaling manager
window.initSignalingWebSocket = function(clientId, onSignalReceived) {
    if (window._signalingWs && window._signalingWs.readyState === 1) {
        try {
            window._signalingWs.send(JSON.stringify({ type: 'register', clientId: clientId, token: (appState.currentUser && appState.currentUser.token) || '' }));
        } catch(e){}
        return;
    }
    
    const wsUrl = getWebSocketUrl();
    console.log(`Connecting to WebRTC Signaling WebSocket: ${wsUrl} for client ${clientId}...`);
    
    try {
        const ws = new WebSocket(wsUrl);
        window._signalingWs = ws;
        
        ws.onopen = () => {
            console.log("WebRTC Signaling WebSocket connected!");
            ws.send(JSON.stringify({ type: 'register', clientId: clientId, token: (appState.currentUser && appState.currentUser.token) || '' }));
        };
        
        ws.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);
                if (data.type === 'signal') {
                    onSignalReceived(data.senderId, data.signal);
                } else if (data.type === 'exam_progress' || data.type === 'student_heartbeat' || data.type === 'exam_violation' || data.type === 'exam_finish' || data.type === 'exam_started' || data.type === 'exam_presence') {
                    if (typeof window.__onExamMonitoringEvent === 'function') {
                        window.__onExamMonitoringEvent(data);
                    }
                }
            } catch (e) {
                console.warn("WebSocket message parse error:", e);
            }
        };
        
        ws.onclose = () => {
            console.log("WebRTC Signaling WebSocket disconnected. Retrying in 4s...");
            setTimeout(() => {
                if (window._signalingWs === ws) {
                    window.initSignalingWebSocket(clientId, onSignalReceived);
                }
            }, 4000);
        };
        
        ws.onerror = (err) => {
            console.warn("WebRTC Signaling WebSocket error:", err);
        };
    } catch (err) {
        console.warn("WebRTC Signaling WebSocket initiation error:", err);
    }
};

// Unified function to send signal using WS (if connected) or HTTP POST (fallback)
function sendSignalingMessage(recipientId, senderId, signal) {
    if (window._signalingWs && window._signalingWs.readyState === 1) {
        try {
            window._signalingWs.send(JSON.stringify({
                type: 'signal',
                recipientId: recipientId,
                senderId: senderId,
                signal: signal
            }));
            return;
        } catch(e) {
            console.warn("Error sending signal over WS, falling back to HTTP", e);
        }
    }
    
    fetch('/api/exam/signaling', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipientId: recipientId, senderId: senderId, signal: signal })
    }).catch(e => {});
}

// Requirement 5: Adaptive Bitrate Stats Monitor
async function monitorAndAdaptBandwidth(pc) {
    if (!pc || pc.connectionState !== 'connected') return;
    try {
        const stats = await pc.getStats();
        let currentPacketLoss = 0;
        let rtt = 100; // default safe ms
        
        stats.forEach(report => {
            if (report.type === 'candidate-pair' && report.state === 'succeeded') {
                if (typeof report.currentRoundTripTime === 'number') {
                    rtt = report.currentRoundTripTime * 1000;
                }
            }
            if (report.type === 'remote-inbound-rtp' && report.kind === 'video') {
                if (typeof report.packetsLost === 'number') {
                    currentPacketLoss = report.packetsLost;
                }
            }
        });
        
        const senders = pc.getSenders();
        const videoSender = senders.find(s => s.track && s.track.kind === 'video');
        if (videoSender) {
            const params = videoSender.getParameters();
            if (params.encodings && params.encodings[0]) {
                const oldBitrate = params.encodings[0].maxBitrate || 300000;
                let newBitrate = oldBitrate;
                
                if (rtt > 250 || currentPacketLoss > 5) {
                    // Poor connection detected -> lower bitrate and framerate
                    newBitrate = Math.max(150000, oldBitrate - 50000);
                    params.encodings[0].maxFramerate = 8;
                    console.warn(`Adaptive Bitrate: Network Congestion! (RTT: ${rtt}ms, Loss: ${currentPacketLoss}). Drop bitrate to ${newBitrate} bps, FPS to 8.`);
                } else if (rtt < 100 && currentPacketLoss === 0) {
                    // Healthy connection -> scale up safely
                    newBitrate = Math.min(400000, oldBitrate + 50000);
                    params.encodings[0].maxFramerate = 12;
                    console.log(`Adaptive Bitrate: Network Healthy! (RTT: ${rtt}ms). Scale bitrate to ${newBitrate} bps, FPS to 12.`);
                }
                
                params.encodings[0].maxBitrate = newBitrate;
                await videoSender.setParameters(params);
            }
        }
    } catch(e) {
        console.warn("Adaptive bitrate check error:", e);
    }
}

window.applyMonitoringSnapshot = function(item) {
  if (!item || !item.studentId) return;
  const stId = String(item.studentId);
  const monitorExamId = String(appState.activeMonitoringExamId || item.examId || '');
  if (monitorExamId) {
    const stateKey = stId + '_' + monitorExamId;
    if (!appState.studentTabSwitches) appState.studentTabSwitches = {};
    if (!appState.studentOutOfTab) appState.studentOutOfTab = {};
    appState.studentTabSwitches[stateKey] = Number(item.tabSwitches || 0);
    if (item.outOfTab !== undefined) appState.studentOutOfTab[stateKey] = item.outOfTab === true || item.outOfTab === 'true';
  }

  const isForce = item.status === 'force_finished' || item.forceFinished === true || item.forceFinished === 'true';
  const isCompleted = item.status === 'completed' || isForce;

  // progress or finish
  window.updateStudentMonitoringCard({
    type: isCompleted
      ? 'exam_finish'
      : item.status === 'in_progress'
        ? 'exam_started'
        : 'monitor_snapshot',

    studentId: stId,
    examId: monitorExamId,
    answered: item.answeredCount !== undefined ? item.answeredCount : (item.answered || 0),
    total: item.totalQuestions !== undefined ? item.totalQuestions : (item.total || 0),
    forceFinished: isForce,
    isCompleted: !isForce && item.status === 'completed'
  });

  // manual blocked or auto blocked state restoration
  if (item.blocked === true || item.blocked === 'true') {
    window.updateStudentMonitoringCard({
      type: 'exam_violation',
      studentId: stId,
      examId: monitorExamId,
      tabSwitches: item.tabSwitches || 0,
      autoBlocked: true,
      completed: isCompleted
    });
  } else if ((item.tabSwitches || 0) > 0) {
    window.updateStudentMonitoringCard({
      type: 'exam_violation',
      studentId: stId,
      examId: monitorExamId,
      tabSwitches: item.tabSwitches,
      autoBlocked: false,
      completed: isCompleted
    });
  }

  // current tab state
  if (!isCompleted && item.outOfTab !== undefined) {
    window.updateStudentMonitoringCard({
      type: 'exam_presence',
      studentId: stId,
      examId: monitorExamId,
      outOfTab: item.outOfTab === true || item.outOfTab === 'true'
    });
  }
};

// Manual pull & sync for monitoring state
window.refreshMonitoringState = async function(examId, buttonEl) {
    let originalHtml = "";
    if (buttonEl) {
        originalHtml = buttonEl.innerHTML;
        buttonEl.disabled = true;
        buttonEl.innerHTML = `<i class="fa-solid fa-spinner animate-spin"></i><span>Menyinkronkan...</span>`;
    }
    try {
        const url = examId ? `/api/exams/${encodeURIComponent(examId)}/monitor` : '/api/exam-monitoring-state';
        const res = await fetch(url);
        const data = await res.json();
        if (data.success) {
            const students = Array.isArray(data.students) ? data.students : (Array.isArray(data) ? data : []);
            if (students.length > 0 && typeof window.updateStudentMonitoringCard === 'function') {
                students.forEach(item => {
                    window.applyMonitoringSnapshot(item);
                });
            }
            if (typeof showToast !== 'undefined') {
                showToast('Data monitoring berhasil disinkronkan!', 'success');
            } else if (window.showToast) {
                window.showToast('Data monitoring berhasil disinkronkan!', 'success');
            }
        }
    } catch (e) {
        console.error("Refresh monitoring error:", e);
        if (typeof showToast !== 'undefined') {
            showToast('Gagal melakukan sinkronisasi data!', 'error');
        } else if (window.showToast) {
            window.showToast('Gagal melakukan sinkronisasi data!', 'error');
        }
    } finally {
        if (buttonEl) {
            buttonEl.disabled = false;
            buttonEl.innerHTML = originalHtml;
        }
    }
};

// Background trigger for exposing local IP address by bypassing WebRTC mDNS anonymization
window.triggerAdminCameraPermissionBypass = function() {
    if (!canUseAssessmentLivecam()) {
        if (window.showToast) window.showToast('Akses kamera monitoring hanya tersedia untuk admin.', 'warning');
        return;
    }
    navigator.mediaDevices.getUserMedia({ video: true, audio: false })
        .then(stream => {
            stream.getTracks().forEach(t => t.stop());
            const btn = document.getElementById('admin-bypass-btn');
            if (btn) {
                btn.className = "px-4 py-2.5 bg-emerald-600 text-white rounded-2xl text-[10px] font-bold shadow-md flex items-center space-x-1.5 transition cursor-pointer";
                btn.innerHTML = `<i class="fa-solid fa-circle-check"></i><span>Akses IP Lokal Aktif</span>`;
            }
            showToast('Akses IP Lokal diaktifkan! Koneksi WebRTC lokal kini 100% lancar.', 'success');
        })
        .catch(err => {
            console.warn('Camera permission for local IP bypass denied:', err);
            showToast('Gagal mengaktifkan akses IP Lokal. Berikan izin kamera di browser.', 'error');
        });
};

// Requirement 3: Spotlight HD Livecam Modal Controls
window.focusStudentLivecam = function(studentId) {
    if (!canUseAssessmentLivecam()) {
        if (isTeacherMonitoringActor()) window.openTeacherStudentPhoto(studentId);
        return;
    }
    if (appState.settings?.adminLivecamEnabled === false) {
        if (window.showToast) window.showToast('Spotlight Video Live dinonaktifkan melalui Pengaturan.', 'info');
        return;
    }
    const id = String(studentId);
    const examId = String(appState.activeMonitoringExamId || '');
    const attemptKey = id + '_' + examId;
    const sessions = appState.activeExamSessions || {};
    const completed = appState.completedExams || {};
    const forced = appState.forceFinishedExams || {};
    const blocked = appState.blockedStudents || {};
    const activeFromMonitor = window._monitoringActiveAttempts && window._monitoringActiveAttempts.has(attemptKey);
    if (!examId || (!sessions[attemptKey] && !activeFromMonitor) || completed[attemptKey] || forced[attemptKey] || blocked[attemptKey]) {
        if (window.showToast) window.showToast('Video Live hanya dapat dibuka saat siswa sedang aktif mengerjakan ujian.', 'info');
        return;
    }
    if (window._focusedStudentId && String(window._focusedStudentId) !== id) {
        window.closeStudentLivecamFocus();
    }
    const reusable = window._adminRemoteStreams && window._adminRemoteStreams[id];
    const existingPc = window._adminPeerConnections && window._adminPeerConnections[id];
    if (!reusable && !existingPc && !canStartAdminPeer(id)) {
        if (window.showToast) window.showToast(`Batas ${MAX_P2P_LIVECAM_STREAMS} stream P2P aktif tercapai. Tutup salah satu kamera terlebih dahulu.`, 'warning');
        return;
    }
    const openFocus = () => _executeFocusStudentLivecam(id);
    if (typeof window.promptVideoDurationAndDeductTokens === 'function') window.promptVideoDurationAndDeductTokens(() => openFocus());
    else openFocus();
};

function _executeFocusStudentLivecam(studentId) {
    const id = String(studentId);
    const student = (appState.students || []).find(s => String(s.id) === id);
    if (!student) return;
    const fallbackSnapshot = (appState.runtimeLivecamFrames || {})[id + '_' + appState.activeMonitoringExamId];
    const fallbackPhoto = fallbackSnapshot || student.photo || student.facePhoto || student.image || student.avatar || '';
    let modal = document.getElementById('livecam-focus-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'livecam-focus-modal';
        modal.className = 'fixed inset-0 bg-slate-950/90 backdrop-blur-md z-[9999] flex items-center justify-center p-3 sm:p-6 transition-all opacity-0 pointer-events-none duration-300 overflow-y-auto';
        modal.onclick = e => { if (e.target === modal) closeStudentLivecamFocus(); };
        document.body.appendChild(modal);
    }
    if (!window._spotlightKeyHandlerAttached) {
        window._spotlightKeyHandlerAttached = true;
        window.addEventListener('keydown', e => { if (e.key === 'Escape') closeStudentLivecamFocus(); });
    }
    modal.innerHTML = `
        <div onclick="event.stopPropagation()" class="bg-slate-900 border border-white/10 rounded-3xl w-full max-w-2xl max-h-[85vh] overflow-hidden shadow-2xl relative flex flex-col my-auto">
            <div class="p-4 sm:p-5 border-b border-white/10 flex justify-between items-center bg-slate-950/80 shrink-0 z-10">
                <div class="pr-2"><h3 class="text-sm font-bold text-white flex items-center gap-2"><span class="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>Spotlight Livecam: ${assessmentEscapeHtml(student.name)}</h3><p class="text-[10px] text-slate-400 mt-0.5">WebRTC P2P langsung dari perangkat siswa — tanpa LiveKit.</p></div>
                <button onclick="closeStudentLivecamFocus()" title="Tutup Spotlight" class="w-9 h-9 rounded-full bg-rose-500/20 text-rose-300 hover:bg-rose-600 hover:text-white transition flex items-center justify-center cursor-pointer border border-rose-500/30 shrink-0"><i class="fa-solid fa-xmark text-base"></i></button>
            </div>
            <div class="relative bg-black flex items-center justify-center flex-1 min-h-[250px] max-h-[60vh] overflow-hidden"><video id="focus-livecam-video" autoplay playsinline muted class="w-full h-full max-h-[60vh] object-contain"></video><div id="focus-livecam-loader" class="absolute inset-0 flex flex-col items-center justify-center bg-slate-950 space-y-3 z-10">${fallbackPhoto ? `<img src="${assessmentSafeImageSrc(fallbackPhoto)}" alt="Snapshot fallback" class="absolute inset-0 w-full h-full object-cover opacity-70"><div class="absolute inset-0 bg-slate-950/45"></div>` : ''}<div class="relative flex flex-col items-center justify-center space-y-3"><i class="fa-solid fa-spinner fa-spin text-emerald-400 text-3xl"></i><span class="text-xs text-slate-300">Menghubungkan WebRTC P2P...</span><span class="text-[10px] text-slate-500">Menunggu perangkat siswa mengirim kamera</span></div></div></div>
            <div class="p-3 sm:p-4 bg-slate-950/90 border-t border-white/10 flex justify-between items-center text-[10px] text-slate-400 shrink-0 z-10"><span class="flex items-center gap-1.5"><i class="fa-solid fa-link text-emerald-400"></i> Direct P2P Active</span><span id="focus-livecam-stats">Resolusi: -- | P2P WebRTC</span></div>
        </div>`;
    modal.classList.remove('pointer-events-none', 'opacity-0');
    window._focusedStudentId = id;
    const existingPc = window._adminPeerConnections && window._adminPeerConnections[id];
    window._focusOwnsPeerConnection = !existingPc;
    const reusableStream = (window._adminRemoteStreams && window._adminRemoteStreams[id]) || document.getElementById(`webrtc-video-${id}`)?.srcObject || null;
    if (reusableStream) bindAdminRemoteStream(id, reusableStream);
    else {
        const pc = initAdminWebRTCForStudent(id);
        if (!pc) window._focusOwnsPeerConnection = false;
    }
    startFocusLivecamStats(id);
    setTimeout(() => {
        if (window._focusedStudentId !== id) return;
        const loaderEl = document.getElementById('focus-livecam-loader');
        if (!loaderEl || loaderEl.style.display === 'none') return;
        const snap = (appState.runtimeLivecamFrames || {})[id + '_' + appState.activeMonitoringExamId] || fallbackPhoto;
        if (snap) loaderEl.innerHTML = `<img src="${assessmentSafeImageSrc(snap)}" alt="Snapshot fallback" class="w-full h-full object-cover opacity-70"><div class="absolute inset-0 bg-slate-950/45"></div><div class="absolute bottom-4 left-1/2 -translate-x-1/2 px-3 py-1 bg-slate-900/90 text-amber-300 border border-amber-500/30 text-[10px] font-bold rounded-full">Snapshot fallback — P2P masih menghubungkan</div>`;
        else loaderEl.innerHTML = `<div class="flex flex-col items-center justify-center text-center space-y-2"><i class="fa-solid fa-video-slash text-slate-500 text-3xl"></i><span class="text-xs text-slate-300">Menunggu perangkat siswa</span><span class="text-[10px] text-slate-500">Snapshot akan tampil saat kamera siswa terhubung</span></div>`;
    }, 4000);
}

window.closeStudentLivecamFocus = function() {
    const modal = document.getElementById('livecam-focus-modal');
    if (modal) modal.classList.add('pointer-events-none', 'opacity-0');
    if (window._focusStatsInterval) { clearInterval(window._focusStatsInterval); window._focusStatsInterval = null; }
    const id = window._focusedStudentId ? String(window._focusedStudentId) : '';
    const focusVideo = document.getElementById('focus-livecam-video');
    if (focusVideo) { try { focusVideo.pause(); focusVideo.srcObject = null; } catch (_) {} }
    if (id && window._focusOwnsPeerConnection && !isStudentLivecamVideoRequested(id)) closeAdminPeerConnection(id, true);
    window._focusOwnsPeerConnection = false;
    window._focusedStudentId = null;
};

// Unified signaling answer & candidate processing
window.handleSingleIncomingSignalForAdmin = async function(studentId, pc, signal) {
    if (signal.type === 'answer') {
        if (pc.signalingState === 'have-local-offer') {
            await pc.setRemoteDescription(new RTCSessionDescription(signal));
            if (window._adminPendingCandidates[studentId]) {
                for (const cand of window._adminPendingCandidates[studentId]) {
                    try { await pc.addIceCandidate(new RTCIceCandidate(cand)); } catch(e){}
                }
                window._adminPendingCandidates[studentId] = [];
            }
        }
    } else if (signal.type === 'candidate' && signal.candidate) {
        if (pc.remoteDescription && pc.remoteDescription.type) {
            try {
                await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
            } catch(e) {}
        } else {
            window._adminPendingCandidates[studentId] = window._adminPendingCandidates[studentId] || [];
            window._adminPendingCandidates[studentId].push(signal.candidate);
        }
    }
};

window.handleSingleIncomingSignalForStudent = async function(senderId, signal, studentId) {
    // Poin 13: On-Demand Livecam - handle stop_stream when teacher closes spotlight
    if (signal && signal.type === 'stop_stream') {
        if (window._studentPeerConnections && window._studentPeerConnections[senderId]) {
            try { window._studentPeerConnections[senderId].close(); } catch(e){}
            delete window._studentPeerConnections[senderId];
        }
        window.stopStudentSnapshots();
        console.log("Spotlight modal closed by teacher: Video stream stopped on-demand.");
        return;
    }

    window._studentPeerConnections = window._studentPeerConnections || {};
    window._studentPendingCandidates = window._studentPendingCandidates || {};
    let pc = window._studentPeerConnections[senderId];
    
    if (!pc || pc.connectionState === 'closed' || pc.connectionState === 'failed') {
        const s = appState && appState.settings;
        let iceServers = [];
        const disablePublicStun = (s && s.disablePublicStun) || (window.navigator && window.navigator.onLine === false);
        if (!disablePublicStun) {
            iceServers = [
                { urls: 'stun:stun.l.google.com:19302' }, 
                { urls: 'stun:stun1.l.google.com:19302' },
                { urls: 'stun:stun2.l.google.com:19302' },
                { urls: 'stun:stun3.l.google.com:19302' },
                { urls: 'stun:stun4.l.google.com:19302' },
                { urls: 'stun:global.stun.twilio.com:3478' }
            ];
        }
        if (s && s.turnUrl) {
            iceServers.push({
                urls: s.turnUrl,
                username: s.turnUsername || '',
                credential: s.turnCredential || ''
            });
        }

        pc = new RTCPeerConnection({ iceServers: iceServers });
        window._studentPeerConnections[senderId] = pc;
        window._studentPendingCandidates[senderId] = [];

        // Start rapid 3s snapshots during the connecting phase
        window.startStudentConnectingSnapshots();

        pc.onicecandidate = (event) => {
            if (event.candidate) {
                sendSignalingMessage(senderId, String(studentId), { type: 'candidate', candidate: event.candidate });
            }
        };

        // Requirement 6: ICE Restart + Reconnect bertahap
        pc.oniceconnectionstatechange = () => {
            console.log(`Student ICE connection state: ${pc.iceConnectionState}`);
            if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
                console.log("Student WebRTC live video successfully connected! Stopping all snapshots for bandwidth efficiency.");
                window.stopStudentSnapshots();
            } else if (pc.iceConnectionState === 'disconnected') {
                console.warn(`Student P2P: ICE disconnected. Initiating ICE restart & fallback snapshots...`);
                window.startStudentConnectingSnapshots();
                try {
                    pc.restartIce();
                } catch(e){}
            } else if (pc.iceConnectionState === 'failed') {
                console.warn(`Student P2P: ICE failed. Reconnecting P2P channel & starting fallback snapshots...`);
                window.startStudentConnectingSnapshots();
                setTimeout(() => {
                    if (window._studentPeerConnections[senderId] === pc) {
                        try { pc.close(); } catch(e){}
                        delete window._studentPeerConnections[senderId];
                    }
                }, 4000);
            }
        };

        pc.onconnectionstatechange = () => {
            console.log(`Student overall connection state: ${pc.connectionState}`);
            if (pc.connectionState === 'closed') {
                console.log("WebRTC connection closed. Ensuring snapshots are stopped.");
                window.stopStudentSnapshots();
            } else if (pc.connectionState === 'failed') {
                // A failed P2P connection must keep the snapshot fallback alive
                // until a new offer succeeds or the teacher sends stop_stream.
                console.warn("WebRTC connection failed. Keeping snapshot fallback active.");
                window.startStudentConnectingSnapshots();
            }
        };

        // Setup adaptive bitrate loop
        if (window._studentAdaptiveBitrateIntervals === undefined) {
            window._studentAdaptiveBitrateIntervals = {};
        }
        if (window._studentAdaptiveBitrateIntervals[senderId]) {
            clearInterval(window._studentAdaptiveBitrateIntervals[senderId]);
        }
        window._studentAdaptiveBitrateIntervals[senderId] = setInterval(() => {
            if (window._studentPeerConnections[senderId] === pc) {
                monitorAndAdaptBandwidth(pc);
            } else {
                clearInterval(window._studentAdaptiveBitrateIntervals[senderId]);
            }
        }, 5000);
    }

    if (window.__studentWebcamStream) {
        const currentSenders = pc.getSenders();
        window.__studentWebcamStream.getTracks().forEach(track => {
            const exists = currentSenders.some(s => s.track === track);
            if (!exists) {
                try { 
                    const sender = pc.addTrack(track, window.__studentWebcamStream); 
                    // Requirement 4: Set initial P2P bitrate to 200-400 kbps (300kbps)
                    if (track.kind === 'video') {
                        setTimeout(() => {
                            try {
                                const params = sender.getParameters();
                                if (!params.encodings) params.encodings = [{}];
                                params.encodings[0].maxBitrate = 300000;
                                sender.setParameters(params);
                                console.log("Set P2P video maxBitrate to 300kbps");
                            } catch(e){}
                        }, 500);
                    }
                } catch(e){}
            }
        });
    }

    if (signal.type === 'offer') {
        try {
            await pc.setRemoteDescription(new RTCSessionDescription(signal));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            sendSignalingMessage(senderId, String(studentId), pc.localDescription);

            if (window._studentPendingCandidates[senderId]) {
                for (const cand of window._studentPendingCandidates[senderId]) {
                    try { await pc.addIceCandidate(new RTCIceCandidate(cand)); } catch(e){}
                }
                window._studentPendingCandidates[senderId] = [];
            }
        } catch(e) {
            console.warn('WebRTC offer handling err:', e);
        }
    } else if (signal.type === 'candidate' && signal.candidate) {
        if (pc.remoteDescription && pc.remoteDescription.type) {
            try {
                await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
            } catch(e) {}
        } else {
            window._studentPendingCandidates[senderId] = window._studentPendingCandidates[senderId] || [];
            window._studentPendingCandidates[senderId].push(signal.candidate);
        }
    }
};

function initAdminWebRTCForStudent(studentId) {
    if (!canUseAssessmentLivecam()) return null;
    const id = String(studentId);
    const gridVideo = document.getElementById(`webrtc-video-${id}`);
    const focusVideo = window._focusedStudentId === id ? document.getElementById('focus-livecam-video') : null;
    if (!gridVideo && !focusVideo) return null;
    const reusableStream = window._adminRemoteStreams && window._adminRemoteStreams[id];
    if (reusableStream) bindAdminRemoteStream(id, reusableStream);
    const existingPc = window._adminPeerConnections && window._adminPeerConnections[id];
    if (existingPc) {
        const failed = existingPc.connectionState === 'failed' || existingPc.connectionState === 'closed' || existingPc.iceConnectionState === 'failed';
        if (!failed) return existingPc;
        closeAdminPeerConnection(id, false);
    }
    if (!canStartAdminPeer(id)) {
        const loader = focusVideo ? document.getElementById('focus-livecam-loader') : document.getElementById(`webrtc-fallback-${id}`);
        if (loader) loader.innerHTML = `<div class="w-full h-full flex flex-col items-center justify-center text-center p-4 bg-slate-950"><i class="fa-solid fa-gauge-high text-amber-400 text-2xl mb-2"></i><span class="text-[10px] text-amber-300 font-bold">Batas ${MAX_P2P_LIVECAM_STREAMS} stream P2P aktif</span></div>`;
        return null;
    }
    window._adminPendingCandidates[id] = [];
    const settings = appState && appState.settings;
    let iceServers = [];
    const disablePublicStun = (settings && settings.disablePublicStun) || (window.navigator && window.navigator.onLine === false);
    if (!disablePublicStun) iceServers = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }, { urls: 'stun:stun2.l.google.com:19302' }, { urls: 'stun:stun3.l.google.com:19302' }, { urls: 'stun:stun4.l.google.com:19302' }, { urls: 'stun:global.stun.twilio.com:3478' }];
    if (settings && settings.turnUrl) iceServers.push({ urls: settings.turnUrl, username: settings.turnUsername || '', credential: settings.turnCredential || '' });
    const pc = new RTCPeerConnection({ iceServers });
    window._adminPeerConnections[id] = pc;
    pc.addTransceiver('video', { direction: 'recvonly' });
    let connected = false;
    pc.ontrack = event => {
        const stream = event.streams && event.streams[0];
        if (!stream) return;
        connected = true;
        bindAdminRemoteStream(id, stream);
    };
    pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
            connected = true;
            if (window._adminRemoteStreams[id]) bindAdminRemoteStream(id, window._adminRemoteStreams[id]);
        } else if (pc.iceConnectionState === 'disconnected') {
            try { pc.restartIce(); pc.createOffer({ iceRestart: true }).then(async offer => { await pc.setLocalDescription(offer); sendSignalingMessage(id, 'admin', pc.localDescription); }).catch(err => console.warn('ICE restart offer gagal:', err)); }
            catch (err) { console.warn('ICE restart gagal:', err); }
        } else if (pc.iceConnectionState === 'failed') {
            closeAdminPeerConnection(id, false);
            setTimeout(() => {
                const stillNeeded = document.getElementById(`webrtc-video-${id}`) || (window._focusedStudentId === id && document.getElementById('focus-livecam-video'));
                if (stillNeeded) initAdminWebRTCForStudent(id);
            }, 2500);
        }
    };
    pc.onicecandidate = event => { if (event.candidate) sendSignalingMessage(id, 'admin', { type: 'candidate', candidate: event.candidate }); };
    pc.createOffer().then(async offer => { await pc.setLocalDescription(offer); sendSignalingMessage(id, 'admin', pc.localDescription); }).catch(err => console.warn('Gagal membuat offer WebRTC:', err));
    setTimeout(() => {
        if (connected) return;
        const fallbackEl = document.getElementById(`webrtc-fallback-${id}`);
        const snap = (appState.runtimeLivecamFrames || {})[id + '_' + appState.activeMonitoringExamId];
        if (fallbackEl && snap) { fallbackEl.innerHTML = `<img src="${assessmentSafeImageSrc(snap)}" alt="Live Snapshot" class="w-full h-full object-cover"><div class="absolute top-2 right-2 px-2 py-0.5 bg-emerald-600/90 text-white text-[9px] font-bold rounded-full">SNAPSHOT FALLBACK</div>`; fallbackEl.style.opacity = '1'; }
    }, 3000);
    if (window._adminPeerPollIntervals[id]) clearInterval(window._adminPeerPollIntervals[id]);
    window._adminPeerPollIntervals[id] = setInterval(() => {
        const grid = document.getElementById(`webrtc-video-${id}`);
        const focus = window._focusedStudentId === id ? document.getElementById('focus-livecam-video') : null;
        if (!grid && !focus) { closeAdminPeerConnection(id, true); return; }
        if (window._adminRemoteStreams[id]) bindAdminRemoteStream(id, window._adminRemoteStreams[id]);
        if (!window._signalingWs || window._signalingWs.readyState !== 1) {
            fetch(`/api/exam/signaling?recipientId=admin&senderId=${encodeURIComponent(id)}`).then(res => res.json()).then(async data => {
                if (!data.success || !Array.isArray(data.signals)) return;
                for (const item of data.signals) if (window._adminPeerConnections[id]) await window.handleSingleIncomingSignalForAdmin(id, window._adminPeerConnections[id], item.signal);
            }).catch(() => {});
        }
    }, 1500);
    return pc;
}

// Legacy compatibility stubs: no LiveKit connection is ever created by the browser.
function isLiveKitConfigured() { return false; }
async function startAdminLiveKit() { return; }
function stopAdminLiveKit() { return; }
async function startStudentLiveKit() { return; }
function stopStudentLiveKit() { return; }



setInterval(() => {
    if (appState.lastAssessmentSubTab === 'monitoring' && appState.activeMonitoringExamId) {
        // P2P_ONLY_LIVECAM_V5: signaling is always WebSocket/HTTP + direct WebRTC.
        window.initSignalingWebSocket('admin', (senderId, signal) => {
            const id = String(senderId);
            const pc = window._adminPeerConnections && window._adminPeerConnections[id];
            if (pc) window.handleSingleIncomingSignalForAdmin(id, pc, signal);
        });
        document.querySelectorAll('[id^="webrtc-video-"]').forEach(video => {
            const id = String(video.id).replace('webrtc-video-', '');
            const stream = window._adminRemoteStreams && window._adminRemoteStreams[id];
            if (stream) bindAdminRemoteStream(id, stream);
            const pc = window._adminPeerConnections && window._adminPeerConnections[id];
            if (!pc || pc.connectionState === 'failed' || pc.connectionState === 'closed') initAdminWebRTCForStudent(id);
            const fallbackEl = document.getElementById(`webrtc-fallback-${id}`);
            if (fallbackEl) {
                const currentPc = window._adminPeerConnections && window._adminPeerConnections[id];
                const live = currentPc && (currentPc.connectionState === 'connected' || currentPc.iceConnectionState === 'connected' || currentPc.iceConnectionState === 'completed');
                if (live) fallbackEl.style.opacity = '0';
                else {
                    const snap = (appState.runtimeLivecamFrames || {})[id + '_' + appState.activeMonitoringExamId];
                    if (snap) { fallbackEl.style.opacity = '1'; if (!fallbackEl.querySelector('img')) fallbackEl.innerHTML = `<img src="${assessmentSafeImageSrc(snap)}" alt="Snapshot" class="w-full h-full object-cover opacity-80"><div class="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1 bg-slate-900/85 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold rounded-full">Menghubungkan P2P...</div>`; }
                }
            }
        });
    } else if (activeAdminPeerCount() > 0) closeAllAdminPeerConnections();
}, 3000);

// Pecah teks soal jadi segmen teks dan tabel ("• sel1 | sel2") untuk PDF.
// Aturan sama seperti qbRenderQuestionText: min. 2 baris "• ... | ..."
// berurutan = tabel, baris pertama = judul.
function assessmentSplitQuestionTextForPdf(text) {
    const lines = String(text || '').split('\n');
    const isRow = (line) => {
        const t = line.trim();
        return t.startsWith('• ') && t.indexOf(' | ') !== -1;
    };
    const segments = [];
    let i = 0;
    while (i < lines.length) {
        if (isRow(lines[i])) {
            const rows = [];
            while (i < lines.length && isRow(lines[i])) {
                rows.push(lines[i].trim().slice(2).split(' | ').map(c => c.trim()));
                i++;
            }
            if (rows.length >= 2) {
                segments.push({ kind: 'table', head: rows[0], body: rows.slice(1) });
            } else {
                segments.push({ kind: 'text', text: rows[0].join(' | ') });
            }
        } else {
            const textLines = [];
            while (i < lines.length && !isRow(lines[i])) {
                textLines.push(lines[i]);
                i++;
            }
            segments.push({ kind: 'text', text: textLines.join('\n') });
        }
    }
    return segments;
}

async function downloadStudentExamPDF(examId) {
    try { await window.ensureVendor('jspdf'); } catch (_) {}
    if (!window.jspdf) {
        showToast('Library PDF belum siap.', 'error');
        return;
    }
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();

    const st = appState.currentUser || {};
    const ex = (appState.exams || []).find(e => String(e.id) === String(examId));
    if (!ex) {
        showToast('Jadwal ujian tidak ditemukan.', 'error');
        return;
    }

    const key1 = st.id + '_' + ex.id;
    const key2 = String(st.id) + '_' + String(ex.id);
    const grades = appState.studentExamGrades || {};
    const gr = grades[key1] || grades[key2] || {};
    
    let reviewData = null;
    try {
        const reviewResponse = await fetch(`/api/exam/my-result-download?examId=${encodeURIComponent(ex.id)}`, { cache: 'no-store' });
        reviewData = await reviewResponse.json().catch(() => null);
        if (!reviewResponse.ok || !reviewData || reviewData.success !== true) {
            throw new Error(reviewData?.message || 'Gagal memuat jawaban ujian.');
        }
    } catch (error) {
        console.error('Gagal memuat data PDF hasil siswa:', error);
        showToast(error.message || 'Gagal memuat jawaban ujian.', 'error');
        return;
    }
    const questions = Array.isArray(reviewData.questions) ? reviewData.questions : [];

    // Header Sekolah / Madrasah
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.setTextColor(16, 185, 129); // Emerald-600
    doc.text((appState.settings?.schoolName || 'MADRASAH ALIYAH BISA').toUpperCase(), 14, 20);
    
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139); // slate-500
    doc.text("Laporan Hasil Ujian CBT Siswa", 14, 25);
    doc.setDrawColor(226, 232, 240); // slate-200
    doc.line(14, 28, 196, 28);

    // Detail Siswa & Ujian
    doc.setFontSize(10);
    doc.setTextColor(51, 65, 85); // slate-700
    doc.setFont("helvetica", "bold");
    doc.text("INFORMASI PESERTA & UJIAN", 14, 35);
    
    doc.setFont("helvetica", "normal");
    doc.text("Nama Siswa:", 14, 42);
    doc.setFont("helvetica", "bold");
    doc.text(String(st.name || '-'), 45, 42);

    doc.setFont("helvetica", "normal");
    doc.text("NISN / ID:", 14, 48);
    doc.setFont("helvetica", "bold");
    doc.text(String(st.username || st.id || '-'), 45, 48);

    doc.setFont("helvetica", "normal");
    doc.text("Mata Pelajaran:", 14, 54);
    doc.setFont("helvetica", "bold");
    doc.text(String(ex.subject || '-'), 45, 54);

    doc.setFont("helvetica", "normal");
    doc.text("Nama Ujian:", 105, 42);
    doc.setFont("helvetica", "bold");
    doc.text(String(ex.title || '-'), 135, 42);

    doc.setFont("helvetica", "normal");
    doc.text("Tanggal Ujian:", 105, 48);
    doc.setFont("helvetica", "bold");
    doc.text(String(ex.date || '-'), 135, 48);

    doc.setFont("helvetica", "normal");
    doc.text("Nilai Ujian:", 105, 54);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(220, 38, 38); // red-600
    // SHOW_SCORE_HIDE_V1: nilai disembunyikan guru -> jangan tulis
    // "Sedang Dikoreksi" untuk ujian yang koreksinya sudah selesai.
    const finalScoreStr = reviewData.showScore === false
        ? 'Disembunyikan Guru'
        : (reviewData.finalScore !== null && reviewData.finalScore !== undefined ? String(reviewData.finalScore) : 'Sedang Dikoreksi');
    doc.text(finalScoreStr, 135, 54);

    doc.setTextColor(51, 65, 85); // reset slate-700
    doc.line(14, 60, 196, 60);

    // List of questions and answers
    doc.setFont("helvetica", "bold");
    doc.text("DAFTAR SOAL, KUNCI, DAN HASIL KOREKSI", 14, 68);
    
    let y = 75;
    const pageHeight = doc.internal.pageSize.height;

    questions.forEach((q, idx) => {
        if (!q) return;
        
        // Calculate estimated height needed for this question block
        const rawQuestionText = String(q.question || '').replace(/<[^>]*>/g, ''); // strip HTML tags
        const questionSegments = assessmentSplitQuestionTextForPdf(rawQuestionText);
        // Nomor soal menempel di segmen pertama
        if (questionSegments.length > 0 && questionSegments[0].kind === 'text') {
            questionSegments[0].text = `${idx + 1}. ` + questionSegments[0].text;
        } else {
            questionSegments.unshift({ kind: 'text', text: `${idx + 1}.` });
        }
        const hasAutoTable = typeof doc.autoTable === 'function';
        let questionTextLineCount = 0;
        let questionTableHeight = 0;
        questionSegments.forEach(seg => {
            if (seg.kind === 'table' && hasAutoTable) {
                // Perkiraan tinggi tabel: tiap baris ~4 mm per baris teks + 4 mm padding
                const cols = Math.max(1, seg.head.length);
                const charsPerLine = Math.max(10, Math.floor((175 / cols) / 1.8));
                const rowH = (cells) => Math.max(...cells.map(c => Math.ceil(String(c).length / charsPerLine))) * 4 + 4;
                questionTableHeight += rowH(seg.head) + seg.body.reduce((s, r) => s + rowH(r), 0) + 2;
            } else if (seg.kind === 'table') {
                // Fallback tanpa plugin: baris tabel dihitung sebagai baris teks
                questionTextLineCount += doc.splitTextToSize('• ' + seg.head.join(' | '), 175).length;
                seg.body.forEach(r => { questionTextLineCount += doc.splitTextToSize('• ' + r.join(' | '), 175).length; });
            } else {
                questionTextLineCount += doc.splitTextToSize(seg.text, 175).length;
            }
        });
        
        const userAns = q.studentAnswer !== undefined && q.studentAnswer !== null && String(q.studentAnswer).trim() !== ''
            ? q.studentAnswer
            : 'Tidak dijawab';
        const correctAns = q.correctAnswer !== undefined && q.correctAnswer !== null && String(q.correctAnswer).trim() !== ''
            ? q.correctAnswer
            : '-';
        const userStatus = q.isCorrect === true ? 'Benar' : (q.isCorrect === false ? 'Salah' : 'Esai');
        const userAnsLines = doc.splitTextToSize(`Jawaban Anda: ${userAns}${q.isCorrect === null ? '' : ` (${userStatus})`}`, 175);
        const correctAnsLines = doc.splitTextToSize(`Kunci Jawaban: ${correctAns}`, 175);
        const explanationText = q.explanation ? String(q.explanation) : 'Tidak ada pembahasan.';
        const explanationLines = doc.splitTextToSize(`Pembahasan: ${explanationText}`, 175);
        const essayScoreLines = q.isCorrect === null && q.essayScore !== null && q.essayScore !== undefined
            ? doc.splitTextToSize(`Nilai Esai: ${q.essayScore}`, 175)
            : [];
        let blockHeight = (questionTextLineCount * 5) + questionTableHeight + (userAnsLines.length * 5) + (correctAnsLines.length * 5) + (explanationLines.length * 5) + (essayScoreLines.length * 5) + 14;

        if (q.options && Array.isArray(q.options) && q.options.length > 0) {
            q.options.forEach((opt, oIdx) => {
                const optLines = doc.splitTextToSize(`  - ${opt}`, 170);
                blockHeight += (optLines.length * 4.5);
                if ((q.optionImages || [])[oIdx]) blockHeight += 42;
            });
        }

        // Check page overflow
        if (y + blockHeight > pageHeight - 15) {
            doc.addPage();
            y = 20; // reset y
        }

        // Draw a light grey background card border for each question block
        doc.setDrawColor(241, 245, 249); // slate-100
        doc.setFillColor(248, 250, 252); // slate-50
        doc.rect(13, y - 4, 184, blockHeight, "F");
        
        // Write Soal
        doc.setFont("helvetica", "bold");
        doc.setFontSize(9.5);
        doc.setTextColor(30, 41, 59); // slate-800
        questionSegments.forEach(seg => {
            if (seg.kind === 'table' && hasAutoTable) {
                doc.autoTable({
                    startY: y,
                    head: [seg.head],
                    body: seg.body,
                    theme: 'grid',
                    styles: { fontSize: 8.5, cellPadding: 2, textColor: [30, 41, 59] },
                    headStyles: { fillColor: [241, 245, 249], textColor: [30, 41, 59], fontStyle: 'bold' },
                    margin: { left: 15, right: 20 },
                });
                y = doc.lastAutoTable.finalY + 2;
            } else if (seg.kind === 'table') {
                // Fallback tanpa plugin: baris tabel sebagai teks (seperti sebelumnya)
                const rows = ['• ' + seg.head.join(' | ')].concat(seg.body.map(r => '• ' + r.join(' | ')));
                rows.forEach(row => {
                    doc.splitTextToSize(row, 175).forEach(line => { doc.text(line, 15, y); y += 5; });
                });
            } else {
                doc.splitTextToSize(seg.text, 175).forEach(line => { doc.text(line, 15, y); y += 5; });
            }
        });

        // Write Options if MC
        if (q.options && Array.isArray(q.options) && q.options.length > 0) {
            doc.setFont("helvetica", "normal");
            doc.setFontSize(8.5);
            doc.setTextColor(71, 85, 105); // slate-600
            q.options.forEach((opt, oIdx) => {
                const optLetter = ['A', 'B', 'C', 'D', 'E'][oIdx] || '';
                const optLines = doc.splitTextToSize(`  [ ${optLetter} ]  ${opt}`, 170);
                optLines.forEach(optLine => {
                    doc.text(optLine, 18, y);
                    y += 4.5;
                });
                const optImg = (q.optionImages || [])[oIdx] || '';
                if (optImg && typeof optImg === 'string' && optImg.startsWith('data:image/')) {
                    try {
                        const fmt = optImg.startsWith('data:image/png') ? 'PNG' : ((optImg.indexOf('data:image/jpeg') === 0 || optImg.indexOf('data:image/jpg') === 0) ? 'JPEG' : null);
                        if (fmt) {
                            const props = doc.getImageProperties(optImg);
                            const ratio = Math.min(60 / props.width, 40 / props.height, 1);
                            const w = props.width * ratio, h = props.height * ratio;
                            if (y + h > pageHeight - 15) { doc.addPage(); y = 20; }
                            doc.addImage(optImg, fmt, 18, y, w, h);
                            y += h + 2;
                        }
                    } catch (e) { /* format gambar opsi tidak didukung di PDF, lewati */ }
                }
            });
        }

        y += 1.5;

        // Corrected details are exposed only by the guarded result-download endpoint.
        doc.setFontSize(9);
        doc.setFont("helvetica", "bold");
        if (q.isCorrect === true) doc.setTextColor(16, 185, 129);
        else if (q.isCorrect === false) doc.setTextColor(220, 38, 38);
        else doc.setTextColor(202, 138, 4);
        userAnsLines.forEach((line) => {
            doc.text(line, 15, y);
            y += 4.5;
        });

        doc.setTextColor(79, 70, 229);
        correctAnsLines.forEach((line) => {
            doc.text(line, 15, y);
            y += 4.5;
        });

        if (essayScoreLines.length > 0) {
            doc.setTextColor(5, 150, 105);
            essayScoreLines.forEach((line) => {
                doc.text(line, 15, y);
                y += 4.5;
            });
        }

        doc.setFont("helvetica", "italic");
        doc.setTextColor(100, 116, 139);
        explanationLines.forEach((line) => {
            doc.text(line, 15, y);
            y += 4.5;
        });

        y += 6; // Spacing between blocks
    });

    const safeTitle = String(ex.title).replace(/[^a-z0-9]/gi, '_').toLowerCase();
    doc.save(`hasil_ujian_${safeTitle}_${st.name || 'siswa'}.pdf`);
    showToast('Laporan hasil ujian berhasil didownload!', 'success');
}

// Automatically expose functions and state to window for global inline handlers
Object.assign(window, {
  renderAssessmentModule,
  openExamModal,
  renderExamModalForm,
  addExamClass,
  removeExamClass,
  renderExamClassChips,
  toggleCustomWeight,
  saveExam,
  deleteExam,
  renderStudentCBTList,
  startStudentExam,
  renderActiveExamScreen,
  adjustCbtFontSize,
  toggleCbtFlag,
  toggleCbtNavSheet,
  openCbtImageZoom,
  closeCbtImageZoom,
  saveExamAnswer,
  selectExamOption,
  nextExamQuestion,
  prevExamQuestion,
  submitExamFinal,
  toggleLivecamMode,
  toggleStudentLivecamMode,
  downloadStudentExamPDF,
  toggleStudentLivecamMode,
  openRoomModal,
  saveRoom,
  deleteRoom,
  openManageRoomModal,
  addStudentToRoom,
  removeStudentFromRoom,
  downloadRoomTemplate,
  handleRoomExcelImport,
  toggleBlockStudent,
  openSendMessageModal,
  sendStudentExamMessage,
  openBroadcastMessageModal,
  sendBroadcastExamMessage,
  dismissStudentExamMessage,
  onMonitoringFilterChange,
  onMonitoringPickerReset,
  cleanupMonitoringOrphanSessions,
  toggleEvaluasiSelectForm,
  onEvaluasiFilterChange,
  filterEvaluasiStudentTable,
  ensureEvaluasiDataPopulated,
  openKoreksiModal,
  saveKoreksi,
  refreshEvaluasiData,
  runSingleStudentAutoKoreksiNonAI,
  generateNilaiEvaluasi,
  resetStudentExam,
  reopenStudentExam,
  confirmReopenStudentExam,
  adminForceSubmitExam,
  confirmAdminForceSubmitExam,
  stopEvaluasiPolling,
  startEvaluasiPolling,
  confirmStudentExamSubmit,
  openCetakJawabanModal,
  updatePrintSetting,
  generateReportHTML,
  openDownloadPreviewModal,
  printHTML,
  triggerDirectPrint,
  cetakNilaiEvaluasi,
  exportNilaiExcelEvaluasi,
  openImportToHarianModal,
  confirmImportEvaluasiToHarian,
  cetakJawabanEvaluasi,
  initAdminWebRTCForStudent
});


function ensureEventHarian() {
    if (!appState.exams) appState.exams = [];
    
    let harianEvent = appState.exams.find(e => e.recordType === 'EVENT' && (e.id === 'EV_HARIAN' || String(e.title || '').toLowerCase().includes('harian')));
    if (!harianEvent) {
        harianEvent = {
            id: 'EV_HARIAN',
            recordType: 'EVENT',
            title: 'Event Harian',
            description: 'Kelompok jadwal ujian harian & asesmen reguler',
            createdAt: new Date().toISOString()
        };
        appState.exams.unshift(harianEvent);
    }
    
    let updated = false;
    const validEventIds = new Set(appState.exams.filter(e => e.recordType === 'EVENT').map(e => String(e.id)));
    
    appState.exams.forEach(ex => {
        if (ex.recordType !== 'EVENT') {
            if (!ex.eventId || !validEventIds.has(String(ex.eventId))) {
                ex.eventId = harianEvent.id;
                updated = true;
            }
        }
    });
    
    if (updated) {
        saveState('exams');
        fetch('/api/exams', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(appState.exams)
        }).catch(err => console.warn('Error syncing exams API:', err));
    }
}
window.ensureEventHarian = ensureEventHarian;

function openEventManagement(eventId) {
    appState.assessmentEventId = eventId;
    renderAssessmentModule(document.getElementById('view-container'), 'jadwal', null);
}

function openEventModal(editId = null) {
    const modal = document.getElementById('modal-container');
    if (!modal) return;
    
    let ev = null;
    if (editId) {
        ev = (appState.exams || []).find(e => String(e.id) === String(editId) && e.recordType === 'EVENT');
    }
    
    modal.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
            <div class="bg-white w-full max-w-md rounded-3xl shadow-2xl p-6 space-y-4">
                <div class="flex justify-between items-center"><h3 class="font-bold text-slate-800">${ev ? 'Edit Event Ujian' : 'Buat Event Ujian'}</h3><button type="button" onclick="closeModal()"><i class="fa-solid fa-xmark"></i></button></div>
                <form onsubmit="saveEvent(event)" class="space-y-3 text-sm">
                    <input type="hidden" id="ev-edit-id" value="${editId || ''}">
                    <div>
                        <label class="block text-xs uppercase text-slate-500 mb-1">Nama Event</label>
                        <input type="text" id="ev-title" value="${assessmentEscapeAttr(ev ? ev.title : '')}" required class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl" placeholder="Contoh: Ujian Tengah Semester Genap">
                    </div>
                    <div>
                        <label class="block text-xs uppercase text-slate-500 mb-1">Deskripsi (Opsional)</label>
                        <textarea id="ev-desc" class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl" rows="3" placeholder="Contoh: Event untuk seluruh ujian mapel di UTS genap">${assessmentEscapeHtml(ev ? (ev.description || '') : '')}</textarea>
                    </div>
                    <div class="pt-2">
                        <button type="submit" class="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-2xl shadow transition">Simpan Event</button>
                    </div>
                </form>
            </div>
        </div>
    `;
}

function saveEvent(e) {
    e.preventDefault();
    const editId = document.getElementById('ev-edit-id').value;
    const title = document.getElementById('ev-title').value;
    const desc = document.getElementById('ev-desc').value;
    
    if (!appState.exams) appState.exams = [];
    
    if (editId) {
        const idx = appState.exams.findIndex(ex => String(ex.id) === String(editId));
        if (idx !== -1) {
            appState.exams[idx].title = title;
            appState.exams[idx].description = desc;
        }
    } else {
        appState.exams.push({
            id: 'EV' + Date.now(),
            recordType: 'EVENT',
            title: title,
            description: desc,
            createdAt: new Date().toISOString()
        });
    }
    
    saveState('exams');
    fetch('/api/exams', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(appState.exams)
    }).catch(err => console.warn('Error syncing exams API:', err));
    
    closeModal();
    renderAssessmentModule(document.getElementById('view-container'), 'jadwal', null);
}

window.openEventManagement = openEventManagement;
window.openEventModal = openEventModal;
window.saveEvent = saveEvent;

function getAttendanceSettings() {
    let saved = null;
    try {
        saved = JSON.parse(localStorage.getItem('madrasah_attendance_settings') || '{}');
    } catch(e) {}
    
    const settings = appState.settings || {};
    return {
        kopLine1: saved?.kopLine1 || settings.kopLine1 || 'KEMENTERIAN AGAMA REPUBLIK INDONESIA',
        kopLine2: saved?.kopLine2 || settings.schoolName || 'MADRASAH ALIYAH / TSANAWIYAH',
        kopLine3: saved?.kopLine3 || (settings.schoolAddress ? settings.schoolAddress + (settings.schoolPhone ? ' | Telp: ' + settings.schoolPhone : '') : 'Status Terakreditasi A - Portal CBT Madrasah'),
        docTitle: saved?.docTitle || 'DAFTAR HADIR PESERTA ASESMEN / UJIAN',
        subTitle: saved?.subTitle || ('TAHUN AJARAN ' + (settings.academicYear || '2025/2026')),
        examEvent: saved?.examEvent || 'Asesmen Madrasah Berbasis Komputer (CBT)',
        examSession: saved?.examSession || 'Sesi 1 (07:30 - 09:30 WIB)',
        examDate: saved?.examDate || new Date().toLocaleDateString('id-ID', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }),
        subjectName: saved?.subjectName || '',
        showLogo: saved?.showLogo !== undefined ? saved.showLogo : true,
        logoUrl: saved?.logoUrl || (window.kartuPesertaConfig?.logoKiri || ''),
        supervisorName: saved?.supervisorName || (appState.currentUser?.name || 'Pengawas Ruang, S.Pd'),
        supervisorNip: saved?.supervisorNip || '19800101 200501 1 001',
        supervisor2Name: saved?.supervisor2Name || '',
        supervisor2Nip: saved?.supervisor2Nip || '',
        proctorName: saved?.proctorName || 'Proktor CBT, S.Kom',
        proctorNip: saved?.proctorNip || '19850202 201001 1 002',
        cityDate: saved?.cityDate || ((settings.city || 'Madrasah') + ', ' + new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }))
    };
}

function saveAttendanceSettingsFromUI() {
    const config = {
        kopLine1: document.getElementById('att-kop1')?.value || '',
        kopLine2: document.getElementById('att-kop2')?.value || '',
        kopLine3: document.getElementById('att-kop3')?.value || '',
        docTitle: document.getElementById('att-doc-title')?.value || '',
        subTitle: document.getElementById('att-sub-title')?.value || '',
        examEvent: document.getElementById('att-exam-event')?.value || '',
        examSession: document.getElementById('att-session')?.value || '',
        examDate: document.getElementById('att-exam-date')?.value || '',
        subjectName: document.getElementById('att-subject')?.value || '',
        showLogo: document.getElementById('att-show-logo')?.checked ?? true,
        logoUrl: document.getElementById('att-logo-url')?.value || '',
        supervisorName: document.getElementById('att-spv-name')?.value || '',
        supervisorNip: document.getElementById('att-spv-nip')?.value || '',
        supervisor2Name: document.getElementById('att-spv2-name')?.value || '',
        supervisor2Nip: document.getElementById('att-spv2-nip')?.value || '',
        proctorName: document.getElementById('att-proctor-name')?.value || '',
        proctorNip: document.getElementById('att-proctor-nip')?.value || '',
        cityDate: document.getElementById('att-city-date')?.value || ''
    };
    
    safeSetStorage('madrasah_attendance_settings', config);
    return config;
}

function handleAttendanceLogoUpload(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function(evt) {
        const base64 = evt.target.result;
        const inputUrl = document.getElementById('att-logo-url');
        if (inputUrl) inputUrl.value = base64;
        const preview = document.getElementById('att-logo-preview');
        if (preview) {
            preview.src = base64;
            preview.classList.remove('hidden');
        }
        showToast('Logo berhasil diunggah!', 'success');
    };
    reader.readAsDataURL(file);
}

function openAttendanceModal(roomId) {
    const room = (appState.rooms || []).find(r => String(r.id) === String(roomId));
    if (!room) {
        showToast('Ruang ujian tidak ditemukan.', 'error');
        return;
    }

    const config = getAttendanceSettings();
    const modal = document.getElementById('modal-container');
    if (!modal) return;
    
    const subjects = appState.subjects || [];

    modal.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto">
            <div class="bg-white w-full max-w-4xl rounded-3xl shadow-2xl p-6 space-y-5 my-6 max-h-[92vh] overflow-y-auto">
                <div class="flex justify-between items-center border-b pb-4">
                    <div class="flex items-center gap-3">
                        <div class="w-10 h-10 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center text-lg font-bold">
                            <i class="fa-solid fa-print"></i>
                        </div>
                        <div>
                            <h3 class="font-extrabold text-slate-800 text-base sm:text-lg">Pengaturan Cetak Daftar Hadir Ujian</h3>
                            <p class="text-xs text-slate-400">Ruang: <b class="text-slate-700">${room.name}</b> (${(room.members || []).length} Anggota Peserta)</p>
                        </div>
                    </div>
                    <button type="button" onclick="closeModal()" class="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition"><i class="fa-solid fa-xmark"></i></button>
                </div>

                <div class="grid grid-cols-1 lg:grid-cols-2 gap-5 text-xs sm:text-sm">
                    <!-- KOLOM 1: KOP & IDENTITAS MADRASAH -->
                    <div class="bg-slate-50 p-4 sm:p-5 rounded-2xl border border-slate-200/80 space-y-3.5">
                        <div class="flex items-center justify-between border-b pb-2">
                            <h4 class="font-bold text-slate-700 uppercase tracking-wider text-xs flex items-center gap-2">
                                <i class="fa-solid fa-landmark text-emerald-600"></i> Kop & Identitas Madrasah
                            </h4>
                            <label class="flex items-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer">
                                <input type="checkbox" id="att-show-logo" class="rounded accent-emerald-600" ${config.showLogo ? 'checked' : ''}>
                                <span>Tampilkan Logo</span>
                            </label>
                        </div>

                        <div>
                            <label class="block text-[11px] uppercase font-bold text-slate-500 mb-1">Logo Kop Surat</label>
                            <div class="flex items-center gap-3">
                                <div class="w-14 h-14 rounded-2xl border bg-white flex items-center justify-center overflow-hidden flex-shrink-0">
                                    <img id="att-logo-preview" src="${config.logoUrl || ''}" class="${config.logoUrl ? '' : 'hidden'} w-full h-full object-contain p-1" alt="Logo">
                                    <i id="att-logo-placeholder" class="${config.logoUrl ? 'hidden' : ''} fa-solid fa-image text-slate-300 text-xl"></i>
                                </div>
                                <div class="flex-1 space-y-1.5">
                                    <input type="file" accept="image/*" onchange="handleAttendanceLogoUpload(event)" class="block w-full text-xs text-slate-500 file:mr-2 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 cursor-pointer">
                                    <input type="text" id="att-logo-url" value="${config.logoUrl || ''}" placeholder="Atau tempel URL / Base64 logo..." class="w-full px-3 py-1.5 bg-white border rounded-xl text-xs">
                                </div>
                            </div>
                        </div>

                        <div>
                            <label class="block text-[11px] uppercase font-bold text-slate-500 mb-1">Kop Baris 1 (Instansi / Yayasan)</label>
                            <input type="text" id="att-kop1" value="${config.kopLine1}" class="w-full px-3.5 py-2 bg-white border rounded-xl font-semibold">
                        </div>

                        <div>
                            <label class="block text-[11px] uppercase font-bold text-slate-500 mb-1">Kop Baris 2 (Nama Madrasah / Satuan)</label>
                            <input type="text" id="att-kop2" value="${config.kopLine2}" class="w-full px-3.5 py-2 bg-white border rounded-xl font-bold text-emerald-800">
                        </div>

                        <div>
                            <label class="block text-[11px] uppercase font-bold text-slate-500 mb-1">Kop Baris 3 (Alamat / Kontak / Akreditasi)</label>
                            <input type="text" id="att-kop3" value="${config.kopLine3}" class="w-full px-3.5 py-2 bg-white border rounded-xl text-xs">
                        </div>

                        <div class="grid grid-cols-2 gap-2">
                            <div>
                                <label class="block text-[11px] uppercase font-bold text-slate-500 mb-1">Judul Dokumen</label>
                                <input type="text" id="att-doc-title" value="${config.docTitle}" class="w-full px-3 py-2 bg-white border rounded-xl font-bold text-xs">
                            </div>
                            <div>
                                <label class="block text-[11px] uppercase font-bold text-slate-500 mb-1">Sub Judul / TP</label>
                                <input type="text" id="att-sub-title" value="${config.subTitle}" class="w-full px-3 py-2 bg-white border rounded-xl font-bold text-xs">
                            </div>
                        </div>
                    </div>

                    <!-- KOLOM 2: INFORMASI UJIAN & TANDA TANGAN -->
                    <div class="bg-slate-50 p-4 sm:p-5 rounded-2xl border border-slate-200/80 space-y-3.5">
                        <div class="border-b pb-2">
                            <h4 class="font-bold text-slate-700 uppercase tracking-wider text-xs flex items-center gap-2">
                                <i class="fa-solid fa-file-pen text-indigo-600"></i> Informasi Pelaksanaan & Tanda Tangan
                            </h4>
                        </div>

                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div>
                                <label class="block text-[11px] uppercase font-bold text-slate-500 mb-1">Kegiatan / Asesmen</label>
                                <input type="text" id="att-exam-event" value="${config.examEvent}" class="w-full px-3.5 py-2 bg-white border rounded-xl">
                            </div>
                            <div>
                                <label class="block text-[11px] uppercase font-bold text-slate-500 mb-1">Sesi / Waktu</label>
                                <input type="text" id="att-session" value="${config.examSession}" class="w-full px-3.5 py-2 bg-white border rounded-xl">
                            </div>
                        </div>

                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div>
                                <label class="block text-[11px] uppercase font-bold text-slate-500 mb-1">Mata Pelajaran</label>
                                <div class="relative">
                                    <input type="text" id="att-subject" list="att-subject-list" value="${config.subjectName}" placeholder="Pilih / Ketik Mapel..." class="w-full px-3.5 py-2 bg-white border rounded-xl font-semibold">
                                    <datalist id="att-subject-list">
                                        ${subjects.map(s => `<option value="${s.name}">`).join('')}
                                    </datalist>
                                </div>
                            </div>
                            <div>
                                <label class="block text-[11px] uppercase font-bold text-slate-500 mb-1">Hari & Tanggal</label>
                                <input type="text" id="att-exam-date" value="${config.examDate}" class="w-full px-3.5 py-2 bg-white border rounded-xl font-medium">
                            </div>
                        </div>

                        <div class="border-t pt-2 mt-2 space-y-2.5">
                            <div class="flex items-center justify-between">
                                <span class="font-bold text-slate-700 text-xs uppercase"><i class="fa-solid fa-signature text-amber-600"></i> Pengawas & Proktor</span>
                                <input type="text" id="att-city-date" value="${config.cityDate}" placeholder="Kota, Tanggal..." class="text-right text-xs bg-transparent border-b border-dashed border-slate-400 font-semibold px-1 py-0.5 focus:outline-none">
                            </div>

                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <div class="space-y-1">
                                    <label class="block text-[10px] uppercase font-bold text-slate-500">Nama Pengawas 1</label>
                                    <input type="text" id="att-spv-name" value="${config.supervisorName}" class="w-full px-3 py-1.5 bg-white border rounded-xl font-semibold text-xs" placeholder="Nama Lengkap & Gelar">
                                    <input type="text" id="att-spv-nip" value="${config.supervisorNip}" class="w-full px-3 py-1.5 bg-white border rounded-xl text-xs" placeholder="NIP / NIK Pengawas">
                                </div>
                                <div class="space-y-1">
                                    <label class="block text-[10px] uppercase font-bold text-slate-500">Nama Proktor CBT</label>
                                    <input type="text" id="att-proctor-name" value="${config.proctorName}" class="w-full px-3 py-1.5 bg-white border rounded-xl font-semibold text-xs" placeholder="Nama Proktor & Gelar">
                                    <input type="text" id="att-proctor-nip" value="${config.proctorNip}" class="w-full px-3 py-1.5 bg-white border rounded-xl text-xs" placeholder="NIP / NIK Proktor">
                                </div>
                            </div>

                            <div class="space-y-1 pt-1">
                                <label class="block text-[10px] uppercase font-bold text-slate-400">Pengawas 2 (Opsional)</label>
                                <div class="grid grid-cols-2 gap-2">
                                    <input type="text" id="att-spv2-name" value="${config.supervisor2Name}" class="w-full px-3 py-1.5 bg-white border rounded-xl text-xs" placeholder="Nama Pengawas 2">
                                    <input type="text" id="att-spv2-nip" value="${config.supervisor2Nip}" class="w-full px-3 py-1.5 bg-white border rounded-xl text-xs" placeholder="NIP Pengawas 2">
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- TOMBOL AKSI CETAK & UNDUH -->
                <div class="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t">
                    <button type="button" onclick="saveAttendanceSettingsFromUI(); showToast('Pengaturan berhasil disimpan!', 'success');" class="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-2xl text-xs transition flex items-center gap-2">
                        <i class="fa-solid fa-floppy-disk"></i> <span>Simpan Pengaturan</span>
                    </button>
                    <div class="flex items-center gap-2.5 w-full sm:w-auto">
                        <button type="button" onclick="downloadAttendanceDocx('${roomId}')" class="flex-1 sm:flex-none px-5 py-3 bg-blue-600 hover:bg-blue-700 active:scale-95 text-white font-bold rounded-2xl text-xs shadow-md transition flex items-center justify-center gap-2">
                            <i class="fa-solid fa-file-word"></i> <span>Unduh Word (.doc)</span>
                        </button>
                        <button type="button" onclick="printAttendanceSheet('${roomId}')" class="flex-1 sm:flex-none px-6 py-3 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-bold rounded-2xl text-xs shadow-lg shadow-emerald-600/20 transition flex items-center justify-center gap-2">
                            <i class="fa-solid fa-print"></i> <span>Cetak / Print Langsung (A4)</span>
                        </button>
                    </div>
                </div>
            </div>
        </div>
    `;
}

function generateAttendanceHTML(roomId, isWord = false) {
    const room = (appState.rooms || []).find(r => String(r.id) === String(roomId));
    if (!room) return '';

    const config = saveAttendanceSettingsFromUI();
    const members = room.members || [];
    
    let membersHtml = '';
    if (members.length > 0) {
        members.forEach((memberId, idx) => {
            const st = (appState.students || []).find(s => String(s.id) === String(memberId));
            const num = idx + 1;
            const isOdd = num % 2 !== 0;
            const nis = st ? (st.nis || st.username || '-') : '-';
            const name = st ? (st.name || '-') : 'Peserta ' + memberId;
            const className = st ? (st.className || (appState.classes || []).find(c => String(c.id) === String(st.classId))?.name || '-') : '-';

            membersHtml += `
                <tr style="height: 36px;">
                    <td style="border: 1px solid #000; padding: 5px 3px; text-align: center; font-size: 10pt;">${num}</td>
                    <td style="border: 1px solid #000; padding: 5px 6px; text-align: center; font-family: monospace; font-size: 10pt; font-weight: bold;">${nis}</td>
                    <td style="border: 1px solid #000; padding: 5px 6px; font-size: 10pt; text-transform: uppercase;">${name}</td>
                    <td style="border: 1px solid #000; padding: 5px 6px; text-align: center; font-size: 10pt;">${className}</td>
                    <td style="border: 1px solid #000; padding: 4px 6px; font-size: 9pt; width: 100px; vertical-align: middle;">
                        ${isOdd ? `${num}. ............` : ''}
                    </td>
                    <td style="border: 1px solid #000; padding: 4px 6px; font-size: 9pt; width: 100px; vertical-align: middle;">
                        ${!isOdd ? `${num}. ............` : ''}
                    </td>
                    <td style="border: 1px solid #000; padding: 4px 4px; text-align: center; font-size: 9pt; width: 45px;"></td>
                </tr>
            `;
        });
    } else {
        membersHtml = `<tr><td colspan="7" style="border: 1px solid #000; padding: 12px; text-align: center; font-style: italic;">Belum ada peserta yang terdaftar di ruang ini</td></tr>`;
    }

    const logoHtml = (config.showLogo && config.logoUrl) ? `
        <div style="width: 80px; text-align: center; flex-shrink: 0;">
            <img src="${config.logoUrl}" style="max-height: 70px; max-width: 75px; object-fit: contain;" alt="Logo" />
        </div>
    ` : `<div style="width: 50px;"></div>`;

    const html = `
        <div class="attendance-print-page" style="font-family: 'Times New Roman', Times, serif; color: #000; background: #fff; padding: 20px; max-width: 850px; margin: 0 auto; line-height: 1.25;">
            <!-- KOP -->
            <table style="width: 100%; border: none; border-bottom: 3px double #000; padding-bottom: 6px; margin-bottom: 10px;">
                <tr>
                    <td style="width: 80px; text-align: center; vertical-align: middle;">
                        ${(config.showLogo && config.logoUrl) ? `<img src="${config.logoUrl}" style="max-height: 70px; max-width: 75px;" alt="Logo" />` : ''}
                    </td>
                    <td style="text-align: center; vertical-align: middle; padding: 0 10px;">
                        <div style="font-size: 11pt; font-weight: bold; text-transform: uppercase; margin: 0;">${config.kopLine1}</div>
                        <div style="font-size: 14pt; font-weight: bold; text-transform: uppercase; margin: 2px 0;">${config.kopLine2}</div>
                        <div style="font-size: 8.5pt; font-style: italic; color: #222; margin: 0;">${config.kopLine3}</div>
                    </td>
                    <td style="width: 80px;"></td>
                </tr>
            </table>

            <!-- JUDUL -->
            <div style="text-align: center; margin-bottom: 12px;">
                <h3 style="font-size: 13pt; font-weight: bold; text-decoration: underline; text-transform: uppercase; margin: 0;">${config.docTitle}</h3>
                <div style="font-size: 10.5pt; font-weight: bold; text-transform: uppercase; margin-top: 2px;">${config.subTitle}</div>
            </div>

            <!-- META INFO -->
            <table style="width: 100%; border: none; font-size: 10pt; margin-bottom: 10px; line-height: 1.35;">
                <tr>
                    <td style="width: 17%; font-weight: bold;">Satuan Pendidikan</td>
                    <td style="width: 2%;">:</td>
                    <td style="width: 41%; font-weight: bold;">${config.kopLine2}</td>
                    <td style="width: 16%; font-weight: bold;">Ruang Ujian</td>
                    <td style="width: 2%;">:</td>
                    <td style="width: 22%; font-weight: bold;">${room.name}</td>
                </tr>
                <tr>
                    <td>Kegiatan / Asesmen</td>
                    <td>:</td>
                    <td>${config.examEvent}</td>
                    <td>Sesi / Waktu</td>
                    <td>:</td>
                    <td>${config.examSession}</td>
                </tr>
                <tr>
                    <td>Mata Pelajaran</td>
                    <td>:</td>
                    <td style="font-weight: bold;">${config.subjectName || '-'}</td>
                    <td>Hari / Tanggal</td>
                    <td>:</td>
                    <td>${config.examDate}</td>
                </tr>
            </table>

            <!-- TABEL PESERTA -->
            <table style="width: 100%; border-collapse: collapse; margin-bottom: 14px; font-size: 10pt;">
                <thead>
                    <tr style="background-color: #f2f2f2; text-align: center; font-weight: bold; height: 30px;">
                        <th style="border: 1px solid #000; padding: 5px 3px; width: 5%;">No</th>
                        <th style="border: 1px solid #000; padding: 5px 6px; width: 17%;">No. Peserta / NIS</th>
                        <th style="border: 1px solid #000; padding: 5px 6px; width: 35%;">Nama Lengkap Siswa</th>
                        <th style="border: 1px solid #000; padding: 5px 6px; width: 12%;">Kelas</th>
                        <th style="border: 1px solid #000; padding: 5px 6px; width: 23%;" colspan="2">Tanda Tangan</th>
                        <th style="border: 1px solid #000; padding: 5px 3px; width: 8%;">Ket.</th>
                    </tr>
                </thead>
                <tbody>
                    ${membersHtml}
                </tbody>
            </table>

            <!-- REKAPITULASI -->
            <div style="font-size: 9pt; margin-bottom: 16px; border: 1px solid #000; padding: 6px 10px;">
                <b>Rekapitulasi:</b> Total Peserta: <b>${members.length}</b> Siswa &nbsp;|&nbsp; Jumlah Hadir: ......... Orang &nbsp;|&nbsp; Jumlah Tidak Hadir: ......... Orang
            </div>

            <!-- TANDA TANGAN -->
            <table style="width: 100%; border: none; font-size: 10pt; margin-top: 10px; page-break-inside: avoid;">
                <tr>
                    <td style="width: 50%; text-align: center; vertical-align: top;">
                        <p style="margin: 0;">Mengetahui / Memverifikasi,</p>
                        <p style="margin: 2px 0 0 0; font-weight: bold;">Proktor CBT Ruang</p>
                        <div style="height: 60px;"></div>
                        <p style="margin: 0; font-weight: bold; text-decoration: underline;">( ${config.proctorName || '...........................................'} )</p>
                        <p style="margin: 2px 0 0 0; font-size: 9pt;">NIP: ${config.proctorNip || '-'}</p>
                    </td>
                    <td style="width: 50%; text-align: center; vertical-align: top;">
                        <p style="margin: 0;">${config.cityDate}</p>
                        <p style="margin: 2px 0 0 0; font-weight: bold;">Pengawas Ruang Ujian</p>
                        <div style="height: 60px;"></div>
                        <p style="margin: 0; font-weight: bold; text-decoration: underline;">( ${config.supervisorName || '...........................................'} )</p>
                        <p style="margin: 2px 0 0 0; font-size: 9pt;">NIP: ${config.supervisorNip || '-'}</p>
                        ${config.supervisor2Name ? `
                            <div style="margin-top: 10px;">
                                <p style="margin: 0; font-weight: bold; text-decoration: underline;">( ${config.supervisor2Name} )</p>
                                <p style="margin: 2px 0 0 0; font-size: 9pt;">NIP: ${config.supervisor2Nip || '-'}</p>
                            </div>
                        ` : ''}
                    </td>
                </tr>
            </table>
        </div>
    `;

    return html;
}

function printAttendanceSheet(roomId) {
    const htmlContent = generateAttendanceHTML(roomId, false);
    if (!htmlContent) return;

    const printSectionId = 'print-attendance-section';
    const printStyleId = 'print-attendance-style';
    
    const oldSection = document.getElementById(printSectionId);
    if (oldSection) oldSection.remove();
    const oldStyle = document.getElementById(printStyleId);
    if (oldStyle) oldStyle.remove();

    const style = document.createElement('style');
    style.id = printStyleId;
    style.innerHTML = `
        @media print {
            body > *:not(#${printSectionId}) {
                display: none !important;
            }
            #${printSectionId} {
                display: block !important;
                position: absolute;
                left: 0;
                top: 0;
                width: 100%;
                background: white !important;
                color: black !important;
                padding: 10px !important;
            }
            @page {
                size: A4 portrait;
                margin: 1.2cm;
            }
        }
    `;
    document.head.appendChild(style);

    const printSection = document.createElement('div');
    printSection.id = printSectionId;
    printSection.innerHTML = htmlContent;
    document.body.appendChild(printSection);

    setTimeout(() => {
        window.print();
        setTimeout(() => {
            printSection.remove();
            style.remove();
        }, 1500);
    }, 300);
}

function downloadAttendanceDocx(roomId) {
    const room = (appState.rooms || []).find(r => String(r.id) === String(roomId));
    if (!room) return;

    const bodyHtml = generateAttendanceHTML(roomId, true);
    const fullHtml = `
        <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
        <head>
            <meta charset='utf-8'>
            <title>Daftar Hadir - ${room.name}</title>
            <style>
                @page {
                    size: 21.0cm 29.7cm;
                    margin: 1.5cm 1.5cm 1.5cm 1.5cm;
                }
                body {
                    font-family: 'Times New Roman', Times, serif;
                }
                table {
                    border-collapse: collapse;
                }
            </style>
        </head>
        <body>
            ${bodyHtml}
        </body>
        </html>
    `;

    const blob = new Blob(['\ufeff', fullHtml], {
        type: 'application/msword'
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Daftar_Hadir_${room.name.replace(/\s+/g, '_')}.doc`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    
    showToast('Daftar Hadir Word (.doc) berhasil diunduh.', 'success');
}

window.openAttendanceModal = openAttendanceModal;
window.handleAttendanceLogoUpload = handleAttendanceLogoUpload;
window.saveAttendanceSettingsFromUI = saveAttendanceSettingsFromUI;
window.printAttendanceSheet = printAttendanceSheet;
window.downloadAttendanceDocx = downloadAttendanceDocx;

// Poin 11: Event-Driven Real-Time Surgical Monitoring Card Updates
window.updateStudentMonitoringCard = function(event) {
    if (!event || !event.studentId) return;
    const stId = String(event.studentId);
    const activeExamId = String(appState.activeMonitoringExamId || event.examId || '');
    if (activeExamId) {
        const stateKey = stId + '_' + activeExamId;
        if (event.tabSwitches !== undefined) {
            if (!appState.studentTabSwitches) appState.studentTabSwitches = {};
            appState.studentTabSwitches[stateKey] = Number(event.tabSwitches || 0);
        }
        if (event.outOfTab !== undefined) {
            if (!appState.studentOutOfTab) appState.studentOutOfTab = {};
            appState.studentOutOfTab[stateKey] = event.outOfTab === true || event.outOfTab === 'true';
        }
    }
    window._monitoringActiveAttempts = window._monitoringActiveAttempts || new Set();
    const activeAttemptKey = activeExamId ? (stId + '_' + activeExamId) : '';
    const liveBtn = document.getElementById(`monitor-live-btn-${stId}`);
    const isBlockedEvent = event.type === 'exam_violation' && (event.autoBlocked === true || event.blocked === true);
    if (event.type === 'exam_started' || event.type === 'exam_progress' || event.type === 'student_heartbeat') {
        if (activeAttemptKey) window._monitoringActiveAttempts.add(activeAttemptKey);
        if (liveBtn) liveBtn.style.display = (canUseAssessmentLivecam() && appState.settings?.adminLivecamEnabled !== false) ? '' : 'none';
    } else if (event.type === 'exam_finish' || event.type === 'monitor_snapshot' || isBlockedEvent) {
        if (activeAttemptKey) window._monitoringActiveAttempts.delete(activeAttemptKey);
        if (liveBtn) liveBtn.style.display = 'none';
    }
    const cardEl = document.getElementById(`monitor-card-${stId}`);
    if (!cardEl) return;

    if (event.type === 'exam_started') {
        const answered = Number(event.answered || 0);
        const total = Number(event.total || 0);
        const pct = total > 0 ? Math.min(100, Math.round((answered / total) * 100)) : 0;
        const progressContainer = document.getElementById(`monitor-progress-${stId}`);
        if (progressContainer) {
            progressContainer.innerHTML = `
                <div class="w-full">
                    <div class="w-full bg-slate-950/80 border border-white/10 h-1.5 rounded-full overflow-hidden">
                        <div class="bg-emerald-400 h-full transition-all duration-300" style="width: ${pct}%"></div>
                    </div>
                    <div class="text-[9px] text-slate-300 mt-1 flex justify-between font-mono">
                        <span>${pct}%</span>
                        <span>Terjawab: ${answered}/${total}</span>
                    </div>
                </div>
            `;
        }
        const statusBadge = document.getElementById(`monitor-status-icon-${stId}`);
        if (statusBadge) {
            statusBadge.className = 'monitor-status-badge w-7 h-7 rounded-full flex items-center justify-center text-xs shadow-lg backdrop-blur-md bg-emerald-500 text-slate-900 font-bold animate-pulse border border-emerald-300';
            statusBadge.innerHTML = '<i class="fa-solid fa-circle-dot"></i>';
            statusBadge.title = 'Aktif Mengerjakan';
        }
        const hbDot = document.getElementById(`monitor-hb-${stId}`);
        if (hbDot) {
            hbDot.classList.remove('opacity-30');
            hbDot.classList.add('opacity-100');
        }
    } else if (event.type === 'exam_progress') {
        const answered = Number(event.answered || 0);
        const total = Number(event.total || 1);
        const pct = Math.min(100, Math.round((answered / total) * 100));

        const progressContainer = document.getElementById(`monitor-progress-${stId}`);
        if (progressContainer) {
            progressContainer.innerHTML = `
                <div class="w-full">
                    <div class="w-full bg-slate-950/80 border border-white/10 h-1.5 rounded-full overflow-hidden">
                        <div class="bg-emerald-400 h-full transition-all duration-300" style="width: ${pct}%"></div>
                    </div>
                    <div class="text-[9px] text-slate-300 mt-1 flex justify-between font-mono">
                        <span>${pct}%</span>
                        <span>Terjawab: ${answered}/${total}</span>
                    </div>
                </div>
            `;
        }
        const statusBadge = document.getElementById(`monitor-status-icon-${stId}`);
        if (statusBadge) {
            statusBadge.className = 'monitor-status-badge w-7 h-7 rounded-full flex items-center justify-center text-xs shadow-lg backdrop-blur-md bg-emerald-500 text-slate-900 font-bold animate-pulse border border-emerald-300';
            statusBadge.innerHTML = '<i class="fa-solid fa-circle-dot"></i>';
            statusBadge.title = 'Aktif Mengerjakan';
        }
    } else if (event.type === 'monitor_snapshot') {
        const answered = Number(event.answered || 0);
        const total = Number(event.total || 0);
        const pct = total > 0 ? Math.min(100, Math.round((answered / total) * 100)) : 0;

        const progressContainer = document.getElementById(`monitor-progress-${stId}`);
        if (progressContainer) {
            progressContainer.innerHTML = `
                <div class="w-full">
                    <div class="w-full bg-slate-950/80 border border-white/10 h-1.5 rounded-full overflow-hidden">
                        <div class="bg-emerald-400 h-full transition-all duration-300" style="width: ${pct}%"></div>
                    </div>
                    <div class="text-[9px] text-slate-300 mt-1 flex justify-between font-mono">
                        <span>${pct}%</span>
                        <span>Terjawab: ${answered}/${total}</span>
                    </div>
                </div>
            `;
        }
        const statusBadge = document.getElementById(`monitor-status-icon-${stId}`);
        if (statusBadge) {
            statusBadge.className = 'monitor-status-badge w-7 h-7 rounded-full flex items-center justify-center text-xs shadow-lg backdrop-blur-md bg-slate-800 text-slate-400 border border-slate-700';
            statusBadge.innerHTML = '<i class="fa-solid fa-hourglass-start"></i>';
            statusBadge.title = 'Belum Mulai';
        }
    } else if (event.type === 'student_heartbeat') {
        const hbDot = document.getElementById(`monitor-hb-${stId}`);
        if (hbDot) {
            hbDot.classList.remove('opacity-30');
            hbDot.classList.add('opacity-100', 'scale-125');
            setTimeout(() => {
                if (hbDot) hbDot.classList.remove('scale-125');
            }, 300);
        }
        const statusBadge = document.getElementById(`monitor-status-icon-${stId}`);
        if (statusBadge) {
            const isFinished = statusBadge.classList.contains('bg-emerald-800') || statusBadge.innerHTML.includes('fa-check') || statusBadge.innerHTML.includes('fa-flag-checkered');
            const isBlocked = statusBadge.classList.contains('bg-rose-600') || statusBadge.innerHTML.includes('fa-ban') || cardEl.classList.contains('border-rose-500');
            if (!isFinished && !isBlocked) {
                statusBadge.className = 'monitor-status-badge w-7 h-7 rounded-full flex items-center justify-center text-xs shadow-lg backdrop-blur-md bg-emerald-500 text-slate-900 font-bold animate-pulse border border-emerald-300';
                statusBadge.innerHTML = '<i class="fa-solid fa-circle-dot"></i>';
                statusBadge.title = 'Aktif Mengerjakan';
            }
        }
    } else if (event.type === 'exam_presence') {
        if (event.outOfTab === false) {
            if (!cardEl.classList.contains('border-rose-500')) {
                cardEl.classList.remove('border-amber-500', 'ring-2', 'ring-amber-500/30');
                cardEl.classList.add('border-slate-800');
            }
            const tabBadge = document.getElementById(`monitor-tab-badge-${stId}`);
            if (tabBadge) {
                tabBadge.className = 'w-7 h-7 rounded-full bg-slate-950/80 text-amber-300 flex items-center justify-center text-xs shadow backdrop-blur-md border border-amber-500/40';
            }
        } else if (event.outOfTab === true) {
            if (!cardEl.classList.contains('border-rose-500')) {
                cardEl.classList.remove('border-slate-800');
                cardEl.classList.add('border-amber-500', 'ring-2', 'ring-amber-500/30');
            }
            const cornerBadges = document.getElementById(`monitor-corner-${stId}`);
            if (cornerBadges) {
                let tabBadge = document.getElementById(`monitor-tab-badge-${stId}`);
                if (!tabBadge) {
                    tabBadge = document.createElement('span');
                    tabBadge.id = `monitor-tab-badge-${stId}`;
                    cornerBadges.insertBefore(tabBadge, cornerBadges.firstChild);
                }
                tabBadge.className = 'w-7 h-7 rounded-full bg-rose-600 text-white flex items-center justify-center text-xs shadow-lg animate-pulse backdrop-blur-md border border-rose-400';
                tabBadge.title = 'Keluar Tab';
                tabBadge.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i>';
            }
        }
    } else if (event.type === 'exam_violation') {
        const tabSwitches = Number(event.tabSwitches || 1);
        const cornerBadges = document.getElementById(`monitor-corner-${stId}`);
        if (cornerBadges) {
            let tabBadge = document.getElementById(`monitor-tab-badge-${stId}`);
            if (!tabBadge) {
                tabBadge = document.createElement('span');
                tabBadge.id = `monitor-tab-badge-${stId}`;
                cornerBadges.insertBefore(tabBadge, cornerBadges.firstChild);
            }
            tabBadge.className = event.completed
                ? 'min-w-7 h-7 px-2 rounded-full bg-rose-600 text-white flex items-center justify-center gap-1 text-[10px] font-black shadow backdrop-blur-md border border-rose-400'
                : 'min-w-7 h-7 px-2 rounded-full bg-rose-600 text-white flex items-center justify-center gap-1 text-[10px] font-black shadow-lg animate-pulse backdrop-blur-md border border-rose-400';
            tabBadge.title = `Total Keluar Tab: ${tabSwitches}x`;
            tabBadge.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i><span>${tabSwitches}</span>`;
        }
        if (event.autoBlocked) {
            cardEl.classList.remove('border-slate-800', 'border-amber-500', 'ring-amber-500/30');
            cardEl.classList.add('border-rose-500', 'ring-2', 'ring-rose-500/30');
            const filler = document.getElementById(`monitor-blocked-filler-${stId}`);
            if (filler) {
                filler.innerHTML = '<span class="px-2.5 py-1 bg-rose-600 text-white text-[10px] font-bold rounded-full shadow-lg border border-rose-400">Diblokir</span>';
            }
            const statusBadge = document.getElementById(`monitor-status-icon-${stId}`);
            if (statusBadge) {
                statusBadge.className = 'monitor-status-badge w-7 h-7 rounded-full flex items-center justify-center text-xs shadow-lg backdrop-blur-md bg-rose-600 text-white border border-rose-400';
                statusBadge.innerHTML = '<i class="fa-solid fa-ban"></i>';
                statusBadge.title = 'Diblokir';
            }
        }
    } else if (event.type === 'exam_finish') {
        const isForce = event.forceFinished === true || event.forceFinished === 'true';
        const progressContainer = document.getElementById(`monitor-progress-${stId}`);
        if (progressContainer) {
            progressContainer.innerHTML = `
                <div class="w-full">
                    <div class="w-full bg-slate-950/80 border border-white/10 h-1.5 rounded-full overflow-hidden">
                        <div class="${isForce ? 'bg-amber-500' : 'bg-emerald-500'} h-full w-full"></div>
                    </div>
                    <div class="text-[9px] ${isForce ? 'text-amber-400' : 'text-emerald-400'} mt-1 text-center font-bold">${isForce ? 'Force Finish' : '100% Selesai'}</div>
                </div>
            `;
        }
        const statusBadge = document.getElementById(`monitor-status-icon-${stId}`);
        if (statusBadge) {
            statusBadge.className = isForce
                ? 'monitor-status-badge w-7 h-7 rounded-full flex items-center justify-center text-xs shadow-lg backdrop-blur-md bg-amber-800 text-amber-200'
                : 'monitor-status-badge w-7 h-7 rounded-full flex items-center justify-center text-xs shadow-lg backdrop-blur-md bg-emerald-800 text-emerald-200';
            statusBadge.innerHTML = isForce ? '<i class="fa-solid fa-flag-checkered"></i>' : '<i class="fa-solid fa-check"></i>';
            statusBadge.title = isForce ? 'Force Finish' : 'Selesai';
        }
        const finalTabSwitches = Number(event.tabSwitches || 0);
        if (finalTabSwitches > 0) {
            const cornerBadges = document.getElementById(`monitor-corner-${stId}`);
            if (cornerBadges) {
                let tabBadge = document.getElementById(`monitor-tab-badge-${stId}`);
                if (!tabBadge) {
                    tabBadge = document.createElement('span');
                    tabBadge.id = `monitor-tab-badge-${stId}`;
                    cornerBadges.insertBefore(tabBadge, cornerBadges.firstChild);
                }
                tabBadge.className = 'min-w-7 h-7 px-2 rounded-full bg-rose-600 text-white flex items-center justify-center gap-1 text-[10px] font-black shadow backdrop-blur-md border border-rose-400';
                tabBadge.title = `Total Keluar Tab: ${finalTabSwitches}x`;
                tabBadge.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i><span>${finalTabSwitches}</span>`;
            }
        }
        const actions = document.getElementById(`monitor-actions-${stId}`);
        if (actions) {
            const ffBtn = actions.querySelector('button[title*="Force Finish"]');
            if (ffBtn) ffBtn.remove();
        }
    }

    // Restore and enforce blocked / tab switches / out of tab states dynamically
    if (event.type !== 'exam_finish') {
        if (event.autoBlocked || event.blocked) {
            cardEl.classList.remove('border-slate-800', 'border-amber-500', 'ring-amber-500/30');
            cardEl.classList.add('border-rose-500', 'ring-2', 'ring-rose-500/30');
            const filler = document.getElementById(`monitor-blocked-filler-${stId}`);
            if (filler) {
                filler.innerHTML = '<span class="px-2.5 py-1 bg-rose-600 text-white text-[10px] font-bold rounded-full shadow-lg border border-rose-400">Diblokir</span>';
            }
            const statusBadge = document.getElementById(`monitor-status-icon-${stId}`);
            if (statusBadge) {
                statusBadge.className = 'monitor-status-badge w-7 h-7 rounded-full flex items-center justify-center text-xs shadow-lg backdrop-blur-md bg-rose-600 text-white border border-rose-400';
                statusBadge.innerHTML = '<i class="fa-solid fa-ban"></i>';
                statusBadge.title = 'Diblokir';
            }
        } else {
            const tabSwitches = Number(event.tabSwitches || 0);
            const isOutOfTab = event.outOfTab === true || event.outOfTab === 'true';
            if (isOutOfTab) {
                if (!cardEl.classList.contains('border-rose-500')) {
                    cardEl.classList.remove('border-slate-800');
                    cardEl.classList.add('border-amber-500', 'ring-2', 'ring-amber-500/30');
                }
                const cornerBadges = document.getElementById(`monitor-corner-${stId}`);
                if (cornerBadges) {
                    let tabBadge = document.getElementById(`monitor-tab-badge-${stId}`);
                    if (!tabBadge) {
                        tabBadge = document.createElement('span');
                        tabBadge.id = `monitor-tab-badge-${stId}`;
                        cornerBadges.insertBefore(tabBadge, cornerBadges.firstChild);
                    }
                    tabBadge.className = 'w-7 h-7 rounded-full bg-rose-600 text-white flex items-center justify-center text-xs shadow-lg animate-pulse backdrop-blur-md border border-rose-400';
                    tabBadge.title = `Keluar Tab (${tabSwitches}x)`;
                    tabBadge.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i>';
                }
            } else if (tabSwitches > 0) {
                const cornerBadges = document.getElementById(`monitor-corner-${stId}`);
                if (cornerBadges) {
                    let tabBadge = document.getElementById(`monitor-tab-badge-${stId}`);
                    if (!tabBadge) {
                        tabBadge = document.createElement('span');
                        tabBadge.id = `monitor-tab-badge-${stId}`;
                        cornerBadges.insertBefore(tabBadge, cornerBadges.firstChild);
                    }
                    tabBadge.className = 'min-w-7 h-7 px-2 rounded-full bg-rose-600 text-white flex items-center justify-center gap-1 text-[10px] font-black shadow backdrop-blur-md border border-rose-400';
                    tabBadge.title = `Total Keluar Tab: ${tabSwitches}x`;
                    tabBadge.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i><span>${tabSwitches}</span>`;
                }
            }
        }
    }
};

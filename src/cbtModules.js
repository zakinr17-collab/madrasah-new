var appState = window.appState || {};
// CBT & Academic Modules: Bank Soal, Gemini AI Generator, Assessment, Monitoring, Evaluasi, Nilai & Jurnal

function qbEscapeHtml(value) {
    // QB_ENTITY_DECODE_V1: teks lama yang tersimpan ter-escape ("&amp;") dinormalkan
    // dulu supaya "&" pemisah kolom matriks tidak tampil sebagai tulisan "amp".
    const raw = qbDecodeLegacyEntities(String(value ?? ''));
    if (typeof window.escapeHtml === 'function') return window.escapeHtml(raw);
    return raw.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
function qbEscapeAttr(value) {
    const raw = String(value ?? '');
    if (typeof window.escapeHtmlAttr === 'function') return window.escapeHtmlAttr(raw);
    return qbEscapeHtml(raw);
}
function qbInlineArg(value) {
    return qbEscapeAttr(JSON.stringify(String(value ?? '')));
}

// Baris tabel dari converter ("• sel1 | sel2") ditampilkan kembali sebagai
// tabel HTML; baris pertama dianggap baris judul. Tanpa baris tabel, tampil
// persis seperti sebelumnya (teks biasa) — soal lain tidak berubah.
// Q_TEXT_LINEBREAK_V1: Enter di isi soal dipertahankan — baris baru (\n) jadi
// <br> setelah di-escape, supaya "opsi soal" (1). 2). 3). ...) tampil per
// baris, bukan merapat jadi satu baris. Dulu tanpa tabel, \n dikembalikan
// apa adanya dan HTML merapatkannya jadi spasi.
function qbRenderQuestionText(text) {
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
    if (!hasTable) return qbEscapeHtml(raw).replace(/\r\n|\r|\n/g, '<br>');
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
                        if (r === 0) table += '<th style="border:1px solid #94a3b8;padding:6px 8px;background:#f1f5f9;text-align:left;font-weight:700">' + qbEscapeHtml(cell) + '</th>';
                        else table += '<td style="border:1px solid #cbd5e1;padding:6px 8px;text-align:left;vertical-align:top">' + qbEscapeHtml(cell) + '</td>';
                    });
                    table += '</tr>';
                });
                out.push(table + '</table>');
            } else {
                out.push(qbEscapeHtml(rows[0].join(' | ')));
            }
        } else {
            out.push(lines[i].trim() ? qbEscapeHtml(lines[i]) : '');
            i++;
        }
    }
    return out.join('<br>');
}

function qbDecodeLegacyEntities(value) {
    let text = String(value ?? '');
    if (!text || !/&(?:amp|lt|gt|quot|apos|#0*39|#x0*27);/i.test(text)) return text;

    // Normalize legacy/pre-escaped question text back to literal characters.
    // HTML sinks must still call qbEscapeHtml/renderCbtTableCell afterwards.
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

function qbSafeImageSrc(value) {
    let raw = String(value ?? '').trim();
    if (!raw) return '';
    try {
        if (typeof window.getPhotoHtmlSrc === 'function') {
            const resolved = window.getPhotoHtmlSrc(raw);
            if (resolved) raw = String(resolved).trim();
        }
    } catch (_) {}
    if (/^data:image\/(?:png|jpe?g|gif|webp);base64,/i.test(raw)) {
        return qbEscapeAttr(raw);
    }
    try {
        const parsed = new URL(raw, window.location?.origin || 'http://localhost');
        if (['http:', 'https:', 'blob:'].includes(parsed.protocol)) {
            return qbEscapeAttr(raw);
        }
    } catch (_) {}
    return '';
}

function qbCreatedTime(item) {
    if (!item || typeof item !== 'object') return 0;

    const dateCandidates = [
        item.createdAt,
        item.created_at,
        item.createdOn,
        item.timestamp
    ];
    for (const value of dateCandidates) {
        if (!value) continue;
        const time = new Date(value).getTime();
        if (Number.isFinite(time) && time > 0) return time;
    }

    // Banyak data lama memakai Date.now() di dalam ID (BG..., Q_..., dll).
    // Gunakan timestamp itu agar data lama juga bisa diurutkan terbaru -> terlama.
    const idMatch = String(item.id || '').match(/(\d{13})/);
    if (idMatch) {
        const time = Number(idMatch[1]);
        if (Number.isFinite(time) && time > 0) return time;
    }

    return 0;
}

function qbSortNewestFirst(items) {
    const original = Array.isArray(items) ? [...items] : [];
    return [...original].sort((a, b) => {
        const timeA = qbCreatedTime(a);
        const timeB = qbCreatedTime(b);
        if (timeA !== timeB) return timeB - timeA;

        // Data lama tanpa timestamp umumnya ditambahkan ke ujung array.
        // Balik fallback-nya supaya item yang paling baru tetap tampil di atas.
        return original.indexOf(b) - original.indexOf(a);
    });
}

async function loadQuestionBankFromServer(force = false) {
    // QUESTION_BANK_LOAD_GUARD: an empty bank is a valid loaded state, not a reason to refetch forever.
    if (appState._questionBankLoadPromise && !force) return appState._questionBankLoadPromise;
    if (appState._questionBankLoaded && !force) return true;

    const task = (async () => {
        let ok = false;
        try {
            const [grpRes, qRes, colRes] = await Promise.all([
                fetch('/api/question-bank-groups').then(r => r.ok ? r.json() : ({ success: false })).catch(() => ({ success: false })),
                fetch('/api/questions').then(r => r.ok ? r.json() : ({ success: false })).catch(() => ({ success: false })),
                fetch('/api/question-bank-collections').then(r => r.ok ? r.json() : ({ success: false })).catch(() => ({ success: false }))
            ]);
            if (grpRes && grpRes.success && Array.isArray(grpRes.groups)) {
                appState.questionBankGroups = grpRes.groups;
                ok = true;
            }
            // QB_COLLECTIONS_V1
            if (colRes && colRes.success && Array.isArray(colRes.collections)) {
                appState.questionBankCollections = colRes.collections;
            }
            if (qRes && qRes.success && Array.isArray(qRes.questions)) {
                appState.questionBank = qRes.questions;
                ok = true;
            }
        } catch (e) {
            console.warn('loadQuestionBankFromServer error:', e);
        } finally {
            appState._questionBankLoaded = true;
            appState._questionBankLoadError = ok ? '' : 'Gagal memuat bank soal dari server.';
        }
        return ok;
    })();

    appState._questionBankLoadPromise = task;
    try {
        return await task;
    } finally {
        appState._questionBankLoadPromise = null;
    }
}
window.loadQuestionBankFromServer = loadQuestionBankFromServer;

function getTeacherAllowedSubjects() {
    if (appState.role !== 'teacher') {
        return appState.subjects || [];
    }
    const currentTeacher = appState.currentUser;
    if (!currentTeacher) return [];
    
    let teacherMapelList = Array.isArray(currentTeacher.mapel) 
        ? [...currentTeacher.mapel] 
        : (currentTeacher.mapel ? [currentTeacher.mapel] : []);
        
    if (appState.teachers && Array.isArray(appState.teachers)) {
        const found = appState.teachers.find(t => 
            String(t.id || '') === String(currentTeacher.id || '') || 
            String(t.username || '') === String(currentTeacher.username || '') || 
            (t.nip && String(t.nip) === String(currentTeacher.nip || ''))
        );
        if (found && Array.isArray(found.mapel)) {
            found.mapel.forEach(m => {
                if (!teacherMapelList.includes(m)) teacherMapelList.push(m);
            });
        }
    }

    if (teacherMapelList.length === 0) {
        return [];
    }
    
    // Normalisasi untuk pencocokan toleran (menghilangkan spasi berlebih, huruf besar/kecil, karakter simbol &)
    const normalize = (str) => String(str || '').toLowerCase().replace(/[^a-z0-9]/g, '');

    const matched = (appState.subjects || []).filter(s => {
        const sNormName = normalize(s.name);
        const sNormCode = normalize(s.code);
        const sId = String(s.id || '').trim();

        return teacherMapelList.some(m => {
            const mNorm = normalize(m);
            const mId = String(m || '').trim();
            return mId === sId ||
                   mNorm === sNormName || 
                   mNorm === sNormCode;
        });
    });

    return matched;
}

// QB_ORPHAN_ADOPT_V1: soal menempel ke bank soal lewat KODE (teks), bukan id
// grup. Soal yatim = kode soal tidak cocok dengan bank mana pun di madrasah
// ini (sisa hapusan bank sebelum ada hapus-berantai). Helper di bawah
// menyamakan hitungan klien dengan yang benar-benar dihapus server
// (POST /api/questions/cleanup-orphans) dan mencegah bank baru mengadopsi
// soal yatim diam-diam.
function qbNormCode(code) { return String(code || '').trim().toLowerCase(); }
function qbAllGroupCodes(groups) {
    return new Set((groups || []).map(bg => qbNormCode(bg && bg.code)).filter(Boolean));
}
// Soal yatim yang berkode `code` — kosong bila kode itu milik bank yang ada.
function qbOrphansWithCode(questions, groups, code) {
    const target = qbNormCode(code);
    if (!target) return [];
    if (qbAllGroupCodes(groups).has(target)) return [];
    return (questions || []).filter(q => qbNormCode(q && q.code) === target);
}
// Kode bawaan berikutnya: nomor terbesar KODE-SOAL-N di antara bank DAN
// kode soal (termasuk yatim) + 1 — nomor lama tidak dipakai ulang, supaya
// bank baru tidak mengadopsi soal yatim berkode sama.
function qbNextBankCode(groups, questions) {
    let max = 0;
    const scan = (code) => {
        const m = /^KODE-SOAL-(\d+)$/i.exec(String(code || '').trim());
        if (m) max = Math.max(max, parseInt(m[1], 10) || 0);
    };
    (groups || []).forEach(bg => scan(bg && bg.code));
    (questions || []).forEach(q => scan(q && q.code));
    return 'KODE-SOAL-' + (max + 1);
}
// Cerminan teacherAllowedSubjectRefs di server: id/nama/kode mapel guru
// dalam bentuk mentah, huruf kecil, dan ternormalisasi.
function qbTeacherSubjectRefs(subjects) {
    const refs = new Set();
    (subjects || []).forEach(s => {
        [s && s.id, s && s.name, s && s.code].forEach(v => {
            const ref = String(v || '').trim();
            if (!ref) return;
            refs.add(ref);
            refs.add(ref.toLowerCase());
            const normalized = ref.toLowerCase().replace(/[^a-z0-9]/g, '');
            if (normalized) refs.add(normalized);
        });
    });
    return refs;
}
// Jumlah soal yatim yang akan dihapus server untuk pengguna ini. Untuk guru,
// server hanya menghapus yatim yang mapelnya diampu guru itu (cabang kode
// bank tidak mungkin terpenuhi untuk yatim), jadi soal mapel lain — banked
// maupun yatim — tidak ikut terhitung.
function qbOrphanCount(questions, groups, isTeacher, teacherRefs) {
    const groupCodes = qbAllGroupCodes(groups);
    return (questions || []).filter(q => {
        if (!q) return false;
        if (groupCodes.has(qbNormCode(q.code))) return false;
        if (!isTeacher) return true;
        const raw = String(q.subjectId || q.subject || '').trim();
        if (!raw) return false;
        if (teacherRefs && (teacherRefs.has(raw) || teacherRefs.has(raw.toLowerCase()))) return true;
        const normalized = raw.toLowerCase().replace(/[^a-z0-9]/g, '');
        return Boolean(normalized) && Boolean(teacherRefs) && teacherRefs.has(normalized);
    }).length;
}

function renderQuestionBankModule(container) {
    if (!container) container = document.getElementById('view-container');
    if (!container) return;

    const questionBank = Array.isArray(appState.questionBank) ? appState.questionBank : [];
    const allQuestionBankGroups = Array.isArray(appState.questionBankGroups) ? appState.questionBankGroups : [];
    const subjects = Array.isArray(appState.subjects) ? appState.subjects : [];
    const classes = Array.isArray(appState.classes) ? appState.classes : [];

    // Jika data belum termuat di RAM, muat dari server secara otomatis
    if (!appState._questionBankLoaded && (allQuestionBankGroups.length === 0 || questionBank.length === 0) && !appState._loadingQuestionBank) {
        appState._loadingQuestionBank = true;
        container.innerHTML = `
            <div class="bg-white p-12 rounded-3xl text-center text-slate-500 font-semibold border border-slate-100 shadow-sm">
                <i class="fa-solid fa-spinner animate-spin text-2xl text-emerald-600 block mb-3"></i>
                <span class="text-sm">Memuat data bank soal dari server...</span>
            </div>
        `;
        loadQuestionBankFromServer().then(() => {
            appState._loadingQuestionBank = false;
            renderQuestionBankModule(container);
        }).catch(() => {
            appState._loadingQuestionBank = false;
            renderQuestionBankModule(container);
        });
        return;
    }

    const isTeacher = appState.role === 'teacher';
    let questionBankGroups = allQuestionBankGroups;
    let allowedSubjectNames = '';

    if (isTeacher) {
        const allowed = getTeacherAllowedSubjects();
        const allowedIds = allowed.map(s => String(s.id));
        const allowedNames = allowed.map(s => String(s.name).toLowerCase());
        const normalize = (str) => String(str || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        const allowedNormNames = allowed.map(s => normalize(s.name));

        allowedSubjectNames = allowed.map(s => qbEscapeHtml(s.name)).join(', ') || 'Belum diatur';

        // Filter ketat: Hanya bank soal yang sesuai dengan mapel yang diampu oleh guru ini
        questionBankGroups = allQuestionBankGroups.filter(bg => {
            const bgSubId = String(bg.subjectId || '').trim();
            if (allowedIds.includes(bgSubId)) return true;

            // Cari objek mapel dari bg.subjectId
            const sub = subjects.find(s => String(s.id) === bgSubId);
            if (sub && (allowedIds.includes(String(sub.id)) || allowedNames.includes(String(sub.name).toLowerCase()))) {
                return true;
            }

            // Cek jika subjectId / code di group menggunakan nama mapel langsung
            const normBgSub = normalize(bgSubId);
            const normBgCode = normalize(bg.code);
            return allowedNormNames.some(an => an === normBgSub || normBgSub.includes(an) || normBgCode.includes(an));
        });
    }

    // Samakan UX dengan Jadwal Ujian: item terbaru selalu tampil paling atas.
    questionBankGroups = qbSortNewestFirst(questionBankGroups);

    const activeCode = appState.activeBankGroupCode || '';

    // Soal yatim: kodenya tidak cocok dengan bank soal mana pun di madrasah
    // ini. Dihitung terhadap SEMUA bank (bukan saringan mapel guru) dan,
    // untuk guru, hanya yatim yang bisa dihapus server untuk guru itu —
    // supaya tombol "Bersihkan Soal Yatim" benar-benar bisa sampai nol.
    const orphanCount = qbOrphanCount(questionBank, allQuestionBankGroups, isTeacher, isTeacher ? qbTeacherSubjectRefs(getTeacherAllowedSubjects()) : null);

    // QB_COLLECTIONS_V1: tingkat grup di atas bank soal (kode).
    const bankCollections = Array.isArray(appState.questionBankCollections) ? appState.questionBankCollections : [];
    const activeCollectionId = appState.activeBankCollectionId || null;
    const activeCollection = activeCollectionId && activeCollectionId !== 'NONE'
        ? bankCollections.find(c => String(c.id) === String(activeCollectionId))
        : null;

    if (!activeCode && bankCollections.length > 0 && !activeCollectionId) {
        const countByCode = {};
        (questionBank || []).forEach(q => {
            const k = String(q.code || '').trim().toLowerCase();
            countByCode[k] = (countByCode[k] || 0) + 1;
        });
        const banksIn = (colId) => (questionBankGroups || []).filter(bg => colId === 'NONE'
            ? !String(bg.collectionId || '').trim()
            : String(bg.collectionId || '') === String(colId));
        const questionsIn = (colId) => banksIn(colId).reduce((sum, bg) => sum + (countByCode[String(bg.code || '').trim().toLowerCase()] || 0), 0);
        const unassignedCount = banksIn('NONE').length;
        container.innerHTML = `
            <div class="space-y-6 pb-8">
                <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-3xl shadow-sm border border-slate-100">
                    <div>
                        <h1 class="text-xl sm:text-2xl font-bold text-slate-800">Grup Bank Soal</h1>
                        <p class="text-xs text-slate-400 mt-0.5">Pilih grup untuk melihat bank soal di dalamnya (${bankCollections.length} grup, ${questionBankGroups.length} bank soal)</p>
                    </div>
                    <div class="flex items-center space-x-2">
                        <button type="button" onclick="openConvertQuestionModal()" class="px-4 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-2xl text-xs shadow flex items-center space-x-2 transition cursor-pointer">
                            <i class="fa-solid fa-arrows-rotate"></i><span>Convert Soal</span>
                        </button>
                        <button type="button" onclick="openBankCollectionModal()" class="px-5 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-2xl text-xs shadow flex items-center space-x-2 transition cursor-pointer">
                            <i class="fa-solid fa-plus"></i><span>Tambah Grup</span>
                        </button>
                    </div>
                </div>
                <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                    ${bankCollections.map(col => `
                        <div class="bg-white p-6 rounded-3xl border shadow-sm space-y-4 flex flex-col justify-between hover:border-emerald-500 transition">
                            <div>
                                <div class="flex justify-between items-start">
                                    <h3 class="font-black text-slate-900 text-xl sm:text-2xl tracking-tight break-all leading-tight">${qbEscapeHtml(col.name || 'Grup')}</h3>
                                    <div class="flex items-center space-x-1 shrink-0">
                                        <button type="button" onclick="openBankCollectionModal(${qbInlineArg(col.id)})" class="p-1.5 bg-blue-50 hover:bg-blue-100 text-blue-600 rounded-xl transition cursor-pointer" title="Edit Grup"><i class="fa-solid fa-pen-to-square text-xs"></i></button>
                                        <button type="button" onclick="deleteBankCollection(${qbInlineArg(col.id)})" class="text-rose-400 hover:text-rose-600 p-1 cursor-pointer" title="Hapus Grup (bank soal tidak ikut terhapus)"><i class="fa-solid fa-trash"></i></button>
                                    </div>
                                </div>
                                <p class="text-[11px] text-slate-500 mt-2 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                                    <span><i class="fa-solid fa-layer-group mr-1 text-emerald-600"></i>${banksIn(col.id).length} Bank Soal</span>
                                    <span><i class="fa-solid fa-list-check mr-1 text-emerald-600"></i>${questionsIn(col.id)} Butir Soal</span>
                                </p>
                            </div>
                            <button type="button" onclick="selectBankCollection(${qbInlineArg(col.id)})" class="py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-2xl text-xs shadow transition cursor-pointer">Buka Grup</button>
                        </div>
                    `).join('')}
                    ${unassignedCount > 0 ? `
                        <div class="bg-white p-6 rounded-3xl border border-dashed shadow-sm space-y-4 flex flex-col justify-between hover:border-slate-400 transition">
                            <div>
                                <h3 class="font-black text-slate-500 text-xl sm:text-2xl tracking-tight leading-tight">Tanpa Grup</h3>
                                <p class="text-[11px] text-slate-500 mt-2 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                                    <span><i class="fa-solid fa-layer-group mr-1 text-slate-400"></i>${unassignedCount} Bank Soal</span>
                                    <span><i class="fa-solid fa-list-check mr-1 text-slate-400"></i>${questionsIn('NONE')} Butir Soal</span>
                                </p>
                            </div>
                            <button type="button" onclick="selectBankCollection('NONE')" class="py-2.5 bg-slate-600 hover:bg-slate-700 text-white font-semibold rounded-2xl text-xs shadow transition cursor-pointer">Buka</button>
                        </div>
                    ` : ''}
                </div>
            </div>
        `;
        return;
    }

    if (!activeCode && activeCollectionId) {
        questionBankGroups = questionBankGroups.filter(bg => activeCollectionId === 'NONE'
            ? !String(bg.collectionId || '').trim()
            : String(bg.collectionId || '') === String(activeCollectionId));
    }

    if (!activeCode) {
        container.innerHTML = `
            <div class="space-y-6 pb-8">
                <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-3xl shadow-sm border border-slate-100">
                    <div>
                        ${activeCollectionId ? `<button type="button" onclick="selectBankCollection(null)" class="mb-2 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl text-[11px] transition cursor-pointer"><i class="fa-solid fa-arrow-left mr-1"></i>Semua Grup</button>` : ''}
                        <h1 class="text-xl sm:text-2xl font-bold text-slate-800">${activeCollectionId ? qbEscapeHtml(activeCollectionId === 'NONE' ? 'Tanpa Grup' : (activeCollection ? activeCollection.name : 'Grup')) : 'Bank Soal Madrasah'}</h1>
                        <p class="text-xs text-slate-400 mt-0.5">
                            ${isTeacher 
                                ? `Bank Soal Mapel Anda: <span class="font-semibold text-emerald-700">${allowedSubjectNames}</span> (${questionBankGroups.length} Bank Soal)` 
                                : `Kelola semua bank soal madrasah (${questionBankGroups.length} Bank Soal, ${questionBank.length} Butir Soal)`
                            }
                        </p>
                    </div>
                    <div class="flex items-center space-x-2">
                        <button type="button" onclick="openConvertQuestionModal()" class="px-4 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-2xl text-xs shadow flex items-center space-x-2 transition cursor-pointer">
                            <i class="fa-solid fa-arrows-rotate"></i><span>Convert Soal</span>
                        </button>
                        <button type="button" onclick="openBankCollectionModal()" class="px-4 py-3 bg-slate-700 hover:bg-slate-800 text-white font-semibold rounded-2xl text-xs shadow flex items-center space-x-2 transition cursor-pointer">
                            <i class="fa-solid fa-layer-group"></i><span>Tambah Grup</span>
                        </button>
                        <button type="button" onclick="openQuestionBankGroupModal()" class="px-5 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-2xl text-xs shadow flex items-center space-x-2 transition cursor-pointer">
                            <i class="fa-solid fa-plus"></i><span>Tambah Soal</span>
                        </button>
                        ${orphanCount > 0 ? `
                        <button type="button" onclick="cleanupOrphanQuestions()" class="px-4 py-3 bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded-2xl text-xs shadow flex items-center space-x-2 transition cursor-pointer" title="Hapus soal yang bank soalnya sudah tidak ada">
                            <i class="fa-solid fa-broom"></i><span>Bersihkan Soal Yatim (${orphanCount})</span>
                        </button>` : ''}
                    </div>
                </div>

                <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                    ${questionBankGroups.length === 0 ? `
                        <div class="bg-white p-12 rounded-3xl text-center text-slate-400 text-sm border col-span-2 space-y-3">
                            <i class="fa-solid fa-box-open text-4xl text-slate-300"></i>
                            <p class="font-semibold text-slate-600">
                                ${isTeacher 
                                    ? `Belum ada bank soal untuk mata pelajaran Anda (${allowedSubjectNames}).` 
                                    : 'Belum ada kode bank soal di sistem.'
                                }
                            </p>
                            <p class="text-xs text-slate-400">Klik tombol "Tambah Soal" di atas untuk membuat bank soal baru.</p>
                        </div>
                    ` : questionBankGroups.map(bg => {
                        const subObj = subjects.find(s => String(s.id) === String(bg.subjectId));
                        const clsObj = classes.find(c => String(c.id) === String(bg.classId));
                        const count = questionBank.filter(q => q && String(q.code).trim().toLowerCase() === String(bg.code).trim().toLowerCase()).length;

                        return `
                            <div class="bg-white p-6 rounded-3xl border shadow-sm space-y-4 flex flex-col justify-between hover:border-emerald-500 transition">
                                <div>
                                    <div class="flex justify-between items-start">
                                        <h3 class="font-black text-slate-900 text-xl sm:text-2xl tracking-tight font-mono break-all leading-tight">${qbEscapeHtml(bg.code)}</h3>
                                        <div class="flex items-center space-x-1 shrink-0">
                                            <button type="button" onclick="openQuestionBankGroupModal(${qbInlineArg(bg.id)})" class="p-1.5 bg-blue-50 hover:bg-blue-100 text-blue-600 rounded-xl transition cursor-pointer" title="Edit Bank Soal (kode/mapel/kelas)"><i class="fa-solid fa-pen-to-square text-xs"></i></button>
                                            ${!isTeacher ? `<button type="button" onclick="window.openShareBankModal(${qbInlineArg(bg.id)}, ${qbInlineArg(bg.code)}, ${qbInlineArg(JSON.stringify(bg.sharedTeacherIds || []))})" class="p-1.5 bg-violet-50 hover:bg-violet-100 text-violet-600 rounded-xl transition cursor-pointer" title="Bagikan ke guru"><i class="fa-solid fa-share-nodes text-xs"></i></button>` : ''}
                                            <button type="button" onclick="deleteQuestionBankGroup(${qbInlineArg(bg.id)})" class="text-rose-400 hover:text-rose-600 p-1 cursor-pointer"><i class="fa-solid fa-trash"></i></button>
                                        </div>
                                    </div>
                                    <p class="text-[11px] text-slate-500 mt-2 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                                        <span><i class="fa-solid fa-book-open mr-1 text-emerald-600"></i>${qbEscapeHtml(subObj ? subObj.name : 'Mata Pelajaran')}</span>
                                        <span><i class="fa-solid fa-school mr-1 text-emerald-600"></i>${qbEscapeHtml(clsObj ? clsObj.name : 'Kelas')}</span>
                                        <span><i class="fa-solid fa-layer-group mr-1 text-emerald-600"></i>${count} Butir</span>
                                    </p>
                                </div>
                                <div class="grid grid-cols-2 gap-2 mt-2">
                                    <button type="button" onclick="selectQuestionBankGroup(${qbInlineArg(bg.code)})" class="py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-2xl text-xs shadow transition cursor-pointer">Kelola Soal</button>
                                    <button type="button" onclick="openPreviewQuestionBankModal(${qbInlineArg(bg.code)})" class="py-2.5 bg-slate-800 hover:bg-slate-900 text-white font-semibold rounded-2xl text-xs shadow transition cursor-pointer"><i class="fa-solid fa-eye mr-1"></i>Pratinjau</button>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
            </div>
        `;
        return;
    }

    const group = questionBankGroups.find(bg => String(bg.code) === String(activeCode));
    if (!group) {
        appState.activeBankGroupCode = null;
        renderQuestionBankModule(container);
        return;
    }
    const subObj = subjects.find(s => String(s.id) === String(group?.subjectId));
    const clsObj = classes.find(c => String(c.id) === String(group?.classId));
    const questions = qbSortNewestFirst(
        questionBank.filter(q => q && String(q.code).trim().toLowerCase() === String(activeCode).trim().toLowerCase())
    );

    container.innerHTML = `
        <div class="space-y-6 pb-8">
            <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-3xl shadow-sm border border-slate-100">
                <div class="flex items-center space-x-3">
                    <button type="button" onclick="appState.activeBankGroupCode = null; renderQuestionBankModule(document.getElementById('view-container'));" class="p-2.5 bg-slate-100 hover:bg-slate-200 rounded-2xl text-slate-700 transition">
                        <i class="fa-solid fa-arrow-left"></i>
                    </button>
                    <div>
                        <span class="px-2.5 py-1 bg-emerald-100 text-emerald-800 rounded-xl text-xs font-bold font-mono">${qbEscapeHtml(activeCode)}</span>
                        <h1 class="text-lg sm:text-xl font-bold text-slate-800 mt-1">${qbEscapeHtml(subObj ? subObj.name : '')} - ${qbEscapeHtml(clsObj ? clsObj.name : '')}</h1>
                    </div>
                </div>

                <div class="flex flex-wrap gap-2 w-full sm:w-auto">
                    <button type="button" onclick="openAddSingleQuestionModal(${qbInlineArg(activeCode)})" class="px-3.5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-2xl text-xs shadow flex items-center space-x-2 transition">
                        <i class="fa-solid fa-plus"></i><span>Tambah Soal</span>
                    </button>
                    <button type="button" onclick="openAIGeneratorModal(${qbInlineArg(activeCode)})" class="px-3.5 py-2.5 bg-teal-600 hover:bg-teal-700 text-white font-semibold rounded-2xl text-xs shadow flex items-center space-x-2 transition">
                        <i class="fa-solid fa-wand-magic-sparkles"></i><span>Generate AI</span>
                    </button>
                    <button type="button" onclick="openQuestionImportModal(${qbInlineArg(activeCode)})" class="px-3.5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-2xl text-xs shadow flex items-center space-x-2 transition">
                        <i class="fa-solid fa-file-arrow-up"></i><span>Import Soal</span>
                    </button>
                    <button type="button" onclick="openPreviewQuestionBankModal(${qbInlineArg(activeCode)})" class="px-3.5 py-2.5 bg-slate-800 hover:bg-slate-900 text-white rounded-2xl text-xs font-semibold shadow flex items-center space-x-2 transition cursor-pointer">
                        <i class="fa-solid fa-eye"></i><span>Pratinjau & Cetak</span>
                    </button>
                </div>
            </div>

            <div class="space-y-4">
                ${questions.length === 0 ? `
                    <div class="bg-white p-12 rounded-3xl text-center text-slate-400 text-sm border">Belum ada butir soal dalam kode ini. Klik "Tambah Soal", "Generate AI" atau "Import Soal" untuk mengisi bank soal.</div>
                ` : questions.map((q, idx) => `
                    <div class="bg-white p-5 rounded-3xl border shadow-sm space-y-3">
                        <div class="flex justify-between items-center">
                            <div class="flex items-center space-x-2">
                                <span class="px-2.5 py-1 bg-emerald-100 text-emerald-800 text-xs font-bold rounded-xl">Soal No. ${idx + 1}</span>
                                <span class="px-2.5 py-1 ${q.type === 'essay' ? 'bg-amber-100 text-amber-800' : 'bg-blue-100 text-blue-800'} text-xs font-semibold rounded-xl uppercase">${q.type === 'essay' ? 'Essay' : 'Pilihan Ganda'}</span>
                            </div>
                            <div class="flex items-center space-x-1.5">
                                <button type="button" onclick="openEditSingleQuestionModal(${qbInlineArg(q.id)})" class="p-1.5 bg-blue-50 hover:bg-blue-100 text-blue-600 rounded-xl transition cursor-pointer" title="Edit Soal">
                                    <i class="fa-solid fa-pen-to-square text-xs"></i>
                                </button>
                                <button type="button" onclick="deleteIndividualQuestion(${qbInlineArg(q.id)})" class="p-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-xl transition cursor-pointer" title="Hapus Soal">
                                    <i class="fa-solid fa-trash-can text-xs"></i>
                                </button>
                            </div>
                        </div>
                        <div class="font-semibold text-slate-800 text-sm sm:text-base leading-relaxed">${qbRenderQuestionText(q.question)}</div>
                        ${((q.imageUrl || q.image) && (!q.question || !q.question.includes(q.imageUrl || q.image))) ? `
                            <div class="my-2">
                                <img src="${qbSafeImageSrc(q.imageUrl || q.image)}" class="max-h-56 rounded-2xl border border-slate-200 object-contain shadow-sm" alt="Gambar Soal"/>
                            </div>
                        ` : ''}
                        ${q.type === 'essay' ? `
                            <div class="p-3 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900 space-y-1">
                                <p class="font-bold">Kunci Esay:</p>
                                <p>${qbEscapeHtml(q.answer || '')}</p>
                            </div>
                        ` : `
                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                                ${(q.options || []).map((opt, oIdx) => {
                                    const letter = String.fromCharCode(65 + oIdx);
                                    const rawAns = String(q.answer || q.answerKey || '').trim();
                                    const isMatch = opt === q.answer || rawAns.toUpperCase() === letter || rawAns.toUpperCase() === opt.toUpperCase() || (q.correctOptionText && q.correctOptionText === opt);
                                    return `
                                        <div class="p-2.5 rounded-xl border ${isMatch ? 'bg-emerald-50 border-emerald-300 font-bold text-emerald-800' : 'bg-slate-50 border-slate-100 text-slate-700'}">
                                            <span class="font-bold mr-1">${letter}.</span> ${qbEscapeHtml(opt)}
                                            ${((q.optionImages || [])[oIdx]) ? `<img src="${qbSafeImageSrc((q.optionImages || [])[oIdx])}" class="block mt-1.5 max-h-32 rounded-xl border object-contain" alt="Gambar Opsi ${letter}"/>` : ''}
                                        </div>
                                    `;
                                }).join('')}
                            </div>
                        `}
                        ${q.explanation ? `
                            <div class="p-2.5 bg-slate-50 border rounded-2xl text-xs text-slate-600">
                                <span class="font-bold text-slate-700">Pembahasan:</span> ${qbEscapeHtml(q.explanation)}
                            </div>
                        ` : ''}
                    </div>
                `).join('')}
            </div>
        </div>
    `;

    if (typeof window.renderMathInElementSafely === 'function') {
        window.renderMathInElementSafely(container);
    }
}

function selectQuestionBankGroup(code) {
    appState.activeBankGroupCode = code;
    renderQuestionBankModule(document.getElementById('view-container'));
}

// QB_COLLECTIONS_V1: grup di atas bank soal (kode).
function selectBankCollection(id) {
    appState.activeBankCollectionId = id || null;
    appState.activeBankGroupCode = null;
    renderQuestionBankModule(document.getElementById('view-container'));
}

// QB_COLLECTIONS_TENANT_V1 — identitas tenant untuk grup/bank baru di sisi klien.
// Server tetap menandai ulang dari sesi (tagNewRecord), tapi objek lokal wajib
// membawa tenant supaya mode offline & daftar lokal bisa membedakan grup
// antar madrasah (sebelumnya grup baru tidak membawa tenan sama sekali).
function qbCurrentTenantTag() {
    const u = (typeof appState !== 'undefined' && appState.currentUser) || {};
    const active = (typeof window !== 'undefined' && window.__activeTenant) || {};
    const mid = String(u.madrasahId || u.madrasahSlug || active.id || active.slug || 'default');
    const m = (typeof appState !== 'undefined' && Array.isArray(appState.madrasahs) ? appState.madrasahs : []).find(x => String(x.id) === mid || String(x.slug) === mid);
    return { madrasahId: m ? m.id : mid, madrasahSlug: m ? m.slug : mid };
}

function openBankCollectionModal(editId = null) {
    const editing = editId ? (appState.questionBankCollections || []).find(c => String(c.id) === String(editId)) : null;
    const modal = document.getElementById('modal-container');
    modal.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
            <div class="bg-white w-full max-w-md rounded-3xl shadow-2xl p-6 space-y-4">
                <div class="flex justify-between items-center"><h3 class="font-bold text-slate-800">${editing ? 'Edit Grup Bank Soal' : 'Tambah Grup Bank Soal'}</h3><button type="button" onclick="closeModal()"><i class="fa-solid fa-xmark text-lg"></i></button></div>
                <form onsubmit="saveBankCollection(event)" class="space-y-3 text-xs sm:text-sm">
                    <div>
                        <label class="block text-xs uppercase text-slate-500 mb-1">Nama Grup</label>
                        <input type="text" id="qbc-name" value="${qbEscapeAttr(editing ? editing.name : '')}" required placeholder="misal: Kelas VI, Kelas X, PAS 2026" class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl">
                        ${editing ? `<input type="hidden" id="qbc-edit-id" value="${qbEscapeAttr(editing.id)}">` : ''}
                    </div>
                    <p class="text-[11px] text-slate-400">Grup mengelompokkan beberapa bank soal (kode). Bank soal dimasukkan ke grup lewat pilihan "Grup Bank Soal" saat membuat/mengedit bank soal.</p>
                    <div class="flex justify-end space-x-2 pt-2">
                        <button type="button" onclick="closeModal()" class="px-4 py-2 bg-slate-100 rounded-xl">Batal</button>
                        <button type="submit" class="px-4 py-2 bg-emerald-600 text-white rounded-xl font-semibold">Simpan</button>
                    </div>
                </form>
            </div>
        </div>
    `;
}

async function saveBankCollection(e) {
    e.preventDefault();
    const name = document.getElementById('qbc-name').value.trim();
    const editId = document.getElementById('qbc-edit-id')?.value || null;
    if (!name) { showToast('Nama grup wajib diisi.', 'error'); return; }
    // QB_COLLECTIONS_TENANT_V1: nama grup tidak boleh kembar di madrasah ini —
    // dua grup bernama sama membingungkan (kartu terlihat sama) dan soal
    // gampang tertukar antar grup.
    const dupName = (appState.questionBankCollections || []).find(c => String(c.id) !== String(editId || '') && String(c.name || '').trim().toLowerCase() === name.toLowerCase());
    if (dupName) { showToast('Nama grup sudah dipakai di madrasah ini. Buka grup yang sudah ada, atau pakai nama lain.', 'error'); return; }
    if (!Array.isArray(appState.questionBankCollections)) appState.questionBankCollections = [];
    let col;
    if (editId) {
        col = appState.questionBankCollections.find(c => String(c.id) === String(editId));
        if (!col) { showToast('Grup tidak ditemukan.', 'error'); return; }
        col.name = name;
    } else {
        col = { id: 'QBC' + Date.now(), name, createdAt: new Date().toISOString(), ...qbCurrentTenantTag() };
        appState.questionBankCollections.push(col);
    }
    try {
        await fetch('/api/question-bank-collections', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: col.id, name })
        });
    } catch (err) {}
    saveState('questionBankCollections');
    closeModal();
    showToast('Grup bank soal berhasil disimpan!', 'success');
    renderQuestionBankModule(document.getElementById('view-container'));
}

async function deleteBankCollection(id) {
    showConfirmModal('Hapus grup ini? Bank soal di dalamnya TIDAK ikut terhapus, hanya dilepas dari grup.', async () => {
        appState.questionBankCollections = (appState.questionBankCollections || []).filter(c => String(c.id) !== String(id));
        (appState.questionBankGroups || []).forEach(bg => {
            if (String(bg.collectionId || '') === String(id)) bg.collectionId = '';
        });
        if (String(appState.activeBankCollectionId || '') === String(id)) appState.activeBankCollectionId = null;
        saveState('questionBankCollections');
        saveState('questionBankGroups');
        try {
            const res = await fetch(`/api/question-bank-collections/${encodeURIComponent(id)}`, { method: 'DELETE' });
            if (!res.ok) {
                const payload = await res.json().catch(() => null);
                throw new Error((payload && payload.message) || 'Gagal menghapus grup di server.');
            }
            showToast('Grup berhasil dihapus. Bank soal di dalamnya tetap ada.', 'success');
        } catch (err) {
            showToast((err && err.message) || 'Gagal menghapus grup di server.', 'error');
            if (typeof syncKeyFromServer === 'function') {
                await syncKeyFromServer('questionBankCollections');
                await syncKeyFromServer('questionBankGroups');
            }
        }
        renderQuestionBankModule(document.getElementById('view-container'));
    });
}

function openQuestionBankGroupModal(editId = null) {
    const allowedSubjects = getTeacherAllowedSubjects();
    const editing = editId ? (appState.questionBankGroups || []).find(bg => String(bg.id) === String(editId)) : null;
    const modal = document.getElementById('modal-container');
    modal.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
            <div class="bg-white w-full max-w-md rounded-3xl shadow-2xl p-6 space-y-4">
                <div class="flex justify-between items-center"><h3 class="font-bold text-slate-800">${editing ? 'Edit Bank Soal' : 'Tambah Bank Soal Baru'}</h3><button type="button" onclick="closeModal()"><i class="fa-solid fa-xmark text-lg"></i></button></div>
                <form onsubmit="saveQuestionBankGroup(event)" class="space-y-3 text-xs sm:text-sm">
                    <div>
                        <label class="block text-xs uppercase text-slate-500 mb-1">Kode Soal</label>
                        <input type="text" id="gb-code" value="${qbEscapeAttr(editing ? editing.code : qbNextBankCode(appState.questionBankGroups, appState.questionBank))}" required class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl font-mono">
                    ${editing ? `<input type="hidden" id="gb-edit-id" value="${qbEscapeAttr(editing.id)}">` : ''}
                    </div>
                    <div>
                        <label class="block text-xs uppercase text-slate-500 mb-1">Mata Pelajaran</label>
                        <select id="gb-mapel" class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl" required>
                            ${allowedSubjects.map(s => `<option value="${qbEscapeAttr(s.id)}" ${editing && String(editing.subjectId) === String(s.id) ? 'selected' : ''}>${qbEscapeHtml(s.name)}</option>`).join('')}
                        </select>
                    </div>
                    <div>
                        <label class="block text-xs uppercase text-slate-500 mb-1">Kelas</label>
                        <select id="gb-kelas" class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl" required>
                            ${(appState.classes || []).map(c => `<option value="${qbEscapeAttr(c.id)}" ${editing && String(editing.classId) === String(c.id) ? 'selected' : ''}>${qbEscapeHtml(c.name)}</option>`).join('')}
                        </select>
                    </div>
                    <div>
                        <label class="block text-xs uppercase text-slate-500 mb-1">Grup Bank Soal</label>
                        <select id="gb-collection" class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl">
                            <option value="">(Tanpa Grup)</option>
                            ${(appState.questionBankCollections || []).map(c => `<option value="${qbEscapeAttr(c.id)}" ${(editing ? String(editing.collectionId || '') : String(appState.activeBankCollectionId && appState.activeBankCollectionId !== 'NONE' ? appState.activeBankCollectionId : '')) === String(c.id) ? 'selected' : ''}>${qbEscapeHtml(c.name)}</option>`).join('')}
                        </select>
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

async function saveQuestionBankGroup(e) {
    e.preventDefault();
    const code = document.getElementById('gb-code').value.trim();
    const subjectId = document.getElementById('gb-mapel').value;
    const classId = document.getElementById('gb-kelas').value;
    const collectionId = document.getElementById('gb-collection')?.value || ''; // QB_COLLECTIONS_V1
    const editId = document.getElementById('gb-edit-id')?.value || null;

    if (!code) { showToast('Kode wajib diisi.', 'error'); return; }

    // QB_COLLECTIONS_TENANT_V1: kode bank tidak boleh kembar di madrasah ini.
    // Soal menempel ke bank lewat KODE (bukan id grup), jadi bank baru dengan
    // kode yang sama langsung menampilkan soal bank lama — terlihat "sudah
    // ada isinya" padahal itu soal grup lain.
    const dupCode = (appState.questionBankGroups || []).find(bg => String(bg.id) !== String(editId || '') && String(bg.code || '').trim().toLowerCase() === code.toLowerCase());
    if (dupCode) { showToast('Kode bank soal sudah dipakai di madrasah ini. Buka bank soal yang sudah ada, atau pakai kode lain.', 'error'); return; }

    // QB_ORPHAN_ADOPT_V1: kode ini mungkin masih dipakai soal yatim (bank
    // lamanya sudah terhapus). Bank berkode itu akan langsung mengadopsi
    // soal yatimnya — minta konfirmasi dulu supaya tidak kaget.
    const adoptOrphans = qbOrphansWithCode(appState.questionBank, appState.questionBankGroups, code);
    const proceedSave = async () => {
    if (editId) {
        const grp = (appState.questionBankGroups || []).find(bg => String(bg.id) === String(editId));
        if (!grp) { showToast('Bank soal tidak ditemukan.', 'error'); return; }
        const oldCode = grp.code;
        // PUT dulu: penolakan server (mis. kode kembar 409) tidak boleh
        // meninggalkan perubahan lokal yang tidak diakui server. Gagal
        // jaringan (offline) tetap menyimpan lokal seperti sebelumnya.
        let serverRejected = null;
        try {
            const res = await fetch(`/api/question-bank-groups/${encodeURIComponent(editId)}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ code, subjectId, classId, collectionId })
            });
            const payload = await res.json().catch(() => null);
            if (!res.ok) serverRejected = (payload && payload.message) || 'Gagal memperbarui bank soal di server.';
        } catch (err) {}
        if (serverRejected) {
            showToast(serverRejected, 'error');
            if (typeof syncKeyFromServer === 'function') {
                await syncKeyFromServer('questionBankGroups');
                await syncKeyFromServer('questionBank');
            }
            renderQuestionBankModule(document.getElementById('view-container'));
            return;
        }
        grp.code = code;
        grp.subjectId = subjectId;
        grp.classId = classId;
        grp.collectionId = collectionId; // QB_COLLECTIONS_V1
        // Jika kode berubah, ikutkan semua soal lama ke kode baru agar butir tidak terpisah
        if (oldCode !== code) {
            (appState.questionBank || []).forEach(q => {
                if (String(q.code).trim().toLowerCase() === String(oldCode).trim().toLowerCase()) q.code = code;
            });
            saveState('questionBank');
        }
        saveState('questionBankGroups');
        closeModal();
        showToast('Bank soal berhasil diperbarui!', 'success');
        renderQuestionBankModule(document.getElementById('view-container'));
        return;
    }

    const newGroup = { id: 'BG' + Date.now(), code, subjectId, classId, collectionId, createdAt: new Date().toISOString(), ...qbCurrentTenantTag() }; // QB_COLLECTIONS_V1
    let savedGroup = newGroup;
    let serverRejected = null;
    try {
        const res = await fetch('/api/question-bank-groups', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(newGroup)
        });
        const payload = await res.json().catch(() => null);
        if (!res.ok) serverRejected = (payload && payload.message) || 'Gagal menyimpan bank soal di server.';
        else if (payload && payload.group) savedGroup = payload.group;
    } catch (err) {}
    if (serverRejected) {
        showToast(serverRejected, 'error');
        if (typeof syncKeyFromServer === 'function') await syncKeyFromServer('questionBankGroups');
        renderQuestionBankModule(document.getElementById('view-container'));
        return;
    }
    appState.questionBankGroups.push(savedGroup);

    saveState('questionBankGroups');
    closeModal();
    showToast('Bank soal berhasil disimpan!', 'success');
    renderQuestionBankModule(document.getElementById('view-container'));
    };
    if (adoptOrphans.length > 0) {
        showConfirmModal(`Ada ${adoptOrphans.length} soal yatim berkode "${code}" (bank soalnya sudah terhapus). Soal itu akan langsung masuk ke bank soal ini. Lanjutkan?`, proceedSave);
        return;
    }
    await proceedSave();
}

async function deleteQuestionBankGroup(id) {
    showConfirmModal('Apakah Anda yakin ingin menghapus bank soal ini? Semua soal di dalamnya akan ikut terhapus.', async () => {
        const groupToDelete = appState.questionBankGroups.find(bg => String(bg.id) === String(id));
        appState.questionBankGroups = appState.questionBankGroups.filter(bg => String(bg.id) !== String(id));
        saveState('questionBankGroups');

        if (groupToDelete) {
            // Samakan dengan hitungan kartu bank: kode dicocokkan tanpa spasi & huruf besar-kecil
            const deletedCode = String(groupToDelete.code || '').trim().toLowerCase();
            appState.questionBank = (appState.questionBank || []).filter(q => String(q.code || '').trim().toLowerCase() !== deletedCode);
            saveState('questionBank');
        }

        try {
            const res = await fetch(`/api/question-bank-groups/${id}`, {
                method: 'DELETE'
            });
            const payload = await res.json().catch(() => null);
            if (!res.ok) {
                throw new Error((payload && payload.message) || 'Gagal menghapus bank soal di server.');
            }
            const n = payload && typeof payload.deletedQuestions === 'number' ? payload.deletedQuestions : null;
            showToast(n === null ? 'Bank soal berhasil dihapus!' : `Bank soal berhasil dihapus! ${n} soal di dalamnya ikut terhapus.`, 'success');
        } catch (err) {
            showToast((err && err.message) || 'Gagal menghapus bank soal di server.', 'error');
            // Hapus lokal tadi hanya optimistis — pulihkan tampilan dari server
            if (typeof syncKeyFromServer === 'function') {
                await syncKeyFromServer('questionBankGroups');
                await syncKeyFromServer('questionBank');
            }
        }

        renderQuestionBankModule(document.getElementById('view-container'));
    });
}

// Hapus soal yatim: soal yang kodenya tidak cocok dengan bank soal mana pun
// (sisa hapusan bank sebelum server ikut menghapus soalnya).
async function cleanupOrphanQuestions() {
    showConfirmModal('Hapus semua soal yang bank soalnya sudah tidak ada? Soal yang masih punya bank tidak ikut terhapus.', async () => {
        try {
            const res = await fetch('/api/questions/cleanup-orphans', { method: 'POST' });
            const payload = await res.json().catch(() => null);
            if (!res.ok) {
                throw new Error((payload && payload.message) || 'Gagal membersihkan soal yatim.');
            }
            const n = payload && typeof payload.deletedCount === 'number' ? payload.deletedCount : 0;
            showToast(n > 0 ? `${n} soal yatim berhasil dihapus.` : 'Tidak ada soal yatim.', 'success');
            if (typeof syncKeyFromServer === 'function') {
                await syncKeyFromServer('questionBank');
            }
        } catch (err) {
            showToast((err && err.message) || 'Gagal membersihkan soal yatim.', 'error');
        }
        renderQuestionBankModule(document.getElementById('view-container'));
    });
}

async function deleteIndividualQuestion(id) {
    showConfirmModal('Apakah Anda yakin ingin menghapus butir soal ini?', async () => {
        appState.questionBank = (appState.questionBank || []).filter(q => String(q.id) !== String(id));
        saveState('questionBank');

        try {
            await fetch(`/api/questions/${id}`, {
                method: 'DELETE'
            });
        } catch (err) {}

        showToast('Butir soal berhasil dihapus!', 'success');
        renderQuestionBankModule(document.getElementById('view-container'));
    });
}

window.__genMaterialText = '';

window.handleGenMaterialFile = async function(input) {
    const file = input.files && input.files[0];
    const info = document.getElementById('ai-gen-material-file-info');
    if (!file) return;
    if (info) info.textContent = 'Membaca ' + file.name + '...';
    try {
        const reader = new FileReader();
        const base64 = await new Promise((resolve, reject) => {
            reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
            reader.onerror = reject;
            reader.readAsDataURL(file);
        });
        const res = await fetch('/api/modul/parse-document', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fileName: file.name, fileType: file.type, fileBase64: base64 })
        });
        const data = await res.json();
        const text = String(data.extractedText || data.textContent || '').trim();
        if (!text) throw new Error('Tidak ada teks terbaca dari file.');
        window.__genMaterialText = text.slice(0, 30000);
        if (info) info.innerHTML = '<i class="fa-solid fa-check text-emerald-600 mr-1"></i>' + file.name + ' (' + Math.min(text.length, 30000).toLocaleString() + ' karakter)';
        showToast('Materi dari file siap dipakai.', 'success');
    } catch (err) {
        window.__genMaterialText = '';
        if (info) info.textContent = 'Gagal membaca file.';
        showToast('Gagal membaca file: ' + (err.message || err), 'error');
    }
};

window.resetGenMaterial = function() {
    window.__genMaterialText = '';
    const ta = document.getElementById('ai-gen-material');
    if (ta) ta.value = '';
    const fi = document.getElementById('ai-gen-material-file');
    if (fi) fi.value = '';
    const info = document.getElementById('ai-gen-material-file-info');
    if (info) info.textContent = '';
};

function openAIGeneratorModal(code) {
    const modal = document.getElementById('modal-container');
    modal.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
            <div id="modal-content-box" class="bg-white w-full max-w-md rounded-3xl shadow-2xl p-6 space-y-4">
                <div class="flex justify-between items-center">
                    <div class="flex items-center space-x-2">
                        <div class="w-8 h-8 rounded-xl bg-teal-50 text-teal-600 flex items-center justify-center font-bold">
                            <i class="fa-solid fa-layer-group"></i>
                        </div>
                        <h3 class="font-bold text-slate-800 text-sm sm:text-base">
                            <span>Penyusunan Butir Soal Hybrid</span>
                        </h3>
                    </div>
                    <button type="button" onclick="closeModal()"><i class="fa-solid fa-xmark text-lg text-slate-400 hover:text-slate-600"></i></button>
                </div>
                <form id="hybrid-gen-soal-form" class="space-y-3 text-xs sm:text-sm">
                    <div>
                        <label class="block text-xs uppercase text-slate-500 mb-1">Topik Materi</label>
                        <input type="text" id="ai-gen-topic" class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl" placeholder="Contoh: Hukum Tajwid & Mad Thabi'i">
                    </div>
                    <div class="grid grid-cols-2 gap-3">
                        <div>
                            <label class="block text-xs uppercase text-slate-500 mb-1">Jumlah PG</label>
                            <input type="number" id="ai-gen-mc-count" value="5" min="0" max="30" required class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl">
                        </div>
                        <div>
                            <label class="block text-xs uppercase text-slate-500 mb-1">Jumlah Esay</label>
                            <input type="number" id="ai-gen-essay-count" value="0" min="0" max="15" required class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl">
                        </div>
                    </div>
                    <div class="grid grid-cols-2 gap-3">
                        <div>
                            <label class="block text-xs uppercase text-slate-500 mb-1">Opsi PG</label>
                            <select id="ai-gen-option-count" class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl">
                                <option value="4">Sampai D (4 Opsi)</option>
                                <option value="5" selected>Sampai E (5 Opsi)</option>
                            </select>
                        </div>
                        <div>
                            <label class="block text-xs uppercase text-slate-500 mb-1">Tingkat Kesulitan</label>
                            <select id="ai-gen-level" class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl">
                                <option value="Mudah">Mudah</option>
                                <option value="Sedang" selected>Sedang</option>
                                <option value="Sulit">Sulit</option>
                            </select>
                        </div>
                    </div>
                    <div class="pt-2 border-t border-slate-100 space-y-2">
                        <label class="block text-xs uppercase text-slate-500 mb-1"><i class="fa-solid fa-book mr-1 text-teal-600"></i> Materi Sumber (opsional — soal dibuat dari materi ini)</label>
                        <textarea id="ai-gen-material" rows="3" class="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs" placeholder="Tempel materi di sini (opsional). Jika diisi + file diunggah, keduanya digabung."></textarea>
                        <div class="flex items-center gap-2 flex-wrap">
                            <label class="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-[11px] font-bold cursor-pointer">
                                <i class="fa-solid fa-file-import mr-1"></i> Impor Word/PDF
                                <input type="file" id="ai-gen-material-file" accept=".docx,.pdf,.txt" class="hidden" onchange="handleGenMaterialFile(this)" />
                            </label>
                            <span id="ai-gen-material-file-info" class="text-[11px] text-slate-500"></span>
                        </div>
                        <div>
                            <label class="block text-xs uppercase text-slate-500 mb-1">Instruksi Khusus (opsional)</label>
                            <input type="text" id="ai-gen-instruksi" class="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs" placeholder="Contoh: fokus pada subbab 2, tanpa soal hitungan" />
                        </div>
                        <p class="text-[10px] text-slate-400">Tanpa materi sumber: soal dibuat dari topik. Dengan materi sumber: topik boleh dikosongkan.</p>
                    </div>
                    <div class="flex items-center justify-end space-x-2 pt-3 border-t border-slate-100">
                        <button type="button" onclick="closeModal()" class="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold cursor-pointer transition">Batal</button>
                        <button type="button" onclick="executeNonAIGenerator(event, '${code}')" class="px-3.5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow flex items-center space-x-1.5 cursor-pointer transition">
                            <i class="fa-solid fa-calculator"></i><span>Generate Non-AI</span>
                        </button>
                        <button type="button" onclick="executeAIGenerator(event, '${code}')" class="px-3.5 py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold shadow flex items-center space-x-1.5 cursor-pointer transition">
                            <i class="fa-solid fa-wand-magic-sparkles"></i><span>Generate AI</span>
                        </button>
                    </div>
                </form>
            </div>
        </div>
    `;
}

function executeNonAIGenerator(e, code) {
    if (e) e.preventDefault();
    const topicInput = document.getElementById('ai-gen-topic');
    const topic = topicInput ? topicInput.value.trim() : '';
    const materialTyped = (document.getElementById('ai-gen-material') || {}).value || '';
    const materialText = ((window.__genMaterialText || '') + '\n\n' + materialTyped).trim();
    const instruksiKhusus = ((document.getElementById('ai-gen-instruksi') || {}).value || '').trim();
    if (!topic && !materialText) {
        showToast('Isi Topik Materi ATAU tempel/impor materi sumber!', 'error');
        return;
    }
    const mcCount = parseInt(document.getElementById('ai-gen-mc-count').value) || 5;
    const essayCount = parseInt(document.getElementById('ai-gen-essay-count').value) || 0;
    const optionCount = parseInt(document.getElementById('ai-gen-option-count').value) || 5;
    const level = document.getElementById('ai-gen-level').value;

    const group = appState.questionBankGroups.find(bg => String(bg.code) === String(code));
    const generatedItems = [];

    // Construct Standard Non-AI MC Questions
    for (let i = 1; i <= mcCount; i++) {
        let qText = '';
        let opts = [];
        let ans = 'A';
        let expl = '';

        if (i === 1) {
            qText = `Berdasarkan kajian materi tentang "${topic}", manakah pernyataan berikut yang paling tepat mendefinisikan prinsip dasarnya?`;
            opts = optionCount === 5 
                ? [`Prinsip fundamental dan konseptual yang melandasi ${topic}`, `Sekadar pemahaman teoretis tanpa implikasi praktis`, `Penerapan parsial yang tidak terikat norma keilmuan`, `Metode alternatif yang bersifat spekulatif`, `Pandangan umum yang belum terverifikasi`]
                : [`Prinsip fundamental dan konseptual yang melandasi ${topic}`, `Sekadar pemahaman teoretis tanpa implikasi praktis`, `Penerapan parsial yang tidak terikat norma keilmuan`, `Metode alternatif yang bersifat spekulatif`];
            ans = opts[0];
            expl = `Prinsip fundamental pada topik ${topic} menekankan pemahaman konsep yang mendalam dan aplikatif.`;
        } else if (i === 2) {
            qText = `Perhatikan karakteristik dari "${topic}". Di bawah ini yang merupakan ciri utama dan implikasinya secara kontekstual adalah...`;
            opts = optionCount === 5 
                ? [`Mengedepankan keteraturan, ketelitian, dan nilai manfaat nyata`, `Hanya berlaku dalam kondisi khusus tanpa kaidah tetap`, `Mengabaikan proses dan hanya berorientasi pada hasil akhir`, `Tidak memiliki keterkaitan dengan ranah sikap dan keterampilan`, `Berdiri sendiri tanpa berhubungan dengan disiplin ilmu lainnya`]
                : [`Mengedepankan keteraturan, ketelitian, dan nilai manfaat nyata`, `Hanya berlaku dalam kondisi khusus tanpa kaidah tetap`, `Mengabaikan proses dan hanya berorientasi pada hasil akhir`, `Tidak memiliki keterkaitan dengan ranah sikap dan keterampilan`];
            ans = opts[0];
            expl = `Karakteristik materi ${topic} menonjolkan keteraturan berpikir serta implementasi nilai-nilai kebaikan.`;
        } else if (i === 3) {
            qText = `Dalam konteks pemecahan masalah sehari-hari yang berkaitan dengan "${topic}", langkah pertama yang paling bijaksana untuk dilakukan adalah...`;
            opts = optionCount === 5 
                ? [`Mengidentifikasi permasalahan secara kritis dan merujuk pada landasan yang valid`, `Mengambil keputusan secara tergesa-gesa tanpa analisis`, `Menyerahkan penyelesaian masalah tanpa upaya penelaahan`, `Menolak masukan objektif dari pihak lain`, `Membiarkan persoalan berkembang tanpa solusi terencana`]
                : [`Mengidentifikasi permasalahan secara kritis dan merujuk pada landasan yang valid`, `Mengambil keputusan secara tergesa-gesa tanpa analisis`, `Menyerahkan penyelesaian masalah tanpa upaya penelaahan`, `Menolak masukan objektif dari pihak lain`];
            ans = opts[0];
            expl = `Identifikasi kritis dan rujukan yang sahih merupakan pilar utama pemecahan masalah pada materi ${topic}.`;
        } else {
            qText = `Analisis kasus: Penerapan kaidah ${topic} pada situasi ${i}. Apa hikmah atau manfaat utama yang diperoleh peserta didik?`;
            opts = optionCount === 5 
                ? [`Menumbuhkan sikap istiqomah, nalar kritis, dan tanggung jawab moral`, `Memperoleh kemudahan instan tanpa proses pembelajaran`, `Membatasi kreativitas dalam bereksplorasi`, `Menghindari tugas-tugas kolaboratif di kelas`, `Menghafal rumus/teori tanpa memahami maknanya`]
                : [`Menumbuhkan sikap istiqomah, nalar kritis, dan tanggung jawab moral`, `Memperoleh kemudahan instan tanpa proses pembelajaran`, `Membatasi kreativitas dalam bereksplorasi`, `Menghindari tugas-tugas kolaboratif di kelas`];
            ans = opts[0];
            expl = `Pembelajaran ${topic} bertujuan menginternalisasi nilai-nilai karakter luhur dan daya nalar kritis.`;
        }

        generatedItems.push({
            type: 'mc',
            question: qText,
            options: opts,
            answer: ans,
            explanation: expl
        });
    }

    // Construct Standard Non-AI Essay Questions
    for (let j = 1; j <= essayCount; j++) {
        let essayQ = '';
        let essayExpl = '';
        if (j === 1) {
            essayQ = `Jelaskan secara komprehensif pengertian, landasan dalil/teori, dan ruang lingkup dari "${topic}"!`;
            essayExpl = `Rubrik penilaian mencakup: kejelasan definisi, ketepatan rujukan dalil/teori, serta kedalaman pemaparan ruang lingkup.`;
        } else if (j === 2) {
            essayQ = `Berikan analisis mendalam mengenai pentingnya penerapan "${topic}" dalam kehidupan bermasyarakat di era modern saat ini!`;
            essayExpl = `Rubrik penilaian mencakup: kemampuan analisis kritis, kepekaan sosial kontekstual, dan orisinalitas gagasan.`;
        } else {
            essayQ = `Uraikan langkah-langkah konkret dan solusi pemecahan masalah apabila terjadi kendala dalam pelaksanaan ${topic}!`;
            essayExpl = `Rubrik penilaian mencakup: sistematika solusi, rasionalitas tindakan, dan pendekatan solutif.`;
        }
        generatedItems.push({
            type: 'essay',
            question: essayQ,
            options: [],
            answer: essayExpl,
            explanation: essayExpl
        });
    }

    if (!appState.questionBank) appState.questionBank = [];

    generatedItems.forEach((item, idx) => {
        const qId = 'Q_' + Date.now() + '_' + idx;
        appState.questionBank.push({
            id: qId,
            code: code,
            subjectId: group ? group.subjectId : (appState.subjects[0]?.id || ''),
            classId: group ? group.classId : (appState.classes[0]?.id || ''),
            type: item.type || 'mc',
            question: item.question,
            options: item.options || [],
            optionImages: item.optionImages || [],
            answer: item.answer || '',
            explanation: item.explanation || ''
        });
    });

    saveState('questionBank');
    closeModal();
    showToast(`Berhasil menyusun ${generatedItems.length} butir soal Non-AI (Template Standar)!`, 'success');
    renderQuestionBankModule(document.getElementById('view-container'));
}

async function executeAIGenerator(e, code) {
    if (!window.genGuardCheck('bankgen:' + (code || ''), 10 * 60 * 1000)) { if (e) e.preventDefault(); return; }
    if (e) e.preventDefault();
    const topicInput = document.getElementById('ai-gen-topic');
    const topic = topicInput ? topicInput.value.trim() : '';
    const materialTyped = (document.getElementById('ai-gen-material') || {}).value || '';
    const materialText = ((window.__genMaterialText || '') + '\n\n' + materialTyped).trim();
    const instruksiKhusus = ((document.getElementById('ai-gen-instruksi') || {}).value || '').trim();
    if (!topic && !materialText) {
        showToast('Isi Topik Materi ATAU tempel/impor materi sumber!', 'error');
        if (topicInput) topicInput.focus();
        return;
    }
    const mcCount = parseInt(document.getElementById('ai-gen-mc-count').value) || 5;
    const essayCount = parseInt(document.getElementById('ai-gen-essay-count').value) || 0;
    const optionCount = parseInt(document.getElementById('ai-gen-option-count').value) || 5;
    const level = document.getElementById('ai-gen-level').value;

    const group = appState.questionBankGroups.find(bg => String(bg.code) === String(code));

    const submitBtn = e ? (e.target.closest ? e.target.closest('button') : null) : null;
    const origHtml = submitBtn ? submitBtn.innerHTML : '';
    if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin mr-1"></i> Generating AI...`;
    }
    // Overlay loading jelas di tengah modal — user tahu proses berjalan & tombol tak bisa diklik dobel
    const modalBox = document.getElementById('modal-content-box');
    if (modalBox) {
        const ov = document.createElement('div');
        ov.id = 'ai-gen-loading-overlay';
        ov.style.cssText = 'position:absolute;inset:0;z-index:60;display:flex;flex-direction:column;align-items:center;justify-content:center;background:rgba(15,23,42,.45);backdrop-filter:blur(2px);border-radius:inherit;';
        ov.innerHTML = `<div class="bg-white rounded-2xl px-6 py-5 shadow-2xl flex flex-col items-center space-y-3">
            <i class="fa-solid fa-spinner fa-spin text-2xl text-purple-600"></i>
            <p class="text-sm font-bold text-slate-800">Sedang membuat soal dengan AI…</p>
            <p class="text-[11px] text-slate-500">Biasanya 15–60 detik. Jangan tutup halaman ini.</p>
        </div>`;
        modalBox.style.position = 'relative';
        modalBox.appendChild(ov);
    }

    try {
        const response = await fetch('/api/gemini/generate-questions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ topic, mcCount, essayCount, optionCount, level, sourceMaterialText: materialText.slice(0, 30000), instruksiKhusus })
        });
        const data = await response.json();

        let generatedItems = data.data || [];
        if (!Array.isArray(generatedItems) || generatedItems.length === 0) {
            // Fallback default mock generated questions if offline
            generatedItems = Array.from({ length: mcCount }).map((_, i) => ({
                type: 'mc',
                question: `Soal ${i + 1} tentang ${topic}: Apa prinsip utama materi ini?`,
                options: optionCount === 5 ? ['Opsi A', 'Opsi B', 'Opsi C', 'Opsi D', 'Opsi E'] : ['Opsi A', 'Opsi B', 'Opsi C', 'Opsi D'],
                answer: 'Opsi A',
                explanation: 'Penjelasan materi madrasah.'
            }));
        }

        // ANTI-DUPLIKAT: cek kemiripan dgn soal yang sudah ada sebelum simpan
        try {
            const dupRes = await fetch('/api/questions/duplicate-check', {
                method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ questions: generatedItems })
            });
            const dupData = await dupRes.json();
            if (dupData.success && Array.isArray(dupData.duplicates) && dupData.duplicates.length) {
                // Server sudah otomatis membuang & meregenerasi soal mirip (ANTI_DUP_GENERATE_V1).
                // Sisa duplikat di sini hanya sisa-sisa di bawah ambang — simpan tanpa dialog blokir.
                showToast(dupData.duplicates.length + ' soal masih sedikit mirip dgn bank (di bawah ambang) — tetap disimpan.', 'info');
            }
        } catch (dupErr) { console.warn('duplicate-check gagal (abaikan):', dupErr); }

        generatedItems.forEach((item, idx) => {
            const qId = 'Q_' + Date.now() + '_' + idx;
            appState.questionBank.push({
                id: qId,
                code: code,
                subjectId: group ? group.subjectId : (appState.subjects[0]?.id || ''),
                classId: group ? group.classId : (appState.classes[0]?.id || ''),
                type: item.type || 'mc',
                question: item.question,
                options: item.options || (optionCount === 5 ? ['A', 'B', 'C', 'D', 'E'] : ['A', 'B', 'C', 'D']),
                optionImages: item.optionImages || [],
                answer: item.answer || item.options?.[0] || 'A',
                explanation: item.explanation || ''
            });
        });

        saveState('questionBank');
        closeModal();
        showToast(`Berhasil generate ${generatedItems.length} soal AI Gemini!`, 'success');
        resetGenMaterial();
        renderQuestionBankModule(document.getElementById('view-container'));
    } catch (err) {
        console.error('Error generating:', err);
        showToast('Terjadi kesalahan saat generate AI.', 'error');
    } finally {
        window.genGuardRelease('bankgen:' + (code || ''));
        document.getElementById('ai-gen-loading-overlay')?.remove();
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = origHtml;
        }
    }
}

function downloadWordTemplate(code) {
    openPreviewQuestionBankModal(code || appState.activeBankGroupCode);
}

function openPreviewQuestionBankModal(code) {
    const activeCode = code || appState.activeBankGroupCode || '';
    const group = (appState.questionBankGroups || []).find(bg => String(bg.code) === String(activeCode));
    const subObj = (appState.subjects || []).find(s => String(s.id) === String(group?.subjectId));
    const clsObj = (appState.classes || []).find(c => String(c.id) === String(group?.classId));
    const questions = (appState.questionBank || []).filter(q => q && String(q.code) === String(activeCode));

    const madrasahName = (appState.madrasahInfo && appState.madrasahInfo.name) ? appState.madrasahInfo.name : 'MADRASAH ALIYAH / TSANAWIYAH / IBTIDAIYAH';
    const madrasahAddress = (appState.madrasahInfo && appState.madrasahInfo.address) ? appState.madrasahInfo.address : 'Jl. Pendidikan No. 1 - Kemenag RI';

    const modal = document.getElementById('modal-container');
    if (!modal) return;

    modal.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-2 sm:p-4 animate-fade-in">
            <div id="modal-content-box" class="bg-white w-full max-w-5xl rounded-3xl shadow-2xl flex flex-col h-[92vh] overflow-hidden">
                <!-- Top Header -->
                <div class="px-6 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0 border-b border-slate-800">
                    <div class="flex items-center space-x-3">
                        <div class="p-2.5 bg-emerald-500/20 text-emerald-400 rounded-2xl">
                            <i class="fa-solid fa-file-invoice text-lg"></i>
                        </div>
                        <div>
                            <h3 class="font-extrabold text-sm sm:text-base text-white">Pratinjau & Cetak Naskah Soal Ujian</h3>
                            <p class="text-xs text-slate-400">Kode: <span class="font-mono text-emerald-400 font-bold">${qbEscapeHtml(activeCode || 'BANK')}</span> | ${qbEscapeHtml(subObj ? subObj.name : 'Mapel')} - ${qbEscapeHtml(clsObj ? clsObj.name : 'Kelas')} (${questions.length} Soal)</p>
                        </div>
                    </div>
                    <button type="button" onclick="closeModal()" class="text-slate-400 hover:text-white p-2 rounded-xl transition cursor-pointer">
                        <i class="fa-solid fa-xmark text-xl"></i>
                    </button>
                </div>

                <!-- Controls Bar -->
                <div class="px-6 py-3 bg-slate-50 border-b flex flex-wrap items-center justify-between gap-3 text-xs text-slate-700 shrink-0">
                    <div class="flex items-center space-x-4">
                        <label class="flex items-center space-x-2 cursor-pointer font-semibold">
                            <input type="checkbox" id="preview-toggle-keys" onchange="togglePreviewAnswers(this.checked)" class="rounded text-emerald-600 focus:ring-emerald-500 h-4 w-4">
                            <span>Tampilkan Kunci Jawaban</span>
                        </label>
                        <label class="flex items-center space-x-2 cursor-pointer font-semibold">
                            <input type="checkbox" id="preview-toggle-exp" onchange="togglePreviewExplanations(this.checked)" class="rounded text-emerald-600 focus:ring-emerald-500 h-4 w-4">
                            <span>Tampilkan Pembahasan</span>
                        </label>
                    </div>

                    <div class="flex items-center space-x-2">
                        <button type="button" onclick="printQuestionPaper('question-paper-document')" class="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold flex items-center space-x-1.5 shadow transition cursor-pointer">
                            <i class="fa-solid fa-print"></i><span>Cetak / PDF</span>
                        </button>
                        <button type="button" onclick="downloadWordFromPreview(${qbInlineArg(activeCode)})" class="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold flex items-center space-x-1.5 shadow transition cursor-pointer">
                            <i class="fa-solid fa-file-word"></i><span>Unduh Word (.doc)</span>
                        </button>
                        <button type="button" onclick="openExportCbtTableFilterModal(${qbInlineArg(activeCode)})" class="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold flex items-center space-x-1.5 shadow transition cursor-pointer">
                            <i class="fa-solid fa-table"></i><span>Cetak Tabel CBT Word</span>
                        </button>
                        <button type="button" onclick="closeModal()" class="px-3.5 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl font-semibold transition cursor-pointer">
                            Batal
                        </button>
                    </div>
                </div>

                <!-- Paper Body Container -->
                <div class="flex-1 overflow-y-auto p-4 sm:p-8 bg-slate-200/60">
                    <div id="question-paper-document" class="max-w-4xl mx-auto bg-white p-8 sm:p-12 shadow-md rounded-2xl border text-slate-900 space-y-6 font-serif">
                        <!-- KOP MADRASAH -->
                        <div class="text-center border-b-4 border-double border-slate-900 pb-4 space-y-1">
                            <h2 class="text-base sm:text-lg font-bold uppercase tracking-wider font-sans">${qbEscapeHtml(madrasahName)}</h2>
                            <h1 class="text-lg sm:text-xl font-black uppercase tracking-widest text-slate-900 font-sans">PENILAIAN AKHIR SEMESTER / ASESMEN MADRASAH</h1>
                            <p class="text-xs text-slate-600 font-sans italic">${qbEscapeHtml(madrasahAddress)}</p>
                        </div>

                        <!-- METADATA TABEL -->
                        <div class="grid grid-cols-2 gap-2 text-xs font-sans border p-3 rounded-xl bg-slate-50/50">
                            <div><b>Mata Pelajaran:</b> ${qbEscapeHtml(subObj ? subObj.name : '-')}</div>
                            <div><b>Kelas / Semester:</b> ${qbEscapeHtml(clsObj ? clsObj.name : '-')} / Ganjil</div>
                            <div><b>Kode Soal:</b> ${qbEscapeHtml(activeCode || '-')}</div>
                            <div><b>Waktu / Bentuk:</b> 90 Menit / PG & Essay</div>
                        </div>

                        <!-- PETUNJUK UMUM -->
                        <div class="text-[11px] font-sans bg-amber-50/60 p-3 rounded-xl border border-amber-200/60 space-y-0.5">
                            <p class="font-bold text-amber-900">Petunjuk Pengerjaan Soal:</p>
                            <ol class="list-decimal list-inside space-y-0.5 text-amber-800">
                                <li>Isikan identitas Anda pada Lembar Jawaban yang telah disediakan.</li>
                                <li>Periksa dan bacalah setiap butir soal dengan cermat sebelum menjawab.</li>
                                <li>Untuk soal Pilihan Ganda, pilihlah salah satu jawaban yang paling tepat.</li>
                            </ol>
                        </div>

                        <hr class="border-slate-300 my-4"/>

                        <!-- DAFTAR SOAL -->
                        <div class="space-y-6 text-sm font-sans">
                            ${questions.length === 0 ? `
                                <div class="p-8 text-center text-slate-400 italic">Belum ada soal pada bank soal ini.</div>
                            ` : questions.map((q, idx) => `
                                <div class="space-y-2 border-b border-slate-100 pb-4">
                                    <div class="flex items-start space-x-2">
                                        <span class="font-bold min-w-[24px] text-slate-900">${idx + 1}.</span>
                                        <div class="flex-1 space-y-2">
                                            <div class="font-medium text-slate-900 leading-relaxed">${qbRenderQuestionText(q.question)}</div>
                                            
                                            ${(q.imageUrl || q.image) ? `
                                                <div class="my-2">
                                                    <img src="${qbSafeImageSrc(q.imageUrl || q.image)}" class="max-h-56 rounded-lg border object-contain" alt="Gambar Soal"/>
                                                </div>
                                            ` : ''}

                                            ${q.type === 'essay' ? `
                                                <div class="text-xs text-slate-500 italic py-1">[ Soal Uraian / Essay ]</div>
                                                <div class="preview-key-box hidden p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 space-y-1 mt-2">
                                                    <span class="font-bold block uppercase text-[10px] text-amber-700">Kunci Jawaban Essay:</span>
                                                    <p>${qbEscapeHtml(q.answer || '-')}</p>
                                                </div>
                                            ` : `
                                                <div class="flex flex-col space-y-1.5 text-xs text-slate-800 pt-1">
                                                    ${(() => {
                                                        let optsList = [];
                                                        if (Array.isArray(q.options)) {
                                                            optsList = q.options.map((opt, i) => ({ text: opt, letter: String.fromCharCode(65 + i) }));
                                                        } else if (q.options && typeof q.options === 'object') {
                                                            ['A', 'B', 'C', 'D', 'E'].forEach(letter => {
                                                                if (q.options[letter] !== undefined && q.options[letter] !== null && q.options[letter] !== '') {
                                                                    optsList.push({ text: q.options[letter], letter });
                                                                }
                                                            });
                                                        }
                                                        return optsList.map((item) => {
                                                            const charLabel = item.letter;
                                                            const opt = item.text;
                                                            const oImg = (q.optionImages || [])[charLabel.charCodeAt(0) - 65] || '';
                                                            return `
                                                                <div class="flex items-start space-x-2">
                                                                    <span class="font-bold min-w-[20px] text-slate-900">${charLabel}.</span>
                                                                    <div class="flex-1 leading-relaxed">${qbEscapeHtml(opt)}${oImg ? `<img src="${qbSafeImageSrc(oImg)}" class="block mt-1 max-h-40 rounded-lg border object-contain" alt="Gambar Opsi ${charLabel}"/>` : ''}</div>
                                                                </div>
                                                            `;
                                                        }).join('');
                                                    })()}
                                                </div>
                                                <div class="preview-key-box hidden text-xs font-bold text-emerald-800 mt-2 p-2.5 bg-emerald-50 border border-emerald-200/80 rounded-xl">
                                                    Kunci Jawaban: <span class="font-black text-emerald-950">${qbEscapeHtml(q.answer || 'A')}</span>
                                                </div>
                                            `}

                                            ${q.explanation ? `
                                                <div class="preview-exp-box hidden p-2.5 bg-slate-100 border rounded-xl text-xs text-slate-600 mt-2">
                                                    <span class="font-bold text-slate-800">Pembahasan:</span> ${qbEscapeHtml(q.explanation)}
                                                </div>
                                            ` : ''}
                                        </div>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    `;

    // Render KaTeX Math equations on the paper document immediately!
    setTimeout(() => {
        const paper = document.getElementById('question-paper-document');
        if (paper && typeof window.renderMathInElementSafely === 'function') {
            window.renderMathInElementSafely(paper);
        }
    }, 50);
}

function togglePreviewAnswers(show) {
    const keys = document.querySelectorAll('.preview-key-box');
    keys.forEach(k => {
        if (show) k.classList.remove('hidden');
        else k.classList.add('hidden');
    });
}

function togglePreviewExplanations(show) {
    const exps = document.querySelectorAll('.preview-exp-box');
    exps.forEach(e => {
        if (show) e.classList.remove('hidden');
        else e.classList.add('hidden');
    });
}

function printQuestionPaper(paperId) {
    const paper = document.getElementById(paperId);
    if (!paper) return;

    const printWindow = window.open('', '_blank');
    if (!printWindow) {
        showToast('Gagal membuka jendela cetak. Izinkan pop-up di browser.', 'error');
        return;
    }

    printWindow.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>Cetak Naskah Soal Ujian</title>
            <script src="https://cdn.tailwindcss.com"></script>
            <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.8/dist/katex.min.css">
            <script src="https://cdn.jsdelivr.net/npm/katex@0.16.8/dist/katex.min.js"></script>
            <script src="https://cdn.jsdelivr.net/npm/katex@0.16.8/dist/contrib/auto-render.min.js"></script>
            <style>
                @media print {
                    body { padding: 0; background: white; }
                    .no-print { display: none !important; }
                    @page { size: A4; margin: 15mm; }
                }
                body { font-family: 'Times New Roman', Times, serif; }
            </style>
        </head>
        <body class="p-8 bg-white">
            ${paper.outerHTML}
            <script>
                document.addEventListener('DOMContentLoaded', function() {
                    if (window.renderMathInElement) {
                        window.renderMathInElement(document.body, {
                            delimiters: [
                                {left: '$$', right: '$$', display: true},
                                {left: '$', right: '$', display: false}
                            ]
                        });
                    }
                    setTimeout(function() {
                        window.print();
                    }, 500);
                });
            </script>
        </body>
        </html>
    `);
    printWindow.document.close();
}

function downloadWordFromPreview(code) {
    const paper = document.getElementById('question-paper-document');
    if (!paper) return;

    let htmlContent = `
        <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
        <head>
            <meta charset='utf-8'>
            <title>Cetak Soal Word</title>
            <style>
                body { font-family: 'Calibri', 'Arial', sans-serif; font-size: 11pt; line-height: 1.3; }
                h1, h2, h3 { font-family: 'Arial', sans-serif; text-align: center; }
                table { width: 100%; border-collapse: collapse; }
                td, th { padding: 4px; }
            </style>
        </head>
        <body>
            ${paper.innerHTML}
        </body>
        </html>
    `;

    const blob = new Blob(['\ufeff' + htmlContent], { type: 'application/msword' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Naskah_Soal_${code || 'Madrasah'}.doc`;
    a.click();
    showToast('Naskah Soal berhasil diunduh ke Word (.doc)!', 'success');
}

// Export CBT Word Table with Number Range Filter
function openExportCbtTableFilterModal(code) {
    const activeCode = code || appState.activeBankGroupCode || '';
    const questions = appState.questionBank.filter(q => q && String(q.code) === String(activeCode));

    if (!questions || questions.length === 0) {
        showToast('Tidak ada soal pada kode soal ini untuk dicetak.', 'error');
        return;
    }

    const modal = document.getElementById('modal-container');
    if (!modal) return;

    modal.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-fade-in">
            <div class="bg-white w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden border border-slate-100 flex flex-col max-h-[90vh]">
                <!-- Header -->
                <div class="p-5 bg-gradient-to-r from-indigo-600 to-blue-700 text-white flex justify-between items-center shrink-0">
                    <div class="flex items-center space-x-3">
                        <div class="p-2.5 bg-white/10 rounded-2xl">
                            <i class="fa-solid fa-table text-lg"></i>
                        </div>
                        <div>
                            <h3 class="font-bold text-base leading-tight">Cetak Tabel CBT Word</h3>
                            <p class="text-xs text-indigo-100 font-medium">Kode Soal: <span class="font-mono font-bold underline">${activeCode}</span> (${questions.length} Soal Tersedia)</p>
                        </div>
                    </div>
                    <button type="button" onclick="closeModal()" class="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition cursor-pointer">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>

                <!-- Form Body -->
                <form onsubmit="executeExportCbtTableWord(event, '${activeCode}')" class="p-6 overflow-y-auto space-y-5 text-xs sm:text-sm">
                    <div>
                        <label class="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-2.5">Pilih Nomor Soal yang Dicetak</label>
                        <div class="space-y-2.5">
                            <label class="flex items-center space-x-3 p-3 border border-slate-200 rounded-2xl hover:bg-slate-50 cursor-pointer transition">
                                <input type="radio" name="cbt-num-filter-mode" value="all" checked onchange="toggleCbtNumFilterInput('all')" class="text-indigo-600 focus:ring-indigo-500 h-4 w-4">
                                <div>
                                    <span class="font-bold text-slate-800 text-xs block">Semua Nomor Soal</span>
                                    <span class="text-[11px] text-slate-400">Mencetak seluruh ${questions.length} butir soal (Nomor 1 s/d ${questions.length})</span>
                                </div>
                            </label>

                            <label class="flex items-center space-x-3 p-3 border border-slate-200 rounded-2xl hover:bg-slate-50 cursor-pointer transition">
                                <input type="radio" name="cbt-num-filter-mode" value="include" onchange="toggleCbtNumFilterInput('include')" class="text-indigo-600 focus:ring-indigo-500 h-4 w-4">
                                <div>
                                    <span class="font-bold text-slate-800 text-xs block">Pilih Nomor Tertentu Saja</span>
                                    <span class="text-[11px] text-slate-400">Hanya mencetak nomor soal tertentu yang ditentukan</span>
                                </div>
                            </label>

                            <label class="flex items-center space-x-3 p-3 border border-slate-200 rounded-2xl hover:bg-slate-50 cursor-pointer transition">
                                <input type="radio" name="cbt-num-filter-mode" value="exclude" onchange="toggleCbtNumFilterInput('exclude')" class="text-indigo-600 focus:ring-indigo-500 h-4 w-4">
                                <div>
                                    <span class="font-bold text-slate-800 text-xs block">Semua Kecuali Nomor Tertentu</span>
                                    <span class="text-[11px] text-slate-400">Mencetak semua nomor kecuali nomor yang dikecualikan</span>
                                </div>
                            </label>
                        </div>
                    </div>

                    <!-- Input Box for include/exclude -->
                    <div id="cbt-num-input-container" class="hidden space-y-2 bg-slate-50 p-4 rounded-2xl border border-slate-200">
                        <label id="cbt-num-input-label" class="block text-xs font-bold text-slate-700">Daftar Nomor Soal:</label>
                        <input type="text" id="cbt-num-filter-input" class="w-full px-4 py-2.5 bg-white border border-slate-300 rounded-xl text-xs font-mono font-bold focus:ring-2 focus:ring-indigo-500" placeholder="misal: 1, 2, 5-10, 15" />
                        <p class="text-[11px] text-slate-500 italic">
                            * Gunakan koma untuk nomor terpisah dan tanda hubung untuk rentang nomor.<br>
                            Contoh: <code class="bg-white px-1 py-0.5 rounded border border-slate-200">1, 3, 5-10</code> (pilih nomor 1, 3, serta 5 sampai 10).
                        </p>
                    </div>

                    <!-- Action Buttons -->
                    <div class="flex justify-end items-center space-x-2 pt-3 border-t border-slate-100">
                        <button type="button" onclick="closeModal()" class="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-semibold transition cursor-pointer text-xs">
                            Batal
                        </button>
                        <button type="submit" class="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold shadow-md transition flex items-center space-x-2 cursor-pointer text-xs">
                            <i class="fa-solid fa-file-word"></i>
                            <span>Unduh Tabel CBT Word</span>
                        </button>
                    </div>
                </form>
            </div>
        </div>
    `;
}

function toggleCbtNumFilterInput(mode) {
    const container = document.getElementById('cbt-num-input-container');
    const label = document.getElementById('cbt-num-input-label');
    const input = document.getElementById('cbt-num-filter-input');

    if (!container) return;

    if (mode === 'all') {
        container.classList.add('hidden');
        if (input) input.required = false;
    } else if (mode === 'include') {
        container.classList.remove('hidden');
        if (label) label.textContent = 'Masukkan Nomor Soal yang Ingin Dicetak:';
        if (input) {
            input.required = true;
            input.placeholder = 'misal: 1, 2, 5-10, 15';
            input.focus();
        }
    } else if (mode === 'exclude') {
        container.classList.remove('hidden');
        if (label) label.textContent = 'Masukkan Nomor Soal yang DIKECUALIKAN:';
        if (input) {
            input.required = true;
            input.placeholder = 'misal: 3, 7, 12-14';
            input.focus();
        }
    }
}

function parseNumberListSet(inputStr, totalCount) {
    if (!inputStr) return new Set();
    const result = new Set();
    const parts = inputStr.split(/[,;\s]+/);
    for (const part of parts) {
        if (!part.trim()) continue;
        if (part.includes('-')) {
            const [startStr, endStr] = part.split('-');
            const start = parseInt(startStr, 10);
            const end = parseInt(endStr, 10);
            if (!isNaN(start) && !isNaN(end)) {
                const min = Math.min(start, end);
                const max = Math.max(start, end);
                for (let i = min; i <= max; i++) {
                    if (i >= 1 && i <= totalCount) result.add(i);
                }
            }
        } else {
            const num = parseInt(part, 10);
            if (!isNaN(num) && num >= 1 && num <= totalCount) {
                result.add(num);
            }
        }
    }
    return result;
}

function executeExportCbtTableWord(e, code) {
    if (e) e.preventDefault();

    const activeCode = code || appState.activeBankGroupCode || '';
    const allQuestions = appState.questionBank.filter(q => q && String(q.code) === String(activeCode));

    if (!allQuestions || allQuestions.length === 0) {
        showToast('Tidak ada soal pada kode ini.', 'error');
        return;
    }

    const mode = document.querySelector('input[name="cbt-num-filter-mode"]:checked')?.value || 'all';
    const inputVal = document.getElementById('cbt-num-filter-input')?.value || '';
    const numSet = parseNumberListSet(inputVal, allQuestions.length);

    let selectedQuestions = [];

    if (mode === 'include') {
        if (numSet.size === 0) {
            showToast('Harap masukkan nomor soal valid yang ingin dicetak.', 'error');
            return;
        }
        selectedQuestions = allQuestions.filter((_, idx) => numSet.has(idx + 1));
    } else if (mode === 'exclude') {
        if (numSet.size === 0) {
            showToast('Harap masukkan nomor soal yang ingin dikecualikan.', 'error');
            return;
        }
        selectedQuestions = allQuestions.filter((_, idx) => !numSet.has(idx + 1));
    } else {
        selectedQuestions = allQuestions;
    }

    if (selectedQuestions.length === 0) {
        showToast('Tidak ada soal yang sesuai dengan kriteria filter nomor.', 'error');
        return;
    }

    // Build CBT Word tables
    const tablesHtml = selectedQuestions.map((q, idx) => {
        const isEssay = q.type === 'essay';
        const tsVal = isEssay ? 'ESY' : '1';
        const kdVal = '1';

        // Extract options
        let optA = '', optB = '', optC = '', optD = '', optE = '';
        if (Array.isArray(q.options)) {
            optA = q.options[0] || '';
            optB = q.options[1] || '';
            optC = q.options[2] || '';
            optD = q.options[3] || '';
            optE = q.options[4] || '';
        } else if (q.options && typeof q.options === 'object') {
            optA = q.options.A || '';
            optB = q.options.B || '';
            optC = q.options.C || '';
            optD = q.options.D || '';
            optE = q.options.E || '';
        }

        // Answer key letter helper
        let kjVal = 'A';
        if (isEssay) {
            kjVal = q.answer || 'ESAY';
        } else {
            let rawAns = q.answer !== undefined && q.answer !== null ? String(q.answer).trim() : '';
            if (/^[A-Ea-e]$/.test(rawAns)) {
                kjVal = rawAns.toUpperCase();
            } else if (/^[0-4]$/.test(rawAns)) {
                const num = parseInt(rawAns, 10);
                kjVal = String.fromCharCode(65 + num);
            } else {
                let opts = [];
                if (Array.isArray(q.options)) {
                    opts = q.options;
                } else if (q.options && typeof q.options === 'object') {
                    opts = [q.options.A, q.options.B, q.options.C, q.options.D, q.options.E];
                }
                const matchOpsiLetter = rawAns.match(/^(?:Opsi\s+)?([A-Ea-e])[\s.:]*/i);
                if (matchOpsiLetter) {
                    kjVal = matchOpsiLetter[1].toUpperCase();
                } else if (opts.length > 0) {
                    const foundIdx = opts.findIndex(opt => opt && String(opt).trim().toLowerCase() === rawAns.toLowerCase());
                    if (foundIdx !== -1) {
                        kjVal = String.fromCharCode(65 + foundIdx);
                    } else if (q.correctOptionText) {
                        const textIdx = opts.findIndex(opt => opt && String(opt).trim().toLowerCase() === String(q.correctOptionText).trim().toLowerCase());
                        if (textIdx !== -1) {
                            kjVal = String.fromCharCode(65 + textIdx);
                        } else {
                            kjVal = 'A';
                        }
                    } else {
                        kjVal = 'A';
                    }
                } else if (rawAns.length > 0 && /^[A-Ea-e]/i.test(rawAns)) {
                    kjVal = rawAns.charAt(0).toUpperCase();
                } else {
                    kjVal = 'A';
                }
            }
        }
        const qNum = idx + 1;

        return `
            <table style="width: 100%; border-collapse: collapse; margin-bottom: 0px; page-break-inside: avoid; border: 1.5pt solid #94a3b8; mso-padding-alt: 4pt 6pt 4pt 6pt;">
                <tbody>
                    <tr style="background-color: #fef08a; font-weight: bold; border-bottom: 1pt solid #cbd5e1;">
                        <td style="width: 60pt; padding: 4pt 6pt; border-right: 1pt solid #cbd5e1; text-align: center; background-color: #fde047; color: #1e293b; font-weight: bold; mso-para-margin: 0cm;">TS</td>
                        <td style="padding: 4pt 6pt; color: #1e293b; font-weight: bold; mso-para-margin: 0cm;">${qbEscapeHtml(tsVal)}</td>
                    </tr>
                    <tr style="background-color: #fef08a; font-weight: bold; border-bottom: 1pt solid #cbd5e1;">
                        <td style="width: 60pt; padding: 4pt 6pt; border-right: 1pt solid #cbd5e1; text-align: center; background-color: #fde047; color: #1e293b; font-weight: bold; mso-para-margin: 0cm;">KD</td>
                        <td style="padding: 4pt 6pt; color: #1e293b; font-weight: bold; mso-para-margin: 0cm;">${qbEscapeHtml(kdVal)}</td>
                    </tr>
                    <tr style="background-color: #fef08a; font-weight: bold; border-bottom: 1pt solid #cbd5e1;">
                        <td style="width: 60pt; padding: 4pt 6pt; border-right: 1pt solid #cbd5e1; text-align: center; background-color: #fde047; color: #1e293b; font-weight: bold; mso-para-margin: 0cm;">KJ</td>
                        <td style="padding: 4pt 6pt; color: #1e293b; font-weight: bold; mso-para-margin: 0cm;">${qbEscapeHtml(kjVal)}</td>
                    </tr>
                    <tr style="background-color: #d1fae5; font-weight: bold; border-bottom: 1pt solid #cbd5e1;">
                        <td style="width: 60pt; padding: 4pt 6pt; border-right: 1pt solid #cbd5e1; text-align: center; background-color: #a7f3d0; color: #064e3b; font-weight: bold; mso-para-margin: 0cm;">ABS</td>
                        <td style="padding: 4pt 6pt; color: #064e3b; mso-para-margin: 0cm;">${qbEscapeHtml(q.explanation || '')}</td>
                    </tr>
                    <tr style="background-color: #ffffff; border-bottom: 1pt solid #cbd5e1;">
                        <td style="width: 60pt; padding: 4pt 6pt; border-right: 1pt solid #cbd5e1; font-weight: bold; text-align: center; vertical-align: top; background-color: #f8fafc; color: #334155; mso-para-margin: 0cm;">${qNum}.</td>
                        <td style="padding: 4pt 6pt; font-weight: 600; color: #0f172a; line-height: 1.4; mso-para-margin: 0cm;">${qbRenderQuestionText(q.question)}</td>
                    </tr>
                    ${!isEssay ? `
                    <tr style="background-color: #ffffff; border-bottom: 1pt solid #e2e8f0;">
                        <td style="width: 60pt; padding: 4pt 6pt; border-right: 1pt solid #cbd5e1; font-weight: bold; text-align: center; background-color: #f8fafc; color: #334155; mso-para-margin: 0cm;">A</td>
                        <td style="padding: 4pt 6pt; color: #334155; mso-para-margin: 0cm;">${qbEscapeHtml(optA)}</td>
                    </tr>
                    <tr style="background-color: #ffffff; border-bottom: 1pt solid #e2e8f0;">
                        <td style="width: 60pt; padding: 4pt 6pt; border-right: 1pt solid #cbd5e1; font-weight: bold; text-align: center; background-color: #f8fafc; color: #334155; mso-para-margin: 0cm;">B</td>
                        <td style="padding: 4pt 6pt; color: #334155; mso-para-margin: 0cm;">${qbEscapeHtml(optB)}</td>
                    </tr>
                    <tr style="background-color: #ffffff; border-bottom: 1pt solid #e2e8f0;">
                        <td style="width: 60pt; padding: 4pt 6pt; border-right: 1pt solid #cbd5e1; font-weight: bold; text-align: center; background-color: #f8fafc; color: #334155; mso-para-margin: 0cm;">C</td>
                        <td style="padding: 4pt 6pt; color: #334155; mso-para-margin: 0cm;">${qbEscapeHtml(optC)}</td>
                    </tr>
                    <tr style="background-color: #ffffff; border-bottom: 1pt solid #e2e8f0;">
                        <td style="width: 60pt; padding: 4pt 6pt; border-right: 1pt solid #cbd5e1; font-weight: bold; text-align: center; background-color: #f8fafc; color: #334155; mso-para-margin: 0cm;">D</td>
                        <td style="padding: 4pt 6pt; color: #334155; mso-para-margin: 0cm;">${qbEscapeHtml(optD)}</td>
                    </tr>
                    ${optE ? `
                    <tr style="background-color: #ffffff; border-bottom: 1pt solid #cbd5e1;">
                        <td style="width: 60pt; padding: 4pt 6pt; border-right: 1pt solid #cbd5e1; font-weight: bold; text-align: center; background-color: #f8fafc; color: #334155; mso-para-margin: 0cm;">E</td>
                        <td style="padding: 4pt 6pt; color: #334155; mso-para-margin: 0cm;">${qbEscapeHtml(optE)}</td>
                    </tr>
                    ` : ''}
                    ` : ''}
                </tbody>
            </table>
            <p style="margin: 0 !important; padding: 0 !important; mso-para-margin: 0cm !important; height: 12pt; line-height: 12pt;">&nbsp;</p>
        `;
    }).join('');

    const group = (appState.questionBankGroups || []).find(bg => String(bg.code) === String(activeCode));
    const subObj = (appState.subjects || []).find(s => String(s.id) === String(group?.subjectId));

    const fullDocHtml = `
        <html xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns:m="http://schemas.microsoft.com/office/2004/12/omml" xmlns="http://www.w3.org/TR/REC-html40">
        <head>
            <meta charset="utf-8">
            <title>Cetak Tabel CBT ${activeCode}</title>
            <!--[if gte mso 9]>
            <xml>
             <w:WordDocument>
              <w:View>Print</w:View>
              <w:Zoom>100</w:Zoom>
              <w:DoNotOptimizeForBrowser/>
             </w:WordDocument>
            </xml>
            <![endif]-->
            <style>
                @page { size: A4; margin: 1.5cm; }
                body, table, td, p, div, span {
                    font-family: 'Calibri', 'Segoe UI', Arial, sans-serif;
                    font-size: 10pt;
                    color: #1e293b;
                    line-height: 1.35;
                    margin: 0 !important;
                    padding: 0;
                    mso-para-margin: 0cm !important;
                    mso-line-height-rule: exactly;
                }
                table {
                    width: 100%;
                    border-collapse: collapse;
                    margin-bottom: 0px;
                    page-break-inside: avoid;
                    border: 1.5pt solid #cbd5e1;
                    mso-padding-alt: 4pt 6pt 4pt 6pt;
                }
                td {
                    border: 1pt solid #cbd5e1;
                    padding: 4pt 6pt;
                    font-size: 10pt;
                    vertical-align: top;
                }
            </style>
        </head>
        <body>
            <h3 style="font-family: Arial, sans-serif; font-size: 13pt; font-weight: bold; color: #0f172a; margin: 0 0 10pt 0 !important;">Extraordinary CBT Table - ${activeCode} (${subObj ? subObj.name : ''})</h3>
            ${tablesHtml}
        </body>
        </html>
    `;

    const blob = new Blob(['\ufeff' + fullDocHtml], { type: 'application/msword' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Tabel_CBT_${activeCode}_${selectedQuestions.length}Soal.doc`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    closeModal();
    showToast(`Berhasil mengunduh Tabel CBT Word (${selectedQuestions.length} Soal)!`, 'success');
}

// Grades Matrix
window.getGradeCategoriesForClassAndSubject = function(classId, subjectName) {
    if (!classId) return ['Harian 1'];
    const activeKey = String(classId).trim() + '_' + String(subjectName || 'ALL').trim();
    const sId = String(classId).trim().toLowerCase();
    const subName = String(subjectName || 'ALL').trim().toLowerCase();

    if (!appState.customGradeColumns) {
        appState.customGradeColumns = JSON.parse(localStorage.getItem('madrasah_customGradeColumns') || '{}');
    }
    const customCats = (appState.customGradeColumns[activeKey] || []).map(c => String(c).trim()).filter(Boolean);

    // Get categories that currently have recorded grades for this exact class and subject
    let existingCats = Array.from(new Set(
        (appState.grades || [])
            .filter(g => {
                if (!g) return false;
                const gClsId = String(g.classId || '').trim().toLowerCase();
                if (gClsId !== sId) return false;
                
                const gSub = String(g.subjectName || '').trim().toLowerCase();
                const matchesSubject = (subName === 'all' || (gSub && gSub === subName));
                return matchesSubject && g.category;
            })
            .map(g => String(g.category).trim())
            .filter(Boolean)
    ));

    // Combine custom columns and recorded grades for this specific class and subject.
    // Urutan tampil = isi customGradeColumns[activeKey] apa adanya (urutan saat kolom dibuat/dipakai).
    // Kategori dari nilai tersimpan yang belum terdaftar (mis. dari import/evaluasi CBT) di-append
    // di akhir dan langsung didaftarkan ke customGradeColumns supaya urutannya terkunci konsisten;
    // kolom yang baru ditambahkan selalu berada di posisi paling kanan.
    const missing = existingCats.filter(c => !customCats.some(k => k.toLowerCase() === c.toLowerCase()));
    if (missing.length) {
        customCats.push(...missing);
        appState.customGradeColumns[activeKey] = customCats;
        safeSetLocalStorage('madrasah_customGradeColumns', appState.customGradeColumns);
    }
    const categories = [...customCats];
    
    // If empty for this class and subject, initialize default 'Harian 1' for this specific key
    if (categories.length === 0) {
        categories.push('Harian 1');
        if (!appState.customGradeColumns[activeKey]) {
            appState.customGradeColumns[activeKey] = ['Harian 1'];
        }
        safeSetLocalStorage('madrasah_customGradeColumns', appState.customGradeColumns);
    }
    return categories;
};

function renderGradesModule(container) {
    if (!appState.gradeCategories || !Array.isArray(appState.gradeCategories)) {
        const savedCats = localStorage.getItem('madrasah_gradeCategories') || localStorage.getItem('madrasah_grade_categories');
        appState.gradeCategories = savedCats ? JSON.parse(savedCats) : ['Harian 1'];
    }
    if (!appState.grades || !Array.isArray(appState.grades)) {
        appState.grades = JSON.parse(localStorage.getItem('madrasah_grades') || '[]');
    }
    if (!appState.customGradeColumns) {
        appState.customGradeColumns = JSON.parse(localStorage.getItem('madrasah_customGradeColumns') || '{}');
    }

    // Determine active class and subject
    const classes = appState.classes || [];
    let selectedClassId = appState.activeGradeClassId || localStorage.getItem('madrasah_activeGradeClassId');
    
    // Auto-detect class with grades if current selectedClassId has no grades
    if (!selectedClassId || !classes.some(c => String(c.id) === String(selectedClassId))) {
        const classWithGrades = classes.find(c => (appState.grades || []).some(g => String(g.classId) === String(c.id)));
        selectedClassId = classWithGrades ? classWithGrades.id : (classes[0] ? classes[0].id : '');
    }

    let selectedSubject = appState.activeGradeSubject || localStorage.getItem('madrasah_activeGradeSubject') || 'ALL';
    
    appState.activeGradeClassId = selectedClassId;
    appState.activeGradeSubject = selectedSubject;
    safeSetLocalStorage('madrasah_activeGradeClassId', selectedClassId);
    safeSetLocalStorage('madrasah_activeGradeSubject', selectedSubject);
    
    const categories = window.getGradeCategoriesForClassAndSubject(selectedClassId, selectedSubject);
    const classStudents = (appState.students || []).filter(s => String(s.classId || s.class_id) === String(selectedClassId));
    
    // Build list of distinct subjects (from appState.subjects and from appState.grades)
    const baseSubjects = (appState.subjects || []).map(s => s.name);
    const subjectsInGrades = (appState.grades || []).map(g => g.subjectName).filter(Boolean);
    const allSubjectNames = Array.from(new Set([...baseSubjects, ...subjectsInGrades]));

    // Total grades count for selected class
    const gradesForThisClass = (appState.grades || []).filter(g => String(g.classId) === String(selectedClassId));
    const totalRecordedInClass = gradesForThisClass.filter(g => g.score !== undefined && g.score !== null).length;

    container.innerHTML = `
        <div class="space-y-6 pb-8">
            <div class="bg-white p-6 rounded-3xl shadow-sm border border-slate-100">
                <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                    <div>
                        <h1 class="text-xl sm:text-2xl font-bold text-slate-800">Manajemen Nilai Murid</h1>
                        <p class="text-xs text-slate-400 mt-1">Kelola, input, dan lihat hasil import nilai CBT per kelas dan mata pelajaran secara otomatis</p>
                    </div>
                    <div class="flex flex-wrap items-center gap-2">
                        <span class="px-3.5 py-1.5 bg-emerald-50 text-emerald-700 rounded-full text-xs font-bold border border-emerald-200">
                            <i class="fa-solid fa-database mr-1"></i> Total Database: ${(appState.grades || []).length} Nilai
                        </span>
                        <span class="px-3.5 py-1.5 bg-indigo-50 text-indigo-700 rounded-full text-xs font-bold border border-indigo-200">
                            <i class="fa-solid fa-graduation-cap mr-1"></i> Kelas Ini: ${totalRecordedInClass} Nilai
                        </span>
                    </div>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-5">
                    <div>
                        <label class="block text-xs font-semibold uppercase text-slate-500 mb-1">Pilih Kelas</label>
                        <select onchange="handleGradeClassChange(this.value)" class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl text-sm font-semibold focus:bg-white focus:ring-1 focus:ring-emerald-500">
                            <option value="">-- Pilih Kelas --</option>
                            ${classes.map(c => {
                                const cGradesCount = (appState.grades || []).filter(g => String(g.classId) === String(c.id)).length;
                                return `<option value="${c.id}" ${String(selectedClassId) === String(c.id) ? 'selected' : ''}>${c.name} ${cGradesCount > 0 ? `(${cGradesCount} Nilai)` : ''}</option>`;
                            }).join('')}
                        </select>
                    </div>
                    <div>
                        <label class="block text-xs font-semibold uppercase text-slate-500 mb-1">Mata Pelajaran</label>
                        <select onchange="handleGradeSubjectChange(this.value)" class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl text-sm font-semibold focus:bg-white focus:ring-1 focus:ring-emerald-500">
                            <option value="ALL" ${selectedSubject === 'ALL' || !selectedSubject ? 'selected' : ''}>-- Semua Mata Pelajaran --</option>
                            ${allSubjectNames.map(sName => `<option value="${sName}" ${selectedSubject === sName ? 'selected' : ''}>${sName}</option>`).join('')}
                        </select>
                    </div>
                </div>
            </div>

            ${!selectedClassId ? `
                <div class="bg-white p-12 rounded-3xl text-center text-slate-400 text-sm border border-slate-100">Pilih kelas terlebih dahulu untuk menginput atau melihat nilai.</div>
            ` : `
                <div class="bg-white p-6 rounded-3xl shadow-sm border border-slate-100 space-y-4">
                    <div class="flex flex-wrap justify-between items-center border-b pb-4 gap-3">
                        <div class="flex items-center space-x-2">
                            <h3 class="font-bold text-slate-800">Matriks Penilaian Murid</h3>
                            <button type="button" onclick="openAddGradeColumnModal()" class="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-xl text-xs font-semibold border border-emerald-200 transition flex items-center space-x-1 cursor-pointer">
                                <i class="fa-solid fa-plus"></i><span>Tambah Kolom Nilai</span>
                            </button>
                            <button type="button" onclick="openGradeImportExcelModal()" class="px-3 py-1.5 bg-teal-50 hover:bg-teal-100 text-teal-700 rounded-xl text-xs font-semibold border border-teal-200 transition flex items-center space-x-1 cursor-pointer">
                                <i class="fa-solid fa-file-excel"></i><span>Import Excel</span>
                            </button>
                        </div>
                        <div class="flex items-center space-x-2">
                            <button type="button" onclick="openERaportModal()" class="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl text-xs font-bold shadow transition flex items-center space-x-1 cursor-pointer">
                                <i class="fa-solid fa-file-arrow-up"></i><span>e-Raport</span>
                            </button>
                            <button type="button" onclick="exportGradesMatrixExcel()" class="px-4 py-2.5 bg-teal-600 hover:bg-teal-700 text-white rounded-2xl text-xs font-bold shadow transition flex items-center space-x-1 cursor-pointer">
                                <i class="fa-solid fa-file-excel"></i><span>Ekspor Excel</span>
                            </button>
                            <button type="button" onclick="printGradesMatrix()" class="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-2xl text-xs font-semibold shadow transition flex items-center space-x-1 cursor-pointer">
                                <i class="fa-solid fa-file-word"></i><span>Cetak Word</span>
                            </button>
                            <button type="button" onclick="saveAllMatrixGrades()" class="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-2xl text-xs font-semibold shadow transition cursor-pointer flex items-center space-x-1.5">
                                <i class="fa-solid fa-floppy-disk"></i>
                                <span>Simpan Semua Nilai</span>
                            </button>
                        </div>
                    </div>

                    ${categories.length === 0 ? `
                        <div class="p-8 text-center text-slate-400 text-sm bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                            <i class="fa-solid fa-folder-open text-2xl mb-2 text-slate-300 block"></i>
                            Belum ada kolom nilai. Klik tombol <span class="font-semibold text-slate-600">"Tambah Kolom Nilai"</span> di atas atau import dari Evaluasi CBT untuk menampilkan kolom penilaian.
                        </div>
                    ` : `
                        <div class="overflow-auto max-h-[70vh] rounded-xl border border-slate-100">
                            <table class="w-full text-left border-collapse min-w-[600px]">
                                <thead class="sticky top-0 z-30">
                                    <tr class="bg-slate-50 text-xs text-slate-600 uppercase font-semibold border-b shadow-[0_1px_0_#e2e8f0]">
                                        <th class="p-3 w-16 text-center sticky z-20 bg-slate-50" data-sticky-col="0">No</th>
                                        <th class="p-3 w-[100px] sticky z-20 bg-slate-50 whitespace-nowrap" data-sticky-col="1">NIS</th>
                                        <th class="p-3 text-center w-16 sticky z-20 bg-slate-50" data-sticky-col="2">Foto Profil</th>
                                        <th class="p-3 min-w-[120px] max-w-[220px] sticky z-20 bg-slate-50 shadow-sm" data-sticky-col="3"><div class="truncate" title="Nama Murid">Nama Murid</div></th>
                                        ${categories.map(cat => {
                                            const catName = typeof cat === 'string' ? cat : (cat && (cat.name || cat.title || cat.category) ? (cat.name || cat.title || cat.category) : String(cat));
                                            const safeCatAttr = String(catName).replace(/'/g, "\\'").replace(/"/g, '&quot;');
                                            return `
                                                <th class="p-3 text-center group select-none min-w-[170px] whitespace-nowrap">
                                                    <div class="inline-flex items-center justify-center gap-1.5 font-bold text-slate-700 bg-slate-100/70 hover:bg-slate-200/70 px-2.5 py-1.5 rounded-xl transition max-w-full">
                                                        <span class="cursor-pointer hover:text-emerald-700 transition" onclick="renameGradeCategory('${safeCatAttr}')" title="Klik untuk mengubah nama judul">${catName}</span>
                                                        <div class="flex items-center gap-0.5">
                                                            <button type="button" onclick="renameGradeCategory('${safeCatAttr}')" class="p-1 hover:bg-emerald-100 text-slate-400 hover:text-emerald-700 rounded-lg transition cursor-pointer" title="Ubah Nama Judul Nilai">
                                                                <i class="fa-solid fa-pen-to-square text-[10px]"></i>
                                                            </button>
                                                            <button type="button" onclick="confirmDeleteGradeCategory('${safeCatAttr}')" class="p-1 hover:bg-rose-100 text-slate-400 hover:text-rose-600 rounded-lg transition cursor-pointer" title="Hapus Kolom Nilai Ini">
                                                                <i class="fa-solid fa-trash-can text-[10px]"></i>
                                                            </button>
                                                            <button type="button" onclick="moveGradeCategory('${safeCatAttr}', 'left')" class="p-1 hover:bg-slate-200 text-slate-400 hover:text-slate-700 rounded-lg transition cursor-pointer" title="Geser ke kiri">
                                                                <i class="fa-solid fa-arrow-left text-[10px]"></i>
                                                            </button>
                                                            <button type="button" onclick="moveGradeCategory('${safeCatAttr}', 'right')" class="p-1 hover:bg-slate-200 text-slate-400 hover:text-slate-700 rounded-lg transition cursor-pointer" title="Geser ke kanan">
                                                                <i class="fa-solid fa-arrow-right text-[10px]"></i>
                                                            </button>
                                                        </div>
                                                    </div>
                                                </th>
                                            `;
                                        }).join('')}
                                    </tr>
                                </thead>
                                <tbody class="divide-y text-sm">
                                    ${classStudents.map((st, idx) => {
                                        const photoHtml = st.photo 
                                            ? `<img src="${window.getPhotoHtmlSrc ? window.getPhotoHtmlSrc(st.photo) : ''}" class="w-10 h-10 rounded-full object-cover border border-emerald-200 shadow-xs mx-auto cursor-pointer hover:scale-110 transition ring-2 ring-emerald-500/20" onclick="showPhotoPopup('${st.photo}', 'Foto Profil - ${st.name}')" referrerPolicy="no-referrer" alt="Foto Profil" title="Klik untuk memperbesar Foto Profil">`
                                            : `<div class="w-10 h-10 rounded-full bg-emerald-50 text-emerald-700 flex items-center justify-center border border-emerald-200 mx-auto font-bold text-xs shadow-xs" title="Belum ada foto profil">${(st.name || 'S').charAt(0).toUpperCase()}</div>`;
                                        
                                        return `
                                            <tr class="hover:bg-slate-50/50">
                                                <td class="p-3 text-center font-mono text-xs text-slate-500 sticky z-10 bg-white" data-sticky-col="0">${idx + 1}</td>
                                                <td class="p-3 font-mono text-xs font-bold text-emerald-700 sticky z-10 bg-white whitespace-nowrap" data-sticky-col="1">${st.nis}</td>
                                                <td class="p-3 text-center sticky z-10 bg-white" data-sticky-col="2">${photoHtml}</td>
                                                <td class="p-3 font-semibold text-slate-800 sticky z-10 bg-white shadow-sm" data-sticky-col="3"><div class="max-w-[220px] truncate" title="${st.name}">${st.name}</div></td>
                                                ${categories.map(cat => {
                                                    const g = (appState.grades || []).find(item => {
                                                        if (!item) return false;
                                                        const sMatch = String(item.studentId || '').trim() === String(st.id || '').trim() || 
                                                                       String(item.studentId || '').trim() === String(st.nis || '').trim() || 
                                                                       (item.studentId && st.name && String(item.studentId).trim().toLowerCase() === String(st.name).trim().toLowerCase()) ||
                                                                       (item.studentName && st.name && String(item.studentName).trim().toLowerCase() === String(st.name).trim().toLowerCase());
                                                        const cMatch = String(item.category || '').trim().toLowerCase() === String(cat || '').trim().toLowerCase();
                                                        const classMatch = !item.classId || String(item.classId).trim() === String(selectedClassId).trim();
                                                        const itemSub = String(item.subjectName || '').trim().toLowerCase();
                                                        const selSub = String(selectedSubject || 'ALL').trim().toLowerCase();
                                                        const subMatch = (selSub === 'all') ? true : (itemSub === selSub);
                                                        return classMatch && sMatch && cMatch && subMatch;
                                                    });
                                                    const val = (g && g.score !== undefined && g.score !== null) ? g.score : '';
                                                    return `<td class="p-3 text-center"><input type="number" min="0" max="100" data-student="${st.id}" data-category="${cat}" value="${val}" onchange="handleSingleGradeChange('${st.id}', '${cat}', this.value)" class="grade-input-cell w-20 px-3 py-1.5 bg-slate-50 border rounded-2xl text-center text-sm font-bold text-slate-800 focus:bg-white focus:ring-1 focus:ring-emerald-500" placeholder="0-100"></td>`;
                                                }).join('')}
                                            </tr>
                                        `;
                                    }).join('')}
                                </tbody>
                            </table>
                        </div>
                    `}
                </div>
            `}
        </div>
    `;
    fixStickyGradeColumns(container);
}

// Ukur posisi nyata kolom sticky (No/NIS/Foto/Nama) dan set left sesuai lebar asli,
// supaya kolom sticky tidak menimpa kolom nilai saat tabel belum digeser.
function fixStickyGradeColumns(container) {
    requestAnimationFrame(() => {
        const table = container.querySelector('table');
        if (!table) return;
        const headCells = Array.from(table.querySelectorAll('thead th[data-sticky-col]'));
        if (!headCells.length) return;
        const offsets = headCells.map(th => th.offsetLeft + th.offsetWidth);
        const rows = [table.querySelector('thead tr'), ...table.querySelectorAll('tbody tr')];
        rows.forEach(tr => {
            if (!tr) return;
            tr.querySelectorAll('[data-sticky-col]').forEach(td => {
                const i = Number(td.getAttribute('data-sticky-col'));
                if (i > 0 && offsets[i - 1] !== undefined) td.style.left = offsets[i - 1] + 'px';
            });
        });
    });
}

function handleGradeClassChange(classId) {
    saveCurrentDOMGradesToState();
    appState.activeGradeClassId = classId;
    safeSetLocalStorage('madrasah_activeGradeClassId', classId);
    renderGradesModule(document.getElementById('view-container'));
}

function handleGradeSubjectChange(subjectName) {
    saveCurrentDOMGradesToState();
    appState.activeGradeSubject = subjectName;
    safeSetLocalStorage('madrasah_activeGradeSubject', subjectName);
    renderGradesModule(document.getElementById('view-container'));
}

function saveCurrentDOMGradesToState() {
    const classId = appState.activeGradeClassId;
    const subjectName = (appState.activeGradeSubject && appState.activeGradeSubject !== 'ALL') ? appState.activeGradeSubject : ((appState.subjects && appState.subjects[0]?.name) || 'Mata Pelajaran');
    const inputs = document.querySelectorAll('.grade-input-cell');
    if (!inputs || inputs.length === 0) return;

    if (!appState.grades) appState.grades = JSON.parse(localStorage.getItem('madrasah_grades')) || [];

    inputs.forEach(input => {
        const studentId = input.getAttribute('data-student');
        const category = input.getAttribute('data-category');
        const val = input.value.trim();
        if (val !== '') {
            const score = Number(val);
            const idx = appState.grades.findIndex(g => 
                String(g.classId || classId) === String(classId) &&
                String(g.studentId) === String(studentId) && 
                String(g.category || '').trim().toLowerCase() === String(category || '').trim().toLowerCase() && 
                String(g.subjectName || '').trim().toLowerCase() === String(subjectName).trim().toLowerCase()
            );
            if (idx >= 0) {
                appState.grades[idx].score = score;
                appState.grades[idx].classId = classId;
                appState.grades[idx].subjectName = subjectName;
            } else {
                appState.grades.push({
                    id: 'GRD_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
                    classId,
                    studentId,
                    subjectName,
                    category,
                    score
                });
            }
        }
    });

    safeSetLocalStorage('madrasah_grades', appState.grades);
}

function handleSingleGradeChange(studentId, category, val) {
    const classId = appState.activeGradeClassId;
    const subjectName = (appState.activeGradeSubject && appState.activeGradeSubject !== 'ALL') ? appState.activeGradeSubject : ((appState.subjects && appState.subjects[0]?.name) || 'Mata Pelajaran');
    if (!appState.grades) appState.grades = JSON.parse(localStorage.getItem('madrasah_grades')) || [];

    const valTrim = String(val || '').trim();
    if (valTrim === '') return;

    const score = Number(valTrim);
    const idx = appState.grades.findIndex(g => 
        String(g.classId || classId) === String(classId) &&
        String(g.studentId) === String(studentId) && 
        String(g.category || '').trim().toLowerCase() === String(category || '').trim().toLowerCase() && 
        String(g.subjectName || '').trim().toLowerCase() === String(subjectName).trim().toLowerCase()
    );

    if (idx >= 0) {
        appState.grades[idx].score = score;
        appState.grades[idx].classId = classId;
        appState.grades[idx].subjectName = subjectName;
    } else {
        appState.grades.push({
            id: 'GRD_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
            classId,
            studentId,
            subjectName,
            category,
            score
        });
    }

    safeSetLocalStorage('madrasah_grades', appState.grades);
    if (typeof saveState === 'function') saveState('grades');
    
    // Save to server
    fetch('/api/grades', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ classId, studentId, subjectName, category, score })
    }).catch(e => console.warn('Error saving grade to server:', e));
}

async function saveAllMatrixGrades() {
    saveCurrentDOMGradesToState();

    const classId = appState.activeGradeClassId;
    const subjectName = appState.activeGradeSubject || (appState.subjects[0]?.name || '');
    const inputs = document.querySelectorAll('.grade-input-cell');
    if (!appState.grades) appState.grades = JSON.parse(localStorage.getItem('madrasah_grades')) || [];

    const payloadList = [];
    inputs.forEach(input => {
        const studentId = input.getAttribute('data-student');
        const category = input.getAttribute('data-category');
        const val = input.value.trim();
        if (val !== '') {
            payloadList.push({
                classId,
                studentId,
                subjectName,
                category,
                score: Number(val)
            });
        }
    });

    safeSetLocalStorage('madrasah_grades', appState.grades);
    saveState('grades');

    if (payloadList.length > 0) {
        try {
            await fetch('/api/grades', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ grades: payloadList })
            });
        } catch (err) {
            console.warn('Error saving grades in bulk:', err);
        }
    }

    showToast(`Berhasil menyimpan ${payloadList.length} data nilai siswa!`, 'success');
}

// GRADE_IMPORT_EXCEL_V1 — Import nilai dari file Excel ke kolom Nilai Harian.
// File bebas (bukan template baku): cukup ada kolom nama + kolom nilai angka.
// Nama dicocokkan per kelas; yang tidak cocok/kembar dipilih manual di pratinjau.
function gradeImportNormKey(s) {
    return String(s || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
}
function gradeImportLooseKey(s) {
    return gradeImportNormKey(s).replace(/ /g, '');
}
function gradeImportParseScore(v) {
    if (v === null || v === undefined || String(v).trim() === '') return null;
    const n = Number(String(v).trim().replace(',', '.'));
    return isNaN(n) ? null : Math.round(n);
}
function gradeImportDetectColumns(aoa) {
    const rows = Array.isArray(aoa) ? aoa : [];
    let headerIdx = -1, nama = -1, nilai = -1, kelas = -1;
    for (let i = 0; i < Math.min(rows.length, 20); i++) {
        const row = rows[i] || [];
        let nIdx = -1, vIdx = -1, hIdx = -1, kIdx = -1;
        row.forEach((c, j) => {
            const t = String(c || '').trim();
            if (!t) return;
            if (nIdx < 0 && /nama/i.test(t)) nIdx = j;
            if (hIdx < 0 && /hasil/i.test(t)) hIdx = j;
            if (vIdx < 0 && /nilai|score/i.test(t)) vIdx = j;
            if (kIdx < 0 && /kelas/i.test(t)) kIdx = j;
        });
        if (nIdx >= 0 && (vIdx >= 0 || hIdx >= 0)) {
            headerIdx = i; nama = nIdx; nilai = hIdx >= 0 ? hIdx : vIdx; kelas = kIdx;
            break;
        }
    }
    if (headerIdx < 0) {
        // Tanpa baris judul yang dikenali: pakai baris pertama berisi >= 2 sel
        // sebagai acuan label, tebak kolom nama = sel teks pertama, nilai = sel angka pertama.
        headerIdx = rows.findIndex(r => (r || []).filter(c => c !== null && c !== undefined && String(c).trim() !== '').length >= 2);
        if (headerIdx < 0) headerIdx = 0;
        const probe = rows.slice(headerIdx, headerIdx + 8);
        const width = Math.max(0, ...rows.map(r => (r || []).length));
        for (let j = 0; j < width && nama < 0; j++) {
            if (probe.some(r => r && typeof r[j] === 'string' && /[A-Za-z]{3,}/.test(r[j]))) nama = j;
        }
        for (let j = 0; j < width && nilai < 0; j++) {
            if (j !== nama && probe.some(r => r && gradeImportParseScore(r[j]) !== null)) nilai = j;
        }
        if (nama < 0) nama = 0;
        if (nilai < 0) nilai = nama === 0 ? 1 : 0;
        headerIdx = headerIdx - 1; // baris acuan ikut diproses sebagai data
    }
    const headerRow = rows[headerIdx] || [];
    const width = Math.max(0, ...rows.map(r => (r || []).length));
    const labels = [];
    for (let j = 0; j < width; j++) {
        const t = headerRow[j] !== null && headerRow[j] !== undefined ? String(headerRow[j]).trim() : '';
        labels.push(t || ('Kolom ' + String.fromCharCode(65 + j)));
    }
    return { headerIdx, nama, nilai, kelas, labels };
}
function gradeImportExtractRows(aoa, headerIdx, cols) {
    const rows = Array.isArray(aoa) ? aoa : [];
    const headerNamaLabel = gradeImportNormKey((rows[headerIdx] || [])[cols.nama]);
    const out = [];
    let lastKelas = '';
    for (let i = headerIdx + 1; i < rows.length; i++) {
        const row = rows[i] || [];
        const nama = String(row[cols.nama] === null || row[cols.nama] === undefined ? '' : row[cols.nama]).trim();
        if (!nama) continue;
        const nk = gradeImportNormKey(nama);
        if (nk === headerNamaLabel || nk === 'NAMA' || nk === 'NAMA SISWA' || nk === 'NAMA MURID') continue; // baris judul berulang
        if (cols.kelas >= 0) {
            const k = String(row[cols.kelas] === null || row[cols.kelas] === undefined ? '' : row[cols.kelas]).trim();
            if (k) lastKelas = k;
        }
        out.push({ nama, nilaiRaw: row[cols.nilai], kelasLabel: lastKelas, srcRow: i + 1 });
    }
    return out;
}
function gradeImportMatchClass(label, classes) {
    const lk = gradeImportNormKey(label);
    if (!lk) return null;
    const list = classes || [];
    let hit = list.find(c => gradeImportNormKey(c.name) === lk || String(c.id) === String(label));
    if (!hit) hit = list.find(c => gradeImportLooseKey(c.name) === gradeImportLooseKey(label));
    return hit || null;
}
function gradeImportMatchStudent(nama, students) {
    const list = students || [];
    const nk = gradeImportNormKey(nama);
    const exact = list.filter(s => gradeImportNormKey(s.name) === nk);
    if (exact.length === 1) return { status: 'exact', student: exact[0] };
    if (exact.length > 1) return { status: 'ambiguous', student: null };
    const lk = gradeImportLooseKey(nama);
    const loose = list.filter(s => gradeImportLooseKey(s.name) === lk);
    if (loose.length === 1) return { status: 'loose', student: loose[0] };
    if (loose.length > 1) return { status: 'ambiguous', student: null };
    // GRADE_IMPORT_ABBR_V1: nama disingkat di file (mis. "M. Rizky") dicocokkan
    // dengan nama lengkap di data siswa ("Muhammad Rizky") per kata: kata sama,
    // sesama singkatan Muhammad, atau inisial satu huruf. Hanya bila unik.
    const abbr = list.filter(s => gradeImportAbbrTokensMatch(nama, s.name));
    if (abbr.length === 1) return { status: 'abbr', student: abbr[0] };
    if (abbr.length > 1) return { status: 'ambiguous', student: null };
    return { status: 'none', student: null };
}
function gradeImportAbbrTokensMatch(a, b) {
    const muhGroup = ['M', 'MUH', 'MOH', 'MOCH', 'MUHAMMAD', 'MUHAMAD', 'MOHAMMAD', 'MOHAMAD', 'MOCHAMAD', 'MOCHAMMAD'];
    const ta = gradeImportNormKey(a).split(' ').filter(Boolean);
    const tb = gradeImportNormKey(b).split(' ').filter(Boolean);
    if (!ta.length || ta.length !== tb.length) return false;
    return ta.every((tok, i) => {
        const other = tb[i];
        if (tok === other) return true;
        if (muhGroup.includes(tok) && muhGroup.includes(other)) return true;
        if (tok.length === 1 && other.startsWith(tok)) return true;
        if (other.length === 1 && tok.startsWith(other)) return true;
        return false;
    });
}
// GRADE_IMPORT_RENAME_V1: kandidat nama mirip untuk baris yang belum terpasang,
// diurutkan dari yang paling mirip (kata cocok sesama singkatan + jarak ejaan).
function gradeImportSimilarStudents(nama, students, limit) {
    const muhGroup = ['M', 'MUH', 'MOH', 'MOCH', 'MUHAMMAD', 'MUHAMAD', 'MOHAMMAD', 'MOHAMAD', 'MOCHAMAD', 'MOCHAMMAD'];
    const tokEq = (x, y) => x === y || (muhGroup.includes(x) && muhGroup.includes(y)) || (x.length === 1 && y.startsWith(x)) || (y.length === 1 && x.startsWith(y));
    const editDist = (a, b) => {
        const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
        for (let j = 0; j <= b.length; j++) dp[0][j] = j;
        for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
            dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        }
        return dp[a.length][b.length];
    };
    const ta = gradeImportNormKey(nama).split(' ').filter(Boolean);
    const la = gradeImportLooseKey(nama);
    const scored = (students || []).map(s => {
        const tb = gradeImportNormKey(s.name).split(' ').filter(Boolean);
        const used = new Set();
        let matched = 0;
        ta.forEach(tok => {
            const j = tb.findIndex((o, k) => !used.has(k) && tokEq(tok, o));
            if (j >= 0) { used.add(j); matched++; }
        });
        const tokenScore = matched / Math.max(ta.length, tb.length, 1);
        const lb = gradeImportLooseKey(s.name);
        const editRatio = la && lb ? 1 - editDist(la, lb) / Math.max(la.length, lb.length) : 0;
        return { student: s, score: Math.max(tokenScore, editRatio) };
    }).filter(x => x.score >= 0.5);
    scored.sort((x, y) => y.score - x.score);
    return scored.slice(0, limit || 3).map(x => x.student);
}
function gradeImportCleanFileName(nama) {
    return String(nama || '').trim().replace(/\s+/g, ' ');
}
// Default centang ganti nama: beda ejaan nyata -> centang; beda singkatan saja
// (file "M." vs data "Muhammad") -> tidak, nama lengkap dipertahankan.
function gradeImportRenameDefault(fileName, rosterName) {
    if (gradeImportNormKey(fileName) === gradeImportNormKey(rosterName)) return false;
    if (gradeImportAbbrTokensMatch(fileName, rosterName)) return false;
    return true;
}
function gradeImportExistingScore(classId, student, subjectName, category) {
    const g = (appState.grades || []).find(x =>
        String(x.classId) === String(classId) &&
        (String(x.studentId) === String(student.id) || (student.nis && String(x.studentId) === String(student.nis))) &&
        String(x.subjectName || '').trim().toLowerCase() === String(subjectName || '').trim().toLowerCase() &&
        String(x.category || '').trim().toLowerCase() === String(category || '').trim().toLowerCase());
    return g && g.score !== null && g.score !== undefined ? g.score : null;
}

function openGradeImportExcelModal() {
    const modal = document.getElementById('modal-container');
    if (!modal) return;
    window._gradeImportWb = null;
    window._gradeImportAoa = null;
    window._gradeImportState = null;
    const subjectNames = Array.from(new Set([
        ...(appState.subjects || []).map(s => s.name),
        ...(appState.grades || []).map(g => g.subjectName).filter(Boolean)
    ]));
    const activeSubject = appState.activeGradeSubject && appState.activeGradeSubject !== 'ALL' ? appState.activeGradeSubject : (subjectNames[0] || '');
    const activeClassId = appState.activeGradeClassId || '';
    modal.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-slate-900/60 backdrop-blur-sm p-2 sm:p-4 overflow-y-auto">
            <div class="bg-white w-full max-w-3xl rounded-3xl shadow-2xl overflow-hidden border border-slate-100 my-auto">
                <div class="p-5 bg-gradient-to-r from-teal-600 to-teal-700 text-white flex items-center justify-between">
                    <div class="flex items-center space-x-3">
                        <div class="w-10 h-10 bg-white/20 rounded-2xl flex items-center justify-center text-xl">
                            <i class="fa-solid fa-file-excel"></i>
                        </div>
                        <div>
                            <h3 class="font-bold text-base">Import Nilai dari Excel</h3>
                            <p class="text-xs text-teal-100">Masukkan nilai dari file Excel ke kolom Nilai Harian, dicocokkan per nama siswa</p>
                        </div>
                    </div>
                    <button type="button" onclick="document.getElementById('modal-container').innerHTML=''" class="text-white/80 hover:text-white text-lg cursor-pointer">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>
                <div class="p-5 space-y-4 max-h-[78vh] overflow-y-auto">
                    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                            <label class="block text-[11px] font-semibold uppercase text-slate-500 mb-1">Mata Pelajaran</label>
                            <input type="text" id="gi-subject" list="gi-subject-list" value="${qbEscapeHtml(activeSubject)}" placeholder="Contoh: Akidah Akhlak" oninput="gradeImportRenderPreview()" class="w-full px-3 py-2 bg-slate-50 border rounded-xl text-sm font-semibold"/>
                            <datalist id="gi-subject-list">${subjectNames.map(s => `<option value="${qbEscapeHtml(s)}"></option>`).join('')}</datalist>
                        </div>
                        <div>
                            <label class="block text-[11px] font-semibold uppercase text-slate-500 mb-1">Nama Kolom Nilai Harian</label>
                            <input type="text" id="gi-category" value="AM" placeholder="Contoh: AM, Harian 3" oninput="gradeImportRenderPreview()" class="w-full px-3 py-2 bg-slate-50 border rounded-xl text-sm font-semibold"/>
                        </div>
                        <div>
                            <label class="block text-[11px] font-semibold uppercase text-slate-500 mb-1">File Excel</label>
                            <input type="file" id="gi-file" accept=".xlsx,.xls,.csv" onchange="gradeImportExcelFileChosen(this)" class="w-full px-3 py-2 bg-slate-50 border rounded-xl text-sm"/>
                        </div>
                    </div>
                    <div id="gi-mapping" class="hidden">
                        <div class="grid grid-cols-2 sm:grid-cols-4 gap-3">
                            <div>
                                <label class="block text-[11px] font-semibold uppercase text-slate-500 mb-1">Sheet</label>
                                <select id="gi-sheet" onchange="gradeImportExcelSheetChosen()" class="w-full px-3 py-2 bg-slate-50 border rounded-xl text-sm font-semibold"></select>
                            </div>
                            <div>
                                <label class="block text-[11px] font-semibold uppercase text-slate-500 mb-1">Kolom Nama</label>
                                <select id="gi-col-nama" onchange="gradeImportRenderPreview()" class="w-full px-3 py-2 bg-slate-50 border rounded-xl text-sm font-semibold"></select>
                            </div>
                            <div>
                                <label class="block text-[11px] font-semibold uppercase text-slate-500 mb-1">Kolom Nilai</label>
                                <select id="gi-col-nilai" onchange="gradeImportRenderPreview()" class="w-full px-3 py-2 bg-slate-50 border rounded-xl text-sm font-semibold"></select>
                            </div>
                            <div>
                                <label class="block text-[11px] font-semibold uppercase text-slate-500 mb-1">Kolom Kelas</label>
                                <select id="gi-col-kelas" onchange="gradeImportRenderPreview()" class="w-full px-3 py-2 bg-slate-50 border rounded-xl text-sm font-semibold"></select>
                            </div>
                        </div>
                        <div id="gi-target-class-wrap" class="hidden mt-3">
                            <label class="block text-[11px] font-semibold uppercase text-slate-500 mb-1">Kelas Tujuan (file tanpa kolom kelas)</label>
                            <select id="gi-target-class" onchange="gradeImportRenderPreview()" class="w-full px-3 py-2 bg-slate-50 border rounded-xl text-sm font-semibold">
                                ${(appState.classes || []).map(c => `<option value="${c.id}" ${String(activeClassId) === String(c.id) ? 'selected' : ''}>${qbEscapeHtml(c.name)}</option>`).join('')}
                            </select>
                        </div>
                    </div>
                    <div id="gi-preview"></div>
                </div>
                <div class="p-4 bg-slate-50 border-t flex flex-wrap justify-between items-center gap-2">
                    <span id="gi-summary" class="text-xs text-slate-500">Pilih file Excel untuk mulai. File cukup berisi kolom nama dan kolom nilai.</span>
                    <div class="flex space-x-2">
                        <button type="button" id="gi-rename-all-btn" onclick="gradeImportRenameAll()" class="hidden px-4 py-2 bg-white hover:bg-teal-50 border border-teal-200 text-teal-700 rounded-xl text-xs font-semibold cursor-pointer">Centang Semua Ganti Nama</button>
                        <button type="button" onclick="document.getElementById('modal-container').innerHTML=''" class="px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl text-xs font-semibold cursor-pointer">Batal</button>
                        <button type="button" id="gi-save-btn" onclick="gradeImportSave()" disabled class="px-5 py-2 bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white rounded-xl text-xs font-bold shadow cursor-pointer">Simpan Nilai</button>
                    </div>
                </div>
            </div>
        </div>
    `;
}

async function gradeImportExcelFileChosen(input) {
    try { await window.ensureVendor('xlsx'); } catch (_) {}
    const file = input && input.files && input.files[0];
    if (!file) return;
    if (typeof XLSX === 'undefined') {
        showToast('Pembaca Excel belum siap, muat ulang halaman lalu coba lagi.', 'error');
        return;
    }
    const reader = new FileReader();
    reader.onload = function(evt) {
        try {
            const data = new Uint8Array(evt.target.result);
            const wb = XLSX.read(data, { type: 'array' });
            window._gradeImportWb = wb;
            const sheetSel = document.getElementById('gi-sheet');
            const names = wb.SheetNames.filter(n => {
                const ws = wb.Sheets[n];
                return ws && XLSX.utils.sheet_to_json(ws, { header: 1 }).some(r => (r || []).some(c => c !== null && c !== undefined && String(c).trim() !== ''));
            });
            sheetSel.innerHTML = (names.length ? names : wb.SheetNames).map(n => `<option value="${qbEscapeHtml(n)}">${qbEscapeHtml(n)}</option>`).join('');
            document.getElementById('gi-mapping').classList.remove('hidden');
            gradeImportExcelSheetChosen();
        } catch (e) {
            showToast('File tidak bisa dibaca. Pastikan formatnya .xlsx, .xls, atau .csv.', 'error');
        }
    };
    reader.readAsArrayBuffer(file);
}

function gradeImportExcelSheetChosen() {
    const wb = window._gradeImportWb;
    if (!wb) return;
    const sheetName = document.getElementById('gi-sheet').value || wb.SheetNames[0];
    const ws = wb.Sheets[sheetName];
    const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null });
    window._gradeImportAoa = aoa;
    const det = gradeImportDetectColumns(aoa);
    window._gradeImportDet = det;
    const fill = (id, sel, allowNone) => {
        const el = document.getElementById(id);
        el.innerHTML = (allowNone ? '<option value="-1">(tidak ada)</option>' : '') +
            det.labels.map((l, j) => `<option value="${j}" ${j === sel ? 'selected' : ''}>${qbEscapeHtml(l)}</option>`).join('');
    };
    fill('gi-col-nama', det.nama, false);
    fill('gi-col-nilai', det.nilai, false);
    fill('gi-col-kelas', det.kelas, true);
    gradeImportRenderPreview();
}

function gradeImportRenderPreview() {
    const aoa = window._gradeImportAoa;
    const det = window._gradeImportDet;
    const previewEl = document.getElementById('gi-preview');
    const summaryEl = document.getElementById('gi-summary');
    const saveBtn = document.getElementById('gi-save-btn');
    if (!aoa || !det || !previewEl) return;
    const cols = {
        nama: Number(document.getElementById('gi-col-nama').value),
        nilai: Number(document.getElementById('gi-col-nilai').value),
        kelas: Number(document.getElementById('gi-col-kelas').value)
    };
    const targetWrap = document.getElementById('gi-target-class-wrap');
    if (targetWrap) targetWrap.classList.toggle('hidden', cols.kelas >= 0);
    const subjectName = (document.getElementById('gi-subject').value || '').trim();
    const category = (document.getElementById('gi-category').value || '').trim();
    const rawRows = gradeImportExtractRows(aoa, det.headerIdx, cols);
    const classes = appState.classes || [];
    const targetClassId = cols.kelas < 0 ? (document.getElementById('gi-target-class')?.value || '') : '';

    const stateRows = rawRows.map((r, idx) => {
        const cls = cols.kelas >= 0 ? gradeImportMatchClass(r.kelasLabel, classes) : classes.find(c => String(c.id) === String(targetClassId));
        const students = cls ? (appState.students || []).filter(s => String(s.classId || s.class_id) === String(cls.id)) : [];
        const m = cls ? gradeImportMatchStudent(r.nama, students) : { status: 'none', student: null };
        return {
            idx, nama: r.nama, kelasLabel: r.kelasLabel, score: gradeImportParseScore(r.nilaiRaw),
            classId: cls ? String(cls.id) : '', className: cls ? cls.name : '',
            studentId: m.student ? String(m.student.id) : '', status: m.status, students,
            rename: m.student ? gradeImportRenameDefault(r.nama, m.student.name) : false
        };
    });
    window._gradeImportState = { rows: stateRows, subjectName, category };

    if (!stateRows.length) {
        previewEl.innerHTML = '<div class="p-4 text-center text-xs text-slate-400 bg-slate-50 rounded-xl border border-dashed">Tidak ada baris data terbaca. Periksa pilihan sheet dan kolom nama.</div>';
        summaryEl.textContent = 'Tidak ada data terbaca dari file ini.';
        saveBtn.disabled = true;
        return;
    }

    const groups = new Map();
    stateRows.forEach(r => {
        const key = r.classId || ('label:' + r.kelasLabel);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(r);
    });

    let html = '';
    groups.forEach((rows, key) => {
        const first = rows[0];
        const classOptions = classes.map(c => `<option value="${c.id}" ${String(first.classId) === String(c.id) ? 'selected' : ''}>${qbEscapeHtml(c.name)}</option>`).join('');
        html += `<div class="border border-slate-100 rounded-2xl overflow-hidden">
            <div class="px-3 py-2 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
                <span class="text-xs font-bold text-slate-700">Kelas di file: ${qbEscapeHtml(first.kelasLabel || '(tanpa kolom kelas)')} — ${rows.length} siswa</span>
                <select onchange="gradeImportGroupClassChange('${key.replace(/'/g, "\\'")}', this.value)" class="px-2 py-1 bg-white border rounded-lg text-xs font-semibold">${classOptions}</select>
            </div>
            <div class="overflow-auto max-h-[300px]"><table class="w-full text-left text-xs">
                <thead><tr class="bg-white text-slate-500 uppercase"><th class="p-2">Nama di Excel</th><th class="p-2">Siswa</th><th class="p-2 text-center">Nilai Lama</th><th class="p-2 text-center">Nilai Baru</th></tr></thead>
                <tbody>${rows.map(r => gradeImportRowHtml(r, subjectName, category)).join('')}</tbody>
            </table></div></div>`;
    });
    previewEl.innerHTML = '<div class="space-y-3">' + html + '</div>';
    gradeImportUpdateSummary();
}

function gradeImportRowHtml(r, subjectName, category) {
    const student = r.students.find(s => String(s.id) === String(r.studentId));
    const oldScore = student ? gradeImportExistingScore(r.classId, student, subjectName, category) : null;
    const needsPick = !r.studentId;
    const similar = needsPick ? gradeImportSimilarStudents(r.nama, r.students, 3) : [];
    const similarIds = new Set(similar.map(s => String(s.id)));
    const studentCell = needsPick
        ? `<select onchange="gradeImportRowStudentChange(${r.idx}, this.value)" class="w-full px-2 py-1 bg-amber-50 border border-amber-200 rounded-lg text-xs font-semibold">
               <option value="">— pilih siswa / lewati —</option>
               ${similar.length ? `<optgroup label="Nama mirip">${similar.map(s => `<option value="${s.id}">mirip: ${qbEscapeHtml(s.name)}</option>`).join('')}</optgroup>` : ''}
               <optgroup label="Semua siswa kelas ini">${r.students.filter(s => !similarIds.has(String(s.id))).map(s => `<option value="${s.id}">${qbEscapeHtml(s.name)}</option>`).join('')}</optgroup>
           </select>
           <span class="block text-[10px] text-amber-600 mt-0.5">${r.status === 'ambiguous' ? 'Nama kembar di kelas ini, pilih yang benar.' : (similar.length ? 'Nama tidak ditemukan persis — kandidat mirip ditampilkan di atas.' : 'Nama tidak ditemukan di kelas ini.')}</span>`
        : `<span class="font-semibold text-slate-700">${qbEscapeHtml(student ? student.name : '')}</span>${r.status === 'loose' ? '<span class="block text-[10px] text-slate-400">cocok setelah spasi/tanda baca diabaikan</span>' : ''}${r.status === 'abbr' ? '<span class="block text-[10px] text-slate-400">cocok setelah singkatan nama dikenali</span>' : ''}${student && gradeImportNormKey(r.nama) !== gradeImportNormKey(student.name) ? `
           <label class="flex items-start gap-1.5 mt-1 cursor-pointer">
               <input type="checkbox" ${r.rename ? 'checked' : ''} onchange="gradeImportRenameToggle(${r.idx}, this.checked)" class="mt-0.5 accent-teal-600"/>
               <span class="text-[11px] text-teal-800">Ganti nama siswa menjadi: <b>${qbEscapeHtml(gradeImportCleanFileName(r.nama))}</b>${gradeImportAbbrTokensMatch(r.nama, student.name) ? '<span class="block text-[10px] text-slate-400">file memakai singkatan; tanpa centang nama lengkap di data siswa dipertahankan</span>' : ''}</span>
           </label>` : ''}`;
    const scoreCell = r.score === null
        ? '<span class="text-slate-400">tanpa nilai — dilewati</span>'
        : `<span class="font-bold ${r.score > 100 ? 'text-amber-600' : 'text-teal-700'}">${r.score}</span>${r.score > 100 ? '<span class="block text-[10px] text-amber-600">di atas 100, periksa kolom nilai</span>' : ''}`;
    return `<tr class="border-t border-slate-50" id="gi-row-${r.idx}">
        <td class="p-2 font-medium text-slate-800">${qbEscapeHtml(r.nama)}</td>
        <td class="p-2">${studentCell}</td>
        <td class="p-2 text-center text-slate-500">${oldScore === null ? '—' : oldScore}</td>
        <td class="p-2 text-center">${scoreCell}</td>
    </tr>`;
}

function gradeImportRowStudentChange(idx, studentId) {
    const st = window._gradeImportState;
    if (!st) return;
    const r = st.rows.find(x => x.idx === idx);
    if (!r) return;
    r.studentId = studentId ? String(studentId) : '';
    const picked = r.students.find(s => String(s.id) === String(r.studentId));
    r.rename = picked ? gradeImportRenameDefault(r.nama, picked.name) : false;
    const tr = document.getElementById('gi-row-' + idx);
    if (tr) {
        const tmp = document.createElement('tbody');
        tmp.innerHTML = gradeImportRowHtml(r, st.subjectName, st.category);
        tr.replaceWith(tmp.firstChild);
    }
    gradeImportUpdateSummary();
}

function gradeImportGroupClassChange(key, classId) {
    const st = window._gradeImportState;
    if (!st) return;
    const cls = (appState.classes || []).find(c => String(c.id) === String(classId));
    st.rows.forEach(r => {
        const rKey = r.classId || ('label:' + r.kelasLabel);
        if (rKey !== key) return;
        r.classId = cls ? String(cls.id) : '';
        r.className = cls ? cls.name : '';
        r.students = cls ? (appState.students || []).filter(s => String(s.classId || s.class_id) === String(cls.id)) : [];
        const m = gradeImportMatchStudent(r.nama, r.students);
        r.studentId = m.student ? String(m.student.id) : '';
        r.status = m.status;
        r.rename = m.student ? gradeImportRenameDefault(r.nama, m.student.name) : false;
    });
    gradeImportRenderPreviewKeepState();
}

function gradeImportRenameToggle(idx, checked) {
    const st = window._gradeImportState;
    if (!st) return;
    const r = st.rows.find(x => x.idx === idx);
    if (!r) return;
    r.rename = !!checked;
    gradeImportUpdateSummary();
}

function gradeImportRenameAll() {
    const st = window._gradeImportState;
    if (!st) return;
    st.rows.forEach(r => {
        const student = r.students.find(s => String(s.id) === String(r.studentId));
        if (student && gradeImportNormKey(r.nama) !== gradeImportNormKey(student.name)) r.rename = true;
    });
    gradeImportRenderPreviewKeepState();
}

function gradeImportRenderPreviewKeepState() {
    // Render ulang pratinjau dari state saat ini (setelah ganti kelas tujuan per grup).
    const st = window._gradeImportState;
    const previewEl = document.getElementById('gi-preview');
    if (!st || !previewEl) return;
    const groups = new Map();
    st.rows.forEach(r => {
        const key = r.classId || ('label:' + r.kelasLabel);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(r);
    });
    const classes = appState.classes || [];
    let html = '';
    groups.forEach((rows, key) => {
        const first = rows[0];
        const classOptions = classes.map(c => `<option value="${c.id}" ${String(first.classId) === String(c.id) ? 'selected' : ''}>${qbEscapeHtml(c.name)}</option>`).join('');
        html += `<div class="border border-slate-100 rounded-2xl overflow-hidden">
            <div class="px-3 py-2 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
                <span class="text-xs font-bold text-slate-700">Kelas di file: ${qbEscapeHtml(first.kelasLabel || '(tanpa kolom kelas)')} — ${rows.length} siswa</span>
                <select onchange="gradeImportGroupClassChange('${key.replace(/'/g, "\\'")}', this.value)" class="px-2 py-1 bg-white border rounded-lg text-xs font-semibold">${classOptions}</select>
            </div>
            <div class="overflow-auto max-h-[300px]"><table class="w-full text-left text-xs">
                <thead><tr class="bg-white text-slate-500 uppercase"><th class="p-2">Nama di Excel</th><th class="p-2">Siswa</th><th class="p-2 text-center">Nilai Lama</th><th class="p-2 text-center">Nilai Baru</th></tr></thead>
                <tbody>${rows.map(r => gradeImportRowHtml(r, st.subjectName, st.category)).join('')}</tbody>
            </table></div></div>`;
    });
    previewEl.innerHTML = '<div class="space-y-3">' + html + '</div>';
    gradeImportUpdateSummary();
}

function gradeImportUpdateSummary() {
    const st = window._gradeImportState;
    const summaryEl = document.getElementById('gi-summary');
    const saveBtn = document.getElementById('gi-save-btn');
    if (!st || !summaryEl || !saveBtn) return;
    const ready = st.rows.filter(r => r.studentId && r.score !== null).length;
    const noScore = st.rows.filter(r => r.score === null).length;
    const unpicked = st.rows.filter(r => !r.studentId && r.score !== null).length;
    const renames = st.rows.filter(r => r.studentId && r.rename).length;
    summaryEl.textContent = `${ready} nilai siap disimpan` + (unpicked ? `, ${unpicked} nama belum dipasangkan` : '') + (noScore ? `, ${noScore} tanpa nilai dilewati` : '') + (renames ? `, ${renames} nama siswa akan diperbarui sesuai file` : '') + '.';
    saveBtn.disabled = ready === 0;
    const renameAllBtn = document.getElementById('gi-rename-all-btn');
    if (renameAllBtn) {
        const hasRenameable = st.rows.some(r => {
            const student = r.students.find(s => String(s.id) === String(r.studentId));
            return student && gradeImportNormKey(r.nama) !== gradeImportNormKey(student.name);
        });
        renameAllBtn.classList.toggle('hidden', !hasRenameable);
    }
}

async function gradeImportSave() {
    const st = window._gradeImportState;
    if (!st) return;
    const subjectName = (document.getElementById('gi-subject').value || '').trim();
    const category = (document.getElementById('gi-category').value || '').trim();
    if (!subjectName) { showToast('Mata pelajaran tidak boleh kosong!', 'error'); return; }
    if (!category) { showToast('Nama kolom nilai tidak boleh kosong!', 'error'); return; }
    const ready = st.rows.filter(r => r.studentId && r.score !== null && r.classId);
    if (!ready.length) { showToast('Belum ada nilai yang siap disimpan.', 'warning'); return; }

    if (!appState.grades) appState.grades = JSON.parse(localStorage.getItem('madrasah_grades') || '[]');
    if (!appState.gradeCategories) appState.gradeCategories = JSON.parse(localStorage.getItem('madrasah_gradeCategories') || localStorage.getItem('madrasah_grade_categories') || '["Harian 1"]');
    if (!appState.gradeCategories.some(c => String(c).toLowerCase() === category.toLowerCase())) {
        appState.gradeCategories.push(category);
        safeSetLocalStorage('madrasah_gradeCategories', appState.gradeCategories);
        safeSetLocalStorage('madrasah_grade_categories', appState.gradeCategories);
        if (typeof saveState === 'function') saveState('gradeCategories');
        try {
            await fetch('/api/grade-categories', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ category, gradeCategories: appState.gradeCategories })
            });
        } catch (e) {}
    }
    if (!appState.customGradeColumns) appState.customGradeColumns = {};

    const payloadItems = [];
    ready.forEach(r => {
        const student = r.students.find(s => String(s.id) === String(r.studentId));
        if (!student) return;
        const activeKey = String(r.classId) + '_' + String(subjectName);
        if (!appState.customGradeColumns[activeKey]) appState.customGradeColumns[activeKey] = [];
        if (!appState.customGradeColumns[activeKey].some(c => String(c).toLowerCase() === category.toLowerCase())) {
            appState.customGradeColumns[activeKey].push(category);
        }
        const existingIdx = appState.grades.findIndex(g =>
            String(g.classId) === String(r.classId) &&
            (String(g.studentId) === String(student.id) || (student.nis && String(g.studentId) === String(student.nis))) &&
            String(g.subjectName || '').trim().toLowerCase() === subjectName.toLowerCase() &&
            String(g.category || '').trim().toLowerCase() === category.toLowerCase());
        const gradeObj = {
            id: existingIdx >= 0 ? appState.grades[existingIdx].id : ('GRD_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6)),
            classId: String(r.classId),
            studentId: String(student.id),
            studentName: r.rename ? gradeImportCleanFileName(r.nama) : student.name,
            className: r.className,
            subjectName,
            category,
            score: r.score
        };
        if (existingIdx >= 0) appState.grades[existingIdx] = gradeObj;
        else appState.grades.push(gradeObj);
        payloadItems.push(gradeObj);
    });
    safeSetLocalStorage('madrasah_customGradeColumns', appState.customGradeColumns);
    if (typeof saveState === 'function') saveState('customGradeColumns');
    safeSetLocalStorage('madrasah_grades', appState.grades);
    if (typeof saveState === 'function') saveState('grades');

    let serverOk = false;
    try {
        const resp = await fetch('/api/grades', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payloadItems)
        });
        serverOk = resp.ok;
    } catch (e) {}

    // GRADE_IMPORT_RENAME_V1: perbarui nama siswa sesuai file (data nilai lebih
    // valid, penting untuk e-raport). PUT hanya {name}; field lain dipertahankan server.
    let renamedOk = 0, renamedFail = 0;
    const renameRows = ready.filter(r => r.rename);
    for (const r of renameRows) {
        const newName = gradeImportCleanFileName(r.nama);
        try {
            const resp = await fetch(`/api/students/${encodeURIComponent(r.studentId)}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: newName })
            });
            const data = await resp.json().catch(() => ({}));
            if (!resp.ok || !data.success) throw new Error(data.message || 'Gagal memperbarui nama.');
            const saved = data.student || { id: r.studentId, name: newName };
            const idx = (appState.students || []).findIndex(s => String(s.id) === String(r.studentId));
            if (idx >= 0) appState.students[idx] = { ...appState.students[idx], ...saved, name: newName };
            renamedOk++;
        } catch (e) { renamedFail++; }
    }
    if (renamedOk && typeof saveState === 'function') saveState('students');

    const skipped = st.rows.length - payloadItems.length;
    appState.activeGradeClassId = String(ready[0].classId);
    appState.activeGradeSubject = subjectName;
    safeSetLocalStorage('madrasah_activeGradeClassId', appState.activeGradeClassId);
    safeSetLocalStorage('madrasah_activeGradeSubject', subjectName);
    document.getElementById('modal-container').innerHTML = '';
    showToast(`Berhasil mengimpor ${payloadItems.length} nilai ke kolom "${category}" (${subjectName})${skipped ? `, ${skipped} baris dilewati` : ''}${renamedOk ? `, ${renamedOk} nama siswa diperbarui` : ''}${renamedFail ? `, ${renamedFail} nama gagal diperbarui (perlu akun admin/bos)` : ''}${serverOk ? '' : ' — tersimpan lokal, server belum terkonfirmasi'}.`, serverOk && !renamedFail ? 'success' : 'warning');
    renderGradesModule(document.getElementById('view-container'));
}

function openAddGradeColumnModal() {
    const modal = document.getElementById('modal-container');
    modal.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
            <div class="bg-white w-full max-w-sm rounded-3xl shadow-2xl p-6 space-y-4">
                <div class="flex justify-between items-center">
                    <h3 class="font-bold flex items-center space-x-2">
                        <i class="fa-solid fa-plus-circle text-emerald-600"></i>
                        <span>Tambah Kolom Nilai</span>
                    </h3>
                    <button type="button" onclick="closeModal()"><i class="fa-solid fa-xmark text-lg"></i></button>
                </div>
                <div>
                    <label class="block text-xs uppercase text-slate-500 mb-1">Judul / Kategori Kolom Nilai</label>
                    <input type="text" id="new-grade-col-name" placeholder="Contoh: Praktikum 1, Kuis Bab 2" class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl text-sm font-semibold"/>
                </div>
                <div class="flex justify-end space-x-2 pt-2">
                    <button type="button" onclick="closeModal()" class="px-4 py-2 bg-slate-100 rounded-xl text-xs font-semibold">Batal</button>
                    <button type="button" onclick="confirmAddGradeColumn()" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold shadow">Tambah</button>
                </div>
            </div>
        </div>
    `;
}

function confirmAddGradeColumn() {
    const nameInput = document.getElementById('new-grade-col-name');
    const colName = nameInput ? nameInput.value.trim() : '';
    if (!colName) {
        showToast('Judul kolom nilai tidak boleh kosong!', 'error');
        return;
    }

    const selectedClassId = appState.activeGradeClassId;
    const selectedSubject = appState.activeGradeSubject || 'ALL';
    const activeKey = String(selectedClassId) + '_' + String(selectedSubject);

    if (!appState.customGradeColumns) {
        appState.customGradeColumns = {};
    }

    const categories = window.getGradeCategoriesForClassAndSubject(selectedClassId, selectedSubject);
    if (categories.some(c => String(c).toLowerCase() === colName.toLowerCase())) {
        showToast('Nama kategori nilai sudah ada!', 'error');
        return;
    }

    // Preserve all existing on-screen typed inputs
    saveCurrentDOMGradesToState();

    if (!appState.customGradeColumns[activeKey]) {
        appState.customGradeColumns[activeKey] = [];
    }
    appState.customGradeColumns[activeKey].push(colName);
    safeSetLocalStorage('madrasah_customGradeColumns', appState.customGradeColumns);
    saveState('customGradeColumns');

    // Also update global gradeCategories for general fallback/compatibility
    if (!appState.gradeCategories) {
        appState.gradeCategories = [];
    }
    if (!appState.gradeCategories.includes(colName)) {
        appState.gradeCategories.push(colName);
        safeSetLocalStorage('madrasah_gradeCategories', appState.gradeCategories);
        saveState('gradeCategories');
    }

    fetch('/api/grade-categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category: colName, gradeCategories: appState.gradeCategories })
    }).catch(err => console.warn('Error saving category to server:', err));

    closeModal();
    showToast(`Kolom "${colName}" berhasil ditambahkan!`, 'success');
    renderGradesModule(document.getElementById('view-container'));
}

function renameGradeCategory(oldCategory) {
    if (!oldCategory) return;
    saveCurrentDOMGradesToState();

    const modal = document.getElementById('modal-container');
    if (!modal) return;

    modal.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 animate-fade-in">
            <div class="bg-white w-full max-w-md rounded-3xl shadow-2xl p-6 space-y-5">
                <div class="flex justify-between items-center border-b border-slate-100 pb-3">
                    <h3 class="font-bold text-slate-800 text-base flex items-center gap-2">
                        <i class="fa-solid fa-pen-to-square text-emerald-600"></i>
                        <span>Ubah Nama Judul Nilai</span>
                    </h3>
                    <button type="button" onclick="closeModal()" class="text-slate-400 hover:text-slate-600 p-1 rounded-lg">
                        <i class="fa-solid fa-xmark text-lg"></i>
                    </button>
                </div>

                <div class="space-y-3">
                    <label class="block text-xs uppercase font-semibold text-slate-500">Nama Judul Saat Ini: <span class="font-bold text-slate-800">${oldCategory}</span></label>
                    <div>
                        <span class="block text-xs font-semibold text-slate-600 mb-1">Nama Judul Baru</span>
                        <input type="text" id="input-rename-grade-cat" value="${oldCategory.replace(/"/g, '&quot;')}" class="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white" placeholder="Ketik nama judul baru...">
                    </div>
                </div>

                <div class="flex items-center justify-between pt-2">
                    <button type="button" onclick="confirmDeleteGradeCategory('${oldCategory.replace(/'/g, "\\'")}')" class="px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xl text-xs font-bold border border-rose-200 transition flex items-center gap-1.5 cursor-pointer">
                        <i class="fa-solid fa-trash-can"></i>
                        <span>Hapus Kolom</span>
                    </button>

                    <div class="flex items-center gap-2">
                        <button type="button" onclick="closeModal()" class="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold cursor-pointer">Batal</button>
                        <button type="button" onclick="confirmRenameGradeCategory('${oldCategory.replace(/'/g, "\\'")}')" class="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow transition cursor-pointer flex items-center gap-1.5">
                            <i class="fa-solid fa-floppy-disk"></i>
                            <span>Simpan Nama</span>
                        </button>
                    </div>
                </div>
            </div>
        </div>
    `;

    setTimeout(() => {
        const inp = document.getElementById('input-rename-grade-cat');
        if (inp) {
            inp.focus();
            inp.select();
        }
    }, 100);
}

function confirmRenameGradeCategory(oldCategory) {
    const input = document.getElementById('input-rename-grade-cat');
    const newCategory = input ? input.value.trim() : '';

    if (!newCategory) {
        showToast('Nama judul nilai tidak boleh kosong!', 'warning');
        return;
    }

    if (newCategory.toLowerCase() === oldCategory.toLowerCase()) {
        closeModal();
        return;
    }

    const oldLower = String(oldCategory).trim().toLowerCase();
    const selectedClassId = appState.activeGradeClassId;
    const selectedSubject = appState.activeGradeSubject || 'ALL';
    const activeKey = String(selectedClassId) + '_' + String(selectedSubject);

    // 1. Update in customGradeColumns
    if (!appState.customGradeColumns) {
        appState.customGradeColumns = {};
    }
    if (appState.customGradeColumns[activeKey]) {
        appState.customGradeColumns[activeKey] = appState.customGradeColumns[activeKey].map(c => {
            if (String(c).trim().toLowerCase() === oldLower) {
                return newCategory;
            }
            return c;
        });
    }

    // 2. Update global fallback
    if (!appState.gradeCategories || !Array.isArray(appState.gradeCategories)) {
        appState.gradeCategories = [];
    }

    let found = false;
    appState.gradeCategories = appState.gradeCategories.map(c => {
        if (String(c).trim().toLowerCase() === oldLower) {
            found = true;
            return newCategory;
        }
        return c;
    });

    if (!found) {
        appState.gradeCategories.push(newCategory);
    }

    appState.gradeCategories = Array.from(new Set(appState.gradeCategories));

    // 3. Update all matching grade items
    let updatedCount = 0;
    if (appState.grades && Array.isArray(appState.grades)) {
        appState.grades.forEach(g => {
            if (String(g.classId) === String(selectedClassId) && 
                (selectedSubject === 'ALL' || !g.subjectName || String(g.subjectName).trim().toLowerCase() === String(selectedSubject).trim().toLowerCase()) &&
                String(g.category || '').trim().toLowerCase() === oldLower) {
                g.category = newCategory;
                updatedCount++;
            }
        });
    }

    safeSetLocalStorage('madrasah_customGradeColumns', appState.customGradeColumns);
    safeSetLocalStorage('madrasah_gradeCategories', appState.gradeCategories);
    safeSetLocalStorage('madrasah_grade_categories', appState.gradeCategories);
    safeSetLocalStorage('madrasah_grades', appState.grades);
    
    if (typeof saveState === 'function') {
        saveState('customGradeColumns');
        saveState('gradeCategories');
        saveState('grades');
    }

    fetch('/api/grade-categories/rename', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ oldCategory: oldCategory, newCategory: newCategory })
    }).catch(err => console.warn('Error syncing updated category to server:', err));

    closeModal();
    showToast(`Judul nilai "${oldCategory}" berhasil diubah menjadi "${newCategory}"!`, 'success');
    renderGradesModule(document.getElementById('view-container'));
}

function confirmDeleteGradeCategory(categoryToDelete) {
    if (!categoryToDelete) return;

    const catName = typeof categoryToDelete === 'string' ? categoryToDelete : (categoryToDelete.name || categoryToDelete.title || String(categoryToDelete));
    const safeCatAttr = String(catName).replace(/'/g, "\\'").replace(/"/g, '&quot;');

    const modal = document.getElementById('modal-container');
    if (!modal) return;

    modal.classList.remove('hidden');
    modal.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 animate-fade-in">
            <div class="bg-white w-full max-w-md rounded-3xl shadow-2xl p-6 space-y-5 text-center">
                <div class="w-16 h-16 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto text-2xl shadow-inner">
                    <i class="fa-solid fa-trash-can"></i>
                </div>
                <div class="space-y-2">
                    <h3 class="text-lg font-bold text-slate-800">Hapus Kolom Nilai</h3>
                    <p class="text-sm text-slate-600">
                        Apakah Anda yakin ingin menghapus kolom nilai <strong class="text-slate-900">"${catName}"</strong>?
                    </p>
                    <p class="text-xs text-rose-600 bg-rose-50 p-2.5 rounded-xl border border-rose-200">
                        <i class="fa-solid fa-triangle-exclamation mr-1"></i>
                        Seluruh nilai murid pada kolom ini akan dihapus secara permanen.
                    </p>
                </div>
                <div class="flex items-center justify-center gap-3 pt-2">
                    <button type="button" onclick="closeModal()" class="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold cursor-pointer transition">
                        Batal
                    </button>
                    <button type="button" onclick="executeDeleteGradeCategory('${safeCatAttr}')" class="px-5 py-2.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold shadow transition cursor-pointer flex items-center gap-1.5">
                        <i class="fa-solid fa-trash-can"></i>
                        <span>Ya, Hapus Kolom</span>
                    </button>
                </div>
            </div>
        </div>
    `;
}

async function executeDeleteGradeCategory(categoryToDelete) {
    if (!categoryToDelete) return;

    // 1. Save currently edited DOM grades first so unrelated changes are not lost
    saveCurrentDOMGradesToState();

    const catName = typeof categoryToDelete === 'string' ? categoryToDelete : (categoryToDelete.name || categoryToDelete.title || String(categoryToDelete));
    const catLower = String(catName).trim().toLowerCase();

    const selectedClassId = appState.activeGradeClassId;
    const selectedSubject = appState.activeGradeSubject || 'ALL';
    const activeKey = String(selectedClassId) + '_' + String(selectedSubject);

    // 2. Remove from customGradeColumns
    if (!appState.customGradeColumns) {
        appState.customGradeColumns = {};
    }
    if (appState.customGradeColumns[activeKey]) {
        appState.customGradeColumns[activeKey] = appState.customGradeColumns[activeKey].filter(c => {
            return String(c).trim().toLowerCase() !== catLower;
        });
    }

    // 3. Remove category from gradeCategories array
    if (appState.gradeCategories && Array.isArray(appState.gradeCategories)) {
        appState.gradeCategories = appState.gradeCategories.filter(c => {
            const cStr = typeof c === 'string' ? c : (c.name || c.title || '');
            return cStr.trim().toLowerCase() !== catLower;
        });
    } else {
        appState.gradeCategories = [];
    }

    // 4. Purge grades ONLY for this specific class & subject and deleted category
    if (appState.grades && Array.isArray(appState.grades)) {
        appState.grades = appState.grades.filter(g => {
            const sMatch = String(g.classId) === String(selectedClassId);
            const subMatch = selectedSubject === 'ALL' || !g.subjectName || String(g.subjectName).trim().toLowerCase() === String(selectedSubject).trim().toLowerCase();
            const cMatch = String(g.category || '').trim().toLowerCase() === catLower;
            return !(sMatch && subMatch && cMatch);
        });
    }

    // 5. Save to local storage
    safeSetLocalStorage('madrasah_customGradeColumns', appState.customGradeColumns);
    safeSetLocalStorage('madrasah_gradeCategories', appState.gradeCategories);
    safeSetLocalStorage('madrasah_grade_categories', appState.gradeCategories);
    safeSetLocalStorage('madrasah_grades', appState.grades);

    // 6. Delete from server
    try {
        await fetch(`/api/grade-categories/${encodeURIComponent(catName)}`, {
            method: 'DELETE'
        });
    } catch (err) {
        console.warn('Error deleting category on server:', err);
    }

    // 7. Broadcast & sync state
    if (typeof saveState === 'function') {
        saveState('customGradeColumns');
        saveState('gradeCategories');
        saveState('grades');
    }

    closeModal();
    showToast(`Kolom nilai "${catName}" berhasil dihapus.`, 'info');
    renderGradesModule(document.getElementById('view-container'));
}

window.renameGradeCategory = renameGradeCategory;
window.confirmRenameGradeCategory = confirmRenameGradeCategory;
window.confirmDeleteGradeCategory = confirmDeleteGradeCategory;
window.executeDeleteGradeCategory = executeDeleteGradeCategory;

function printGradesMatrix() {
    saveCurrentDOMGradesToState();
    const classId = appState.activeGradeClassId;
    const rawSubjectName = appState.activeGradeSubject || 'ALL';
    const subjectName = (rawSubjectName && rawSubjectName !== 'ALL') ? rawSubjectName : 'Semua Mata Pelajaran';
    const cls = (appState.classes || []).find(c => String(c.id) === String(classId));
    const categories = window.getGradeCategoriesForClassAndSubject(classId, rawSubjectName);
    const classStudents = (appState.students || []).filter(s => String(s.classId || s.class_id) === String(classId));

    let htmlContent = `<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'><head><meta charset='utf-8'><title>Rekap Nilai</title><style>table { border-collapse: collapse; width: 100%; font-family: sans-serif; font-size: 12px; } th, td { border: 1px solid #cbd5e1; padding: 8px; text-align: center; } th { background-color: #f1f5f9; } td:nth-child(3) { text-align: left; }</style></head><body>`;
    htmlContent += `<h2>Laporan Rekap Nilai Siswa</h2>`;
    htmlContent += `<p><b>Kelas:</b> ${cls ? cls.name : '-'}<br><b>Mata Pelajaran:</b> ${subjectName}</p><br/>`;
    htmlContent += `<table><thead><tr><th>No</th><th>NIS</th><th>Nama Siswa</th>`;
    categories.forEach(cat => {
        htmlContent += `<th>${cat}</th>`;
    });
    htmlContent += `</tr></thead><tbody>`;

    classStudents.forEach((st, idx) => {
        htmlContent += `<tr><td>${idx + 1}</td><td>${st.nis || ''}</td><td>${st.name || ''}</td>`;
        categories.forEach(cat => {
            const g = (appState.grades || []).find(item => {
                const sMatch = String(item.studentId) === String(st.id) || String(item.studentId) === String(st.nis) || String(item.studentId).toLowerCase() === String(st.name || '').toLowerCase() || (item.studentName && String(item.studentName).toLowerCase() === String(st.name || '').toLowerCase());
                const cMatch = String(item.category || '').trim().toLowerCase() === String(cat || '').trim().toLowerCase();
                const subMatch = !rawSubjectName || rawSubjectName === 'ALL' || !item.subjectName || String(item.subjectName || '').trim().toLowerCase() === String(rawSubjectName || '').trim().toLowerCase();
                return sMatch && cMatch && subMatch;
            });
            htmlContent += `<td>${(g && g.score !== undefined && g.score !== null) ? g.score : '-'}</td>`;
        });
        htmlContent += `</tr>`;
    });

    htmlContent += `</tbody></table></body></html>`;

    const blob = new Blob(['\ufeff' + htmlContent], { type: 'application/msword' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Rekap_Nilai_${cls ? cls.name : 'Kelas'}_${subjectName}.doc`;
    a.click();
    showToast('Rekap nilai berhasil dicetak ke Word (.doc)!', 'success');
}

async function exportGradesMatrixExcel() {
    try { await window.ensureVendor('xlsx'); } catch (_) {}
    saveCurrentDOMGradesToState();
    const classId = appState.activeGradeClassId;
    const rawSubjectName = appState.activeGradeSubject || 'ALL';
    const subjectName = (rawSubjectName && rawSubjectName !== 'ALL') ? rawSubjectName : 'Semua Mata Pelajaran';
    const cls = (appState.classes || []).find(c => String(c.id) === String(classId));
    const categories = window.getGradeCategoriesForClassAndSubject(classId, rawSubjectName);
    const classStudents = (appState.students || []).filter(s => String(s.classId || s.class_id) === String(classId));

    if (!cls) {
        showToast('Pilih kelas terlebih dahulu.', 'warning');
        return;
    }

    const data = classStudents.map((st, idx) => {
        const row = {
            'No': idx + 1,
            'NIS': st.nis || '-',
            'Nama Murid': st.name,
            'Kelas': cls.name,
            'Mata Pelajaran': subjectName
        };
        categories.forEach(cat => {
            const g = (appState.grades || []).find(item => {
                const sMatch = String(item.studentId) === String(st.id) || String(item.studentId) === String(st.nis) || String(item.studentId).toLowerCase() === String(st.name || '').toLowerCase() || (item.studentName && String(item.studentName).toLowerCase() === String(st.name || '').toLowerCase());
                const cMatch = String(item.category || '').trim().toLowerCase() === String(cat || '').trim().toLowerCase();
                const subMatch = !rawSubjectName || rawSubjectName === 'ALL' || !item.subjectName || String(item.subjectName || '').trim().toLowerCase() === String(rawSubjectName || '').trim().toLowerCase();
                return sMatch && cMatch && subMatch;
            });
            row[cat] = (g && g.score !== undefined && g.score !== null) ? g.score : '-';
        });
        return row;
    });

    if (window.XLSX) {
        const worksheet = XLSX.utils.json_to_sheet(data);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, "Matriks Nilai");
        XLSX.writeFile(workbook, `Rekap_Nilai_${cls.name}_${subjectName}.xlsx`);
        showToast('Rekap nilai Excel (.xlsx) berhasil diunduh!', 'success');
    } else {
        let csvContent = "data:text/csv;charset=utf-8,No,NIS,Nama Murid,Kelas,Mata Pelajaran";
        categories.forEach(cat => { csvContent += `,"${cat}"`; });
        csvContent += "\n";
        data.forEach(r => {
            csvContent += `${r['No']},"${r['NIS']}","${r['Nama Murid']}","${r['Kelas']}","${r['Mata Pelajaran']}"`;
            categories.forEach(cat => { csvContent += `,"${r[cat]}"`; });
            csvContent += "\n";
        });
        const encodedUri = encodeURI(csvContent);
        const link = document.createElement("a");
        link.setAttribute("href", encodedUri);
        link.setAttribute("download", `Rekap_Nilai_${cls.name}_${subjectName}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        showToast('Rekap nilai CSV berhasil diunduh!', 'success');
    }
}

// Journal Module
function renderJournalModule(container) {
    const subjects = appState.subjects || [];
    const classes = appState.classes || [];
    const currentSub = appState.activeJournalSubjectId || '';
    const currentClass = appState.activeJournalClassId || '';
    const subObj = subjects.find(s => String(s.id) === String(currentSub));
    const classObj = classes.find(c => String(c.id) === String(currentClass));
    const filteredJournals = (currentSub && currentClass) ? (appState.journals || []).filter(j => String(j.subjectId) === String(currentSub) && String(j.classId) === String(currentClass)) : [];

    let contentHtml = '';

    if (!currentSub) {
        // Phase 1: Select Subject
        contentHtml = `
            <div class="max-w-xl mx-auto bg-white p-8 rounded-3xl shadow-sm border border-slate-100 space-y-5 text-center my-6">
                <div class="w-16 h-16 bg-emerald-50 text-emerald-600 rounded-2xl flex items-center justify-center mx-auto text-2xl">
                    <i class="fa-solid fa-book-open"></i>
                </div>
                <h3 class="font-bold text-slate-800 text-lg">Pilih Mata Pelajaran</h3>
                <p class="text-xs text-slate-500">Silakan pilih mata pelajaran untuk mulai memunculkan pilihan kartu jurnal kelas.</p>
                <div class="space-y-4 text-left pt-2">
                    <div>
                        <label class="block text-xs uppercase font-semibold text-slate-500 mb-1.5">Mata Pelajaran</label>
                        <select onchange="appState.activeJournalSubjectId = this.value; renderJournalModule(document.getElementById('view-container'))" class="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500">
                            <option value="">-- Pilih Mata Pelajaran --</option>
                            ${subjects.map(s => `<option value="${qbEscapeAttr(s.id)}">${qbEscapeHtml(s.name)} (${qbEscapeHtml(s.code || '')})</option>`).join('')}
                        </select>
                    </div>
                </div>
            </div>
        `;
    } else if (currentSub && !currentClass) {
        // Phase 2: Show Class Cards for Selected Subject
        contentHtml = `
            <div class="space-y-6">
                <!-- Selected Subject Bar -->
                <div class="bg-emerald-50 border border-emerald-100 p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
                    <div class="flex items-center space-x-3">
                        <div class="w-10 h-10 bg-emerald-100 text-emerald-700 rounded-xl flex items-center justify-center text-lg">
                            <i class="fa-solid fa-book-open-reader"></i>
                        </div>
                        <div>
                            <span class="text-[10px] font-extrabold text-emerald-800 uppercase tracking-wide">Mata Pelajaran Terpilih</span>
                            <h2 class="text-sm font-bold text-emerald-900">${qbEscapeHtml(subObj ? subObj.name : '')} (${qbEscapeHtml(subObj ? subObj.code : '')})</h2>
                        </div>
                    </div>
                    <button type="button" onclick="appState.activeJournalSubjectId = ''; renderJournalModule(document.getElementById('view-container'))" class="px-3.5 py-1.5 bg-white hover:bg-slate-50 text-slate-700 border border-emerald-200 font-bold rounded-xl text-xs transition cursor-pointer flex items-center space-x-1.5 shadow-sm">
                        <i class="fa-solid fa-arrow-left"></i><span>Ganti Mapel</span>
                    </button>
                </div>

                <div class="space-y-3">
                    <h3 class="font-bold text-slate-700 text-sm flex items-center space-x-2">
                        <i class="fa-solid fa-chalkboard-user text-emerald-600"></i>
                        <span>Pilih Kartu Kelas untuk Mengelola Jurnal</span>
                    </h3>
                    
                    <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                        ${classes.map(c => {
                            const count = (appState.journals || []).filter(j => String(j.subjectId) === String(currentSub) && String(j.classId) === String(c.id)).length;
                            return `
                                <div class="bg-white p-5 rounded-2xl border border-slate-100 hover:border-emerald-200 shadow-sm flex flex-col justify-between space-y-4 hover:shadow transition duration-200">
                                    <div class="flex items-start justify-between">
                                        <div class="space-y-1">
                                            <div class="text-slate-800 font-extrabold text-sm uppercase">${qbEscapeHtml(c.name)}</div>
                                            <div class="text-[10px] text-slate-400 font-medium">Angkatan: ${qbEscapeHtml(c.generation || '-')}</div>
                                        </div>
                                        <div class="px-2 py-1 rounded-lg bg-emerald-50 border border-emerald-100 text-[10px] font-extrabold text-emerald-700 whitespace-nowrap">
                                            ${count} Jurnal
                                        </div>
                                    </div>
                                    <button type="button" onclick="appState.activeJournalClassId = ${qbInlineArg(c.id)}; renderJournalModule(document.getElementById('view-container'))" class="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs transition cursor-pointer flex items-center justify-center space-x-1.5 shadow-sm">
                                        <i class="fa-solid fa-sliders"></i><span>Kelola & Generate Jurnal</span>
                                    </button>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>
            </div>
        `;
    } else {
        // Phase 3: Manage journals for selected Subject + Class
        contentHtml = `
            <div class="space-y-6">
                <!-- Header Breadcrumb Info -->
                <div class="bg-emerald-50 border border-emerald-100 p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
                    <div class="flex items-center space-x-3">
                        <div class="w-10 h-10 bg-emerald-100 text-emerald-700 rounded-xl flex items-center justify-center text-lg">
                            <i class="fa-solid fa-list-check"></i>
                        </div>
                        <div>
                            <span class="text-[10px] font-extrabold text-emerald-800 uppercase tracking-wide">Jurnal Mengajar Kelas</span>
                            <h2 class="text-sm font-bold text-emerald-900">${qbEscapeHtml(subObj ? subObj.name : '')} - Kelas ${qbEscapeHtml(classObj ? classObj.name : '')}</h2>
                        </div>
                    </div>
                    <div class="flex items-center gap-2 flex-wrap">
                        <button type="button" onclick="appState.activeJournalClassId = ''; renderJournalModule(document.getElementById('view-container'))" class="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-emerald-200 font-bold rounded-xl text-xs transition cursor-pointer flex items-center space-x-1.5 shadow-sm">
                            <i class="fa-solid fa-arrow-left"></i><span>Kembali Pilih Kelas</span>
                        </button>
                        <button type="button" onclick="downloadJournalAsWord()" class="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-bold rounded-xl text-xs transition cursor-pointer flex items-center space-x-1.5 shadow-sm">
                            <i class="fa-solid fa-file-word text-emerald-600"></i><span>Download Word</span>
                        </button>
                        <button type="button" onclick="openJournalModal()" class="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs shadow transition cursor-pointer flex items-center space-x-1.5">
                            <i class="fa-solid fa-plus"></i><span>Tambah Jurnal</span>
                        </button>
                    </div>
                </div>

                <div class="space-y-4">
                    ${filteredJournals.length === 0 ? `
                        <div class="bg-white p-12 rounded-3xl text-center text-slate-400 text-sm border shadow-sm">
                            Belum ada jurnal mengajar untuk mata pelajaran dan kelas ini.<br>
                            Silakan klik <b>Tambah Jurnal</b> di atas untuk mencatat atau men-generate jurnal pertama Anda.
                        </div>
                    ` : filteredJournals.map(j => `
                        <div class="bg-white p-6 rounded-3xl shadow-sm border border-slate-100 hover:border-emerald-100 transition duration-150 space-y-3 relative group">
                            <div class="flex justify-between items-center">
                                <span class="text-xs font-bold text-emerald-700"><i class="fa-solid fa-calendar-days mr-1.5"></i>${qbEscapeHtml(j.date)}</span>
                                <div class="flex items-center gap-2">
                                    <span class="px-3 py-1 bg-emerald-50 text-emerald-700 rounded-xl text-[10px] font-bold border border-emerald-100">Ketercapaian: ${qbEscapeHtml(j.achievement)}</span>
                                    <button type="button" onclick="openEditJournalModal(${qbInlineArg(j.id)})" class="p-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl text-xs transition cursor-pointer" title="Edit Jurnal"><i class="fa-solid fa-pen-to-square"></i></button>
                                    <button type="button" onclick="deleteJournal(${qbInlineArg(j.id)})" class="p-2 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-xl text-xs transition cursor-pointer" title="Hapus Jurnal"><i class="fa-solid fa-trash"></i></button>
                                </div>
                            </div>
                            <h3 class="font-bold text-slate-800 text-base">Materi: ${qbEscapeHtml(j.material)}</h3>
                            <p class="text-xs text-slate-600 whitespace-pre-line leading-relaxed">${qbEscapeHtml(j.enrichment || '-')}</p>
                            ${j.notes ? `<p class="text-[11px] text-slate-400 italic mt-2">Catatan: ${qbEscapeHtml(j.notes)}</p>` : ''}
                        </div>
                    `).join('')}
                </div>
            </div>
        `;
    }

    container.innerHTML = `
        <div class="space-y-6 pb-8">
            <div class="bg-white p-6 rounded-3xl shadow-sm border border-slate-100 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                    <h1 class="text-xl sm:text-2xl font-bold text-slate-800">Jurnal Mengajar Guru</h1>
                    <p class="text-xs text-slate-400 mt-1">Kelola dan generate laporan jurnal kegiatan belajar mengajar secara digital</p>
                </div>
            </div>

            ${contentHtml}
        </div>
    `;
}

window.onJournalSubjectChange = function(val) {};
window.onJournalClassChange = function(val) {};
window.submitJournalSelection = function() {};

function openJournalModal() {
    const modal = document.getElementById('modal-container');
    const todayStr = new Date().toISOString().split('T')[0];
    modal.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
            <div id="modal-content-box" class="bg-white w-full max-w-lg rounded-3xl shadow-2xl p-6 space-y-4">
                <div class="flex justify-between items-center"><h3 class="font-bold text-slate-800">Tambah Jurnal Mengajar</h3><button type="button" onclick="closeModal()"><i class="fa-solid fa-xmark text-lg text-slate-400 hover:text-slate-600"></i></button></div>
                <form onsubmit="saveJournal(event)" class="space-y-3 text-xs sm:text-sm">
                    <div>
                        <label class="block text-xs uppercase text-slate-500 mb-1 font-semibold">Tanggal Kegiatan Jurnal</label>
                        <input type="date" id="j-date" value="${todayStr}" required class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl text-slate-800 font-medium">
                    </div>
                    <div><label class="block text-xs uppercase text-slate-500 mb-1 font-semibold">Materi / Topik</label><input type="text" id="j-mat" required placeholder="Contoh: Ketentuan Zakat Fitrah dan Maal" class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl"></div>
                    <div>
                        <div class="flex justify-between items-center mb-1">
                            <label class="block text-xs uppercase text-slate-500 font-semibold">Pengayaan / Uraian Kegiatan</label>
                            <div class="flex items-center space-x-1.5">
                                <button type="button" onclick="generateEnrichmentNonAI(event)" class="text-xs px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold rounded-lg border border-emerald-200 flex items-center space-x-1 cursor-pointer transition">
                                    <i class="fa-solid fa-calculator text-[10px]"></i><span>Isi Non-AI</span>
                                </button>
                                <button type="button" onclick="generateEnrichmentAI(event)" class="text-xs px-2.5 py-1 bg-purple-50 hover:bg-purple-100 text-purple-700 font-bold rounded-lg border border-purple-200 flex items-center space-x-1 cursor-pointer transition">
                                    <i class="fa-solid fa-wand-magic-sparkles text-[10px]"></i><span>Generate AI</span>
                                </button>
                            </div>
                        </div>
                        <textarea id="j-enrichment" rows="4" required placeholder="Uraian kegiatan pengayaan, pendalaman materi, dan tindak lanjut siswa..." class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl"></textarea>
                    </div>
                    <div class="grid grid-cols-2 gap-3">
                        <div><label class="block text-xs uppercase text-slate-500 mb-1 font-semibold">Ketercapaian</label><input type="text" id="j-ach" value="95%" required class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl"></div>
                        <div><label class="block text-xs uppercase text-slate-500 mb-1 font-semibold">Catatan Guru</label><input type="text" id="j-not" value="Siswa antusias dan aktif berdiskusi." required class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl"></div>
                    </div>
                    <div class="flex justify-end space-x-2 pt-2"><button type="button" onclick="closeModal()" class="px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer transition">Batal</button><button type="submit" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-semibold cursor-pointer shadow transition">Simpan Jurnal</button></div>
                </form>
            </div>
        </div>
    `;
}

function openEditJournalModal(id) {
    const journal = (appState.journals || []).find(j => String(j.id) === String(id));
    if (!journal) {
        showToast('Jurnal tidak ditemukan', 'error');
        return;
    }
    const todayStr = new Date().toISOString().split('T')[0];
    const currentDate = journal.date || todayStr;
    const modal = document.getElementById('modal-container');
    modal.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
            <div id="modal-content-box" class="bg-white w-full max-w-lg rounded-3xl shadow-2xl p-6 space-y-4">
                <div class="flex justify-between items-center"><h3 class="font-bold text-slate-800">Edit Jurnal Mengajar</h3><button type="button" onclick="closeModal()"><i class="fa-solid fa-xmark text-lg text-slate-400 hover:text-slate-600"></i></button></div>
                <form onsubmit="saveEditedJournal(event, ${qbInlineArg(journal.id)})" class="space-y-3 text-xs sm:text-sm">
                    <div>
                        <label class="block text-xs uppercase text-slate-500 mb-1 font-semibold">Tanggal Kegiatan Jurnal</label>
                        <input type="date" id="j-date" value="${qbEscapeAttr(currentDate)}" required class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl text-slate-800 font-medium">
                    </div>
                    <div><label class="block text-xs uppercase text-slate-500 mb-1 font-semibold">Materi / Topik</label><input type="text" id="j-mat" value="${qbEscapeAttr(journal.material || '')}" required class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl"></div>
                    <div>
                        <div class="flex justify-between items-center mb-1">
                            <label class="block text-xs uppercase text-slate-500 font-semibold">Pengayaan / Uraian Kegiatan</label>
                            <div class="flex items-center space-x-1.5">
                                <button type="button" onclick="generateEnrichmentNonAI(event)" class="text-xs px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold rounded-lg border border-emerald-200 flex items-center space-x-1 cursor-pointer transition">
                                    <i class="fa-solid fa-calculator text-[10px]"></i><span>Isi Non-AI</span>
                                </button>
                                <button type="button" onclick="generateEnrichmentAI(event)" class="text-xs px-2.5 py-1 bg-purple-50 hover:bg-purple-100 text-purple-700 font-bold rounded-lg border border-purple-200 flex items-center space-x-1 cursor-pointer transition">
                                    <i class="fa-solid fa-wand-magic-sparkles text-[10px]"></i><span>Generate AI</span>
                                </button>
                            </div>
                        </div>
                        <textarea id="j-enrichment" rows="4" required class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl">${qbEscapeHtml(journal.enrichment || '')}</textarea>
                    </div>
                    <div class="grid grid-cols-2 gap-3">
                        <div><label class="block text-xs uppercase text-slate-500 mb-1 font-semibold">Ketercapaian</label><input type="text" id="j-ach" value="${qbEscapeAttr(journal.achievement || '95%')}" required class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl"></div>
                        <div><label class="block text-xs uppercase text-slate-500 mb-1 font-semibold">Catatan Guru</label><input type="text" id="j-not" value="${qbEscapeAttr(journal.notes || '')}" required class="w-full px-4 py-2.5 bg-slate-50 border rounded-2xl"></div>
                    </div>
                    <div class="flex justify-end space-x-2 pt-2"><button type="button" onclick="closeModal()" class="px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer transition">Batal</button><button type="submit" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-semibold cursor-pointer shadow transition">Perbarui Jurnal</button></div>
                </form>
            </div>
        </div>
    `;
}

function generateEnrichmentNonAI(e) {
    if (e) e.preventDefault();
    const matInput = document.getElementById('j-mat');
    const topic = matInput ? matInput.value.trim() : '';
    if (!topic) {
        showToast('Mohon isi Materi / Topik terlebih dahulu!', 'error');
        if (matInput) matInput.focus();
        return;
    }

    const enrichmentTextarea = document.getElementById('j-enrichment');
    const standardText = `Kegiatan pembelajaran materi "${topic}" terlaksana secara interaktif dan kondusif. Peserta didik melakukan telaah literasi, diskusi kelompok kooperatif, dan mempresentasikan hasil pemahaman di depan kelas. Guru memberikan pendalaman konsep melalui studi kasus kontekstual, meluruskan miskonsepsi, serta memfasilitasi pengayaan bagi siswa yang telah tuntas capaian belajar.`;
    
    if (enrichmentTextarea) {
        enrichmentTextarea.value = standardText;
    }
    showToast('Berhasil mengisi uraian pengayaan Non-AI (Template Standar)!', 'success');
}

function saveEditedJournal(e, id) {
    e.preventDefault();
    if (!appState.journals) appState.journals = [];
    const idx = appState.journals.findIndex(j => String(j.id) === String(id));
    if (idx !== -1) {
        const selectedDate = document.getElementById('j-date')?.value || appState.journals[idx].date || new Date().toISOString().split('T')[0];
        appState.journals[idx].date = selectedDate;
        appState.journals[idx].material = document.getElementById('j-mat').value;
        appState.journals[idx].enrichment = document.getElementById('j-enrichment').value;
        appState.journals[idx].achievement = document.getElementById('j-ach').value;
        appState.journals[idx].notes = document.getElementById('j-not').value;
        saveState('journals');
        closeModal();
        showToast('Jurnal berhasil diperbarui!', 'success');
        renderJournalModule(document.getElementById('view-container'));
    }
}

function deleteJournal(id) {
    showConfirmModal('Apakah Anda yakin ingin menghapus jurnal ini?', async () => {
        appState.journals = (appState.journals || []).filter(j => String(j.id) !== String(id));
        saveState('journals');
        try {
            const response = await fetch(`/api/journals/${encodeURIComponent(id)}`, { method: 'DELETE' });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
        } catch (err) {
            console.warn('Gagal menghapus jurnal di server:', err);
        }
        showToast('Jurnal berhasil dihapus!', 'success');
        renderJournalModule(document.getElementById('view-container'));
    });
}

// ANTI-DOUBLE-GENERATE GUARD (sama dgn modulAjarModule)
window.__genGuardActive = window.__genGuardActive || {};
window.genGuardCheck = window.genGuardCheck || function (key, ttlMs) {
    if (window.__genGuardActive[key]) {
        showToast('Sedang diproses! Tunggu proses sebelumnya selesai — jangan klik berulang, token bisa terbuang.', 'error');
        return false;
    }
    window.__genGuardActive[key] = true;
    setTimeout(() => { delete window.__genGuardActive[key]; }, ttlMs || 10 * 60 * 1000);
    return true;
};
window.genGuardRelease = window.genGuardRelease || function (key) { delete window.__genGuardActive[key]; };

async function generateEnrichmentAI(e) {
    if (!window.genGuardCheck('enrichment', 8 * 60 * 1000)) { if (e) e.preventDefault(); return; }
    const matInput = document.getElementById('j-mat');
    const topic = matInput ? matInput.value.trim() : '';
    if (!topic) {
        showToast('Mohon isi Materi / Topik terlebih dahulu untuk generate AI!', 'error');
        if (matInput) matInput.focus();
        return;
    }

    const enrichmentTextarea = document.getElementById('j-enrichment');
    const btn = e ? e.target.closest('button') : null;
    const originalHTML = btn ? btn.innerHTML : '';
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin mr-1"></i> Generating...`;
    }

    try {
        const response = await fetch('/api/gemini/generate-enrichment', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ topic })
        });
        const data = await response.json();
        if (data.success && data.text) {
            if (enrichmentTextarea) {
                enrichmentTextarea.value = data.text.trim();
            }
            showToast('Berhasil generate uraian pengayaan via AI!', 'success');
        } else {
            showToast(data.message || 'Gagal generate AI.', 'error');
        }
    } catch (err) {
        console.error(err);
        showToast('Terjadi kesalahan saat menghubungi server AI.', 'error');
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = originalHTML;
        }
    }
}

function saveJournal(e) {
    e.preventDefault();
    const selectedDate = document.getElementById('j-date')?.value || new Date().toISOString().split('T')[0];
    appState.journals.push({
        id: 'J' + Date.now(),
        subjectId: appState.activeJournalSubjectId || (appState.subjects[0]?.id || ''),
        classId: appState.activeJournalClassId || '',
        date: selectedDate,
        material: document.getElementById('j-mat').value,
        enrichment: document.getElementById('j-enrichment').value,
        achievement: document.getElementById('j-ach').value,
        notes: document.getElementById('j-not').value
    });
    saveState('journals');
    closeModal();
    showToast('Jurnal berhasil disimpan!');
    renderJournalModule(document.getElementById('view-container'));
}

function downloadJournalAsWord() {
    const currentSub = appState.activeJournalSubjectId || (appState.subjects[0]?.id || '');
    const currentClass = appState.activeJournalClassId || '';
    const subObj = (appState.subjects || []).find(s => String(s.id) === String(currentSub));
    const classObj = (appState.classes || []).find(c => String(c.id) === String(currentClass));
    if (!subObj) {
        showToast('Mata pelajaran tidak ditemukan.', 'error');
        return;
    }
    const filteredJournals = (appState.journals || []).filter(j => String(j.subjectId) === String(currentSub) && String(j.classId) === String(currentClass));
    if (filteredJournals.length === 0) {
        showToast('Tidak ada data jurnal untuk diunduh.', 'error');
        return;
    }

    const schoolName = appState.settings?.schoolName || 'Madrasah Aliyah';
    const teacherName = appState.currentUser?.name || '-';

    let tableRows = '';
    filteredJournals.forEach((j, index) => {
        tableRows += `
            <tr>
                <td style="border: 1px solid #000000; padding: 8px; text-align: center;">${index + 1}</td>
                <td style="border: 1px solid #000000; padding: 8px; text-align: center; white-space: nowrap;">${j.date}</td>
                <td style="border: 1px solid #000000; padding: 8px;">${j.material}</td>
                <td style="border: 1px solid #000000; padding: 8px;">${j.enrichment ? j.enrichment.replace(/\\n/g, '<br>').replace(/\n/g, '<br>') : '-'}</td>
                <td style="border: 1px solid #000000; padding: 8px; text-align: center;">${j.achievement}</td>
                <td style="border: 1px solid #000000; padding: 8px;">${j.notes || '-'}</td>
            </tr>
        `;
    });

    const htmlContent = `
        <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
        <head>
            <meta charset="utf-8">
            <title>Jurnal Mengajar - ${subObj.name} - Kelas ${classObj ? classObj.name : ''}</title>
            <style>
                body { font-family: 'Arial', sans-serif; line-height: 1.5; color: #000000; }
                h1 { text-align: center; font-size: 20px; font-weight: bold; margin-bottom: 5px; }
                .subtitle { text-align: center; font-size: 14px; margin-bottom: 25px; font-weight: bold; }
                .meta-table { width: 100%; margin-bottom: 20px; border-collapse: collapse; }
                .meta-table td { font-size: 12px; padding: 4px 0; border: none; }
                .journal-table { width: 100%; border-collapse: collapse; margin-top: 15px; }
                .journal-table th { background-color: #f2f2f2; border: 1px solid #000000; padding: 10px 8px; font-size: 12px; font-weight: bold; text-align: center; }
                .journal-table td { font-size: 11px; }
            </style>
        </head>
        <body>
            <h1>JURNAL MENGAJAR GURU</h1>
            <div class="subtitle">${schoolName.toUpperCase()}</div>

            <table class="meta-table">
                <tr>
                    <td style="width: 15%; font-weight: bold;">Mata Pelajaran</td>
                    <td style="width: 2%;">:</td>
                    <td style="width: 48%;">${subObj.name} (${subObj.code})</td>
                    <td style="width: 15%; font-weight: bold;">Guru Pengampu</td>
                    <td style="width: 2%;">:</td>
                    <td style="width: 18%;">${teacherName}</td>
                </tr>
                <tr>
                    <td style="font-weight: bold;">Kelas</td>
                    <td>:</td>
                    <td>${classObj ? classObj.name : '-'}</td>
                    <td style="font-weight: bold;">Tanggal Unduh</td>
                    <td>:</td>
                    <td>${new Date().toISOString().split('T')[0]}</td>
                </tr>
                <tr>
                    <td style="font-weight: bold;">Jumlah Jurnal</td>
                    <td>:</td>
                    <td>${filteredJournals.length} Jurnal</td>
                    <td></td>
                    <td></td>
                    <td></td>
                </tr>
            </table>

            <table class="journal-table">
                <thead>
                    <tr>
                        <th style="width: 5%; border: 1px solid #000000;">No</th>
                        <th style="width: 15%; border: 1px solid #000000;">Tanggal</th>
                        <th style="width: 25%; border: 1px solid #000000;">Materi / Topik Pembelajaran</th>
                        <th style="width: 35%; border: 1px solid #000000;">Pengayaan / Uraian Kegiatan</th>
                        <th style="width: 10%; border: 1px solid #000000;">Ketercapaian</th>
                        <th style="width: 10%; border: 1px solid #000000;">Catatan</th>
                    </tr>
                </thead>
                <tbody>
                    ${tableRows}
                </tbody>
            </table>
        </body>
        </html>
    `;

    const blob = new Blob(['\\ufeff' + htmlContent], {
        type: 'application/msword'
    });

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Jurnal_Mengajar_${subObj.name.replace(/[^a-zA-Z0-9]/g, '_')}_Kelas_${classObj ? classObj.name.replace(/[^a-zA-Z0-9]/g, '_') : ''}.doc`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

// Manual Single Question Addition & Editing
// Q_MODAL_SCROLL_V1: wrapper modal soal JANGAN pakai `items-center` — panel
// form soal lebih tinggi dari viewport laptop, dan flex centering mendorong
// bagian atas panel ke luar viewport sehingga tidak bisa di-scroll (jebakan
// flexbox yang sama dengan TOPUP_MODAL_SCROLL_V1). Tanpa items-center +
// panel `my-auto`: panel pendek tetap di tengah, panel tinggi bisa
// di-scroll penuh dari judul sampai tombol Simpan. Dipakai tambah soal dan
// edit soal (openEditSingleQuestionModal memanggil fungsi ini).
function openAddSingleQuestionModal(code) {
    const modal = document.getElementById('modal-container');
    modal.innerHTML = `
        <div class="fixed inset-0 z-50 flex justify-center bg-slate-900/50 backdrop-blur-sm p-4 overflow-y-auto">
            <div class="bg-white w-full max-w-xl rounded-3xl shadow-2xl p-6 space-y-4 my-auto">
                <div class="flex justify-between items-center pb-2 border-b">
                    <h3 class="font-bold text-slate-800 text-base flex items-center space-x-2">
                        <i class="fa-solid fa-plus-circle text-blue-600"></i>
                        <span>Tambah Soal Manual (${code})</span>
                    </h3>
                    <button type="button" onclick="closeModal()"><i class="fa-solid fa-xmark text-lg text-slate-400 hover:text-slate-600"></i></button>
                </div>
                <form onsubmit="saveSingleQuestion(event, '${code}')" class="space-y-4">
                    <div>
                        <label class="block text-xs font-bold text-slate-700 uppercase mb-1">Jenis Soal</label>
                        <select id="single-q-type" onchange="toggleSingleQTypeOptions()" class="w-full p-2.5 bg-slate-50 border rounded-2xl text-xs font-semibold focus:ring-2 focus:ring-blue-500">
                            <option value="mc">Pilihan Ganda (PG)</option>
                            <option value="essay">Uraian / Essay</option>
                        </select>
                    </div>

                    <div>
                        <label class="block text-xs font-bold text-slate-700 uppercase mb-1">Teks Soal (Dukungan Formula Math $ ... $)</label>
                        <textarea id="single-q-text" rows="3" required class="w-full p-3 bg-slate-50 border rounded-2xl text-xs focus:ring-2 focus:ring-blue-500" placeholder="Ketik butir soal di sini... Gunakan $2x + 5 = 15$ untuk rumus matematika."></textarea>
                    </div>

                    <div>
                        <label class="block text-xs font-bold text-slate-700 uppercase mb-1">Gambar Soal (Opsional)</label>
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input type="text" id="single-q-image-url" class="p-2.5 bg-slate-50 border rounded-2xl text-xs" placeholder="URL Gambar (http/https)..."/>
                            <input type="file" id="single-q-image-file" accept="image/*" onchange="handleSingleQImageUpload(event)" class="text-xs text-slate-500 file:mr-2 file:py-2 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"/>
                        </div>
                        <input type="hidden" id="single-q-image-base64" value=""/>
                        <div id="single-q-img-preview" class="hidden mt-2">
                            <img src="" id="single-q-preview-img" class="max-h-32 rounded-xl border object-contain"/>
                        </div>
                    </div>

                    <div id="single-q-options-container" class="space-y-2">
                        <label class="block text-xs font-bold text-slate-700 uppercase">Opsi Jawaban & Kunci</label>
                        <div class="grid grid-cols-1 gap-2">
                            ${['A', 'B', 'C', 'D', 'E'].map(l => `
                            <div class="flex items-start space-x-2">
                                <span class="w-6 font-bold text-xs text-slate-600 pt-2">${l}.</span>
                                <div class="flex-1 space-y-1">
                                    <input type="text" id="opt-${l}" class="w-full p-2 bg-slate-50 border rounded-xl text-xs" placeholder="Pilihan ${l} (kosongkan bila opsinya gambar)"/>
                                    <div class="flex items-center space-x-2">
                                        <label class="inline-flex items-center space-x-1 px-2 py-1 bg-slate-50 border rounded-lg text-[10px] font-semibold text-slate-500 cursor-pointer hover:bg-slate-100">
                                            <i class="fa-solid fa-image text-blue-500"></i><span>Gambar opsi ${l}</span>
                                            <input type="file" id="opt-${l}-img-file" accept="image/*" onchange="handleSingleQOptionImageUpload(event, '${l}')" class="hidden"/>
                                        </label>
                                        <input type="hidden" id="opt-${l}-img-base64" value=""/>
                                        <img id="opt-${l}-img-preview" class="hidden max-h-10 rounded-lg border object-contain" alt=""/>
                                    </div>
                                </div>
                            </div>`).join('')}
                        </div>
                    </div>

                    <div>
                        <label class="block text-xs font-bold text-slate-700 uppercase mb-1" id="single-q-ans-label">Kunci Jawaban</label>
                        <input type="text" id="single-q-answer" required class="w-full p-2.5 bg-slate-50 border rounded-2xl text-xs font-semibold focus:ring-2 focus:ring-blue-500" placeholder="Ketik kunci jawaban (Misal: A, B, C... atau teks esay)"/>
                    </div>

                    <div>
                        <label class="block text-xs font-bold text-slate-700 uppercase mb-1">Pembahasan / Penjelasan (Opsional)</label>
                        <textarea id="single-q-explanation" rows="2" class="w-full p-2.5 bg-slate-50 border rounded-2xl text-xs" placeholder="Penjelasan pembahasan soal..."></textarea>
                    </div>

                    <div class="flex justify-end space-x-2 pt-2 border-t">
                        <button type="button" onclick="closeModal()" class="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold">Batal</button>
                        <button type="submit" class="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl text-xs shadow">Simpan Soal</button>
                    </div>
                </form>
            </div>
        </div>
    `;
}

function toggleSingleQTypeOptions() {
    const type = document.getElementById('single-q-type').value;
    const optContainer = document.getElementById('single-q-options-container');
    const ansLabel = document.getElementById('single-q-ans-label');
    const ansInput = document.getElementById('single-q-answer');

    if (type === 'essay') {
        if (optContainer) optContainer.classList.add('hidden');
        if (ansLabel) ansLabel.innerText = 'Kunci Jawaban Essay';
        if (ansInput) ansInput.placeholder = 'Ketik uraian jawaban kunci essay...';
    } else {
        if (optContainer) optContainer.classList.remove('hidden');
        if (ansLabel) ansLabel.innerText = 'Kunci Jawaban (Opsi A/B/C/D/E atau Teks Opsi)';
        if (ansInput) ansInput.placeholder = 'Ketik A, B, C, D, atau E...';
    }
}

function handleSingleQImageUpload(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function(evt) {
        document.getElementById('single-q-image-base64').value = evt.target.result;
        const previewDiv = document.getElementById('single-q-img-preview');
        const previewImg = document.getElementById('single-q-preview-img');
        if (previewDiv && previewImg) {
            previewImg.src = evt.target.result;
            previewDiv.classList.remove('hidden');
        }
    };
    reader.readAsDataURL(file);
}

function handleSingleQOptionImageUpload(e, letter) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function(evt) {
        const hidden = document.getElementById('opt-' + letter + '-img-base64');
        const preview = document.getElementById('opt-' + letter + '-img-preview');
        if (hidden) hidden.value = evt.target.result;
        if (preview) {
            preview.src = evt.target.result;
            preview.classList.remove('hidden');
        }
    };
    reader.readAsDataURL(file);
}

function openEditSingleQuestionModal(qId) {
    const q = (appState.questionBank || []).find(item => String(item.id) === String(qId));
    if (!q) return;

    openAddSingleQuestionModal(q.code);

    setTimeout(() => {
        const typeEl = document.getElementById('single-q-type');
        const textEl = document.getElementById('single-q-text');
        const imgUrlEl = document.getElementById('single-q-image-url');
        const imgBase64El = document.getElementById('single-q-image-base64');
        const optA = document.getElementById('opt-A');
        const optB = document.getElementById('opt-B');
        const optC = document.getElementById('opt-C');
        const optD = document.getElementById('opt-D');
        const optE = document.getElementById('opt-E');
        const ansEl = document.getElementById('single-q-answer');
        const expEl = document.getElementById('single-q-explanation');

        if (typeEl) typeEl.value = q.type || 'mc';
        if (textEl) textEl.value = q.question || '';
        if (imgUrlEl) imgUrlEl.value = (q.imageUrl && !q.imageUrl.startsWith('data:')) ? q.imageUrl : '';
        if (imgBase64El) imgBase64El.value = q.imageUrl || q.image || '';

        if (q.imageUrl || q.image) {
            const previewDiv = document.getElementById('single-q-img-preview');
            const previewImg = document.getElementById('single-q-preview-img');
            if (previewDiv && previewImg) {
                previewImg.src = q.imageUrl || q.image;
                previewDiv.classList.remove('hidden');
            }
        }

        if (q.options && q.options.length > 0) {
            if (optA) optA.value = q.options[0] || '';
            if (optB) optB.value = q.options[1] || '';
            if (optC) optC.value = q.options[2] || '';
            if (optD) optD.value = q.options[3] || '';
            if (optE) optE.value = q.options[4] || '';
        }

        // Gambar per opsi (bila ada) — isi field tersembunyi + pratinjau.
        ['A', 'B', 'C', 'D', 'E'].forEach((l, i) => {
            const imgVal = (q.optionImages || [])[i] || '';
            if (!imgVal) return;
            const hidden = document.getElementById('opt-' + l + '-img-base64');
            const preview = document.getElementById('opt-' + l + '-img-preview');
            if (hidden) hidden.value = imgVal;
            if (preview) {
                preview.src = imgVal;
                preview.classList.remove('hidden');
            }
        });

        if (ansEl) ansEl.value = q.answer || '';
        if (expEl) expEl.value = q.explanation || '';

        toggleSingleQTypeOptions();

        // Update form submission to edit mode
        const form = document.querySelector('#modal-container form');
        if (form) {
            form.onsubmit = function(e) { saveSingleQuestion(e, q.code, q.id); };
        }
    }, 50);
}

function saveSingleQuestion(e, code, editQId = null) {
    e.preventDefault();
    const type = document.getElementById('single-q-type').value;
    const questionText = document.getElementById('single-q-text').value.trim();
    const imgUrl = document.getElementById('single-q-image-url').value.trim();
    const imgBase64 = document.getElementById('single-q-image-base64').value;
    const finalImage = imgBase64 || imgUrl || '';

    const optA = document.getElementById('opt-A').value.trim();
    const optB = document.getElementById('opt-B').value.trim();
    const optC = document.getElementById('opt-C').value.trim();
    const optD = document.getElementById('opt-D').value.trim();
    const optE = document.getElementById('opt-E').value.trim();
    const optImgs = ['A', 'B', 'C', 'D', 'E'].map(l => (document.getElementById('opt-' + l + '-img-base64')?.value || '').trim());

    let options = [];
    let optionImages = [];
    if (type === 'mc') {
        // Opsi teks dan gambar disaring BERPASANGAN supaya gambar tidak
        // bergeser ke huruf lain; opsi tanpa teks tapi bergambar diberi
        // label "Gambar X" supaya kunci jawaban tetap jalan.
        const pairs = [optA, optB, optC, optD, optE].map((o, i) => ({
            text: o || (optImgs[i] ? 'Gambar ' + 'ABCDE'[i] : ''),
            img: optImgs[i] || ''
        })).filter(p => p.text !== '' || p.img !== '');
        options = pairs.map(p => p.text);
        optionImages = pairs.map(p => p.img);
        if (options.length === 0) { options = ['A', 'B', 'C', 'D', 'E']; optionImages = ['', '', '', '', '']; }
    }

    let answerKey = (document.getElementById('single-q-answer')?.value || '').trim();
    // Normalize A/B/C/D/E to option text if matching option index
    if (type === 'mc') {
        const keyUpper = answerKey.toUpperCase();
        if (['A', 'B', 'C', 'D', 'E'].includes(keyUpper)) {
            const idx = keyUpper.charCodeAt(0) - 65;
            if (options[idx]) answerKey = options[idx];
        }
    }

    const explanation = (document.getElementById('single-q-explanation')?.value || '').trim();
    const group = (appState.questionBankGroups || []).find(bg => String(bg.code) === String(code));

    if (editQId) {
        if (!Array.isArray(appState.questionBank)) appState.questionBank = [];
        const idx = appState.questionBank.findIndex(item => String(item.id) === String(editQId));
        if (idx !== -1) {
            appState.questionBank[idx] = {
                ...appState.questionBank[idx],
                type,
                question: questionText,
                imageUrl: finalImage,
                options,
                optionImages,
                answer: answerKey,
                explanation
            };
            showToast('Soal berhasil diperbarui!', 'success');
        }
    } else {
        const newId = 'Q_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
        appState.questionBank.push({
            id: newId,
            code,
            subjectId: group ? group.subjectId : (appState.subjects[0]?.id || ''),
            classId: group ? group.classId : (appState.classes[0]?.id || ''),
            type,
            question: questionText,
            imageUrl: finalImage,
            options,
            optionImages,
            answer: answerKey,
            explanation
        });
        showToast('Soal berhasil ditambahkan!', 'success');
    }

    saveState('questionBank');
    closeModal();
    renderQuestionBankModule(document.getElementById('view-container'));
}

// ==========================================
// Extraordinary CBT Template Question Converter
// ==========================================
let currentConvertedData = null;

const RAW_LATEX_COMMAND_PATTERN = /\\(?:frac|dfrac|tfrac|sqrt|int|iint|iiint|oint|sum|prod|lim|log|ln|sin|cos|tan|cot|sec|csc|alpha|beta|gamma|delta|theta|lambda|mu|pi|rho|sigma|phi|omega|infty|pm|mp|times|div|cdot|le|ge|neq|ne|approx|equiv|angle|vec|overline|underline|bar|hat|binom|left|right)\b/i;

function isPredominantlyLatexMath(value) {
    if (!value || !RAW_LATEX_COMMAND_PATTERN.test(String(value))) return false;

    let probe = String(value)
        .replace(/<[^>]+>/g, ' ')
        .replace(/\\\(|\\\)|\\\[|\\\]|\$\$/g, ' ')
        .replace(/\$/g, ' ')
        .replace(/\\[a-zA-Z]+\*?/g, ' ')
        .replace(/[{}\[\]()0-9_^=+\-*\/<>.,:;!?|&%~'"`\\]/g, ' ')
        .replace(/\b(?:dx|dy|dz|dt|du|dv|dw)\b/gi, ' ')
        .replace(/\b(?:sin|cos|tan|cot|sec|csc|log|ln|max|min|mod|gcd|lcm)\b/gi, ' ');

    const proseWords = probe.match(/\p{L}{3,}/gu) || [];
    return proseWords.length === 0;
}

function stripMathDelimitersForSingleExpression(value) {
    return String(value)
        .replace(/\$\$/g, '')
        .replace(/\$/g, '')
        .replace(/\\\(/g, '')
        .replace(/\\\)/g, '')
        .replace(/\\\[/g, '')
        .replace(/\\\]/g, '')
        .trim();
}

// OMML_TEXT_SPACES_V1: kata & satuan di dalam blok rumus dibungkus \text{}
// supaya spasinya tidak hilang saat dirender KaTeX. Di Word, spasi di dalam
// equation tampil normal; di mode math KaTeX spasi diabaikan, jadi kalimat
// utuh di dalam satu equation ("Diketahui f(x)=2x+3 dan g(x)=x-5. Nilai
// (f+g)(x)") tampil menempel semua, dan satuan ("44 cm", "616 cm^2",
// "km/jam") tampil miring menempel ke angka. Nama fungsi (sin/cos/log/...)
// jadi perintah \sin dkk dan nama huruf Yunani (pi/theta/...) jadi \pi dkk.
// Variabel (1 huruf, produk 2 huruf seperti ax/xy) tidak disentuh.
function latexTextifyWords(latex) {
    if (!latex || typeof latex !== 'string') return latex;
    const FUNCS = { sin: 1, cos: 1, tan: 1, sec: 1, csc: 1, cot: 1, arcsin: 1, arccos: 1, arctan: 1, sinh: 1, cosh: 1, tanh: 1, log: 1, ln: 1, lim: 1, exp: 1, min: 1, max: 1, det: 1, gcd: 1, lcm: 1, deg: 1, arg: 1, dim: 1, ker: 1, sup: 1, inf: 1, limsup: 1, liminf: 1 };
    const GREEK = { pi: '\\pi', theta: '\\theta', alpha: '\\alpha', beta: '\\beta', gamma: '\\gamma', delta: '\\delta', epsilon: '\\epsilon', lambda: '\\lambda', mu: '\\mu', sigma: '\\sigma', omega: '\\omega', phi: '\\phi', rho: '\\rho', tau: '\\tau' };
    const ENVS = { matrix: 1, bmatrix: 1, pmatrix: 1, vmatrix: 1, Vmatrix: 1, cases: 1, array: 1, aligned: 1, align: 1, gathered: 1, split: 1, smallmatrix: 1, subarray: 1, eqnarray: 1 };
    const WORDS = new Set(('cm mm km kg mg ml ha rp cc di ke dan jam rad ton rim set dus tak ini itu ada apa dua tiga empat lima enam tujuh delapan sembilan sepuluh atau jika maka dengan adalah untuk dari pada yang tidak nilai diketahui tentukan hitunglah bentuk sederhana hasil jumlah selisih luas keliling volume panjang lebar tinggi sudut sisi alas jari harga total banyak kecepatan jarak waktu fungsi himpunan anggota disebut merupakan bilangan pecahan campuran biasa genap ganjil bulat negatif positif lingkaran daerah dibatasi oleh busur tersebut dinamakan tali memiliki sebuah setiap tepat antara dalam luar atas bawah kiri kanan sama lebih kurang besar kecil ditanyakan sederhanakan carilah sebutkan jelaskan perhatikan gambar tabel berikut pertama kedua ketiga terakhir awal akhir semula sekarang hari minggu bulan tahun perbandingan skala peta bangun datar ruang segitiga persegi segiempat trapesium jajargenjang belah ketupat layang prisma limas tabung kerucut bola kubus balok diagonal titik garis bidang pusat diameter tembereng juring apotema sektor minor mayor refleks lancip tumpul siku lurus sejajar tegak miring kemiringan gradien persamaan pertidaksamaan variabel konstanta koefisien suku faktor akar pangkat eksponen logaritma trigonometri sinus kosinus tangen peluang kejadian sampel frekuensi rata median modus kuartil desil persentil simpangan varians data diagram distribusi kumulatif relatif mutlak lawan kebalikan identitas invers komposisi relasi domain kodomain range asal kawan petakan pasangan berurutan koordinat kartesius sumbu absis ordinat kuadran translasi refleksi rotasi dilatasi transformasi bayangan vektor matriks determinan transpose ordo elemen baris kolom turunan integral diferensial naik turun maksimum minimum ekstrem stasioner belok cekung cembung asimtot kontinu diskontinu barisan deret aritmetika geometri rasio beda tengah sisipan konvergen divergen hingga parsial sigma notasi induksi matematika pernyataan pembuktian teorema definisi aksioma postulat hipotesis kesimpulan premis argumen logika proposisi konjungsi disjungsi implikasi biimplikasi negasi tautologi kontradiksi kuantor universal eksistensial semesta kosong bagian kuasa gabungan irisan komplemen setangkup injektif surjektif bijektif onto konstan linear kuadrat kubik polinomial rasional irasional real kompleks imajiner murni sekawan modulus polar natural basis pokok bagi kali tambah produk sisa pembagi dibagi pengali kelipatan persekutuan terbesar terkecil prima komposit cacah asli desimal persen permil proporsi senilai berbalik denah tempuh konsentrasi larutan zat pelarut terlarut massa kepadatan berat gaya tekanan usaha energi daya suhu kalor pemuaian listrik arus tegangan hambatan rangkaian seri paralel kapasitor induktor resistor baterai lampu saklar kawat penghantar isolator konduktor semikonduktor liter meter sentimeter milimeter kilometer kilogram gram detik menit derajat radian hektar kuintal lusin kodi gross ekor lembar batang butir biji pasang kotak karung botol gelas piring sendok rupiah orang siswa buah').split(' '));
    const classify = (tok) => {
        const low = tok.toLowerCase();
        if (ENVS[tok]) return tok;
        if (FUNCS[low]) return '\\' + low;
        if (GREEK[low]) return GREEK[low];
        if (WORDS.has(low)) return '\\text{' + tok + '}';
        // Kata panjang bervokal hampir pasti kata biasa, bukan produk variabel.
        if (tok.length >= 5 && /[aiueo]/i.test(tok)) return '\\text{' + tok + '}';
        return tok;
    };
    // Proses hanya di luar rentang \text{...}/\mathrm{...}/dst yang sudah ada.
    const parts = latex.split(/(\\(?:text|mathrm|operatorname|textbf|textit)\{[^{}]*\})/g);
    let out = parts.map((part, i) => {
        if (i % 2 === 1) return part;
        return part.replace(/(?<![\\a-zA-Z])([A-Za-z]+)/g, (m, tok) => classify(tok));
    }).join('');
    // Lepas grup yang isinya hanya satu \text: {\text{cm}} -> \text{cm}.
    // JANGAN lepas bila grup itu argumen perintah (\frac{\text{cm}}{2})
    // atau pangkat/indeks (^{\text{cm}}) — kurungnya dibutuhkan KaTeX.
    out = out.replace(/(?<![a-zA-Z\^_])\{\\text\{([^{}]*)\}\}/g, '\\text{$1}');
    // Pindahkan spasi di sekitar \text ke dalam \text (spasi mode math
    // diabaikan KaTeX): "44 \text{cm}" -> "44\text{ cm}".
    out = out.replace(/ \\text\{/g, '\\text{ ');
    out = out.replace(/\\text\{([^{}]*)\} /g, '\\text{$1 }');
    return out;
}
window.latexTextifyWords = latexTextifyWords;

// MATH_CONVERT_FIX_V1: perbaikan convert rumus Unicode (MTK Lanjutan XII):
// (1) pangkat Unicode lengkap ⁰-⁹ (dulu hanya ⁰¹²³, x⁴/x⁵ mentah);
// (2) regex pangkat tidak lagi menelan + / - sesudah pangkat (^2-4 tetap
// ^2-4, bukan ^{2-4}; dulu bikin double superscript -> KaTeX merah);
// (3) lim x→2 / x→∞ jadi \lim_{x \to ...} + → jadi \to di dalam blok;
// (4) blok LaTeX dalam tidak lagi bersarang (placeholder dipulihkan polos
// di dalam blok luar — dulu \frac{\(\sqrt{x+3}\)-2}{x-1} -> KaTeX merah);
// (5) pecahan polos 1/8 jadi \frac{1}{8}; (6) "2/(x)" dari x^2/(x) bukan
// pecahan (lookbehind (?<!\^)) — dulu tertinggal "x^" menggantung -> merah.
function autoConvertMathToLatex(str) {
    if (!str || typeof str !== 'string') return str;

    let text = str;

    // Step -1: Protect HTML tags (e.g. <img src="..." />, <br>, etc.)
    const protectedHtml = [];
    text = text.replace(/<[^>]+>/g, (match) => {
        protectedHtml.push(match);
        return `___HTML_TAG_${protectedHtml.length - 1}___`;
    });

    // Step 0: Pre-normalization of Word / MathType field artifacts (〖 and 〗 are field markers in MS Word, strip them)
    text = text.replace(/[〖〗【】⟦⟧〔〕]/g, '');
    text = text.replace(/[\u2212\u2013\u2014]/g, '-'); // Unicode minus and dashes -> '-'
    // Pangkat negatif/positif Unicode (2\u207b\u00b3, 4\u207b\u00b9): \u207b/\u207a + angka pangkat -> ^-n / ^+n.
    // Harus SEBELUM rantai digit di bawah, supaya tidak jadi \u207b^3.
    text = text.replace(/[\u207b\u207a]([\u2070\u00b9\u00b2\u00b3\u2074\u2075\u2076\u2077\u2078\u2079]+)/g, function (m, ds) {
        const supMap = { '\u2070': '0', '\u00b9': '1', '\u00b2': '2', '\u00b3': '3', '\u2074': '4', '\u2075': '5', '\u2076': '6', '\u2077': '7', '\u2078': '8', '\u2079': '9' };
        return '^' + (m[0] === '\u207b' ? '-' : '+') + ds.split('').map(function (d) { return supMap[d]; }).join('');
    });
    text = text.replace(/[\u207b\u207a]/g, function (m) { return m === '\u207b' ? '-' : '+'; }); // sisa \u207b/\u207a yang sendirian -> tanda biasa
    text = text.replace(/²/g, '^2').replace(/³/g, '^3').replace(/¹/g, '^1').replace(/⁰/g, '^0').replace(/⁴/g, '^4').replace(/⁵/g, '^5').replace(/⁶/g, '^6').replace(/⁷/g, '^7').replace(/⁸/g, '^8').replace(/⁹/g, '^9');

    // Helper to format math inner content cleanly before LaTeX wrapping
    function formatLatexMath(mathStr) {
        if (!mathStr) return '';
        let res = mathStr.trim();
        // Remove Word field delimiter artifacts inside
        res = res.replace(/[〖〗【】⟦⟧〔〕]/g, '');
        // Convert multi-digit/multi-char exponents: ^15 -> ^{15}, ^-3 -> ^{-3}, ^2x -> ^{2x}.
        // HANYA satu token pangkat (angka, -angka, angka+1 huruf, 1 huruf) yang
        // dikurung — '+'/'-' sesudah pangkat BUKAN bagian pangkat: ^2-4 harus
        // tetap ^2-4, bukan ^{2-4} (dulu menelan suku berikut, bahkan bikin
        // double superscript ^...^... yang KaTeX tampilkan merah).
        // Huruf sesudah angka BUKAN bagian pangkat bila huruf itu punya
        // pangkat sendiri: a^2b^3 adalah a^2 kali b^3 — mengurung jadi
        // a^{2b}^3 membuat double superscript (merah di KaTeX).
        res = res.replace(/\^([0-9]{2,}|-[0-9]+|[0-9]+[a-zA-Z](?!\^)|[a-zA-Z])/g, '^{$1}');
        // Convert unicode / plain math operators to LaTeX commands
        res = res.replace(/×/g, ' \\times ');
        res = res.replace(/÷/g, ' \\div ');
        res = res.replace(/·/g, ' \\cdot ');
        res = res.replace(/≤/g, ' \\le ');
        res = res.replace(/≥/g, ' \\ge ');
        res = res.replace(/≠/g, ' \\ne ');
        res = res.replace(/±/g, ' \\pm ');
        res = res.replace(/°/g, '^\\circ ');
        res = res.replace(/∞/g, ' \\infty ');
        res = res.replace(/→/g, ' \\to ');
        // Akar yang lolos dari Step 7 karena pecahannya sudah dibungkus
        // duluan oleh Step 2 (mis. (√x-2)/(x-4) jadi \frac{√x-2}{x-4}):
        // √ mentah di dalam blok membuat KaTeX protes (simbol tak dikenal).
        res = res.replace(/√\s*\(([^)]+)\)/g, ' \\sqrt{$1} ');
        res = res.replace(/√\s*([a-zA-Z0-9]+)/g, ' \\sqrt{$1} ');
        // Akar berpangkat indeks yang lolos sebagai ^3\sqrt{...} (dari
        // ³√ sesudah Step 0) -> \sqrt[3]{...}. ^N hanya indeks bila tidak
        // menempel ke basis (x^3\sqrt{y} adalah x^3 kali akar y).
        res = res.replace(/(?<![a-zA-Z0-9\)\}])\^\{?(\d+)\}?\s*\\sqrt\{/g, '\\sqrt[$1]{');
        res = res.replace(/π/g, ' \\pi ');
        // Format fractions like (a+b)/(c+d) or 3/4 if not already \frac
        if (!res.includes('\\frac')) {
            res = res.replace(/\(([^)]+)\)\/\(([^)]+)\)/g, '\\frac{$1}{$2}');
            res = res.replace(/\(([^)]+)\)\/([a-zA-Z0-9]+)/g, '\\frac{$1}{$2}');
            // (?<!\^): "2/(x)" dari x^2/(x) bukan pecahan (sama seperti Step 2).
            res = res.replace(/(?<![\^])\b([a-zA-Z0-9]+)\/\(([^)]+)\)/g, '\\frac{$1}{$2}');
        }
        // Normalize spaces around '='
        res = res.replace(/\s*=\s*/g, ' = ');
        // Clean up redundant spaces
        res = res.replace(/\s+/g, ' ').trim();
        return res;
    }

    // Helper to protect generated LaTeX blocks immediately
    const protectedLatex = [];
    const protectedPh = [];
    function wrapAndProtect(innerStr) {
        if (!innerStr) return '';
        let clean = innerStr.trim();
        // Remove trailing punctuation like '.', '?', ',', ';' if accidentally captured at the end of the math block
        let trailingPunct = '';
        const punctMatch = clean.match(/([\.\,\?\;\:]+)$/);
        if (punctMatch) {
            trailingPunct = punctMatch[1];
            clean = clean.slice(0, -trailingPunct.length).trim();
        }
        if (!clean) return trailingPunct;

        // Blok LaTeX yang sudah terbungkus (placeholder \uE000..\uF001) harus
        // masuk sebagai isi polos: kalau ikut terbungkus, setelah restore jadi
        // \(...\) bersarang di dalam \(...\) dan KaTeX menampilkan merah
        // (mis. (√(x+3)-2)/(x-1) jadi \frac{\(\sqrt{x+3}\)-2}{x-1}).
        // slice(2,-2) membuang pembungkus \( \) luar blok dalam itu.
        clean = clean.replace(/\uE000(\d+)\uF001/g, (m, j) => {
            const inner = protectedLatex[+j];
            return inner ? inner.slice(2, -2) : m;
        });
        clean = clean.replace(/\uE000(\d+)\uE001/g, (m, j) => {
            const inner = protectedLatex[+j];
            return inner ? inner.slice(2, -2) : m;
        });

        // OMML_TEXT_SPACES_V1: kata/satuan yang ikut tertelan ke blok rumus
        // (mis. masterMath menelan "dari ^3") dibungkus \text{} supaya
        // tidak menempel saat dirender KaTeX.
        const formatted = latexTextifyWords(formatLatexMath(clean));
        protectedLatex.push(`\\(${formatted}\\)`);
        return `\uE000${protectedLatex.length - 1}\uF001${trailingPunct}`;
    }

    // Step 0.5: Treat a math-only raw LaTeX line as one expression.
    // This fixes mixed input such as: \(x^2\) \frac{3}{4} + \sqrt{\(x^2+y^2\)}.
    // Existing delimiters inside the same math-only line are removed before one clean wrapper is added.
    if (isPredominantlyLatexMath(text)) {
        text = wrapAndProtect(stripMathDelimitersForSingleExpression(text));
    }

    // Step 1: Protect ALREADY EXISTING LaTeX blocks \( ... \), \[ ... \], $ ... $, $ ... $
    text = text.replace(/\$\$(.*?)\$\$/g, (m, inner) => wrapAndProtect(inner));
    text = text.replace(/\$([^\$\n]+)\$/g, (m, inner) => wrapAndProtect(inner));
    text = text.replace(/\\\(([\s\S]*?)\\\)/g, (m, inner) => wrapAndProtect(inner));
    text = text.replace(/\\\[([\s\S]*?)\\\]/g, (m, inner) => wrapAndProtect(inner));

    // Step 1.5: protect placeholders with private-use chars so NO later regex
    // (masterMath dsb.) bisa menelannya — token tak mengandung huruf/angka/_.
    text = text.replace(/___LATEX_BLOCK_(\d+)___/g, (m, idx) => {
        protectedPh.push(m);
        return `\uE000${protectedPh.length - 1}\uE001`;
    });

    // Step 1.7: Limit (mis. lim x→2, lim x→-1, lim x→∞) — panah → tidak
    // masuk kelas operator masterMath, jadi limit tidak pernah terbungkus.
    text = text.replace(/\blim\s+([a-zA-Z])\s*→\s*(-?∞|-?[a-zA-Z0-9]+(?:\([^)]*\))?)/g, (match, v, target) => {
        const t = target === '∞' ? '\\infty' : target === '-∞' ? '-\\infty' : target;
        return wrapAndProtect(`\\lim_{${v} \\to ${t}}`);
    });

    // Step 2: Fractions (e.g. (3x-1)/(x+2), (x-2)/5, 1/2(x+3), 3/4)
    text = text.replace(/\(([^)]+)\)\/\(([^)]+)\)/g, (match, num, den) => {
        return wrapAndProtect(`\\frac{${num.trim()}}{${den.trim()}}`);
    });
    text = text.replace(/\(([^)]+)\)\/([a-zA-Z0-9]+)/g, (match, num, den) => {
        return wrapAndProtect(`\\frac{${num.trim()}}{${den.trim()}}`);
    });
    // (?<!\^): pembilang JANGAN cuplikan ekor pangkat — pada x^2/(x), "2/(x)"
    // bukan pecahan; kalau ditelan jadi \frac{2}{x}, tertinggal "x^" yang
    // menggantung dan KaTeX menampilkan merah.
    text = text.replace(/(?<![\^])\b([a-zA-Z0-9]+)\/\(([^)]+)\)/g, (match, num, den) => {
        return wrapAndProtect(`\\frac{${num.trim()}}{${den.trim()}}`);
    });
    text = text.replace(/\b(\d+)\/(\d+)\s*\(([^)]+)\)/g, (match, num, den, rest) => {
        return wrapAndProtect(`\\frac{${num}}{${den}}(${rest.trim()})`);
    });
    // Pecahan polos tanpa kurung (mis. 1/8, 5/2 di opsi) — sebelumnya lolos
    // sampai masterMath dan hanya terbungkus \(1/8\), bukan \frac.
    text = text.replace(/\b(\d+)\/(\d+)\b/g, (match, num, den) => {
        return wrapAndProtect(`\\frac{${num}}{${den}}`);
    });

    // Step 3: Factorials & Factorial Arithmetic (e.g. 4!+5!-3!, 5! / (5-2)!, n!/(k!(n-k)!), 4! + 5! - 3!)
    // Basis faktorial harus diawali batas kata (bukan ekor kata biasa:
    // "berikut!" bukan faktorial, begitu juga "beriku(t!)").
    const factorialExprRegex = /(^|[^a-zA-Z0-9])((?:(?:\d+|\([^\)]+\)|[a-zA-Z]+)\!+)(?:\s*[\+\-\*\:\/x×÷\=]\s*(?:\d+|\([^\)]+\)|[a-zA-Z]+)\!*)+)/g;
    text = text.replace(factorialExprRegex, (m, pre, expr) => {
        return pre + wrapAndProtect(expr);
    });
    // Hanya satu huruf/angka/ekspresi dalam kurung yang boleh jadi basis
    // faktorial ("n!", "5!", "(x+1)!") — kata biasa diikuti "!"
    // ("Perhatikan gambar berikut!") BUKAN faktorial.
    text = text.replace(/(^|[^a-zA-Z0-9])((?:\d+|\([^\)]+\)|[a-zA-Z])\!+)/g, (m, pre, expr) => {
        return pre + wrapAndProtect(expr);
    });

    // Step 4: Logarithms (e.g. ^2log 16, ^5log 25, ^3log(27), log_2(16))
    text = text.replace(/\^(\d+)\s*(?:log|Log)\s*(\(?\d+\)?|[a-zA-Z]+)/gi, (match, base, val) => {
        return wrapAndProtect(`^${base}\\log ${val}`);
    });
    text = text.replace(/\b(?:log|Log)_(\d+|[a-zA-Z])\s*\(([^)]+)\)/gi, (match, base, val) => {
        return wrapAndProtect(`\\log_{${base}}(${val.trim()})`);
    });

    // Step 5: Permutations & Combinations (e.g. 5P2, 5C2, P(5,2), C(5,2), nPr, nCr)
    text = text.replace(/(?<![a-zA-Z\\][ \t]?)(\d+|[a-zA-Z])\s*([PC])\s*(\d+|[a-zA-Z])(?![a-zA-Z])/g, (match, n, type, r) => {
        return wrapAndProtect(`_{${n}}${type}_{${r}}`);
    });
    text = text.replace(/\b([PC])\s*\(\s*([^,\)]+)\s*,\s*([^,\)]+)\s*\)/g, (match, type, n, r) => {
        return wrapAndProtect(`${type}(${n.trim()}, ${r.trim()})`);
    });

    // Step 6: Trigonometric functions (e.g. sin 30°, cos 45°, tan x, sin(2x), cos(x+y), sin^2 x)
    text = text.replace(/\b(sin|cos|tan|cot|sec|csc|cosec)(?:\^2)?\s*\(\s*([^)]+)\s*\)/gi, (match, fn, arg) => {
        return wrapAndProtect(`\\${fn.toLowerCase()}(${arg.trim()})`);
    });
    text = text.replace(/\b(sin|cos|tan|cot|sec|csc|cosec)(?![a-zA-Z])\s*(\d+(?:[\.,]\d+)?°?|\^o|[a-zA-Z0-9\^\circ]+)/gi, (match, fn, arg) => {
        let cleanArg = arg;
        if (/°|\^o|\^\{?\\circ\}?/.test(cleanArg)) {
            cleanArg = cleanArg.replace(/°|\^o|\^\{?\\circ\}?/, '') + '^\\circ';
        }
        return wrapAndProtect(`\\${fn.toLowerCase()} ${cleanArg}`);
    });

    // Step 7: Square roots (e.g. sqrt(x), sqrt(x^2+1), √x, √(2x+3), ^3√27)
    // Akar berpangkat indeks: ³√(a⁵) sesudah Step 0 menjadi ^3√(a^5) —
    // jadikan \sqrt[3]{a^5}. ^N hanya indeks bila tidak menempel ke basis
    // (x^3√y adalah x^3 kali √y). Tanpa ini, masterMath menelan "^3"
    // beserta kata sebelumnya ("dari ^3√(a^5)" -> \(dari ^3\)\(\sqrt{a^5}\)).
    text = text.replace(/(?<![a-zA-Z0-9\)\}])\^(\d+)\s*(?:sqrt|√)\s*\(([^)]+)\)/gi, (match, deg, inner) => {
        return wrapAndProtect(`\\sqrt[${deg}]{${inner.trim()}}`);
    });
    text = text.replace(/(?<![a-zA-Z0-9\)\}])\^(\d+)\s*(?:sqrt|√)\s*([a-zA-Z0-9]+)/gi, (match, deg, inner) => {
        return wrapAndProtect(`\\sqrt[${deg}]{${inner.trim()}}`);
    });
    text = text.replace(/(?:sqrt|√)\s*\(([^)]+)\)/gi, (match, inner) => {
        return wrapAndProtect(`\\sqrt{${inner.trim()}}`);
    });
    text = text.replace(/(?:sqrt|√)\s*([a-zA-Z0-9]+)/gi, (match, inner) => {
        return wrapAndProtect(`\\sqrt{${inner.trim()}}`);
    });

    // Step 8: Angles & Geometric Notation (e.g. ∠ ACB, ∠AOB, \angle ABC)
    text = text.replace(/(?:∠|\\angle)\s*([A-Za-z0-9]+)/g, (match, name) => {
        return wrapAndProtect(`\\angle ${name}`);
    });

    // Step 9: Inverse functions & Function Compositions (e.g. f^-1(x), (f o g)(x), (fog)(x))
    text = text.replace(/\b([a-zA-Z])\^\{?-1\}?\(([a-zA-Z0-9]+)\)/g, (match, fName, varName) => {
        return wrapAndProtect(`${fName}^{-1}(${varName})`);
    });
    text = text.replace(/\(([a-zA-Z])\s*(?:o|\\circ)\s*([a-zA-Z])\)\(([a-zA-Z0-9]+)\)/g, (match, f1, f2, arg) => {
        return wrapAndProtect(`(${f1}\\circ ${f2})(${arg})`);
    });
    text = text.replace(/\(fog\)\(([a-zA-Z0-9]+)\)/gi, (match, arg) => {
        return wrapAndProtect(`(f\\circ g)(${arg})`);
    });
    text = text.replace(/\(gof\)\(([a-zA-Z0-9]+)\)/gi, (match, arg) => {
        return wrapAndProtect(`(g\\circ f)(${arg})`);
    });

    // Step 10: General Equations, Inequalities, Multi-term Arithmetic & Exponent Expressions
    // E.g. 3^2×81=3^n, (32b)^15, 2x^2 - 5x + 3 = 0, U_n = a + (n-1)b, 2x + 3y ≤ 12
    // Operan boleh diawali '-' (pangkat negatif x^-3y^2z^2): tanpa itu
    // masterMath hanya menelan ekornya ("3y^2z^2") dan "x^-" tertinggal.
    const masterMathRegex = /((?:(?:\([^\)]+\)|-?\b[0-9a-zA-Z\_]+)\s*[\^\_\!°√×÷\:\+\-\*\/\=\<\>≤≥≠±\~]\s*)+(?:\([^\)]+\)|\b[0-9a-zA-Z\^\_\!°√×÷\:\+\-\*\/\=\<\>≤≥≠±\~]+))/g;
    text = text.replace(masterMathRegex, (match) => {
        const trimmed = match.trim();
        // Ignore Indonesian common word combinations
        if (/^(i|ii|iii|iv|v|vi|a|b|c|d|e|dan|atau|maka|jika|pada|adalah|ke|di|yang|dengan|untuk|nilai|dari|hasil|banyak|titik|persamaan|fungsi|diketahui|tentukan|suku|jumlah)$/i.test(trimmed)) return match;
        if (!/[\d\^\!\_a-zA-Z\=\+\-\*\:\/×÷≤≥≠±]/.test(trimmed)) return match;
        // Kode pasangan "1-a" bukan pengurangan, dan kata berimbuhan
        // "paru-paru" bukan rumus — biarkan apa adanya.
        if (/^\d+\s*-\s*[a-zA-Z]$/.test(trimmed)) return match;
        // Rentang nomor "18-20" bukan pengurangan — biarkan apa adanya.
        if (/^\d+\s*-\s*\d+$/.test(trimmed)) return match;
        if (/^[a-zA-Z]{2,}-[a-zA-Z]+$/.test(trimmed) || /^[a-zA-Z]+-[a-zA-Z]{2,}$/.test(trimmed)) return match;
        return wrapAndProtect(trimmed);
    });

    // Step 11: Standalone Powers, Exponents & Subscripts (e.g. (32b)^15, x^2, 3^n, x_1, U_n)
    text = text.replace(/(\([a-zA-Z0-9\s\+\-\*]+\)\^\{?\-?[a-zA-Z0-9\+\-]+\}?)/g, (match) => {
        return wrapAndProtect(match);
    });
    text = text.replace(/\b([0-9]*[a-zA-Z0-9]\^\{?\-?[a-zA-Z0-9\+\-]+\}?)\b/g, (match) => {
        return wrapAndProtect(match);
    });
    text = text.replace(/\b([a-zA-Z])_\{?([a-zA-Z0-9\+\-]+)\}?\b/g, (match, v, sub) => {
        return wrapAndProtect(`${v}_{${sub}}`);
    });

    // Step 12: Standalone Degrees (e.g. 24,5°, 27,5°, 50°, 90°)
    text = text.replace(/(\d+(?:[\.,]\d+)?)\s*(?:°|\^o|\^\{?\\circ\}?)/g, (match, num) => {
        return wrapAndProtect(`${num}^\\circ`);
    });

    // Step 12.5/13: restore placeholders & LaTeX blocks — PH diulang karena blok
    // LaTeX yang dibungkus di tengah proses bisa ikut menelan placeholder.
    for (let pass = 0; pass < 5; pass++) {
        text = text.replace(/\uE000(\d+)\uE001/g, (m, idx) => protectedPh[idx] || m);
        text = text.replace(/\uE000(\d+)\uF001/g, (m, idx) => protectedLatex[idx] || m);
        text = text.replace(/___LATEX_BLOCK_(\d+)___/g, (match, idx) => {
            return protectedLatex[idx] || match;
        });
        if (!/\uE000\d+[\uE001\uF001]|___LATEX_BLOCK_\d+___/.test(text)) break;
    }

    // Step 14: Restore protected HTML tags
    text = text.replace(/___HTML_TAG_(\d+)___/g, (match, idx) => {
        return protectedHtml[idx] || match;
    });

    // Step 15: Cleanup any redundant double wrapping or broken braces
    text = text.replace(/\\\\\(/g, '\\(').replace(/\\\\\)/g, '\\)');
    text = text.replace(/\\\(\s*\\\((.*?)\\\)\s*\\\)/g, '\\($1\\)');
    text = text.replace(/\\\(\s*\$\s*(.*?)\s*\$\s*\\\)/g, '\\($1\\)');

    return text;
}

function openConvertQuestionModal(activeCode = '') {
    const modal = document.getElementById('modal-container');
    modal.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-3 sm:p-5 overflow-y-auto">
            <div class="bg-white w-full max-w-4xl rounded-3xl shadow-2xl p-5 sm:p-6 space-y-5 my-6 max-h-[92vh] flex flex-col">
                <!-- Modal Header -->
                <div class="flex justify-between items-center pb-3 border-b shrink-0">
                    <div>
                        <h3 class="font-bold flex items-center space-x-2 text-slate-800 text-base sm:text-lg">
                            <i class="fa-solid fa-arrows-rotate text-indigo-600"></i>
                            <span>Convert Soal ke Template Extraordinary CBT</span>
                        </h3>
                        <p class="text-xs text-slate-500 mt-0.5">Konversi otomatis teks soal menjadi format tabel Extraordinary CBT dengan rumus Matematika ter-LaTeX otomatis.</p>
                    </div>
                    <button type="button" onclick="closeModal()" class="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition cursor-pointer"><i class="fa-solid fa-xmark text-sm"></i></button>
                </div>

                <!-- Modal Body -->
                <div class="space-y-4 overflow-y-auto pr-1 flex-1 text-xs">
                    <!-- Config Controls -->
                    <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3 bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
                        <div>
                            <label class="block font-bold text-slate-700 mb-1">Tipe Soal [TS]</label>
                            <select id="cvt-ts" onchange="onCvtTsChange(this.value)" class="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-bold text-xs focus:ring-2 focus:ring-indigo-500">
                                <option value="PG">PG (Pilihan Ganda)</option>
                                <option value="PGX">PGX (Pilihan Ganda Kompleks)</option>
                                <option value="ESY">ESY (Esay / Uraian)</option>
                                <option value="SKT">SKT (Isian Singkat)</option>
                                <option value="JD">JD (Menjodohkan 1-1)</option>
                                <option value="BNR">BNR (Benar / Salah)</option>
                            </select>
                        </div>
                        <div>
                            <label class="block font-bold text-slate-700 mb-1">Jumlah Opsi PG</label>
                            <select id="cvt-opt-count" class="w-full px-3 py-2 bg-white border border-indigo-300 rounded-xl font-bold text-xs focus:ring-2 focus:ring-indigo-500 text-indigo-900">
                                <option value="5">5 Opsi (A, B, C, D, E)</option>
                                <option value="4">4 Opsi (A, B, C, D)</option>
                            </select>
                        </div>
                        <div>
                            <label class="block font-bold text-slate-700 mb-1">Kode KD [KD]</label>
                            <input type="text" id="cvt-kd" value="1.0.1" class="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-mono text-xs focus:ring-2 focus:ring-indigo-500"/>
                        </div>
                        <div>
                            <label class="block font-bold text-slate-700 mb-1">Default Kunci [KJ]</label>
                            <select id="cvt-kj" class="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl font-bold text-xs focus:ring-2 focus:ring-indigo-500">
                                <option value="AUTO" selected>Auto (deteksi dari teks)</option>
                                <option value="A">A</option>
                                <option value="B">B</option>
                                <option value="C">C</option>
                                <option value="D">D</option>
                                <option value="E">E</option>
                            </select>
                        </div>
                        <div>
                            <label class="block font-bold text-slate-700 mb-1">Mode Deteksi Soal</label>
                            <select id="cvt-mode" onchange="window.__cvtModeUserLocked = true" class="w-full px-3 py-2 bg-white border border-indigo-300 rounded-xl font-bold text-xs focus:ring-2 focus:ring-indigo-500 text-indigo-900">
                                <option value="auto">Deteksi Otomatis (Smart Auto-Detect: 1., A., B...)</option>
                                <option value="enter">Per-Enter / Baris (Setiap Enter = Kolom Selanjutnya)</option>
                                <option value="enter-essay">Per-Enter Esay (1 Baris Kunci, 1 Baris Soal — Kunci di Atas)</option>
                            </select>
                        </div>
                    </div>

                    <!-- Auto LaTeX Options -->
                    <div class="bg-indigo-50/80 p-3 rounded-2xl border border-indigo-100 flex flex-wrap items-center justify-between gap-2">
                        <label class="flex items-center space-x-2 text-indigo-900 font-bold cursor-pointer select-none">
                            <input type="checkbox" id="cvt-auto-math" checked class="w-4 h-4 text-indigo-600 rounded border-slate-300 focus:ring-indigo-500 cursor-pointer"/>
                            <span class="flex items-center space-x-1.5">
                                <i class="fa-solid fa-square-root-variable text-indigo-600 text-sm"></i>
                                <span>Auto-Convert Rumus Matematika ke LaTeX \\(...\\)</span>
                            </span>
                        </label>
                        <span class="text-[11px] text-indigo-600 italic">Deteksi fungsi, persamaan, pangkat, pecahan, sudut, dan derajat secara otomatis.</span>
                    </div>

                    <!-- Input Area Header & Actions -->
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <span class="font-bold text-slate-700 text-xs">Tempel / Copas Teks Soal ATAU Import File Word:</span>
                        <div class="flex flex-wrap items-center gap-2">
                            <label class="px-3.5 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold rounded-xl text-xs transition flex items-center space-x-1.5 cursor-pointer shadow-sm border border-blue-200">
                                <i class="fa-solid fa-file-word text-blue-600"></i>
                                <span>Import File Word (.docx)</span>
                                <input type="file" id="cvt-word-input" accept=".docx, .doc, .odt, .rtf, .txt, .html, .htm" onchange="handleConvertWordFileUpload(event)" class="hidden" />
                            </label>
                            ${activeCode ? `
                                <button type="button" onclick="loadActiveBankQuestionsToConvert(${qbInlineArg(activeCode)})" class="px-3 py-1.5 bg-emerald-100 hover:bg-emerald-200 text-emerald-800 font-bold rounded-xl text-xs transition flex items-center space-x-1.5 cursor-pointer shadow-sm">
                                    <i class="fa-solid fa-file-import"></i><span>Muat Soal dari Bank Soal (${activeCode})</span>
                                </button>
                            ` : ''}
                        </div>
                    </div>

                    <div>
                        <textarea id="cvt-raw-text" rows="8" class="w-full p-3 bg-slate-50 border border-slate-300 rounded-2xl text-xs font-mono focus:bg-white focus:ring-2 focus:ring-indigo-500 transition leading-relaxed" placeholder="Tempel/Copas seluruh soal atau upload file Word di sini...&#10;&#10;Contoh format soal matematika:&#10;1. Jika f(x) = x^2 + 3x dan g(x) = 2x - 5, maka nilai (f+g)(x) adalah ....&#10;A. x^2 + 5x - 5&#10;B. x^2 + 3x + 5&#10;C. x^2 - 3x + 5&#10;D. x^2 - 3x - 5&#10;E. x^2 - 5x + 5&#10;Kunci: A&#10;&#10;2. Jika f(x) = 2x + 3, maka f^-1(x) adalah ....&#10;A. 1/2(x+3)&#10;B. 1/2(2x-3)&#10;C. 1/2(x-3)&#10;D. 1/2(x-2)&#10;E. 1/2(x+2)&#10;Kunci: C&#10;&#10;3. Besar ∠ ACB adalah ....&#10;A. 24,5°&#10;B. 27,5°&#10;C. 32,5°&#10;Kunci: A"></textarea>
                    </div>

                    <button type="button" onclick="runQuestionConversion(${qbInlineArg(activeCode)})" class="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-2xl text-xs shadow-md transition flex items-center justify-center space-x-2 cursor-pointer">
                        <i class="fa-solid fa-wand-magic-sparkles"></i><span>Convert Soal Sekarang</span>
                    </button>

                    <!-- Converted Result Section -->
                    <div id="cvt-result-container" class="hidden space-y-4 pt-4 border-t border-slate-200">
                        <div class="flex flex-wrap justify-between items-center gap-2">
                            <h4 class="font-bold text-slate-800 flex items-center space-x-2 text-sm">
                                <i class="fa-solid fa-circle-check text-emerald-600"></i>
                                <span>Hasil Convert Template Extraordinary CBT (<span id="cvt-count-badge">0</span> Soal)</span>
                            </h4>
                            <div class="flex flex-wrap gap-2">
                                <button type="button" onclick="openImportConvertedToBankModal()" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs shadow-md transition flex items-center space-x-1.5 cursor-pointer">
                                    <i class="fa-solid fa-file-import"></i><span>Import ke Bank Soal</span>
                                </button>
                                <button type="button" onclick="downloadConvertedWordDoc()" class="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl text-xs shadow transition flex items-center space-x-1.5 cursor-pointer">
                                    <i class="fa-solid fa-file-word"></i><span>Download Word Tabel (.doc)</span>
                                </button>
                            </div>
                        </div>

                        <!-- Display Switch Tabs -->
                        <div class="bg-slate-100 p-1 rounded-2xl flex space-x-1 text-xs font-semibold">
                            <button type="button" id="tab-btn-text" onclick="switchConvertTab('text')" class="flex-1 py-1.5 rounded-xl bg-white shadow-sm text-indigo-700 text-center cursor-pointer transition">Teks Tabular (TSV)</button>
                            <button type="button" id="tab-btn-table" onclick="switchConvertTab('table')" class="flex-1 py-1.5 rounded-xl text-slate-600 hover:text-slate-900 text-center cursor-pointer transition">Pratinjau Tabel CBT</button>
                        </div>

                        <!-- Tab 1: TSV Text -->
                        <div id="cvt-tab-content-text" class="space-y-1">
                            <textarea id="cvt-output-text" readonly rows="10" class="w-full p-3.5 bg-slate-900 text-emerald-400 border border-slate-800 rounded-2xl text-xs font-mono leading-relaxed select-all shadow-inner"></textarea>
                            <p class="text-[11px] text-slate-500"><i class="fa-solid fa-lightbulb text-amber-500 mr-1"></i>Format di atas sudah menggunakan pemisah kolom Tab (\`\\t\`), rumus ter-LaTeX \\(...\\), dan dipisah enter 1 kali per nomor soal. Siap untuk langsung dicopas ke Microsoft Excel atau Word Table.</p>
                        </div>

                        <!-- Tab 2: Visual Table Preview -->
                        <div id="cvt-tab-content-table" class="hidden space-y-4">
                            <div id="cvt-table-preview-area" class="space-y-5 max-h-96 overflow-y-auto pr-1"></div>
                        </div>
                    </div>
                </div>

                <!-- Footer -->
                <div class="flex justify-between items-center pt-3 border-t shrink-0 text-xs">
                    <span class="text-slate-400 text-[11px]"><i class="fa-solid fa-shield-halved text-indigo-500 mr-1"></i>Extraordinary CBT Template Standard</span>
                    <button type="button" onclick="closeModal()" class="px-5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-semibold cursor-pointer transition">Tutup</button>
                </div>
            </div>
        </div>
    `;
}

function loadActiveBankQuestionsToConvert(activeCode) {
    const questions = appState.questionBank.filter(q => q && String(q.code) === String(activeCode));
    if (!questions || questions.length === 0) {
        showToast('Tidak ada soal ditemukan di bank soal ini.', 'error');
        return;
    }

    const formattedLines = [];
    questions.forEach((q, idx) => {
        const num = idx + 1;
        const qText = q.question || '';
        const opts = q.options || [];
        const optA = opts[0] || '';
        const optB = opts[1] || '';
        const optC = opts[2] || '';
        const optD = opts[3] || '';
        const optE = opts[4] || '';
        
        let kj = 'A';
        if (typeof q.answer === 'number' && q.answer >= 0 && q.answer < 5) {
            kj = String.fromCharCode(65 + q.answer);
        } else if (typeof q.answer === 'string' && q.answer.trim()) {
            const trimmedAns = q.answer.trim().toUpperCase();
            if (['A','B','C','D','E'].includes(trimmedAns)) {
                kj = trimmedAns;
            } else if (opts.indexOf(q.answer) !== -1) {
                kj = String.fromCharCode(65 + opts.indexOf(q.answer));
            }
        }

        formattedLines.push(`${num}. ${qText}`);
        if (optA) formattedLines.push(`A. ${optA}`);
        if (optB) formattedLines.push(`B. ${optB}`);
        if (optC) formattedLines.push(`C. ${optC}`);
        if (optD) formattedLines.push(`D. ${optD}`);
        if (optE) formattedLines.push(`E. ${optE}`);
        formattedLines.push(`Kunci: ${kj}`);
        formattedLines.push('');
    });

    const textarea = document.getElementById('cvt-raw-text');
    if (textarea) {
        textarea.value = formattedLines.join('\n');
    }
    showToast(`Berhasil memuat ${questions.length} soal ke area convert.`, 'success');
}

function qbRenderLatexPreviewHtml(sourceText) {
    // Pratinjau tangguh: pecah teks di blok LaTeX \(...\)/\[...\] lalu render
    // tiap blok LANGSUNG dengan katex.render (tanpa auto-render & tanpa
    // round-trip textContent yang bisa menggandakan teks/menghasilkan 'amp;').
    const decodeEnt = (s) => qbDecodeLegacyEntities(s);
    const escHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const src = decodeEnt(String(sourceText || ''));
    const re = /\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]/g;
    let out = '';
    let last = 0;
    let m;
    let idx = 0;
    while ((m = re.exec(src)) !== null) {
        out += escHtml(src.slice(last, m.index));
        const isDisplay = m[2] !== undefined;
        const tex = (isDisplay ? m[2] : m[1]).trim();
        out += `<span class="qb-latex-slot" data-qbtex="${qbEscapeAttr(JSON.stringify(tex))}" data-qbdisp="${isDisplay ? '1' : '0'}"></span>`;
        last = m.index + m[0].length;
        idx++;
    }
    out += escHtml(src.slice(last));
    if (idx === 0) return null; // tak ada LaTeX -> panggilan tidak perlu pratinjau
    return out;
}

function qbRenderLatexSlots(rootEl) {
    if (!rootEl) return;
    if (typeof window.katex === 'undefined') { if (rootEl.querySelector('.qb-latex-slot') && window.ensureVendor) window.ensureVendor('katex').then(() => qbRenderLatexSlots(rootEl)).catch(() => {}); return; }
    rootEl.querySelectorAll('.qb-latex-slot:not([data-done])').forEach(el => {
        try {
            const tex = JSON.parse(el.getAttribute('data-qbtex') || '""');
            const display = el.getAttribute('data-qbdisp') === '1';
            window.katex.render(tex, el, { throwOnError: false, displayMode: display });
            el.setAttribute('data-done', '1');
        } catch (err) {
            el.textContent = el.getAttribute('data-qbtex') || '';
        }
    });
}

function renderCbtTableCell(text) {
    if (!text) return '';

    const sourceText = qbDecodeLegacyEntities(text);

    // Baris tabel ("• sel1 | sel2") tampil sebagai tabel HTML — aturan sama
    // seperti qbRenderQuestionText: min. 2 baris berurutan. Bila ada tabel,
    // tabel yang tampil (pratinjau LaTeX di dalam sel tidak ikut dirender).
    const tableLines = sourceText.split('\n');
    const isTableRow = (line) => {
        const t = line.trim();
        return t.startsWith('• ') && t.indexOf(' | ') !== -1;
    };
    for (let i = 0; i + 1 < tableLines.length; i++) {
        if (isTableRow(tableLines[i]) && isTableRow(tableLines[i + 1])) {
            return qbRenderQuestionText(sourceText);
        }
    }

    const escaped = sourceText
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    const previewHtml = qbRenderLatexPreviewHtml(sourceText);

    if (!previewHtml) {
        // Q_TEXT_LINEBREAK_V1: Enter dipertahankan sebagai <br> (dulu merapat).
        return `<span class="leading-relaxed">${escaped.replace(/\r\n|\r|\n/g, '<br>')}</span>`;
    }

    return `
        <div class="space-y-1 my-0.5">
            <div class="font-mono text-xs text-slate-800 bg-slate-100/90 px-2.5 py-1.5 rounded-lg border border-slate-300 font-bold select-all break-words leading-relaxed tracking-tight shadow-2xs" title="Teks asli dengan tag LaTeX \(...\)">
                ${escaped}
            </div>
            <div class="text-xs text-indigo-950 bg-indigo-50/80 px-2.5 py-1.5 rounded-lg border border-indigo-200/80 flex items-center flex-wrap gap-2">
                <span class="text-[10px] font-extrabold text-indigo-700 uppercase tracking-wider shrink-0 bg-indigo-200/80 px-1.5 py-0.5 rounded shadow-2xs">Pratinjau Render:</span>
                <span class="katex-preview-block leading-relaxed font-semibold">${previewHtml}</span>
            </div>
        </div>
    `;
}

function onCvtTsChange(tsVal) {
    // Rekomendasi mode deteksi sesuai tipe soal (dropdown selalu tetap tampil utk semua tipe)
    const modeSel = document.getElementById('cvt-mode');
    if (!modeSel) return;
    if (String(tsVal).toUpperCase() === 'ESY') {
        // Esay: mode per-enter (kunci di atas) paling sering dipakai; auto tetap tersedia
        if (!window.__cvtModeUserLocked) modeSel.value = 'enter-essay';
    }
}
window.onCvtTsChange = onCvtTsChange;

function runQuestionConversion(activeCode = '') {
    const rawText = (document.getElementById('cvt-raw-text')?.value || '').trim();
    if (!rawText) {
        showToast('Silakan tempel/copas teks soal terlebih dahulu.', 'error');
        return;
    }

    const ts = document.getElementById('cvt-ts')?.value || 'PG';
    const optionCount = parseInt(document.getElementById('cvt-opt-count')?.value || '5', 10);
    const kd = document.getElementById('cvt-kd')?.value || '1.0.1';
    const kjSelVal = document.getElementById('cvt-kj')?.value || 'AUTO';
    const kjDefault = (kjSelVal && kjSelVal.toUpperCase() !== 'AUTO') ? kjSelVal : '';
    const autoMath = document.getElementById('cvt-auto-math')?.checked ?? true;
    const mode = document.getElementById('cvt-mode')?.value || 'auto';

    const result = parseRawTextToCBTFormat(rawText, ts, kd, kjDefault, autoMath, mode, optionCount);
    if (!result.parsedQuestions || result.parsedQuestions.length === 0) {
        showToast('Gagal memproses soal. Silakan periksa kembali teks atau ubah Mode Deteksi Soal.', 'error');
        return;
    }

    currentConvertedData = result;

    const resultContainer = document.getElementById('cvt-result-container');
    const outputTextarea = document.getElementById('cvt-output-text');
    const countBadge = document.getElementById('cvt-count-badge');
    const previewArea = document.getElementById('cvt-table-preview-area');

    if (resultContainer) resultContainer.classList.remove('hidden');
    if (outputTextarea) outputTextarea.value = result.text;
    if (countBadge) countBadge.textContent = result.parsedQuestions.length;

    // Build Table Preview
    if (previewArea) {
        previewArea.innerHTML = result.parsedQuestions.map(q => `
            <div class="border border-slate-300 rounded-2xl overflow-hidden shadow-sm bg-white mb-4">
                <table class="w-full text-xs border-collapse">
                    <tbody>
                        <tr class="bg-amber-200/80 font-bold border-b border-slate-300">
                            <td class="w-16 p-2 border-r border-slate-300 text-center bg-amber-300/80 text-slate-800">TS</td>
                            <td class="p-2 font-semibold text-slate-800">${qbEscapeHtml(q.ts)}</td>
                        </tr>
                        <tr class="bg-amber-200/80 font-bold border-b border-slate-300">
                            <td class="p-2 border-r border-slate-300 text-center bg-amber-300/80 text-slate-800">KD</td>
                            <td class="p-2 font-semibold text-slate-800">${qbEscapeHtml(q.kd)}</td>
                        </tr>
                        <tr class="bg-amber-200/80 font-bold border-b border-slate-300">
                            <td class="p-2 border-r border-slate-300 text-center bg-amber-300/80 text-slate-800">KJ</td>
                            <td class="p-2 font-semibold text-slate-800">${qbEscapeHtml(q.kj)}</td>
                        </tr>
                        <tr class="bg-emerald-100/90 font-bold border-b border-slate-300">
                            <td class="p-2 border-r border-slate-300 text-center bg-emerald-200/90 text-emerald-900">ABS</td>
                            <td class="p-2">${qbEscapeHtml(q.abs || '')}</td>
                        </tr>
                        <tr class="bg-white border-b border-slate-300">
                            <td class="p-2 border-r border-slate-300 font-bold text-center align-top bg-slate-50 text-slate-700">${q.num}.</td>
                            <td class="p-2 font-semibold text-slate-900 leading-relaxed">${renderCbtTableCell(q.questionText)}${q.imageUrl ? `<img src="${qbSafeImageSrc(q.imageUrl)}" class="block mt-1 max-h-40 rounded-lg border object-contain" alt="Gambar Soal"/>` : ''}</td>
                        </tr>
                        ${(String(q.ts || '').toUpperCase().includes('ESY')) ? '' : `
                        <tr class="bg-white border-b border-slate-200">
                            <td class="p-2 border-r border-slate-300 font-bold text-center bg-slate-50 text-slate-700">A</td>
                            <td class="p-2 text-slate-800">${renderCbtTableCell(q.options.A || '')}${(q.optionImages || [])[0] ? `<img src="${qbSafeImageSrc((q.optionImages || [])[0])}" class="block mt-1 max-h-40 rounded-lg border object-contain" alt="Gambar Opsi A"/>` : ''}</td>
                        </tr>
                        <tr class="bg-white border-b border-slate-200">
                            <td class="p-2 border-r border-slate-300 font-bold text-center bg-slate-50 text-slate-700">B</td>
                            <td class="p-2 text-slate-800">${renderCbtTableCell(q.options.B || '')}${(q.optionImages || [])[1] ? `<img src="${qbSafeImageSrc((q.optionImages || [])[1])}" class="block mt-1 max-h-40 rounded-lg border object-contain" alt="Gambar Opsi B"/>` : ''}</td>
                        </tr>
                        <tr class="bg-white border-b border-slate-200">
                            <td class="p-2 border-r border-slate-300 font-bold text-center bg-slate-50 text-slate-700">C</td>
                            <td class="p-2 text-slate-800">${renderCbtTableCell(q.options.C || '')}${(q.optionImages || [])[2] ? `<img src="${qbSafeImageSrc((q.optionImages || [])[2])}" class="block mt-1 max-h-40 rounded-lg border object-contain" alt="Gambar Opsi C"/>` : ''}</td>
                        </tr>
                        <tr class="bg-white border-b ${optionCount >= 5 ? 'border-slate-200' : 'border-slate-300'}">
                            <td class="p-2 border-r border-slate-300 font-bold text-center bg-slate-50 text-slate-700">D</td>
                            <td class="p-2 text-slate-800">${renderCbtTableCell(q.options.D || '')}${(q.optionImages || [])[3] ? `<img src="${qbSafeImageSrc((q.optionImages || [])[3])}" class="block mt-1 max-h-40 rounded-lg border object-contain" alt="Gambar Opsi D"/>` : ''}</td>
                        </tr>`}
                        ${optionCount >= 5 && !String(q.ts || '').toUpperCase().includes('ESY') ? `
                        <tr class="bg-white border-b border-slate-300">
                            <td class="p-2 border-r border-slate-300 font-bold text-center bg-slate-50 text-slate-700">E</td>
                            <td class="p-2 text-slate-800">${renderCbtTableCell(q.options.E || '')}${(q.optionImages || [])[4] ? `<img src="${qbSafeImageSrc((q.optionImages || [])[4])}" class="block mt-1 max-h-40 rounded-lg border object-contain" alt="Gambar Opsi E"/>` : ''}</td>
                        </tr>
                        ` : ''}
                    </tbody>
                </table>
            </div>
        `).join('');

        // Render slot LaTeX langsung (tanpa auto-render & tanpa round-trip teks).
        qbRenderLatexSlots(previewArea);
    }

    showToast(`Berhasil mengkonversi ${result.parsedQuestions.length} paket soal!`, 'success');
}

function parseRawTextToCBTFormat(rawText, defaultTS = 'PG', defaultKD = '1.0.1', defaultKJ = 'A', autoMath = true, parseMode = 'auto', optionCount = 5) {
    if (!rawText || !rawText.trim()) return { text: '', parsedQuestions: [], optionCount };

    let lines = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    const parsedQuestions = [];

    // KEY_TABLE_V1: tabel kunci jawaban ("No | Jawaban" + baris
    // "1 | C | 11 | D | ...") dikenali SEBELUM parsing: pasangannya disimpan
    // ke keyTableMap, baris-barisnya dibuang supaya tidak menempel di teks
    // soal terakhir (dulu: semua kunci jadi 'A' bawaan dan isi tabel
    // menempel di soal 40). Kunci eksplisit per soal ("Kunci: B") tetap
    // menang atas tabel (diterapkan di pushQuestion mode auto). Pengaman:
    // hanya dipakai bila nomor-nomornya persis 1..M berurutan (M>=2) —
    // tabel isi biasa yang kebetulan berpasangan tidak ikut.
    const keyTableMap = {};
    {
        const cellsOf = (t) => t.replace(/^•\s*/, '').split('|').map((s) => s.trim());
        const isKeyHeader = (t) => {
            const c = cellsOf(t);
            return c.length >= 2 && c.length % 2 === 0 && c.every((x, idx) => (idx % 2 === 0 ? /^(No\.?|Nomor)$/i.test(x) : /^(Jawaban|Kunci|Jawab)$/i.test(x)));
        };
        const pairsOfRow = (t) => {
            const c = cellsOf(t);
            if (c.length < 2 || c.length % 2 !== 0) return null;
            const pairs = [];
            for (let k = 0; k < c.length; k += 2) {
                if (!/^\d+$/.test(c[k]) || !/^[A-Ea-e]$/.test(c[k + 1])) return null;
                pairs.push([Number(c[k]), c[k + 1].toUpperCase()]);
            }
            return pairs;
        };
        const isOneToM = (pairs) => {
            if (pairs.length < 2) return false;
            const nums = pairs.map(([n]) => n).sort((a, b) => a - b);
            for (let k = 0; k < nums.length; k++) if (nums[k] !== k + 1) return false;
            return true;
        };
        const kept = [];
        let idx = 0;
        while (idx < lines.length) {
            const t = lines[idx].trim();
            if (!isKeyHeader(t) && !pairsOfRow(t)) { kept.push(lines[idx]); idx++; continue; }
            let j = idx;
            const pairs = [];
            if (isKeyHeader(lines[j].trim())) j++;
            while (j < lines.length) {
                const p = pairsOfRow(lines[j].trim());
                if (!p) break;
                pairs.push(...p);
                j++;
            }
            if (pairs.length > 0 && isOneToM(pairs)) {
                pairs.forEach(([n, l]) => { keyTableMap[n] = l; });
                idx = j;
            } else {
                kept.push(lines[idx]);
                idx++;
            }
        }
        lines = kept;
    }

    if (parseMode === 'enter-essay') {
        // Mode Esay per-Enter (kunci di atas): setiap butir = 2 baris -
        // baris 1 = kunci jawaban (boleh diberi nomor), baris 2 = teks soal.
        let currentNum = 1;
        let expectKey = true;
        let pendKey = '', pendQ = '';

        const pushEssay = () => {
            if (!pendQ.trim() && !pendKey.trim()) return;
            let fq = pendQ.trim(), fk = pendKey.trim();
            if (autoMath) { fq = autoConvertMathToLatex(fq); fk = autoConvertMathToLatex(fk); }
            parsedQuestions.push({
                num: currentNum++,
                ts: defaultTS === 'PG' ? 'ESY' : defaultTS,
                kd: defaultKD,
                kj: fk || '-',
                abs: '',
                questionText: fq,
                options: { A: '', B: '', C: '', D: '', E: '' }
            });
            pendKey = ''; pendQ = ''; expectKey = true;
        };

        for (let i = 0; i < lines.length; i++) {
            const trimmed = lines[i].trim();
            if (!trimmed) continue;
            const numbered = trimmed.match(/^(?:Soal\s*)?(\d+)[\.\)\:\-]\s*(.*)$/i);
            let content = trimmed;
            if (numbered) {
                pushEssay();
                content = numbered[2].trim();
            }
            if (!content) continue;
            if (expectKey) { pendKey = content.replace(/^(?:kunci(?:\s+jawaban)?|jawaban)\s*[:=]\s*/i, '').trim(); expectKey = false; }
            else { pendQ = content; pushEssay(); }
        }
        pushEssay();
    } else if (parseMode === 'enter') {
        let currentNum = 1;
        let step = 0; // 0: Question, 1: A, 2: B, 3: C, 4: D, 5: E/KJ
        let qText = '', optA = '', optB = '', optC = '', optD = '', optE = '', kj = defaultKJ;

        function pushEnterQuestion() {
            if (!qText.trim()) return;

            let finalQText = qText.trim();
            let finalA = optA.trim();
            let finalB = optB.trim();
            let finalC = optC.trim();
            let finalD = optD.trim();
            let finalE = optE.trim();

            if (autoMath) {
                finalQText = autoConvertMathToLatex(finalQText);
                finalA = autoConvertMathToLatex(finalA);
                finalB = autoConvertMathToLatex(finalB);
                finalC = autoConvertMathToLatex(finalC);
                finalD = autoConvertMathToLatex(finalD);
                if (optionCount >= 5) finalE = autoConvertMathToLatex(finalE);
            }

            const opts = { A: finalA, B: finalB, C: finalC, D: finalD };
            if (optionCount >= 5) opts.E = finalE;

            parsedQuestions.push({
                num: currentNum++,
                ts: defaultTS,
                kd: defaultKD,
                kj: (/^[A-E]+$/i.test(String(kj || '')) ? String(kj).toUpperCase().trim() : String(kj || '').trim() || String(defaultKJ || '').trim()),
                abs: '',
                questionText: finalQText,
                options: opts
            });

            qText = ''; optA = ''; optB = ''; optC = ''; optD = ''; optE = ''; kj = defaultKJ;
            step = 0;
        }

        const keyRegex = /^\s*(?:Kunci|KJ|Jawaban|Kunci\s+Jawaban|Answer|Ans)\s*[:=]?\s*(.+)$/i;

        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const trimmed = line.trim();
            if (!trimmed) {
                if (step >= (optionCount === 4 ? 4 : 5)) {
                    pushEnterQuestion();
                }
                continue;
            }

            const keyMatch = trimmed.match(keyRegex);
            if (keyMatch) {
                const kv = keyMatch[1].trim();
                kj = /^[A-Ea-e]$/.test(kv) ? kv.toUpperCase() : kv;
                pushEnterQuestion();
                continue;
            }

            let cleanText = trimmed;
            cleanText = cleanText.replace(/^(?:Soal|No\.?)?\s*\d+[\.\)\:\-]\s*/i, '');
            cleanText = cleanText.replace(/^[A-Ea-e][\.\)\:\-]\s*/i, '');

            if (step === 0) {
                qText = cleanText;
                step = 1;
            } else if (step === 1) {
                optA = cleanText;
                step = 2;
            } else if (step === 2) {
                optB = cleanText;
                step = 3;
            } else if (step === 3) {
                optC = cleanText;
                step = 4;
            } else if (step === 4) {
                optD = cleanText;
                if (optionCount === 4) {
                    step = 5;
                } else {
                    step = 5; // Will hold option E in 5-option mode
                }
            } else if (step === 5) {
                if (optionCount === 4) {
                    if (/^[A-Da-d]$/i.test(trimmed)) {
                        kj = trimmed.toUpperCase();
                        pushEnterQuestion();
                    } else if (/^(?:Kunci|KJ)/i.test(trimmed)) {
                        const m = trimmed.match(/([A-Da-d])\s*$/i);
                        if (m) kj = m[1].toUpperCase(); else kj = trimmed.replace(/^(?:Kunci|KJ)\s*[:=]?\s*/i, '').trim();
                        pushEnterQuestion();
                    } else {
                        pushEnterQuestion();
                        qText = cleanText;
                        step = 1;
                    }
                } else {
                    if (/^[A-Ea-e]$/i.test(trimmed)) {
                        kj = trimmed.toUpperCase();
                        pushEnterQuestion();
                    } else if (/^(?:Kunci|KJ)/i.test(trimmed)) {
                        const m = trimmed.match(/([A-Ea-e])/i);
                        if (m) kj = m[1].toUpperCase();
                        pushEnterQuestion();
                    } else {
                        optE = cleanText;
                        step = 6;
                    }
                }
            } else if (step === 6) {
                if (/^[A-Ea-e]$/i.test(trimmed)) {
                    kj = trimmed.toUpperCase();
                    pushEnterQuestion();
                } else if (/^(?:Kunci|KJ)/i.test(trimmed)) {
                    const m = trimmed.match(/([A-Ea-e])\s*$/i);
                    if (m) kj = m[1].toUpperCase(); else kj = trimmed.replace(/^(?:Kunci|KJ)\s*[:=]?\s*/i, '').trim();
                    pushEnterQuestion();
                } else {
                    pushEnterQuestion();
                    qText = cleanText;
                    step = 1;
                }
            }
        }

        pushEnterQuestion();
    } else {
        // Smart Auto Mode
        let currentQuestion = null;
        let currentOptions = {};
        let currentKey = null;
        let currentNum = 1;
        let currentImageData = null;
        let currentOptionImages = {};

        function pushQuestion() {
            if (!currentQuestion || !currentQuestion.text.trim()) return;

            let qText = currentQuestion.text.trim();
            // Deteksi '#jawaban' / '#kunci' inline dalam teks soal (mode Esay):
            // teks sebelum penanda = soal, teks sesudahnya = kunci jawaban.
            const inlineAns = qText.match(/#\s*(?:jawaban|kunci(?:\s+jawaban)?)\s*[:=]?\s*([\s\S]+)$/i);
            if (inlineAns) {
                qText = qText.replace(/#\s*(?:jawaban|kunci(?:\s+jawaban)?)\s*[:=]?\s*([\s\S]+)$/i, '').trim();
                currentKey = inlineAns[1].trim();
                currentOptions = {};
                defaultTSInline = 'ESY';
            }
            let optA = currentOptions['A'] || '';
            let optB = currentOptions['B'] || '';
            let optC = currentOptions['C'] || '';
            let optD = currentOptions['D'] || '';
            let optE = currentOptions['E'] || '';

            // Opsi yang isinya hanya gambar diberi label teks ("Gambar A")
            // supaya kunci jawaban (teks opsi) dan penilaian tetap jalan.
            if (!optA.trim() && currentOptionImages['A']) optA = 'Gambar A';
            if (!optB.trim() && currentOptionImages['B']) optB = 'Gambar B';
            if (!optC.trim() && currentOptionImages['C']) optC = 'Gambar C';
            if (!optD.trim() && currentOptionImages['D']) optD = 'Gambar D';
            if (!optE.trim() && currentOptionImages['E']) optE = 'Gambar E';

            if (autoMath) {
                // Konversi per baris supaya rumus tidak "menyeberang" baris
                // ("berikut!\nMurid" ikut terbungkus LaTeX).
                qText = qText.split('\n').map((l) => autoConvertMathToLatex(l)).join('\n');
                optA = autoConvertMathToLatex(optA);
                optB = autoConvertMathToLatex(optB);
                optC = autoConvertMathToLatex(optC);
                optD = autoConvertMathToLatex(optD);
                if (optionCount >= 5) optE = autoConvertMathToLatex(optE);
            }

            const opts = { A: optA, B: optB, C: optC, D: optD };
            if (optionCount >= 5) opts.E = optE;

            const isEssayInline = defaultTSInline === 'ESY';
            // Soal PG tanpa satu pun opsi teks (mis. opsinya gambar) tidak
            // boleh menempelkan gambar opsi sebagai gambar batang soal.
            const hasTextOptions = ['A', 'B', 'C', 'D', 'E'].some(l => (currentOptions[l] || '').trim());
            const hasOptionSlots = Object.keys(currentOptions).length > 0;
            const imageOptions = /opsi berupa gambar/i.test(qText) || (hasOptionSlots && !hasTextOptions);
            parsedQuestions.push({
                num: currentNum,
                ts: isEssayInline ? 'ESY' : defaultTS,
                kd: defaultKD,
                kj: isEssayInline ? String(currentKey || '') : (/^[A-E]+$/i.test(String(currentKey || '')) ? String(currentKey).toUpperCase().trim() : String(currentKey || '').trim() || (keyTableMap[currentNum] || '') || String(defaultKJ || '').trim()),
                abs: '',
                imageUrl: (imageOptions && !isEssayInline && (defaultTS === 'PG' || defaultTS === 'PGX')) ? '' : (currentImageData || ''),
                questionText: qText,
                options: isEssayInline ? { A: '', B: '', C: '', D: '', E: '' } : opts,
                optionImages: isEssayInline ? [] : ['A', 'B', 'C', 'D', 'E'].map(l => currentOptionImages[l] || '')
            });
            defaultTSInline = null;

            currentNum++;
            currentQuestion = null;
            currentOptions = {};
            currentKey = null;
            currentImageData = null;
            currentOptionImages = {};
        }

        let defaultTSInline = null;
        const qNumRegex = /^(?:Soal|No\.?)?\s*(\d+)[\.\)\:\-\s]\s*(.*)/i;
        const optRegex = /^\s*[\(\[]?([A-Ea-e])[\.\)\:\-\s\]]\s*(.*)/;
        const keyRegex = /^\s*(?:Kunci|KJ|Jawaban|Kunci\s+Jawaban|Answer|Ans)\s*[:=]?\s*(.+)$/i;

        // Lewati kop/header sekolah sebelum soal pertama: baris tanpa awalan
        // nomor soal/opsi/kunci di AWAL dokumen (sebelum ada "1. ...") = header.
        let firstQuestionSeen = false;
        const headerSkip = /mata pelajaran|kelas\s*:|waktu\s*:|hari\s*:|tanggal\s*:|yayasan|madrasah|sekolah|evaluasi belajar|ujian|semester|tahun pelajaran|berilah tanda|petunjuk|kode pos|dilibas|alphabet/i;

        // Baris penunjuk ("Teks berikut untuk soal nomor 4–7.") membuka
        // kelompok soal berikut: bacaan setelahnya milik soal berikut.
        const pointerRegex = /^((teks|bacaan) berikut|gambar|perhatikan gambar berikut) untuk soal nomor/i;
        const pointerRange = (t) => {
            const m = t.match(/soal nomor\s*(\d+)\s*[–—-]\s*(\d+)/i);
            return m ? Math.max(1, Number(m[2]) - Number(m[1]) + 1) : 1;
        };
        let inPassage = false;
        let pendingPassage = [];
        let pendingImage = '';
        // Bacaan/gambar satu kelompok menempel ke SEMUA soal kelompok itu.
        let groupCount = 0;

        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const trimmed = line.trim();
            if (!trimmed) continue;
            // Baris penunjuk: tutup soal yang sedang berjalan, barisnya
            // dibuang, bacaan setelahnya dititipkan ke soal berikut.
            if (pointerRegex.test(trimmed)) {
                pushQuestion();
                groupCount = pointerRange(trimmed);
                pendingPassage = [];
                pendingImage = '';
                inPassage = true;
                continue;
            }
            if (inPassage && !qNumRegex.test(trimmed) && !optRegex.test(trimmed) && !keyRegex.test(trimmed) && !trimmed.startsWith('##IMG##') && !trimmed.startsWith('##OI##') && !/^\[Gambar/i.test(trimmed)) {
                pendingPassage.push(trimmed);
                continue;
            }
            if (!firstQuestionSeen) {
                if (qNumRegex.test(trimmed) && !headerSkip.test(trimmed)) {
                    firstQuestionSeen = true;
                } else if (headerSkip.test(trimmed) || !optRegex.test(trimmed) || !keyRegex.test(trimmed)) {
                    continue; // baris kop/instruksi sebelum soal pertama dibuang
                } else {
                    continue;
                }
            }

            if (trimmed.startsWith('##IMG##')) {
                if (inPassage) pendingImage = trimmed.slice(7).trim();
                else currentImageData = trimmed.slice(7).trim();
                continue;
            }

            // Gambar opsi ("##OI##A##<data>") dari assemble.
            const oiMatch = trimmed.match(/^##OI##([A-E])##(.*)$/);
            if (oiMatch) {
                currentOptionImages[oiMatch[1]] = oiMatch[2].trim();
                continue;
            }

            // Penanda gambar dari "Muat dari bank" (round-trip):
            // "[Gambar: <data>]" = gambar batang soal,
            // "[Gambar Opsi A: <data>]" = gambar opsi A.
            const oiTextMatch = trimmed.match(/^\[Gambar Opsi ([A-E]):\s*(.*?)\]\s*$/i);
            if (oiTextMatch) {
                currentOptionImages[oiTextMatch[1].toUpperCase()] = oiTextMatch[2].trim();
                continue;
            }
            const imgTextMatch = trimmed.match(/^\[Gambar:\s*(.*?)\]\s*$/i);
            if (imgTextMatch) {
                if (inPassage) pendingImage = imgTextMatch[1].trim();
                else currentImageData = imgTextMatch[1].trim();
                continue;
            }

            const keyMatch = trimmed.match(keyRegex);
            if (keyMatch) {
                const kv = keyMatch[1].trim();
                // PGX multi-kunci "A, B, D" -> "A,B,D"; huruf tunggal uppercase;
                // selain itu (kunci panjang/esay) dipertahankan apa adanya.
                const multi = kv.match(/[A-Ea-e](?:\s*[,;\/]\s*[A-Ea-e])+/);
                if (multi && /^[A-Ea-e](?:\s*[,;\/]\s*[A-Ea-e])+\s*$/.test(kv)) {
                    currentKey = kv.toUpperCase().split(/[;,\/]/).map(s => s.trim()).join(',');
                } else if (/^[A-Ea-e]$/.test(kv)) {
                    currentKey = kv.toUpperCase();
                } else {
                    currentKey = kv;
                }
                continue;
            }

            const qMatch = trimmed.match(qNumRegex);
            if (qMatch) {
                pushQuestion();
                let stemPrefix = '';
                if (groupCount > 0) {
                    if (pendingPassage.length) stemPrefix = pendingPassage.join('\n') + '\n';
                    if (pendingImage) currentImageData = pendingImage;
                    groupCount--;
                    if (groupCount === 0) { pendingPassage = []; pendingImage = ''; }
                }
                currentQuestion = {
                    num: parseInt(qMatch[1], 10) || currentNum,
                    text: stemPrefix + (qMatch[2] || '')
                };
                inPassage = false;
                continue;
            }

            const optMatch = trimmed.match(optRegex);
            if (optMatch && currentQuestion) {
                const letter = optMatch[1].toUpperCase();
                if (optionCount === 4 && letter === 'E') {
                    // Ignore option E if 4-option mode is selected
                } else {
                    currentOptions[letter] = optMatch[2] || '';
                }
                continue;
            }

            if (currentQuestion) {
                // Baris tabel ("• ...") adalah isi soal yang sedang
                // berjalan, bukan soal baru — tempel ke batang soal.
                if (trimmed.startsWith('• ')) {
                    currentQuestion.text += (currentQuestion.text ? '\n' : '') + trimmed;
                    continue;
                }
                const numOptions = Object.keys(currentOptions).length;
                if ((numOptions >= optionCount || currentKey) && !trimmed.match(optRegex) && !trimmed.match(keyRegex)) {
                    pushQuestion();
                    currentQuestion = {
                        num: currentNum,
                        text: trimmed
                    };
                } else if (numOptions === 0) {
                    currentQuestion.text += (currentQuestion.text ? '\n' : '') + trimmed;
                } else {
                    const keys = Object.keys(currentOptions);
                    const lastKey = keys[keys.length - 1];
                    currentOptions[lastKey] += (currentOptions[lastKey] ? ' ' : '') + trimmed;
                }
            } else {
                currentQuestion = {
                    num: 1,
                    text: trimmed
                };
            }
        }

        pushQuestion();
    }

    const outputLines = [];
    for (let i = 0; i < parsedQuestions.length; i++) {
        const q = parsedQuestions[i];
        outputLines.push(`TS\t${q.ts}`);
        outputLines.push(`KD\t${q.kd}`);
        outputLines.push(`KJ\t${q.kj}`);
        outputLines.push(`ABS\t`);
        outputLines.push(`${q.num}.\t${q.questionText}`);
        const isEsayRow = String(q.ts || '').toUpperCase().includes('ESY') || String(q.ts || '').toUpperCase() === 'URT' || String(q.ts || '').toUpperCase() === 'STJ';
        if (!isEsayRow) {
            outputLines.push(`A\t${q.options.A || ''}`);
            outputLines.push(`B\t${q.options.B || ''}`);
            outputLines.push(`C\t${q.options.C || ''}`);
            outputLines.push(`D\t${q.options.D || ''}`);
            if (optionCount >= 5) {
                outputLines.push(`E\t${q.options.E || ''}`);
            }
        }

        if (i < parsedQuestions.length - 1) {
            outputLines.push(''); // enter 1x
        }
    }

    return {
        text: outputLines.join('\n'),
        parsedQuestions,
        optionCount
    };
}

function switchConvertTab(tab) {
    const btnText = document.getElementById('tab-btn-text');
    const btnTable = document.getElementById('tab-btn-table');
    const contentText = document.getElementById('cvt-tab-content-text');
    const contentTable = document.getElementById('cvt-tab-content-table');

    if (tab === 'text') {
        btnText?.classList.add('bg-white', 'shadow-sm', 'text-indigo-700');
        btnText?.classList.remove('text-slate-600');
        btnTable?.classList.remove('bg-white', 'shadow-sm', 'text-indigo-700');
        btnTable?.classList.add('text-slate-600');
        contentText?.classList.remove('hidden');
        contentTable?.classList.add('hidden');
    } else {
        btnTable?.classList.add('bg-white', 'shadow-sm', 'text-indigo-700');
        btnTable?.classList.remove('text-slate-600');
        btnText?.classList.remove('bg-white', 'shadow-sm', 'text-indigo-700');
        btnText?.classList.add('text-slate-600');
        contentTable?.classList.remove('hidden');
        contentText?.classList.add('hidden');
    }
}

function copyConvertedTextToClipboard() {
    const outputTextarea = document.getElementById('cvt-output-text');
    if (!outputTextarea || !outputTextarea.value) {
        showToast('Belum ada hasil konversi untuk disalin.', 'error');
        return;
    }

    navigator.clipboard.writeText(outputTextarea.value).then(() => {
        showToast('Hasil convert berhasil disalin ke clipboard!', 'success');
    }).catch(err => {
        outputTextarea.select();
        document.execCommand('copy');
        showToast('Hasil convert disalin ke clipboard!', 'success');
    });
}

function downloadConvertedTextFile() {
    if (!currentConvertedData || !currentConvertedData.text) {
        showToast('Belum ada data hasil konversi.', 'error');
        return;
    }

    const blob = new Blob([currentConvertedData.text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Extraordinary_CBT_Template_${Date.now()}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('File template berhasil diunduh.', 'success');
}

function downloadConvertedWordDoc() {
    if (!currentConvertedData || !currentConvertedData.parsedQuestions || currentConvertedData.parsedQuestions.length === 0) {
        showToast('Belum ada data hasil konversi untuk diunduh.', 'error');
        return;
    }

    const questions = currentConvertedData.parsedQuestions;
    const optionCount = currentConvertedData.optionCount || 5;

    const tablesHtml = questions.map(q => `
        <table style="width: 100%; border-collapse: collapse; margin-bottom: 0px; page-break-inside: avoid; border: 1.5pt solid #94a3b8; mso-padding-alt: 4pt 6pt 4pt 6pt;">
            <tbody>
                <tr style="background-color: #fef08a; font-weight: bold; border-bottom: 1pt solid #cbd5e1;">
                    <td style="width: 60pt; padding: 4pt 6pt; border-right: 1pt solid #cbd5e1; text-align: center; background-color: #fde047; color: #1e293b; font-weight: bold; mso-para-margin: 0cm;">TS</td>
                    <td style="padding: 4pt 6pt; color: #1e293b; font-weight: bold; mso-para-margin: 0cm;">${qbEscapeHtml(q.ts)}</td>
                </tr>
                <tr style="background-color: #fef08a; font-weight: bold; border-bottom: 1pt solid #cbd5e1;">
                    <td style="width: 60pt; padding: 4pt 6pt; border-right: 1pt solid #cbd5e1; text-align: center; background-color: #fde047; color: #1e293b; font-weight: bold; mso-para-margin: 0cm;">KD</td>
                    <td style="padding: 4pt 6pt; color: #1e293b; font-weight: bold; mso-para-margin: 0cm;">${qbEscapeHtml(q.kd)}</td>
                </tr>
                <tr style="background-color: #fef08a; font-weight: bold; border-bottom: 1pt solid #cbd5e1;">
                    <td style="width: 60pt; padding: 4pt 6pt; border-right: 1pt solid #cbd5e1; text-align: center; background-color: #fde047; color: #1e293b; font-weight: bold; mso-para-margin: 0cm;">KJ</td>
                    <td style="padding: 4pt 6pt; color: #1e293b; font-weight: bold; mso-para-margin: 0cm;">${qbEscapeHtml(q.kj)}</td>
                </tr>
                <tr style="background-color: #d1fae5; font-weight: bold; border-bottom: 1pt solid #cbd5e1;">
                    <td style="width: 60pt; padding: 4pt 6pt; border-right: 1pt solid #cbd5e1; text-align: center; background-color: #a7f3d0; color: #064e3b; font-weight: bold; mso-para-margin: 0cm;">ABS</td>
                    <td style="padding: 4pt 6pt; color: #064e3b; mso-para-margin: 0cm;">${qbEscapeHtml(q.abs || '')}</td>
                </tr>
                <tr style="background-color: #ffffff; border-bottom: 1pt solid #cbd5e1;">
                    <td style="width: 60pt; padding: 4pt 6pt; border-right: 1pt solid #cbd5e1; font-weight: bold; text-align: center; vertical-align: top; background-color: #f8fafc; color: #334155; mso-para-margin: 0cm;">${q.num}.</td>
                    <td style="padding: 4pt 6pt; font-weight: 600; color: #0f172a; line-height: 1.4; mso-para-margin: 0cm;">${qbRenderQuestionText(q.questionText)}</td>
                </tr>
                ${String(q.ts || '').toUpperCase().includes('ESY') ? '' : `
                <tr style="background-color: #ffffff; border-bottom: 1pt solid #e2e8f0;">
                    <td style="width: 60pt; padding: 4pt 6pt; border-right: 1pt solid #cbd5e1; font-weight: bold; text-align: center; background-color: #f8fafc; color: #334155; mso-para-margin: 0cm;">A</td>
                    <td style="padding: 4pt 6pt; color: #334155; mso-para-margin: 0cm;">${qbEscapeHtml(q.options.A || '')}</td>
                </tr>
                <tr style="background-color: #ffffff; border-bottom: 1pt solid #e2e8f0;">
                    <td style="width: 60pt; padding: 4pt 6pt; border-right: 1pt solid #cbd5e1; font-weight: bold; text-align: center; background-color: #f8fafc; color: #334155; mso-para-margin: 0cm;">B</td>
                    <td style="padding: 4pt 6pt; color: #334155; mso-para-margin: 0cm;">${qbEscapeHtml(q.options.B || '')}</td>
                </tr>
                <tr style="background-color: #ffffff; border-bottom: 1pt solid #e2e8f0;">
                    <td style="width: 60pt; padding: 4pt 6pt; border-right: 1pt solid #cbd5e1; font-weight: bold; text-align: center; background-color: #f8fafc; color: #334155; mso-para-margin: 0cm;">C</td>
                    <td style="padding: 4pt 6pt; color: #334155; mso-para-margin: 0cm;">${qbEscapeHtml(q.options.C || '')}</td>
                </tr>
                <tr style="background-color: #ffffff; border-bottom: ${optionCount >= 5 ? '1pt solid #e2e8f0' : '1pt solid #cbd5e1'};">
                    <td style="width: 60pt; padding: 4pt 6pt; border-right: 1pt solid #cbd5e1; font-weight: bold; text-align: center; background-color: #f8fafc; color: #334155; mso-para-margin: 0cm;">D</td>
                    <td style="padding: 4pt 6pt; color: #334155; mso-para-margin: 0cm;">${qbEscapeHtml(q.options.D || '')}</td>
                </tr>
                ${optionCount >= 5 ? `
                <tr style="background-color: #ffffff; border-bottom: 1pt solid #cbd5e1;">
                    <td style="width: 60pt; padding: 4pt 6pt; border-right: 1pt solid #cbd5e1; font-weight: bold; text-align: center; background-color: #f8fafc; color: #334155; mso-para-margin: 0cm;">E</td>
                    <td style="padding: 4pt 6pt; color: #334155; mso-para-margin: 0cm;">${qbEscapeHtml(q.options.E || '')}</td>
                </tr>
                ` : ''}`}
            </tbody>
        </table>
        <p style="margin: 0 !important; padding: 0 !important; mso-para-margin: 0cm !important; mso-para-margin-top: 0cm !important; mso-para-margin-bottom: 0cm !important; height: 12pt; line-height: 12pt;">&nbsp;</p>
    `).join('');

    const fullDocHtml = `
        <html xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns:m="http://schemas.microsoft.com/office/2004/12/omml" xmlns="http://www.w3.org/TR/REC-html40">
        <head>
            <meta charset="utf-8">
            <title>Hasil Convert Extraordinary CBT</title>
            <!--[if gte mso 9]>
            <xml>
             <w:WordDocument>
              <w:View>Print</w:View>
              <w:Zoom>100</w:Zoom>
              <w:DoNotOptimizeForBrowser/>
             </w:WordDocument>
            </xml>
            <![endif]-->
            <style>
                @page { size: A4; margin: 1.5cm; }
                body, table, td, p, div, span {
                    font-family: 'Calibri', 'Segoe UI', Arial, sans-serif;
                    font-size: 10pt;
                    color: #1e293b;
                    line-height: 1.35;
                    margin: 0 !important;
                    padding: 0;
                    mso-para-margin: 0cm !important;
                    mso-para-margin-top: 0cm !important;
                    mso-para-margin-bottom: 0cm !important;
                    mso-line-height-rule: exactly;
                }
                p {
                    margin: 0 !important;
                    padding: 0 !important;
                    mso-para-margin: 0cm !important;
                    mso-para-margin-top: 0cm !important;
                    mso-para-margin-bottom: 0cm !important;
                }
                table {
                    width: 100%;
                    border-collapse: collapse;
                    margin-bottom: 0px;
                    page-break-inside: avoid;
                    border: 1.5pt solid #cbd5e1;
                    mso-yfti-tbllook: 1184;
                    mso-padding-alt: 4pt 6pt 4pt 6pt;
                }
                td {
                    border: 1pt solid #cbd5e1;
                    padding: 4pt 6pt;
                    font-size: 10pt;
                    vertical-align: top;
                    mso-para-margin: 0cm !important;
                }
            </style>
        </head>
        <body>
            <h3 style="font-family: Arial, sans-serif; font-size: 14pt; font-weight: bold; color: #0f172a; margin: 0 0 12pt 0 !important; mso-para-margin-bottom: 12pt !important;">Extraordinary CBT Question Template</h3>
            ${tablesHtml}
        </body>
        </html>
    `;

    const blob = new Blob(['\ufeff' + fullDocHtml], { type: 'application/msword' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Hasil_Convert_CBT_Tabel_${Date.now()}.doc`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('File Word Tabel CBT berhasil diunduh.', 'success');
}

function openImportConvertedToBankModal() {
    window._importBankCodeOptions = null; // QB_COLLECTIONS_V1: reset cache saringan grup
    if (!currentConvertedData || !currentConvertedData.parsedQuestions || currentConvertedData.parsedQuestions.length === 0) {
        showToast('Belum ada hasil konversi soal. Silakan konversi soal terlebih dahulu.', 'error');
        return;
    }

    const parsedQuestions = currentConvertedData.parsedQuestions;
    const allowedSubjects = getTeacherAllowedSubjects();
    const subjects = appState.subjects || [];
    const classes = appState.classes || [];
    let existingGroups = appState.questionBankGroups || [];

    if (appState.role === 'teacher') {
        const allowedIds = allowedSubjects.map(s => String(s.id));
        const filtered = existingGroups.filter(bg => allowedIds.includes(String(bg.subjectId)));
        if (filtered.length > 0) existingGroups = filtered;
    }

    const modal = document.getElementById('modal-container');
    if (!modal) return;

    modal.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-fade-in">
            <div class="bg-white w-full max-w-lg rounded-3xl shadow-2xl overflow-hidden border border-slate-100 flex flex-col max-h-[90vh]">
                <!-- Header -->
                <div class="p-5 bg-gradient-to-r from-emerald-600 to-teal-700 text-white flex justify-between items-center shrink-0">
                    <div class="flex items-center space-x-3">
                        <div class="p-2.5 bg-white/10 rounded-2xl">
                            <i class="fa-solid fa-file-import text-lg"></i>
                        </div>
                        <div>
                            <h3 class="font-bold text-base leading-tight">Import Hasil Convert ke Bank Soal</h3>
                            <p class="text-xs text-emerald-100 font-medium">Akan mengimpor <span class="font-bold underline">${parsedQuestions.length}</span> butir soal</p>
                        </div>
                    </div>
                    <button type="button" onclick="closeImportBankModal()" class="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition cursor-pointer">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>

                <!-- Form -->
                <form onsubmit="executeImportConvertedToBank(event)" class="p-6 overflow-y-auto space-y-5 text-xs sm:text-sm">
                    <!-- Choose Mode -->
                    <div>
                        <label class="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Tujuan Bank Soal</label>
                        <div class="grid grid-cols-2 gap-2">
                            <label id="lbl-mode-existing" class="flex items-center justify-center space-x-2 p-3 border-2 border-indigo-600 bg-indigo-50/60 rounded-2xl cursor-pointer transition">
                                <input type="radio" name="import-mode" value="existing" checked onchange="toggleImportBankMode('existing')" class="text-indigo-600 focus:ring-indigo-500 cursor-pointer">
                                <span class="font-bold text-indigo-950 text-xs">Pilih Bank Soal Ada</span>
                            </label>
                            <label id="lbl-mode-new" class="flex items-center justify-center space-x-2 p-3 border-2 border-slate-200 bg-white hover:bg-slate-50 rounded-2xl cursor-pointer transition">
                                <input type="radio" name="import-mode" value="new" onchange="toggleImportBankMode('new')" class="text-indigo-600 focus:ring-indigo-500 cursor-pointer">
                                <span class="font-bold text-slate-700 text-xs">+ Buat Kode Soal Baru</span>
                            </label>
                        </div>
                    </div>

                    <!-- Option 1: Existing Group -->
                    <div id="section-import-existing" class="space-y-2">
                        ${(appState.questionBankCollections || []).length > 0 ? `
                        <label class="block text-xs font-bold uppercase tracking-wider text-slate-600">Grup Bank Soal</label>
                        <select id="import-bank-collection-filter" onchange="filterImportBankCodesByCollection()" class="w-full px-4 py-3 bg-slate-50 border border-slate-300 rounded-2xl font-bold text-xs focus:ring-2 focus:ring-indigo-500 focus:bg-white transition">
                            <option value="">Semua Grup</option>
                            ${(appState.questionBankCollections || []).map(c => `<option value="${qbEscapeAttr(c.id)}">${qbEscapeHtml(c.name)}</option>`).join('')}
                            <option value="NONE">(Tanpa Grup)</option>
                        </select>` : ''}
                        <label class="block text-xs font-bold uppercase tracking-wider text-slate-600">Pilih Bank Soal / Kode Soal <span class="text-rose-500">*</span></label>
                        ${existingGroups.length === 0 ? `
                            <div class="p-3 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-800">
                                Belum ada Bank Soal tersimpan. Silakan pilih <b>"+ Buat Kode Soal Baru"</b> di atas.
                            </div>
                        ` : `
                            <select id="import-bank-code-existing" class="w-full px-4 py-3 bg-slate-50 border border-slate-300 rounded-2xl font-bold text-xs focus:ring-2 focus:ring-indigo-500 focus:bg-white transition">
                                ${existingGroups.map(bg => {
                                    const subj = subjects.find(s => String(s.id) === String(bg.subjectId));
                                    const cls = classes.find(c => String(c.id) === String(bg.classId));
                                    return `<option value="${qbEscapeAttr(bg.code)}" data-collection="${qbEscapeAttr(bg.collectionId || '')}">${qbEscapeHtml(bg.code)} - ${qbEscapeHtml(subj?.name || 'Umum')} (Kelas ${qbEscapeHtml(cls?.name || 'Semua')})</option>`;
                                }).join('')}
                            </select>
                        `}
                    </div>

                    <!-- Option 2: New Group Form -->
                    <div id="section-import-new" class="hidden space-y-3 p-4 bg-slate-50 rounded-2xl border border-slate-200">
                        <div>
                            <label class="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">Kode Soal Baru <span class="text-rose-500">*</span></label>
                            <input type="text" id="import-bank-code-new" value="${qbNextBankCode(appState.questionBankGroups, appState.questionBank)}" class="w-full px-4 py-2.5 bg-white border border-slate-300 rounded-xl font-mono text-xs font-bold focus:ring-2 focus:ring-indigo-500" placeholder="misal: MTK-X-PAS-2026" />
                        </div>
                        <div>
                            <label class="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">Mata Pelajaran <span class="text-rose-500">*</span></label>
                            <select id="import-bank-mapel" class="w-full px-4 py-2.5 bg-white border border-slate-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-indigo-500">
                                ${allowedSubjects.map(s => `<option value="${qbEscapeAttr(s.id)}">${qbEscapeHtml(s.name)}</option>`).join('')}
                            </select>
                        </div>
                        <div>
                            <label class="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">Kelas <span class="text-rose-500">*</span></label>
                            <select id="import-bank-kelas" class="w-full px-4 py-2.5 bg-white border border-slate-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-indigo-500">
                                ${(appState.classes || []).map(c => `<option value="${qbEscapeAttr(c.id)}">${qbEscapeHtml(c.name)}</option>`).join('')}
                            </select>
                        </div>
                        <div>
                            <label class="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">Grup Bank Soal</label>
                            <select id="import-bank-collection-new" class="w-full px-4 py-2.5 bg-white border border-slate-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-indigo-500">
                                <option value="">(Tanpa Grup)</option>
                                ${(appState.questionBankCollections || []).map(c => `<option value="${qbEscapeAttr(c.id)}">${qbEscapeHtml(c.name)}</option>`).join('')}
                            </select>
                        </div>
                    </div>

                    <!-- Action Buttons -->
                    <div class="flex justify-end items-center space-x-2 pt-3 border-t border-slate-100">
                        <button type="button" onclick="closeImportBankModal()" class="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-semibold transition cursor-pointer text-xs">
                            Batal
                        </button>
                        <button type="submit" id="btn-submit-import-bank" class="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold shadow-md transition flex items-center space-x-2 cursor-pointer text-xs">
                            <i class="fa-solid fa-cloud-arrow-up"></i>
                            <span>Proses Import ke Bank Soal</span>
                        </button>
                    </div>
                </form>
            </div>
        </div>
    `;
}

// QB_COLLECTIONS_V1: saring dropdown kode soal convert berdasarkan grup terpilih.
function filterImportBankCodesByCollection() {
    const filterSel = document.getElementById('import-bank-collection-filter');
    const codeSel = document.getElementById('import-bank-code-existing');
    if (!filterSel || !codeSel) return;
    if (!window._importBankCodeOptions) {
        window._importBankCodeOptions = Array.from(codeSel.options).map(o => ({
            value: o.value,
            text: o.textContent,
            collection: o.getAttribute('data-collection') || ''
        }));
    }
    const wanted = filterSel.value || '';
    const filtered = window._importBankCodeOptions.filter(o => {
        if (!wanted) return true;
        if (wanted === 'NONE') return !o.collection;
        return String(o.collection) === String(wanted);
    });
    codeSel.innerHTML = filtered.length > 0
        ? filtered.map(o => `<option value="${qbEscapeAttr(o.value)}" data-collection="${qbEscapeAttr(o.collection)}">${qbEscapeHtml(o.text)}</option>`).join('')
        : '<option value="">Tidak ada bank soal di grup ini</option>';
}

function toggleImportBankMode(mode) {
    const secExisting = document.getElementById('section-import-existing');
    const secNew = document.getElementById('section-import-new');
    const lblExisting = document.getElementById('lbl-mode-existing');
    const lblNew = document.getElementById('lbl-mode-new');
    const inputCodeNew = document.getElementById('import-bank-code-new');

    if (mode === 'existing') {
        secExisting?.classList.remove('hidden');
        secNew?.classList.add('hidden');
        if (inputCodeNew) inputCodeNew.required = false;

        lblExisting?.classList.add('border-indigo-600', 'bg-indigo-50/60', 'text-indigo-950');
        lblExisting?.classList.remove('border-slate-200', 'bg-white', 'hover:bg-slate-50');

        lblNew?.classList.remove('border-indigo-600', 'bg-indigo-50/60', 'text-indigo-950');
        lblNew?.classList.add('border-slate-200', 'bg-white', 'hover:bg-slate-50');
    } else {
        secExisting?.classList.add('hidden');
        secNew?.classList.remove('hidden');
        if (inputCodeNew) inputCodeNew.required = true;

        lblNew?.classList.add('border-indigo-600', 'bg-indigo-50/60', 'text-indigo-950');
        lblNew?.classList.remove('border-slate-200', 'bg-white', 'hover:bg-slate-50');

        lblExisting?.classList.remove('border-indigo-600', 'bg-indigo-50/60', 'text-indigo-950');
        lblExisting?.classList.add('border-slate-200', 'bg-white', 'hover:bg-slate-50');
    }
}

function closeImportBankModal() {
    closeModal();
}

async function executeImportConvertedToBank(e) {
    if (e) e.preventDefault();

    if (!currentConvertedData || !currentConvertedData.parsedQuestions || currentConvertedData.parsedQuestions.length === 0) {
        showToast('Tidak ada data hasil konversi untuk diimpor.', 'error');
        return;
    }

    const mode = document.querySelector('input[name="import-mode"]:checked')?.value || 'existing';
    const parsedQuestions = currentConvertedData.parsedQuestions;
    const optionCount = currentConvertedData.optionCount || 5;

    let targetCode = '';
    let targetSubjectId = '';
    let targetClassId = '';

    if (mode === 'existing') {
        const codeSelect = document.getElementById('import-bank-code-existing');
        targetCode = codeSelect?.value || '';

        if (!targetCode) {
            showToast('Silakan pilih Bank Soal yang sudah ada atau pilih "Buat Kode Soal Baru".', 'error');
            return;
        }

        const group = (appState.questionBankGroups || []).find(bg => String(bg.code) === String(targetCode));
        targetSubjectId = group ? group.subjectId : (appState.subjects[0]?.id || '');
        targetClassId = group ? group.classId : (appState.classes[0]?.id || '');
    } else {
        targetCode = (document.getElementById('import-bank-code-new')?.value || '').trim();
        targetSubjectId = document.getElementById('import-bank-mapel')?.value || (appState.subjects[0]?.id || '');
        targetClassId = document.getElementById('import-bank-kelas')?.value || (appState.classes[0]?.id || '');

        if (!targetCode) {
            showToast('Kode soal baru wajib diisi.', 'error');
            return;
        }

        // QB_ORPHAN_ADOPT_V1: samakan cek kembar dengan modal bank soal
        // (tanpa spasi & huruf besar-kecil) — "mtk-1" adalah bank "MTK-1"
        // yang sama, bukan bank baru.
        let group = (appState.questionBankGroups || []).find(bg => qbNormCode(bg.code) === qbNormCode(targetCode));
        if (group) {
            targetCode = group.code;
            targetSubjectId = group.subjectId;
            targetClassId = group.classId;
        } else {
            // Bank berkode ini akan mengadopsi soal yatim berkode sama —
            // minta konfirmasi dulu.
            const adoptOrphans = qbOrphansWithCode(appState.questionBank, appState.questionBankGroups, targetCode);
            if (adoptOrphans.length > 0 && window.__cvtAdoptConfirmedCode !== qbNormCode(targetCode)) {
                showConfirmModal(`Ada ${adoptOrphans.length} soal yatim berkode "${targetCode}" (bank soalnya sudah terhapus). Soal itu akan langsung masuk ke bank soal ini. Lanjutkan impor?`, () => {
                    window.__cvtAdoptConfirmedCode = qbNormCode(targetCode);
                    executeImportConvertedToBank();
                });
                return;
            }
            window.__cvtAdoptConfirmedCode = null;
            group = { id: 'BG' + Date.now(), code: targetCode, subjectId: targetSubjectId, classId: targetClassId, collectionId: document.getElementById('import-bank-collection-new')?.value || '', ...qbCurrentTenantTag() }; // QB_COLLECTIONS_V1
            let serverRejected = null;
            try {
                const res = await fetch('/api/question-bank-groups', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(group)
                });
                const payload = await res.json().catch(() => null);
                if (!res.ok) serverRejected = (payload && payload.message) || 'Gagal membuat bank soal di server.';
                else if (payload && payload.group) group = payload.group;
            } catch (err) {}
            if (serverRejected) {
                showToast(serverRejected, 'error');
                if (typeof syncKeyFromServer === 'function') await syncKeyFromServer('questionBankGroups');
                return;
            }
            appState.questionBankGroups.push(group);
            saveState('questionBankGroups');
        }
    }

    // Convert parsed questions to Bank Soal objects
    const newQuestions = [];
    parsedQuestions.forEach((q, idx) => {
        const isEssay = (q.ts || '').toUpperCase().includes('ESY') || (q.ts || '').toUpperCase().includes('ESSAY');

        const opts = [];
        if (q.options) {
            if (q.options.A !== undefined) opts.push(q.options.A);
            if (q.options.B !== undefined) opts.push(q.options.B);
            if (q.options.C !== undefined) opts.push(q.options.C);
            if (q.options.D !== undefined) opts.push(q.options.D);
            if (optionCount >= 5 && q.options.E !== undefined) opts.push(q.options.E);
        }

        const kjLetter = (q.kj || 'A').toUpperCase().trim();
        let answerVal = kjLetter;
        if (q.options && q.options[kjLetter] !== undefined) {
            answerVal = q.options[kjLetter];
        }

        const optImgs = [];
        if (q.optionImages) {
            ['A', 'B', 'C', 'D', 'E'].forEach((l, i) => {
                if (i < opts.length) optImgs.push(q.optionImages[i] || '');
            });
        }

        const newQObj = {
            id: 'Q_' + Date.now() + '_' + idx + '_' + Math.random().toString(36).substr(2, 4),
            code: targetCode,
            subjectId: targetSubjectId,
            classId: targetClassId,
            type: isEssay ? 'essay' : 'mc',
            // QB_ENTITY_DECODE_V1: simpan teks bersih (tanpa entitas HTML) supaya
            // "&" matriks tidak berubah jadi "&amp;" di penyimpanan.
            question: qbDecodeLegacyEntities(q.questionText || ''),
            imageUrl: q.imageUrl || '',
            options: isEssay ? [] : opts.map(o => qbDecodeLegacyEntities(o)),
            optionImages: isEssay ? [] : optImgs,
            answer: qbDecodeLegacyEntities(answerVal),
            explanation: ''
        };

        appState.questionBank.push(newQObj);
        newQuestions.push(newQObj);
    });

    const importedIds = new Set(newQuestions.map(q => String(q.id)));
    try {
        const response = await fetch('/api/questions/batch', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            // Batch endpoint keeps legacy replace-list semantics offline, so send the full current bank.
            body: JSON.stringify(appState.questionBank || [])
        });
        if (!response.ok) {
            let message = 'Gagal menyimpan hasil import ke server.';
            try {
                const payload = await response.json();
                if (payload?.message) message = String(payload.message);
            } catch (_) {}
            throw new Error(message);
        }
        saveState('questionBank');
    } catch (err) {
        appState.questionBank = (appState.questionBank || []).filter(q => !importedIds.has(String(q?.id || '')));
        showToast(err?.message || 'Gagal menyimpan hasil import ke Bank Soal.', 'error');
        return;
    }

    closeModal();
    showToast(`Berhasil mengimpor ${newQuestions.length} butir soal ke Bank Soal (${targetCode})!`, 'success');

    appState.activeBankGroupCode = targetCode;
    const viewContainer = document.getElementById('view-container');
    if (viewContainer) {
        renderQuestionBankModule(viewContainer);
    }
}

function extractTextAndImagesFromNode(node) {
    if (!node) return '';
    let result = '';

    function walk(child) {
        if (!child) return;
        if (child.nodeType === Node.TEXT_NODE) {
            result += child.textContent;
        } else if (child.nodeType === Node.ELEMENT_NODE) {
            const tagName = child.tagName.toLowerCase();
            if (tagName === 'img') {
                const src = child.getAttribute('src');
                if (src) {
                    const alt = child.getAttribute('alt') || '';
                    result += ` <img src="${src}" alt="${alt}" style="max-width: 100%; height: auto; display: inline-block; margin: 4px 0;" /> `;
                }
            } else if (tagName === 'br') {
                result += '\n';
            } else if (['p', 'div', 'tr', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(tagName)) {
                for (const grandChild of child.childNodes) {
                    walk(grandChild);
                }
                result += '\n';
            } else {
                for (const grandChild of child.childNodes) {
                    walk(grandChild);
                }
            }
        }
    }

    walk(node);
    return result;
}

function parseWordHtmlToText(html) {
    if (!html) return '';

    const temp = document.createElement('div');
    temp.innerHTML = html;

    const tables = temp.querySelectorAll('table');
    if (tables.length > 0) {
        const textParts = [];
        tables.forEach(table => {
            const rows = table.querySelectorAll('tr');
            let qNum = '', qText = '', optA = '', optB = '', optC = '', optD = '', optE = '', kj = '';
            let isCbtTable = false;

            rows.forEach(row => {
                const cells = Array.from(row.querySelectorAll('td, th')).map(c => extractTextAndImagesFromNode(c).trim());
                if (cells.length >= 2) {
                    const col1 = cells[0].toUpperCase();
                    const col2 = cells[1];

                    if (['TS', 'KD', 'ABS'].includes(col1)) {
                        isCbtTable = true;
                    } else if (col1 === 'KJ') {
                        isCbtTable = true;
                        kj = col2;
                    } else if (/^\d+[\.\)]?$/.test(col1) || col1.endsWith('.')) {
                        isCbtTable = true;
                        qNum = col1.replace(/\D/g, '');
                        qText = col2;
                    } else if (['A', 'B', 'C', 'D', 'E'].includes(col1)) {
                        isCbtTable = true;
                        if (col1 === 'A') optA = col2;
                        if (col1 === 'B') optB = col2;
                        if (col1 === 'C') optC = col2;
                        if (col1 === 'D') optD = col2;
                        if (col1 === 'E') optE = col2;
                    }
                }
            });

            if (isCbtTable && qText) {
                let block = `${qNum || '1'}. ${qText}`;
                if (optA) block += `\nA. ${optA}`;
                if (optB) block += `\nB. ${optB}`;
                if (optC) block += `\nC. ${optC}`;
                if (optD) block += `\nD. ${optD}`;
                if (optE) block += `\nE. ${optE}`;
                if (kj) block += `\nKunci: ${kj}`;
                textParts.push(block);
            } else {
                // Baris tabel biasa diawali '• ' supaya tidak dikira
                // nomor soal baru ("1. Pneumonia") oleh parser teks.
                rows.forEach(r => {
                    const cellTexts = Array.from(r.querySelectorAll('td, th')).map(c => extractTextAndImagesFromNode(c).trim()).join(' | ');
                    if (cellTexts) textParts.push('• ' + cellTexts);
                });
            }
        });

        temp.querySelectorAll('table').forEach(t => t.remove());
        const otherText = extractTextAndImagesFromNode(temp);
        if (otherText.trim()) {
            textParts.unshift(otherText.trim());
        }

        return textParts.join('\n\n');
    }

    const fullText = extractTextAndImagesFromNode(temp);
    return fullText.replace(/\n{3,}/g, '\n\n').trim();
}


// ===== OMML (Word Equation) -> LaTeX converter =====
// Word menyimpan persamaan sebagai m:oMath (OMML). Mammoth membuangnya,
// jadi kita baca word/document.xml langsung via JSZip dan konversi sendiri.
function ommlToLatex(node) {
    if (!node) return '';
    const children = Array.from(node.childNodes || []);
    let out = '';
    for (const ch of children) {
        if (ch.nodeType === 3) { out += ch.nodeValue || ''; continue; }
        if (ch.nodeType !== 1) continue;
        const rawTag = ch.nodeName.replace(/^m:/, '');
        const tag = rawTag;
        const tagLower = rawTag.toLowerCase();
        if (tagLower === 't') { out += ch.textContent || ''; continue; }
        if (tagLower === 'r') { out += ommlToLatexInnerRuns(ch); continue; }
        if (tagLower === 'f') { // fraction
            const num = ch.getElementsByTagName('m:num')[0];
            const den = ch.getElementsByTagName('m:den')[0];
            out += `\\frac{${ommlToLatex(num)}}{${ommlToLatex(den)}}`;
            continue;
        }
        if (tagLower === 'ssup') {
            const base = (Array.from(ch.childNodes || []).find(c => c.nodeType === 1 && (c.nodeName || '').toLowerCase().replace('m:', '') === 'e'));
            const sup = ch.getElementsByTagName('m:sup')[0];
            out += `{${ommlToLatex(base)}}^{${ommlToLatex(sup)}}`;
            continue;
        }
        if (tagLower === 'ssub') {
            const base = (Array.from(ch.childNodes || []).find(c => c.nodeType === 1 && (c.nodeName || '').toLowerCase().replace('m:', '') === 'e'));
            const sub = ch.getElementsByTagName('m:sub')[0];
            out += `{${ommlToLatex(base)}}_{${ommlToLatex(sub)}}`;
            continue;
        }
        if (tagLower === 'rad') {
            const deg = ch.getElementsByTagName('m:deg')[0];
            const e = ch.getElementsByTagName('m:e')[0];
            const degLatex = ommlToLatex(deg).trim();
            out += degLatex && degLatex !== '2' ? `\\sqrt[${degLatex}]{${ommlToLatex(e)}}` : `\\sqrt{${ommlToLatex(e)}}`;
            continue;
        }
                        if (tagLower === 'd') { // delimiter — hanya m:e LANGSUNG (hindari duplikasi nested)
            const begChr = ch.getElementsByTagName('m:begChr')[0]?.getAttribute('m:val') || '(';
            const endChr = ch.getElementsByTagName('m:endChr')[0]?.getAttribute('m:val') || ')';
            const inner = Array.from(ch.getElementsByTagName('m:e')).filter(e => e.parentNode === ch).map(e => ommlToLatex(e)).join(', ');
            out += wrapMathDelim(begChr, endChr, inner);
            continue;
        }
        if (tagLower === 'm') { // matrix — hanya baris m:mr LANGSUNG
            const rows = Array.from(ch.getElementsByTagName('m:mr')).filter(mr => mr.parentNode === ch).map(mr =>
                Array.from(mr.getElementsByTagName('m:e')).filter(e => e.parentNode === mr).map(e => ommlToLatex(e).trim()).join(' & ')
            );
            out += `\\begin{matrix}${rows.join('\\\\')}\\end{matrix}`;
            continue;
        }
if (tagLower === 'e') { out += ommlToLatex(ch); continue; }
        if (tagLower === 'func') {
            // fungsi: pisahkan nama fungsi dari argumennya (sin x, cos x, log x)
            const fNameEl = ch.getElementsByTagName('m:fName')[0];
            const eEl = Array.from(ch.childNodes || []).find(c => c.nodeType === 1 && (c.nodeName || '').toLowerCase().replace('m:', '') === 'e');
            const fnName = fNameEl ? ommlToLatex(fNameEl).trim() : '';
            const arg = eEl ? ommlToLatex(eEl) : '';
            out += `${fnName}(${arg.trim()})`;
            continue;
        }
        if (tagLower === 'fname') { out += ommlToLatex(ch); continue; }
        if (tagLower === 'ssubsup') {
            // x_1^2 (sub & sup sekaligus)
            const eEl = ch.getElementsByTagName('m:e')[0];
            const subEl = ch.getElementsByTagName('m:sub')[0];
            const supEl = ch.getElementsByTagName('m:sup')[0];
            const base = eEl ? ommlToLatex(eEl).trim() : '';
            const sub = subEl ? ommlToLatex(subEl).trim() : '';
            const sup = supEl ? ommlToLatex(supEl).trim() : '';
            out += `${base}_{${sub}}^{${sup}}`;
            continue;
        }
        if (tagLower === 'spre') {
            // presubscript: _n P^k
            const eEl = ch.getElementsByTagName('m:e')[0];
            const subEl = ch.getElementsByTagName('m:sub')[0];
            const supEl = ch.getElementsByTagName('m:sup')[0];
            const base = eEl ? ommlToLatex(eEl).trim() : '';
            const sub = subEl ? ommlToLatex(subEl).trim() : '';
            const sup = supEl ? ommlToLatex(supEl).trim() : '';
            out += `${sub ? `_{${sub}}` : ''}${base}${sup ? `^{${sup}}` : ''}`;
            continue;
        }
        if (tagLower === 'limlow' || tagLower === 'limupp') {
            const eEl = ch.getElementsByTagName('m:e')[0];
            const limEl = ch.getElementsByTagName('m:lim')[0];
            const base = eEl ? ommlToLatex(eEl).trim() : '';
            const lim = limEl ? ommlToLatex(limEl).trim() : '';
            out += tagLower === 'limlow' ? `${base}_{${lim}}` : `${base}^{${lim}}`;
            continue;
        }
        if (tagLower === 'bar') {
            const eEl = ch.getElementsByTagName('m:e')[0];
            out += `\\overline{${(eEl ? ommlToLatex(eEl) : '').trim()}}`;
            continue;
        }
        if (tagLower === 'acc') {
            const chrEl = ch.getElementsByTagName('m:chr')[0];
            const chr = (chrEl?.getAttribute('m:val') || '^');
            const accMap = { '^': '\\hat', '~': '\\tilde', '¯': '\\bar', '→': '\\vec', '⃗': '\\vec', '̇': '\\dot', '̈': '\\ddot' };
            const eEl = ch.getElementsByTagName('m:e')[0];
            out += `${accMap[chr] || '\\hat'}{${(eEl ? ommlToLatex(eEl) : '').trim()}}`;
            continue;
        }
        if (tagLower === 'groupchr') {
            const chrEl = ch.getElementsByTagName('m:chr')[0];
            const chr = chrEl?.getAttribute('m:val') || '';
            const eEl = ch.getElementsByTagName('m:e')[0];
            const inner = (eEl ? ommlToLatex(eEl) : '').trim();
            if (chr === '⏞' || chr === '⏟') {
                const cmd = chr === '⏞' ? '\\overbrace' : '\\underbrace';
                out += `${cmd}{${inner}}`;
            } else {
                out += inner; // karakter gabungan lain (mis. pembagi pecahan bersusun) diabaikan
            }
            continue;
        }
        if (tagLower === 'eqarr') {
            // susunan persamaan (sistem persamaan) -> \begin{cases}
            const rows = Array.from(ch.childNodes || [])
                .filter(c => c.nodeType === 1 && (c.nodeName || '').toLowerCase().replace('m:', '') === 'e')
                .map(c => ommlToLatex(c).trim()).filter(Boolean);
            out += `\\begin{cases}${rows.join(' \\\\ ')}\\end{cases}`;
            continue;
        }
        if (tagLower === 'borderbox' || tagLower === 'box' || tagLower === 'phant' || tag === 'argPr' || tag === 'ctrlPr') {
            if (tagLower === 'phant') { out += ommlToLatex(ch); continue; }
            const eEl = ch.getElementsByTagName('m:e')[0];
            out += (eEl ? ommlToLatex(eEl) : ommlToLatex(ch));
            continue;
        }
        if (tagLower === 'nary') {
            const chrEl = ch.getElementsByTagName('m:chr')[0];
            const chr = chrEl?.getAttribute('m:val') || '∫';
            const sub = ch.getElementsByTagName('m:sub')[0];
            const sup = ch.getElementsByTagName('m:sup')[0];
            const e = ch.getElementsByTagName('m:e')[0];
            const symMap = { '∑': '\\sum', '∏': '\\prod', '∫': '\\int' };
            let s = (symMap[chr] || chr);
            if (sub) s += `_{${ommlToLatex(sub).trim()}}`;
            if (sup) s += `^{${ommlToLatex(sup).trim()}}`;
            out += `${s} ${ommlToLatex(e)}`;
            continue;
        }
        out += ommlToLatex(ch);
    }
    return out;
}
function ommlToLatexInnerRuns(r) {
    let s = '';
    for (const ch of Array.from(r.childNodes || [])) {
        if (ch.nodeType === 3) s += ch.nodeValue || '';
        else if (ch.nodeType === 1 && ch.nodeName.toLowerCase().endsWith(':t')) s += ch.textContent || '';
        else if (ch.nodeType === 1) s += ommlToLatexInnerRuns(ch);
    }
    // OMML_TEXT_SPACES_V1: run teks biasa Word (m:nor / m:sty p) adalah
    // teks tegak, bukan variabel — bungkus \text{} supaya spasinya utuh
    // saat dirender KaTeX (mis. "Diketahui", satuan "m").
    const rPr = Array.from(r.childNodes || []).find(c => c.nodeType === 1 && c.nodeName.toLowerCase().endsWith(':rpr'));
    if (rPr && s && /^[A-Za-z][A-Za-z ]*$/.test(s.trim())) {
        const isPlain = rPr.getElementsByTagName('m:nor').length > 0 ||
            Array.from(rPr.getElementsByTagName('m:sty')).some(el => (el.getAttribute('m:val') || '') === 'p');
        if (isPlain) return `\\text{${s}}`;
    }
    return s;
}
function wrapMathDelim(beg, end, inner) {
    if (beg === '[' || end === ']') return `\\left[${inner}\\right]`;
    if (beg === '{' || end === '}') return `\\left\\{${inner}\\right\\}`;
    if (beg === '(' || end === ')') return `\\left(${inner}\\right)`;
    if (beg === '|' || end === '|') return `\\left|${inner}\\right|`;
    if (beg === '' && end === '') return inner;
    return `${beg === '(' ? '(' : beg}${inner}${end === ')' ? ')' : end}`;
}
// Matrix dibungkus kurung [ ] dari m:d -> bmatrix
function ommlMathToLatex(oMathEl) {
    let latex = ommlToLatex(oMathEl).replace(/\s+/g, ' ').trim();
    // Ganti \left[X\begin{matrix}...\right] -> \begin{Xmatrix}... via string ops (bebas risiko escape regex)
    const BS = String.fromCharCode(92); // backslash
    const pairs = [
        [BS + 'left[' + BS + 'begin{matrix}', BS + 'end{matrix}' + BS + 'right]', 'bmatrix'],
        [BS + 'left(' + BS + 'begin{matrix}', BS + 'end{matrix}' + BS + 'right)', 'pmatrix'],
        [BS + 'left|' + BS + 'begin{matrix}', BS + 'end{matrix}' + BS + 'right|', 'vmatrix'],
    ];
    for (const [openTok, closeTok, env] of pairs) {
        while (latex.includes(openTok)) {
            const a = latex.indexOf(openTok);
            const b = latex.indexOf(closeTok, a);
            if (b < 0) break;
            const body = latex.slice(a + openTok.length, b);
            latex = latex.slice(0, a) + BS + 'begin{' + env + '}' + body + BS + 'end{' + env + '}' + latex.slice(b + closeTok.length);
        }
    }
    // OMML_TEXT_SPACES_V1: kata/satuan di dalam equation jadi \text{}
    // supaya tidak menempel saat dirender KaTeX.
    return latexTextifyWords(latex);
}
window.ommlMathToLatex = ommlMathToLatex;

// ===== Ekstraksi docx lengkap dengan persamaan =====
async function extractDocxTextWithMath(file) {
    const JSZipMod = window.JSZip || (await import('jszip')).default;
    const JSZip = JSZipMod.default || JSZipMod;
    const zip = await JSZip.loadAsync(file);
    const docXml = await zip.file('word/document.xml').async('string');
    let numFmtMap = {};
    try {
        const nx = await zip.file('word/numbering.xml').async('string');
        const num2abs = {};
        (nx.match(/<w:num w:numId="\d+"[^>]*><w:abstractNumId w:val="\d+"\/>/g) || []).forEach(s => {
            const nm = s.match(/numId="(\d+)"/), am = s.match(/abstractNumId w:val="(\d+)"/);
            if (nm && am) num2abs[nm[1]] = am[1];
        });
        const absRe = /<w:abstractNum w:abstractNumId="\d+"[\s\S]*?<\/w:abstractNum>/g;
        let amatch;
        const absCache = {};
        while ((amatch = absRe.exec(nx))) {
            const aid = amatch[0].match(/abstractNumId="(\d+)"/)[1];
            const l0 = amatch[0].match(/<w:lvl w:ilvl="0"[\s\S]*?<w:numFmt w:val="([a-zA-Z]+)"/);
            absCache[aid] = l0 ? l0[1] : null;
        }
        Object.keys(num2abs).forEach(k => { numFmtMap[k] = absCache[num2abs[k]] || null; });
    } catch (e) { /* tanpa numbering.xml pun tetap jalan */ }

    // peta rId -> file media (gambar) untuk ekstraksi gambar soal
    const ridMap = {};
    const mediaMime = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp' };
    try {
        const relsXml = await zip.file('word/_rels/document.xml.rels').async('string');
        (relsXml.match(/<Relationship [^>]*>/g) || []).forEach(s => {
            const id = s.match(/Id="(rId\d+)"/), t = s.match(/Target="([^"]+)"/);
            if (id && t && /media\//.test(t[1])) ridMap[id[1]] = t[1];
        });
    } catch (e) {}
    const loadMediaDataUrl = async (rid) => {
        const target = ridMap[rid];
        if (!target) return null;
        const path = target.startsWith('/') ? target.slice(1) : ('word/' + target);
        const f = zip.file(path) || zip.file(target);
        if (!f) return null;
        const ext = (path.split('.').pop() || '').toLowerCase();
        if (!mediaMime[ext]) return null; // emf/wmf tidak bisa ditampilkan
        try {
            const b64 = await f.async('base64');
            return 'data:' + mediaMime[ext] + ';base64,' + b64;
        } catch (e) { return null; }
    };

    const parser = new DOMParser();
    const doc = parser.parseFromString(docXml, 'application/xml');
    const lines = [];
    // Paragraf diproses dalam urutan dokumen (bukan semua w:p sekaligus)
    // supaya tabel tetap pada posisinya dan tidak tercampur dengan soal.
    const processPara = async (pEl) => {
        // nomor daftar (decimal=soal, lowerLetter=pilihan)
        let fmt = null;
        try {
            const numPr = pEl.getElementsByTagName('w:numPr')[0];
            if (numPr) {
                const numIdEl = numPr.getElementsByTagName('w:numId')[0];
                const numId = numIdEl?.getAttribute('w:val');
                if (numId) fmt = numFmtMap[numId] || null;
            }
        } catch (e) {}
        // bangun teks paragraf berurutan, equation dikonversi inline
        let text = '';
        const walk = (node) => {
            for (const ch of Array.from(node.childNodes || [])) {
                const nm = ch.nodeName ? ch.nodeName.toLowerCase() : '';
                if (nm === 'm:omath' || nm === 'm:omathpara') {
                    const latex = ommlMathToLatex(ch);
                    if (latex) text += ` \\(${latex}\\) `;
                } else if (nm === 'w:t') {
                    text += ch.textContent || '';
                } else if (nm === 'w:tab') {
                    text += ' ';
                } else if (ch.childNodes && ch.childNodes.length) {
                    walk(ch);
                }
            }
        };
        // gambar di dalam paragraf (soal bergambar)
        const blipEls = Array.from(pEl.getElementsByTagName('a:blip') || []);
        walk(pEl);
        text = text.replace(/\s+/g, ' ').trim();
        if (!text && !blipEls.length) return;
        // Nomor/opsi yang DIKETIK manual ("1. ...", "a. ...", "(a) ...") —
        // tanpa penomoran otomatis Word — dikenali dari teksnya sendiri.
        // Tanpa ini, seluruh dokumen dianggap satu blok dan batang soal
        // malah dirakit jadi opsi (soal jadi kosong).
        const typedQ = text.match(/^(\d{1,3})[\.\)]\s+(.*)$/);
        const typedO = !typedQ && text.match(/^[\(\[]?([A-Ea-e])[\.\)\]]\s+(.*)$/);
        const isOptPara = fmt === 'lowerLetter' || fmt === 'upperLetter' || typedO;
        if (fmt === 'decimal' || typedQ) {
            const body = typedQ ? typedQ[2] : text;
            if (body) lines.push('##Q## ' + body);
        } else if (isOptPara) {
            const body = typedO ? typedO[2] : text;
            // Opsi yang isinya hanya gambar tetap butuh baris ##O## (kosong)
            // supaya gambar setelahnya bisa dipetakan ke huruf opsi ini.
            lines.push('##O## ' + body);
        } else if (text) lines.push(text);
        // Gambar dipancarkan SETELAH baris soalnya/opsi-nya, supaya gambar
        // opsi gambar menempel ke opsi yang baru saja dibaca, bukan ke
        // batang soal.
        for (const blip of blipEls) {
            const rid = blip.getAttribute('r:embed') || blip.getAttribute('r:link');
            if (!rid) continue;
            const dataUrl = await loadMediaDataUrl(rid);
            if (dataUrl) lines.push('##IMG##' + dataUrl);
        }
    };
    // Isi tabel BUKAN soal/opsi baru: baris tabel dipertahankan sebagai
    // isi soal ("• sel1 | sel2") supaya "1. Pneumonia" di dalam tabel
    // tidak dikira nomor soal baru.
    const processTable = (tblEl) => {
        const rows = Array.from(tblEl.getElementsByTagName('w:tr'));
        for (const tr of rows) {
            const cells = Array.from(tr.childNodes || []).filter(c => (c.nodeName || '').toLowerCase() === 'w:tc');
            const texts = cells.map(tc => Array.from(tc.getElementsByTagName('w:t')).map(t => t.textContent || '').join('').replace(/\s+/g, ' ').trim()).filter(Boolean);
            if (texts.length) lines.push('##T## • ' + texts.join(' | '));
        }
    };
    const bodyEl = doc.getElementsByTagName('w:body')[0] || doc.documentElement;
    const walkBody = async (node) => {
        for (const ch of Array.from(node.childNodes || [])) {
            const nm = (ch.nodeName || '').toLowerCase();
            if (nm === 'w:p') await processPara(ch);
            else if (nm === 'w:tbl') processTable(ch);
            else if (ch.childNodes && ch.childNodes.length) await walkBody(ch);
        }
    };
    await walkBody(bodyEl);
    return lines.join('\n');
}

// Ubah baris bertanda ##Q##/##O## menjadi format teks soal standar aplikasi
function assembleQuestionTextFromDocxLines(raw) {
    if (!raw) return '';
    const linesRaw = raw.split('\n');
    const letters = ['A','B','C','D','E','F','G','H'];
    const isContinuation = (s2) => /…\s*\.?$/.test(s2) || /\b(adalah|yaitu|disebut|merupakan|berikut)\b[^.!?…]*…\s*\.?$/.test(s2);
    const blocks = [];
    let cur = null;
    let keyMode = false;
    const keyList = [];
    let bareKeyCount = 0;
    // Gambar yang muncul SEBELUM nomor soalnya (mis. paragraf gambar
    // di antara judul dan soal) dititipkan ke soal berikutnya, supaya
    // gambar tidak hilang atau menempel ke soal yang salah.
    let pendingImgs = [];
    // Baris penunjuk ("Teks berikut untuk soal nomor 4–7.") membuka
    // kelompok soal berikut: bacaan setelahnya milik soal berikut,
    // bukan soal yang sedang berjalan.
    const pointerRegex = /^((teks|bacaan) berikut|gambar|perhatikan gambar berikut) untuk soal nomor/i;
    const pointerRange = (t) => {
        const m = t.match(/soal nomor\s*(\d+)\s*[–—-]\s*(\d+)/i);
        return m ? Math.max(1, Number(m[2]) - Number(m[1]) + 1) : 1;
    };
    let inPassage = false;
    let pendingPassage = [];
    // Bacaan/gambar satu kelompok menempel ke SEMUA soal kelompok itu
    // (bank soal menampilkan tiap soal sendiri-sendiri).
    let groupCount = 0;
    let groupImgs = [];
    // Gambar yang mengikuti huruf opsi ("a." lalu gambar) adalah gambar
    // opsi itu, bukan gambar batang soal.
    let pendingOptImg = null;
    const newBlock = () => ({ qtext: [], opts: [], optsAfter: [], imgs: pendingImgs.splice(0), optImgs: {}, plains: [], key: '', fromQ: false });
    const flush = () => {
        if (cur && (cur.qtext.length || cur.opts.length || cur.imgs.length || cur.plains.length || Object.keys(cur.optImgs || {}).length)) {
            if (!cur.qtext.length && !cur.opts.length && !cur.plains.length && cur.imgs.length) {
                pendingImgs.push(...cur.imgs);
            } else {
                blocks.push(cur);
            }
        }
        cur = null;
    };
    void 0;
    for (const line0 of linesRaw) {
        const t = (line0 || '').trim();
        if (!t) continue;
        if (/^kunci\s*jawaban\s*:?\s*$/i.test(t) || /^kunci\s*:$/i.test(t)) { flush(); keyMode = true; continue; }
        if (keyMode) {
            // Baris tabel kunci ("##T## \u2022 1 | C | 11 | D | 21 | B | 31 | A"):
            // selnya pasangan nomor|huruf \u2014 isi keyList langsung dari sini.
            // Tanpa ini, baris tabel jatuh ke blok tanpa nomor soal dan dibuang
            // di tahap output, sehingga semua kunci jadi default 'A'.
            if (t.startsWith('##T##')) {
                const cells = t.slice(5).replace(/^\s*\u2022\s*/, '').split('|').map(function (s2) { return s2.trim(); }).filter(function (s2) { return s2 !== ''; });
                let pairsOk = cells.length >= 2 && cells.length % 2 === 0;
                const pairs = [];
                if (pairsOk) {
                    for (let ci = 0; ci < cells.length; ci += 2) {
                        const n2 = cells[ci].replace(/[.()]/g, '').trim();
                        const l2 = cells[ci + 1].trim();
                        if (!/^\d{1,3}$/.test(n2) || !/^[A-Ea-e]$/.test(l2)) { pairsOk = false; break; }
                        pairs.push([Number(n2), l2.toUpperCase()]);
                    }
                }
                if (pairsOk) {
                    for (let pi = 0; pi < pairs.length; pi++) keyList[pairs[pi][0]] = pairs[pi][1];
                    continue;
                }
                // Baris header tabel ("No. | Jawaban | ...") \u2014 lewati, tetap keyMode.
                if (/no\.?\s*\|/i.test(t) && /jawaban/i.test(t)) continue;
                keyMode = false;
            }
            const bare = t.replace(/^##Q##\s*/, '').trim();
            // Kunci bisa: "1. A" / "1. A, B" / "1. Jakarta" (jawaban panjang).
            // Simpan teks kunci apa adanya; multi-huruf dinormalkan jadi A,B.
            const mNum = bare.match(/^(\d{1,3})\s*[.\):\-]?\s*(.+)$/);
            if (mNum) {
                const kv = mNum[2].trim();
                const multi = kv.match(/^[A-Ea-e](?:\s*[,;\/]\s*[A-Ea-e])+\s*$/);
                keyList[Number(mNum[1])] = multi
                    ? kv.toUpperCase().split(/[;,\/]/).map(s2 => s2.trim()).join(',')
                    : (/^[A-Ea-e]$/.test(kv) ? kv.toUpperCase() : kv);
                continue;
            }
            const bareLetter = bare.replace(/[\s.()]/g, '');
            if (/^[A-Ea-e]$/.test(bareLetter) && bare.length <= 4) { bareKeyCount++; keyList[bareKeyCount] = bareLetter.toUpperCase(); continue; }
            if (/^\d{1,3}$/.test(bare)) continue;
            keyMode = false;
        }
        // Baris penunjuk: tutup soal yang sedang berjalan, barisnya
        // dibuang, lalu bacaan/gambar setelahnya dititipkan ke soal berikut.
        if (pointerRegex.test(t)) {
            flush();
            groupCount = pointerRange(t);
            pendingPassage = [];
            groupImgs = [];
            pendingOptImg = null;
            inPassage = true;
            continue;
        }
        if (t.startsWith('##IMG##')) {
            if (inPassage) { groupImgs.push(t.slice(7).trim()); continue; }
            if (pendingOptImg) {
                if (!cur) cur = newBlock();
                cur.optImgs[pendingOptImg] = t.slice(7).trim();
                pendingOptImg = null;
                continue;
            }
            if (!cur) cur = newBlock();
            cur.imgs.push(t.slice(7).trim());
            continue;
        }
        // Baris tabel: tetap jadi isi soal, bukan soal/opsi baru.
        if (t.startsWith('##T##')) {
            if (inPassage) { pendingPassage.push(t.slice(5).trim()); continue; }
            pendingOptImg = null;
            if (!cur) cur = newBlock();
            cur.qtext.push(t.slice(5).trim());
            continue;
        }
        if (t.startsWith('##Q##')) {
            const body = t.slice(5).trim();
            if (/^\d{1,3}$/.test(body) && cur && cur.opts.length < 5 && !cur.plains.length) {
                cur.opts.push(body); continue; // quirk Word: opsi dirender desimal
            }
            flush();
            cur = newBlock();
            if (groupCount > 0) {
                cur.qtext = [...pendingPassage, body];
                cur.imgs.push(...groupImgs);
                groupCount--;
                if (groupCount === 0) { pendingPassage = []; groupImgs = []; }
            } else {
                cur.qtext = [body];
            }
            inPassage = false;
            cur.fromQ = true;
            continue;
        }
        if (t.startsWith('##O##')) {
            if (!cur) {
                cur = newBlock();
                if (groupCount > 0) {
                    cur.qtext = pendingPassage;
                    cur.imgs.push(...groupImgs);
                    groupCount--;
                    if (groupCount === 0) { pendingPassage = []; groupImgs = []; }
                }
                inPassage = false;
            }
            const optBody = t.slice(5).trim();
            if (cur.dividerSeen) {
                cur.optsAfter.push(optBody);
                pendingOptImg = null;
            } else {
                cur.opts.push(optBody);
                // Opsi tanpa teks: gambar yang mengikutinya adalah gambar opsi ini.
                pendingOptImg = optBody ? null : letters[cur.opts.length - 1];
            }
            continue;
        }
        // Baris polos di tengah bacaan kelompok soal berikutnya.
        if (inPassage) { pendingPassage.push(t); continue; }
        // Huruf opsi sendirian ("a.") — gambar yang mengikutinya adalah
        // gambar opsi itu; baris polos lain membatalkan penantian itu.
        const bareOpt = t.match(/^[\(\[]?([A-Ea-e])[\.\)]?$/);
        if (bareOpt) pendingOptImg = bareOpt[1].toUpperCase();
        else pendingOptImg = null;
        if (!cur) cur = newBlock();
        // plain line continuation di tengah opsi = pembatas data-list vs opsi
        if (!cur.dividerSeen && cur.opts.length && isContinuation(t)) {
            cur.dividerSeen = true;
            cur.qtext.push(t);
            continue;
        }
        // "Kunci: c" yang tertulis langsung di bawah opsi adalah kunci
        // soal ini — jangan sampai dirakit jadi opsi E.
        const keyValMatch = t.match(/^kunci(?:\s+jawaban)?\s*[:=]\s*(.+)$/i);
        if (keyValMatch) {
            const kv = keyValMatch[1].trim();
            const multi = kv.match(/^[A-Ea-e](?:\s*[,;\/]\s*[A-Ea-e])+\s*$/);
            cur.key = multi
                ? kv.toUpperCase().split(/[;,\/]/).map(s2 => s2.trim()).join(',')
                : (/^[A-Ea-e]$/.test(kv) ? kv.toUpperCase() : kv);
            continue;
        }
        // Baris polos SEBELUM opsi pertama adalah lanjutan batang soal
        // (mis. kalimat setelah "Perhatikan gambar berikut!"), bukan opsi.
        if (!cur.opts.length && !cur.optsAfter.length) {
            cur.qtext.push(t);
            continue;
        }
        cur.plains.push(t);
    }
    flush();
    // Gambar yang tersisa (muncul setelah soal terakhir) menempel ke
    // soal terakhir, bukan hilang.
    if (pendingImgs.length && blocks.length) blocks[blocks.length - 1].imgs.push(...pendingImgs);

    // baris polos = lanjutan soal (berakhiran …./adalah/yaitu dsb.) atau opsi polos
    const out = [];
    let qNum = 0;
    const isJunkHeader = (b) => !b.qtext.length && !b.opts.length && !b.imgs.length && b.plains.length <= 3 && b.plains.every(p2 => !/…/.test(p2));
    const cleanBlocks = blocks.filter(b => !isJunkHeader(b));
    cleanBlocks.forEach((b) => {
        // Blok yang tidak diawali nomor soal dan tanpa gambar (mis.
        // kop/judul yang tersisa) dibuang — jangan sampai menghabiskan
        // satu nomor soal atau jadi soal hantu.
        if (!b.fromQ && !b.imgs.length && !Object.keys(b.optImgs || {}).length) return;
        let qText = b.qtext.join('\n');
        let opts = b.opts.slice();
        const plains = b.plains.slice();
        // data-list: opsi sebelum pembatas >5 item -> jadikan daftar a-f di dalam soal.
        // Syaratnya ada opsi SETELAH pembatas (optsAfter): tanpa pembatas, item
        // ke-6+ bukan data-list \u2014 biasanya judul bab yang diketik "B. ..."
        // sehingga ikut terbaca sebagai opsi. Dalam hal itu 5 opsi pertama
        // dipertahankan dan sisanya dibuang (opsi valid maksimal 5: A-E).
        if (opts.length > 5 && (b.optsAfter || []).length) {
            qText = (qText ? qText + '\n' : '') + opts.map((o, i2) => '• ' + letters[i2] + '. ' + o).join('\n');
            opts = (b.optsAfter || []).slice();
        } else if (opts.length > 5) {
            opts = opts.slice(0, 5);
        } else if ((b.optsAfter || []).length) {
            opts = b.optsAfter.slice();
        }
        const contIdx = plains.findIndex(isContinuation);
        let plainsRest = plains;
        if (contIdx >= 0) {
            qText = (qText ? qText + '\n' : '') + plains[contIdx];
            plainsRest = plains.filter((_, i2) => i2 !== contIdx);
        }
        if (!opts.length && plainsRest.length && plainsRest.length <= 5) {
            opts = plainsRest; // gaya opsi polos (tanpa huruf)
        } else {
            for (const o of plainsRest) { if (opts.length < 5) opts.push(o); else qText += '\n' + o; }
        }
        const num = ++qNum;
        out.push(num + '. ' + qText);
        opts.slice(0, 5).forEach((o, i2) => out.push(letters[i2] + '. ' + o));
        Object.keys(b.optImgs || {}).sort().forEach(l => out.push('##OI##' + l + '##' + b.optImgs[l]));
        b.imgs.forEach(img => out.push('##IMG##' + img));
        const k = b.key || keyList[num];
        if (k) out.push('Kunci: ' + k);
    });
    return out.join('\n');
}

// CONVERT_DOC_IMPORT_V1 — pembaca format selain .docx untuk import soal.
// .doc lama (Word 97-2003) adalah biner OLE (CFB), bukan zip: mammoth dan
// JSZip tidak bisa membacanya. Teks diambil dari stream "WordDocument"
// (dibaca via extractWordDocumentStreamBytes; kalau bukan file OLE yang
// valid, fallback memindai seluruh file). Hasilnya "seadanya": teks soal
// sederhana (nomor + opsi) umumnya terbaca utuh, tapi baris nyasar bisa
// ikut — pengguna WAJIB memeriksa isi #cvt-raw-text sebelum Convert.
function extractWordDocumentStreamBytes(bytes) {
    // Pembaca CFB (OLE) minimal: cari stream "WordDocument", kembalikan
    // byte-nya. null kalau bukan OLE valid / stream tidak ditemukan /
    // stream tersimpan sebagai mini-stream (< 4096 byte).
    if (!bytes || bytes.length < 512) return null;
    const sig = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
    for (let k = 0; k < 8; k++) if (bytes[k] !== sig[k]) return null;
    const u16 = (o) => bytes[o] | (bytes[o + 1] << 8);
    const u32 = (o) => (bytes[o] | (bytes[o + 1] << 8) | (bytes[o + 2] << 16) | (bytes[o + 3] << 24)) >>> 0;
    const sectorShift = u16(30);
    if (sectorShift < 7 || sectorShift > 12) return null;
    const sectorSize = 1 << sectorShift;
    const firstDirSector = u32(48);
    const miniCutoff = u32(56);
    const firstDifat = u32(68);
    const numDifat = u32(72);
    if (firstDirSector === 0xffffffff) return null;
    const difat = [];
    for (let k = 0; k < 109; k++) {
        const v = u32(76 + k * 4);
        if (v !== 0xffffffff) difat.push(v);
    }
    let difatSector = firstDifat;
    for (let n = 0; n < numDifat && difatSector !== 0xfffffffe && difatSector !== 0xffffffff; n++) {
        const off = 512 + difatSector * sectorSize;
        if (off + sectorSize > bytes.length) break;
        for (let k = 0; k < (sectorSize / 4) - 1; k++) {
            const v = u32(off + k * 4);
            if (v !== 0xffffffff) difat.push(v);
        }
        difatSector = u32(off + sectorSize - 4);
    }
    if (!difat.length) return null;
    const fat = [];
    for (const s of difat) {
        const off = 512 + s * sectorSize;
        if (off + sectorSize > bytes.length) return null;
        for (let k = 0; k < sectorSize / 4; k++) fat.push(u32(off + k * 4));
    }
    const readChain = (start) => {
        const chunks = [];
        let s = start, guard = 0;
        const maxSectors = Math.ceil(bytes.length / sectorSize) + 1;
        while (s !== 0xfffffffe && s !== 0xffffffff && s < fat.length && guard++ < maxSectors) {
            const off = 512 + s * sectorSize;
            if (off + sectorSize > bytes.length) break;
            chunks.push(bytes.slice(off, off + sectorSize));
            s = fat[s];
        }
        const total = chunks.reduce((a, c) => a + c.length, 0);
        const merged = new Uint8Array(total);
        let p = 0;
        for (const c of chunks) { merged.set(c, p); p += c.length; }
        return merged;
    };
    const dirBytes = readChain(firstDirSector);
    for (let e = 0; e + 128 <= dirBytes.length; e += 128) {
        const nameLen = (dirBytes[e + 64] | (dirBytes[e + 65] << 8));
        if (nameLen < 4 || nameLen > 64) continue;
        let name = '';
        for (let k = 0; k + 1 < nameLen - 1; k += 2) {
            name += String.fromCharCode(dirBytes[e + k] | (dirBytes[e + k + 1] << 8));
        }
        if (name.toLowerCase() !== 'worddocument') continue;
        const objType = dirBytes[e + 66];
        if (objType !== 2) return null;
        const startSector = (dirBytes[e + 116] | (dirBytes[e + 117] << 8) | (dirBytes[e + 118] << 16) | (dirBytes[e + 119] << 24)) >>> 0;
        const size = (dirBytes[e + 120] | (dirBytes[e + 121] << 8) | (dirBytes[e + 122] << 16) | (dirBytes[e + 123] << 24)) >>> 0;
        if (size < miniCutoff) return null; // mini-stream: fallback pindai semua
        if (startSector === 0xffffffff) return null;
        return readChain(startSector).slice(0, size);
    }
    return null;
}

function extractDocLegacyTextFromBuffer(buf) {
    const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf || []);
    // Utamakan stream WordDocument (bebas tabel font/metadata); kalau bukan
    // file OLE, pindai seluruh file.
    const scanBytes = extractWordDocumentStreamBytes(bytes) || bytes;
    const parts = [];
    const pushRun = (pos, text) => { if (text && text.length >= 2) parts.push({ pos, text }); };
    // 1) UTF-16LE: byte rendah tercetak + byte tinggi 0x00; tanda baca umum
    //    (0x2013-0x2019, 0x201C-0x201D, 0x2026) ikut dipetakan.
    const punct16 = { 0x2013: '–', 0x2014: '—', 0x2018: "'", 0x2019: "'", 0x201C: '"', 0x201D: '"', 0x2026: '...' };
    let run = '', runStart = 0, i = 0;
    const flushRun = () => { pushRun(runStart, run); run = ''; };
    while (i + 1 < scanBytes.length) {
        const lo = scanBytes[i], hi = scanBytes[i + 1];
        let ch = null;
        if (hi === 0x00) {
            if (lo === 0x0d || lo === 0x0b || lo === 0x07) ch = '\n';
            else if ((lo >= 0x20 && lo <= 0x7e) || lo >= 0xa0) ch = String.fromCharCode(lo);
        } else if (hi === 0x20 && punct16[(hi << 8) | lo]) {
            ch = punct16[(hi << 8) | lo];
        }
        if (ch !== null) {
            if (!run) runStart = i;
            run += ch;
            i += 2;
        } else {
            flushRun();
            i += 1;
        }
    }
    flushRun();
    // 2) ANSI (1 byte): deretan byte tercetak latin-1.
    let runA = '', runAStart = 0;
    const flushRunA = () => { pushRun(runAStart, runA); runA = ''; };
    for (let j = 0; j < scanBytes.length; j++) {
        const b = scanBytes[j];
        if ((b >= 0x20 && b <= 0x7e) || b >= 0xa0) {
            if (!runA) runAStart = j;
            runA += String.fromCharCode(b);
        } else if (b === 0x0d || b === 0x0b || b === 0x07) {
            if (!runA) runAStart = j;
            runA += '\n';
        } else flushRunA();
    }
    flushRunA();
    // Gabung urut posisi file, lalu buang baris sampah biner.
    parts.sort((a, b) => a.pos - b.pos);
    const lines = [];
    for (const p of parts) {
        for (const rawLn of p.text.split('\n')) {
            const t = rawLn.replace(/[^\x20-\x7e\xa0-\xff\u2013\u2014\u2018\u2019\u201c\u201d\u2026]/g, '').trim();
            if (!t || t.length < 2) continue;
            const content = (t.match(/[A-Za-z0-9]/g) || []).length;
            if (content < 2 || content / t.length < 0.5) continue;
            lines.push(t);
        }
    }
    return lines.join('\n');
}

async function extractDocLegacyText(file) {
    const buf = await file.arrayBuffer();
    return extractDocLegacyTextFromBuffer(buf);
}

async function extractOdtText(file) {
    const JSZipMod = window.JSZip || (await import('jszip')).default;
    const JSZip = JSZipMod.default || JSZipMod;
    const zip = await JSZip.loadAsync(file);
    const xmlFile = zip.file('content.xml');
    if (!xmlFile) throw new Error('content.xml tidak ditemukan');
    const xml = await xmlFile.async('string');
    const text = xml
        .replace(/<\/text:[ph]>/g, '\n')
        .replace(/<text:tab[^>]*\/>/g, '\t')
        .replace(/<text:s[^>]*\/>/g, ' ')
        .replace(/<[^>]+>/g, '')
        .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
    return text.split('\n').map(s => s.trim()).filter(Boolean).join('\n');
}

function stripRtfToText(rtf) {
    let t = String(rtf || '');
    t = t.replace(/\\'([0-9a-fA-F]{2})/g, (m, h) => String.fromCharCode(parseInt(h, 16)));
    t = t.replace(/\\u(-?\d+)\??/g, (m, n) => {
        const code = Number(n);
        return code < 0 ? String.fromCharCode(65536 + code) : String.fromCharCode(code);
    });
    t = t.replace(/\\par[d]?\b/g, '\n').replace(/\\line\b/g, '\n').replace(/\\tab\b/g, '\t');
    t = t.replace(/\\[a-zA-Z]+-?\d*[ ]?/g, '');
    t = t.replace(/[{}]/g, '').replace(/\\\\/g, '\\');
    return t.split('\n').map(s => s.trim()).filter(Boolean).join('\n');
}

// CONVERT_DOC_IMPORT_V1 — Import soal: .docx/.doc/.odt/.rtf/.txt/.html.
// Perbaikan 2026-11-24: (1) `processWithMammothFlow` sebelumnya dideklarasi
// dengan `const` DI BAWAH `return` cabang .docx, sehingga saat ekstraksi
// .docx gagal dan .catch memanggilnya, dia masih di temporal dead zone ->
// "ReferenceError: Cannot access 's' before initialization" dan import mati
// diam-diam. Sekarang dideklarasikan DI ATAS semua cabang. (2) .doc lama
// (biner OLE, bukan zip) tidak bisa dibaca mammoth/JSZip -> diekstrak
// langsung dari byte-nya (extractDocLegacyText, seadanya, wajib dicek
// hasilnya). (3) .odt dibaca via JSZip content.xml, .rtf dikupas markup-nya,
// .txt/.html dibaca sebagai teks (sebelumnya file non-.docx tidak diproses
// sama sekali walau sudah tercantum di accept).
function handleConvertWordFileUpload(e) {
    const file = e.target.files[0];
    if (!file) return;

    showToast('Membaca file...', 'info');

    const lowerName = String(file.name || '').toLowerCase();

    // Isi #cvt-raw-text kalau ada isinya; kembalikan false kalau kosong.
    const fillConvertedTextarea = (text) => {
        const textarea = document.getElementById('cvt-raw-text');
        if (textarea && text && String(text).trim()) {
            textarea.value = String(text);
            return true;
        }
        return false;
    };

    // Fallback Mammoth untuk .docx — DIDEKLARASIKAN DI ATAS (lihat marker).
    const processWithMammothFlow = (f) => {
        const processWithMammoth = (mammothInst) => {
            const reader = new FileReader();
            reader.onload = function(evt) {
                mammothInst.convertToHtml({ arrayBuffer: evt.target.result })
                    .then(function(result) {
                        const htmlContent = result.value || '';
                        const extractedText = parseWordHtmlToText(htmlContent);
                        if (fillConvertedTextarea(extractedText)) {
                            showToast('Berhasil mengimpor teks dari file Word! (Persamaan Equation mungkin tidak terbaca)', 'warning');
                        } else {
                            showToast('Mammoth tidak menemukan teks di file ini.', 'error');
                        }
                    })
                    .catch(function() {
                        showToast('File ini bukan .docx yang valid. Simpan ulang sebagai .docx di Word lalu coba lagi.', 'error');
                    });
            };
            reader.readAsArrayBuffer(f);
        };
        if (window.mammoth) processWithMammoth(window.mammoth);
        else import('mammoth').then(mod => { window.mammoth = mod.default || mod; processWithMammoth(window.mammoth); }).catch(() => {
            showToast('Gagal memuat pembaca Word. Periksa koneksi lalu coba lagi.', 'error');
        });
    };

    // Jalur utama .docx: ekstraksi langsung document.xml (persamaan Equation Word
    // dikonversi ke LaTeX otomatis). Mammoth hanya fallback jika JSZip gagal.
    if (lowerName.endsWith('.docx')) {
        extractDocxTextWithMath(file)
            .then((raw) => {
                const text = assembleQuestionTextFromDocxLines(raw);
                if (fillConvertedTextarea(text)) {
                    showToast('Berhasil mengimpor file Word (rumus Equation dikonversi ke LaTeX)!', 'success');
                } else {
                    // hasil kosong -> fallback mammoth
                    processWithMammothFlow(file);
                }
            })
            .catch((err) => {
                console.warn('Docx math extraction gagal, fallback mammoth:', err);
                processWithMammothFlow(file);
            });
        return;
    }

    // .doc lama (Word 97-2003): biner OLE, bukan zip — mammoth/JSZip tidak
    // bisa. Teks dipindai dari byte-nya; hasilnya seadanya, wajib dicek.
    if (lowerName.endsWith('.doc')) {
        extractDocLegacyText(file)
            .then((text) => {
                if (fillConvertedTextarea(text)) {
                    showToast('File .doc lama berhasil dibaca (teks diekstrak seadanya — periksa hasilnya sebelum Convert).', 'warning');
                } else {
                    showToast('Tidak ada teks yang bisa dibaca dari file .doc ini.', 'error');
                }
            })
            .catch(() => {
                showToast('Gagal membaca file .doc. Simpan ulang sebagai .docx di Word lalu coba lagi.', 'error');
            });
        return;
    }

    if (lowerName.endsWith('.odt')) {
        extractOdtText(file)
            .then((text) => {
                if (fillConvertedTextarea(text)) {
                    showToast('Berhasil mengimpor file ODT!', 'success');
                } else {
                    showToast('Tidak ada teks yang bisa dibaca dari file ODT ini.', 'error');
                }
            })
            .catch(() => {
                showToast('Gagal membaca file ODT. Simpan ulang sebagai .docx di Word lalu coba lagi.', 'error');
            });
        return;
    }

    if (lowerName.endsWith('.rtf')) {
        const reader = new FileReader();
        reader.onload = function(evt) {
            const text = stripRtfToText(String(evt.target.result || ''));
            if (fillConvertedTextarea(text)) {
                showToast('Berhasil mengimpor file RTF!', 'success');
            } else {
                showToast('Tidak ada teks yang bisa dibaca dari file RTF ini.', 'error');
            }
        };
        reader.readAsText(file);
        return;
    }

    // .txt/.html/.htm dan lainnya: baca sebagai teks.
    const reader = new FileReader();
    reader.onload = function(evt) {
        let text = String(evt.target.result || '');
        if (lowerName.endsWith('.html') || lowerName.endsWith('.htm')) {
            text = parseWordHtmlToText(text);
        }
        if (fillConvertedTextarea(text)) {
            showToast('Berhasil mengimpor teks file!', 'success');
        } else {
            showToast('File kosong atau tidak bisa dibaca.', 'error');
        }
    };
    reader.readAsText(file);
}

// Improved Multi-Format Question Import Modal
function openQuestionImportModal(code) {
    const modal = document.getElementById('modal-container');
    modal.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 overflow-y-auto">
            <div class="bg-white w-full max-w-xl rounded-3xl shadow-2xl p-6 space-y-5 my-6">
                <div class="flex justify-between items-center pb-2 border-b">
                    <h3 class="font-bold flex items-center space-x-2 text-slate-800 text-base">
                        <i class="fa-solid fa-file-arrow-up text-emerald-600"></i>
                        <span>Import Soal (Word, Excel, Text)</span>
                    </h3>
                    <button type="button" onclick="closeModal()"><i class="fa-solid fa-xmark text-lg text-slate-400 hover:text-slate-600"></i></button>
                </div>

                <!-- Template Download Options -->
                <div class="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-2">
                    <p class="font-bold text-xs text-slate-700"><i class="fa-solid fa-download text-emerald-600 mr-1"></i> Download Template Resmi:</p>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <button type="button" onclick="downloadQuestionImportTemplateWord()" class="py-2.5 px-3 bg-white border border-slate-200 hover:bg-emerald-50 hover:border-emerald-300 text-slate-700 hover:text-emerald-800 rounded-xl font-semibold text-xs flex items-center justify-center space-x-2 shadow-sm transition">
                            <i class="fa-solid fa-file-word text-blue-600"></i><span>Template Word (.docx/.doc)</span>
                        </button>
                        <button type="button" onclick="downloadQuestionImportTemplateExcel()" class="py-2.5 px-3 bg-white border border-slate-200 hover:bg-emerald-50 hover:border-emerald-300 text-slate-700 hover:text-emerald-800 rounded-xl font-semibold text-xs flex items-center justify-center space-x-2 shadow-sm transition">
                            <i class="fa-solid fa-file-excel text-emerald-600"></i><span>Template Excel (.xlsx)</span>
                        </button>
                    </div>
                    <button type="button" onclick="openTemplateGuideModal()" class="w-full mt-1 py-1.5 text-[11px] text-emerald-700 font-bold hover:underline text-center cursor-pointer">
                        <i class="fa-solid fa-circle-info mr-1"></i> Lihat Contoh Format Teks & Rumus Matematika
                    </button>
                </div>

                <!-- File Drop / Upload -->
                <div class="space-y-2">
                    <label class="block text-xs font-bold uppercase text-slate-700">Opsi 1: Upload File (.docx, .doc, .odt, .rtf, .pdf, .html, .htm, .zip, .xlsx, .csv, .txt)</label>
                    <div class="border-2 border-dashed border-slate-300 hover:border-emerald-500 rounded-2xl p-4 text-center transition bg-slate-50/50">
                        <i class="fa-solid fa-cloud-arrow-up text-2xl text-slate-400 mb-1"></i>
                        <p class="text-xs text-slate-600 mb-2 font-medium">Pilih file Word, PDF, Web Page (HTML/ZIP), Excel, atau Teks dari komputer Anda</p>
                        <input type="file" id="question-import-file" accept=".docx, .doc, .odt, .rtf, .pdf, .html, .htm, .zip, .xlsx, .xls, .csv, .txt" onchange="handleQuestionImportFile(event, '${code}')" class="w-full text-xs text-slate-500 file:mr-auto file:mx-auto file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-emerald-600 file:text-white hover:file:bg-emerald-700 cursor-pointer"/>
                    </div>
                </div>

                <!-- Opsi Rumus Matematika -->
                <label class="flex items-start gap-2 p-3 bg-indigo-50/60 border border-indigo-200 rounded-2xl cursor-pointer">
                    <input type="checkbox" id="import-auto-math" checked class="mt-0.5 w-4 h-4 text-emerald-600 rounded border-slate-300 focus:ring-emerald-500 cursor-pointer"/>
                    <span class="text-xs text-slate-700 leading-relaxed"><b class="text-slate-800">Otomatis kenali rumus matematika</b> — pola seperti <span class="font-mono bg-white px-1 rounded">2^4</span>, <span class="font-mono bg-white px-1 rounded">3√5</span>, <span class="font-mono bg-white px-1 rounded">^2Log 16</span> diubah jadi LaTeX ($...$). Matikan kalau soal bukan matematika supaya teks tidak ikut diubah.</span>
                </label>

                <!-- Direct Paste Option -->
                <div class="space-y-2 pt-2 border-t">
                    <label class="block text-xs font-bold uppercase text-slate-700">Opsi 2: Tempel Teks Soal Langsung (Copy-Paste)</label>
                    <textarea id="direct-import-textarea" rows="4" class="w-full p-3 bg-slate-50 border rounded-2xl text-xs font-mono" placeholder="1. Soal nomor satu...&#10;A. Pilihan A&#10;B. Pilihan B&#10;Kunci: B&#10;Pembahasan: Penjelasan..."></textarea>
                    <button type="button" onclick="handleQuestionDirectTextImport('${code}')" class="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-2xl text-xs shadow transition">
                        <i class="fa-solid fa-file-import mr-1"></i> Proses Import dari Teks
                    </button>
                </div>

                <div class="flex justify-end pt-2 border-t">
                    <button type="button" onclick="closeModal()" class="px-5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold">Tutup</button>
                </div>
            </div>
        </div>
    `;
}

function openTemplateGuideModal() {
    const modal = document.getElementById('modal-container');
    const guideHtml = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 overflow-y-auto">
            <div class="bg-white w-full max-w-2xl rounded-3xl shadow-2xl p-6 space-y-4 my-6">
                <div class="flex justify-between items-center pb-2 border-b">
                    <h3 class="font-bold text-slate-800 text-base flex items-center space-x-2">
                        <i class="fa-solid fa-book-open text-emerald-600"></i>
                        <span>Panduan Format Import Extraordinary CBT & Rumus Matematika</span>
                    </h3>
                    <button type="button" onclick="closeModal()"><i class="fa-solid fa-xmark text-lg text-slate-400"></i></button>
                </div>
                
                <div class="space-y-3 text-xs text-slate-600 leading-relaxed max-h-[60vh] overflow-y-auto pr-1">
                    <div class="bg-emerald-50 p-3 rounded-2xl border border-emerald-200 text-emerald-900 space-y-1">
                        <p class="font-bold"><i class="fa-solid fa-bolt text-emerald-600 mr-1"></i> Mode Impor Super Efisien (HTML / ZIP & Smart Auto-Detect):</p>
                        <p class="text-[11px]"><b>1. Ekspor Word ke Web Page / ZIP:</b> Buka dokumen Word Anda -> Pilih <b>File -> Save As -> Web Page (*.htm; *.html)</b>. Jika ada gambar, zip file HTML bersama folder gambarnya dan upload file <b>.zip</b> atau <b>.html</b> langsung!</p>
                        <p class="text-[11px]"><b>2. Smart Math Auto-Formatter (Tanpa Tanda $):</b> Sistem kini secara otomatis mengenali ekspresi rumus matematika standar Word/Teks biasa seperti <code class="bg-emerald-100 px-1 rounded font-mono">(-2)^4</code>, <code class="bg-emerald-100 px-1 rounded font-mono">a^8b^3c^4 / a^2b^2c</code>, <code class="bg-emerald-100 px-1 rounded font-mono">3√5</code>, <code class="bg-emerald-100 px-1 rounded font-mono">^2Log 16</code>, <code class="bg-emerald-100 px-1 rounded font-mono">(fog)(x)</code>, dan <code class="bg-emerald-100 px-1 rounded font-mono">f^-1(x)</code> tanpa mengharuskan Anda mengetik tanda <code class="bg-emerald-100 px-1 rounded font-mono">$</code>!</p>
                    </div>

                    <div class="bg-amber-50 p-3 rounded-2xl border border-amber-200 text-amber-900 space-y-1">
                        <p class="font-bold"><i class="fa-solid fa-table-cells mr-1"></i> Format Tabel Extraordinary CBT Word:</p>
                        <p class="text-[11px]">Sistem mengenali tabel <b>Extraordinary CBT by shellrean</b> secara otomatis:</p>
                        <ul class="list-disc list-inside space-y-0.5 ml-1 font-mono text-[11px]">
                            <li><code class="bg-amber-100 px-1 rounded font-bold">TS</code>: Tipe Soal (<code class="bg-amber-100 px-1 rounded">PG</code> = Pilihan Ganda, <code class="bg-amber-100 px-1 rounded">ESY</code> = Essay/Uraian)</li>
                            <li><code class="bg-amber-100 px-1 rounded font-bold">KD</code>: Kode Kompetensi Dasar (misal <code class="bg-amber-100 px-1 rounded">1.0.1</code>)</li>
                            <li><code class="bg-amber-100 px-1 rounded font-bold">KJ</code>: Kunci Jawaban (<code class="bg-amber-100 px-1 rounded">A</code>, <code class="bg-amber-100 px-1 rounded">B</code>, <code class="bg-amber-100 px-1 rounded">C</code>, <code class="bg-amber-100 px-1 rounded">D</code>, <code class="bg-amber-100 px-1 rounded">E</code> atau teks kunci essay)</li>
                            <li><code class="bg-amber-100 px-1 rounded font-bold">ABS</code>: Acak/Absolut (Bisa dikosongkan)</li>
                            <li>Baris Nomor <code class="bg-amber-100 px-1 rounded font-bold">1.</code>, <code class="bg-amber-100 px-1 rounded font-bold">2.</code>: Isi Teks Soal</li>
                            <li>Baris <code class="bg-amber-100 px-1 rounded font-bold">A</code>, <code class="bg-amber-100 px-1 rounded font-bold">B</code>, <code class="bg-amber-100 px-1 rounded font-bold">C</code>, <code class="bg-amber-100 px-1 rounded font-bold">D</code>, <code class="bg-amber-100 px-1 rounded font-bold">E</code>: Pilihan Jawaban</li>
                        </ul>
                    </div>

                    <div class="bg-blue-50 p-3 rounded-2xl border border-blue-200 text-blue-900 space-y-1">
                        <p class="font-bold"><i class="fa-solid fa-square-root-variable mr-1"></i> Cara Memasukkan Rumus Matematika (Gunakan Simbol $ ... $):</p>
                        <p class="text-[11px]">Cukup apit rumus menggunakan tanda <code class="bg-blue-100 px-1 py-0.5 rounded font-mono">$...$</code> di Word:</p>
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono mt-1">
                            <div class="bg-white p-2 rounded-xl border border-blue-100">
                                <b class="text-blue-700">1. Pangkat / Eksponen:</b><br/>
                                <code class="bg-blue-50 px-1 rounded">$(-2)^4$</code><br/>
                                <code class="bg-blue-50 px-1 rounded">$(2x^2y)^0$</code><br/>
                                <code class="bg-blue-50 px-1 rounded">$3^2 \\times 81 = 3^n$</code>
                            </div>
                            <div class="bg-white p-2 rounded-xl border border-blue-100">
                                <b class="text-blue-700">2. Pecahan / Pembagian:</b><br/>
                                <code class="bg-blue-50 px-1 rounded">$\\frac{a^8 b^3 c^4}{a^2 b^2 c}$</code><br/>
                                <code class="bg-blue-50 px-1 rounded">$\\frac{6^2 + 8^2}{2^2}$</code><br/>
                                <code class="bg-blue-50 px-1 rounded">$\\frac{3-4x}{x+3}$</code>
                            </div>
                            <div class="bg-white p-2 rounded-xl border border-blue-100">
                                <b class="text-blue-700">3. Bentuk Akar:</b><br/>
                                <code class="bg-blue-50 px-1 rounded">$\\sqrt[3]{5^5}$</code><br/>
                                <code class="bg-blue-50 px-1 rounded">$3\\sqrt{5} + 4\\sqrt{5}$</code><br/>
                                <code class="bg-blue-50 px-1 rounded">$2\\sqrt{50} + 3\\sqrt{8}$</code>
                            </div>
                            <div class="bg-white p-2 rounded-xl border border-blue-100">
                                <b class="text-blue-700">4. Logaritma & Fungsi:</b><br/>
                                <code class="bg-blue-50 px-1 rounded">$^2\\log 16$</code><br/>
                                <code class="bg-blue-50 px-1 rounded">$(f \\circ g)(x)$</code><br/>
                                <code class="bg-blue-50 px-1 rounded">$f^{-1}(x) = \\frac{x-2}{5}$</code>
                            </div>
                        </div>
                    </div>

                    <div class="space-y-1">
                        <p class="font-bold text-slate-800">Contoh Tabel Extraordinary CBT dengan Rumus Matematika:</p>
                        <pre class="bg-slate-900 text-emerald-300 p-4 rounded-2xl font-mono text-[11px] overflow-x-auto whitespace-pre-wrap select-all">
TS  | PG
KD  | 1.0.1
KJ  | E
ABS | 
1.  | Nilai dari $(-2)^4$ adalah ....
A   | 4
B   | -8
C   | 8
D   | -16
E   | 16

TS  | PG
KD  | 1.0.1
KJ  | A
ABS | 
2.  | Nilai dari $\\frac{a^8 b^3 c^4}{a^2 b^2 c}$ adalah ....
A   | $a^6 b c^3$
B   | $a^3 b^2 c^3$
C   | $a^6 b^4 c^3$
D   | $a^3 b^2 c^5$
E   | $a^6 b^3 c^2$
                        </pre>
                    </div>
                </div>

                <div class="flex justify-end space-x-2 pt-2 border-t">
                    <button type="button" onclick="downloadQuestionImportTemplateWord()" class="px-4 py-2 bg-emerald-100 hover:bg-emerald-200 text-emerald-800 rounded-xl text-xs font-semibold cursor-pointer">
                        <i class="fa-solid fa-file-word mr-1"></i> Unduh Template Word (.doc)
                    </button>
                    <button type="button" onclick="closeModal()" class="px-5 py-2 bg-slate-800 text-white rounded-xl text-xs font-semibold">Mengerti</button>
                </div>
            </div>
        </div>
    `;
    modal.innerHTML = guideHtml;
}

function downloadQuestionImportTemplateWord() {
    const htmlContent = `
        <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
        <head>
            <meta charset='utf-8'>
            <title>Extraordinary CBT Template by shellrean</title>
            <style>
                body { font-family: Arial, sans-serif; font-size: 11pt; line-height: 1.5; color: #000; }
                h3 { font-size: 14pt; font-weight: bold; margin-bottom: 8px; }
                .perhatian { font-size: 10pt; margin-bottom: 12px; }
                .tipe-soal { font-size: 10pt; margin-bottom: 16px; }
                table { width: 100%; border-collapse: collapse; margin-bottom: 20px; page-break-inside: avoid; }
                td, th { border: 1px solid #000; padding: 5px 8px; font-size: 10pt; vertical-align: top; }
                .bg-ts { background-color: #FFF2CC; font-weight: bold; width: 60px; }
                .bg-ts-val { background-color: #FFF2CC; font-weight: bold; }
                .bg-kj { background-color: #E2EFDA; font-weight: bold; width: 60px; }
                .bg-kj-val { background-color: #E2EFDA; }
                .no-col { width: 35px; font-weight: bold; text-align: center; }
            </style>
        </head>
        <body>
            <h3>Extraordinary CBT Template by shellrean</h3>
            <div class="perhatian">
                <b>Perhatian:</b><br/>
                1. Dilarang membuat table selain format Extraordinary CBT<br/>
                2. Dilarang menyimpan floating image<br/>
            </div>
            <div class="tipe-soal">
                <b>Tipe soal wajib diisi pada baris [TS]</b><br/>
                1. PG : Pilihan ganda<br/>
                2. PGX : Pilihan ganda kompleks<br/>
                3. ESY : Esay / Uraian<br/>
                4. SKT : Isian singkat<br/>
                5. JD : Menjodohkan 1-1<br/>
                6. JDX : Menjodohkan 1-X<br/>
                7. URT : Mengurutkan<br/>
                8. STJ : Setuju tidak setuju<br/>
                9. BNR : Benar salah<br/>
            </div>
            <p style="font-size: 10pt; font-style: italic; margin-bottom: 15px;">Tipe soal pilihan ganda, disini kita mengisi TS dengan PG. Yang harus diperhatikan disini adalah KJ pastikan KJ tersedia pada opsi.</p>

            <!-- Soal 1: Eksponen -->
            <table>
                <tr><td class="bg-ts">TS</td><td class="bg-ts-val">PG</td></tr>
                <tr><td class="bg-ts">KD</td><td class="bg-ts-val">1.0.1</td></tr>
                <tr><td class="bg-kj">KJ</td><td class="bg-kj-val">E</td></tr>
                <tr><td class="bg-kj">ABS</td><td class="bg-kj-val"></td></tr>
                <tr><td class="no-col">1.</td><td>Nilai dari $(-2)^4$ adalah ....</td></tr>
                <tr><td class="no-col">A</td><td>4</td></tr>
                <tr><td class="no-col">B</td><td>-8</td></tr>
                <tr><td class="no-col">C</td><td>8</td></tr>
                <tr><td class="no-col">D</td><td>-16</td></tr>
                <tr><td class="no-col">E</td><td>16</td></tr>
            </table>

            <!-- Soal 2: Pecahan Eksponen -->
            <table>
                <tr><td class="bg-ts">TS</td><td class="bg-ts-val">PG</td></tr>
                <tr><td class="bg-ts">KD</td><td class="bg-ts-val">1.0.1</td></tr>
                <tr><td class="bg-kj">KJ</td><td class="bg-kj-val">A</td></tr>
                <tr><td class="bg-kj">ABS</td><td class="bg-kj-val"></td></tr>
                <tr><td class="no-col">2.</td><td>Nilai dari $\\frac{a^8 b^3 c^4}{a^2 b^2 c}$ adalah ....</td></tr>
                <tr><td class="no-col">A</td><td>$a^6 b c^3$</td></tr>
                <tr><td class="no-col">B</td><td>$a^3 b^2 c^3$</td></tr>
                <tr><td class="no-col">C</td><td>$a^6 b^4 c^3$</td></tr>
                <tr><td class="no-col">D</td><td>$a^3 b^2 c^5$</td></tr>
                <tr><td class="no-col">E</td><td>$a^6 b^3 c^2$</td></tr>
            </table>

            <!-- Soal 3: Bentuk Akar -->
            <table>
                <tr><td class="bg-ts">TS</td><td class="bg-ts-val">PG</td></tr>
                <tr><td class="bg-ts">KD</td><td class="bg-ts-val">1.0.1</td></tr>
                <tr><td class="bg-kj">KJ</td><td class="bg-kj-val">A</td></tr>
                <tr><td class="bg-kj">ABS</td><td class="bg-kj-val"></td></tr>
                <tr><td class="no-col">3.</td><td>Bentuk lain dari $\\sqrt[3]{5^5}$ adalah ....</td></tr>
                <tr><td class="no-col">A</td><td>$5^{\\frac{5}{3}}$</td></tr>
                <tr><td class="no-col">B</td><td>$5^{\\frac{3}{5}}$</td></tr>
                <tr><td class="no-col">C</td><td>$5^{\\frac{3}{3}}$</td></tr>
                <tr><td class="no-col">D</td><td>$3^{\\frac{3}{5}}$</td></tr>
                <tr><td class="no-col">E</td><td>$3^{\\frac{5}{3}}$</td></tr>
            </table>

            <!-- Soal 4: Logaritma -->
            <table>
                <tr><td class="bg-ts">TS</td><td class="bg-ts-val">PG</td></tr>
                <tr><td class="bg-ts">KD</td><td class="bg-ts-val">1.0.1</td></tr>
                <tr><td class="bg-kj">KJ</td><td class="bg-kj-val">C</td></tr>
                <tr><td class="bg-kj">ABS</td><td class="bg-kj-val"></td></tr>
                <tr><td class="no-col">4.</td><td>Nilai dari $^5\\log 25 + ^3\\log 27$ adalah ....</td></tr>
                <tr><td class="no-col">A</td><td>5</td></tr>
                <tr><td class="no-col">B</td><td>6</td></tr>
                <tr><td class="no-col">C</td><td>5</td></tr>
                <tr><td class="no-col">D</td><td>8</td></tr>
                <tr><td class="no-col">E</td><td>9</td></tr>
            </table>

            <!-- Soal 5: Fungsi Invers (Uraian / Essay) -->
            <table>
                <tr><td class="bg-ts">TS</td><td class="bg-ts-val">ESY</td></tr>
                <tr><td class="bg-ts">KD</td><td class="bg-ts-val">1.0.1</td></tr>
                <tr><td class="bg-kj">KJ</td><td class="bg-kj-val">$f^{-1}(x) = \\frac{x-2}{5}$</td></tr>
                <tr><td class="bg-kj">ABS</td><td class="bg-kj-val"></td></tr>
                <tr><td class="no-col">5.</td><td>Jika $f(x) = 5x + 2$, tentukan invers dari fungsi $f(x)$!</td></tr>
            </table>
        </body>
        </html>
    `;
    const blob = new Blob(['\ufeff' + htmlContent], { type: 'application/msword' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Extraordinary_CBT_Template_Matematika.doc';
    a.click();
    showToast('Template Extraordinary CBT Word Matematika berhasil diunduh!', 'success');
}

async function downloadQuestionImportTemplateExcel() {
    try { await window.ensureVendor('xlsx'); } catch (_) {}
    if (!window.XLSX) {
        showToast('Library SheetJS belum siap.', 'error');
        return;
    }

    const templateData = [
        ["No", "Soal", "Gambar_URL", "Opsi_A", "Opsi_B", "Opsi_C", "Opsi_D", "Opsi_E", "Kunci_Jawaban", "Jenis_Soal", "Pembahasan"],
        [1, "Berapakah nilai x dari $3x - 6 = 12$?", "", "x = 4", "x = 6", "x = 8", "x = 10", "x = 12", "B", "PG", "3x = 18 maka x = 6"],
        [2, "Sebutkan rukun Islam yang pertama!", "", "", "", "", "", "", "Syahadat", "Essay", "Rukun islam pertama adalah syahadat."]
    ];

    const ws = XLSX.utils.aoa_to_sheet(templateData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Template_Soal");
    XLSX.writeFile(wb, "Template_Import_Soal_Madrasah.xlsx");
    showToast('Template Excel (.xlsx) berhasil diunduh!', 'success');
}

function autoFormatMathExpressions(str) {
    if (!str) return '';
    let s = String(str).trim();
    if (!s) return '';

    // OMML_TEXT_SPACES_V1: kata/satuan di dalam blok rumus dibungkus
    // \text{} supaya tidak menempel saat dirender KaTeX.
    const textifyBlocks = (str2) => str2
        .replace(/\$([^$]+)\$/g, (m, inner) => '$' + latexTextifyWords(inner) + '$')
        .replace(/\\\(([\s\S]*?)\\\)/g, (m, inner) => '\\(' + latexTextifyWords(inner) + '\\)');

    // If string already contains explicit $ or \( or \[
    if (s.includes('$') || s.includes('\\(') || s.includes('\\[')) {
        return textifyBlocks(s);
    }

    // If string contains raw LaTeX commands (e.g. \frac{a}{b}, \sqrt{x}, \alpha, \times, etc.)
    if (/\\(frac|sqrt|text|begin|end|alpha|beta|gamma|theta|pi|infty|sum|int|lim|times|div|pm|le|ge|neq|approx|cdot|circ)/i.test(s)) {
        // Auto-wrap raw LaTeX command in math delimiters $ ... $
        return `$${latexTextifyWords(s)}$`;
    }

    // Convert Unicode superscripts: x², x³, x⁴, aⁿ
    s = s.replace(/([a-zA-Z0-9_\)\>]+)[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, function(match, base) {
        const supMap = {'⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9'};
        let exp = match.slice(base.length).split('').map(c => supMap[c] || c).join('');
        return `$${base}^{${exp}}$`;
    });

    // Convert Unicode subscripts: x₁, x₂
    s = s.replace(/([a-zA-Z0-9_\)\>]+)[₀₁₂₃₄₅₆₇₈₉]+/g, function(match, base) {
        const subMap = {'₀':'0','₁':'1','₂':'2','₃':'3','₄':'4','₅':'5','₆':'6','₇':'7','₈':'8','₉':'9'};
        let sub = match.slice(base.length).split('').map(c => subMap[c] || c).join('');
        return `$${base}_{${sub}}$`;
    });

    // Auto-detect math formulas without '$' and convert them
    // Exponents: (-2)^4, (2x^2y)^0, 3^2, 3^n, x^2
    s = s.replace(/(\(?[-+]?\w+\)?)\^(\w+|\(?[-+]?\d+\)?)/g, '$$$1^{$2}$$');

    // Square roots: √5, 3√5, √16, 2√50
    s = s.replace(/(\d*)\s*√(\w+|\d+)/g, '$$$1\\sqrt{$2}$$');

    // Logarithms: ^2Log 16, ^5Log 25, ^3Log 27
    s = s.replace(/\^(\d+)\s*(Log|log)\s*(\d+|\w+)/gi, '$$^{$1}\\text{Log } $3$$');

    // Composite & Inverse Functions: (fog)(x), f^-1(x)
    s = s.replace(/\(fog\)\(([^)]+)\)/gi, '$$(f \\circ g)($1)$$');
    s = s.replace(/f\^-1\(([^)]+)\)/gi, '$$f^{-1}($1)$$');

    // Fractions: (6^2+8^2)/2^2 or (3-4x)/(x+3)
    s = s.replace(/(\([^)]+\)|[a-zA-Z0-9^]+)\s*\/\s*(\([^)]+\)|[a-zA-Z0-9^]+)/g, function(m, num, den) {
        let cleanNum = num.replace(/^\(|\)$/g, '');
        let cleanDen = den.replace(/^\(|\)$/g, '');
        return `$\\frac{${cleanNum}}{${cleanDen}}$`;
    });

    s = s.replace(/\$\$/g, '$');
    return textifyBlocks(s);
}

function cleanAndFormatMathCellContent(cell, autoMath = true) {
    if (!cell) return '';

    let inner = cell.innerHTML ? cell.innerHTML.trim() : '';

    inner = inner.replace(/([a-zA-Z0-9_\)\>]+)\s*<sup>([\s\S]*?)<\/sup>/gi, function(match, base, exp) {
        const cleanExp = exp.replace(/<[^>]+>/g, '').trim();
        const cleanBase = base.replace(/<[^>]+>/g, '').trim();
        return `$${cleanBase}^{${cleanExp}}$`;
    });

    inner = inner.replace(/<sup>([\s\S]*?)<\/sup>\s*(Log|log)/gi, function(match, exp, log) {
        const cleanExp = exp.replace(/<[^>]+>/g, '').trim();
        return `$^${cleanExp}\\text{Log}$`;
    });

    inner = inner.replace(/<sub>([\s\S]*?)<\/sub>/gi, function(match, sub) {
        const cleanSub = sub.replace(/<[^>]+>/g, '').trim();
        return `$_{${cleanSub}}$`;
    });

    const temp = document.createElement('div');
    temp.innerHTML = inner;

    // Remove hr and img elements
    temp.querySelectorAll('hr').forEach(hr => hr.remove());
    const imgs = temp.querySelectorAll('img');
    imgs.forEach(img => img.remove());

    let textContent = temp.textContent || temp.innerText || '';
    textContent = textContent.replace(/^[\-\—\–\―]{2,}$/gm, '').trim();

    let formattedText = autoMath ? autoFormatMathExpressions(textContent) : textContent;

    return formattedText.trim();
}

async function handleQuestionImportFile(e, code) {
    const file = e.target.files[0];
    if (!file) return;
    // VENDOR_LAZY_V1: muat library sesuai jenis file sebelum dibaca.
    try {
        const __fn = file.name.toLowerCase();
        if (/\.(xlsx|xls|csv)$/.test(__fn)) await window.ensureVendor('xlsx');
        else if (__fn.endsWith('.zip')) await window.ensureVendor('jszip');
        else if (__fn.endsWith('.pdf')) await window.ensureVendor('pdfjs');
        else if (/\.docx?$/.test(__fn)) await window.ensureVendor('mammoth');
    } catch (_) {}

    const fileName = file.name.toLowerCase();
    // IMPORT_MATH_TOGGLE_V1 — checkbox rumus di modal Import Soal.
    const autoMath = document.getElementById('import-auto-math')?.checked ?? true;
    const fmt = (s) => autoMath ? autoFormatMathExpressions(s) : s;

    if (fileName.endsWith('.xlsx') || fileName.endsWith('.xls') || fileName.endsWith('.csv')) {
        // Excel Import
        const reader = new FileReader();
        reader.onload = function(evt) {
            try {
                const data = new Uint8Array(evt.target.result);
                const workbook = XLSX.read(data, { type: 'array' });
                const firstSheetName = workbook.SheetNames[0];
                const worksheet = workbook.Sheets[firstSheetName];
                const rows = XLSX.utils.sheet_to_json(worksheet, { header: 1 });

                if (rows.length < 2) {
                    showToast('File Excel kosong atau format tidak sesuai.', 'error');
                    return;
                }

                const group = appState.questionBankGroups.find(bg => String(bg.code) === String(code));
                let addedCount = 0;

                for (let i = 1; i < rows.length; i++) {
                    const row = rows[i];
                    if (!row || row.length === 0 || !row[1]) continue;

                    const qText = fmt(String(row[1] || '').trim());
                    const imgUrl = String(row[2] || '').trim();
                    const optA = fmt(String(row[3] || '').trim());
                    const optB = fmt(String(row[4] || '').trim());
                    const optC = fmt(String(row[5] || '').trim());
                    const optD = fmt(String(row[6] || '').trim());
                    const optE = fmt(String(row[7] || '').trim());
                    const keyVal = String(row[8] || '').trim();
                    const kindVal = String(row[9] || '').trim().toLowerCase();
                    const expVal = fmt(String(row[10] || '').trim());

                    let options = [optA, optB, optC, optD, optE].filter(o => o !== '');
                    const isEssay = kindVal === 'essay' || kindVal === 'esy' || options.length === 0;

                    let answerKey = keyVal;
                    if (!isEssay) {
                        const keyUpper = keyVal.toUpperCase();
                        if (['A', 'B', 'C', 'D', 'E'].includes(keyUpper)) {
                            const idx = keyUpper.charCodeAt(0) - 65;
                            if (options[idx]) answerKey = options[idx];
                        }
                    }

                    appState.questionBank.push({
                        id: 'Q_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
                        code: code,
                        subjectId: group ? group.subjectId : (appState.subjects[0]?.id || ''),
                        classId: group ? group.classId : (appState.classes[0]?.id || ''),
                        type: isEssay ? 'essay' : 'mc',
                        question: qText,
                        imageUrl: imgUrl,
                        options: isEssay ? [] : (options.length > 0 ? options : ['A', 'B', 'C', 'D', 'E']),
                        optionImages: [],
                        answer: answerKey || (isEssay ? 'Jawaban' : (options[0] || 'A')),
                        explanation: expVal
                    });
                    addedCount++;
                }

                saveState('questionBank');
                closeModal();
                showToast(`Berhasil import ${addedCount} soal dari Excel!`, 'success');
                renderQuestionBankModule(document.getElementById('view-container'));
            } catch (err) {
                console.error('Excel import error:', err);
                showToast('Gagal membaca file Excel. Pastikan format sesuai template.', 'error');
            }
        };
        reader.readAsArrayBuffer(file);
    } else if (fileName.endsWith('.zip') && window.JSZip) {
        // ZIP Archive containing HTML & Images
        const reader = new FileReader();
        reader.onload = async function(evt) {
            try {
                const zip = await window.JSZip.loadAsync(evt.target.result);
                let htmlFile = null;

                zip.forEach((relativePath, file) => {
                    if (!file.dir && (relativePath.endsWith('.html') || relativePath.endsWith('.htm'))) {
                        if (!htmlFile || relativePath.toLowerCase().includes('index') || relativePath.toLowerCase().includes('default')) {
                            htmlFile = file;
                        }
                    }
                });

                if (!htmlFile) {
                    showToast('File HTML (.html / .htm) tidak ditemukan di dalam archive ZIP.', 'error');
                    return;
                }

                let htmlText = await htmlFile.async('text');

                const imageEntries = [];
                zip.forEach((relativePath, file) => {
                    if (!file.dir && /\.(png|jpe?g|gif|webp|svg)$/i.test(relativePath)) {
                        imageEntries.push({ path: relativePath, file });
                    }
                });

                for (const imgEntry of imageEntries) {
                    const base64Data = await imgEntry.file.async('base64');
                    const ext = imgEntry.path.split('.').pop().toLowerCase();
                    const mimeType = ext === 'svg' ? 'image/svg+xml' : (ext === 'jpg' ? 'image/jpeg' : `image/${ext}`);
                    const dataUrl = `data:${mimeType};base64,${base64Data}`;

                    const cleanImgName = imgEntry.path.split('/').pop();
                    const regex = new RegExp(`(src=["'])([^"']*${cleanImgName.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&')})(["'])`, 'gi');
                    htmlText = htmlText.replace(regex, `$1${dataUrl}$3`);
                }

                parseQuestionsFromTextOrHtml(htmlText, code, autoMath);
                showToast('Berhasil membaca file HTML & Gambar dari ZIP!', 'success');
            } catch (err) {
                console.error('ZIP import error:', err);
                showToast('Gagal memproses file ZIP. Pastikan berisi file HTML & folder gambar Word.', 'error');
            }
        };
        reader.readAsArrayBuffer(file);
    } else if (fileName.endsWith('.html') || fileName.endsWith('.htm')) {
        // Standalone HTML / Web Page Import
        const reader = new FileReader();
        reader.onload = function(evt) {
            parseQuestionsFromTextOrHtml(evt.target.result, code, autoMath);
        };
        reader.readAsText(file);
    } else if (fileName.endsWith('.pdf')) {
        // PDF Import using PDF.js
        const reader = new FileReader();
        reader.onload = async function(evt) {
            try {
                if (!window.pdfjsLib) {
                    showToast('Library PDF.js sedang dimuat, coba beberapa detik lagi.', 'error');
                    return;
                }
                window.pdfjsLib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.js';
                const pdfData = new Uint8Array(evt.target.result);
                const pdf = await window.pdfjsLib.getDocument({ data: pdfData }).promise;
                
                let fullText = '';
                for (let i = 1; i <= pdf.numPages; i++) {
                    const page = await pdf.getPage(i);
                    const textContent = await page.getTextContent();
                    let lastY;
                    let text = '';
                    for (const item of textContent.items) {
                        if (lastY !== undefined && Math.abs(lastY - item.transform[5]) > 2) {
                            text += '\n';
                        } else if (lastY !== undefined && text.length > 0 && !text.endsWith(' ')) {
                            text += ' ';
                        }
                        text += item.str;
                        lastY = item.transform[5];
                    }
                    fullText += text + '\n\n';
                }

                parseQuestionsFromTextOrHtml(fullText, code, autoMath);
                showToast('Berhasil membaca & mengekstrak teks dari file PDF!', 'success');
            } catch (err) {
                console.error('PDF import error:', err);
                showToast('Gagal membaca file PDF. Pastikan file tidak dikunci/password.', 'error');
            }
        };
        reader.readAsArrayBuffer(file);
    } else if (fileName.endsWith('.docx')) {
        const processDocx = (mammothInstance) => {
            const reader = new FileReader();
            reader.onload = function(evt) {
                const arrayBuffer = evt.target.result;
                mammothInstance.convertToHtml({ arrayBuffer: arrayBuffer })
                    .then(function(result) {
                        const htmlContent = result.value;
                        parseQuestionsFromTextOrHtml(htmlContent, code, autoMath);
                    })
                    .catch(function(err) {
                        console.warn('Mammoth import failed, falling back to raw text:', err);
                        const text = new TextDecoder('utf-8').decode(arrayBuffer);
                        parseQuestionsFromTextOrHtml(text, code, autoMath);
                    });
            };
            reader.readAsArrayBuffer(file);
        };

        if (window.mammoth) {
            processDocx(window.mammoth);
        } else {
            import('mammoth').then(mod => {
                window.mammoth = mod.default || mod;
                processDocx(window.mammoth);
            }).catch(err => {
                console.error("Failed to load mammoth", err);
                const reader = new FileReader();
                reader.onload = function(evt) {
                    parseQuestionsFromTextOrHtml(evt.target.result, code, autoMath);
                };
                reader.readAsText(file);
            });
        }
    } else if (fileName.endsWith('.doc')) {
        // CONVERT_DOC_IMPORT_V1 — .doc lama: biner OLE, bukan zip.
        extractDocLegacyText(file)
            .then((text) => {
                if (text && text.trim()) parseQuestionsFromTextOrHtml(text, code, autoMath);
                else showToast('Tidak ada teks yang bisa dibaca dari file .doc ini.', 'error');
            })
            .catch(() => showToast('Gagal membaca file .doc. Simpan ulang sebagai .docx di Word lalu coba lagi.', 'error'));
    } else if (fileName.endsWith('.odt')) {
        extractOdtText(file)
            .then((text) => {
                if (text && text.trim()) parseQuestionsFromTextOrHtml(text, code, autoMath);
                else showToast('Tidak ada teks yang bisa dibaca dari file ODT ini.', 'error');
            })
            .catch(() => showToast('Gagal membaca file ODT. Simpan ulang sebagai .docx di Word lalu coba lagi.', 'error'));
    } else if (fileName.endsWith('.rtf')) {
        const reader = new FileReader();
        reader.onload = function(evt) {
            parseQuestionsFromTextOrHtml(stripRtfToText(String(evt.target.result || '')), code, autoMath);
        };
        reader.readAsText(file);
    } else {
        // Plain Text fallback
        const reader = new FileReader();
        reader.onload = function(evt) {
            parseQuestionsFromTextOrHtml(evt.target.result, code, autoMath);
        };
        reader.readAsText(file);
    }
}

function handleQuestionDirectTextImport(code) {
    const textarea = document.getElementById('direct-import-textarea');
    if (!textarea || !textarea.value.trim()) {
        showToast('Ketik atau tempel teks soal terlebih dahulu.', 'error');
        return;
    }
    const autoMath = document.getElementById('import-auto-math')?.checked ?? true;
    parseQuestionsFromTextOrHtml(textarea.value, code, autoMath);
}

function parseQuestionsFromTextOrHtml(rawContent, code, autoMath = true) {
    if (!rawContent) return;

    const group = appState.questionBankGroups.find(bg => String(bg.code) === String(code));
    let questionsToAdd = [];

    // 1. Extraordinary CBT Table Parser (if HTML tables are present from Mammoth / Word HTML)
    if (/<table[^>]*>/i.test(rawContent)) {
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = rawContent;
        const tables = tempDiv.querySelectorAll('table');

        tables.forEach(table => {
            const trs = Array.from(table.querySelectorAll('tr'));
            if (trs.length === 0) return;

            let ts = 'PG';
            let kd = '';
            let kj = '';
            let qText = '';
            let imgUrl = '';
            let options = [];
            let exp = '';
            // Tabel data biasa (mis. "Gangguan | Penyebab") BUKAN tabel
            // soal CBT — jangan sampai barisnya jadi soal hantu.
            let isCbtTable = false;

            trs.forEach(tr => {
                const cells = Array.from(tr.querySelectorAll('td, th')).map(c => {
                    const img = c.querySelector('img');
                    if (img && img.src && !imgUrl) {
                        imgUrl = img.src;
                    }
                    return cleanAndFormatMathCellContent(c, autoMath);
                });

                if (cells.length === 0) return;

                const c0 = (cells[0] || '').trim();
                const c1 = cells.length > 1 ? (cells[1] || '').trim() : '';
                const c0Upper = c0.toUpperCase();

                if (c0Upper === 'TS') {
                    isCbtTable = true;
                    ts = c1.toUpperCase() || 'PG';
                } else if (c0Upper === 'KD') {
                    isCbtTable = true;
                    kd = c1;
                } else if (c0Upper === 'KJ') {
                    isCbtTable = true;
                    kj = c1;
                } else if (c0Upper === 'ABS') {
                    isCbtTable = true;
                    // ABS cell, skip
                } else if (/^\d{1,3}[\.\)]?$/.test(c0)) {
                    // Hanya nomor saja ("1."), bukan "1. Pneumonia".
                    isCbtTable = true;
                    qText = c1 || c0.replace(/^\d+[\.\)]?\s*/, '');
                } else if (/^[A-E][\.\)]?$/i.test(c0)) {
                    isCbtTable = true;
                    if (c1) options.push(c1);
                } else if (c0Upper.startsWith('PEMBAHASAN') || c0Upper.startsWith('EXPLANATION')) {
                    exp = c1 || c0.replace(/^(PEMBAHASAN|EXPLANATION)[:\s]*/i, '');
                } else if (!qText && isCbtTable && c0 && !['TS','KD','KJ','ABS'].includes(c0Upper)) {
                    qText = c0;
                }
            });

            if (qText && isCbtTable) {
                const isEssay = ts.includes('ESY') || ts.includes('ESSAY') || options.length === 0;
                let answerKey = kj;
                if (!isEssay && ['A', 'B', 'C', 'D', 'E'].includes(kj.toUpperCase())) {
                    const idx = kj.toUpperCase().charCodeAt(0) - 65;
                    if (options[idx]) answerKey = options[idx];
                }

                questionsToAdd.push({
                    id: 'Q_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
                    code: code,
                    subjectId: group ? group.subjectId : (appState.subjects[0]?.id || ''),
                    classId: group ? group.classId : (appState.classes[0]?.id || ''),
                    type: isEssay ? 'essay' : 'mc',
                    question: qText,
                    imageUrl: imgUrl || '',
                    options: isEssay ? [] : (options.length > 0 ? options : ['A', 'B', 'C', 'D', 'E']),
                    optionImages: [],
                    answer: answerKey || (isEssay ? 'Jawaban' : (options[0] || 'A')),
                    explanation: exp || ''
                });
            }
        });

        if (questionsToAdd.length > 0) {
            appState.questionBank.push(...questionsToAdd);
            saveState('questionBank');
            closeModal();
            showToast(`Berhasil mengimpor ${questionsToAdd.length} butir soal Extraordinary CBT!`, 'success');
            renderQuestionBankModule(document.getElementById('view-container'));
            return;
        }
    }

    // 2. Line-by-Line Fallback Parser (for plain text, Extraordinary CBT text lines, or non-table imports)
    // Tabel biasa yang tersisa (bukan template CBT — kalau CBT, sudah
    // kembali di atas) diubah jadi baris "• sel1 | sel2" supaya barisnya
    // tidak dikira nomor soal baru oleh parser baris.
    {
        const tableDiv = document.createElement('div');
        tableDiv.innerHTML = rawContent;
        tableDiv.querySelectorAll('table').forEach((table) => {
            const rows = Array.from(table.querySelectorAll('tr')).map(tr =>
                '• ' + Array.from(tr.querySelectorAll('td, th')).map(c => (c.textContent || '').trim()).filter(Boolean).join(' | ')
            ).filter(r => r !== '• ');
            if (!rows.length) { table.remove(); return; }
            const p = document.createElement('p');
            p.textContent = rows.join('\n');
            table.replaceWith(p);
        });
        rawContent = tableDiv.innerHTML;
    }
    let processed = rawContent.replace(/<img\s+[^>]*src=["']([^"']+)["'][^>]*>/gi, '\n[Gambar: $1]\n')
                               .replace(/<br\s*[\/]?>/gi, '\n')
                               .replace(/<\/p>/gi, '\n')
                               .replace(/<\/div>/gi, '\n')
                               .replace(/<\/tr>/gi, '\n')
                               .replace(/<\/li>/gi, '\n');

    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = processed;
    let cleanText = tempDiv.textContent || tempDiv.innerText || processed;

    cleanText = cleanText.replace(/Extraordinary CBT Template by shellrean/gi, '')
                        .replace(/TEMPLATE IMPORT SOAL MADRASAH/gi, '');

    const lines = cleanText.split(/\r?\n/).map(l => l.trim()).filter(l => l);

    let addedCount = 0;
    let currentQ = null;
    let currentOptions = [];
    let currentOptionImages = [];
    let lastOptionIdx = -1;
    let currentAnswer = '';
    let currentImg = '';
    let currentExp = '';
    let currentTS = 'PG';

    const saveCurrent = () => {
        if (!currentQ || !currentQ.question) return;
        // IMPORT_MATH_TOGGLE_V1 — lewati format rumus kalau checkbox mati.
        const fmt = (s) => autoMath ? autoFormatMathExpressions(s) : s;

        const qTextLower = currentQ.question.toLowerCase();
        const ansLower = String(currentAnswer || '').toLowerCase();
        const isEssay = currentTS.includes('ESY') || currentTS.includes('ESSAY') || currentOptions.length === 0 || qTextLower.includes('esay') || qTextLower.includes('essay') || ansLower.includes('esay') || ansLower.includes('essay');

        const finalQuestionText = fmt(currentQ.question.replace(/\s*\((essay|esay)\)/i, '').trim());
        // Opsi yang isinya hanya gambar diberi label teks ("Gambar A")
        // supaya kunci jawaban (teks opsi) dan penilaian tetap jalan.
        const finalOptions = isEssay ? [] : (currentOptions.length > 0 ? currentOptions.map((opt, i) => fmt(opt) || (currentOptionImages[i] ? 'Gambar ' + 'ABCDE'[i] : '')) : ['A', 'B', 'C', 'D', 'E']);
        const finalOptionImages = isEssay ? [] : currentOptions.map((_, i) => currentOptionImages[i] || '');
        const finalExp = fmt(currentExp || '');

        let answerKey = String(currentAnswer || '').replace(/\s*\((essay|esay)\)/i, '').trim();
        if (!isEssay) {
            const keyUpper = String(answerKey || '').toUpperCase();
            if (['A', 'B', 'C', 'D', 'E'].includes(keyUpper)) {
                const idx = keyUpper.charCodeAt(0) - 65;
                if (finalOptions[idx]) answerKey = finalOptions[idx];
            }
        }

        // Soal PG yang opsinya gambar (tanpa satu pun opsi teks) tidak
        // boleh menempelkan gambar opsi sebagai gambar batang soal.
        const imageOptions = /opsi berupa gambar/i.test(currentQ.question) || (currentOptions.length > 0 && !currentOptions.some(o => (o || '').trim()));
        const finalImage = (imageOptions && (currentTS === 'PG' || currentTS === 'PGX')) ? '' : (currentImg || '');

        appState.questionBank.push({
            id: 'Q_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
            code: code,
            subjectId: group ? group.subjectId : (appState.subjects[0]?.id || ''),
            classId: group ? group.classId : (appState.classes[0]?.id || ''),
            type: isEssay ? 'essay' : 'mc',
            question: finalQuestionText,
            imageUrl: finalImage,
            options: finalOptions,
            optionImages: finalOptionImages,
            answer: fmt(answerKey || (isEssay ? 'Jawaban' : (finalOptions[0] || 'A'))),
            explanation: finalExp
        });
        addedCount++;

        currentQ = null;
        currentOptions = [];
        currentOptionImages = [];
        lastOptionIdx = -1;
        currentAnswer = '';
        currentImg = '';
        currentExp = '';
        currentTS = 'PG';
    };

    // Baris penunjuk ("Teks berikut untuk soal nomor 4–7.") membuka
    // kelompok soal berikut: bacaan setelahnya milik soal berikut.
    const pointerRegex = /^((teks|bacaan) berikut|gambar|perhatikan gambar berikut) untuk soal nomor/i;
    const pointerRange = (t) => {
        const m = t.match(/soal nomor\s*(\d+)\s*[–—-]\s*(\d+)/i);
        return m ? Math.max(1, Number(m[2]) - Number(m[1]) + 1) : 1;
    };
    let inPassage = false;
    let pendingPassage = '';
    let pendingImg = '';
    // Bacaan/gambar satu kelompok menempel ke SEMUA soal kelompok itu.
    let groupCount = 0;

    lines.forEach(line => {
        const uLine = line.toUpperCase();
        if (uLine.startsWith('TS')) {
            const val = line.replace(/^TS[:\s]*/i, '').trim().toUpperCase();
            if (val) currentTS = val;
        } else if (uLine.startsWith('KD')) {
            // KD line, skip or store
        } else if (uLine.startsWith('KJ')) {
            currentAnswer = line.replace(/^KJ[:\s]*/i, '').trim();
        } else if (uLine.startsWith('ABS')) {
            // ABS line, skip
        } else if (pointerRegex.test(line)) {
            saveCurrent();
            groupCount = pointerRange(line);
            inPassage = true;
            pendingPassage = '';
            pendingImg = '';
        } else if (/^\d+[\.\)]\s?/.test(line)) {
            saveCurrent();
            const qText = line.replace(/^\d+[\.\)]\s*/, '');
            let prefix = '';
            if (groupCount > 0) {
                if (pendingPassage) prefix = pendingPassage + '\n';
                if (pendingImg) currentImg = pendingImg;
                groupCount--;
                if (groupCount === 0) { pendingPassage = ''; pendingImg = ''; }
            }
            currentQ = { question: prefix + qText };
            inPassage = false;
        } else if (/^\[Gambar Opsi ([A-E]):\s*(.*?)\]/i.test(line)) {
            // Penanda eksplisit dari "Muat dari bank" (round-trip): gambar
            // menempel ke huruf itu apa pun isi teks opsinya.
            const match = line.match(/^\[Gambar Opsi ([A-E]):\s*(.*?)\]/i);
            if (match && match[2]) {
                currentOptionImages['ABCDE'.indexOf(match[1].toUpperCase())] = match[2].trim();
            }
        } else if (/^\[Gambar:\s*(.*?)\]/i.test(line)) {
            const match = line.match(/^\[Gambar:\s*(.*?)\]/i);
            if (match && match[1]) {
                if (inPassage) pendingImg = match[1].trim();
                // Gambar yang mengikuti opsi tanpa teks adalah gambar opsi itu.
                else if (lastOptionIdx >= 0 && !(currentOptions[lastOptionIdx] || '').trim()) {
                    currentOptionImages[lastOptionIdx] = match[1].trim();
                    lastOptionIdx = -1;
                }
                else currentImg = match[1].trim();
            }
        } else if (/^[A-Ea-e][\.\)]\s/.test(line) || (currentQ && /^[A-Ea-e]\s/.test(line))) {
            const optText = line.replace(/^[A-Ea-e][\.\)]?\s*/, '');
            currentOptions.push(optText);
            lastOptionIdx = currentOptions.length - 1;
        } else if (currentQ && /^[A-Ea-e][\.\)]?$/.test(line)) {
            // Option letter on its own line, push an empty option to be filled by the next line
            currentOptions.push('');
            lastOptionIdx = currentOptions.length - 1;
        } else if (/^(kunci\s*jawaban|kunci|jawaban|ans)[:\s]/i.test(line)) {
            currentAnswer = line.replace(/^(kunci\s*jawaban|kunci|jawaban|ans)[:\s]*/i, '').trim();
        } else if (/^(pembahasan|penjelasan|expl)[:\s]/i.test(line)) {
            currentExp = line.replace(/^(pembahasan|penjelasan|expl)[:\s]*/i, '').trim();
        } else if (inPassage) {
            // Baris bacaan kelompok soal berikut, dititipkan ke soal berikut.
            pendingPassage += (pendingPassage ? '\n' : '') + line;
        } else if (line.startsWith('• ')) {
            // Baris tabel: isi soal yang sedang berjalan, bukan opsi.
            if (currentQ) currentQ.question += (currentQ.question ? '\n' : '') + line;
        } else if (currentQ) {
            if (currentExp) {
                currentExp += ' ' + line;
            } else if (currentOptions.length > 0 && currentOptions[currentOptions.length - 1] === '') {
                // Fill the empty option that was just a letter on the previous line
                currentOptions[currentOptions.length - 1] = line;
            } else if (currentOptions.length > 0) {
                currentOptions[currentOptions.length - 1] += ' ' + line;
            } else {
                currentQ.question += (currentQ.question ? ' ' : '') + line;
            }
        } else {
            if (line.length > 2 && !['TS','KD','KJ','ABS','PERHATIAN'].includes(uLine)) {
                saveCurrent();
                currentQ = { question: line };
            }
        }
    });
    saveCurrent();

    saveState('questionBank');
    closeModal();
    showToast(`Berhasil mengimpor ${addedCount} butir soal!`, 'success');
    renderQuestionBankModule(document.getElementById('view-container'));
}

// Exports
window.renderQuestionBankModule = renderQuestionBankModule;
window.selectQuestionBankGroup = selectQuestionBankGroup;
window.selectBankCollection = selectBankCollection; // QB_COLLECTIONS_V1
window.openBankCollectionModal = openBankCollectionModal;
window.saveBankCollection = saveBankCollection;
window.deleteBankCollection = deleteBankCollection;
window.filterImportBankCodesByCollection = filterImportBankCodesByCollection;
window.openQuestionBankGroupModal = openQuestionBankGroupModal;
window.saveQuestionBankGroup = saveQuestionBankGroup;
window.deleteQuestionBankGroup = deleteQuestionBankGroup;
window.deleteIndividualQuestion = deleteIndividualQuestion;
window.cleanupOrphanQuestions = cleanupOrphanQuestions;
window.openAIGeneratorModal = openAIGeneratorModal;
window.executeNonAIGenerator = executeNonAIGenerator;
window.executeAIGenerator = executeAIGenerator;
window.generateEnrichmentNonAI = generateEnrichmentNonAI;
window.downloadWordTemplate = downloadWordTemplate;
window.openPreviewQuestionBankModal = openPreviewQuestionBankModal;
window.togglePreviewAnswers = togglePreviewAnswers;
window.togglePreviewExplanations = togglePreviewExplanations;
window.printQuestionPaper = printQuestionPaper;
window.downloadWordFromPreview = downloadWordFromPreview;
window.openQuestionImportModal = openQuestionImportModal;
window.openConvertQuestionModal = openConvertQuestionModal;
window.autoConvertMathToLatex = autoConvertMathToLatex;
window.loadActiveBankQuestionsToConvert = loadActiveBankQuestionsToConvert;
window.runQuestionConversion = runQuestionConversion;
window.parseRawTextToCBTFormat = parseRawTextToCBTFormat;
window.switchConvertTab = switchConvertTab;
window.copyConvertedTextToClipboard = copyConvertedTextToClipboard;
window.downloadConvertedTextFile = downloadConvertedTextFile;
window.downloadConvertedWordDoc = downloadConvertedWordDoc;
window.handleConvertWordFileUpload = handleConvertWordFileUpload;
window.parseWordHtmlToText = parseWordHtmlToText;
window.downloadQuestionImportTemplate = downloadQuestionImportTemplateWord;
window.downloadQuestionImportTemplateWord = downloadQuestionImportTemplateWord;
window.downloadQuestionImportTemplateExcel = downloadQuestionImportTemplateExcel;
window.handleQuestionImportFile = handleQuestionImportFile;
window.handleQuestionWordImport = handleQuestionImportFile;
window.handleQuestionDirectTextImport = handleQuestionDirectTextImport;
window.openTemplateGuideModal = openTemplateGuideModal;
window.openAddSingleQuestionModal = openAddSingleQuestionModal;
window.openEditSingleQuestionModal = openEditSingleQuestionModal;
window.toggleSingleQTypeOptions = toggleSingleQTypeOptions;
window.handleSingleQImageUpload = handleSingleQImageUpload;
window.saveSingleQuestion = saveSingleQuestion;
window.renderGradesModule = renderGradesModule;
window.handleGradeClassChange = handleGradeClassChange;
window.handleGradeSubjectChange = handleGradeSubjectChange;
window.handleSingleGradeChange = handleSingleGradeChange;
window.saveCurrentDOMGradesToState = saveCurrentDOMGradesToState;
window.saveAllMatrixGrades = saveAllMatrixGrades;
window.openAddGradeColumnModal = openAddGradeColumnModal;
window.confirmAddGradeColumn = confirmAddGradeColumn;
// Geser urutan kolom nilai (kiri/kanan) dan simpan urutan barunya
window.moveGradeCategory = function(catName, dir) {
    const selectedClassId = appState.activeGradeClassId;
    const selectedSubject = appState.activeGradeSubject || 'ALL';
    const activeKey = String(selectedClassId) + '_' + String(selectedSubject);
    if (!appState.customGradeColumns) appState.customGradeColumns = {};
    let list = (appState.customGradeColumns[activeKey] || []).map(c => String(c));
    const lower = String(catName).toLowerCase();
    let idx = list.findIndex(c => c.toLowerCase() === lower);
    if (idx < 0) { list.push(String(catName)); idx = list.length - 1; }
    const swap = idx + (dir === 'left' ? -1 : 1);
    if (swap < 0 || swap >= list.length) return;
    [list[idx], list[swap]] = [list[swap], list[idx]];
    appState.customGradeColumns[activeKey] = list;
    safeSetLocalStorage('madrasah_customGradeColumns', appState.customGradeColumns);
    saveState('customGradeColumns');
    // sinkronkan juga ke gradeCategories global (urut sama) utk server
    appState.gradeCategories = [...list];
    safeSetLocalStorage('madrasah_gradeCategories', appState.gradeCategories);
    saveState('gradeCategories');
    fetch('/api/grade-categories', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gradeCategories: list }) }).catch(() => {});
    saveCurrentDOMGradesToState();
    showToast('Urutan kolom disimpan.', 'success');
    renderGradesModule(document.getElementById('view-container'));
};

window.printGradesMatrix = printGradesMatrix;
window.exportGradesMatrixExcel = exportGradesMatrixExcel;
window.renderJournalModule = renderJournalModule;
window.openJournalModal = openJournalModal;
window.openEditJournalModal = openEditJournalModal;
window.saveEditedJournal = saveEditedJournal;
window.deleteJournal = deleteJournal;
window.saveJournal = saveJournal;
window.downloadJournalAsWord = downloadJournalAsWord;

window.openImportConvertedToBankModal = openImportConvertedToBankModal;
window.toggleImportBankMode = toggleImportBankMode;
window.closeImportBankModal = closeImportBankModal;
window.executeImportConvertedToBank = executeImportConvertedToBank;

window.openExportCbtTableFilterModal = openExportCbtTableFilterModal;
window.toggleCbtNumFilterInput = toggleCbtNumFilterInput;
window.executeExportCbtTableWord = executeExportCbtTableWord;

// Automatically expose functions and state to window for global inline handlers
Object.assign(window, {
  getTeacherAllowedSubjects,
  renderQuestionBankModule,
  selectQuestionBankGroup,
  selectBankCollection,
  openBankCollectionModal,
  saveBankCollection,
  deleteBankCollection,
  openQuestionBankGroupModal,
  saveQuestionBankGroup,
  deleteQuestionBankGroup,
  deleteIndividualQuestion,
  cleanupOrphanQuestions,
  openAIGeneratorModal,
  executeAIGenerator,
  downloadWordTemplate,
  openPreviewQuestionBankModal,
  togglePreviewAnswers,
  togglePreviewExplanations,
  printQuestionPaper,
  downloadWordFromPreview,
  openExportCbtTableFilterModal,
  toggleCbtNumFilterInput,
  executeExportCbtTableWord,
  renderGradesModule,
  handleGradeClassChange,
  handleGradeSubjectChange,
  handleSingleGradeChange,
  saveCurrentDOMGradesToState,
  saveAllMatrixGrades,
  openAddGradeColumnModal,
  confirmAddGradeColumn,
  printGradesMatrix,
  exportGradesMatrixExcel,
  openGradeImportExcelModal,
  gradeImportExcelFileChosen,
  gradeImportExcelSheetChosen,
  gradeImportRenderPreview,
  gradeImportRowStudentChange,
  gradeImportGroupClassChange,
  gradeImportRenameToggle,
  gradeImportRenameAll,
  gradeImportSave,
  renderJournalModule,
  openJournalModal,
  openEditJournalModal,
  saveEditedJournal,
  deleteJournal,
  generateEnrichmentNonAI,
  generateEnrichmentAI,
  saveJournal,
  downloadJournalAsWord,
  openQuestionImportModal,
  openConvertQuestionModal,
  autoConvertMathToLatex,
  loadActiveBankQuestionsToConvert,
  runQuestionConversion,
  parseRawTextToCBTFormat,
  switchConvertTab,
  copyConvertedTextToClipboard,
  downloadConvertedTextFile,
  downloadConvertedWordDoc,
  openImportConvertedToBankModal,
  toggleImportBankMode,
  closeImportBankModal,
  executeImportConvertedToBank,
  handleConvertWordFileUpload,
  parseWordHtmlToText,
  downloadQuestionImportTemplate: downloadQuestionImportTemplateWord,
  downloadQuestionImportTemplateWord,
  downloadQuestionImportTemplateExcel,
  handleQuestionImportFile,
  handleQuestionWordImport: handleQuestionImportFile,
  handleQuestionDirectTextImport,
  openTemplateGuideModal,
  openAddSingleQuestionModal,
  openEditSingleQuestionModal,
  toggleSingleQTypeOptions,
  handleSingleQImageUpload,
  saveSingleQuestion
});


// ===================== E-RAPORT TEMPLATE FILLER (Manajemen Nilai) =====================
// Template ditampilkan PERSIS apa adanya; satu-satunya perubahan: kolom Nilai
// terisi otomatis dari rumus (bobot harian+ujian, penalti keluar tab, floor KKM)
// dan bisa diedit manual. Tidak ada kolom tambahan.
let erState = { wb: null, sheetNames: [], activeSheet: null, matchMap: {}, kkm: 75, penentuCategory: '', gradesList: null, gradesLoaded: false };

function erNormalizeName(s) {
    return String(s || '').toLowerCase()
        .replace(/[.,'"()\u060C]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

// ERAPORT_NISN_CLOSE_V1: template RDM membawa kolom Nisn — cocokkan lewat
// NISN dulu (pasti, lintas kelas), baru nama di SEMUA siswa (bukan hanya
// kelas aktif di Manajemen Nilai), termasuk singkatan nama.
function erFindStudent(nameRaw, nisnRaw) {
    const students = appState.students || [];
    const nisnDigits = String(nisnRaw === undefined || nisnRaw === null ? '' : nisnRaw).replace(/[^0-9]/g, '');
    if (nisnDigits.length >= 5) {
        const byNisn = students.filter(s => String(s.nisn || s.nis || '').replace(/[^0-9]/g, '') === nisnDigits);
        if (byNisn.length === 1) return { student: byNisn[0], confidence: 'exact' };
        if (byNisn.length > 1) return { student: null, confidence: 'ambiguous', candidates: byNisn.map(c => c.name) };
    }
    const norm = erNormalizeName(nameRaw);
    if (!norm) return null;
    const exactAll = students.filter(s => erNormalizeName(s.name) === norm);
    if (exactAll.length === 1) return { student: exactAll[0], confidence: 'exact' };
    if (exactAll.length > 1) {
        const inClass = exactAll.filter(s => String(s.classId || s.class_id) === String(appState.activeGradeClassId));
        if (inClass.length === 1) return { student: inClass[0], confidence: 'exact' };
        return { student: null, confidence: 'ambiguous', candidates: exactAll.map(c => c.name) };
    }
    const abbr = students.filter(s => gradeImportAbbrTokensMatch(nameRaw, s.name));
    if (abbr.length === 1) return { student: abbr[0], confidence: 'fuzzy' };
    if (abbr.length > 1) return { student: null, confidence: 'ambiguous', candidates: abbr.map(c => c.name) };
    const cand = students.filter(s => {
        const n = erNormalizeName(s.name);
        return n && (n.includes(norm) || norm.includes(n));
    });
    if (cand.length === 1) return { student: cand[0], confidence: 'fuzzy' };
    if (cand.length > 1) return { student: null, confidence: 'ambiguous', candidates: cand.map(c => c.name) };
    return { student: null, confidence: 'none' };
}

function erSetLoadStatus(text, kind) {
    const el = document.getElementById('er-load-status');
    if (!el) return;
    el.textContent = text || '';
    el.className = 'text-[11px] font-semibold ' + (kind === 'error' ? 'text-rose-600' : kind === 'ok' ? 'text-emerald-700' : 'text-slate-500');
}

// ERAPORT_PENENTU_NILAI_V1: nilai penentu diambil dari kolom Daftar Nilai
// (judul nilai/kategori di Manajemen Nilai), BUKAN dari jadwal ujian CBT.
// Daftar nilai dimuat segar dari server agar tidak bergantung isi browser ini.
function erGradesSource() {
    return erState.gradesList || appState.grades || [];
}

async function erLoadGradesFresh(force) {
    if (!force && erState.gradesLoaded && erState.gradesList) return true;
    const btn = document.getElementById('er-recompute-btn');
    const btnHtml = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i>Memuat nilai…'; }
    erSetLoadStatus('Memuat daftar nilai dari server…');
    try {
        const res = await fetch('/api/grades', { cache: 'no-store' });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data || data.success === false || !Array.isArray(data.grades)) {
            throw new Error((data && data.message) || 'Server tidak mengembalikan daftar nilai.');
        }
        erState.gradesList = data.grades;
        erState.gradesLoaded = true;
        return true;
    } catch (err) {
        erState.gradesList = appState.grades || [];
        erState.gradesLoaded = true;
        erSetLoadStatus('Gagal memuat daftar nilai dari server (' + (err.message || err) + ') — memakai data nilai di browser ini.', 'error');
        return false;
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = btnHtml; }
    }
}

// Kolom nilai (judul nilai) untuk mapel terpilih, dengan jumlah siswa yang
// punya nilai di kolom itu. Urutan: jumlah siswa terbanyak dulu.
function erPenentuCategories(subjectName) {
    const subj = String(subjectName || '').trim().toLowerCase();
    const byCat = new Map();
    erGradesSource().forEach(g => {
        if (!g || g.score === undefined || g.score === null || g.score === '') return;
        if (String(g.subjectName || '').trim().toLowerCase() !== subj) return;
        const cat = String(g.category || '').trim();
        if (!cat) return;
        const key = cat.toLowerCase();
        if (!byCat.has(key)) byCat.set(key, { name: cat, students: new Set() });
        byCat.get(key).students.add(String(g.studentId));
    });
    return Array.from(byCat.values())
        .map(c => ({ name: c.name, count: c.students.size }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

function erGradeFor(studentId, category) {
    const subj = String(erState.subjectName || '').trim().toLowerCase();
    const cat = String(category || '').trim().toLowerCase();
    if (!cat) return null;
    const g = erGradesSource().find(x =>
        String(x.studentId) === String(studentId) &&
        String(x.subjectName || '').trim().toLowerCase() === subj &&
        String(x.category || '').trim().toLowerCase() === cat &&
        x.score !== undefined && x.score !== null && x.score !== ''
    );
    return g ? Number(g.score) : null;
}

function erPopulatePenentuSelect() {
    const sel = document.getElementById('er-penentu-select');
    if (!sel) return;
    const cats = erPenentuCategories(erState.subjectName);
    const prev = erState.penentuCategory || '';
    sel.innerHTML = '<option value="">— Pilih kolom nilai penentu —</option>' +
        cats.map(c => `<option value="${qbEscapeAttr(c.name)}">${qbEscapeHtml(c.name)} (${c.count} siswa)</option>`).join('');
    let chosen = cats.find(c => c.name.toLowerCase() === prev.toLowerCase());
    if (!chosen) chosen = cats.find(c => c.name.toLowerCase() === 'am') || cats[0] || null;
    erState.penentuCategory = chosen ? chosen.name : '';
    sel.value = erState.penentuCategory;
    if (!cats.length) {
        erSetLoadStatus(`Belum ada kolom nilai untuk mapel "${erState.subjectName}" di Daftar Nilai — isi nilai dulu di Manajemen Nilai, atau ganti mapel di atas.`, 'error');
    } else if (chosen) {
        erSetLoadStatus(`Daftar nilai termuat. Penentu "${chosen.name}": ${chosen.count} siswa punya nilai.`, 'ok');
    }
}

function erPopulateSubjectSelect() {
    const sel = document.getElementById('er-subject-select');
    if (!sel) return;
    const names = [];
    const seen = new Set();
    const add = (n) => { const v = String(n || '').trim(); if (v && !seen.has(v.toLowerCase())) { seen.add(v.toLowerCase()); names.push(v); } };
    (appState.subjects || []).forEach(s => add(s && (s.name || s.subjectName)));
    erGradesSource().forEach(g => add(g && g.subjectName));
    if (erState.subjectName && !seen.has(erState.subjectName.toLowerCase())) names.unshift(erState.subjectName);
    sel.innerHTML = names.map(n => `<option value="${qbEscapeAttr(n)}">${qbEscapeHtml(n)}</option>`).join('');
    sel.value = erState.subjectName || (names[0] || '');
    erState.subjectName = sel.value;
}

function erDailyAverage(subjectName, studentId) {
    // Rata-rata harian = semua kolom nilai mapel ini SELAIN kolom penentu.
    const penentu = String(erState.penentuCategory || '').trim().toLowerCase();
    const gs = erGradesSource().filter(g =>
        String(g.studentId) === String(studentId) &&
        (String(g.subjectName || '').trim().toLowerCase() === String(subjectName || '').trim().toLowerCase()) &&
        String(g.category || '').trim().toLowerCase() !== penentu &&
        g.score !== undefined && g.score !== null && g.score !== ''
    );
    if (!gs.length) return null;
    return gs.reduce((a, g) => a + Number(g.score), 0) / gs.length;
}

function erComputeRow(row) {
    // row: {studentId, name}
    // Rumus: bobot harian × rata harian (kolom selain penentu) + bobot
    // penentu × nilai kolom penentu, lalu floor KKM. Siswa tanpa nilai di
    // kolom penentu → kosong.
    const cfg = erState;
    const penentuVal = erGradeFor(row.studentId, cfg.penentuCategory);
    if (penentuVal === null || penentuVal === undefined || isNaN(penentuVal)) return { nilai: '' };
    const daily = erDailyAverage(cfg.subjectName, row.studentId);
    let base;
    if (daily === null || isNaN(daily)) base = penentuVal;
    else base = (daily * (cfg.wHar / 100)) + (penentuVal * (cfg.wUjian / 100));
    let nilai = Math.round(base * 100) / 100;
    if (cfg.kkm && nilai < cfg.kkm) nilai = cfg.kkm;
    // ERAPORT_SHIFT_V1: geseran manual king (panah naik/turun) diterapkan
    // sesudah KKM, dibatasi 0-100.
    if (cfg.shift) nilai = Math.round((nilai + cfg.shift) * 100) / 100;
    nilai = Math.max(0, Math.min(100, nilai));
    return { nilai: nilai };
}

function openERaportModal() {
    if (!window.XLSX && window.ensureVendor) { window.ensureVendor('xlsx').then(() => openERaportModal()).catch(() => showToast('Library Excel gagal dimuat.', 'error')); return; }
    if (!window.XLSX) { showToast('Library Excel belum dimuat.', 'error'); return; }
    const modal = document.getElementById('modal-container');
    if (!modal) return;
    modal.innerHTML = `
        <div class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 overflow-y-auto">
            <div class="bg-white w-full max-w-5xl rounded-3xl shadow-2xl overflow-hidden my-6">
                <div class="p-5 bg-gradient-to-r from-indigo-600 to-indigo-700 text-white flex items-center justify-between sticky top-0 z-10">
                    <div class="flex items-center space-x-3">
                        <div class="w-10 h-10 bg-white/20 rounded-2xl flex items-center justify-between text-xl"><i class="fa-solid fa-file-arrow-up"></i></div>
                        <div>
                            <h3 class="font-bold text-base">e-Raport — Isi Template Nilai Sumatif</h3>
                            <p class="text-xs text-indigo-100">Import template (tampil persis apa adanya), kolom Nilai terisi otomatis sesuai rumus, edit manual bila perlu, lalu unduh.</p>
                        </div>
                    </div>
                    <button type="button" onclick="erCloseModal()" class="text-white/80 hover:text-white text-lg cursor-pointer"><i class="fa-solid fa-xmark"></i></button>
                </div>
                <div class="p-5 space-y-4 text-xs">
                    <div id="er-upload-zone" class="border-2 border-dashed border-slate-300 hover:border-indigo-500 rounded-2xl p-6 text-center bg-slate-50/50">
                        <i class="fa-solid fa-cloud-arrow-up text-2xl text-slate-400 mb-2 block"></i>
                        <p class="text-xs text-slate-600 mb-2 font-medium">Import template e-Raport (.xlsx) — template tampil persis apa adanya, hanya kolom Nilai yang diisi</p>
                        <input type="file" id="er-file-input" accept=".xlsx" onchange="erHandleFile(event)" class="hidden" />
                        <button type="button" onclick="document.getElementById('er-file-input').click()" class="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold shadow transition cursor-pointer">Pilih File Template</button>
                    </div>
                    <div id="er-work-area" class="hidden space-y-4"></div>
                </div>
            </div>
        </div>
    `;
    window.erCloseModal = () => { modal.innerHTML = ''; erState.wb = null; };
}

async function erHandleFile(ev) {
    const file = ev.target.files[0];
    if (!file) return;
    try {
        const data = await file.arrayBuffer();
        erState.originalData = data.slice(0); // simpan byte asli untuk export style-preserving
        const wb = XLSX.read(data, { type: 'array', cellStyles: true, cellDates: false });
        if (!wb.SheetNames || !wb.SheetNames.length) throw new Error('File tidak punya sheet.');
        erState.wb = wb;
        erState.sheetNames = wb.SheetNames.slice();
        erState.activeSheet = wb.SheetNames[0];
        // default config: subject of active grades page
        erState.subjectName = (appState.activeGradeSubject && appState.activeGradeSubject !== 'ALL') ? appState.activeGradeSubject : ((appState.subjects[0] || {}).name || '');
        erState.kkm = 75; erState.wHar = 50; erState.wUjian = 50;
        erState.shift = 0; erState.penentuCategory = ''; erState.gradesList = null; erState.gradesLoaded = false;
        erRenderWorkArea();
    } catch (err) {
        showToast('Gagal membaca template: ' + (err.message || err), 'error');
    }
}

function erRenderWorkArea() {
    const wb = erState.wb;
    const area = document.getElementById('er-work-area');
    if (!wb || !area) return;
    area.classList.remove('hidden');
    area.innerHTML = `
        <div class="bg-indigo-50 border border-indigo-100 rounded-2xl p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 items-end">
            <div>
                <label class="block text-[10px] font-bold uppercase text-slate-500 mb-1">Sheet</label>
                <select id="er-sheet-select" onchange="erSwitchSheet(this.value)" class="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold">
                    ${erState.sheetNames.map(n => `<option value="${n}" ${n === erState.activeSheet ? 'selected' : ''}>${n}</option>`).join('')}
                </select>
            </div>
            <div>
                <label class="block text-[10px] font-bold uppercase text-slate-500 mb-1">Mapel</label>
                <select id="er-subject-select" onchange="erRecompute()" class="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold"></select>
            </div>
            <div class="col-span-2">
                <label class="block text-[10px] font-bold uppercase text-slate-500 mb-1">Nilai Penentu (dari Daftar Nilai)</label>
                <select id="er-penentu-select" onchange="erRecompute()" class="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold"></select>
            </div>
            <div>
                <label class="block text-[10px] font-bold uppercase text-slate-500 mb-1">Bobot Harian %</label>
                <input type="number" id="er-whar" value="${erState.wHar}" min="0" max="100" onchange="erRecompute()" class="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold"/>
            </div>
            <div>
                <label class="block text-[10px] font-bold uppercase text-slate-500 mb-1">Bobot Penentu %</label>
                <input type="number" id="er-wujian" value="${erState.wUjian}" min="0" max="100" onchange="erRecompute()" class="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold"/>
            </div>
            <div>
                <label class="block text-[10px] font-bold uppercase text-slate-500 mb-1">KKM (batas bawah)</label>
                <input type="number" id="er-kkm" value="${erState.kkm}" min="0" max="100" onchange="erRecompute()" class="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold"/>
            </div>

            <div class="flex items-end gap-2 lg:col-span-2">
                <button type="button" id="er-recompute-btn" onclick="erRecompute(true)" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white rounded-xl font-bold shadow transition cursor-pointer"><i class="fa-solid fa-wand-magic-sparkles mr-1"></i>Hitung Otomatis</button>
                <button type="button" onclick="erDownload()" class="px-4 py-2 bg-indigo-700 hover:bg-indigo-800 text-white rounded-xl font-bold shadow transition cursor-pointer"><i class="fa-solid fa-download mr-1"></i>Unduh .xlsx</button>
                <button type="button" onclick="erCloseModal()" class="px-4 py-2 bg-white hover:bg-rose-50 border border-slate-300 text-rose-600 rounded-xl font-bold shadow transition cursor-pointer"><i class="fa-solid fa-xmark mr-1"></i>Tutup</button>
            </div>
            <div class="flex items-end gap-2 lg:col-span-2">
                <div>
                    <label class="block text-[10px] font-bold uppercase text-slate-500 mb-1">Geser Semua Nilai</label>
                    <div class="flex items-center gap-1.5">
                        <button type="button" onclick="erShiftAll(-1)" title="Turunkan semua nilai" class="px-3 py-2 bg-white hover:bg-rose-50 border border-slate-200 text-rose-600 rounded-xl font-bold shadow-sm transition cursor-pointer"><i class="fa-solid fa-arrow-down"></i></button>
                        <input type="number" id="er-shift-step" value="1" min="1" max="50" class="w-14 px-2 py-2 bg-white border border-slate-200 rounded-xl text-xs font-bold text-center"/>
                        <button type="button" onclick="erShiftAll(1)" title="Naikkan semua nilai" class="px-3 py-2 bg-white hover:bg-emerald-50 border border-slate-200 text-emerald-600 rounded-xl font-bold shadow-sm transition cursor-pointer"><i class="fa-solid fa-arrow-up"></i></button>
                        <span id="er-shift-label" class="text-[11px] font-semibold text-slate-500"></span>
                    </div>
                </div>
            </div>
        </div>
        <div id="er-load-status" class="text-[11px] font-semibold text-slate-500"></div>
        <div id="er-match-summary" class="text-[11px] font-semibold text-slate-600"></div>
        <div class="border border-slate-200 rounded-2xl overflow-hidden">
            <div class="overflow-x-auto max-h-[420px] overflow-y-auto"><div id="er-grid"></div></div>
        </div>
    `;
    erRenderGrid();
    erRecompute();
}

function erSwitchSheet(name) {
    // simpan edit manual/geseran sheet aktif sebelum berpindah
    try { erCollectGridEdits(); } catch (e) {}
    erState.activeSheet = name;
    erRenderGrid();
    erApplyAutoToSheet();
}

function erRenderGrid() {
    const wb = erState.wb;
    const grid = document.getElementById('er-grid');
    if (!wb || !grid) return;
    const ws = wb.Sheets[erState.activeSheet];
    if (!ws) { grid.innerHTML = '<div class="p-6 text-slate-400 text-xs">Sheet tidak ditemukan.</div>'; return; }
    const range = XLSX.utils.decode_range(ws['!ref'] || 'A1');
    // locate header row: row containing 'Nama' + 'Nilai'
    let headerRow = -1, colNama = -1, colNilai = -1;
    for (let r = range.s.r; r <= Math.min(range.e.r, 15); r++) {
        for (let c = range.s.c; c <= range.e.c; c++) {
            const cell = ws[XLSX.utils.encode_cell({ r, c })];
            const v = String(cell && cell.v || '').trim().toLowerCase();
            if (v === 'nama') { headerRow = r; colNama = c; }
            if (v === 'nilai') colNilai = c;
        }
        if (headerRow !== -1 && colNilai !== -1) break;
    }
    if (headerRow === -1 || colNilai === -1) {
        grid.innerHTML = '<div class="p-6 text-slate-400 text-xs">Format tidak dikenal: butuh kolom "Nama" dan "Nilai".</div>';
        return;
    }
    erState.headerRow = headerRow; erState.colNama = colNama; erState.colNilai = colNilai;
    // kolom ID Siswa disembunyikan di tampilan (terlalu panjang) — tetap utuh di file export
    let colID = -1, colNisn = -1;
    for (let c = range.s.c; c <= range.e.c; c++) {
        const v = String((ws[XLSX.utils.encode_cell({ r: headerRow, c })] || {}).v || '').trim().toLowerCase();
        if (v === 'id siswa') colID = c;
        if (v === 'nisn' || v === 'nis') colNisn = c;
    }
    erState.colID = colID;
    erState.colNisn = colNisn;
    // Tampilan = template persis, kecuali ID Siswa disembunyikan
    let html = '<table class="w-full text-xs border-collapse bg-white"><thead><tr>';
    for (let c = range.s.c; c <= range.e.c; c++) {
        if (c === colID) continue;
        const isNilai = c === colNilai;
        const label = String((ws[XLSX.utils.encode_cell({ r: headerRow, c })] || {}).v || '');
        html += `<th class="px-2 py-2 border border-slate-200 bg-slate-100 font-bold text-[11px] ${isNilai ? 'text-indigo-700' : 'text-slate-500'}">${qbEscapeHtml(label) || '&nbsp;'}</th>`;
    }
    html += '</tr></thead><tbody>';
    let stats = { exact: 0, fuzzy: 0, ambiguous: 0, none: 0 };
    erState.matchMap = {};
    for (let r = headerRow + 1; r <= range.e.r; r++) {
        const nameCell = ws[XLSX.utils.encode_cell({ r, c: colNama })];
        const name = String(nameCell && nameCell.v || '').trim();
        if (!name) continue;
        const nisnCell = colNisn !== -1 ? ws[XLSX.utils.encode_cell({ r, c: colNisn })] : null;
        const m = erFindStudent(name, nisnCell && nisnCell.v !== undefined ? nisnCell.v : '');
        const st = m.student;
        erState.matchMap[r] = st ? st.id : null;
        if (st && m.confidence === 'exact') stats.exact++;
        else if (st && m.confidence === 'fuzzy') stats.fuzzy++;
        else if (m.confidence === 'ambiguous') stats.ambiguous++;
        else stats.none++;
        const rowBg = (!st || m.confidence !== 'exact') ? 'bg-amber-50' : (r % 2 ? '' : 'bg-slate-50/50');
        html += `<tr class="${rowBg}" data-er-row="${r}">`;
        for (let c = range.s.c; c <= range.e.c; c++) {
            if (c === colID) continue;
            if (c === colNilai) {
                const cur = ws[XLSX.utils.encode_cell({ r, c })];
                html += `<td class="px-2 py-1.5 border border-slate-200"><input data-er-nilai="${r}" type="number" value="${cur && cur.v !== undefined && cur.v !== null && cur.v !== '' ? cur.v : ''}" class="w-16 px-1.5 py-1 border border-slate-200 rounded-lg text-xs font-bold text-center focus:ring-2 focus:ring-indigo-500"/></td>`;
            } else {
                const cell = ws[XLSX.utils.encode_cell({ r, c })];
                const disp = (st && c === colNama) ? st.name : String(cell && cell.v !== undefined ? cell.v : '');
                html += `<td class="px-2 py-1.5 border border-slate-200 whitespace-nowrap ${c === colNama ? 'font-semibold text-slate-800' : 'text-slate-600'}" ${c === colNama ? `title="Template: ${qbEscapeAttr(name)}"` : ''}>${qbEscapeHtml(disp) || '&nbsp;'}</td>`;
            }
        }
        html += '</tr>';
    }
    html += '</tbody></table>';
    grid.innerHTML = html;
    const ms = document.getElementById('er-match-summary');
    if (ms) ms.innerHTML = `Match siswa: <b class="text-emerald-700">${stats.exact} cocok</b>, ${stats.fuzzy} mirip, ${stats.ambiguous} ragu, ${stats.none} tidak ketemu. Baris kuning = nama tidak cocok pasti — kolom Nilai bisa diisi manual. Nilai di bawah KKM otomatis jadi KKM. Siswa tanpa nilai di kolom penentu tetap kosong.`;
}

async function erRecompute(force) {
    const g = id => document.getElementById(id);
    if (!g('er-kkm')) return;
    erState.kkm = Number(g('er-kkm').value || 0);
    erState.wHar = Number(g('er-whar').value || 0);
    erState.wUjian = Number(g('er-wujian').value || 0);
    if (g('er-subject-select') && g('er-subject-select').value) erState.subjectName = g('er-subject-select').value;
    if (g('er-penentu-select')) erState.penentuCategory = g('er-penentu-select').value;
    // ERAPORT_PENENTU_NILAI_V1: muat daftar nilai segar dari server, lalu
    // segarkan pilihan mapel + kolom penentu sebelum menghitung.
    await erLoadGradesFresh(!!force);
    erPopulateSubjectSelect();
    erPopulatePenentuSelect();
    erRenderGrid();
    erApplyAutoToSheet();
}

function erCollectGridEdits() {
    const wb = erState.wb;
    const ws = wb.Sheets[erState.activeSheet];
    document.querySelectorAll('[data-er-nilai]').forEach(inp => {
        const r = Number(inp.getAttribute('data-er-nilai'));
        const ref = XLSX.utils.encode_cell({ r, c: erState.colNilai });
        const v = inp.value;
        if (v === '') { delete ws[ref]; }
        else {
            ws[ref] = ws[ref] || { t: 'n' };
            ws[ref].t = 'n'; ws[ref].v = Number(v);
        }
    });
}

function erApplyAutoToSheet() {
    // hitung tiap baris match & tulis ke input Nilai di grid (belum ujian → kosong)
    const wb = erState.wb, ws = wb.Sheets[erState.activeSheet];
    document.querySelectorAll('[data-er-nilai]').forEach(inp => {
        const r = Number(inp.getAttribute('data-er-nilai'));
        const sid = erState.matchMap[r];
        const nameCell = ws[XLSX.utils.encode_cell({ r, c: erState.colNama })];
        const name = String(nameCell && nameCell.v || '').trim();
        if (!sid || !name) return;
        const res = erComputeRow({ studentId: sid, name });
        inp.value = (res.nilai === '') ? '' : res.nilai;
    });
}

// ERAPORT_SHIFT_V1: panah naik/turun menggeser semua nilai terisi di grid
// sebesar langkah yang dipilih (dibatasi 0-100, baris kosong tetap kosong).
// Total geseran disimpan di erState.shift agar sheet lain dan hitung ulang
// berikutnya konsisten.
function erShiftAll(dir) {
    const stepEl = document.getElementById('er-shift-step');
    const step = Math.max(1, Math.min(50, Number(stepEl && stepEl.value) || 1));
    const delta = dir * step;
    erState.shift = Math.round(((erState.shift || 0) + delta) * 100) / 100;
    let moved = 0;
    document.querySelectorAll('[data-er-nilai]').forEach(inp => {
        if (inp.value === '' || inp.value === null || inp.value === undefined) return;
        const v = Number(inp.value);
        if (isNaN(v)) return;
        inp.value = Math.max(0, Math.min(100, Math.round((v + delta) * 100) / 100));
        moved++;
    });
    const label = document.getElementById('er-shift-label');
    if (label) label.textContent = erState.shift ? `total geser ${erState.shift > 0 ? '+' : ''}${erState.shift}` : '';
    if (!moved) showToast('Belum ada nilai terisi untuk digeser — klik Hitung Otomatis dulu.', 'warning');
}

function erDownload() {
    // Export style-preserving: patch nilai pada XML asli via JSZip, TIDAK lewat XLSX.write
    // (XLSX.write menghancurkan style/col width/sheet view template).
    (async () => {
        try {
            if (!erState.originalData) throw new Error('Data template asli tidak ada — import ulang template.');
            erCollectGridEdits();
            const JSZipMod = window.JSZip || (await import('jszip')).default;
            const JSZip = JSZipMod.default || JSZipMod;
            const zip = await JSZip.loadAsync(erState.originalData);
            // map sheet name -> worksheet file path dari workbook.xml + rels
            const wbXml = await zip.file('xl/workbook.xml').async('string');
            const relsXml = await zip.file('xl/_rels/workbook.xml.rels').async('string');
            const relMap = {};
            relsXml.replace(/<Relationship[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"[^>]*\/>/g, (m, id, target) => { relMap[id] = target; return m; });
            const sheetPaths = {};
            wbXml.replace(/<sheet[^>]*name="([^"]*)"[^>]*r:id="([^"]+)"[^>]*\/>/g, (m, name, rid) => {
                let t = relMap[rid] || '';
                if (t && !t.startsWith('xl/')) t = 'xl/' + t.replace(/^\/+/, '');
                sheetPaths[name] = t; return m;
            });
            const penentuCategory = erState.penentuCategory;
            const patchedSheets = [];
            for (const sheetName of erState.sheetNames) {
                const path = sheetPaths[sheetName];
                if (!path || !zip.file(path)) continue;
                let xml = await zip.file(path).async('string');
                // temukan header row & kolom Nama/Nilai dari XML (row dengan <c t="s" ...><v>idx</v> — resolve via sharedStrings)
                const ssXml = zip.file('xl/sharedStrings.xml') ? await zip.file('xl/sharedStrings.xml').async('string') : '';
                const sst = [];
                if (ssXml) {
                    const re = /<si>([\s\S]*?)<\/si>/g; let mm;
                    while ((mm = re.exec(ssXml))) {
                        sst.push((mm[1].match(/<t[^>]*>([\s\S]*?)<\/t>/g) || []).map(t => t.replace(/<[^>]+>/g, '')).join(''));
                    }
                }
                const cellStr = (cxml) => {
                    const t = /t="([^"]+)"/.exec(cxml);
                    const v = /<v>([\s\S]*?)<\/v>/.exec(cxml);
                    if (!v) return '';
                    if (t && t[1] === 's' && v) { const i = parseInt(v[1], 10); return (sst[i] !== undefined) ? sst[i] : ''; }
                    return v[1];
                };
                // parse rows: cari header
                let headerRow = -1, colNama = -1, colNilai = -1, colNisnDl = -1;
                const rowRe = /<row[^>]*r="(\d+)"[^>]*>([\s\S]*?)<\/row>/g;
                let rm;
                const rowsFound = [];
                while ((rm = rowRe.exec(xml))) rowsFound.push({ r: parseInt(rm[1], 10), body: rm[2] });
                for (const row of rowsFound.slice(0, 15)) {
                    const cellRe = /<c[^>]*r="([A-Z]+)(\d+)"[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g;
                    let cm;
                    while ((cm = cellRe.exec(row.body))) {
                        const v = cellStr(cm[0]).trim().toLowerCase();
                        if (v === 'nama') { headerRow = row.r; colNama = colNameToIdx(cm[1]); }
                        if (v === 'nilai') colNilai = colNameToIdx(cm[1]);
                        if (v === 'nisn' || v === 'nis') colNisnDl = colNameToIdx(cm[1]);
                    }
                    if (headerRow !== -1 && colNilai !== -1) break;
                }
                if (headerRow === -1 || colNilai === -1) continue;
                // nilai final per baris: dari workbook state (sudah termasuk edit manual grid)
                const wbWs = erState.wb.Sheets[sheetName];
                if (!wbWs) continue;
                const range = XLSX.utils.decode_range(wbWs['!ref'] || 'A1');
                const changes = {}; // excelRow (1-based) -> {colLetter, value}
                // headerRow dari XML = 1-based; workbook SheetJS = 0-based → workbook row = r - 1
                for (let r = headerRow + 1; r <= range.e.r + 1; r++) {
                    const nameC = wbWs[XLSX.utils.encode_cell({ r: r - 1, c: colNama })];
                    const name = String(nameC && nameC.v || '').trim();
                    if (!name) continue;
                    const nisnC = colNisnDl !== -1 ? wbWs[XLSX.utils.encode_cell({ r: r - 1, c: colNisnDl })] : null;
                    const m = erFindStudent(name, nisnC && nisnC.v !== undefined ? nisnC.v : '');
                    const ref = XLSX.utils.encode_cell({ r: r - 1, c: colNilai });
                    const cur = wbWs[ref];
                    let val;
                    if (cur && cur.v !== undefined && cur.v !== null && cur.v !== '') {
                        val = cur.v; // nilai di workbook state (auto + manual edits)
                    } else if (m.student && penentuCategory) {
                        const res = erComputeRow({ studentId: m.student.id, name });
                        val = (res.nilai === '') ? '' : res.nilai;
                    } else {
                        continue; // tidak match & tidak ada nilai state → biarkan template
                    }
                    const colLetter = colIdxToName(colNilai);
                    // r = baris 0-based di SheetJS; XML pakai 1-based → +1
                    changes[r] = { colLetter, val };
                }
                if (!Object.keys(changes).length) continue;
                // patch XML: replace nilai di <c r="F7" ...>...</c> untuk baris terkait
                xml = xml.replace(/<c[^>]*r="([A-Z]+)(\d+)"[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g, (cxml, colL, rowS) => {
                    const r = parseInt(rowS, 10);
                    if (!changes[r] || changes[r].colLetter !== colL) return cxml;
                    const val = changes[r].val;
                    if (val === '') return ''; // kosongkan: hapus cell (template punya nilai lama)
                    // pertahankan style attr s=".."
                    const sAttr = / s="(\d+)"/.exec(cxml);
                    return `<c r="${colL}${rowS}"${sAttr ? ` s="${sAttr[1]}"` : ''} t="n"><v>${val}</v></c>`;
                });
                zip.file(path, xml);
                patchedSheets.push(sheetName);
            }
            const blob = await zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', compression: 'DEFLATE' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'Template_Nilai_Sumatif_TERISI.xlsx';
            document.body.appendChild(a); a.click(); document.body.removeChild(a);
            URL.revokeObjectURL(url);
            showToast('Template e-Raport terisi berhasil diunduh (' + patchedSheets.length + ' sheet)!', 'success');
        } catch (err) {
            showToast('Gagal membuat file: ' + (err.message || err), 'error');
        }
    })();
}
function colNameToIdx(letters) {
    let n = 0;
    for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
    return n - 1;
}
function colIdxToName(idx) {
    let s = '';
    idx++;
    while (idx > 0) { const m = (idx - 1) % 26; s = String.fromCharCode(65 + m) + s; idx = Math.floor((idx - 1) / 26); }
    return s;
}

window.openERaportModal = openERaportModal;
window.erHandleFile = erHandleFile;
window.erCloseModal;
window.erSwitchSheet = erSwitchSheet;
window.erRecompute = erRecompute;
window.erShiftAll = erShiftAll;
window.erDownload = erDownload;
window.erApplyAutoToSheet = erApplyAutoToSheet;

// VENDOR_LAZY_V1 — vendor library (xlsx/jsPDF/mammoth/pdf.js/KaTeX/JSZip)
// tidak lagi dimuat blocking di index.html. Tiap library dimuat sekali,
// hanya saat fiturnya pertama dipakai, lewat window.ensureVendor(nama).
const __vendorScriptCache = new Map();

function loadScriptOnce(url) {
    if (__vendorScriptCache.has(url)) return __vendorScriptCache.get(url);
    const promise = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = url;
        script.async = true;
        script.onload = () => resolve(url);
        script.onerror = () => {
            __vendorScriptCache.delete(url); // gagal boleh dicoba lagi
            script.remove();
            reject(new Error('Gagal memuat ' + url));
        };
        document.head.appendChild(script);
    });
    __vendorScriptCache.set(url, promise);
    return promise;
}

const VENDOR_LIBS = {
    xlsx: { global: 'XLSX', label: 'Excel', urls: ['/vendor/xlsx/xlsx.full.min.js'] },
    jszip: { global: 'JSZip', label: 'ZIP', urls: ['/vendor/jszip/jszip.min.js'] },
    jspdf: { global: 'jspdf', label: 'PDF', urls: ['/vendor/jspdf/jspdf.umd.min.js', '/vendor/jspdf/jspdf.plugin.autotable.min.js'] },
    mammoth: { global: 'mammoth', label: 'Word', urls: ['/vendor/mammoth/mammoth.browser.min.js'] },
    pdfjs: { global: 'pdfjsLib', label: 'PDF', urls: ['/vendor/pdfjs/pdf.min.js'] },
    katex: { global: 'renderMathInElement', label: 'rumus', urls: ['/vendor/katex/katex.min.js', '/vendor/katex/contrib/auto-render.min.js'] }
};

let __vendorLoadingCount = 0;
function __vendorIndicator(show, label) {
    let el = document.getElementById('vendor-lazy-loading');
    if (show) {
        __vendorLoadingCount++;
        if (!el) {
            el = document.createElement('div');
            el.id = 'vendor-lazy-loading';
            el.setAttribute('role', 'status');
            el.style.cssText = 'position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:99999;background:#0b3d2e;color:#fff;font:600 13px system-ui,sans-serif;padding:10px 18px;border-radius:999px;box-shadow:0 14px 30px -10px rgba(0,0,0,.5);pointer-events:none';
            document.body.appendChild(el);
        }
        el.textContent = 'Memuat alat ' + (label || '') + '…';
        el.style.display = 'block';
    } else {
        __vendorLoadingCount = Math.max(0, __vendorLoadingCount - 1);
        if (el && __vendorLoadingCount === 0) el.style.display = 'none';
    }
}

async function ensureVendor(name) {
    const lib = VENDOR_LIBS[name];
    if (!lib) throw new Error('Vendor tidak dikenal: ' + name);
    if (typeof window[lib.global] !== 'undefined') return window[lib.global];
    __vendorIndicator(true, lib.label);
    try {
        for (const url of lib.urls) await loadScriptOnce(url);
    } finally {
        __vendorIndicator(false);
    }
    if (typeof window[lib.global] === 'undefined') throw new Error('Library ' + lib.label + ' gagal dimuat.');
    return window[lib.global];
}

window.loadScriptOnce = loadScriptOnce;
window.ensureVendor = ensureVendor;

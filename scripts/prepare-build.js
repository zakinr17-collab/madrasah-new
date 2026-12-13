import fs from 'fs';
import path from 'path';

const publicDir = path.join(process.cwd(), 'public');
if (!fs.existsSync(publicDir)) {
  fs.mkdirSync(publicDir, { recursive: true });
}

const srcDir = path.join(process.cwd(), 'src');
if (fs.existsSync(srcDir)) {
  const files = fs.readdirSync(srcDir);
  for (const file of files) {
    if (file.endsWith('.js')) {
      try {
        fs.copyFileSync(path.join(srcDir, file), path.join(publicDir, file));
      } catch (err) {
        console.warn(`Could not copy ${file}:`, err.message);
      }
    }
  }
}
// PWA_ICONS_V1: favicon.ico asli (16/32/64) + icon PWA disimpan sebagai
// base64 teks di scripts/pwa-icons.json (push repo hanya menerima UTF-8),
// ditulis ke public/ di sini supaya ikut tersalin Vite ke dist saat build.
try {
  const icons = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'scripts', 'pwa-icons.json'), 'utf8'));
  for (const [name, b64] of Object.entries(icons)) {
    fs.writeFileSync(path.join(publicDir, name), Buffer.from(b64, 'base64'));
  }
  console.log('PWA icons written:', Object.keys(icons).join(', '));
} catch (err) {
  console.warn('Could not write PWA icons:', err.message);
}
console.log('Static assets prepared for build.');

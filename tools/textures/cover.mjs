// Обложка заставки: исходная картинка генератора → WebP 1024×1024. node tools/textures/cover.mjs <исходник.png>
import sharp from 'sharp';
const src = process.argv[2];
if (!src) throw new Error('Укажите исходную картинку');
const r = await sharp(src).resize(1024, 1024).webp({ quality: 80, effort: 6 }).toFile('assets/textures/cover.webp');
console.log('assets/textures/cover.webp', Math.round(r.size / 1024), 'КБ');

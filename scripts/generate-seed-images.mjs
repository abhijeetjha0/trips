import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const outDir = path.join(process.cwd(), 'public', 'seed');

const scenes = [
  {
    stem: 'spiti',
    top: '#0f2942',
    mid: '#1d5b79',
    low: '#e2b887',
    sun: '#fef08a',
    peak1: '#1e3a5f',
    peak2: '#2d4f73',
  },
  {
    stem: 'spiti-lake',
    top: '#172554',
    mid: '#0f766e',
    low: '#67e8f9',
    sun: '#fde68a',
    peak1: '#0f172a',
    peak2: '#1e293b',
  },
  {
    stem: 'meghalaya',
    top: '#064e3b',
    mid: '#15803d',
    low: '#86efac',
    sun: '#ecfccb',
    peak1: '#052e16',
    peak2: '#14532d',
  },
  {
    stem: 'rajasthan',
    top: '#7c2d12',
    mid: '#d97706',
    low: '#fde68a',
    sun: '#fffbeb',
    peak1: '#78350f',
    peak2: '#92400e',
  },
  {
    stem: 'rajasthan-lake',
    top: '#312e81',
    mid: '#c2410c',
    low: '#fbbf24',
    sun: '#fef3c7',
    peak1: '#1e1b4b',
    peak2: '#4338ca',
  },
  {
    stem: 'goa',
    top: '#0c4a6e',
    mid: '#0284c7',
    low: '#fcd34d',
    sun: '#fef9c3',
    peak1: '#0369a1',
    peak2: '#075985',
  },
  {
    stem: 'goa-sunset',
    top: '#581c87',
    mid: '#ea580c',
    low: '#fdba74',
    sun: '#fef08a',
    peak1: '#4c1d95',
    peak2: '#7c2d12',
  },
];

async function exists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function main() {
  await fs.mkdir(outDir, { recursive: true });

  for (const s of scenes) {
    const targets = [
      path.join(outDir, `${s.stem}.avif`),
      path.join(outDir, `${s.stem}.webp`),
      path.join(outDir, `${s.stem}-thumb.avif`),
      path.join(outDir, `${s.stem}-thumb.webp`),
    ];
    const allPresent = (await Promise.all(targets.map(exists))).every(Boolean);
    if (allPresent) continue;

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${s.top}"/>
          <stop offset="55%" stop-color="${s.mid}"/>
          <stop offset="100%" stop-color="${s.low}"/>
        </linearGradient>
      </defs>
      <rect width="1200" height="800" fill="url(#sky)"/>
      <circle cx="920" cy="210" r="88" fill="${s.sun}" opacity="0.88"/>
      <path d="M0 540 L240 340 L480 490 L760 280 L1020 460 L1200 360 L1200 800 L0 800 Z" fill="${s.peak2}" opacity="0.72"/>
      <path d="M0 620 L190 470 L430 610 L690 410 L960 590 L1200 490 L1200 800 L0 800 Z" fill="${s.peak1}" opacity="0.9"/>
      <path d="M0 710 Q320 675 640 715 T1200 700 L1200 800 L0 800 Z" fill="#090d16" opacity="0.35"/>
    </svg>`;

    const buf = Buffer.from(svg);
    await Promise.all([
      sharp(buf).avif({ quality: 58, effort: 4 }).toFile(targets[0]),
      sharp(buf).webp({ quality: 76, effort: 4 }).toFile(targets[1]),
      sharp(buf).resize(480, 320).avif({ quality: 52, effort: 4 }).toFile(targets[2]),
      sharp(buf).resize(480, 320).webp({ quality: 72, effort: 4 }).toFile(targets[3]),
    ]);
  }
}

main().catch((err) => {
  console.error('Failed to generate seed images:', err);
  process.exit(1);
});

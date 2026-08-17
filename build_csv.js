const fs = require('fs');
const path = require('path');

const dir = __dirname;
const rawDir = path.join(dir, 'raw');

const files = [
  { file: 'raw_잠실주공5단지.txt', complex: '잠실주공5단지(주공아파트5단지)', region: '강남잠실', hasSize: true },
  { file: 'raw_잠실엘스.txt', complex: '잠실엘스', region: '강남잠실', hasSize: true },
  { file: 'raw_마포래미안푸르지오.txt', complex: '마포래미안푸르지오1단지', region: '마용성', hasSize: true },
  { file: 'raw_판교푸르지오그랑블.txt', complex: '판교푸르지오그랑블', region: '판교', hasSize: true },
  { file: 'raw_반포자이.txt', complex: '반포자이', region: '강남잠실', hasSize: true },
  { file: 'raw_파크뷰.txt', complex: '파크뷰(정자동)', region: '분당', hasSize: true },
  { file: 'raw_자연앤힐스테이트.txt', complex: '자연앤힐스테이트', region: '광교', hasSize: false, defaultSize: 84.51 },
];

const rows = [];

for (const f of files) {
  const text = fs.readFileSync(path.join(rawDir, f.file), 'utf8');
  const lines = text.split(/\r?\n/);
  let currentYear = null;
  for (const line of lines) {
    const yearMatch = line.match(/^===\s*(\d{4})\b/);
    if (yearMatch) {
      currentYear = parseInt(yearMatch[1], 10);
      continue;
    }
    const monthMatch = line.match(/^(\d{2})월:\s*(.+)$/);
    if (monthMatch && currentYear) {
      const month = parseInt(monthMatch[1], 10);
      const entries = monthMatch[2].split('|').map(s => s.trim()).filter(Boolean);
      for (const entry of entries) {
        let size, priceManwon;
        if (entry.includes(',')) {
          const parts = entry.split(',');
          size = parseFloat(parts[0]);
          priceManwon = parseFloat(parts[1]);
        } else {
          size = f.defaultSize || null;
          priceManwon = parseFloat(entry);
        }
        if (isNaN(size) || isNaN(priceManwon)) continue;
        const pyeong = size / 3.3058;
        const pricePerPyeong = priceManwon / pyeong;
        rows.push({
          complex: f.complex,
          region: f.region,
          year: currentYear,
          month,
          size_sqm: size,
          price_manwon: priceManwon,
          price_per_pyeong_manwon: Math.round(pricePerPyeong),
        });
      }
    }
  }
}

// sort by complex, year, month
rows.sort((a, b) => {
  if (a.complex !== b.complex) return a.complex.localeCompare(b.complex);
  if (a.year !== b.year) return a.year - b.year;
  return a.month - b.month;
});

const header = 'complex,region,year,month,size_sqm,price_manwon,price_per_pyeong_manwon';
const csvLines = [header];
for (const r of rows) {
  csvLines.push(`${r.complex},${r.region},${r.year},${r.month},${r.size_sqm},${r.price_manwon},${r.price_per_pyeong_manwon}`);
}
fs.writeFileSync(path.join(dir, 'apartment_prices_raw.csv'), csvLines.join('\n'), 'utf8');

console.log(`Total rows: ${rows.length}`);

// Print per-complex per-year average price_per_pyeong for chart verification
const agg = {};
for (const r of rows) {
  const key = `${r.complex}|${r.year}`;
  if (!agg[key]) agg[key] = { sum: 0, count: 0 };
  agg[key].sum += r.price_per_pyeong_manwon;
  agg[key].count += 1;
}
const complexes = [...new Set(rows.map(r => r.complex))];
for (const c of complexes) {
  console.log(`\n=== ${c} ===`);
  for (let y = 2020; y <= 2026; y++) {
    const key = `${c}|${y}`;
    if (agg[key]) {
      console.log(`  ${y}: avg=${Math.round(agg[key].sum / agg[key].count)} (n=${agg[key].count})`);
    } else {
      console.log(`  ${y}: (no data)`);
    }
  }
}

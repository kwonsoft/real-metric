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

// Transactions flagged by independent audit as ±18%+ off the same complex/month's
// local median — likely 특수관계 거래 (family/related-party) or unreported 해제.
// Kept in the raw data (never delete observed transactions), just flagged so
// downstream averages can optionally exclude them. Matched by (complex, year, month, price_manwon).
const OUTLIER_SUSPECTS = new Set([
  '잠실엘스|2025|2|173000',
  '잠실엘스|2025|2|175000',
  '잠실엘스|2025|2|211000',
  '잠실엘스|2025|2|220000',
  '잠실엘스|2025|3|220000',
  '잠실엘스|2023|6|170000',
  '잠실엘스|2024|7|190000',
  '자연앤힐스테이트|2021|4|105600',
  '자연앤힐스테이트|2020|12|100000',
  '파크뷰(정자동)|2026|4|181100',
  '파크뷰(정자동)|2025|7|185000',
  '잠실주공5단지(주공아파트5단지)|2024|12|276100',
  '반포자이|2021|10|366000',
  // 2010-2019 확장 수집 후 추가 발견 (동월 중앙값 대비 30%+ 이탈)
  '잠실주공5단지(주공아파트5단지)|2009|12|50000',
  '잠실엘스|2010|12|43000',
  '잠실엘스|2013|6|58000',
  '잠실엘스|2017|12|100000',
  '잠실엘스|2018|3|105000',
  '판교푸르지오그랑블|2021|12|185000',
]);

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
        const key = `${f.complex}|${currentYear}|${month}|${Math.round(priceManwon)}`;
        rows.push({
          complex: f.complex,
          region: f.region,
          year: currentYear,
          month,
          size_sqm: size,
          price_manwon: priceManwon,
          price_per_pyeong_manwon: Math.round(pricePerPyeong),
          outlier_suspect: OUTLIER_SUSPECTS.has(key) ? 1 : 0,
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

const header = 'complex,region,year,month,size_sqm,price_manwon,price_per_pyeong_manwon,outlier_suspect';
const csvLines = [header];
for (const r of rows) {
  csvLines.push(`${r.complex},${r.region},${r.year},${r.month},${r.size_sqm},${r.price_manwon},${r.price_per_pyeong_manwon},${r.outlier_suspect}`);
}
fs.writeFileSync(path.join(dir, 'apartment_prices_raw.csv'), csvLines.join('\n'), 'utf8');

console.log(`Total rows: ${rows.length}, outlier_suspect flagged: ${rows.filter(r => r.outlier_suspect).length}`);

// Print per-complex per-year average price_per_pyeong for chart verification
// (both raw and outlier-excluded "clean" averages)
const agg = {};
for (const r of rows) {
  const key = `${r.complex}|${r.year}`;
  if (!agg[key]) agg[key] = { sum: 0, count: 0, cleanSum: 0, cleanCount: 0 };
  agg[key].sum += r.price_per_pyeong_manwon;
  agg[key].count += 1;
  if (!r.outlier_suspect) {
    agg[key].cleanSum += r.price_per_pyeong_manwon;
    agg[key].cleanCount += 1;
  }
}
const complexes = [...new Set(rows.map(r => r.complex))];
const minYear = Math.min(...rows.map(r => r.year));
const maxYear = Math.max(...rows.map(r => r.year));
for (const c of complexes) {
  console.log(`\n=== ${c} ===`);
  for (let y = minYear; y <= maxYear; y++) {
    const key = `${c}|${y}`;
    if (agg[key]) {
      const raw = Math.round(agg[key].sum / agg[key].count);
      const clean = agg[key].cleanCount > 0 ? Math.round(agg[key].cleanSum / agg[key].cleanCount) : null;
      const cleanTag = clean !== null && clean !== raw ? ` | clean=${clean}(n=${agg[key].cleanCount})` : '';
      console.log(`  ${y}: avg=${raw} (n=${agg[key].count})${cleanTag}`);
    }
  }
}

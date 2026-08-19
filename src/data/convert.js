/**
 * @file CSV → JSON 转换脚本
 * 将中国食物成分表 CSV 转换为结构化 JSON
 * 运行: node src/data/convert.js
 */

import { readFileSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

const csvPath = join(__dirname, 'foods_raw.csv');
const outputPath = join(__dirname, 'foods.json');

const raw = readFileSync(csvPath, 'utf-8');

// Parse CSV with proper handling of quoted fields with embedded newlines
function parseCSV(text) {
  const rows = [];
  let current = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
    } else {
      if (char === '"') {
        inQuotes = true;
      } else if (char === ',') {
        current.push(field.trim());
        field = '';
      } else if (char === '\n' || char === '\r') {
        if (char === '\r' && text[i + 1] === '\n') i++;
        current.push(field.trim());
        if (current.some(c => c.length > 0)) rows.push(current);
        current = [];
        field = '';
      } else {
        field += char;
      }
    }
  }
  if (field.length > 0 || current.length > 0) {
    current.push(field.trim());
    if (current.some(c => c.length > 0)) rows.push(current);
  }
  return rows;
}

const rows = parseCSV(raw);

// First row is header - extract column meanings
// The CSV has multi-line headers, so the first few rows might be header continuation
// Based on the cn-food-mcp API, columns are:
// name, energy(kcal), protein(g), fat(g), carbohydrate(g), water(g),
// fiber(g), ash(g), vitamin_a(μg), carotene(μg), retinol_equivalent(μg-RAE),
// vitamin_b1(mg), vitamin_b2(mg), niacin(mg), vitamin_c(mg), vitamin_e(mg),
// potassium(mg), sodium(mg), calcium(mg), magnesium(mg), iron(mg),
// manganese(mg), zinc(mg), copper(mg), phosphorus(mg), selenium(μg)

const FIELDS = [
  'name', 'energy', 'protein', 'fat', 'carbohydrate', 'water',
  'fiber', 'ash', 'vitamin_a', 'carotene', 'retinol_equivalent',
  'vitamin_b1', 'vitamin_b2', 'niacin', 'vitamin_c', 'vitamin_e',
  'potassium', 'sodium', 'calcium', 'magnesium', 'iron',
  'manganese', 'zinc', 'copper', 'phosphorus', 'selenium',
];

// Find the first data row (skip header rows that contain Chinese descriptions)
let dataStart = 0;
for (let i = 0; i < Math.min(5, rows.length); i++) {
  // Data rows have a number or specific food name in first column
  const firstCol = rows[i][0] || '';
  // Header rows contain characters like （每100克） or kal
  if (firstCol.includes('每100') || firstCol.includes('kal') || firstCol.includes('食物')) {
    dataStart = i + 1;
  }
}

// Parse data rows
const foods = [];
let foodId = 1;

for (let i = dataStart; i < rows.length; i++) {
  const row = rows[i];
  if (!row || row.length < 3) continue;

  const name = row[0];
  if (!name || name.length === 0) continue;

  // Skip rows that are clearly not food data
  if (name.includes('（每100') || name.includes('kal')) continue;

  const food = { id: foodId, name };

  for (let j = 1; j < FIELDS.length && j < row.length; j++) {
    const field = FIELDS[j];
    const val = row[j];
    // Parse number, handle '-' (not detected) and empty strings
    if (val === '-' || val === '' || val === 'Tr' || val === 'tr') {
      food[field] = 0;
    } else {
      const num = parseFloat(val);
      food[field] = isNaN(num) ? 0 : num;
    }
  }

  // Only add if we have at least energy data
  if (food.energy > 0 || food.protein > 0) {
    foods.push(food);
    foodId++;
  }
}

// Write JSON
const output = {
  meta: {
    source: '中国食物成分表标准版(第6版)',
    provider: 'cn-food-mcp (MIT License)',
    foodCount: foods.length,
    nutrientCount: 25,
    unit: '每100克',
    nutrients: FIELDS.slice(1).map(f => ({
      field: f,
      name_cn: getFieldCN(f),
      unit: getFieldUnit(f),
    })),
  },
  foods,
};

writeFileSync(outputPath, JSON.stringify(output, null, 0), 'utf-8');

console.log(`转换完成: ${foods.length} 种食物 → ${outputPath}`);
console.log(`营养素字段: ${FIELDS.length - 1} 项`);

// Helper functions
function getFieldCN(field) {
  const map = {
    energy: '能量', protein: '蛋白质', fat: '脂肪', carbohydrate: '碳水化合物',
    water: '水分', fiber: '膳食纤维', ash: '灰分',
    vitamin_a: '维生素A', carotene: '胡萝卜素', retinol_equivalent: '视黄醇当量',
    vitamin_b1: '维生素B1', vitamin_b2: '维生素B2', niacin: '尼克酸',
    vitamin_c: '维生素C', vitamin_e: '维生素E',
    potassium: '钾', sodium: '钠', calcium: '钙', magnesium: '镁',
    iron: '铁', manganese: '锰', zinc: '锌', copper: '铜',
    phosphorus: '磷', selenium: '硒',
  };
  return map[field] || field;
}

function getFieldUnit(field) {
  if (field === 'energy') return 'kcal';
  if (['water', 'protein', 'fat', 'carbohydrate', 'fiber', 'ash'].includes(field)) return 'g';
  if (['vitamin_a', 'carotene', 'retinol_equivalent', 'selenium'].includes(field)) return 'μg';
  return 'mg';
}

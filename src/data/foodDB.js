/**
 * @file 食物成分数据库模块
 * 基于《中国食物成分表标准版(第6版)》1724种食物
 * 提供搜索、查询、营养计算功能
 */

import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Load food data
const rawData = JSON.parse(readFileSync(join(__dirname, 'foods.json'), 'utf-8'));
const FOODS = rawData.foods;
const FOOD_MAP = new Map(FOODS.map(f => [f.id, f]));

// Build name index for fuzzy search
const NAME_INDEX = FOODS.map(f => ({
  id: f.id,
  name: f.name,
  nameLower: f.name.toLowerCase(),
}));

/**
 * 按名称搜索食物
 * @param {string} query - 搜索关键词
 * @param {number} limit - 返回数量上限
 * @returns {Array} 食物列表（含基础营养信息）
 */
export function searchFoods(query, limit = 20) {
  if (!query || query.trim().length === 0) {
    return FOODS.slice(0, limit).map(toSearchResult);
  }
  const q = query.trim().toLowerCase();
  const exact = [];
  const contains = [];

  for (const item of NAME_INDEX) {
    if (item.nameLower === q) {
      exact.push(item);
    } else if (item.nameLower.includes(q)) {
      contains.push(item);
    }
  }

  return [...exact, ...contains].slice(0, limit).map(item => {
    const food = FOOD_MAP.get(item.id);
    return toSearchResult(food);
  });
}

/**
 * 按 ID 获取食物完整营养信息
 * @param {number} id
 * @returns {Object|null}
 */
export function getFoodById(id) {
  const food = FOOD_MAP.get(id);
  if (!food) return null;
  return { ...food };
}

/**
 * 批量获取食物营养信息
 * @param {number[]} ids
 * @returns {Object[]}
 */
export function getFoodsByIds(ids) {
  return ids.map(getFoodById).filter(Boolean);
}

/**
 * 按营养素范围筛选食物
 * @param {string} nutrient - 营养素字段名
 * @param {number} [min] - 最小值（含）
 * @param {number} [max] - 最大值（含）
 * @param {number} [limit=20] - 返回数量上限
 * @param {'asc'|'desc'} [sort='desc'] - 排序
 * @returns {Array}
 */
export function filterByNutrient(nutrient, min, max, limit = 20, sort = 'desc') {
  let results = FOODS.filter(f => {
    const val = f[nutrient];
    if (typeof val !== 'number' || val === 0) return false;
    if (min != null && val < min) return false;
    if (max != null && val > max) return false;
    return true;
  });

  results.sort((a, b) => {
    const diff = a[nutrient] - b[nutrient];
    return sort === 'asc' ? diff : -diff;
  });

  return results.slice(0, limit).map(f => ({
    id: f.id,
    name: f.name,
    [nutrient]: f[nutrient],
    energy: f.energy,
  }));
}

/**
 * 计算组合食物的营养总量
 * @param {Array<{foodId: number, grams: number}>} ingredients
 * @returns {Object} 营养合计（按100g基准折算到实际克重）
 */
export function calculateNutrition(ingredients) {
  const totals = {
    energy: 0, protein: 0, fat: 0, carbohydrate: 0,
    water: 0, fiber: 0, potassium: 0, sodium: 0,
    calcium: 0, magnesium: 0, iron: 0, zinc: 0,
    phosphorus: 0, selenium: 0, vitamin_a: 0,
    vitamin_b1: 0, vitamin_b2: 0, vitamin_c: 0, vitamin_e: 0,
    weight: 0,
  };

  for (const { foodId, grams } of ingredients) {
    const food = FOOD_MAP.get(foodId);
    if (!food) continue;
    const ratio = grams / 100;

    for (const key of Object.keys(totals)) {
      if (key === 'weight') continue;
      if (typeof food[key] === 'number') {
        totals[key] += food[key] * ratio;
      }
    }
    totals.weight += grams;
  }

  // Round to 1 decimal
  for (const key of Object.keys(totals)) {
    totals[key] = Math.round(totals[key] * 10) / 10;
  }

  return totals;
}

/**
 * 查找低钾替代食材
 * @param {string} foodName - 原食材名称
 * @param {number} [maxK=150] - 钾含量上限 mg/100g
 * @param {number} [limit=5] - 返回数量
 * @returns {Array} 低钾替代食材列表
 */
export function findLowPotassiumAlternative(foodName, maxK = 150, limit = 5) {
  // Try to find similar category foods with low potassium
  const original = FOODS.find(f => f.name.includes(foodName));
  let category = '';

  if (foodName.includes('菜') || foodName.includes('菠菜') || foodName.includes('西兰花')) {
    category = '菜';
  } else if (foodName.includes('果') || foodName.includes('香蕉') || foodName.includes('橙')) {
    category = '果';
  } else if (foodName.includes('瓜')) {
    category = '瓜';
  }

  const alternatives = FOODS.filter(f => {
    if (f.potassium === 0 || f.potassium > maxK) return false;
    if (category && !f.name.includes(category)) return false;
    if (f.name === original?.name) return false;
    return true;
  });

  return alternatives.slice(0, limit).map(f => ({
    id: f.id,
    name: f.name,
    potassium: f.potassium,
    energy: f.energy,
  }));
}

/**
 * 获取数据库统计信息
 */
export function getDBInfo() {
  return {
    source: rawData.meta.source,
    foodCount: FOODS.length,
    nutrientCount: rawData.meta.nutrientCount,
    unit: rawData.meta.unit,
    nutrients: rawData.meta.nutrients,
  };
}

// Helper
function toSearchResult(food) {
  return {
    id: food.id,
    name: food.name,
    energy: food.energy,
    protein: food.protein,
    fat: food.fat,
    carbohydrate: food.carbohydrate,
    potassium: food.potassium,
    sodium: food.sodium,
    calcium: food.calcium,
    iron: food.iron,
  };
}

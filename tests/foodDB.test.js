/**
 * @file 食物成分数据库集成测试
 * 验证搜索、查询、营养计算、食谱营养集成
 * 运行: node tests/foodDB.test.js
 */

import {
  searchFoods,
  getFoodById,
  calculateNutrition,
  filterByNutrient,
  findLowPotassiumAlternative,
  getDBInfo,
} from '../src/data/foodDB.js';
import { calculateRecipeNutrition, getRecipesWithNutrition } from '../src/data/recipes.js';

let passed = 0;
let failed = 0;

function assert(condition, name) {
  if (condition) {
    console.log(`  \u2713 ${name}`);
    passed++;
  } else {
    console.log(`  \u2717 ${name}`);
    failed++;
  }
}

function assertApprox(actual, expected, tolerance, name) {
  const diff = Math.abs(actual - expected);
  assert(diff <= tolerance, `${name} (expected ~${expected}, got ${actual}, diff ${diff.toFixed(1)})`);
}

console.log('\n=== 食物成分数据库测试 ===\n');

// ===== T1: 数据库信息 =====
console.log('T1: 数据库信息');
const dbInfo = getDBInfo();
assert(dbInfo.foodCount === 1724, `食物数量=1724 (got: ${dbInfo.foodCount})`);
assert(dbInfo.nutrientCount === 25, `营养素数量=25 (got: ${dbInfo.nutrientCount})`);
assert(dbInfo.source.includes('中国食物成分表'), '数据来源正确');

// ===== T2: 食物搜索 =====
console.log('\nT2: 食物搜索');
const results2a = searchFoods('鸡蛋');
assert(results2a.length > 0, '搜索"鸡蛋"返回结果');
assert(results2a.some(f => f.name.includes('鸡蛋')), '结果中包含"鸡蛋"');

const results2b = searchFoods('豆腐');
assert(results2b.length > 0, '搜索"豆腐"返回结果');

const results2c = searchFoods('', 5);
assert(results2c.length === 5, '空搜索返回前5条');

const results2d = searchFoods('xyz不存在');
assert(results2d.length === 0, '不存在的关键词返回空数组');

// ===== T3: 按ID查询 =====
console.log('\nT3: 按ID查询');
const food3 = getFoodById(579);
assert(food3 !== null, 'ID 579 存在');
assert(food3.name.includes('鸡蛋'), `ID 579 是鸡蛋 (got: ${food3.name})`);
assert(typeof food3.energy === 'number', '能量字段为数字');
assert(typeof food3.protein === 'number', '蛋白质字段为数字');

const food3b = getFoodById(99999);
assert(food3b === null, '不存在的ID返回null');

// ===== T4: 营养计算 =====
console.log('\nT4: 营养计算');
const nutrition4 = calculateNutrition([
  { foodId: 579, grams: 100 },
]);
assert(nutrition4.energy > 0, '100g鸡蛋能量>0');
assert(nutrition4.protein > 0, '100g鸡蛋蛋白质>0');

const nutrition4b = calculateNutrition([
  { foodId: 579, grams: 50 },
]);
assertApprox(nutrition4b.energy, nutrition4.energy / 2, 1, '50g鸡蛋能量≈100g的一半');

const nutrition4c = calculateNutrition([
  { foodId: 579, grams: 100 },
  { foodId: 1456, grams: 100 },
]);
assert(nutrition4c.energy > nutrition4.energy, '混合食材能量>单一食材');

// ===== T5: 按营养素筛选 =====
console.log('\nT5: 按营养素筛选');
const lowK5 = filterByNutrient('potassium', 0, 100, 10, 'asc');
assert(lowK5.length > 0, '低钾食物筛选有结果');
assert(lowK5.every(f => f.potassium <= 100), '所有结果钾含量≤100mg');
assert(lowK5[0].potassium <= lowK5[lowK5.length - 1].potassium, '升序排列');

const highProtein5 = filterByNutrient('protein', 20, null, 10, 'desc');
assert(highProtein5.length > 0, '高蛋白食物筛选有结果');
assert(highProtein5.every(f => f.protein >= 20), '所有结果蛋白质≥20g');

// ===== T6: 低钾替代 =====
console.log('\nT6: 低钾替代食材');
const alternatives6 = findLowPotassiumAlternative('菠菜');
assert(alternatives6.length > 0, '菠菜有低钾替代');
assert(alternatives6.every(f => f.potassium <= 150), '所有替代品钾≤150mg');

// ===== T7: 食谱营养计算 =====
console.log('\nT7: 食谱营养计算');
const recipesWithNutrition = getRecipesWithNutrition();
assert(recipesWithNutrition.length > 0, '食谱列表非空');

const bf01 = recipesWithNutrition.find(r => r.id === 'bf01');
assert(bf01 !== undefined, '食谱bf01存在');
assert(bf01.nutrition.energy > 0, `bf01能量>0 (got: ${bf01.nutrition.energy})`);
assert(bf01.nutrition.protein > 0, `bf01蛋白质>0 (got: ${bf01.nutrition.protein})`);
assert(typeof bf01.nutrition.potassium === 'number', 'bf01钾含量为数字');
assert(typeof bf01.nutrition.fluid === 'number', 'bf01液体含量为数字');

// ===== T8: 食谱营养一致性 =====
console.log('\nT8: 食谱营养一致性');
const ln04 = recipesWithNutrition.find(r => r.id === 'ln04');
assert(ln04.nutrition.highVitK === true, 'ln04(含菠菜)高维K=true');

const bf02 = recipesWithNutrition.find(r => r.id === 'bf02');
assert(bf02.nutrition.highVitK === false, 'bf02(无绿叶菜)高维K=false');

// ===== T9: 食谱营养合理范围 =====
console.log('\nT9: 食谱营养合理范围');
for (const recipe of recipesWithNutrition) {
  const n = recipe.nutrition;
  const minEnergy = recipe.mealType === 'snack' ? 10 : 50;
  const maxEnergy = 800;
  assert(n.energy > minEnergy && n.energy < maxEnergy, `${recipe.id} 能量在合理范围 (${minEnergy}-${maxEnergy}kcal, got: ${n.energy})`);
}

// ===== T10: 缓存验证 =====
console.log('\nT10: 缓存验证');
const cache1 = getRecipesWithNutrition();
const cache2 = getRecipesWithNutrition();
assert(cache1 === cache2, 'getRecipesWithNutrition返回缓存（同一引用）');

// ===== T11: 不存在的食材ID =====
console.log('\nT11: 不存在的食材ID');
const nutrition11 = calculateNutrition([
  { foodId: 99999, grams: 100 },
]);
assert(nutrition11.energy === 0, '不存在的食材ID营养=0');

// ===== T12: 食谱配方合理性 =====
console.log('\nT12: 食谱配方合理性');
for (const recipe of recipesWithNutrition) {
  assert(recipe.ingredients.length > 0, `${recipe.id} 至少有1种食材`);
  assert(recipe.ingredients.every(i => i.grams > 0), `${recipe.id} 所有食材克重>0`);
}

// ===== Summary =====
console.log(`\n=== 测试结果 ===`);
console.log(`通过: ${passed} / ${passed + failed}`);
if (failed > 0) {
  console.log(`失败: ${failed}`);
  process.exit(1);
} else {
  console.log('全部通过');
  process.exit(0);
}

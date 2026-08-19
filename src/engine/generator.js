/**
 * @file 一周食谱生成器（规则引擎匹配模式）
 * 根据安全饮食边界从模板库中筛选合规食谱，分配到一周三餐+加餐
 * 支持种子随机数实现可复现的食谱计划
 */

import { getRecipesWithNutrition, getSubstitutionsForInput } from '../data/recipes.js';
import { calculateNutrition } from '../data/foodDB.js';

/**
 * Mulberry32 PRNG — 轻量确定性伪随机数生成器
 * @param {number} seed
 * @returns {() => number} 返回 0-1 之间的浮点数
 */
function createPRNG(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 根据引擎输出和输入条件筛选合规食谱
 * @param {import('./types.js').EngineInput} input
 * @param {import('./types.js').EngineResult} engineResult
 * @returns {Array} 合规食谱列表（含nutrition字段）
 */
function filterRecipes(input, engineResult) {
  const { medications, stroke } = input;
  const useACEI_ARB = medications.cardiac.includes('acei_arb');
  const useSpiro = medications.cardiac.includes('spironolactone');
  const hasNephro = input.diabetes.nephropathy !== 'no';
  const limitPotassium = useACEI_ARB || useSpiro || hasNephro;

  const dysphagiaLevel = stroke.dysphagia;
  const useWarfarin = medications.anticoagulant.includes('warfarin');

  const kBoundary = engineResult.boundaries.find(b => b.rule === 'R2');
  const dailyKLimit = kBoundary?.potassiumLimit || 3500;
  const perRecipeKLimit = Math.round(dailyKLimit * 0.35);

  return getRecipesWithNutrition().filter((recipe) => {
    if (limitPotassium && recipe.nutrition.potassium > perRecipeKLimit) return false;
    if (dysphagiaLevel >= 2 && recipe.texture === 'normal') return false;
    if (dysphagiaLevel >= 4 && recipe.texture !== 'liquid') return false;
    if (useWarfarin && recipe.nutrition.highVitK) return false;
    return true;
  });
}

/**
 * 为单个餐次选取食谱
 * @param {Array} recipes - 候选食谱池
 * @param {string} mealType - 餐次类型
 * @param {Set} usedIds - 已使用食谱 ID 集合
 * @param {() => number} rng - 随机数生成函数
 * @returns {Object|null}
 */
function pickMeal(recipes, mealType, usedIds, usageCount, rng) {
  const available = recipes.filter(
    (r) => r.mealType === mealType && !usedIds.has(r.id)
  );
  let pool = available;
  if (pool.length === 0) {
    pool = recipes.filter((r) => r.mealType === mealType);
  }
  if (pool.length === 0) return null;

  pool = pool.sort((a, b) => (usageCount[a.id] || 0) - (usageCount[b.id] || 0));
  const topHalf = pool.slice(0, Math.max(1, Math.ceil(pool.length / 2)));
  const pick = topHalf[Math.floor(rng() * topHalf.length)];
  usedIds.add(pick.id);
  usageCount[pick.id] = (usageCount[pick.id] || 0) + 1;
  return pick;
}

/**
 * 生成一天食谱
 * @param {Array} filteredRecipes
 * @param {Set} usedIds
 * @param {() => number} rng
 * @param {Array} substitutions - 活跃的食物替换规则
 * @returns {Array}
 */
function generateDay(filteredRecipes, usedIds, rng, substitutions, usageCount) {
  const meals = [
    { slot: 'breakfast', label: '早餐' },
    { slot: 'snack', label: '加餐(上午)' },
    { slot: 'lunch', label: '午餐' },
    { slot: 'snack', label: '加餐(下午)' },
    { slot: 'dinner', label: '晚餐' },
  ];

  return meals.map((m) => {
    const recipe = pickMeal(filteredRecipes, m.slot, usedIds, usageCount, rng);
    if (!recipe) return { slot: m.label, name: '（无匹配食谱）', ingredients: '', checks: [] };

    const appliedSubs = applySubstitutions(recipe, substitutions);

    return {
      slot: m.label,
      name: recipe.name,
      ingredients: recipe.ingredients.map(ing => ({ ...ing })),
      recipeId: recipe.id,
      substitutions: appliedSubs,
      nutrition: {
        energy: recipe.nutrition.energy,
        sodium: recipe.nutrition.sodium,
        potassium: recipe.nutrition.potassium,
        protein: recipe.nutrition.protein,
        carbohydrate: recipe.nutrition.carbohydrate,
        fluid: recipe.nutrition.fluid,
        highVitK: recipe.nutrition.highVitK,
        _texture: recipe.texture,
      },
    };
  });
}

/**
 * 对食谱中的食材应用替换规则
 * @param {Object} recipe
 * @param {Array} substitutions - 替换规则数组
 * @returns {Array} 已应用的替换记录
 */
function applySubstitutions(recipe, substitutions) {
  if (!substitutions || substitutions.length === 0) return [];
  const applied = [];
  for (const sub of substitutions) {
    for (const rule of sub.rules) {
      const hasIngredient = recipe.ingredients.some(
        (ing) => ing.name.includes(rule.from) || recipe.name.includes(rule.from)
      );
      if (hasIngredient) {
        applied.push({
          category: sub.trigger,
          from: rule.from,
          to: rule.to,
          reason: rule.reason,
        });
      }
    }
  }
  return applied;
}

/**
 * 计算单日营养合计并校验
 * @param {Array} dayMeals
 * @param {Array} boundaries - 引擎输出的安全边界
 * @param {import('./types.js').EngineInput} input
 * @returns {{ totals: Object, checks: Array, allPass: boolean }}
 */
function verifyDayNutrition(dayMeals, boundaries, input) {
  const totals = dayMeals.reduce(
    (acc, m) => {
      if (m.nutrition) {
        acc.energy += m.nutrition.energy;
        acc.sodium += m.nutrition.sodium;
        acc.potassium += m.nutrition.potassium;
        acc.protein += m.nutrition.protein;
        acc.carbohydrate += m.nutrition.carbohydrate || 0;
        acc.fluid += m.nutrition.fluid;
      }
      return acc;
    },
    { energy: 0, sodium: 0, potassium: 0, protein: 0, carbohydrate: 0, fluid: 0 }
  );

  const checks = [];
  const { weight } = input.vitals;
  const useACEI_ARB = input.medications.cardiac.includes('acei_arb');
  const useSpiro = input.medications.cardiac.includes('spironolactone');
  const hasNephro = input.diabetes.nephropathy !== 'no';
  const useWarfarin = input.medications.anticoagulant.includes('warfarin');

  // 能量校验 (±15%)
  const energyBoundary = boundaries.find((b) => b.label === '能量');
  if (energyBoundary) {
    const target = parseInt(energyBoundary.value) || 1600;
    checks.push({
      label: '能量',
      value: `${totals.energy} kcal`,
      target: `~${target} kcal`,
      pass: totals.energy >= target * 0.85 && totals.energy <= target * 1.15,
    });
  }

  // 钠校验
  const sodiumBoundary = boundaries.find((b) => b.label === '钠/盐');
  if (sodiumBoundary) {
    const limit = sodiumBoundary.value.includes('2g') ? 2000 : sodiumBoundary.value.includes('3g') ? 3000 : 5000;
    checks.push({
      label: '钠',
      value: `${totals.sodium} mg`,
      target: `<${limit} mg`,
      pass: totals.sodium < limit,
    });
  }

  // 液体校验
  const fluidBoundary = boundaries.find((b) => b.label === '液体总量');
  if (fluidBoundary) {
    const limit = fluidBoundary.value.includes('1000') ? 1500 : fluidBoundary.value.includes('1500') ? 1500 : 1700;
    checks.push({
      label: '液体',
      value: `${totals.fluid} ml`,
      target: `\u2264${limit} ml`,
      pass: totals.fluid <= limit,
    });
  }

  // 钾校验
  const kBoundary = boundaries.find(b => b.rule === 'R2');
  if (kBoundary?.potassiumLimit) {
    const kLimit = kBoundary.potassiumLimit;
    checks.push({
      label: '钾',
      value: `${totals.potassium} mg`,
      target: `<${kLimit} mg`,
      pass: totals.potassium < kLimit,
    });
  }

  // 蛋白质校验
  const proteinBoundary = boundaries.find((b) => b.label === '蛋白质');
  if (proteinBoundary) {
    const proteinMatch = proteinBoundary.value.match(/(\d+\.?\d*)\s*-\s*(\d+\.?\d*)/);
    if (proteinMatch) {
      const minP = parseFloat(proteinMatch[1]) * weight;
      const maxP = parseFloat(proteinMatch[2]) * weight;
      checks.push({
        label: '蛋白质',
        value: `${totals.protein} g`,
        target: `${Math.round(minP)}-${Math.round(maxP)} g`,
        pass: totals.protein >= minP * 0.8 && totals.protein <= maxP * 1.2,
      });
    }
  }

  // 碳水化合物校验 (占能量 45-60%)
  const carbKcal = totals.carbohydrate * 4;
  const carbRatio = totals.energy > 0 ? carbKcal / totals.energy : 0;
  checks.push({
    label: '碳水占比',
    value: `${(carbRatio * 100).toFixed(0)}%`,
    target: '45-60%',
    pass: carbRatio >= 0.45 && carbRatio <= 0.60,
  });

  // 维生素K校验 (华法林患者)
  if (useWarfarin) {
    const hasHighVitK = dayMeals.some((m) => m.nutrition && m.nutrition.highVitK);
    checks.push({
      label: '维生素K',
      value: hasHighVitK ? '含高维K食材' : '稳定',
      target: '保持稳定',
      pass: !hasHighVitK,
    });
  }

  const allPass = checks.every((c) => c.pass);
  return { totals, checks, allPass };
}

function recalculateMealNutrition(meal) {
  if (!meal.ingredients || !Array.isArray(meal.ingredients) || meal.ingredients.length === 0) return;
  const ingredients = meal.ingredients
    .filter(ing => ing && ing.foodId)
    .map(ing => ({ foodId: ing.foodId, grams: ing.grams }));
  if (ingredients.length === 0) return;
  const n = calculateNutrition(ingredients);
  const texture = meal.nutrition?._texture;
  const fluidAdd = texture === 'liquid' ? 100 : texture === 'soft' ? 30 : 0;
  meal.nutrition = {
    ...meal.nutrition,
    energy: n.energy,
    protein: n.protein,
    fat: n.fat,
    carbohydrate: n.carbohydrate,
    fiber: n.fiber,
    potassium: n.potassium,
    sodium: n.sodium,
    calcium: n.calcium,
    fluid: Math.round(n.water + fluidAdd),
  };
}

function autoAdjustDay(dayMeals, boundaries, input) {
  const energyBoundary = boundaries.find(b => b.label === '能量');
  const fluidBoundary = boundaries.find(b => b.label === '液体总量');
  const kBoundary = boundaries.find(b => b.rule === 'R2');
  const targetEnergy = energyBoundary ? parseInt(energyBoundary.value) || 1600 : 1600;
  const fluidLimit = fluidBoundary?.value?.includes('1000') ? 1500 : fluidBoundary?.value?.includes('1500') ? 1500 : 1700;
  const kLimit = kBoundary?.potassiumLimit || 3500;

  let currentEnergy = dayMeals.reduce((s, m) => s + (m.nutrition?.energy || 0), 0);
  let currentK = dayMeals.reduce((s, m) => s + (m.nutrition?.potassium || 0), 0);
  const adjustments = [];

  if (currentEnergy < targetEnergy * 0.85) {
    let scale = Math.min(targetEnergy / currentEnergy, 1.5);
    if (currentK * scale > kLimit) {
      scale = Math.max(kLimit / currentK, 1.0);
      adjustments.push(`钾限制(${kLimit}mg)约束下，份量放大倍数受限至${scale.toFixed(2)}倍`);
    }
    for (const meal of dayMeals) {
      if (!meal.ingredients || !Array.isArray(meal.ingredients)) continue;
      for (const ing of meal.ingredients) {
        if (ing && ing.grams) {
          ing.grams = Math.round(ing.grams * scale);
        }
      }
      recalculateMealNutrition(meal);
    }
    const newEnergy = dayMeals.reduce((s, m) => s + (m.nutrition?.energy || 0), 0);
    adjustments.push(`能量调整：原${Math.round(currentEnergy)}kcal→${Math.round(newEnergy)}kcal (×${scale.toFixed(2)})`);
    currentEnergy = newEnergy;
  }

  let currentFluid = dayMeals.reduce((s, m) => s + (m.nutrition?.fluid || 0), 0);
  if (currentFluid > fluidLimit) {
    const excess = currentFluid - fluidLimit;
    let totalReduced = 0;
    for (const meal of dayMeals) {
      if (!meal.ingredients || !Array.isArray(meal.ingredients)) continue;
      for (const ing of meal.ingredients) {
        if (!ing || !ing.name) continue;
        if (ing.name.includes('豆浆') || ing.name.includes('牛乳') || ing.name.includes('牛奶') || ing.name.includes('酸奶')) {
          if (ing.grams > 100) {
            const reduction = Math.min(ing.grams - 100, Math.ceil(excess * 0.6));
            ing.grams -= reduction;
            totalReduced += reduction;
          }
        }
      }
    }
    for (const meal of dayMeals) {
      if (meal.nutrition?._texture === 'liquid') {
        meal.nutrition._fluidAdj = true;
      }
    }
    for (const meal of dayMeals) {
      recalculateMealNutrition(meal);
    }
    const newFluid = dayMeals.reduce((s, m) => s + (m.nutrition?.fluid || 0), 0);
    adjustments.push(`液体调整：原${Math.round(currentFluid)}ml→${Math.round(newFluid)}ml (目标≤${fluidLimit}ml)`);
  }

  return adjustments;
}

/**
 * 生成一周食谱
 * @param {import('./types.js').EngineInput} input
 * @param {import('./types.js').EngineResult} engineResult
 * @param {Object} [options]
 * @param {number} [options.seed] - 随机种子, 传入相同种子可复现食谱
 * @returns {{ days: Array, weeklySummary: Object, seed: number }}
 */
export function generateWeeklyPlan(input, engineResult, options = {}) {
  if (engineResult.recipeBlocked) {
    return {
      days: [],
      weeklySummary: null,
      blocked: true,
      reason: '吞咽障碍等级≥3，食谱生成已暂停。建议在临床营养师指导下进行饮食管理。',
    };
  }

  const seed = options.seed != null ? options.seed >>> 0 : (Date.now() ^ 0x5bf03635) >>> 0;
  const rng = createPRNG(seed);

  const filtered = filterRecipes(input, engineResult);
  const substitutions = getSubstitutionsForInput(input);
  const usedIds = new Set();
  const usageCount = {};
  const dayNames = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

  const days = dayNames.map((dayName) => {
    const meals = generateDay(filtered, usedIds, rng, substitutions, usageCount);
    const adjustments = autoAdjustDay(meals, engineResult.boundaries, input);
    const verification = verifyDayNutrition(meals, engineResult.boundaries, input);
    return {
      day: dayName,
      meals,
      nutrition: verification.totals,
      checks: verification.checks,
      allPass: verification.allPass,
      adjustments,
    };
  });

  const weeklySummary = {
    totalDays: 7,
    allPassDays: days.filter((d) => d.allPass).length,
    avgEnergy: Math.round(days.reduce((s, d) => s + d.nutrition.energy, 0) / 7),
    avgSodium: Math.round(days.reduce((s, d) => s + d.nutrition.sodium, 0) / 7),
    avgFluid: Math.round(days.reduce((s, d) => s + d.nutrition.fluid, 0) / 7),
    recipePoolSize: filtered.length,
    substitutionsCount: substitutions.length,
  };

  return { days, weeklySummary, blocked: false, seed };
}

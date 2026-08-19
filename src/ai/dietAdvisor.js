/**
 * @file AI 饮食推荐模块
 * 调用 DeepSeek 大模型，结合规则引擎安全边界生成个性化一周饮食方案
 */

import { searchFoods, calculateNutrition } from '../data/foodDB.js';

function getConfig() {
  return {
    apiKey: process.env.DEEPSEEK_API_KEY || '',
    baseUrl: process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/v1',
    model: process.env.DEEPSEEK_MODEL || 'deepseek-chat',
  };
}

function isConfigured() {
  return !!getConfig().apiKey;
}

const MED_MAPS = {
  cardiac: {
    acei_arb: 'ACEI/ARB', arni: 'ARNI(沙库巴曲缬沙坦)', spironolactone: '螺内酯',
    loop_diuretic: '袢利尿剂', thiazide: '噻嗪类', beta_blocker: 'β受体阻滞剂',
    ccb: '钙通道阻滞剂(CCB)', digoxin: '地高辛',
  },
  anticoagulant: {
    warfarin: '华法林', aspirin: '阿司匹林', clopidogrel: '氯吡格雷',
    dabigatran: '达比加群', rivaroxaban: '利伐沙班',
  },
  diabetes: {
    metformin: '二甲双胍', insulin: '胰岛素', sglt2: 'SGLT2抑制剂',
    glp1: 'GLP-1激动剂', dpp4: 'DPP-4抑制剂', sulfonylurea: '磺脲类', tzd: '噻唑烷二酮(TZD)',
  },
  lipid: {
    statin: '他汀类', fibrate: '贝特类', ezetimibe: '依折麦布',
  },
};

function buildPatientSummary(input) {
  const bmi = (input.vitals.weight / Math.pow(input.vitals.height / 100, 2)).toFixed(1);
  const strokePhase = input.stroke.phase === 'recovery' ? '恢复期' : '后遗症期';
  const dysphagiaLevels = ['正常', '可疑', '轻度异常', '中度', '重度', '极重度'];
  const nyhaLevels = ['', 'I', 'II', 'III', 'IV'];
  const congestionMap = { none: '无症状', mild: '轻度', moderate: '中度', severe: '重度' };

  const meds = [];
  for (const [cat, map] of Object.entries(MED_MAPS)) {
    const list = input.medications[cat];
    if (list && list.length) {
      meds.push(list.map(k => map[k] || k).join('、'));
    }
  }

  return [
    `年龄：${input.vitals.age}岁`,
    `身高：${input.vitals.height}cm，体重：${input.vitals.weight}kg，BMI：${bmi}`,
    `活动能力：${{ bed: '卧床', limited: '可下床活动', moderate: '中度活动' }[input.vitals.activity]}`,
    `脑卒中：${strokePhase}，吞咽障碍${dysphagiaLevels[input.stroke.dysphagia]}级`,
    `糖尿病：${input.diabetes.type}型，${{ no: '无肾病', early: '早期肾病', advanced: '显性肾病' }[input.diabetes.nephropathy]}`,
    `心力衰竭：NYHA ${nyhaLevels[input.heartFailure.nyha]}级，淤血${congestionMap[input.heartFailure.congestion]}，${input.heartFailure.cachexia === 'yes' ? '伴恶病质' : '无恶病质'}`,
    `当前用药：${meds.join('；') || '无'}`,
  ].join('\n');
}

function buildSafetyConstraints(engineResult) {
  const lines = [];
  for (const b of engineResult.boundaries) {
    lines.push(`- ${b.label}：${b.value}（${b.source}）`);
  }
  if (engineResult.warnings.length > 0) {
    lines.push('');
    lines.push('冲突预警：');
    for (const w of engineResult.warnings) {
      lines.push(`- [${w.level === 'high' ? '高' : '中'}] ${w.text}`);
    }
  }
  return lines.join('\n');
}

const CALORIE_REFERENCE = `
## 常见食物热量参考（每100g，kcal）
主食类：米饭117 | 馒头223 | 面条280 | 燕麦片367 | 小米358 | 红薯99 | 南瓜22 | 荞麦337
蛋白质：鸡蛋138 | 鸡胸肉133 | 牛肉(瘦)106 | 鲈鱼100 | 鳕鱼88 | 豆腐(北)98 | 豆浆13 | 酸奶72
蔬菜类：冬瓜12 | 白菜18 | 圆白菜24 | 西兰花36 | 番茄19 | 生菜13 | 黄瓜16 | 菠菜28
水果类：苹果54 | 柚42 | 猕猴桃56
坚果类：核桃646 | 杏仁578

## 热量计算要求
- 每餐热量 = Σ(食材克重 × 热量参考值 / 100)
- 例如：米饭170g = 170 × 117/100 ≈ 199 kcal；鸡蛋50g = 50 × 138/100 ≈ 69 kcal
- 每日总热量必须接近安全边界中的能量目标（误差±10%以内）
- 如差距过大，调整食材克重而非虚标热量

## 每餐份量参考（必须达到，以确保总热量达标）
- 早餐：主食80-100g（干重）+ 蛋白质50-80g + 蔬菜100g + 豆浆/牛奶200ml ≈ 400-500 kcal
- 午餐：主食150-200g（熟重）+ 蛋白质80-120g + 蔬菜150-200g ≈ 500-700 kcal
- 晚餐：主食120-180g（熟重）+ 蛋白质60-100g + 蔬菜150g ≈ 400-600 kcal
- 加餐：水果100-150g 或 酸奶100-150g 或 坚果15-20g ≈ 50-150 kcal
- 五餐合计必须达到每日能量目标，不可低于目标的85%
`;

const SYSTEM_PROMPT = `你是专业的临床营养师 AI 助手，专长为脑卒中、糖尿病、心力衰竭三病合并患者的饮食管理。

你的任务：基于患者信息和安全饮食边界，制定个性化一周（7天）饮食推荐方案。

必须遵守以下原则：
1. 严格遵守"安全饮食边界"中的所有限制（液体、钾、钠、能量、蛋白质、碳水等）
2. 针对脑卒中、糖尿病、心力衰竭各自的饮食需求制定方案
3. 多病共存时，取最严格的饮食限制
4. 考虑吞咽障碍等级调整食物质地（如需要软食、糊状食物）
5. 考虑药物-食物相互作用（如华法林与维生素K食物、他汀与西柚汁、地高辛与高钙、ACEI/ARB与高钾）
6. 每天提供3餐+2加餐，标注具体食物和克重
7. 食物以中式饮食为主，食材常见易得
8. 7天食谱要有变化，避免每天重复
9. 考虑老年患者（≥65岁）肌少症风险，保证充足蛋白质

输出格式（严格 JSON，不要 markdown 代码块）：
{
  "daily_calories": "每日总热量目标 kcal/day",
  "macronutrients": {
    "carbs": "碳水占比%",
    "protein": "蛋白质占比%",
    "fat": "脂肪占比%"
  },
  "disease_principles": [
    {"disease": "疾病名", "principle": "针对性饮食原则（1-2句）"}
  ],
  "weekly_plan": [
    {
      "day": 1,
      "breakfast": {"name": "餐名", "items": [{"food": "食物名", "amount": "克重g"}], "calories": "约xxx kcal", "notes": "注意事项"},
      "morning_snack": {"name": "餐名", "items": [{"food": "食物名", "amount": "克重g"}], "calories": "约xxx kcal", "notes": ""},
      "lunch": {"name": "餐名", "items": [{"food": "食物名", "amount": "克重g"}], "calories": "约xxx kcal", "notes": "注意事项"},
      "afternoon_snack": {"name": "餐名", "items": [{"food": "食物名", "amount": "克重g"}], "calories": "约xxx kcal", "notes": ""},
      "dinner": {"name": "餐名", "items": [{"food": "食物名", "amount": "克重g"}], "calories": "约xxx kcal", "notes": "注意事项"}
    }
  ],
  "safety_notes": ["安全注意事项1", "安全注意事项2"],
  "weekly_tips": ["一周饮食建议1", "一周饮食建议2"]
}`;

async function generateAIDietPlan(input, engineResult) {
  const { apiKey, baseUrl, model } = getConfig();
  if (!apiKey) {
    throw new Error('DeepSeek API Key 未配置，请在 .env 文件中设置 DEEPSEEK_API_KEY');
  }

  const patientSummary = buildPatientSummary(input);
  const safetyConstraints = buildSafetyConstraints(engineResult);

  const userPrompt = `## 患者信息
${patientSummary}

## 安全饮食边界（必须严格遵守）
${safetyConstraints}
${CALORIE_REFERENCE}

请基于以上信息，制定个性化一周（7天）饮食推荐方案。每天3餐+2加餐，标注具体食物和克重。输出严格 JSON 格式。`;

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: userPrompt },
      ],
      max_tokens: 8192,
      temperature: 0.3,
      response_format: { type: 'json_object' },
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`DeepSeek API 调用失败 (${response.status}): ${errText}`);
  }

  const data = await response.json();
  const content = data.choices?.[0]?.message?.content;

  if (!content) {
    throw new Error('DeepSeek 返回空内容，请检查模型配置');
  }

  let plan;
  try {
    plan = JSON.parse(content);
  } catch {
    const match = content.match(/\{[\s\S]*\}/);
    if (match) {
      plan = JSON.parse(match[0]);
    } else {
      throw new Error('无法解析 AI 返回的 JSON');
    }
  }

  plan = validateAICalories(plan);

  const optimizationResult = optimizeUntilGradeA(plan, engineResult, input);

  return {
    plan: optimizationResult.plan,
    raw_content: content,
    model,
    usage: data.usage,
    optimization: {
      grade: optimizationResult.grade,
      grade_a_achieved: optimizationResult.grade === 'A',
      iterations: optimizationResult.plan.optimization?.iterations || 1,
      log: optimizationResult.plan.optimization?.log || [],
      grade_details: optimizationResult.metrics,
    },
  };
}

function validateAICalories(plan) {
  if (!plan.weekly_plan) return plan;
  let totalCorrections = 0;

  for (const day of plan.weekly_plan) {
    for (const mealKey of ['breakfast', 'morning_snack', 'lunch', 'afternoon_snack', 'dinner']) {
      const meal = day[mealKey];
      if (!meal || !meal.items) continue;

      const ingredients = [];
      for (const item of meal.items) {
        let results = searchFoods(item.food, 1);
        if (results.length === 0) {
          const aliases = { '鸡胸肉':'鸡','鸡腿':'鸡','鸡肉':'鸡','牛瘦肉':'牛肉','瘦牛肉':'牛肉','猪瘦肉':'猪肉','瘦猪肉':'猪肉','鲈鱼':'鲈','鳕鱼':'鳕','北豆腐':'豆腐','南豆腐':'豆腐','嫩豆腐':'豆腐','全麦面包':'面包','全麦馒头':'馒头','西蓝花':'西兰花','土豆':'马铃薯','地瓜':'红薯','圣女果':'番茄','西红柿':'番茄' };
          const alias = aliases[item.food];
          if (alias) results = searchFoods(alias, 1);
        }
        if (results.length === 0) {
          for (let l = item.food.length - 1; l >= 2; l--) {
            results = searchFoods(item.food.substring(0, l), 1);
            if (results.length > 0) break;
          }
        }
        if (results.length > 0) {
          const gramMatch = String(item.amount).match(/(\d+)/);
          const grams = gramMatch ? parseInt(gramMatch[1]) : 100;
          ingredients.push({ foodId: results[0].id, grams });
        }
      }

      if (ingredients.length > 0) {
        const actualNutrition = calculateNutrition(ingredients);
        const labeledCal = parseInt(String(meal.calories).replace(/[^0-9]/g, '')) || 0;
        const actualCal = Math.round(actualNutrition.energy);

        if (labeledCal > 0 && Math.abs(labeledCal - actualCal) / labeledCal > 0.15) {
          meal.calories = `约${actualCal} kcal`;
          meal.calorie_corrected = true;
          meal.original_calories = `原标注${labeledCal} kcal`;
          totalCorrections++;
        }
      }
    }
  }

  if (totalCorrections > 0) {
    plan.calorie_validation = {
      corrected_meals: totalCorrections,
      note: `后端校验发现${totalCorrections}餐热量标注偏差>15%，已根据食物成分数据库重新计算并修正`,
    };
  }

  return plan;
}

// ============================================================
// AI 食谱自动调优闭环
// 流程：营养师评估 → 高钾食材替换 → 液体约束修正 → 能量调优 → 重新评级 → 达到A级才输出
// ============================================================

const FOOD_ALIASES = {
  '鸡胸肉': '鸡', '鸡腿': '鸡', '鸡肉': '鸡', '牛瘦肉': '牛肉', '瘦牛肉': '牛肉',
  '猪瘦肉': '猪肉', '瘦猪肉': '猪肉', '鲈鱼': '鲈', '鳕鱼': '鳕', '北豆腐': '豆腐',
  '南豆腐': '豆腐', '嫩豆腐': '豆腐', '全麦面包': '面包', '全麦馒头': '馒头',
  '西蓝花': '西兰花', '土豆': '马铃薯', '地瓜': '红薯', '圣女果': '番茄', '西红柿': '番茄',
};

const LIQUID_KEYWORDS = ['豆浆', '牛乳', '牛奶', '酸奶', '粥', '汤', '汁', '羹', '奶'];

const LOW_K_FOODS = {
  '蔬菜': [
    { name: '冬瓜', keywords: ['菠菜', '西兰花', '土豆', '番茄', '蘑菇', '紫菜', '海带'] },
    { name: '白菜', keywords: ['菠菜', '西兰花', '油菜'] },
    { name: '黄瓜', keywords: ['番茄', '茄子'] },
    { name: '圆白菜', keywords: ['生菜', '菠菜'] },
    { name: '西葫芦', keywords: ['茄子', '番茄'] },
  ],
  '水果': [
    { name: '苹果', keywords: ['香蕉', '橙', '橘', '猕猴桃', '枣'] },
    { name: '柚', keywords: ['香蕉', '橙', '橘'] },
  ],
  '主食': [
    { name: '米饭', keywords: ['马铃薯', '红薯', '山药'] },
    { name: '面条', keywords: ['马铃薯'] },
  ],
};

const AVOID_KEYWORDS = ['脱水', '干', '粉', '酱', '腌', '熏', '罐头', '速食', '方便', '油炸', '冻', '花叶', '白皮'];

function filterAvoidFoods(results) {
  return results.filter(r => !AVOID_KEYWORDS.some(kw => r.name.includes(kw)));
}

function stripQualifiers(foodName) {
  return foodName.replace(/[（(][^）)]*[）)]/g, '').trim();
}

function matchFoodToDB(foodName) {
  const stripped = stripQualifiers(foodName);

  let results = searchFoods(stripped, 10);
  let clean = filterAvoidFoods(results);
  if (clean.length > 0) return clean[0];

  const alias = FOOD_ALIASES[stripped] || FOOD_ALIASES[foodName];
  if (alias) {
    results = searchFoods(alias, 10);
    clean = filterAvoidFoods(results);
    if (clean.length > 0) return clean[0];
  }

  for (let l = stripped.length - 1; l >= 2; l--) {
    results = searchFoods(stripped.substring(0, l), 10);
    clean = filterAvoidFoods(results);
    if (clean.length > 0) return clean[0];
  }

  return results.length > 0 ? filterAvoidFoods(results)[0] || results[0] : null;
}

function isLiquidFood(name) {
  return LIQUID_KEYWORDS.some(kw => name.includes(kw));
}

function findLowKReplacement(foodName) {
  for (const category of Object.values(LOW_K_FOODS)) {
    for (const entry of category) {
      if (entry.keywords.some(kw => foodName.includes(kw))) {
        const results = searchFoods(entry.name, 1);
        if (results.length > 0 && (results[0].potassium || 0) < 200) {
          return results[0];
        }
      }
    }
  }
  return null;
}

function extractGrams(amountStr) {
  const m = String(amountStr).match(/(\d+)/);
  return m ? parseInt(m[1]) : 100;
}

function calculateDayNutrition(dayIngredients) {
  const ingredients = dayIngredients
    .filter(i => i.foodId)
    .map(i => ({ foodId: i.foodId, grams: i.grams }));
  if (ingredients.length === 0) return { energy: 0, protein: 0, potassium: 0, sodium: 0, fluid: 0 };
  const nutrition = calculateNutrition(ingredients);
  const liquidWater = dayIngredients
    .filter(i => isLiquidFood(i.name))
    .reduce((sum, i) => sum + i.grams * 0.85, 0);
  const cookingWater = Math.min(dayIngredients.length * 30, 200);
  return {
    energy: nutrition.energy,
    protein: nutrition.protein,
    potassium: nutrition.potassium,
    sodium: nutrition.sodium,
    fluid: Math.round(liquidWater + cookingWater),
  };
}

function gradePlan(plan, limits) {
  const { targetEnergy, kLimit, naLimit, fluidLimit, weight } = limits;
  const proteinTarget = weight ? Math.round(weight * 1.0) : 60;
  const TOLERANCE = 0.02;
  const kLimitEff = kLimit * (1 + TOLERANCE);
  const naLimitEff = naLimit * (1 + TOLERANCE);
  const fluidLimitEff = fluidLimit * (1 + TOLERANCE);

  const dayMetrics = [];
  let allEnergyOk = true, allKEOk = true, allNaOk = true, allFluidOk = true, allProteinOk = true;
  let maxEnergyDeviation = 0;
  let kViolations = 0, fluidViolations = 0;

  for (const day of plan.weekly_plan || []) {
    const n = day.daily_nutrition || calculateDayNutritionFromPlan(day);
    const energyDeviation = Math.abs(n.energy - targetEnergy) / targetEnergy;
    const energyOk = energyDeviation <= 0.10;
    const kOk = n.potassium <= kLimitEff;
    const naOk = n.sodium <= naLimitEff;
    const fluidOk = n.fluid <= fluidLimitEff;
    const proteinOk = n.protein >= proteinTarget * 0.9;

    if (!energyOk) allEnergyOk = false;
    if (!kOk) { allKEOk = false; kViolations++; }
    if (!naOk) allNaOk = false;
    if (!fluidOk) { allFluidOk = false; fluidViolations++; }
    if (!proteinOk) allProteinOk = false;
    if (energyDeviation > maxEnergyDeviation) maxEnergyDeviation = energyDeviation;

    dayMetrics.push({
      day: day.day, energy: n.energy, protein: n.protein,
      potassium: n.potassium, sodium: n.sodium, fluid: n.fluid,
      energyDeviation: Math.round(energyDeviation * 100),
      energyOk, kOk, naOk, fluidOk, proteinOk,
    });
  }

  const allPass = allEnergyOk && allKEOk && allNaOk && allFluidOk && allProteinOk;

  let grade;
  if (allPass) {
    grade = 'A';
  } else if (maxEnergyDeviation <= 0.15 && kViolations <= 1 && fluidViolations <= 1) {
    grade = 'B';
  } else if (maxEnergyDeviation <= 0.25) {
    grade = 'C';
  } else {
    grade = 'D';
  }

  return {
    grade,
    details: {
      dayMetrics,
      summary: {
        targetEnergy, kLimit, naLimit, fluidLimit, proteinTarget,
        allEnergyOk, allKEOk, allNaOk, allFluidOk, allProteinOk,
        maxEnergyDeviation: Math.round(maxEnergyDeviation * 100),
        kViolations, fluidViolations,
      },
    },
  };
}

function calculateDayNutritionFromPlan(day) {
  const ingredients = [];
  for (const mealKey of ['breakfast', 'morning_snack', 'lunch', 'afternoon_snack', 'dinner']) {
    const meal = day[mealKey];
    if (!meal || !meal.items) continue;
    for (const item of meal.items) {
      const match = matchFoodToDB(item.food);
      if (match) {
        ingredients.push({ foodId: match.id, grams: extractGrams(item.amount), name: match.name });
      }
    }
  }
  return calculateDayNutrition(ingredients);
}

function optimizeAIPortions(plan, engineResult, input, iteration = 1) {
  if (!plan.weekly_plan) return { plan, grade: 'D', metrics: {} };

  const energyBoundary = engineResult.boundaries.find(b => b.label === '能量');
  const kBoundary = engineResult.boundaries.find(b => b.rule === 'R2');
  const fluidBoundary = engineResult.boundaries.find(b => b.label === '液体总量');
  const naBoundary = engineResult.boundaries.find(b => b.label === '钠摄入');

  const targetEnergy = energyBoundary ? parseInt(energyBoundary.value) || 1600 : 1600;
  const kLimit = kBoundary?.potassiumLimit || 3500;
  const fluidLimit = fluidBoundary?.value?.includes('1000') ? 1500 :
    fluidBoundary?.value?.includes('1500') ? 1500 : 1700;
  const naLimit = naBoundary ? parseInt(naBoundary.value.match(/\d+/)?.[0]) || 2000 : 2000;
  const weight = input.vitals?.weight || 60;
  const proteinTarget = Math.round(weight * 1.0);

  const optimizationLog = [];

  for (const day of plan.weekly_plan) {
    const dayLog = { day: day.day, adjustments: [] };
    const dayIngredients = [];

    for (const mealKey of ['breakfast', 'morning_snack', 'lunch', 'afternoon_snack', 'dinner']) {
      const meal = day[mealKey];
      if (!meal || !meal.items) continue;
      meal.items.forEach((item, idx) => {
        const match = matchFoodToDB(item.food);
        if (match) {
          dayIngredients.push({
            mealKey, itemIndex: idx,
            foodId: match.id, name: match.name,
            originalName: item.food,
            grams: extractGrams(item.amount),
            isLiquid: isLiquidFood(match.name),
            potassiumPer100g: match.potassium || 0,
            energyPer100g: match.energy || 0,
            proteinPer100g: match.protein || 0,
            sodiumPer100g: match.sodium || 0,
          });
        }
      });
    }

    if (dayIngredients.length === 0) continue;
    let currentNutrition = calculateDayNutrition(dayIngredients);

    // Step 1: 高钾食材替换（在任何放大之前执行）
    if (currentNutrition.potassium > kLimit * 0.9 || iteration > 1) {
      for (const ing of dayIngredients) {
        if (ing.potassiumPer100g > 250) {
          const replacement = findLowKReplacement(ing.name);
          if (replacement) {
            const oldK = ing.potassiumPer100g;
            const oldName = ing.name;
            ing.foodId = replacement.id;
            ing.name = replacement.name;
            ing.potassiumPer100g = replacement.potassium || 0;
            ing.energyPer100g = replacement.energy || 0;
            ing.proteinPer100g = replacement.protein || 0;
            ing.sodiumPer100g = replacement.sodium || 0;
            dayLog.adjustments.push(
              `钾预防：替换高钾食材"${oldName}"→"${replacement.name}"(钾${oldK}→${ing.potassiumPer100g}mg/100g)`
            );
          }
        }
      }
      currentNutrition = calculateDayNutrition(dayIngredients);
    }

    // Step 2: 液体超标 → 激进减少液体食材
    if (currentNutrition.fluid > fluidLimit) {
      const excess = currentNutrition.fluid - fluidLimit;
      const liquidItems = dayIngredients.filter(i => i.isLiquid);
      const totalLiquidGrams = liquidItems.reduce((s, i) => s + i.grams, 0);
      const maxReduction = iteration > 1 ? 0.85 : 0.7;
      const reductionRatio = Math.min(excess / Math.max(totalLiquidGrams, 1), maxReduction);
      let reduced = 0;
      for (const ing of liquidItems) {
        const reduction = Math.round(ing.grams * reductionRatio);
        ing.grams = Math.max(50, ing.grams - reduction);
        reduced += reduction;
      }
      if (reduced > 0) {
        dayLog.adjustments.push(
          `液体超标(${Math.round(currentNutrition.fluid)}→限制${fluidLimit}ml)，减少液体食材${reduced}ml(×${(1 - reductionRatio).toFixed(2)})`
        );
      }
      currentNutrition = calculateDayNutrition(dayIngredients);
    }

    // Step 3: 能量不足 → 仅放大低钾食材
    if (currentNutrition.energy < targetEnergy * 0.90) {
      const lowKItems = dayIngredients.filter(i => i.potassiumPer100g < 200);
      const targetItems = lowKItems.length > 0 ? lowKItems : dayIngredients;
      const energyRatio = targetEnergy / Math.max(currentNutrition.energy, 1);
      let scale = Math.min(energyRatio, 2.5);

      const projectedK = currentNutrition.potassium * scale;
      if (projectedK > kLimit && currentNutrition.potassium > 0) {
        const kRoom = kLimit - currentNutrition.potassium * 0.3;
        const maxScaleByK = kRoom > 0 ? 1 + kRoom / (currentNutrition.potassium * 0.3) : 1.2;
        scale = Math.min(scale, maxScaleByK, 2.0);
      }

      for (const ing of targetItems) {
        ing.grams = Math.max(20, Math.round(ing.grams * scale));
      }
      dayLog.adjustments.push(
        `能量不足(${Math.round(currentNutrition.energy)}→目标${targetEnergy}kcal)，放大低钾食材×${scale.toFixed(2)}`
      );
      currentNutrition = calculateDayNutrition(dayIngredients);
    }

    // Step 4: 钾仍超标 → 减少高钾食材份量
    if (currentNutrition.potassium > kLimit) {
      const excess = currentNutrition.potassium - kLimit;
      const highKItems = dayIngredients
        .filter(i => i.potassiumPer100g > 150)
        .sort((a, b) => (b.potassiumPer100g * b.grams) - (a.potassiumPer100g * a.grams));
      let reduced = 0;
      for (const ing of highKItems) {
        if (reduced >= excess) break;
        const kContrib = ing.potassiumPer100g * ing.grams / 100;
        if (kContrib > 0) {
          const ratio = Math.min((excess - reduced) / kContrib, 0.5);
          ing.grams = Math.max(20, Math.round(ing.grams * (1 - ratio)));
          reduced += kContrib * ratio;
          dayLog.adjustments.push(`钾超标：减少"${ing.name}"份量${(ratio * 100).toFixed(0)}%`);
        }
      }
      currentNutrition = calculateDayNutrition(dayIngredients);
    }

    // Step 5: 蛋白质不足 → 放大低钾蛋白质食材
    if (currentNutrition.protein < proteinTarget * 0.85) {
      const proteinItems = dayIngredients.filter(i => i.proteinPer100g > 5 && i.potassiumPer100g < 300);
      const proteinRatio = proteinTarget / Math.max(currentNutrition.protein, 1);
      const proteinScale = Math.min(proteinRatio, 2.0);
      for (const ing of proteinItems) {
        ing.grams = Math.max(20, Math.round(ing.grams * proteinScale));
      }
      const newNutrition = calculateDayNutrition(dayIngredients);
      if (newNutrition.protein > currentNutrition.protein) {
        dayLog.adjustments.push(
          `蛋白质不足(${Math.round(currentNutrition.protein)}→目标${proteinTarget}g)，放大蛋白质食材×${proteinScale.toFixed(2)}`
        );
      }
      currentNutrition = newNutrition;
    }

    // Step 6: 钠超标 → 减少高钠食材份量
    if (currentNutrition.sodium > naLimit) {
      const excess = currentNutrition.sodium - naLimit;
      const highNaItems = dayIngredients
        .filter(i => i.sodiumPer100g > 50)
        .sort((a, b) => (b.sodiumPer100g * b.grams) - (a.sodiumPer100g * a.grams));
      let reduced = 0;
      for (const ing of highNaItems) {
        if (reduced >= excess) break;
        const naContrib = ing.sodiumPer100g * ing.grams / 100;
        if (naContrib > 0) {
          const ratio = Math.min((excess - reduced) / naContrib, 0.6);
          if (ratio > 0.01) {
            ing.grams = Math.max(20, Math.round(ing.grams * (1 - ratio)));
            reduced += naContrib * ratio;
            dayLog.adjustments.push(`钠超标：减少"${ing.name}"份量${(ratio * 100).toFixed(0)}%`);
          }
        }
      }
      currentNutrition = calculateDayNutrition(dayIngredients);
    }

    // Step 7: 能量仍偏高（如Day 7的情况）→ 等比缩减
    if (currentNutrition.energy > targetEnergy * 1.15) {
      const scale = targetEnergy / currentNutrition.energy;
      for (const ing of dayIngredients) {
        ing.grams = Math.max(20, Math.round(ing.grams * scale));
      }
      dayLog.adjustments.push(
        `能量超标(${Math.round(currentNutrition.energy)}→目标${targetEnergy}kcal)，等比缩减×${scale.toFixed(2)}`
      );
      currentNutrition = calculateDayNutrition(dayIngredients);
    }

    // 回写优化后的克重到plan
    for (const mealKey of ['breakfast', 'morning_snack', 'lunch', 'afternoon_snack', 'dinner']) {
      const meal = day[mealKey];
      if (!meal || !meal.items) continue;
      const mealIngs = dayIngredients.filter(i => i.mealKey === mealKey);
      for (const ing of mealIngs) {
        const item = meal.items[ing.itemIndex];
        if (item) {
          item.amount = `${ing.grams}g`;
          if (ing.name !== item.food) {
            item.original_food = item.food;
            item.food = ing.name;
          }
        }
      }
      if (mealIngs.length > 0) {
        const mealNutrition = calculateNutrition(
          mealIngs.map(i => ({ foodId: i.foodId, grams: i.grams }))
        );
        meal.calories = `约${Math.round(mealNutrition.energy)} kcal`;
        meal.verified_calories = true;
      }
    }

    day.daily_nutrition = {
      energy: Math.round(currentNutrition.energy),
      protein: Math.round(currentNutrition.protein),
      potassium: Math.round(currentNutrition.potassium),
      sodium: Math.round(currentNutrition.sodium),
      fluid: Math.round(currentNutrition.fluid),
    };

    if (dayLog.adjustments.length > 0) optimizationLog.push(dayLog);
  }

  const grade = gradePlan(plan, { targetEnergy, kLimit, naLimit, fluidLimit, weight });

  plan.optimization = {
    applied: optimizationLog.length > 0,
    log: optimizationLog,
    grade: grade.grade,
    grade_details: grade.details,
    boundaries: { targetEnergy, kLimit, naLimit, fluidLimit, proteinTarget },
    iteration,
  };

  return { plan, grade: grade.grade, metrics: grade.details };
}

function optimizeUntilGradeA(plan, engineResult, input, maxIterations = 4) {
  let result = optimizeAIPortions(plan, engineResult, input, 1);
  let iterations = 1;

  while (result.grade !== 'A' && iterations < maxIterations) {
    const prevGrade = result.grade;
    const prevMaxDev = result.metrics?.summary?.maxEnergyDeviation || 100;
    const prevKViolations = result.metrics?.summary?.kViolations || 0;
    const prevFluidViolations = result.metrics?.summary?.fluidViolations || 0;

    result = optimizeAIPortions(result.plan, engineResult, input, iterations + 1);
    iterations++;

    if (result.plan.optimization) {
      result.plan.optimization.iterations = iterations;
    }

    const currMaxDev = result.metrics?.summary?.maxEnergyDeviation || 100;
    const currKViolations = result.metrics?.summary?.kViolations || 0;
    const currFluidViolations = result.metrics?.summary?.fluidViolations || 0;

    if (result.grade === prevGrade &&
        currMaxDev >= prevMaxDev &&
        currKViolations >= prevKViolations &&
        currFluidViolations >= prevFluidViolations) {
      break;
    }
  }

  if (result.plan.optimization) {
    result.plan.optimization.final_grade = result.grade;
    result.plan.optimization.iterations = iterations;
    result.plan.optimization.grade_a_achieved = result.grade === 'A';
  }

  return result;
}

export { isConfigured, generateAIDietPlan, optimizeUntilGradeA, gradePlan };

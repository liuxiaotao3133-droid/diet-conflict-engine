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

  return {
    plan,
    raw_content: content,
    model,
    usage: data.usage,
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

export { isConfigured, generateAIDietPlan };

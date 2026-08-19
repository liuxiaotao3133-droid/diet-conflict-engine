/**
 * @file 食谱模板数据库（重构版）
 * 每份食谱由食材组合定义，营养值通过食物成分数据库实时计算
 * 食材引用 foodDB 中的真实食物ID
 */

import { calculateNutrition } from './foodDB.js';

/** @type {Recipe[]} */
export const RECIPES = [
  // ===== 早餐（10个，目标 ~400-500 kcal，蛋白质 ≥15g）=====
  {
    id: 'bf01', name: '燕麦粥 + 水煮蛋 + 豆浆 + 番茄', mealType: 'breakfast', texture: 'soft', tags: ['低GI', '高蛋白', '适合糖尿病'],
    ingredients: [
      { foodId: 1487, name: '燕麦片', grams: 60 },
      { foodId: 579, name: '鸡蛋', grams: 50 },
      { foodId: 306, name: '豆浆', grams: 200 },
      { foodId: 331, name: '番茄', grams: 100 },
    ],
  },
  {
    id: 'bf02', name: '小米南瓜粥 + 鸡蛋 + 豆浆', mealType: 'breakfast', texture: 'soft', tags: ['低GI', '软烂', '易消化', '高蛋白'],
    ingredients: [
      { foodId: 1416, name: '小米', grams: 50 },
      { foodId: 980, name: '南瓜', grams: 100 },
      { foodId: 579, name: '鸡蛋', grams: 50 },
      { foodId: 306, name: '豆浆', grams: 200 },
    ],
  },
  {
    id: 'bf03', name: '全麦面包 + 豆浆 + 水煮蛋 + 黄瓜', mealType: 'breakfast', texture: 'normal', tags: ['低GI', '高蛋白'],
    ingredients: [
      { foodId: 928, name: '面包', grams: 80 },
      { foodId: 306, name: '豆浆', grams: 200 },
      { foodId: 579, name: '鸡蛋', grams: 50 },
      { foodId: 535, name: '黄瓜', grams: 100 },
    ],
  },
  {
    id: 'bf04', name: '馒头 + 豆腐脑 + 鸡蛋', mealType: 'breakfast', texture: 'soft', tags: ['低GI', '软烂', '高蛋白'],
    ingredients: [
      { foodId: 895, name: '馒头', grams: 100 },
      { foodId: 285, name: '豆腐', grams: 100 },
      { foodId: 579, name: '鸡蛋', grams: 50 },
    ],
  },
  {
    id: 'bf05', name: '红薯粥 + 茶叶蛋 + 豆浆', mealType: 'breakfast', texture: 'soft', tags: ['低GI', '软烂', '易消化', '高蛋白'],
    ingredients: [
      { foodId: 486, name: '红薯', grams: 100 },
      { foodId: 242, name: '稻米', grams: 50 },
      { foodId: 579, name: '鸡蛋', grams: 50 },
      { foodId: 306, name: '豆浆', grams: 200 },
    ],
  },
  {
    id: 'bf06', name: '玉米面粥 + 鸡蛋 + 豆腐丝 + 黄瓜', mealType: 'breakfast', texture: 'soft', tags: ['低GI', '高蛋白', '低钾'],
    ingredients: [
      { foodId: 1587, name: '玉米面(白)', grams: 50 },
      { foodId: 579, name: '鸡蛋', grams: 50 },
      { foodId: 301, name: '豆腐丝', grams: 50 },
      { foodId: 535, name: '黄瓜', grams: 100 },
    ],
  },
  {
    id: 'bf07', name: '花卷 + 蒸蛋 + 牛乳 + 生菜', mealType: 'breakfast', texture: 'soft', tags: ['高蛋白', '低钾', '易消化'],
    ingredients: [
      { foodId: 513, name: '花卷', grams: 100 },
      { foodId: 579, name: '鸡蛋', grams: 50 },
      { foodId: 1012, name: '牛乳', grams: 200 },
      { foodId: 1193, name: '生菜', grams: 100 },
    ],
  },
  {
    id: 'bf08', name: '黑米粥 + 鸡蛋 + 豆腐干 + 西葫芦', mealType: 'breakfast', texture: 'soft', tags: ['低GI', '高蛋白', '低钾'],
    ingredients: [
      { foodId: 463, name: '黑米', grams: 50 },
      { foodId: 579, name: '鸡蛋', grams: 50 },
      { foodId: 289, name: '豆腐干', grams: 50 },
      { foodId: 1361, name: '西葫芦', grams: 100 },
    ],
  },
  {
    id: 'bf09', name: '烙饼 + 豆腐丝 + 豆浆 + 黄瓜', mealType: 'breakfast', texture: 'normal', tags: ['高蛋白', '低钾'],
    ingredients: [
      { foodId: 770, name: '烙饼', grams: 80 },
      { foodId: 301, name: '豆腐丝', grams: 50 },
      { foodId: 306, name: '豆浆', grams: 200 },
      { foodId: 535, name: '黄瓜', grams: 100 },
    ],
  },
  {
    id: 'bf10', name: '小米粥 + 鸡蛋 + 牛乳 + 茄子', mealType: 'breakfast', texture: 'soft', tags: ['低GI', '软烂', '高蛋白', '低钾'],
    ingredients: [
      { foodId: 1416, name: '小米', grams: 50 },
      { foodId: 579, name: '鸡蛋', grams: 50 },
      { foodId: 1012, name: '牛乳', grams: 200 },
      { foodId: 1110, name: '茄子', grams: 100 },
    ],
  },

  // ===== 加餐（10个，目标 ~100-200 kcal）=====
  {
    id: 'sn01', name: '苹果', mealType: 'snack', texture: 'normal', tags: ['低GI', '低钾', '低盐'],
    ingredients: [
      { foodId: 1061, name: '苹果', grams: 150 },
    ],
  },
  {
    id: 'sn02', name: '核桃 + 无糖酸奶', mealType: 'snack', texture: 'normal', tags: ['低GI', '低钠', '好脂肪', '高蛋白'],
    ingredients: [
      { foodId: 455, name: '核桃', grams: 20 },
      { foodId: 1368, name: '酸奶', grams: 100 },
    ],
  },
  {
    id: 'sn03', name: '猕猴桃 + 全麦饼干', mealType: 'snack', texture: 'normal', tags: ['低GI', '中钾'],
    ingredients: [
      { foodId: 912, name: '猕猴桃', grams: 100 },
      { foodId: 928, name: '面包', grams: 30 },
    ],
  },
  {
    id: 'sn04', name: '杏仁 + 无糖酸奶', mealType: 'snack', texture: 'normal', tags: ['低GI', '低钠', '好脂肪', '高蛋白'],
    ingredients: [
      { foodId: 1435, name: '杏仁', grams: 20 },
      { foodId: 1368, name: '酸奶', grams: 100 },
    ],
  },
  {
    id: 'sn05', name: '柚子 + 蒸玉米', mealType: 'snack', texture: 'normal', tags: ['低GI', '低钾'],
    ingredients: [
      { foodId: 1570, name: '柚', grams: 150 },
      { foodId: 415, name: '玉米', grams: 50 },
    ],
  },
  {
    id: 'sn06', name: '柚子 + 核桃', mealType: 'snack', texture: 'normal', tags: ['低GI', '低钾', '好脂肪'],
    ingredients: [
      { foodId: 1570, name: '柚', grams: 150 },
      { foodId: 455, name: '核桃', grams: 15 },
    ],
  },
  {
    id: 'sn07', name: '蒸南瓜 + 杏仁', mealType: 'snack', texture: 'soft', tags: ['低GI', '低钾', '软烂'],
    ingredients: [
      { foodId: 980, name: '南瓜', grams: 150 },
      { foodId: 1435, name: '杏仁', grams: 15 },
    ],
  },
  {
    id: 'sn08', name: '牛乳 + 花卷', mealType: 'snack', texture: 'normal', tags: ['高蛋白', '低钾'],
    ingredients: [
      { foodId: 1012, name: '牛乳', grams: 200 },
      { foodId: 513, name: '花卷', grams: 50 },
    ],
  },
  {
    id: 'sn09', name: '苹果 + 无糖酸奶', mealType: 'snack', texture: 'normal', tags: ['低GI', '低钾', '高蛋白'],
    ingredients: [
      { foodId: 1061, name: '苹果', grams: 100 },
      { foodId: 1368, name: '酸奶', grams: 100 },
    ],
  },
  {
    id: 'sn10', name: '蒸山药 + 核桃', mealType: 'snack', texture: 'soft', tags: ['低GI', '软烂', '好脂肪'],
    ingredients: [
      { foodId: 1169, name: '山药', grams: 100 },
      { foodId: 455, name: '核桃', grams: 15 },
    ],
  },
  {
    id: 'sn11', name: '无糖酸奶 + 蒸南瓜', mealType: 'snack', texture: 'soft', tags: ['低GI', '高蛋白', '低钾', '软烂'],
    ingredients: [
      { foodId: 1368, name: '酸奶', grams: 100 },
      { foodId: 980, name: '南瓜', grams: 100 },
    ],
  },
  {
    id: 'sn12', name: '苹果泥 + 酸奶', mealType: 'snack', texture: 'soft', tags: ['低GI', '低钾', '软烂', '高蛋白'],
    ingredients: [
      { foodId: 1061, name: '苹果', grams: 100 },
      { foodId: 1368, name: '酸奶', grams: 100 },
    ],
  },
  {
    id: 'sn13', name: '牛乳 + 蒸山药', mealType: 'snack', texture: 'soft', tags: ['高蛋白', '低钾', '软烂'],
    ingredients: [
      { foodId: 1012, name: '牛乳', grams: 200 },
      { foodId: 1169, name: '山药', grams: 80 },
    ],
  },
  {
    id: 'sn14', name: '豆腐脑 + 蒸南瓜', mealType: 'snack', texture: 'soft', tags: ['高蛋白', '低钾', '软烂', '易消化'],
    ingredients: [
      { foodId: 285, name: '豆腐', grams: 100 },
      { foodId: 980, name: '南瓜', grams: 100 },
    ],
  },
  {
    id: 'sn15', name: '柚子 + 蒸山药', mealType: 'snack', texture: 'soft', tags: ['低GI', '低钾', '软烂'],
    ingredients: [
      { foodId: 1570, name: '柚', grams: 100 },
      { foodId: 1169, name: '山药', grams: 80 },
    ],
  },

  // ===== 午餐（10个，目标 ~550-700 kcal，蛋白质 ≥25g）=====
  {
    id: 'ln01', name: '清蒸鲈鱼 + 软烂冬瓜 + 豆腐 + 米饭', mealType: 'lunch', texture: 'soft', tags: ['低GI', '高蛋白', '低钾蔬菜', '适合心衰'],
    ingredients: [
      { foodId: 836, name: '鲈鱼', grams: 100 },
      { foodId: 278, name: '冬瓜', grams: 150 },
      { foodId: 286, name: '豆腐(北)', grams: 100 },
      { foodId: 916, name: '米饭', grams: 170 },
    ],
  },
  {
    id: 'ln02', name: '鸡胸肉丸子 + 胡萝卜炒菠菜 + 荞麦饭', mealType: 'lunch', texture: 'normal', tags: ['低GI', '高蛋白'],
    ingredients: [
      { foodId: 599, name: '鸡胸脯肉', grams: 100 },
      { foodId: 499, name: '胡萝卜', grams: 80 },
      { foodId: 95, name: '菠菜', grams: 100 },
      { foodId: 1105, name: '荞麦', grams: 160 },
    ],
  },
  {
    id: 'ln03', name: '番茄炖牛肉 + 清炒圆白菜 + 米饭', mealType: 'lunch', texture: 'soft', tags: ['低GI', '高蛋白', '软烂'],
    ingredients: [
      { foodId: 1008, name: '牛肉(瘦)', grams: 100 },
      { foodId: 331, name: '番茄', grams: 100 },
      { foodId: 1597, name: '圆白菜', grams: 150 },
      { foodId: 916, name: '米饭', grams: 170 },
    ],
  },
  {
    id: 'ln04', name: '清蒸大马哈鱼 + 蒜蓉菠菜 + 豆腐 + 稻米饭', mealType: 'lunch', texture: 'normal', tags: ['低GI', '高蛋白', '高维K', 'n-3脂肪酸'],
    ingredients: [
      { foodId: 214, name: '大马哈鱼', grams: 100 },
      { foodId: 95, name: '菠菜', grams: 100 },
      { foodId: 286, name: '豆腐(北)', grams: 80 },
      { foodId: 243, name: '稻米', grams: 160 },
    ],
  },
  {
    id: 'ln05', name: '香菇鸡块 + 白菜豆腐汤 + 荞麦饭', mealType: 'lunch', texture: 'soft', tags: ['低GI', '高蛋白', '软烂'],
    ingredients: [
      { foodId: 599, name: '鸡胸脯肉', grams: 100 },
      { foodId: 1392, name: '香菇(鲜)', grams: 80 },
      { foodId: 21, name: '白菜', grams: 100 },
      { foodId: 286, name: '豆腐(北)', grams: 80 },
      { foodId: 1105, name: '荞麦', grams: 160 },
    ],
  },
  {
    id: 'ln06', name: '海虾蒸蛋 + 清炒西葫芦 + 豆腐丝 + 米饭', mealType: 'lunch', texture: 'soft', tags: ['低GI', '高蛋白', '低钾', '软烂'],
    ingredients: [
      { foodId: 441, name: '海虾', grams: 80 },
      { foodId: 579, name: '鸡蛋', grams: 50 },
      { foodId: 1361, name: '西葫芦', grams: 150 },
      { foodId: 301, name: '豆腐丝', grams: 50 },
      { foodId: 916, name: '米饭', grams: 170 },
    ],
  },
  {
    id: 'ln07', name: '瘦猪肉炖萝卜 + 白菜 + 米饭', mealType: 'lunch', texture: 'soft', tags: ['低GI', '高蛋白', '软烂'],
    ingredients: [
      { foodId: 1683, name: '猪肉(瘦)', grams: 100 },
      { foodId: 855, name: '萝卜', grams: 150 },
      { foodId: 21, name: '白菜', grams: 100 },
      { foodId: 916, name: '米饭', grams: 170 },
    ],
  },
  {
    id: 'ln08', name: '清蒸带鱼 + 丝瓜 + 豆腐 + 米饭', mealType: 'lunch', texture: 'normal', tags: ['低GI', '高蛋白', '低钾'],
    ingredients: [
      { foodId: 228, name: '带鱼', grams: 100 },
      { foodId: 1219, name: '丝瓜', grams: 150 },
      { foodId: 286, name: '豆腐(北)', grams: 80 },
      { foodId: 916, name: '米饭', grams: 170 },
    ],
  },
  {
    id: 'ln09', name: '草鱼豆腐汤 + 茄子 + 米饭', mealType: 'lunch', texture: 'soft', tags: ['低GI', '高蛋白', '软烂', '低钾'],
    ingredients: [
      { foodId: 123, name: '草鱼', grams: 100 },
      { foodId: 286, name: '豆腐(北)', grams: 80 },
      { foodId: 1110, name: '茄子', grams: 150 },
      { foodId: 916, name: '米饭', grams: 170 },
    ],
  },
  {
    id: 'ln10', name: '鸡肉炒丝瓜 + 菜花 + 荞麦饭', mealType: 'lunch', texture: 'normal', tags: ['低GI', '高蛋白'],
    ingredients: [
      { foodId: 599, name: '鸡胸脯肉', grams: 100 },
      { foodId: 1219, name: '丝瓜', grams: 150 },
      { foodId: 106, name: '菜花', grams: 100 },
      { foodId: 1105, name: '荞麦', grams: 160 },
    ],
  },

  // ===== 晚餐（10个，目标 ~400-550 kcal，蛋白质 ≥20g）=====
  {
    id: 'dn01', name: '蒸蛋羹 + 白菜豆腐 + 软饭', mealType: 'dinner', texture: 'soft', tags: ['低GI', '软烂', '易消化', '适合吞咽障碍'],
    ingredients: [
      { foodId: 579, name: '鸡蛋', grams: 50 },
      { foodId: 21, name: '白菜', grams: 100 },
      { foodId: 286, name: '豆腐(北)', grams: 100 },
      { foodId: 242, name: '稻米', grams: 130 },
    ],
  },
  {
    id: 'dn02', name: '鱼片粥 + 蒸时蔬 + 鸡蛋', mealType: 'dinner', texture: 'liquid', tags: ['低GI', '流质', '易消化', '适合吞咽障碍'],
    ingredients: [
      { foodId: 1445, name: '鳕鱼', grams: 80 },
      { foodId: 242, name: '稻米', grams: 100 },
      { foodId: 980, name: '南瓜', grams: 100 },
      { foodId: 579, name: '鸡蛋', grams: 50 },
    ],
  },
  {
    id: 'dn03', name: '蒸蛋 + 软烂面条 + 豆腐青菜', mealType: 'dinner', texture: 'soft', tags: ['低GI', '软烂', '易消化'],
    ingredients: [
      { foodId: 579, name: '鸡蛋', grams: 50 },
      { foodId: 944, name: '面条', grams: 130 },
      { foodId: 286, name: '豆腐(北)', grams: 80 },
      { foodId: 1116, name: '青菜', grams: 100 },
    ],
  },
  {
    id: 'dn04', name: '鸡丝粥 + 蒸南瓜 + 鸡蛋', mealType: 'dinner', texture: 'liquid', tags: ['低GI', '流质', '易消化', '适合吞咽障碍'],
    ingredients: [
      { foodId: 599, name: '鸡胸脯肉', grams: 80 },
      { foodId: 242, name: '稻米', grams: 80 },
      { foodId: 980, name: '南瓜', grams: 100 },
      { foodId: 579, name: '鸡蛋', grams: 50 },
    ],
  },
  {
    id: 'dn05', name: '豆腐蔬菜汤面 + 鸡蛋', mealType: 'dinner', texture: 'soft', tags: ['低GI', '软烂', '易消化'],
    ingredients: [
      { foodId: 286, name: '豆腐(北)', grams: 100 },
      { foodId: 21, name: '白菜', grams: 100 },
      { foodId: 944, name: '面条', grams: 130 },
      { foodId: 579, name: '鸡蛋', grams: 50 },
    ],
  },
  {
    id: 'dn06', name: '鲫鱼汤 + 豆腐丝 + 生菜 + 软饭', mealType: 'dinner', texture: 'soft', tags: ['低GI', '高蛋白', '低钾', '软烂'],
    ingredients: [
      { foodId: 611, name: '鲫鱼', grams: 80 },
      { foodId: 301, name: '豆腐丝', grams: 50 },
      { foodId: 1193, name: '生菜', grams: 100 },
      { foodId: 242, name: '稻米', grams: 130 },
    ],
  },
  {
    id: 'dn07', name: '蒸蛋羹 + 丝瓜豆腐 + 软面条', mealType: 'dinner', texture: 'soft', tags: ['低GI', '软烂', '低钾', '易消化'],
    ingredients: [
      { foodId: 579, name: '鸡蛋', grams: 50 },
      { foodId: 1219, name: '丝瓜', grams: 100 },
      { foodId: 286, name: '豆腐(北)', grams: 80 },
      { foodId: 944, name: '面条', grams: 130 },
    ],
  },
  {
    id: 'dn08', name: '鸡肉末粥 + 西葫芦 + 鸡蛋', mealType: 'dinner', texture: 'liquid', tags: ['低GI', '流质', '低钾', '易消化'],
    ingredients: [
      { foodId: 599, name: '鸡胸脯肉', grams: 60 },
      { foodId: 242, name: '稻米', grams: 80 },
      { foodId: 1361, name: '西葫芦', grams: 100 },
      { foodId: 579, name: '鸡蛋', grams: 50 },
    ],
  },
  {
    id: 'dn09', name: '豆腐蔬菜汤 + 蒸蛋 + 软饭', mealType: 'dinner', texture: 'soft', tags: ['低GI', '软烂', '高蛋白', '易消化'],
    ingredients: [
      { foodId: 286, name: '豆腐(北)', grams: 100 },
      { foodId: 21, name: '白菜', grams: 100 },
      { foodId: 579, name: '鸡蛋', grams: 50 },
      { foodId: 242, name: '稻米', grams: 130 },
    ],
  },
  {
    id: 'dn10', name: '带鱼粥 + 茄子 + 鸡蛋', mealType: 'dinner', texture: 'liquid', tags: ['低GI', '流质', '低钾', '易消化'],
    ingredients: [
      { foodId: 228, name: '带鱼', grams: 60 },
      { foodId: 242, name: '稻米', grams: 80 },
      { foodId: 1110, name: '茄子', grams: 100 },
      { foodId: 579, name: '鸡蛋', grams: 50 },
    ],
  },
];

/**
 * 计算单份食谱的完整营养信息
 */
export function calculateRecipeNutrition(recipe) {
  const ingredients = recipe.ingredients.map(ing => ({
    foodId: ing.foodId,
    grams: ing.grams,
  }));
  const nutrition = calculateNutrition(ingredients);

  const highVitKFoods = recipe.ingredients.filter(ing =>
    ing.name.includes('菠菜') || ing.name.includes('西兰花') || ing.name.includes('圆白菜')
  );
  const highVitK = highVitKFoods.length > 0;

  return {
    energy: nutrition.energy,
    protein: nutrition.protein,
    fat: nutrition.fat,
    carbohydrate: nutrition.carbohydrate,
    fiber: nutrition.fiber,
    potassium: nutrition.potassium,
    sodium: nutrition.sodium,
    calcium: nutrition.calcium,
    magnesium: nutrition.magnesium,
    iron: nutrition.iron,
    zinc: nutrition.zinc,
    phosphorus: nutrition.phosphorus,
    vitamin_a: nutrition.vitamin_a,
    vitamin_b1: nutrition.vitamin_b1,
    vitamin_b2: nutrition.vitamin_b2,
    vitamin_c: nutrition.vitamin_c,
    vitamin_e: nutrition.vitamin_e,
    fluid: Math.round(nutrition.water + (recipe.texture === 'liquid' ? 100 : recipe.texture === 'soft' ? 30 : 0)),
    highVitK,
  };
}

/**
 * 食材替换规则
 */
export const SUBSTITUTIONS = {
  limitPotassium: {
    trigger: '限钾（保钾药物）',
    rules: [
      { from: '香蕉', to: '苹果', reason: '香蕉高钾(358mg/100g)→苹果低钾(107mg)' },
      { from: '菠菜', to: '冬瓜', reason: '菠菜高钾(311mg)→冬瓜低钾(78mg)' },
      { from: '土豆', to: '白菜', reason: '土豆高钾(421mg)→白菜低钾(130mg)' },
      { from: '番茄', to: '圆白菜', reason: '番茄中钾(237mg)→圆白菜低钾(124mg)' },
    ],
  },
  limitFluid: {
    trigger: '限液体（心衰淤血）',
    rules: [
      { from: '面条汤', to: '干拌面', reason: '减少液体摄入' },
      { from: '粥', to: '软饭', reason: '粥含水量高→软饭含水量低' },
    ],
  },
  dysphagia: {
    trigger: '吞咽障碍',
    rules: [
      { from: '炒菜', to: '蒸蛋羹', reason: '硬质食物→软烂食物' },
      { from: '米饭', to: '软烂粥', reason: '米饭偏硬→软烂粥易吞咽' },
    ],
  },
  warfarin: {
    trigger: '华法林用药',
    rules: [
      { from: '绿叶菜增量', to: '保持固定份量', reason: '维K波动影响INR' },
    ],
  },
};

/**
 * 根据患者输入获取活跃的食物替换规则
 */
export function getSubstitutionsForInput(input) {
  const active = [];

  const useACEI_ARB = input.medications.cardiac.includes('acei_arb');
  const useSpiro = input.medications.cardiac.includes('spironolactone');
  const hasNephro = input.diabetes.nephropathy !== 'no';
  if (useACEI_ARB || useSpiro || hasNephro) {
    active.push(SUBSTITUTIONS.limitPotassium);
  }

  const { congestion } = input.heartFailure;
  if (congestion && congestion !== 'none') {
    active.push(SUBSTITUTIONS.limitFluid);
  }

  if (input.stroke.dysphagia >= 2) {
    active.push(SUBSTITUTIONS.dysphagia);
  }

  if (input.medications.anticoagulant.includes('warfarin')) {
    active.push(SUBSTITUTIONS.warfarin);
  }

  return active;
}

/**
 * 获取食谱的食材详情列表（含每种食材的营养）
 */
export function getRecipeIngredientDetails(recipe) {
  return recipe.ingredients.map(ing => ({
    name: ing.name,
    grams: ing.grams,
  }));
}

let _cachedRecipesWithNutrition = null;
export function getRecipesWithNutrition() {
  if (_cachedRecipesWithNutrition) return _cachedRecipesWithNutrition;
  _cachedRecipesWithNutrition = RECIPES.map(recipe => ({
    ...recipe,
    nutrition: calculateRecipeNutrition(recipe),
  }));
  return _cachedRecipesWithNutrition;
}

export function filterRecipesWithNutrition(predicate) {
  return getRecipesWithNutrition().filter(predicate);
}

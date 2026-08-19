/**
 * @file 冲突协调规则库（R1-R7）
 * 每条规则是纯函数：(input) => { boundary, warnings }
 * 按优先级执行：安全层(P0-P1) → 营养层(P2) → 协同层(P3)
 */

import { calcBMI } from './validator.js';

/**
 * R1: 液体摄入冲突裁决
 * 脑卒中建议 1500-1700ml 防血液黏稠；心衰有淤血时限水。
 * 优先级：P0（安全红线）
 */
export function ruleFluid(input) {
  const { nyha, congestion } = input.heartFailure;

  if (congestion === 'severe' || nyha >= 4) {
    return {
      boundary: {
        label: '液体总量',
        value: '1000-1500 ml/d',
        source: '心衰指南2024（重度淤血）',
        conflict: 'high',
        rule: 'R1',
        explanation: '心衰重度淤血/IV级，限水优先于脑卒中饮水建议',
      },
      warnings: [{
        level: 'high',
        rule: 'R1',
        text: '液体冲突：脑卒中建议饮水1500-1700ml防血液黏稠，但心衰重度淤血要求限水1000-1500ml。已按心衰限水执行——容量超负荷可诱发急性心衰。注意：液体总量包含饮水、汤、粥、牛奶、水果中的水分。',
      }],
    };
  }

  if (congestion !== 'none' || nyha >= 3) {
    return {
      boundary: {
        label: '液体总量',
        value: '\u22641500 ml/d',
        source: '心衰指南2024（淤血症状）',
        conflict: 'high',
        rule: 'R1',
        explanation: '心衰有淤血症状，限水优先于脑卒中饮水建议',
      },
      warnings: [{
        level: 'high',
        rule: 'R1',
        text: '液体冲突：脑卒中建议饮水1500-1700ml，但心衰有淤血症状要求限水\u22641500ml。已按心衰限水执行。液体总量含饮水、汤、粥、牛奶、水果水分。',
      }],
    };
  }

  return {
    boundary: {
      label: '液体总量',
      value: '1500-1700 ml/d',
      source: '脑卒中食养指南2026',
      conflict: 'low',
      rule: 'R1',
    },
    warnings: [],
  };
}

/**
 * R2: 钾摄入冲突裁决（分级细化版）
 * 脑卒中鼓励补钾降压；心衰用保钾药物时补钾有致命性高钾血症风险。
 * 分5级：双重保钾 <2000 | 单一保钾 2000-2500 | 显性肾病 2000-2500 | 早期肾病 2500-3000 | 正常 3000-3500
 * 优先级：P0（安全红线）
 */
export function rulePotassium(input) {
  const meds = input.medications.cardiac;
  const hasACEI_ARB = meds.includes('acei_arb');
  const hasARNI = meds.includes('arni');
  const hasSpiro = meds.includes('spironolactone');
  const hasNephro = input.diabetes.nephropathy !== 'no';
  const hasAdvancedNephro = input.diabetes.nephropathy === 'advanced';
  const hasPotassiumSparing = hasACEI_ARB || hasARNI || hasSpiro;
  const dualK = hasPotassiumSparing && (hasACEI_ARB || hasARNI) && hasSpiro;

  const K_FOOD_TIERS = '高钾(>250mg/100g)：香蕉、菠菜、土豆、番茄、橙子、紫菜、蘑菇、黄豆 | 中钾(150-250)：西兰花、生菜、胡萝卜、苹果、鸡肉、鱼肉 | 低钾(<150)：冬瓜、白菜、圆白菜、黄瓜、苹果、米饭、面条';

  if (dualK) {
    const kdrugs = [
      hasACEI_ARB && 'ACEI/ARB',
      hasARNI && 'ARNI',
      hasSpiro && '螺内酯',
    ].filter(Boolean).join(' + ');
    return {
      boundary: {
        label: '钾摄入',
        value: '严格限钾 <2000mg/d',
        source: '药物相互作用（双重保钾）',
        conflict: 'high',
        rule: 'R2',
        potassiumLimit: 2000,
        explanation: `${kdrugs} 双重保钾，高钾食物有致命风险`,
      },
      warnings: [{
        level: 'high',
        rule: 'R2',
        text: `钾冲突（严重）：${kdrugs} 双重保钾，高钾食物有致命性高钾血症风险。脑卒中鼓励补钾的建议已被覆盖。每日钾摄入<2000mg。避免高钾食物（香蕉、橙子、菠菜、土豆、番茄、紫菜、蘑菇），选择低钾替代（冬瓜、白菜、圆白菜、黄瓜、苹果）。建议每周监测血钾。${K_FOOD_TIERS}`,
      }],
    };
  }

  if (hasPotassiumSparing) {
    const kdrug = hasACEI_ARB ? 'ACEI/ARB' : hasARNI ? 'ARNI' : '螺内酯';
    const limit = hasAdvancedNephro ? 2000 : 2500;
    return {
      boundary: {
        label: '钾摄入',
        value: `限钾 ${limit}mg/d`,
        source: `药物相互作用（${kdrug}保钾${hasAdvancedNephro ? '+显性肾病' : ''}）`,
        conflict: 'high',
        rule: 'R2',
        potassiumLimit: limit,
        explanation: `使用${kdrug}保钾药物${hasAdvancedNephro ? '且合并显性肾病' : ''}，需限制钾摄入`,
      },
      warnings: [{
        level: 'high',
        rule: 'R2',
        text: `钾冲突：使用${kdrug}保钾药物${hasAdvancedNephro ? '且合并显性肾病' : ''}，每日钾摄入限${limit}mg。脑卒中鼓励补钾的建议已覆盖。避免高钾食物（香蕉、橙子、菠菜、土豆、番茄），选择中低钾食物替代。建议每2周监测血钾。${K_FOOD_TIERS}`,
      }],
    };
  }

  if (hasAdvancedNephro) {
    return {
      boundary: {
        label: '钾摄入',
        value: '限钾 2000-2500mg/d',
        source: '糖尿病显性肾病',
        conflict: 'mid',
        rule: 'R2',
        potassiumLimit: 2500,
        explanation: '糖尿病显性肾病严重影响钾排泄，需限制钾摄入',
      },
      warnings: [{
        level: 'mid',
        rule: 'R2',
        text: `钾注意事项：糖尿病显性肾病影响钾排泄，每日钾摄入限2000-2500mg。避免大量高钾食物（香蕉、橙子、菠菜、土豆、紫菜），选择中低钾食物。建议每月监测血钾。${K_FOOD_TIERS}`,
      }],
    };
  }

  if (hasNephro) {
    return {
      boundary: {
        label: '钾摄入',
        value: '适度限钾 2500-3000mg/d',
        source: '糖尿病早期肾病',
        conflict: 'mid',
        rule: 'R2',
        potassiumLimit: 3000,
        explanation: '糖尿病早期肾病轻度影响钾排泄，需适度限制',
      },
      warnings: [{
        level: 'mid',
        rule: 'R2',
        text: `钾注意事项：糖尿病早期肾病轻度影响钾排泄，每日钾摄入2500-3000mg。可适量食用中钾食物，避免大量高钾食物。建议每3个月监测血钾。${K_FOOD_TIERS}`,
      }],
    };
  }

  return {
    boundary: {
      label: '钾摄入',
      value: '鼓励富钾 3000-3500mg/d',
      source: '脑卒中食养指南2026',
      conflict: 'low',
      rule: 'R2',
      potassiumLimit: 3500,
    },
    warnings: [],
  };
}

/**
 * R3: 钠/盐摄入冲突裁决
 * 三病均限盐，取最严约束。
 * 优先级：P1（安全）
 */
export function ruleSodium(input) {
  const { nyha } = input.heartFailure;

  if (nyha >= 3) {
    return {
      boundary: {
        label: '钠/盐',
        value: '<2g 钠/d (\u22485g盐)',
        source: '心衰指南2024（NYHA III-IV）',
        conflict: 'mid',
        rule: 'R3',
        explanation: '三病均限盐，取最严约束：心衰III-IV级',
      },
      warnings: [{
        level: 'mid',
        rule: 'R3',
        text: '钠协调：三病均限盐，取最严约束。心衰NYHA III-IV要求<2g钠/d（约5g盐）。避免加工食品、腌制食品、酱油、酱料等隐形盐。',
      }],
    };
  }

  if (nyha >= 2) {
    return {
      boundary: {
        label: '钠/盐',
        value: '<3g 钠/d (\u22487.5g盐)',
        source: '心衰指南2024（NYHA I-II）',
        conflict: 'mid',
        rule: 'R3',
      },
      warnings: [],
    };
  }

  return {
    boundary: {
      label: '钠/盐',
      value: '<5g 盐/d',
      source: '脑卒中/糖尿病食养指南',
      conflict: 'low',
      rule: 'R3',
    },
    warnings: [],
  };
}

/**
 * R4: 能量摄入冲突裁决
 * 糖尿病需控能减重；心衰恶病质需增加营养；消瘦强制切到营养保障模式。
 * 优先级：P2（营养）
 */
export function ruleEnergy(input) {
  const { weight, height, activity, age } = input.vitals;
  const { cachexia } = input.heartFailure;
  const bmi = calcBMI(weight, height);

  const isElderly = age >= 65;
  const isOld = age >= 75;
  const ageFactor = isOld ? 0.85 : isElderly ? 0.90 : 1.0;
  const ageNote = isOld ? '（\u226575岁代谢减缓\u00d70.85）' : isElderly ? '（\u226565岁代谢减缓\u00d70.90）' : '';

  if (cachexia === 'yes') {
    const perKg = Math.round(35 * ageFactor);
    const kcal = Math.round(perKg * weight);
    return {
      boundary: {
        label: '能量',
        value: `${kcal} kcal/d (${perKg} kcal/kg)`,
        source: `心衰恶病质\u2192增加营养${ageNote}`,
        conflict: 'high',
        rule: 'R4',
        explanation: `心衰恶病质，需增加营养防肌肉流失。BMI=${bmi.toFixed(1)}${ageNote}`,
      },
      warnings: [{
        level: 'high',
        rule: 'R4',
        text: `能量冲突：糖尿病通常需控能减重，但心衰恶病质需增加营养防肌肉流失。已按恶病质处理——${perKg}kcal/kg/d${ageNote}，优先保证营养。建议少量多餐，选高营养密度食物。${isElderly ? '老年患者注意肌少症风险，保证足量蛋白质摄入。' : ''}`,
      }],
    };
  }

  if (bmi < 18.5) {
    const perKg = Math.round(30 * ageFactor);
    const kcal = Math.round(perKg * weight);
    return {
      boundary: {
        label: '能量',
        value: `${kcal} kcal/d (${perKg} kcal/kg)`,
        source: `低BMI=${bmi.toFixed(1)}\u2192增加营养${ageNote}`,
        conflict: 'high',
        rule: 'R4',
        explanation: 'BMI 消瘦，强制切到营养保障模式',
      },
      warnings: [{
        level: 'high',
        rule: 'R4',
        text: `能量预警：BMI=${bmi.toFixed(1)}（消瘦），无论糖尿病减重目标如何，强制切到营养保障模式${ageNote}。${isElderly ? '老年消瘦患者肌少症风险极高，建议营养科会诊。' : '建议咨询营养师评估营养不良风险。'}`,
      }],
    };
  }

  if (bmi >= 25) {
    const perKg = Math.round(25 * ageFactor);
    const kcal = Math.round(perKg * weight);
    return {
      boundary: {
        label: '能量',
        value: `${kcal} kcal/d (${perKg} kcal/kg 减重)`,
        source: `糖尿病控能减重（BMI=${bmi.toFixed(1)}）${ageNote}`,
        conflict: 'mid',
        rule: 'R4',
      },
      warnings: [{
        level: 'mid',
        rule: 'R4',
        text: `能量协调：BMI=${bmi.toFixed(1)}（超重），按糖尿病减重目标${perKg}kcal/kg/d执行${ageNote}。${isElderly ? '老年患者减重速度不宜过快，每周0.5kg以内为宜，注意防止肌肉流失。' : '心衰稳定期可安全减重。'}`,
      }],
    };
  }

  const basePerKg = activity === 'bed' ? 22 : activity === 'limited' ? 28 : 32;
  const perKg = Math.round(basePerKg * ageFactor);
  const kcal = Math.round(perKg * weight);
  return {
    boundary: {
      label: '能量',
      value: `${kcal} kcal/d (${perKg} kcal/kg)`,
      source: `脑卒中食养指南2026（按活动量）${ageNote}`,
      conflict: 'low',
      rule: 'R4',
    },
    warnings: isElderly ? [{
      level: 'mid',
      rule: 'R4',
      text: `年龄提示：患者${age}岁${isOld ? '（高龄）' : '（老年）'}，基础代谢率下降，能量需求已按年龄系数调整。注意老年患者肌肉量减少风险，保证充足蛋白质摄入（建议1.2-1.5g/kg/d），鼓励适度抗阻活动。`,
    }] : [],
  };
}

/**
 * R5: 蛋白质摄入冲突裁决
 * 脑卒中需高蛋白修复；糖尿病肾病需限蛋白保护肾脏。
 * 优先级：P2（营养）
 */
export function ruleProtein(input) {
  const { weight, age } = input.vitals;
  const { nephropathy } = input.diabetes;
  const isElderly = age >= 65;

  if (nephropathy === 'advanced') {
    const perKg = isElderly ? 0.8 : 0.7;
    return {
      boundary: {
        label: '蛋白质',
        value: `0.6-0.8 g/kg/d (${Math.round(perKg * weight)}g/d)`,
        source: '糖尿病显性肾病\u2192肾脏保护',
        conflict: 'mid',
        rule: 'R5',
        explanation: '脑卒中需1.0-1.5g/kg，但显性肾病需限蛋白保护肾脏',
      },
      warnings: [{
        level: 'mid',
        rule: 'R5',
        text: `蛋白质冲突：脑卒中需1.0-1.5g/kg修复神经肌肉，但糖尿病显性肾病需限蛋白0.6-0.8g/kg保护肾脏。已按肾病标准执行。优先选优质蛋白（蛋、鱼、瘦肉）。${isElderly ? '老年患者在肾病允许范围内取上限0.8g/kg防肌少症。' : ''}`,
      }],
    };
  }

  if (nephropathy === 'early') {
    const perKg = isElderly ? 1.0 : 0.8;
    return {
      boundary: {
        label: '蛋白质',
        value: `${perKg.toFixed(1)} g/kg/d (${Math.round(perKg * weight)}g/d)`,
        source: `糖尿病早期肾病\u2192适量限制${isElderly ? '（老年取上限防肌少）' : ''}`,
        conflict: 'mid',
        rule: 'R5',
      },
      warnings: isElderly ? [{
        level: 'mid',
        rule: 'R5',
        text: `蛋白质调整：老年患者（${age}岁）早期肾病，蛋白质取上限1.0g/kg/d防肌少症。优先选优质蛋白（蛋、鱼、瘦肉），分餐摄入提高吸收率。`,
      }] : [],
    };
  }

  if (isElderly) {
    const perKgLow = 1.2;
    const perKgHigh = 1.5;
    return {
      boundary: {
        label: '蛋白质',
        value: `${perKgLow}-${perKgHigh} g/kg/d (${Math.round(perKgLow * weight)}-${Math.round(perKgHigh * weight)}g/d)`,
        source: `老年肌少症预防（ESPEN指南\u226565岁）`,
        conflict: 'low',
        rule: 'R5',
      },
      warnings: [{
        level: 'mid',
        rule: 'R5',
        text: `年龄提示：患者${age}岁，蛋白质需求提高至1.2-1.5g/kg/d防肌少症（普通成人1.0-1.2g/kg）。建议每餐含20-30g优质蛋白（蛋、鱼、瘦肉、豆腐），分餐摄入促进肌肉合成。`,
      }],
    };
  }

  return {
    boundary: {
      label: '蛋白质',
      value: `1.0-1.2 g/kg/d (${Math.round(1.1 * weight)}g/d)`,
      source: '三病平衡值',
      conflict: 'low',
      rule: 'R5',
    },
    warnings: [],
  };
}

/**
 * R6: 碳水化合物冲突裁决
 * 三病在碳水维度天然协同，统一取糖尿病标准。
 * 优先级：P3（协同）
 */
export function ruleCarbs() {
  return {
    boundary: {
      label: '碳水化合物',
      value: '低GI，控总量',
      source: '糖尿病食养指南2023（三病协同）',
      conflict: 'low',
      rule: 'R6',
    },
    warnings: [],
  };
}

/**
 * R7: 维生素K/抗凝药物冲突裁决
 * 华法林需保持维K摄入稳定；NOAC（达比加群/利伐沙班）无维K限制。
 * 优先级：P1（安全）
 */
export function ruleVitaminK(input) {
  const anticoag = input.medications.anticoagulant || [];
  const hasWarfarin = anticoag.includes('warfarin');
  const hasNOAC = anticoag.includes('dabigatran') || anticoag.includes('rivaroxaban');

  if (hasWarfarin) {
    return {
      boundary: {
        label: '维生素K',
        value: '保持稳定摄入',
        source: '华法林用药提示',
        conflict: 'mid',
        rule: 'R7',
        explanation: '华法林与维K拮抗，需保持每日摄入量稳定',
      },
      warnings: [{
        level: 'mid',
        rule: 'R7',
        text: '华法林-维生素K注意事项：保持每日绿叶蔬菜摄入量稳定，不突然增减。避免大量食用菠菜、西兰花等维K含量高的食物。INR波动增加出血或血栓风险。',
      }],
    };
  }

  if (hasNOAC) {
    return {
      boundary: {
        label: '维生素K',
        value: '无特殊限制',
        source: 'NOAC（达比加群/利伐沙班）不受维K影响',
        conflict: 'low',
        rule: 'R7',
      },
      warnings: [],
    };
  }

  return {
    boundary: {
      label: '维生素K',
      value: '无特殊限制',
      source: '未使用华法林',
      conflict: 'low',
      rule: 'R7',
    },
    warnings: [],
  };
}

/**
 * R8: 降脂药物饮食冲突裁决
 * 他汀类避免大量西柚汁；他汀+贝特合用增加横纹肌溶解风险。
 * 优先级：P1（安全）
 */
export function ruleLipidMeds(input) {
  const lipidMeds = input.medications.lipid || [];
  const hasStatin = lipidMeds.includes('statin');
  const hasFibrate = lipidMeds.includes('fibrate');

  if (hasStatin && hasFibrate) {
    return {
      boundary: {
        label: '降脂药饮食交互',
        value: '避免大量西柚汁 + 关注肌肉症状',
        source: '他汀+贝特合用（横纹肌溶解风险）',
        conflict: 'high',
        rule: 'R8',
        explanation: '他汀+贝特合用增加横纹肌溶解风险，西柚汁进一步升高他汀血药浓度',
      },
      warnings: [{
        level: 'high',
        rule: 'R8',
        text: '降脂药冲突：他汀+贝特合用增加横纹肌溶解风险。严格避免西柚/西柚汁（抑制CYP3A4升高他汀血药浓度）。如出现肌肉酸痛、褐色尿立即就医。建议分时服用（早贝特晚他汀），监测CK。',
      }],
    };
  }

  if (hasStatin) {
    return {
      boundary: {
        label: '降脂药饮食交互',
        value: '避免大量西柚汁',
        source: '他汀类用药提示',
        conflict: 'mid',
        rule: 'R8',
      },
      warnings: [{
        level: 'mid',
        rule: 'R8',
        text: '他汀类饮食注意：避免大量饮用西柚汁（每日>250ml），西柚抑制CYP3A4酶升高他汀血药浓度，增加肌肉不良反应风险。少量食用无妨。',
      }],
    };
  }

  return {
    boundary: {
      label: '降脂药饮食交互',
      value: '无特殊限制',
      source: '未使用降脂药或无饮食冲突',
      conflict: 'low',
      rule: 'R8',
    },
    warnings: [],
  };
}

/**
 * R9: 地高辛饮食冲突裁决
 * 地高辛需避免高钙饮食、注意低钾会增加毒性。
 * 优先级：P1（安全）
 */
export function ruleDigoxin(input) {
  const meds = input.medications.cardiac || [];
  if (!meds.includes('digoxin')) {
    return {
      boundary: {
        label: '地高辛饮食交互',
        value: '无特殊限制',
        source: '未使用地高辛',
        conflict: 'low',
        rule: 'R9',
      },
      warnings: [],
    };
  }

  return {
    boundary: {
      label: '地高辛饮食交互',
      value: '避免高钙静注、保持钾稳定',
      source: '地高辛用药提示',
      conflict: 'mid',
      rule: 'R9',
      explanation: '低钾会增加地高辛毒性，高钙饮食可能影响药效',
    },
    warnings: [{
      level: 'mid',
      rule: 'R9',
      text: '地高辛饮食注意：低钾血症会增加地高辛心律失常毒性，需保证充足钾摄入（如未使用保钾药物）。避免大量高钙食物同服（钙>800mg/餐），建议错开2小时。避免大量膳食纤维（影响吸收）。定期监测地高辛血药浓度。',
    }],
  };
}

/**
 * 所有规则，按执行顺序排列
 * 安全层(P0-P1) → 营养层(P2) → 协同层(P3)
 */
export const ALL_RULES = [
  ruleFluid,       // R1 P0
  rulePotassium,   // R2 P0
  ruleSodium,      // R3 P1
  ruleVitaminK,    // R7 P1
  ruleLipidMeds,   // R8 P1
  ruleDigoxin,     // R9 P1
  ruleEnergy,      // R4 P2
  ruleProtein,     // R5 P2
  ruleCarbs,       // R6 P3
];

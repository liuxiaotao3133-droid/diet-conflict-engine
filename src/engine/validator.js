/**
 * @file 输入校验器
 * 校验引擎输入数据的完整性和合理性
 */

/**
 * 校验引擎输入
 * @param {any} raw - 原始输入
 * @returns {{ valid: boolean, errors: string[], input: import('./types.js').EngineInput|null }}
 */
export function validateInput(raw) {
  const errors = [];

  if (!raw || typeof raw !== 'object') {
    return { valid: false, errors: ['输入不能为空'], input: null };
  }

  const { stroke, diabetes, heartFailure, medications, vitals } = raw;

  if (!stroke || !stroke.phase) errors.push('缺少脑卒中分期');
  if (stroke && stroke.dysphagia == null) errors.push('缺少吞咽障碍等级');
  if (stroke && (stroke.dysphagia < 0 || stroke.dysphagia > 5))
    errors.push('吞咽障碍等级必须在 0-5 之间');

  if (!diabetes || !diabetes.type) errors.push('缺少糖尿病类型');
  if (diabetes && !['no', 'early', 'advanced'].includes(diabetes.nephropathy))
    errors.push('糖尿病肾病分期不合法');

  if (!heartFailure || !heartFailure.nyha) errors.push('缺少 NYHA 分级');
  if (heartFailure && (heartFailure.nyha < 1 || heartFailure.nyha > 4))
    errors.push('NYHA 分级必须在 1-4 之间');
  if (heartFailure && !['none', 'mild', 'moderate', 'severe'].includes(heartFailure.congestion))
    errors.push('淤血症状程度不合法');

  if (!medications) errors.push('缺少用药方案');
  if (medications && !Array.isArray(medications.cardiac))
    errors.push('心衰药物必须为数组');

  if (!vitals) errors.push('缺少体征数据');
  if (vitals) {
    if (!vitals.weight || vitals.weight < 30 || vitals.weight > 150)
      errors.push('体重必须在 30-150 kg 之间');
    if (!vitals.height || vitals.height < 120 || vitals.height > 200)
      errors.push('身高必须在 120-200 cm 之间');
    if (!vitals.age || vitals.age < 18 || vitals.age > 120)
      errors.push('年龄必须在 18-120 岁之间');
    if (!['bed', 'limited', 'moderate'].includes(vitals.activity))
      errors.push('活动能力不合法');
  }

  if (errors.length > 0) {
    return { valid: false, errors, input: null };
  }

  return { valid: true, errors: [], input: raw };
}

/**
 * 检查是否应拦截食谱生成（吞咽障碍≥3级）
 * @param {import('./types.js').EngineInput} input
 * @returns {boolean}
 */
export function shouldBlockRecipeGeneration(input) {
  return input.stroke.dysphagia >= 3;
}

/**
 * 计算 BMI
 * @param {number} weight kg
 * @param {number} height cm
 * @returns {number}
 */
export function calcBMI(weight, height) {
  if (!weight || !height) return 0;
  return weight / Math.pow(height / 100, 2);
}

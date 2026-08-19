/**
 * @file 冲突协调引擎编排器
 * 按优先级执行9类规则，合成安全饮食边界和冲突预警
 */

import { ALL_RULES } from './rules.js';
import { validateInput, shouldBlockRecipeGeneration } from './validator.js';

/**
 * 运行冲突协调引擎
 * @param {import('./types.js').EngineInput} rawInput
 * @returns {import('./types.js').EngineResult}
 */
export function runEngine(rawInput) {
  const { valid, errors, input } = validateInput(rawInput);
  if (!valid) {
    throw new Error(`输入校验失败: ${errors.join('; ')}`);
  }

  const boundaries = [];
  const warnings = [];
  let conflictCount = 0;

  for (const ruleFn of ALL_RULES) {
    const result = ruleFn(input);
    boundaries.push(result.boundary);
    if (result.warnings.length > 0) {
      warnings.push(...result.warnings);
      for (const w of result.warnings) {
        if (w.level === 'high' || w.level === 'mid') {
          conflictCount++;
        }
      }
    }
  }

  const recipeBlocked = shouldBlockRecipeGeneration(input);
  const summary = recipeBlocked
    ? `检测到${conflictCount}项饮食冲突已协调。注意：吞咽障碍等级≥3，食谱生成功能已暂停，建议就医评估。`
    : `检测到${conflictCount}项饮食冲突已协调，已生成安全饮食边界。`;

  return {
    boundaries,
    warnings,
    conflictCount,
    summary,
    recipeBlocked,
  };
}

/**
 * 获取引擎支持的规则列表（供前端展示）
 */
export function getRuleInfo() {
  return [
    { id: 'R1', name: '液体摄入', priority: 'P0', layer: '安全', desc: '心衰限水优先于脑卒中饮水建议' },
    { id: 'R2', name: '钾摄入', priority: 'P0', layer: '安全', desc: '保钾药物覆盖脑卒中补钾建议' },
    { id: 'R3', name: '钠/盐', priority: 'P1', layer: '安全', desc: '取三病最严约束' },
    { id: 'R7', name: '维生素K', priority: 'P1', layer: '安全', desc: '华法林用药触发维K稳定，NOAC无限制' },
    { id: 'R8', name: '降脂药饮食交互', priority: 'P1', layer: '安全', desc: '他汀避免西柚汁，他汀+贝特合用高危' },
    { id: 'R9', name: '地高辛饮食交互', priority: 'P1', layer: '安全', desc: '地高辛需保持钾稳定，避免高钙同服' },
    { id: 'R4', name: '能量', priority: 'P2', layer: '营养', desc: '恶病质/消瘦覆盖糖尿病减重，年龄调整' },
    { id: 'R5', name: '蛋白质', priority: 'P2', layer: '营养', desc: '糖尿病肾病覆盖脑卒中高蛋白，老年加量' },
    { id: 'R6', name: '碳水化合物', priority: 'P3', layer: '协同', desc: '三病天然协同，取糖尿病标准' },
  ];
}

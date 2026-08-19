/**
 * @file 引擎单元测试
 * 验证7类冲突规则和引擎编排器的核心逻辑
 * 运行: node tests/engine.test.js
 */

import { runEngine } from '../src/engine/engine.js';
import { generateWeeklyPlan } from '../src/engine/generator.js';
import { validateInput, shouldBlockRecipeGeneration, calcBMI } from '../src/engine/validator.js';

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

function assertEqual(actual, expected, name) {
  assert(actual === expected, `${name} (expected: ${expected}, got: ${actual})`);
}

// ===== 测试输入 =====
const baseInput = {
  stroke: { phase: 'recovery', dysphagia: 0 },
  diabetes: { type: 2, nephropathy: 'no' },
  heartFailure: { nyha: 2, congestion: 'none', cachexia: 'no' },
  medications: {
    cardiac: ['acei_arb'],
    anticoagulant: ['aspirin'],
    diabetes: ['metformin'],
    lipid: ['statin'],
  },
  vitals: { age: 55, weight: 65, height: 165, activity: 'moderate' },
};

console.log('\n=== 冲突协调引擎测试 ===\n');

// ===== T1: 基础功能 =====
console.log('T1: 基础功能');
const result1 = runEngine(baseInput);
assert(result1.boundaries.length === 9, '应输出9条边界（含R8降脂药+R9地高辛）');
assert(result1.warnings.length >= 0, '预警列表非null');
assert(typeof result1.conflictCount === 'number', 'conflictCount为数字');
assert(result1.summary.length > 0, 'summary非空');

// ===== T2: R1 液体冲突 =====
console.log('\nT2: R1 液体冲突');
const input2 = { ...baseInput, heartFailure: { nyha: 3, congestion: 'moderate', cachexia: 'no' } };
const result2 = runEngine(input2);
const fluid2 = result2.boundaries.find(b => b.rule === 'R1');
assert(fluid2.conflict === 'high', '心衰淤血→液体高冲突');
assert(fluid2.value.includes('1500'), '心衰淤血→限水≤1500ml');

const input2b = { ...baseInput, heartFailure: { nyha: 4, congestion: 'severe', cachexia: 'no' } };
const result2b = runEngine(input2b);
const fluid2b = result2b.boundaries.find(b => b.rule === 'R1');
assert(fluid2b.value.includes('1000'), '重度淤血→限水1000-1500ml');

const input2c = { ...baseInput, heartFailure: { nyha: 1, congestion: 'none', cachexia: 'no' } };
const result2c = runEngine(input2c);
const fluid2c = result2c.boundaries.find(b => b.rule === 'R1');
assert(fluid2c.conflict === 'low', '无心衰淤血→液体无冲突');
assert(fluid2c.value.includes('1500-1700'), '无心衰淤血→脑卒中标准1500-1700ml');

// ===== T3: R2 钾冲突 =====
console.log('\nT3: R2 钾冲突');
// 单一保钾药物
const input3a = { ...baseInput, medications: { ...baseInput.medications, cardiac: ['acei_arb'] } };
const result3a = runEngine(input3a);
const k3a = result3a.boundaries.find(b => b.rule === 'R2');
assert(k3a.conflict === 'high', 'ACEI/ARB→钾高冲突');
assert(k3a.value.includes('限制'), 'ACEI/ARB→限制高钾');

// 双重保钾
const input3b = { ...baseInput, medications: { ...baseInput.medications, cardiac: ['acei_arb', 'spironolactone'] } };
const result3b = runEngine(input3b);
const k3b = result3b.boundaries.find(b => b.rule === 'R2');
assert(k3b.value.includes('严格'), '双重保钾→严格限钾');
assert(k3b.value.includes('2000'), '双重保钾→<2000mg/d');

// 无保钾药物、无肾病
const input3c = { ...baseInput, medications: { ...baseInput.medications, cardiac: [] } };
const result3c = runEngine(input3c);
const k3c = result3c.boundaries.find(b => b.rule === 'R2');
assert(k3c.conflict === 'low', '无保钾药物→钾无冲突');
assert(k3c.value.includes('鼓励'), '无保钾药物→鼓励补钾');

// ===== T4: R3 钠冲突 =====
console.log('\nT4: R3 钠冲突');
const input4a = { ...baseInput, heartFailure: { nyha: 3, congestion: 'moderate', cachexia: 'no' } };
const result4a = runEngine(input4a);
const na4a = result4a.boundaries.find(b => b.rule === 'R3');
assert(na4a.value.includes('2g'), 'NYHA III→<2g钠');

const input4b = { ...baseInput, heartFailure: { nyha: 2, congestion: 'none', cachexia: 'no' } };
const result4b = runEngine(input4b);
const na4b = result4b.boundaries.find(b => b.rule === 'R3');
assert(na4b.value.includes('3g'), 'NYHA II→<3g钠');

const input4c = { ...baseInput, heartFailure: { nyha: 1, congestion: 'none', cachexia: 'no' } };
const result4c = runEngine(input4c);
const na4c = result4c.boundaries.find(b => b.rule === 'R3');
assert(na4c.value.includes('5g'), 'NYHA I→<5g盐');

// ===== T5: R4 能量冲突 =====
console.log('\nT5: R4 能量冲突');
// 恶病质
const input5a = { ...baseInput, heartFailure: { nyha: 3, congestion: 'moderate', cachexia: 'yes' } };
const result5a = runEngine(input5a);
const en5a = result5a.boundaries.find(b => b.rule === 'R4');
assert(en5a.conflict === 'high', '恶病质→能量高冲突');
assert(en5a.value.includes('35'), '恶病质→35kcal/kg');

// 消瘦
const input5b = { ...baseInput, vitals: { age: 55, weight: 45, height: 170, activity: 'moderate' } };
const result5b = runEngine(input5b);
const en5b = result5b.boundaries.find(b => b.rule === 'R4');
const bmi5b = calcBMI(45, 170);
assert(bmi5b < 18.5, 'BMI<18.5消瘦');
assert(en5b.conflict === 'high', '消瘦→能量高冲突');
assert(en5b.value.includes('30'), '消瘦→30kcal/kg');

// 超重
const input5c = { ...baseInput, vitals: { age: 55, weight: 85, height: 165, activity: 'moderate' } };
const result5c = runEngine(input5c);
const en5c = result5c.boundaries.find(b => b.rule === 'R4');
assert(en5c.value.includes('25'), '超重→25kcal/kg减重');
assert(en5c.conflict === 'mid', '超重→中冲突');

// ===== T6: R5 蛋白质冲突 =====
console.log('\nT6: R5 蛋白质冲突');
const input6a = { ...baseInput, diabetes: { type: 2, nephropathy: 'advanced' } };
const result6a = runEngine(input6a);
const pro6a = result6a.boundaries.find(b => b.rule === 'R5');
assert(pro6a.value.includes('0.6'), '显性肾病→0.6-0.8g/kg');
assert(pro6a.conflict === 'mid', '显性肾病→中冲突');

const input6b = { ...baseInput, diabetes: { type: 2, nephropathy: 'no' } };
const result6b = runEngine(input6b);
const pro6b = result6b.boundaries.find(b => b.rule === 'R5');
assert(pro6b.value.includes('1.0'), '无肾病→1.0-1.2g/kg');
assert(pro6b.conflict === 'low', '无肾病→无冲突');

// ===== T7: R7 华法林 =====
console.log('\nT7: R7 华法林');
const input7a = { ...baseInput, medications: { ...baseInput.medications, anticoagulant: ['warfarin'] } };
const result7a = runEngine(input7a);
const vk7a = result7a.boundaries.find(b => b.rule === 'R7');
assert(vk7a.value.includes('稳定'), '华法林→维K保持稳定');
assert(vk7a.conflict === 'mid', '华法林→中冲突');

const input7b = { ...baseInput, medications: { ...baseInput.medications, anticoagulant: ['aspirin'] } };
const result7b = runEngine(input7b);
const vk7b = result7b.boundaries.find(b => b.rule === 'R7');
assert(vk7b.value.includes('无特殊'), '无华法林→维K无限制');

// ===== T8: 吞咽障碍拦截 =====
console.log('\nT8: 吞咽障碍拦截');
const input8 = { ...baseInput, stroke: { phase: 'recovery', dysphagia: 3 } };
assert(shouldBlockRecipeGeneration(input8), '吞咽≥3级→拦截食谱');
assert(result1.recipeBlocked === false, '吞咽0级→不拦截');

const input8b = { ...baseInput, stroke: { phase: 'recovery', dysphagia: 3 } };
const result8b = runEngine(input8b);
assert(result8b.recipeBlocked === true, '吞咽3级→引擎返回recipeBlocked');

// ===== T9: 食谱生成 =====
console.log('\nT9: 食谱生成');
const plan9 = generateWeeklyPlan(baseInput, result1);
assert(plan9.blocked === false, '正常输入→不拦截');
assert(plan9.days.length === 7, '生成7天食谱');
assert(plan9.weeklySummary.avgEnergy > 0, '日均能量>0');
assert(plan9.weeklySummary.recipePoolSize > 0, '食谱池>0');

// 吞咽障碍拦截
const plan9b = generateWeeklyPlan(input8b, result8b);
assert(plan9b.blocked === true, '吞咽≥3级→食谱blocked');
assert(plan9b.reason.length > 0, 'blocked→有原因说明');

// ===== T10: 冲突计数 =====
console.log('\nT10: 冲突计数');
// 高冲突场景：心衰III级+淤血+ACEI/ARB+恶病质+肾病
const input10 = {
  stroke: { phase: 'recovery', dysphagia: 0 },
  diabetes: { type: 2, nephropathy: 'advanced' },
  heartFailure: { nyha: 3, congestion: 'moderate', cachexia: 'yes' },
  medications: {
    cardiac: ['acei_arb', 'spironolactone'],
    anticoagulant: ['warfarin'],
    diabetes: ['metformin'],
  },
  vitals: { age: 55, weight: 65, height: 165, activity: 'bed' },
};
const result10 = runEngine(input10);
assert(result10.conflictCount >= 5, `复杂场景冲突数≥5 (got: ${result10.conflictCount})`);
assert(result10.warnings.length >= 5, `复杂场景预警数≥5 (got: ${result10.warnings.length})`);

// 无冲突场景
const input10b = {
  stroke: { phase: 'recovery', dysphagia: 0 },
  diabetes: { type: 2, nephropathy: 'no' },
  heartFailure: { nyha: 1, congestion: 'none', cachexia: 'no' },
  medications: {
    cardiac: [],
    anticoagulant: [],
    diabetes: ['metformin'],
  },
  vitals: { age: 55, weight: 65, height: 165, activity: 'moderate' },
};
const result10b = runEngine(input10b);
assert(result10b.conflictCount === 0, `简单场景冲突数=0 (got: ${result10b.conflictCount})`);

// ===== T11: 输入校验 =====
console.log('\nT11: 输入校验');
const { valid: v11a, errors: e11a } = validateInput(null);
assert(!v11a, '空输入→校验失败');

const { valid: v11b } = validateInput(baseInput);
assert(v11b, '完整输入→校验通过');

const badInput = { ...baseInput, vitals: { age: 55, weight: 10, height: 165, activity: 'moderate' } };
const { valid: v11c, errors: e11c } = validateInput(badInput);
assert(!v11c, '体重越界→校验失败');

// 年龄越界
const badAgeInput = { ...baseInput, vitals: { age: 15, weight: 65, height: 165, activity: 'moderate' } };
const { valid: v11d } = validateInput(badAgeInput);
assert(!v11d, '年龄越界(<18)→校验失败');

// 缺少 lipid 字段时应正常工作（兼容旧输入）
const noLipidInput = { ...baseInput, medications: { cardiac: ['acei_arb'], anticoagulant: ['aspirin'], diabetes: ['metformin'] } };
const { valid: v11e } = validateInput(noLipidInput);
assert(v11e, '缺少lipid字段→校验仍通过（兼容）');
const result11e = runEngine(noLipidInput);
assert(result11e.boundaries.length === 9, '无lipid字段→仍输出9条边界');

// ===== T11b: R8 降脂药饮食冲突 =====
console.log('\nT11b: R8 降脂药饮食冲突');
// 他汀+贝特合用→高冲突
const inputLipid1 = { ...baseInput, medications: { ...baseInput.medications, lipid: ['statin', 'fibrate'] } };
const resultLipid1 = runEngine(inputLipid1);
const r8a = resultLipid1.boundaries.find(b => b.rule === 'R8');
assert(r8a.conflict === 'high', '他汀+贝特合用→高冲突');
assert(r8a.value.includes('西柚'), '他汀+贝特→避免西柚汁');
assert(resultLipid1.warnings.some(w => w.rule === 'R8' && w.level === 'high'), '他汀+贝特→高冲突预警');

// 单用他汀→中冲突
const inputLipid2 = { ...baseInput, medications: { ...baseInput.medications, lipid: ['statin'] } };
const resultLipid2 = runEngine(inputLipid2);
const r8b = resultLipid2.boundaries.find(b => b.rule === 'R8');
assert(r8b.conflict === 'mid', '单用他汀→中冲突');
assert(r8b.value.includes('西柚'), '他汀→避免西柚汁');

// 无降脂药→无冲突
const inputLipid3 = { ...baseInput, medications: { ...baseInput.medications, lipid: [] } };
const resultLipid3 = runEngine(inputLipid3);
const r8c = resultLipid3.boundaries.find(b => b.rule === 'R8');
assert(r8c.conflict === 'low', '无降脂药→无冲突');

// ===== T11c: R9 地高辛饮食冲突 =====
console.log('\nT11c: R9 地高辛饮食冲突');
// 使用地高辛→中冲突
const inputDigi1 = { ...baseInput, medications: { ...baseInput.medications, cardiac: ['acei_arb', 'digoxin'] } };
const resultDigi1 = runEngine(inputDigi1);
const r9a = resultDigi1.boundaries.find(b => b.rule === 'R9');
assert(r9a.conflict === 'mid', '地高辛→中冲突');
assert(r9a.value.includes('钙'), '地高辛→避免高钙');

// 无地高辛→无冲突
const r9b = result1.boundaries.find(b => b.rule === 'R9');
assert(r9b.conflict === 'low', '无地高辛→无冲突');

// ===== T11d: ARNI 保钾 =====
console.log('\nT11d: ARNI 保钾冲突');
const inputARNI = { ...baseInput, medications: { ...baseInput.medications, cardiac: ['arni'] } };
const resultARNI = runEngine(inputARNI);
const kARNI = resultARNI.boundaries.find(b => b.rule === 'R2');
assert(kARNI.conflict === 'high', 'ARNI→钾高冲突');
assert(kARNI.source.includes('ARNI'), 'ARNI→source含ARNI');

// ARNI + 螺内酯→双重保钾
const inputARNI2 = { ...baseInput, medications: { ...baseInput.medications, cardiac: ['arni', 'spironolactone'] } };
const resultARNI2 = runEngine(inputARNI2);
const kARNI2 = resultARNI2.boundaries.find(b => b.rule === 'R2');
assert(kARNI2.value.includes('2000'), 'ARNI+螺内酯→严格限钾<2000mg');

// ===== T11e: NOAC 无维K限制 =====
console.log('\nT11e: NOAC 无维K限制');
const inputNOAC = { ...baseInput, medications: { ...baseInput.medications, anticoagulant: ['rivaroxaban'] } };
const resultNOAC = runEngine(inputNOAC);
const vkNOAC = resultNOAC.boundaries.find(b => b.rule === 'R7');
assert(vkNOAC.conflict === 'low', '利伐沙班→维K无冲突');
assert(vkNOAC.source.includes('NOAC'), 'NOAC→source含NOAC');

// ===== T12: 年龄影响能量需求 =====
console.log('\nT12: 年龄影响能量需求');
// 65岁老年：能量系数×0.90
const input12a = { ...baseInput, vitals: { age: 68, weight: 65, height: 165, activity: 'moderate' } };
const result12a = runEngine(input12a);
const en12a = result12a.boundaries.find(b => b.rule === 'R4');
const kcal12a = parseInt(en12a.value);
const expected12a = Math.round(Math.round(32 * 0.90) * 65); // round perKg first
assert(kcal12a === expected12a, `65岁能量系数×0.90 (expected: ${expected12a}, got: ${kcal12a})`);
assert(en12a.source.includes('65'), '65岁→source含年龄标注');

// 75岁高龄：能量系数×0.85
const input12b = { ...baseInput, vitals: { age: 78, weight: 65, height: 165, activity: 'moderate' } };
const result12b = runEngine(input12b);
const en12b = result12b.boundaries.find(b => b.rule === 'R4');
const kcal12b = parseInt(en12b.value);
const expected12b = Math.round(Math.round(32 * 0.85) * 65);
assert(kcal12b === expected12b, `75岁能量系数×0.85 (expected: ${expected12b}, got: ${kcal12b})`);

// 55岁中年：能量无调整
const input12c = { ...baseInput, vitals: { age: 55, weight: 65, height: 165, activity: 'moderate' } };
const result12c = runEngine(input12c);
const en12c = result12c.boundaries.find(b => b.rule === 'R4');
const kcal12c = parseInt(en12c.value);
assert(kcal12c === 32 * 65, '55岁→能量无调整 (32×65=2080)');

// 老年人有年龄预警
const ageWarnings = result12a.warnings.filter(w => w.rule === 'R4');
assert(ageWarnings.length > 0, '65岁→有R4年龄预警');

// ===== T13: 年龄影响蛋白质需求 =====
console.log('\nT13: 年龄影响蛋白质需求');
// 65岁无肾病：蛋白质1.2-1.5g/kg
const pro12a = result12a.boundaries.find(b => b.rule === 'R5');
assert(pro12a.value.includes('1.2'), '65岁无肾病→1.2-1.5g/kg');
assert(pro12a.value.includes('1.5'), '65岁无肾病→上限1.5g/kg');
assert(pro12a.source.includes('ESPEN'), '65岁→ESPEN指南来源');

// 55岁无肾病：蛋白质1.0-1.2g/kg
const pro12c = result12c.boundaries.find(b => b.rule === 'R5');
assert(pro12c.value.includes('1.0'), '55岁无肾病→1.0-1.2g/kg');
assert(!pro12c.value.includes('1.5'), '55岁→不出现1.5g/kg');

// 65岁早期肾病：蛋白质1.0g/kg（取上限）
const input13a = { ...baseInput, diabetes: { type: 2, nephropathy: 'early' }, vitals: { age: 70, weight: 65, height: 165, activity: 'moderate' } };
const result13a = runEngine(input13a);
const pro13a = result13a.boundaries.find(b => b.rule === 'R5');
assert(pro13a.value.includes('1.0'), '70岁早期肾病→1.0g/kg');

// 55岁早期肾病：蛋白质0.8g/kg
const input13b = { ...baseInput, diabetes: { type: 2, nephropathy: 'early' }, vitals: { age: 50, weight: 65, height: 165, activity: 'moderate' } };
const result13b = runEngine(input13b);
const pro13b = result13b.boundaries.find(b => b.rule === 'R5');
assert(pro13b.value.includes('0.8'), '50岁早期肾病→0.8g/kg');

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

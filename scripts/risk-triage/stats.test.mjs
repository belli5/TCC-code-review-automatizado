import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clopperPearson, cohenKappa, confusionMatrix, thresholdTable } from './stats.mjs';

const close = (actual, expected, tolerance = 0.001) =>
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`);

test('matriz de confusão com revisão humana como classe positiva', () => {
  const matrix = confusionMatrix([
    { highRisk: true, sentToHuman: true },
    { highRisk: true, sentToHuman: false },
    { highRisk: false, sentToHuman: true },
    { highRisk: false, sentToHuman: false },
    { highRisk: false, sentToHuman: false },
  ]);
  assert.deepEqual(matrix, { tp: 1, fn: 1, fp: 1, tn: 2 });
});

test('kappa vale 1 com concordância total e 0 no acaso', () => {
  assert.equal(cohenKappa({ tp: 4, fn: 0, fp: 0, tn: 5 }), 1);
  assert.equal(cohenKappa({ tp: 1, fn: 1, fp: 1, tn: 1 }), 0);
  close(cohenKappa({ tp: 20, fn: 5, fp: 10, tn: 15 }), 0.4);
});

test('Clopper-Pearson bate com os valores tabelados', () => {
  close(clopperPearson(4, 4)[0], 0.3976);
  close(clopperPearson(5, 5)[0], 0.4782);
  assert.equal(clopperPearson(5, 5)[1], 1);
  const [low, high] = clopperPearson(3, 10);
  close(low, 0.0667);
  close(high, 0.6525);
  close(clopperPearson(0, 4)[1], 0.6024);
});

test('tabela do limiar aponta quem seria liberado ou retido por engano', () => {
  const items = [
    { pr: 4, highRisk: true, probability: 0.6 },
    { pr: 5, highRisk: false, probability: 0.88 },
    { pr: 10, highRisk: true, probability: 0.77 },
  ];
  const [at75, at90] = thresholdTable(items, [0.75, 0.9]);
  assert.deepEqual(at75, { threshold: 0.75, released: 2, falseNegatives: [10], falsePositives: [] });
  assert.deepEqual(at90, { threshold: 0.9, released: 0, falseNegatives: [], falsePositives: [5] });
});

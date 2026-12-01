import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  REQUIRED_GATES,
  buildQuestions,
  buildState,
  decide,
  evaluateGates,
  matchFixedRules,
  splitHunks,
} from './policy.mjs';

const file = (filename, patch, extra = {}) => ({ filename, patch, status: 'modified', additions: 1, deletions: 1, ...extra });

test('regra fixa pega schema, migração e SQL, e não pega o resto da API', () => {
  assert.deepEqual(matchFixedRules(['apps/api/src/orders/orders.service.ts', 'apps/web/app/page.tsx']), []);
  for (const path of ['apps/api/prisma/schema.prisma', 'apps/api/prisma/migrations/2026_add/migration.sql', 'db/seed.sql']) {
    assert.equal(matchFixedRules([path])[0].id, 'banco_de_dados', path);
  }
});

test('regra fixa pega mudança no pipeline e na própria triagem', () => {
  const rules = matchFixedRules(['.github/workflows/trivy.yml', 'scripts/risk-triage/policy.mjs', 'README.md']);
  assert.deepEqual(rules.map((rule) => rule.id), ['pipeline']);
  assert.deepEqual(rules[0].paths, ['.github/workflows/trivy.yml', 'scripts/risk-triage/policy.mjs']);
});

test('splitHunks numera os trechos de todos os arquivos e ignora lockfile', () => {
  const hunks = splitHunks([
    file('a.ts', '@@ -1,2 +1,2 @@\n-a\n+b\n@@ -10,1 +10,2 @@\n+c'),
    file('package-lock.json', '@@ -1 +1 @@\n-x\n+y'),
    file('b.ts', '@@ -3 +3 @@\n-d\n+e'),
    file('img.png', undefined),
  ]);
  assert.deepEqual(hunks.map((h) => [h.id, h.file, h.header]), [
    ['h1', 'a.ts', '@@ -1,2 +1,2 @@'],
    ['h2', 'a.ts', '@@ -10,1 +10,2 @@'],
    ['h3', 'b.ts', '@@ -3 +3 @@'],
  ]);
  assert.equal(hunks[0].text, '-a\n+b');
});

test('estado leva política, arquivos, gates e diff, mas não título nem descrição', () => {
  const files = [file('a.ts', '@@ -1 +1 @@\n-a\n+b'), file('package-lock.json', '@@ -1 +1 @@\n-x\n+y')];
  const state = buildState({ files, gates: [{ name: 'Unit Tests', conclusion: 'success' }], hunks: splitHunks(files) });
  assert.deepEqual(Object.keys(state), ['politica_de_risco', 'arquivos_alterados', 'resultado_dos_gates', 'diff']);
  assert.match(state.politica_de_risco, /autenticação, carrinho, pagamento e fluxo de compras/);
  assert.match(state.diff, /\[h1\] @@ -1 \+1 @@\n-a\n\+b/);
  assert.match(state.diff, /package-lock\.json.*\n\(conteúdo omitido/);
  assert.deepEqual(state.resultado_dos_gates, ['Unit Tests: success']);
});

test('são sete perguntas: cinco de probabilidade e duas de escolha', () => {
  const questions = buildQuestions(splitHunks([file('a.ts', '@@ -1 +1 @@\n-a\n+b')]));
  const types = Object.values(questions).map((q) => q.type);
  assert.equal(types.length, 7);
  assert.equal(types.filter((t) => t === 'noul').length, 5);
  assert.equal(types.filter((t) => t === 'choice').length, 2);
  assert.deepEqual(Object.keys(questions.trecho_que_mais_justifica_revisao.criteria), ['h1']);
});

test('pergunta do trecho fica de fora quando não há diff textual', () => {
  assert.equal(buildQuestions([]).trecho_que_mais_justifica_revisao, undefined);
});

test('pergunta do trecho respeita o limite de 255 opções, mantendo os maiores trechos', () => {
  const patch = Array.from({ length: 300 }, (_, i) => `@@ -${i} +${i} @@\n${'+x\n'.repeat(i % 7)}`).join('\n');
  const options = Object.keys(buildQuestions(splitHunks([file('a.ts', patch)])).trecho_que_mais_justifica_revisao.criteria);
  assert.equal(options.length, 255);
});

test('libera só a partir do limiar de 85%', () => {
  assert.deepEqual(decide({ seguro_sem_revisao: { noul: 0.85 } }), { released: true, probability: 0.85 });
  assert.equal(decide({ seguro_sem_revisao: { noul: 0.849 } }).released, false);
  assert.throws(() => decide({}));
  assert.throws(() => decide({ seguro_sem_revisao: { noul: 1.2 } }));
});

test('gates: usa a execução mais recente de cada check e trata pulado como falha', () => {
  const runs = REQUIRED_GATES.map((name, i) => ({ id: i + 10, name, status: 'completed', conclusion: 'success' }));
  runs.push({ id: 1, name: 'Unit Tests', status: 'completed', conclusion: 'failure' });
  runs.push({ id: 99, name: 'Trivy (gate)', status: 'completed', conclusion: 'skipped' });
  runs.push({ id: 100, name: 'CodeRabbit', status: 'completed', conclusion: 'failure' });
  const result = evaluateGates(runs);
  assert.deepEqual(result.pending, []);
  assert.deepEqual(result.failed.map((g) => g.name), ['Trivy (gate)']);
});

test('gates: check ausente ou em andamento mantém a triagem esperando', () => {
  const result = evaluateGates([{ id: 1, name: 'Unit Tests', status: 'in_progress', conclusion: null }]);
  assert.equal(result.pending.length, REQUIRED_GATES.length);
  assert.equal(result.failed.length, 0);
});

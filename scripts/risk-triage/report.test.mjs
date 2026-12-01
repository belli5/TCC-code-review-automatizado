import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COMMENT_MARKER, parseLog, renderComment, statusFor } from './report.mjs';

const answers = (safe) => ({
  seguro_sem_revisao: { type: 'noul', noul: safe },
  altera_area_critica: { type: 'noul', noul: 0.97 },
  area_principal: { type: 'choice', choice: 'pagamento', confidence: 0.9, probabilities: { pagamento: 0.9 } },
  altera_regra_de_negocio_fora_das_areas_criticas: { type: 'noul', noul: 0.1 },
  mudanca_coberta_por_testes: { type: 'noul', noul: 0.4 },
  remove_ou_enfraquece_validacao: { type: 'noul', noul: 0.05 },
});

const jevRecord = (safe, decisao) => ({
  pr: 7,
  head_sha: 'abcdef1234567',
  decisao,
  motivo: 'jev',
  limiar: 0.85,
  rotulo_revisao: 'revisado-por-humano',
  modelo: 'jev-1.14.0',
  probabilidade_seguro: safe,
  respostas: answers(safe),
  tokens_entrada: 4321,
  custo_estimado_usd: 0.000181,
  latencia_ms: 240,
});

test('PR liberado: status verde com a probabilidade e o limiar, sem aviso', () => {
  const record = jevRecord(0.95, 'liberado');
  assert.deepEqual(statusFor(record), { state: 'success', description: 'Liberado: 95% de ser seguro (limiar 85%)' });
  assert.doesNotMatch(renderComment(record), /Confiança baixa/);
});

test('PR arriscado: status pendente, aviso de confiança baixa e trecho do diff', () => {
  const record = jevRecord(0.6, 'revisao_humana');
  assert.deepEqual(statusFor(record), { state: 'pending', description: 'Confiança baixa (60% < 85%): precisa de revisão humana' });
  const body = renderComment(record, { file: 'apps/api/src/payments/x.ts', header: '@@ -1 +1 @@', text: '-a\n+b' });
  assert.ok(body.startsWith(COMMENT_MARKER));
  assert.match(body, /revisão humana necessária/);
  assert.match(body, /> \[!WARNING\]\n> \*\*Confiança baixa\.\*\* O Jev estimou só \*\*60%\*\*.*limiar de 85%\. Um humano precisa revisar/);
  assert.match(body, /\*\*60%\*\* \(limiar 85%\)/);
  assert.match(body, /pagamento \(90%\)/);
  assert.match(body, /````diff\n-a\n\+b\n````/);
  assert.match(body, /`revisado-por-humano`/);
});

test('regra fixa e falha do Jev ficam pendentes, gate quebrado falha', () => {
  const fixed = { decisao: 'revisao_humana', motivo: 'regra_fixa', regras_fixas: [{ description: 'altera o banco de dados (schema ou migração)', paths: ['apps/api/prisma/schema.prisma'] }] };
  assert.equal(statusFor(fixed).state, 'pending');
  assert.match(renderComment({ ...fixed, rotulo_revisao: 'r' }), /O Jev não foi consultado/);

  const failure = { decisao: 'revisao_humana', motivo: 'falha_jev', motivo_detalhe: 'O Jev não respondeu de forma válida (HTTP 529)' };
  assert.deepEqual(statusFor(failure), { state: 'pending', description: 'Revisão humana: O Jev não respondeu de forma válida (HTTP 529)' });

  assert.equal(statusFor({ motivo: 'gates_falharam', gates_com_falha: ['Trivy (gate)'] }).state, 'failure');
});

test('o registro da decisão volta inteiro a partir do comentário', () => {
  const record = jevRecord(0.88, 'liberado');
  assert.deepEqual(parseLog(renderComment(record)), record);
  assert.equal(parseLog('comentário qualquer'), null);
});

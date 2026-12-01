import assert from 'node:assert/strict';
import { test } from 'node:test';
import { askJev } from './jev.mjs';

const questions = {
  seguro_sem_revisao: { type: 'noul', instructions: 'x' },
  area_principal: { type: 'choice', instructions: 'y', criteria: { api: null, pagamento: null } },
};
const okBody = {
  model: 'jev-1.14.0',
  answers: {
    seguro_sem_revisao: { type: 'noul', noul: 0.91 },
    area_principal: { type: 'choice', choice: 'api', confidence: 0.8, probabilities: { api: 0.8, pagamento: 0.2 } },
  },
  usage: { input_tokens: 1200, output_tokens: 30 },
};
const reply = (status, body, headers = {}) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers });
const noSleep = async () => {};

test('envia modelo fixado, estado e perguntas com o token no cabeçalho', async () => {
  let sent;
  const response = await askJev({
    apiKey: 'k',
    model: 'jev-1.14.0',
    state: { diff: 'd' },
    questions,
    fetchImpl: async (url, init) => {
      sent = { url, init };
      return reply(200, okBody);
    },
  });
  assert.equal(sent.url, 'https://api.typesafe.ai/v1/systemone');
  assert.equal(sent.init.headers.Authorization, 'Bearer k');
  assert.deepEqual(JSON.parse(sent.init.body), { model: 'jev-1.14.0', state: { diff: 'd' }, questions });
  assert.equal(response.answers.seguro_sem_revisao.noul, 0.91);
  assert.equal(response.attempts, 1);
  assert.equal(typeof response.latencyMs, 'number');
});

test('sem chave não chama o serviço', async () => {
  await assert.rejects(askJev({ apiKey: '', model: 'm', state: {}, questions, fetchImpl: () => assert.fail() }), /TYPESAFE_API_KEY/);
});

test('tenta de novo em 429 e 529', async () => {
  const statuses = [429, 529, 200];
  const response = await askJev({
    apiKey: 'k',
    model: 'm',
    state: {},
    questions,
    sleep: noSleep,
    fetchImpl: async () => {
      const status = statuses.shift();
      return status === 200 ? reply(200, okBody) : reply(status, 'ocupado', { 'retry-after': '1' });
    },
  });
  assert.equal(response.attempts, 3);
});

test('não insiste em erro de cliente', async () => {
  let calls = 0;
  await assert.rejects(
    askJev({ apiKey: 'k', model: 'm', state: {}, questions, sleep: noSleep, fetchImpl: async () => (calls++, reply(401, 'chave inválida')) }),
    /HTTP 401/,
  );
  assert.equal(calls, 1);
});

test('desiste depois das tentativas em falha de rede', async () => {
  let calls = 0;
  await assert.rejects(
    askJev({
      apiKey: 'k',
      model: 'm',
      state: {},
      questions,
      sleep: noSleep,
      fetchImpl: async () => {
        calls++;
        throw new TypeError('fetch failed');
      },
    }),
    /fetch failed/,
  );
  assert.equal(calls, 3);
});

test('recusa resposta sem a pergunta de decisão ou com opção inventada', async () => {
  const missing = { ...okBody, answers: { area_principal: okBody.answers.area_principal } };
  await assert.rejects(askJev({ apiKey: 'k', model: 'm', state: {}, questions, fetchImpl: async () => reply(200, missing) }), /seguro_sem_revisao/);

  const invented = { ...okBody, answers: { ...okBody.answers, area_principal: { type: 'choice', choice: 'outra' } } };
  await assert.rejects(askJev({ apiKey: 'k', model: 'm', state: {}, questions, fetchImpl: async () => reply(200, invented) }), /opção desconhecida/);
});

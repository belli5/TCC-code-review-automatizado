const RETRYABLE = new Set([429, 500, 502, 503, 504, 529]);

export async function askJev({
  apiKey,
  model,
  state,
  questions,
  baseUrl = 'https://api.typesafe.ai',
  timeoutMs = 20_000,
  attempts = 3,
  fetchImpl = fetch,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}) {
  if (!apiKey) throw new Error('TYPESAFE_API_KEY não configurada');

  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const started = Date.now();
    try {
      const response = await fetchImpl(`${baseUrl}/v1/systemone`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, state, questions }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      const latencyMs = Date.now() - started;

      if (response.ok) {
        const body = await response.json();
        validate(body, questions);
        return { ...body, latencyMs, attempts: attempt };
      }

      const detail = await response.text().catch(() => '');
      lastError = new Error(`Jev respondeu HTTP ${response.status}: ${detail.slice(0, 300)}`);
      if (!RETRYABLE.has(response.status)) break;
      const retryAfter = Number(response.headers.get('retry-after'));
      if (attempt < attempts) await sleep(retryAfter > 0 ? retryAfter * 1000 : 1000 * 2 ** (attempt - 1));
    } catch (error) {
      if (error.name === 'JevValidationError') throw error;
      lastError = error;
      if (attempt < attempts) await sleep(1000 * 2 ** (attempt - 1));
    }
  }
  throw lastError;
}

function validate(body, questions) {
  const fail = (message) => {
    const error = new Error(`Resposta inválida do Jev: ${message}`);
    error.name = 'JevValidationError';
    throw error;
  };
  if (!body || typeof body.answers !== 'object') fail('sem answers');
  for (const [name, question] of Object.entries(questions)) {
    const answer = body.answers[name];
    if (!answer || answer.type !== question.type) fail(`resposta ausente para ${name}`);
    if (question.type === 'noul' && !(answer.noul >= 0 && answer.noul <= 1)) fail(`noul fora de [0,1] em ${name}`);
    if (question.type === 'choice' && !(answer.choice in question.criteria)) fail(`opção desconhecida em ${name}`);
  }
}

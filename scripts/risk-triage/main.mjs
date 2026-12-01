import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { github } from './github.mjs';
import { askJev } from './jev.mjs';
import {
  MAX_DIFF_CHARS,
  MODEL,
  NEEDS_REVIEW_LABEL,
  REVIEWED_LABEL,
  STATUS_CONTEXT,
  THRESHOLD,
  buildQuestions,
  buildState,
  decide,
  estimateCostUsd,
  evaluateGates,
  matchFixedRules,
  splitHunks,
} from './policy.mjs';
import { COMMENT_MARKER, renderComment, statusFor } from './report.mjs';

const env = process.env;
const POLL_INTERVAL_MS = Number(env.RISK_TRIAGE_POLL_MS ?? 20_000);
const GATES_TIMEOUT_MS = Number(env.RISK_TRIAGE_GATES_TIMEOUT_MS ?? 35 * 60_000);

const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8'));
const [owner, repo] = env.GITHUB_REPOSITORY.split('/');
const gh = github({ token: env.GITHUB_TOKEN, owner, repo, apiUrl: env.GITHUB_API_URL });
const runUrl = `${env.GITHUB_SERVER_URL}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}`;

const pr = event.pull_request;
const sha = pr.head.sha;
const setStatus = (state, description) => gh.setStatus(sha, { state, description, context: STATUS_CONTEXT, targetUrl: runUrl });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const labels = pr.labels.map((label) => label.name);

  if (event.action === 'synchronize' && labels.includes(REVIEWED_LABEL)) {
    await gh.removeLabel(pr.number, REVIEWED_LABEL);
  } else if (labels.includes(REVIEWED_LABEL)) {
    await setStatus('success', `Revisão humana registrada por @${event.sender.login}`);
    console.log(`Rótulo ${REVIEWED_LABEL} presente: check liberado.`);
    return;
  }

  await setStatus('pending', 'Aguardando os gates obrigatórios');
  const gates = await waitForGates();

  const record = {
    pr: pr.number,
    head_sha: sha,
    evento: event.action,
    data: new Date().toISOString(),
    limiar: THRESHOLD,
    rotulo_revisao: REVIEWED_LABEL,
    gates: gates.gates,
  };

  if (gates.pending.length > 0) {
    Object.assign(record, {
      decisao: 'revisao_humana',
      motivo: 'gates_incompletos',
      motivo_detalhe: `Os gates não concluíram em ${GATES_TIMEOUT_MS / 60_000} min`,
    });
  } else if (gates.failed.length > 0) {
    Object.assign(record, { decisao: 'barrado_pelos_gates', motivo: 'gates_falharam', gates_com_falha: gates.failed.map((g) => g.name) });
  } else {
    await triage(record, gates.gates);
  }

  await publish(record);
}

async function waitForGates() {
  const deadline = Date.now() + GATES_TIMEOUT_MS;
  for (;;) {
    const result = evaluateGates(await gh.listCheckRuns(sha));
    if (result.pending.length === 0 || Date.now() > deadline) return result;
    console.log(`Aguardando: ${result.pending.map((g) => `${g.name} (${g.conclusion})`).join(', ')}`);
    await sleep(POLL_INTERVAL_MS);
  }
}

async function triage(record, gates) {
  const files = await gh.listFiles(pr.number);
  const paths = files.flatMap((file) => [file.filename, file.previous_filename].filter(Boolean));
  const fixedRules = matchFixedRules(paths);
  if (fixedRules.length > 0) {
    Object.assign(record, { decisao: 'revisao_humana', motivo: 'regra_fixa', regras_fixas: fixedRules });
    return;
  }

  const hunks = splitHunks(files);
  const state = buildState({ files, gates, hunks });
  if (state.diff.length > MAX_DIFF_CHARS) {
    Object.assign(record, {
      decisao: 'revisao_humana',
      motivo: 'diff_grande',
      motivo_detalhe: `O diff tem ${state.diff.length} caracteres, acima do limite de ${MAX_DIFF_CHARS} enviados ao Jev`,
    });
    return;
  }

  const questions = buildQuestions(hunks);
  try {
    const response = await askJev({ apiKey: env.TYPESAFE_API_KEY, baseUrl: env.TYPESAFE_BASE_URL, model: MODEL, state, questions });
    const { released, probability } = decide(response.answers);
    const inputTokens = response.usage?.input_tokens ?? 0;
    Object.assign(record, {
      decisao: released ? 'liberado' : 'revisao_humana',
      motivo: 'jev',
      modelo_solicitado: MODEL,
      modelo: response.model,
      probabilidade_seguro: probability,
      respostas: response.answers,
      tokens_entrada: inputTokens,
      tokens_saida: response.usage?.output_tokens ?? 0,
      custo_estimado_usd: estimateCostUsd(inputTokens),
      latencia_ms: response.latencyMs,
      tentativas: response.attempts,
    });
    const chosen = response.answers.trecho_que_mais_justifica_revisao?.choice;
    record.trecho = hunks.find((hunk) => hunk.id === chosen) ?? null;
  } catch (error) {
    Object.assign(record, {
      decisao: 'revisao_humana',
      motivo: 'falha_jev',
      motivo_detalhe: `O Jev não respondeu de forma válida (${error.message})`,
    });
  }
}

async function publish(record) {
  const hunk = record.trecho;
  if (hunk) record.trecho = { id: hunk.id, file: hunk.file, header: hunk.header };

  writeFileSync(env.RISK_TRIAGE_LOG ?? 'risk-triage-log.json', `${JSON.stringify(record, null, 2)}\n`);
  const body = renderComment(record, hunk);
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `${body}\n`);

  const comments = await gh.listComments(pr.number);
  const existing = comments.find((comment) => comment.user?.type === 'Bot' && comment.body?.includes(COMMENT_MARKER));
  if (existing && record.decisao === 'liberado') {
    await gh.updateComment(existing.id, body);
  } else {
    if (existing) await gh.deleteComment(existing.id);
    await gh.createComment(pr.number, body);
  }

  if (record.decisao === 'revisao_humana') await gh.addLabels(pr.number, [NEEDS_REVIEW_LABEL]);
  else await gh.removeLabel(pr.number, NEEDS_REVIEW_LABEL);

  const status = statusFor(record);
  await setStatus(status.state, status.description);
  console.log(`Decisão: ${record.decisao} (${record.motivo}) → status ${status.state}: ${status.description}`);
}

main().catch(async (error) => {
  console.error(error);
  await setStatus('error', 'A triagem falhou; o PR segue para revisão humana').catch(() => {});
  process.exitCode = 1;
});

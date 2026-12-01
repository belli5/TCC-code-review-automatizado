import { readFileSync } from 'node:fs';
import { github } from './github.mjs';
import { THRESHOLD } from './policy.mjs';
import { parseLog } from './report.mjs';
import { clopperPearson, cohenKappa, confusionMatrix, thresholdTable } from './stats.mjs';

const THRESHOLDS = [0.7, 0.75, 0.8, 0.85, 0.9, 0.95];
const pct = (value) => `${Math.round(value * 100)}%`;
const list = (prs) => (prs.length ? `${prs.length} (PRs ${prs.join(', ')})` : '0');

const labelsPath = process.argv[2] ?? 'docs/avaliacao/rotulos.json';
const { prs: labeled } = JSON.parse(readFileSync(labelsPath, 'utf8'));
const [owner, repo] = (process.env.GITHUB_REPOSITORY ?? 'belli5/TCC-code-review-automatizado').split('/');
const gh = github({ token: process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN, owner, repo });

const rows = [];
for (const entry of labeled) {
  const comments = await gh.listComments(entry.pr);
  const log = comments
    .filter((comment) => comment.user?.type === 'Bot')
    .map((comment) => parseLog(comment.body))
    .filter(Boolean)
    .at(-1);
  rows.push({ ...entry, log });
}

const blocked = rows.filter((row) => row.barrado_por || row.log?.decisao === 'barrado_pelos_gates');
const triaged = rows.filter((row) => !blocked.includes(row) && row.log);
const missing = rows.filter((row) => !blocked.includes(row) && !row.log);

const out = [];
out.push('## Resultado de cada PR', '', '| PR | Etapa que decidiu | Área (Jev) | Probabilidade | Decisão | Rótulo do autor | Concordância |', '|---|---|---|---|---|---|---|');
for (const row of rows) {
  const highRisk = row.rotulo_autor === 'alto';
  if (blocked.includes(row)) {
    const gate = row.barrado_por ?? row.log.gates_com_falha.join(', ');
    out.push(`| #${row.pr} | Gate (${gate}) | — | — | Barrado | ${row.rotulo_autor} | — |`);
  } else if (row.log) {
    const log = row.log;
    const human = log.decisao === 'revisao_humana';
    const stage = log.motivo === 'jev' ? 'Triagem (Jev)' : `Triagem (${log.motivo})`;
    const area = log.respostas?.area_principal?.choice ?? '—';
    const probability = log.probabilidade_seguro === undefined ? '—' : pct(log.probabilidade_seguro);
    out.push(`| #${row.pr} | ${stage} | ${area} | ${probability} | ${human ? 'Revisão humana' : 'Liberado'} | ${row.rotulo_autor} | ${human === highRisk ? 'Sim' : 'Não'} |`);
  } else {
    out.push(`| #${row.pr} | sem registro da triagem | — | — | — | ${row.rotulo_autor} | — |`);
  }
}

const items = triaged.map((row) => ({
  pr: row.pr,
  highRisk: row.rotulo_autor === 'alto',
  sentToHuman: row.log.decisao === 'revisao_humana',
  probability: row.log.probabilidade_seguro,
}));
const matrix = confusionMatrix(items);
const positives = matrix.tp + matrix.fn;
const negatives = matrix.fp + matrix.tn;
const [sensLow, sensHigh] = clopperPearson(matrix.tp, positives);
const [specLow, specHigh] = clopperPearson(matrix.tn, negatives);
const released = items.filter((item) => !item.sentToHuman).length;

out.push(
  '',
  '## Matriz de confusão (classe positiva: precisa de revisão humana)',
  '',
  '| | Encaminhado ao humano | Liberado |',
  '|---|---|---|',
  `| Alto risco (${positives}) | ${matrix.tp} (VP) | ${matrix.fn} (FN) |`,
  `| Baixo risco (${negatives}) | ${matrix.fp} (FP) | ${matrix.tn} (VN) |`,
  '',
  `- PRs avaliados: ${rows.length}; barrados pelos gates: ${blocked.length}; chegaram à triagem: ${triaged.length}${missing.length ? `; sem registro: ${missing.map((r) => `#${r.pr}`).join(', ')}` : ''}`,
  `- Liberados sem revisão humana: ${released} de ${rows.length} (${pct(released / rows.length)}); entre os triados: ${pct(released / (triaged.length || 1))}`,
  `- Kappa de Cohen (triagem × rótulo do autor): ${cohenKappa(matrix).toFixed(2)}`,
  `- Sensibilidade: ${matrix.tp}/${positives}, IC 95% exato ${pct(sensLow)} a ${pct(sensHigh)}`,
  `- Especificidade: ${matrix.tn}/${negatives}, IC 95% exato ${pct(specLow)} a ${pct(specHigh)}`,
);

const jevItems = items.filter((item) => typeof item.probability === 'number');
out.push('', `## Efeito do limiar (${jevItems.length} PRs avaliados pelo Jev)`, '', '| Limiar | Liberados | Falsos negativos | Falsos positivos |', '|---|---|---|---|');
for (const row of thresholdTable(jevItems, THRESHOLDS)) {
  const label = row.threshold === THRESHOLD ? `**${pct(row.threshold)} (adotado)**` : pct(row.threshold);
  out.push(`| ${label} | ${row.released} (${pct(row.released / (jevItems.length || 1))}) | ${list(row.falseNegatives)} | ${list(row.falsePositives)} |`);
}

const jevLogs = triaged.map((row) => row.log).filter((log) => log.motivo === 'jev');
if (jevLogs.length) {
  const tokens = jevLogs.map((log) => log.tokens_entrada);
  const costs = jevLogs.map((log) => log.custo_estimado_usd);
  const latencies = jevLogs.map((log) => log.latencia_ms);
  const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length;
  out.push(
    '',
    '## Custo e latência medidos',
    '',
    `- Modelo: ${[...new Set(jevLogs.map((log) => log.modelo))].join(', ')}`,
    `- Tokens de entrada por PR: média ${Math.round(mean(tokens))}, mínimo ${Math.min(...tokens)}, máximo ${Math.max(...tokens)}`,
    `- Custo por PR: média US$ ${mean(costs).toFixed(6)}, máximo US$ ${Math.max(...costs).toFixed(6)}, total US$ ${costs.reduce((a, b) => a + b, 0).toFixed(6)}`,
    `- Latência (medida no runner, inclui rede): média ${Math.round(mean(latencies))} ms, mínimo ${Math.min(...latencies)} ms, máximo ${Math.max(...latencies)} ms`,
  );
}

console.log(out.join('\n'));

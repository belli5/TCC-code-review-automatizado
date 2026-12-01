export const COMMENT_MARKER = '<!-- risk-triage -->';
const LOG_SUMMARY = '<summary>Registro da decisão</summary>';

const pct = (value) => `${Math.round(value * 100)}%`;

const AREA_LABELS = {
  front_end_e_design: 'front-end e design',
  api: 'API',
  autenticacao: 'autenticação',
  carrinho: 'carrinho',
  pagamento: 'pagamento',
  compras: 'compras',
  testes: 'testes',
  documentacao: 'documentação',
  configuracao: 'configuração',
};

export function statusFor(record) {
  switch (record.motivo) {
    case 'jev':
      return record.decisao === 'liberado'
        ? { state: 'success', description: `Liberado: ${pct(record.probabilidade_seguro)} de ser seguro (limiar ${pct(record.limiar)})` }
        : {
            state: 'pending',
            description: `Confiança baixa (${pct(record.probabilidade_seguro)} < ${pct(record.limiar)}): precisa de revisão humana`,
          };
    case 'regra_fixa':
      return { state: 'pending', description: `Revisão humana: ${record.regras_fixas.map((rule) => rule.description).join('; ')}` };
    case 'gates_falharam':
      return { state: 'failure', description: `Gates falharam: ${record.gates_com_falha.join(', ')}` };
    default:
      return { state: 'pending', description: `Revisão humana: ${record.motivo_detalhe}` };
  }
}

export function renderComment(record, hunk) {
  const lines = [COMMENT_MARKER];
  const released = record.decisao === 'liberado';
  const title = released
    ? 'liberado sem revisão humana'
    : record.motivo === 'gates_falharam'
      ? 'barrado pelos gates'
      : 'revisão humana necessária';
  lines.push(`### Risk Triage: ${title}`, '');

  if (record.motivo === 'jev') {
    const a = record.respostas;
    const area = a.area_principal;
    if (!released) {
      lines.push(
        '> [!WARNING]',
        `> **Confiança baixa.** O Jev estimou só **${pct(record.probabilidade_seguro)}** de chance de este PR ser seguro para mesclar sem revisão, abaixo do limiar de ${pct(record.limiar)}. Um humano precisa revisar antes do merge.`,
        '',
      );
    }
    lines.push(
      '| Pergunta ao Jev | Resposta |',
      '|---|---|',
      `| Seguro para mesclar sem revisão humana | **${pct(a.seguro_sem_revisao.noul)}** (limiar ${pct(record.limiar)}) |`,
      `| Altera a lógica de área crítica | ${pct(a.altera_area_critica.noul)} |`,
      `| Área principal | ${AREA_LABELS[area.choice] ?? area.choice} (${pct(area.probabilities?.[area.choice] ?? area.confidence ?? 0)}) |`,
      `| Altera regra de negócio fora das áreas críticas | ${pct(a.altera_regra_de_negocio_fora_das_areas_criticas.noul)} |`,
      `| Mudança coberta por testes | ${pct(a.mudanca_coberta_por_testes.noul)} |`,
      `| Remove ou enfraquece validação | ${pct(a.remove_ou_enfraquece_validacao.noul)} |`,
      '',
    );
    if (!released && hunk) {
      lines.push(`**Trecho que mais justifica revisão:** \`${hunk.file}\` \`${hunk.header}\``, '', '````diff', truncate(hunk.text, 60), '````', '');
    }
  } else if (record.motivo === 'regra_fixa') {
    for (const rule of record.regras_fixas) {
      lines.push(`Regra fixa: o PR ${rule.description}. Arquivos: ${rule.paths.map((p) => `\`${p}\``).join(', ')}.`);
    }
    lines.push('', 'O Jev não foi consultado: essa mudança sempre passa por um revisor.', '');
  } else if (record.motivo === 'gates_falharam') {
    lines.push(`Os gates obrigatórios não passaram (${record.gates_com_falha.join(', ')}). A triagem roda de novo no próximo push.`, '');
  } else {
    lines.push(`${record.motivo_detalhe}. Pela política, na dúvida o PR vai para um revisor, nunca para liberação.`, '');
  }

  if (!released && record.motivo !== 'gates_falharam') {
    lines.push(`Depois de revisar, aplique o rótulo \`${record.rotulo_revisao}\` para liberar o check.`, '');
  }
  if (record.modelo) {
    lines.push(
      `<sub>${record.modelo} · ${record.tokens_entrada} tokens de entrada · US$ ${record.custo_estimado_usd.toFixed(6)} · ${record.latencia_ms} ms · commit ${record.head_sha.slice(0, 7)}</sub>`,
      '',
    );
  }
  lines.push('<details>', LOG_SUMMARY, '', '```json', JSON.stringify(record, null, 2), '```', '</details>');
  return lines.join('\n');
}

export function parseLog(body) {
  if (!body?.includes(COMMENT_MARKER)) return null;
  const start = body.indexOf(LOG_SUMMARY);
  if (start === -1) return null;
  const match = body.slice(start).match(/```json\n([\s\S]*?)\n```/);
  return match ? JSON.parse(match[1]) : null;
}

function truncate(text, maxLines) {
  const lines = text.split('\n');
  return lines.length <= maxLines ? text : [...lines.slice(0, maxLines), `... (${lines.length - maxLines} linhas omitidas)`].join('\n');
}

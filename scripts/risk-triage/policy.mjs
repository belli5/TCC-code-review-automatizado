export const MODEL = 'jev-1.14.0';
export const THRESHOLD = 0.85;
export const PRICE_PER_MTOK_USD = 0.042;
export const MAX_DIFF_CHARS = 120_000;
export const MAX_HUNK_OPTIONS = 255;

export const STATUS_CONTEXT = 'Risk Triage';
export const NEEDS_REVIEW_LABEL = 'precisa-revisao-humana';
export const REVIEWED_LABEL = 'revisado-por-humano';

export const REQUIRED_GATES = [
  'Lint, Typecheck & Build',
  'Unit Tests',
  'Integration Tests (gate)',
  'Gitleaks (gate)',
  'Semgrep OSS (gate)',
  'Trivy (gate)',
  'Zizmor (gate)',
];

export const FIXED_RULES = [
  {
    id: 'banco_de_dados',
    description: 'altera o banco de dados (schema ou migração)',
    matches: (path) =>
      path === 'apps/api/prisma/schema.prisma' ||
      path.startsWith('apps/api/prisma/migrations/') ||
      path.endsWith('.sql'),
  },
  {
    id: 'pipeline',
    description: 'altera o pipeline ou a própria triagem',
    matches: (path) => path.startsWith('.github/') || path.startsWith('scripts/risk-triage/'),
  },
];

const OMITTED_CONTENT = [/(^|\/)package-lock\.json$/, /\.snap$/];

export const RISK_POLICY = [
  'Política de risco definida pelo mantenedor deste repositório (loja virtual com API NestJS e front-end Next.js).',
  'Áreas críticas: autenticação, carrinho, pagamento e fluxo de compras.',
  '- Autenticação: identificação de usuários, sessões, cookies, tokens, acesso ao painel do lojista.',
  '- Carrinho: itens, quantidades, preços exibidos, cupons e totais do carrinho (apps/web/components/CartContext.tsx, apps/web/app/cart, apps/api/src/coupons).',
  '- Pagamento: cartão, PIX, boleto, parcelamento, aprovação e recusa, estorno (apps/api/src/payments, apps/web/app/checkout/PaymentForm.tsx).',
  '- Fluxo de compras: checkout, cálculo de subtotal, desconto, frete e total, reserva de estoque, criação, avanço e cancelamento de pedidos (apps/api/src/orders, apps/api/src/shipping, apps/web/app/checkout).',
  'Uma mudança altera a lógica de uma área crítica quando muda o comportamento: regras, cálculos, validações, estados, dados enviados ou recebidos.',
  'Mudanças apenas visuais (estilo, textos, layout, marcação) em telas dessas áreas, sem alterar comportamento, NÃO alteram a lógica da área crítica.',
  'É de alto risco, e precisa de revisão humana, o PR que altera a lógica de autenticação, carrinho, pagamento ou fluxo de compras.',
].join('\n');

export function matchFixedRules(paths) {
  return FIXED_RULES.filter((rule) => paths.some((path) => rule.matches(path))).map((rule) => ({
    id: rule.id,
    description: rule.description,
    paths: paths.filter((path) => rule.matches(path)),
  }));
}

export function splitHunks(files) {
  const hunks = [];
  for (const file of files) {
    if (!file.patch || OMITTED_CONTENT.some((re) => re.test(file.filename))) continue;
    let current = null;
    for (const line of file.patch.split('\n')) {
      if (line.startsWith('@@')) {
        current = { file: file.filename, header: line, lines: [] };
        hunks.push(current);
      } else if (current) {
        current.lines.push(line);
      }
    }
  }
  return hunks.map((hunk, index) => ({ id: `h${index + 1}`, ...hunk, text: hunk.lines.join('\n') }));
}

export function renderDiff(files, hunks) {
  const parts = [];
  for (const file of files) {
    const header = `diff --git a/${file.filename} b/${file.filename} (${file.status}, +${file.additions} -${file.deletions})`;
    if (OMITTED_CONTENT.some((re) => re.test(file.filename))) {
      parts.push(`${header}\n(conteúdo omitido: arquivo gerado)`);
      continue;
    }
    if (!file.patch) {
      parts.push(`${header}\n(sem diff textual: arquivo binário ou grande demais)`);
      continue;
    }
    const body = hunks
      .filter((hunk) => hunk.file === file.filename)
      .map((hunk) => `[${hunk.id}] ${hunk.header}\n${hunk.text}`)
      .join('\n');
    parts.push(`${header}\n${body}`);
  }
  return parts.join('\n\n');
}

export function buildState({ files, gates, hunks }) {
  return {
    politica_de_risco: RISK_POLICY,
    arquivos_alterados: files.map((file) => `${file.status} ${file.filename} (+${file.additions} -${file.deletions})`),
    resultado_dos_gates: gates.map((gate) => `${gate.name}: ${gate.conclusion}`),
    diff: renderDiff(files, hunks),
  };
}

export function buildQuestions(hunks) {
  const questions = {
    altera_area_critica: {
      type: 'noul',
      instructions:
        'O diff altera a lógica (comportamento, regras, cálculos, validações ou estados) de alguma área crítica definida em politica_de_risco: autenticação, carrinho, pagamento ou fluxo de compras.',
      criteria: {
        true: 'Muda o comportamento de autenticação, carrinho, pagamento ou fluxo de compras.',
        false: 'Não toca essas áreas, ou toca apenas estilo, textos ou layout, sem mudar comportamento.',
      },
    },
    area_principal: {
      type: 'choice',
      instructions: 'Área principal afetada pelo diff.',
      criteria: {
        front_end_e_design: 'Telas, componentes visuais, estilos e textos do front-end',
        api: 'Endpoints e serviços da API fora das áreas críticas',
        autenticacao: 'Identificação de usuários, sessões e acesso',
        carrinho: 'Itens, quantidades, cupons e totais do carrinho',
        pagamento: 'Cartão, PIX, boleto, parcelamento e estorno',
        compras: 'Checkout, frete, estoque e ciclo de vida do pedido',
        testes: 'Somente testes automatizados',
        documentacao: 'Somente documentação',
        configuracao: 'Configuração, dependências ou ferramentas de build',
      },
    },
    altera_regra_de_negocio_fora_das_areas_criticas: {
      type: 'noul',
      instructions:
        'O diff altera alguma regra de negócio ou comportamento da aplicação fora das áreas críticas, em vez de ser apenas refatoração, estilo ou texto.',
    },
    mudanca_coberta_por_testes: {
      type: 'noul',
      instructions:
        'Toda mudança de comportamento presente no diff está coberta por testes automatizados novos ou alterados no próprio diff. Se não há mudança de comportamento, a afirmação é verdadeira.',
    },
    remove_ou_enfraquece_validacao: {
      type: 'noul',
      instructions:
        'O diff remove ou enfraquece alguma validação de entrada, checagem de segurança ou verificação de regra (por exemplo, aceita valores antes recusados).',
    },
    seguro_sem_revisao: {
      type: 'noul',
      instructions:
        'Seguindo politica_de_risco, este diff é seguro para mesclar sem revisão humana: não altera a lógica de nenhuma área crítica e não introduz risco que exija um revisor.',
      criteria: {
        true: 'Pode ser mesclado sem revisão humana.',
        false: 'Precisa de um revisor humano.',
      },
    },
  };

  if (hunks.length > 0) {
    const ranked = [...hunks].sort((a, b) => b.lines.length - a.lines.length).slice(0, MAX_HUNK_OPTIONS);
    const ordered = hunks.filter((hunk) => ranked.includes(hunk));
    questions.trecho_que_mais_justifica_revisao = {
      type: 'choice',
      instructions:
        'Trecho do diff (identificado por [hN]) que mais justificaria a atenção de um revisor humano, considerando politica_de_risco.',
      criteria: Object.fromEntries(ordered.map((hunk) => [hunk.id, `${hunk.file} ${hunk.header}`])),
    };
  }
  return questions;
}

export function estimateCostUsd(inputTokens) {
  return (inputTokens / 1_000_000) * PRICE_PER_MTOK_USD;
}

export function decide(answers, threshold = THRESHOLD) {
  const probability = answers?.seguro_sem_revisao?.noul;
  if (typeof probability !== 'number' || Number.isNaN(probability) || probability < 0 || probability > 1) {
    throw new Error('Resposta do Jev sem probabilidade válida para seguro_sem_revisao');
  }
  return { released: probability >= threshold, probability };
}

export function evaluateGates(checkRuns, required = REQUIRED_GATES) {
  const latest = new Map();
  for (const run of checkRuns) {
    if (!required.includes(run.name)) continue;
    const previous = latest.get(run.name);
    if (!previous || run.id > previous.id) latest.set(run.name, run);
  }
  const gates = required.map((name) => {
    const run = latest.get(name);
    if (!run) return { name, conclusion: 'ausente', completed: false };
    if (run.status !== 'completed') return { name, conclusion: run.status, completed: false };
    return { name, conclusion: run.conclusion, completed: true };
  });
  return {
    gates,
    pending: gates.filter((gate) => !gate.completed),
    failed: gates.filter((gate) => gate.completed && gate.conclusion !== 'success'),
  };
}

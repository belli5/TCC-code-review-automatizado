# Triagem de risco com o Jev

A triagem é a terceira camada da revisão. Ela não substitui nenhum gate: decide apenas, entre
os PRs que já passaram pelos sete gates obrigatórios, quais podem ser mesclados sem revisão
humana.

```
PR aberto ou atualizado
  │
  ├─ os 7 gates estão verdes? ── não ──► Risk Triage vermelho (merge bloqueado)
  │
  ├─ altera banco de dados ou pipeline? ── sim ──► revisão humana (o Jev não é consultado)
  │
  ├─ Jev avalia o diff (7 perguntas, uma chamada)
  │
  └─ P(seguro sem revisão) ≥ 85%? ── sim ──► Risk Triage verde (merge liberado)
                                    └ não ──► confiança baixa: revisão humana
```

O código fica em [`scripts/risk-triage/`](../scripts/risk-triage) e roda pelo workflow
[`risk-triage.yml`](../.github/workflows/risk-triage.yml).

## Regras fixas

Duas mudanças sempre vão para um revisor, sem consultar a IA:

| Regra | Arquivos | Por quê |
|---|---|---|
| Banco de dados | `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/**`, `*.sql` | Uma migração errada apaga ou corrompe dados, e nenhuma reversão de código recupera. |
| Pipeline | `.github/**`, `scripts/risk-triage/**` | Um PR que edita um gate ou a própria triagem poderia se liberar sozinho. |

Nas áreas de negócio críticas (autenticação, carrinho, pagamento e fluxo de compras) o caminho
do arquivo não basta: mudar só o visual da tela do carrinho não exige revisão, e mudar uma regra
de desconto exige. Essas áreas vão para o Jev como contexto, em `politica_de_risco`
([`policy.mjs`](../scripts/risk-triage/policy.mjs)).

## O que vai para o Jev

Uma chamada a `POST https://api.typesafe.ai/v1/systemone`, com o modelo fixado em `jev-1.14.0`.
O estado enviado tem quatro campos: a política de risco, a lista de arquivos alterados, o
resultado dos gates e o diff com cada trecho numerado (`[h1]`, `[h2]`, ...).

O título e a descrição do PR ficam de fora, porque quem escreve é o autor ("só mexi na
documentação"). O conteúdo de `package-lock.json` também fica de fora: dependências são
responsabilidade do Trivy. Se o diff passar de 120 mil caracteres, o PR vai para revisão humana
sem chamar o modelo.

| Pergunta | Tipo | Para que serve |
|---|---|---|
| `altera_area_critica` | probabilidade | Aplica a política de áreas críticas |
| `area_principal` | escolha | Localiza a mudança no comentário |
| `altera_regra_de_negocio_fora_das_areas_criticas` | probabilidade | Separa refatoração de mudança de comportamento |
| `mudanca_coberta_por_testes` | probabilidade | Penaliza lógica nova sem teste |
| `remove_ou_enfraquece_validacao` | probabilidade | Sinal de segurança |
| `seguro_sem_revisao` | probabilidade | **Decisão**, comparada com o limiar de 85% |
| `trecho_que_mais_justifica_revisao` | escolha entre os trechos do diff | Trecho destacado no comentário |

## Decisão e check

O PR é liberado quando `seguro_sem_revisao` ≥ 0,85. O limiar é alto de propósito: liberar um PR
arriscado leva um defeito à produção, e mandar um PR seguro ao humano custa alguns minutos.

A decisão vira o status **Risk Triage** no commit do PR:

| Situação | Status | Comentário no PR |
|---|---|---|
| Jev ≥ 85% | verde | Respostas do Jev |
| Jev < 85% | pendente | Aviso de **confiança baixa**, respostas e o trecho do diff que motivou o alerta |
| Regra fixa | pendente | Regra e arquivos que a acionaram |
| Jev fora do ar, resposta inválida ou diff grande demais | pendente | O motivo; na dúvida, revisão humana |
| Algum gate falhou | vermelho | Gates que falharam |

Quando o PR vai para revisão, ele recebe o rótulo `precisa-revisao-humana` e o comentário é
recriado, para gerar notificação. Depois de revisar, o mantenedor aplica o rótulo
`revisado-por-humano` e o check fica verde. Um push novo remove esse rótulo e roda a triagem de
novo: a revisão valia para o código anterior.

Cada decisão fica registrada em JSON, com todas as probabilidades, o modelo que respondeu, os
tokens, o custo estimado e a latência, no comentário do PR (seção "Registro da decisão") e no
resumo do run.

## Por que `pull_request_target`

O workflow roda com o código da branch principal, nunca com o do PR. Com `pull_request`, um PR
poderia editar `scripts/risk-triage/` e se liberar. O código do PR não é baixado nem executado: o
diff vem da API do GitHub. O zizmor reporta esse gatilho como perigoso por padrão, e o achado é
ignorado de forma explícita no workflow, com essa justificativa.

## Configuração

1. Gere uma chave em <https://console.typesafe.ai/keys> e salve como secret do repositório:
   **Settings → Secrets and variables → Actions → `TYPESAFE_API_KEY`**. Sem a chave, todo PR vai
   para revisão humana.
2. Depois que o workflow estiver na `main`, adicione **Risk Triage** aos checks obrigatórios da
   regra de proteção da `main`. O check do job se chama "Triagem de risco" de propósito: se ele se
   chamasse "Risk Triage", um job verde satisfaria a regra mesmo com o status pendente.

## Avaliação

```bash
npm run test:triage       # testes da triagem (node:test, sem dependências)
npm run triage:evaluate   # lê os registros dos PRs e compara com o rótulo do autor
```

O `triage:evaluate` lê [`docs/avaliacao/rotulos.json`](avaliacao/rotulos.json), em que o autor
classifica cada PR como de alto ou baixo risco a partir do diff, busca o registro da decisão
no comentário de cada PR e gera a tabela de resultados, a matriz de confusão, o kappa de Cohen, o
intervalo exato de Clopper-Pearson para sensibilidade e especificidade, o efeito do limiar
(70% a 95%) e o custo e a latência medidos. Para não esbarrar no limite da API anônima do
GitHub, exporte `GH_TOKEN`.

## Limites

Os números de desempenho do Jev são da TypeSafe e não foram replicados de forma independente; o
modelo é fechado e roda só na infraestrutura dela. Uma resposta no formato certo não é uma
resposta certa: a classificação não certifica que o código é seguro. Por isso a triagem só atua
depois dos gates e, em qualquer falha, manda o PR para um humano.

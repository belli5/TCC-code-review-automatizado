import {
  BOLETO_DUE_BUSINESS_DAYS,
  boletoDueDate,
  buildBoleto,
  dueDateFactor,
  isBusinessDay,
  mod10,
} from './boleto';

describe('mod10', () => {
  it('calcula o dígito verificador com pesos alternados 2 e 1', () => {
    expect(mod10('1234')).toBe(4);
  });

  it('subtrai 9 quando o dobro passa de 9', () => {
    expect(mod10('9999')).toBe(4);
  });

  it('devolve zero quando a soma já é múltipla de 10', () => {
    expect(mod10('0000')).toBe(0);
  });
});

describe('dueDateFactor', () => {
  it('bate com os exemplos publicados pela FEBRABAN', () => {
    expect(dueDateFactor(new Date(Date.UTC(2000, 6, 3)))).toBe(1000);
    expect(dueDateFactor(new Date(Date.UTC(2000, 10, 17)))).toBe(1137);
  });

  it('cresce um a cada dia', () => {
    const dia1 = dueDateFactor(new Date(Date.UTC(2026, 7, 29)));
    const dia2 = dueDateFactor(new Date(Date.UTC(2026, 7, 30)));
    expect(dia2 - dia1).toBe(1);
  });
});

describe('buildBoleto', () => {
  const boleto = buildBoleto({
    amountCents: 24990,
    dueDate: new Date(Date.UTC(2026, 8, 1)),
    documentNumber: 'LS-20260829-A1B2C3',
  });

  it('gera uma linha digitável com 47 dígitos', () => {
    expect(boleto.digitableLineRaw).toHaveLength(47);
    expect(boleto.digitableLine.replace(/\D/g, '')).toHaveLength(47);
  });

  it('formata em cinco campos, como se digita no banco', () => {
    expect(boleto.digitableLine).toMatch(
      /^\d{5}\.\d{5} \d{5}\.\d{6} \d{5}\.\d{6} \d \d{14}$/,
    );
  });

  it('começa com o código do banco e o código da moeda', () => {
    expect(boleto.digitableLineRaw.startsWith('0019')).toBe(true);
  });

  it('carrega o valor em centavos nos dez últimos dígitos', () => {
    expect(boleto.digitableLineRaw.slice(-10)).toBe('0000024990');
  });

  it('carrega o fator de vencimento antes do valor', () => {
    const fator = String(dueDateFactor(new Date(Date.UTC(2026, 8, 1)))).padStart(4, '0');
    expect(boleto.digitableLineRaw.slice(33, 37)).toBe(fator);
  });

  it('cada campo tem dígito verificador módulo 10 correto', () => {
    const raw = boleto.digitableLineRaw;
    expect(mod10(raw.slice(0, 9))).toBe(Number(raw[9]));
    expect(mod10(raw.slice(10, 20))).toBe(Number(raw[20]));
    expect(mod10(raw.slice(21, 31))).toBe(Number(raw[31]));
  });

  it('é determinístico para o mesmo pedido', () => {
    const outra = buildBoleto({
      amountCents: 24990,
      dueDate: new Date(Date.UTC(2026, 8, 1)),
      documentNumber: 'LS-20260829-A1B2C3',
    });
    expect(outra.digitableLineRaw).toBe(boleto.digitableLineRaw);
  });

  it('muda quando o pedido muda', () => {
    const outra = buildBoleto({
      amountCents: 24990,
      dueDate: new Date(Date.UTC(2026, 8, 1)),
      documentNumber: 'LS-20260829-ZZZZZZ',
    });
    expect(outra.digitableLineRaw).not.toBe(boleto.digitableLineRaw);
  });
});

describe('isBusinessDay', () => {
  it('considera útil um dia de semana comum', () => {
    expect(isBusinessDay(new Date('2026-08-26T12:00:00.000Z'))).toBe(true);
  });

  it('não considera útil sábado nem domingo', () => {
    expect(isBusinessDay(new Date('2026-08-29T12:00:00.000Z'))).toBe(false);
    expect(isBusinessDay(new Date('2026-08-30T12:00:00.000Z'))).toBe(false);
  });

  it('não considera útil um feriado nacional', () => {
    expect(isBusinessDay(new Date('2026-09-07T12:00:00.000Z'))).toBe(false);
    expect(isBusinessDay(new Date('2026-11-20T12:00:00.000Z'))).toBe(false);
  });
});

describe('boletoDueDate', () => {
  const due = (iso: string) => boletoDueDate(new Date(iso)).toISOString().slice(0, 10);

  it('vence em 3 dias úteis', () => {
    expect(BOLETO_DUE_BUSINESS_DAYS).toBe(3);
    expect(due('2026-08-24T12:00:00.000Z')).toBe('2026-08-27');
  });

  it('pula o fim de semana', () => {
    expect(due('2026-08-27T12:00:00.000Z')).toBe('2026-09-01');
    expect(due('2026-08-29T12:00:00.000Z')).toBe('2026-09-02');
  });

  it('pula feriado nacional', () => {
    expect(due('2026-09-04T12:00:00.000Z')).toBe('2026-09-10');
  });

  it('preserva o horário da emissão', () => {
    expect(boletoDueDate(new Date('2026-08-24T15:30:00.000Z')).toISOString()).toBe(
      '2026-08-27T15:30:00.000Z',
    );
  });
});

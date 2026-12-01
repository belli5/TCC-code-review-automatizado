import { installmentOption, installmentOptions } from '../installments';

describe('installmentOptions', () => {
  it('limita as parcelas para nenhuma ficar abaixo de R$ 20', () => {
    expect(installmentOptions(6500).map((o) => o.count)).toEqual([1, 2, 3]);
    expect(installmentOptions(1000).map((o) => o.count)).toEqual([1]);
    expect(installmentOptions(100000)).toHaveLength(12);
  });

  it('até 6x divide o total sem juros', () => {
    expect(installmentOption(30000, 6)).toEqual({
      count: 6,
      installmentCents: 5000,
      totalCents: 30000,
      withInterest: false,
    });
  });

  it('acima de 6x usa a mesma tabela Price da API', () => {
    expect(installmentOption(100000, 12)).toEqual({
      count: 12,
      installmentCents: 9451,
      totalCents: 113412,
      withInterest: true,
    });
  });
});

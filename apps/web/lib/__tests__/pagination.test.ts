import { pageItems, rangeLabel } from '../pagination';

describe('pageItems', () => {
  it('mostra todas as páginas quando são poucas', () => {
    expect(pageItems(1, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(pageItems(4, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('resume o fim quando a página atual está no começo', () => {
    expect(pageItems(1, 20)).toEqual([1, 2, 'gap', 20]);
  });

  it('resume os dois lados quando a página atual está no meio', () => {
    expect(pageItems(10, 20)).toEqual([1, 'gap', 9, 10, 11, 'gap', 20]);
  });

  it('resume o começo quando a página atual está no fim', () => {
    expect(pageItems(20, 20)).toEqual([1, 'gap', 19, 20]);
  });

  it('mostra a página em vez de reticências quando só falta uma', () => {
    expect(pageItems(4, 20)).toEqual([1, 2, 3, 4, 5, 'gap', 20]);
  });
});

describe('rangeLabel', () => {
  it('mostra o intervalo de itens da página', () => {
    expect(rangeLabel(1, 9, 30)).toBe('1–9 de 30');
    expect(rangeLabel(2, 9, 30)).toBe('10–18 de 30');
  });

  it('corta o intervalo na última página', () => {
    expect(rangeLabel(4, 9, 30)).toBe('28–30 de 30');
  });

  it('lida com lista vazia', () => {
    expect(rangeLabel(1, 9, 0)).toBe('0 de 0');
  });
});

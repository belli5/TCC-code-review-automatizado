import { render, screen } from '@testing-library/react';
import { Footer } from '../Footer';

describe('Footer', () => {
  it('mostra o ano e o aviso de que a loja é de demonstração', () => {
    render(<Footer year={2026} />);

    expect(screen.getByText(/© 2026 Loja Simples/)).toBeInTheDocument();
    expect(screen.getByText(/nenhuma cobrança real é feita/)).toBeInTheDocument();
  });

  it('tem atalhos para os produtos e para os pedidos', () => {
    render(<Footer year={2026} />);

    expect(screen.getByRole('link', { name: 'Todos os produtos' })).toHaveAttribute('href', '/busca');
    expect(screen.getByRole('link', { name: 'Meus pedidos' })).toHaveAttribute(
      'href',
      '/meus-pedidos',
    );
  });
});

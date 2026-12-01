import { render, screen } from '@testing-library/react';
import NotFound from '../not-found';

describe('NotFound', () => {
  it('explica que a página não existe', () => {
    render(<NotFound />);

    expect(screen.getByRole('heading', { name: 'Página não encontrada' })).toBeInTheDocument();
  });

  it('oferece caminhos de volta para a loja', () => {
    render(<NotFound />);

    expect(screen.getByRole('link', { name: 'Voltar para o início' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'Ver todos os produtos' })).toHaveAttribute(
      'href',
      '/busca',
    );
  });
});

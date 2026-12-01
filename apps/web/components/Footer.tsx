import Link from 'next/link';

export function Footer({ year = new Date().getFullYear() }: { year?: number }) {
  return (
    <footer className="site-footer">
      <div className="container footer-inner">
        <nav className="footer-links" aria-label="Rodapé">
          <Link href="/busca">Todos os produtos</Link>
          <Link href="/meus-pedidos">Meus pedidos</Link>
        </nav>
        <p>
          © {year} Loja Simples — projeto de demonstração. Pagamentos, PIX e boletos são
          fictícios e nenhuma cobrança real é feita.
        </p>
      </div>
    </footer>
  );
}

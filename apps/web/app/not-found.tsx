import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="not-found">
      <p className="not-found-code">404</p>
      <h1>Página não encontrada</h1>
      <p className="muted">
        O endereço pode ter mudado ou o produto saiu da vitrine. Tente um destes caminhos:
      </p>
      <div className="not-found-actions">
        <Link href="/" className="button">
          Voltar para o início
        </Link>
        <Link href="/busca" className="button button-secondary">
          Ver todos os produtos
        </Link>
      </div>
    </div>
  );
}

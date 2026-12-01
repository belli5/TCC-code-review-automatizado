import Link from 'next/link';
import { pageItems } from '../lib/pagination';

interface PaginationProps {
  page: number;
  totalPages: number;
  hrefFor: (page: number) => string;
}

export function Pagination({ page, totalPages, hrefFor }: PaginationProps) {
  if (totalPages <= 1) return null;

  return (
    <nav className="pagination" aria-label="Paginação">
      {page > 1 ? (
        <Link href={hrefFor(page - 1)} className="page-link page-step" rel="prev">
          ‹ Anterior
        </Link>
      ) : (
        <span className="page-link page-step is-disabled" aria-disabled="true">
          ‹ Anterior
        </span>
      )}

      {pageItems(page, totalPages).map((item, index) =>
        item === 'gap' ? (
          <span key={`gap-${index}`} className="page-gap" aria-hidden="true">
            …
          </span>
        ) : (
          <Link
            key={item}
            href={hrefFor(item)}
            className={item === page ? 'page-link is-active' : 'page-link'}
            aria-current={item === page ? 'page' : undefined}
          >
            {item}
          </Link>
        ),
      )}

      {page < totalPages ? (
        <Link href={hrefFor(page + 1)} className="page-link page-step" rel="next">
          Próxima ›
        </Link>
      ) : (
        <span className="page-link page-step is-disabled" aria-disabled="true">
          Próxima ›
        </span>
      )}
    </nav>
  );
}

export function getVisiblePageNumbers(
  currentPage: number,
  totalPages: number,
): number[] {
  const pageCount = Math.max(1, totalPages);
  const visibleCount = Math.min(3, pageCount);
  const normalizedCurrentPage = Math.min(
    Math.max(1, currentPage),
    pageCount,
  );
  const firstPage = Math.max(
    1,
    Math.min(
      normalizedCurrentPage - Math.floor(visibleCount / 2),
      pageCount - visibleCount + 1,
    ),
  );

  return Array.from({ length: visibleCount }, (_, index) => firstPage + index);
}

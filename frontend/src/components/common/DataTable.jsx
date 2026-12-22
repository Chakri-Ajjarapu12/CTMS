import EmptyState from './EmptyState';
import './DataTable.css';

/**
 * Responsive data table contained within its own horizontal scroll region
 * so mobile screens never suffer page-level horizontal overflow.
 */
export function DataTable({
  columns = [],
  rows = [],
  rowKey = 'id',
  caption,
  emptyTitle = 'No records available',
  emptyDescription = 'Items will appear here once data is recorded.',
  emptyAction = null,
}) {
  if (!rows.length) {
    return (
      <EmptyState
        title={emptyTitle}
        description={emptyDescription}
        action={emptyAction}
      />
    );
  }

  return (
    <div className="ctms-table-wrap">
      <table className="ctms-table">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr>
            {columns.map((col) => (
              <th key={col.key} scope="col">
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const key =
              typeof rowKey === 'function' ? rowKey(row, index) : row[rowKey] ?? index;
            return (
              <tr key={key}>
                {columns.map((col) => (
                  <td key={col.key}>
                    {col.render ? col.render(row) : row[col.key] ?? '—'}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default DataTable;

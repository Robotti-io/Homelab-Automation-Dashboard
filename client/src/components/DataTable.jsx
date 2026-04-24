export default function DataTable({ columns, rows, emptyMessage = 'No records found.', rowKey }) {
  if (!rows.length) {
    return <div className="status-banner status-banner-neutral">{emptyMessage}</div>;
  }

  return (
    <div className="data-table overflow-x-auto">
      <table>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.header} className={column.headerClassName}>
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={rowKey ? rowKey(row, index) : index}>
              {columns.map((column) => (
                <td key={column.header} className={column.cellClassName}>
                  {column.render ? column.render(row, index) : row[column.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

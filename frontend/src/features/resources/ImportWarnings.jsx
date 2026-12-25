// Các ô sai trong file Excel: học sinh vẫn được nhập, ô đó để trống để bổ sung sau.
export default function ImportWarnings({ warnings = [], open = false }) {
  if (!warnings.length) return null;
  return (
    <details className="import-details" open={open}>
      <summary>{warnings.length} ô sai sẽ để trống, học sinh vẫn được nhập</summary>
      <ul>
        {warnings.map((item, index) => (
          <li key={index}>{`${item.sheet} · dòng ${item.rowNumber}: ${item.full_name} — ${item.reason}`}</li>
        ))}
      </ul>
    </details>
  );
}

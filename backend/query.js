// Ba cách đọc kết quả truy vấn; executor là db hoặc client trong một transaction.
export async function one(executor, sql, values = []) {
  const result = await executor.query(sql, values);
  return result.rows[0];
}

export async function many(executor, sql, values = []) {
  const result = await executor.query(sql, values);
  return result.rows;
}

export async function changed(executor, sql, values = []) {
  const result = await executor.query(sql, values);
  return (result.rowCount ?? result.affectedRows ?? result.rows.length) > 0;
}

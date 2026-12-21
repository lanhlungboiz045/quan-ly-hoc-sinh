import path from "node:path";
import { fileURLToPath } from "node:url";
import { hashPassword } from "./auth.js";
import { createDatabase, initializeDatabase } from "./db.js";
import { createStore } from "./store.js";

export async function seedAdmin(db, env = process.env) {
  const username = env.INITIAL_ADMIN_USERNAME?.trim();
  const password = env.INITIAL_ADMIN_PASSWORD;
  const displayName = env.INITIAL_ADMIN_NAME?.trim() || "Quản trị viên";
  if (!username || !password) throw new Error("Cần khai báo INITIAL_ADMIN_USERNAME và INITIAL_ADMIN_PASSWORD.");
  if (username.length < 3 || password.length < 10) throw new Error("Tên đăng nhập cần ít nhất 3 ký tự, mật khẩu quản trị cần ít nhất 10 ký tự.");
  if (await createStore(db).findUserByUsername(username)) throw new Error("Tên đăng nhập đã tồn tại.");
  const credentials = await hashPassword(password);
  return createStore(db).createUser({ username, displayName, passwordHash: credentials.hash, passwordSalt: credentials.salt, role: "ADMIN" });
}

const invokedPath = process.argv[1] && path.resolve(process.argv[1]);
const modulePath = fileURLToPath(import.meta.url);
if (invokedPath === modulePath) {
  const db = createDatabase();
  try {
    await initializeDatabase(db);
    const user = await seedAdmin(db);
    console.log(`Đã tạo quản trị viên: ${user.username}`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    await db.end();
  }
}

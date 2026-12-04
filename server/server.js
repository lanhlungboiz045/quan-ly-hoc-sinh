import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.js";
import { createDatabase } from "./db.js";

const dirname = path.dirname(fileURLToPath(import.meta.url));
const db = createDatabase(path.join(dirname, "data.sqlite"));
const app = createApp(db);
const port = Number(process.env.PORT) || 3001;

app.listen(port, () => console.log(`Student API listening on http://localhost:${port}`));

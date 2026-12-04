# Student Directory MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build local Vietnamese web app for one teacher to list, create, find, update, and delete students.

**Architecture:** `client/` is React SPA that consumes Express JSON endpoints. `server/` owns SQLite schema and CRUD handlers; frontend never accesses database directly. SQLite file persists in `server/data.sqlite`.

**Tech Stack:** React, Vite, Express, SQLite (`better-sqlite3`), Node.js built-in test runner.

**Spec:** `docs/superpowers/specs/2026-12-04-student-directory-design.md`

## Global Constraints

- One teacher, one local machine; no auth, cloud sync, or deployment.
- Vietnamese interface.
- Use only React, Express, and required SQLite driver beyond platform tooling.
- `full_name` required; `date_of_birth`, `parent_phone`, `address`, `notes` optional.
- No scope for multiple classes, attendance, fees, reporting, or automated backups.

## Review Focus

- Empty or whitespace-only `full_name` returns 400; test in Task 2.
- URL-encoded query with Vietnamese text finds matching name; test in Task 2.
- Search cannot alter stored records; test in Task 2.
- Unknown `id` on update/delete returns 404; test in Task 2.
- Browser error from API remains visible and keeps entered form values; test in Task 3.

---

## File Structure

- `server/db.js`: creates schema and opens database.
- `server/app.js`: Express application factory and student endpoints.
- `server/server.js`: production local-server entrypoint.
- `server/test/app.test.js`: API tests with temporary database.
- `client/src/api.js`: fetch wrapper for student endpoints.
- `client/src/App.jsx`: screen state, list, search, form, delete confirmation.
- `client/src/App.css`: responsive accessible layout and form styles.
- `client/src/main.jsx`: React bootstrap.
- `client/src/App.test.jsx`: UI behavior tests, if Vite template test tooling supports it; otherwise browser smoke checklist in Task 3.

### Task 1: Project setup and database layer

**Files:**
- Create: `package.json`
- Create: `server/package.json`
- Create: `server/db.js`
- Create: `server/server.js`
- Create: `client/package.json`
- Create: `client/vite.config.js`
- Create: `client/index.html`
- Create: `client/src/main.jsx`

**Interfaces:**
- Produces: `createDatabase(filename: string): Database` exported by `server/db.js`.
- Produces: `npm run dev` starts Express and Vite concurrently or documents two terminal commands; `npm test` executes server tests.

- [ ] **Step 1: Create root and package manifests**

Define `dev`, `start`, `test`, `dev:server`, `dev:client`, and `build` scripts. Pin compatible React/Vite, Express, `better-sqlite3`; use Node built-in test runner.

- [ ] **Step 2: Create database test**

Create `server/test/db.test.js` asserting a temporary database opened by `createDatabase()` has `students` fields `id`, `full_name`, `date_of_birth`, `parent_phone`, `address`, `notes`, `created_at`.

- [ ] **Step 3: Run database test to verify it fails**

Run: `npm test --workspace server -- --test-name-pattern="creates students schema"`
Expected: FAIL because `server/db.js` does not exist.

- [ ] **Step 4: Implement `createDatabase(filename: string): Database` in `server/db.js`**

Create `students` table. `id` autoincrements; `full_name` is nonempty after trim; `created_at` defaults to current timestamp.

- [ ] **Step 5: Implement `server/server.js`**

Open `server/data.sqlite`, create app from Task 2 interface once available, and listen on `PORT` or `3001`.

- [ ] **Step 6: Run database test to verify it passes**

Run: `npm test --workspace server -- --test-name-pattern="creates students schema"`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add package.json server client
git commit -m "chore: set up student directory app"
```

### Task 2: Express student API

**Files:**
- Create: `server/app.js`
- Create: `server/test/app.test.js`
- Modify: `server/server.js`

**Interfaces:**
- Consumes: `createDatabase(filename: string): Database` from `server/db.js`.
- Produces: `createApp(db: Database): Express` from `server/app.js`.
- Produces: `GET /api/students?q=`, `POST /api/students`, `PUT /api/students/:id`, `DELETE /api/students/:id`.

- [ ] **Step 1: Write failing API tests**

Create tests for:
```js
POST /api/students { full_name: "Nguyễn Minh An", parent_phone: "0901234567" }
// 201 and returned row contains generated id and exact fields

GET /api/students?q=Minh
// 200 and returns matching rows

PUT /api/students/:id { full_name: "Nguyễn Minh Anh" }
// 200 and updated name returned

DELETE /api/students/:id
// 204; subsequent GET does not contain row
```
Also test blank `full_name` gives 400, Vietnamese query finds a record, and unknown update/delete gives 404.

- [ ] **Step 2: Run API tests to verify they fail**

Run: `npm test --workspace server -- server/test/app.test.js`
Expected: FAIL because `createApp` does not exist.

- [ ] **Step 3: Implement `createApp(db: Database): Express` in `server/app.js`**

Use `express.json()`. Normalize accepted body fields, trim `full_name`, use parameterized SQLite statements, return created/updated row as JSON. For `q`, use parameterized case-insensitive `LIKE` against `full_name` and `parent_phone`, ordered by `full_name` then `id`.

- [ ] **Step 4: Wire `createApp` into `server/server.js`**

Call `createApp(createDatabase(databasePath))` before `listen`.

- [ ] **Step 5: Run API tests to verify they pass**

Run: `npm test --workspace server -- server/test/app.test.js`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add server
git commit -m "feat: add student CRUD API"
```

### Task 3: React student directory UI

**Files:**
- Create: `client/src/api.js`
- Create: `client/src/App.jsx`
- Create: `client/src/App.css`
- Modify: `client/src/main.jsx`
- Modify: `client/vite.config.js`
- Modify: `README.md`

**Interfaces:**
- Consumes: API endpoints from Task 2.
- Produces: browser app with searchable student table and create/edit dialog.

- [ ] **Step 1: Write failing API-client test or manual smoke specification**

If test runner configured, assert `listStudents("Minh")` calls `GET /api/students?q=Minh` and rejects non-OK responses. Otherwise record smoke cases in `README.md`: load empty list, create student, search, edit, delete, validation/error display.

- [ ] **Step 2: Run client test or inspect smoke specification before implementation**

Run client test command when configured; otherwise confirm each smoke case has no UI implementation yet.
Expected: failing test or incomplete checklist.

- [ ] **Step 3: Implement client API functions in `client/src/api.js`**

Export `listStudents(query)`, `createStudent(payload)`, `updateStudent(id, payload)`, `deleteStudent(id)`. Throw API error message on non-OK response.

- [ ] **Step 4: Implement `App` in `client/src/App.jsx`**

Render title, add button, debounced or submit-driven search input, table, empty state, loading state, error alert. Use accessible form dialog for create/edit with all six student fields, required `full_name`, retained state after API error, and confirmation before delete.

- [ ] **Step 5: Implement styles in `client/src/App.css` and API proxy in `client/vite.config.js`**

Add responsive table overflow, visible focus styles, error contrast, and Vite `/api` proxy to `http://localhost:3001`.

- [ ] **Step 6: Document installation and use in `README.md`**

State Node version, install command, development commands, test command, and SQLite data-file location.

- [ ] **Step 7: Run verification**

Run: `npm test && npm run build`
Expected: all server tests pass and React production build succeeds.

- [ ] **Step 8: Browser smoke test**

Run server and client, then verify: create `Nguyễn Minh An`, search `Minh`, edit name, delete after confirmation, reload retains data.

- [ ] **Step 9: Commit**

```bash
git add client README.md
git commit -m "feat: add student directory interface"
```

## Self-Review

- **Spec coverage:** Tasks 1–3 cover local SQLite persistence, REST API, Vietnamese list/search/create/update/delete UI, required name, optional fields, errors, empty state, delete confirmation, tests, build, and docs. Excluded scope remains excluded.
- **Step scan:** Each test/code/check step names concrete file, command, result, or interface.
- **Type consistency:** `createDatabase(filename)` feeds `createApp(db)`; endpoint names match API client names.
- **Review Focus:** Blank name, Vietnamese query, immutable search, missing IDs, and API failure/retained form state each map to Task 2 or 3.
- **Proportion:** Three independently testable tasks; no unnecessary authentication, abstraction, cloud, or backup system.

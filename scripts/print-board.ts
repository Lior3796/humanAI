/**
 * Prints the seeded "שיווק Q1" board (columns -> cards) so it can be compared
 * with design/screenshots/05-board-kanban.png. Run: `pnpm db:board`.
 */
import postgres from "postgres";

import { formatBoard, loadBoard } from "../db/board";

const url =
  process.env.DATABASE_URL ??
  "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const PROJECT_ID = "20000000-0000-4000-8000-000000000001";

async function main() {
  const sql = postgres(url, { prepare: false });
  try {
    console.log(formatBoard(await loadBoard(sql, PROJECT_ID)));
  } finally {
    await sql.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

import EmbeddedPostgres from "embedded-postgres";
import fs from "node:fs";

const dir = "./.pgdata";
const pg = new EmbeddedPostgres({
  databaseDir: dir,
  user: "postgres",
  password: "postgres",
  port: 5432,
  persistent: true,
  autoRehydrateSymlinks: true,
});

if (!fs.existsSync(dir + "/PG_VERSION")) {
  console.log("Initialising database cluster...");
  await pg.initialise();
}

await pg.start();
console.log("Postgres started on 127.0.0.1:5432");

try {
  await pg.createDatabase("app_db");
  console.log("Created database app_db");
} catch {
  console.log("Database app_db already exists");
}

const stop = async () => {
  await pg.stop();
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

// Keep the process alive while Postgres runs.
setInterval(() => {}, 1 << 30);

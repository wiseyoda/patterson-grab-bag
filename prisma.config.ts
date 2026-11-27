import { existsSync } from "node:fs";

import { defineConfig } from "prisma/config";

// The Prisma CLI does not read env files on its own. Load them in the same order Next.js does so
// `prisma migrate` and the app always agree on which database they are talking to. Variables that
// are already set (CI, Vercel, an inline `DATABASE_URL=… pnpm db:migrate`) win.
for (const file of [".env.local", ".env"]) {
  if (existsSync(file)) process.loadEnvFile(file);
}

// Same rule as src/server/env.ts: with nothing configured, use the local database from
// compose.yaml. The CLI can therefore never migrate a real database by accident; that takes an
// explicit DATABASE_URL.
const LOCAL_DATABASE_URL = "postgresql://grab_bag:grab_bag@127.0.0.1:5547/grab_bag";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: process.env.DATABASE_URL ?? LOCAL_DATABASE_URL,
  },
});

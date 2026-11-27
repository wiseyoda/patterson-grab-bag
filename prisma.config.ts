import { existsSync } from "node:fs";

import { defineConfig } from "prisma/config";

// The Prisma CLI does not read env files on its own. Load them in the same order Next.js does so
// `prisma migrate` and the app always agree on which database they are talking to. Variables that
// are already set (CI, Vercel, an inline `DATABASE_URL=… pnpm db:migrate`) win.
for (const file of [".env.local", ".env"]) {
  if (existsSync(file)) process.loadEnvFile(file);
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    // One variable, on purpose: the CLI migrates exactly the database the app would use, and
    // nothing else. Not validated here because `prisma generate` runs on install, before any
    // database exists.
    url: process.env.DATABASE_URL ?? "",
  },
});

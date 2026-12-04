import { defineConfig } from "prisma/config";

// With nothing configured, use the local database from compose.yaml: the same rule as
// src/server/env.ts.
const LOCAL_DATABASE_URL = "postgresql://grab_bag:grab_bag@127.0.0.1:5547/grab_bag";

// Env files are deliberately not loaded here. A `.env.local` can hold a production connection
// string without anyone remembering it does (`vercel env pull` writes one), and a bare
// `pnpm db:migrate` must never be able to reach it. To migrate anything but the local database,
// name it on the command line: `DATABASE_URL=… pnpm db:migrate`.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: process.env.DATABASE_URL ?? LOCAL_DATABASE_URL,
  },
});

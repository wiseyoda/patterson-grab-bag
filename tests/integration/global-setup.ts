import { migrate, recreateDatabase } from "./database";

export const TEST_DATABASE = "grab_bag_test";

/** Builds a fresh, fully migrated database once per test run. */
export default async function setup(): Promise<void> {
  const url = await recreateDatabase(TEST_DATABASE);
  await migrate(url);
}

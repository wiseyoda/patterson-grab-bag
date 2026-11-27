/**
 * Builds a fresh, migrated database for the browser tests, separate from the integration
 * suite's. Run by Playwright's `webServer` command just before the app starts, because the
 * server has to find its database the moment it boots.
 */
import { migrate, recreateDatabase } from "../integration/database";

const url = await recreateDatabase("grab_bag_e2e");
await migrate(url);

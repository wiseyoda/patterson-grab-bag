import "server-only";

import type { Route } from "next";

import { env, type Env } from "./env";

/**
 * The deployment's public origin, without a trailing slash. Links in emails, share messages and
 * the OAuth redirect are all built from this, never from request headers, so a forged `Host`
 * header cannot redirect them.
 *
 * Order: explicit `APP_URL`, then Vercel's production domain, then the preview deployment's
 * domain, then localhost for development.
 */
export function appUrl(config: Env = env()): string {
  if (config.APP_URL) return config.APP_URL;
  if (config.VERCEL_ENV === "production" && config.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${config.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  if (config.VERCEL_URL) return `https://${config.VERCEL_URL}`;
  return `http://localhost:${config.PORT ?? "3000"}`;
}

export const adminPath = (adminToken: string) => `/admin/${adminToken}` as Route;
export const revealPath = (accessToken: string) => `/reveal/${accessToken}` as Route;

export const adminUrl = (adminToken: string): string => `${appUrl()}${adminPath(adminToken)}`;
export const revealUrl = (accessToken: string): string => `${appUrl()}${revealPath(accessToken)}`;

/**
 * Where Google sends the organizer back after they approve Gmail access. This exact URL must be
 * listed under "Authorized redirect URIs" on the Google OAuth client.
 */
export const GMAIL_CALLBACK_PATH = "/api/auth/gmail/callback";
export const gmailCallbackUrl = (): string => `${appUrl()}${GMAIL_CALLBACK_PATH}`;

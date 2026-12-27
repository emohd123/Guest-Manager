import type { Instrumentation } from "next";

/** Starts with the website's server: everything the code reports as an error is also sent to the outside problem list. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") (await import("@/server/monitor/catch-errors")).catchErrors();
}

/** Errors nobody handled. */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME === "nodejs") await (await import("@/server/monitor/catch-errors")).requestFailed(error, request.path, context.routePath);
};

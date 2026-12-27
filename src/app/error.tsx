"use client";

import { useEffect } from "react";
import { reportProblem } from "@/components/layout/problem-reporter";
import { ProblemPage } from "@/components/layout/problem-page";

/** Shown instead of a broken page. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  // Errors with a digest happened on the server, which has reported them already.
  useEffect(() => { if (!error.digest) reportProblem("crash", error.message, error.stack); }, [error]);
  return <ProblemPage onRetry={reset} />;
}

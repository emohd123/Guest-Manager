"use client";

import { useEffect } from "react";
import { reportProblem } from "@/components/layout/problem-reporter";
import { ProblemPage } from "@/components/layout/problem-page";

/** Shown when even the page around the content broke. */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => { if (!error.digest) reportProblem("crash", error.message, error.stack); }, [error]);
  return (
    <html lang="en">
      <body style={{ margin: 0 }}><ProblemPage onRetry={() => window.location.reload()} /></body>
    </html>
  );
}

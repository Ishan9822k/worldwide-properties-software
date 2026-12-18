"use client";
import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button, buttonClass, Card } from "@/components/ui";

export function RouteError({ error, retry, homeHref = "/" }: { error: unknown; retry: () => void; homeHref?: string }) {
  useEffect(() => {
    console.error("[route-error]", error);
  }, [error]);

  return (
    <div className="flex min-h-[50vh] items-center justify-center px-4 py-12">
      <Card className="w-full max-w-md p-6 text-center">
        <div className="mx-auto mb-3 grid size-12 place-items-center rounded-full bg-danger-soft text-danger">
          <AlertTriangle className="size-6" />
        </div>
        <h1 className="text-xl font-semibold">Unable to load this page</h1>
        <p className="mt-1 text-sm text-muted">Something interrupted loading this screen. Try again or return to sign in.</p>
        <div className="mt-5 flex justify-center gap-2">
          <Button type="button" onClick={() => retry()}>
            <RotateCcw className="size-4" /> Try again
          </Button>
          <Link href={homeHref} className={buttonClass({ variant: "outline" })}>Go home</Link>
        </div>
      </Card>
    </div>
  );
}

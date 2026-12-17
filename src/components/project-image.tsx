"use client";
import { useActionState, useTransition } from "react";
import { Button, Card } from "./ui";
import { removeProjectImageAction, setProjectImageAction } from "@/app/admin/actions";
import type { ActionResult } from "@/lib/action";

export function ProjectImage({ projectId, name, url, canWrite }: { projectId: string; name: string; url: string | null; canWrite: boolean }) {
  const [state, run, pending] = useActionState<ActionResult | null, FormData>((_p, f) => setProjectImageAction(projectId, null, f), null);
  const [removing, startRemove] = useTransition();
  if (!url && !canWrite) return null;
  return (
    <Card className="mb-6 overflow-hidden">
      {url && /* eslint-disable-next-line @next/next/no-img-element */ <img src={url} alt={`${name} photo`} className="h-56 w-full object-cover sm:h-72" />}
      {canWrite && (
        <div className="flex flex-wrap items-center gap-3 p-4">
          <form action={run} className="flex flex-wrap items-center gap-3">
            <input type="file" name="image" accept="image/jpeg,image/png,image/webp" required aria-label="Project photo" className="text-sm file:mr-3 file:rounded-lg file:border file:border-border file:bg-surface-2 file:px-3 file:py-1.5" />
            <Button type="submit" size="sm" disabled={pending}>{pending ? "Uploading…" : url ? "Replace photo" : "Upload photo"}</Button>
          </form>
          {url && <Button size="sm" variant="outline" disabled={removing} onClick={() => startRemove(async () => { await removeProjectImageAction(projectId); })}>Remove</Button>}
          {state && !state.ok && <p role="alert" className="w-full text-sm text-danger">{state.error}</p>}
          {state?.ok && <p role="status" className="w-full text-sm text-success">Photo saved.</p>}
          <p className="w-full text-xs text-muted">JPG, PNG or WebP, up to 3 MB.</p>
        </div>
      )}
    </Card>
  );
}

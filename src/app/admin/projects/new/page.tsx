import { Card, Input, PageHeader, Select, Textarea } from "@/components/ui";
import { ActionForm, FormField } from "@/components/action-form";
import { requireSession } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { redirect } from "next/navigation";
import { createProjectAction } from "../../actions";

export const metadata = { title: "New project" };

export default async function NewProject() {
  const s = await requireSession({ staff: true });
  if (!can(s.role, "inventory.write")) redirect("/admin/projects");
  return (
    <>
      <PageHeader title="New project" subtitle="You can add units after creating the project." />
      <Card className="max-w-2xl p-6">
        <ActionForm action={createProjectAction} submitLabel="Create project">
                      <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2"><FormField label="Project name" name="name"><Input name="name" required placeholder="Green Valley Enclave" /></FormField></div>
              <FormField label="Type" name="type"><Select name="type" defaultValue="plots"><option value="plots">Plots</option><option value="flats">Flats</option><option value="villas">Villas</option><option value="mixed">Mixed</option></Select></FormField>
              <FormField label="Status" name="status"><Select name="status" defaultValue="ongoing"><option value="upcoming">Upcoming</option><option value="ongoing">Ongoing</option><option value="completed">Completed</option></Select></FormField>
              <FormField label="City" name="city"><Input name="city" placeholder="Pune" /></FormField>
              <FormField label="Location / locality" name="location"><Input name="location" placeholder="Hinjewadi Phase 3" /></FormField>
              <div className="sm:col-span-2"><FormField label="Photo (optional)" name="image" hint="JPG, PNG or WebP, up to 3 MB. Shown on the project card."><input type="file" name="image" accept="image/jpeg,image/png,image/webp" className="text-sm file:mr-3 file:rounded-lg file:border file:border-border file:bg-surface-2 file:px-3 file:py-1.5" /></FormField></div>
              <div className="sm:col-span-2"><FormField label="Description" name="description"><Textarea name="description" /></FormField></div>
            </div>
        </ActionForm>
      </Card>
    </>
  );
}

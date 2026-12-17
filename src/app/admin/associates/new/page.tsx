import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { CreateAssociateForm } from "@/components/commission-ui";
import { associateSelect } from "@/data/associates";
import { requireSession } from "@/lib/auth";
import { can } from "@/lib/rbac";

export const metadata = { title: "Add associate" };
export const dynamic = "force-dynamic";

export default async function NewAssociate() {
  const s = await requireSession({ staff: true });
  if (!can(s.role, "associates.manage")) redirect("/admin");
  return (<><PageHeader title="Add associate" subtitle="Creates their login and KYC profile. Bank details are encrypted at rest." /><CreateAssociateForm associates={await associateSelect()} /></>);
}

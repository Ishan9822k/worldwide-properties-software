import { AddCustomerForm } from "@/components/portal-ui";
export const metadata = { title: "Add customer" };
export default function NewCustomer() {
  return (<><h1 className="mb-6 text-3xl font-semibold">Add customer</h1><AddCustomerForm /></>);
}

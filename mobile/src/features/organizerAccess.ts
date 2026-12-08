import type { AccountSummary } from "../api/nativeCustomer";
// UI visibility only. Every organiser API must independently recheck the role.
export function hasOrganizerAccess(data: AccountSummary | null) {
  const access = data?.adminAccess;
  return Boolean(access?.companyId && access.customerCompanyId && access.readOnly);
}

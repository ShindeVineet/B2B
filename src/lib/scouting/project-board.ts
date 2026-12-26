export const outcomes = [
  "High",
  "Medium",
  "Low",
  "Not Interested",
  "No contact",
  "Access restricted",
];
export const onHold = (stage: string) =>
  ["Withdrawn", "Revoked"].includes(stage);
export type Site = {
  id: string;
  name: string;
  builder: string;
  stage: string;
  locality: string;
  pin: string;
  lat: number;
  lng: number;
  owner: string | null;
  code: string;
  zone: string;
  interest?: string | null;
  due?: string;
  contacts: number;
};
export function dueNow(site: Site, today: string) {
  return !!site.due && site.due <= today;
}
export const eligibleRoles = [
  "super_admin",
  "b2b_head",
  "regional_manager",
  "store_associate",
  "ground_rep",
] as const;

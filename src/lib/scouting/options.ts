export const SCOUTING_OPTIONS = {
  projectTypes: ["New Villa / Independent House", "New Flat / Apartment", "New Commercial Space / Café", "Renovation: Villa / Independent House", "Renovation: Flat / Apartment", "Renovation: Commercial Space", "Construction for Rental Purpose", "Others"],
  projectSizes: ["To be confirmed", "Below 1,000 sq. ft.", "1,000–2,000 sq. ft.", "2,000–3,000 sq. ft.", "3,000–5,000 sq. ft.", "Above 5,000 sq. ft."],
  projectStages: ["Planning / Drawing", "Under Construction", "Flooring / Finishing", "Ready to Move", "Others"],
  requirementTimes: ["Immediate (≤15 days)", "15–30 Days", "1–3 Months", "3–6 Months", "6+ Months"],
} as const;
export type ScoutingPayload = {
  phone_no: string; decision_maker_name: string; project_name?: string; google_map_link: string;
  pincode?: string; store_id?: string;
};

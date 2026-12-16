export const SCOUTING_OPTIONS = {
  projectTypes: ["New Villa / Independent House", "New Flat / Apartment", "New Commercial Space / Café", "Renovation: Villa / Independent House", "Renovation: Flat / Apartment", "Renovation: Commercial Space", "Construction for Rental Purpose", "Others"],
  projectSizes: ["To be confirmed", "Below 1,000 sq. ft.", "1,000–2,000 sq. ft.", "2,000–3,000 sq. ft.", "3,000–5,000 sq. ft.", "Above 5,000 sq. ft."],
  projectStages: ["Planning / Drawing", "Under Construction", "Flooring / Finishing", "Ready to Move", "Others"],
  requirementTimes: ["Immediate (≤15 days)", "15–30 Days", "1–3 Months", "3–6 Months", "6+ Months"],
  rooms: ["Bedroom", "Bathroom", "Kitchen", "Living Room", "Parking Area", "Balcony", "Bar Unit", "Pooja Room", "Verandah", "Foyer", "Garden Pathway", "Staircase", "Swimming Pool", "Terrace", "Wall Elevation", "Shower", "Corridors", "Feature Walls", "TV Unit", "Driveway", "Pool Deck", "Shower Cubicle", "Pool Area", "Access Pathway"],
  visitors: ["Family", "Individual", "Friends", "Architect / Designer", "Contractor", "Others"],
  discoverySources: ["On the way", "Referral", "Social media", "Website", "Advertisement", "Others"],
  firstDiscoverySources: ["Google Search", "Instagram", "Facebook", "YouTube", "Referral", "Walk-in", "Others"],
  socialSources: ["Instagram", "Facebook", "YouTube", "LinkedIn", "Other", "None"],
} as const;
export type ScoutingPayload = {
  phone_no: string; decision_maker_name: string; project_name?: string; google_map_link: string;
  project_type: string; project_size: string; project_stage: string; requirement_time: string;
  rooms: string[]; pincode?: string; current_residential_locality: string; who_all_visited: string;
  partner_involved: boolean; hotness: "Hot" | "Warm" | "Cold"; heard_about_business: string;
  first_discovery_source: string; visited_website_before_visit: "Yes" | "No" | "Not Sure";
  social_media_source: string; additional_notes?: string; store_id?: string;
};

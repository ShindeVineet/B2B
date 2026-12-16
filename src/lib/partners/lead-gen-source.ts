export const LEAD_GEN_SOURCES = [
  "GT Direct",
  "EC Walk-In (Direct)",
  "EC Walk-In (GT 1st Touch)",
  "Caller (Direct - CDT)",
  "Caller (GT 1st Touch)",
  "Direct wSoft Group -> KAM Activation Walk-in",
  "Referral",
  "Caller (Direct - Others)",
  "Till June",
  "Others",
] satisfies readonly string[];
const LEGACY_SOURCES = [
  "On Ground Direct Convert",
  "CDT",
  "LinkedIN ADS",
  "Walk in (Direct)",
  "Walk in (On Ground)",
  "Nurturing",
  "Other",
] as const;
export function leadGenSource(raw: Record<string, unknown>) {
  const selected = Array.isArray(raw.lead_gen_source)
    ? raw.lead_gen_source
    : typeof raw.lead_gen_source === "string"
      ? raw.lead_gen_source.split(",").map(value => value.trim()).filter(Boolean)
      : [];
  const normalized = selected.map(value => value === "Other" ? "Others" : value);
  const unique = [...new Set(normalized)];
  if (!unique.length || unique.some(value => !LEAD_GEN_SOURCES.includes(value as (typeof LEAD_GEN_SOURCES)[number]) && !LEGACY_SOURCES.includes(value as (typeof LEGACY_SOURCES)[number])))
    throw new RangeError("Choose at least one onboarding source");
  const other =
    typeof raw.lead_gen_source_other === "string"
      ? raw.lead_gen_source_other.trim()
      : "";
  if (unique.includes("Others") && (!other || other.length > 1000))
    throw new RangeError(
      "Describe the other onboarding source (up to 1,000 characters)",
    );
  return {
    // Keep the existing column backward-compatible while allowing multiple tags.
    lead_gen_source: unique.join(", "),
    lead_gen_source_other: unique.includes("Others") ? other : null,
  };
}

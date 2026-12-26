import { RequestError } from "@/lib/phase5/http";
const required = [
  "project_type",
  "project_size",
  "project_stage",
  "requirement_time",
  "current_residential_locality",
  "hotness",
];
export function scoutingAnswers(body: Record<string, unknown>) {
  if (!body || typeof body !== "object")
    throw new RequestError("Provide consultation answers");
  for (const key of required)
    if (typeof body[key] !== "string" || !body[key].trim())
      throw new RequestError(key.replaceAll("_", " ") + " is required");
  if (typeof body.partner_involved !== "boolean")
    throw new RequestError("Choose whether a partner was involved");
  if (typeof body.samples_required !== "boolean")
    throw new RequestError("Choose whether samples are required");
  if (
    body.samples_required &&
    (typeof body.sample_notes !== "string" || !body.sample_notes.trim())
  )
    throw new RequestError("Describe the required samples");
  return Object.fromEntries(
    [
      ...required,
      "partner_involved",
      "samples_required",
      "additional_notes",
      "decision_maker_name",
      ...(body.samples_required ? ["sample_notes"] : []),
    ]
      .filter(
        (k) => typeof body[k] === "string" || typeof body[k] === "boolean",
      )
      .map((k) => [k, body[k]]),
  );
}

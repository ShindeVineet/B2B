"use client";
import { LEAD_GEN_SOURCES } from "@/lib/partners/lead-gen-source";
export function LeadGenSource({
  value,
  other,
  onChange,
  onOther,
}: {
  value: string;
  other: string;
  onChange: (v: string) => void;
  onOther: (v: string) => void;
}) {
  return (
    <div className="space-y-3 w-full">
      <label className="block text-sm font-semibold">
        Onboarding source(s) *
        <span className="block border rounded-lg p-3 w-full mt-1 space-y-2">
          <span className="block text-xs font-normal text-slate-500">Select every person or channel involved in this onboarding.</span>
          {LEAD_GEN_SOURCES.map((s) => {
            const selected = value.split(",").map(item => item.trim()).filter(Boolean).includes(s);
            return <label key={s} className="flex items-start gap-2 font-normal">
              <input type="checkbox" checked={selected} onChange={() => {
                const values = value.split(",").map(item => item.trim()).filter(Boolean);
                onChange((selected ? values.filter(item => item !== s) : [...values, s]).join(", "));
              }} />
              <span>{s}</span>
            </label>;
          })}
        </span>
      </label>
      {value.split(",").map(item => item.trim()).includes("Others") && (
        <label className="block text-sm font-semibold">
          Other source *
          <input
            required
            maxLength={1000}
            className="block border rounded-lg p-3 w-full mt-1"
            value={other}
            onChange={(e) => onOther(e.target.value)}
          />
        </label>
      )}
    </div>
  );
}

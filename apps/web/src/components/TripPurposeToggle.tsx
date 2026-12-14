import { Briefcase, Check, User } from "lucide-react";
import { TRIP_PURPOSES, type TripPurpose } from "@/lib/trip-purpose";

/** Uber-style Personal / Business profile picker. */
export default function TripPurposeToggle({
  value,
  onChange,
}: {
  value: string | null | undefined;
  onChange: (value: TripPurpose) => void;
}) {
  return (
    <div role="radiogroup" aria-label="Trip purpose" className="grid grid-cols-2 gap-2.5">
      {TRIP_PURPOSES.map((p) => {
        const selected = value === p.value;
        const Icon = p.value === "BUSINESS" ? Briefcase : User;
        return (
          <button
            key={p.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(p.value)}
            className={`flex min-h-12 items-center gap-2.5 rounded-lg border px-3 text-left transition-colors ${
              selected ? "border-gray-900 bg-gray-50" : "border-gray-200 hover:bg-gray-50"
            }`}
          >
            <span
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                selected ? "bg-gray-900 text-white" : "bg-gray-100 text-gray-500"
              }`}
            >
              <Icon className="h-4 w-4" strokeWidth={2} />
            </span>
            <span className="text-[13px] font-semibold text-gray-900">{p.label}</span>
            {selected && <Check className="ml-auto h-4 w-4 text-gray-900" strokeWidth={2.5} />}
          </button>
        );
      })}
    </div>
  );
}

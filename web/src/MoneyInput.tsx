import { useState } from "react";
import { parseAmount } from "../../core/csv.ts";

interface Props {
  label: string;
  value: number | null;
  /** `money` reads pounds and pence, `count` reads whole numbers. */
  kind: "money" | "count";
  save: (value: number | null) => Promise<void>;
}

/** A table cell you can type in. Saves on Enter or when you leave it, and puts the old value back on Escape. */
export function EditCell({ label, value, kind, save }: Props) {
  const shown = value === null ? "" : kind === "money" ? (value / 100).toFixed(2) : String(value);
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState("");

  const finish = async () => {
    if (draft === null || draft.trim() === shown) return setDraft(null);
    const text = draft.trim();
    const next =
      text === "" ? null : kind === "money" ? parseAmount(text) : /^\d{1,8}$/.test(text) ? Number(text) : NaN;
    if (text !== "" && (next === null || Number.isNaN(next) || next < 0)) {
      return setError(kind === "money" ? "Use an amount like 3.85" : "Use a whole number");
    }
    try {
      await save(next);
      setDraft(null);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <span className="edit">
      <input
        aria-label={label}
        aria-invalid={error ? true : undefined}
        inputMode={kind === "money" ? "decimal" : "numeric"}
        placeholder="Add"
        value={draft ?? shown}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => void finish()}
        onKeyDown={(e) => {
          if (e.key === "Enter") void finish();
          if (e.key === "Escape") {
            setDraft(null);
            setError("");
          }
        }}
      />
      {error && <small className="error">{error}</small>}
    </span>
  );
}

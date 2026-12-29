import { useState } from "react";
import type { ImportResult } from "../../../core/contract.ts";
import { FIELDS, preview, readSales, type DateOrder, type Field, type Preview } from "../../../core/csv.ts";
import type { PageProps } from "../App.tsx";
import { count, longDay, useMoney } from "../format.ts";

interface Picked extends Preview {
  name: string;
  csv: string;
}
const fields = Object.keys(FIELDS) as Field[];

export function Import({ api, changed }: PageProps) {
  const money = useMoney();
  const [file, setFile] = useState<Picked | null>(null);
  const [dateOrder, setDateOrder] = useState<DateOrder>("dmy");
  const [channel, setChannel] = useState("eBay");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function pick(chosen: File | undefined) {
    if (!chosen) return;
    setResult(null);
    if (chosen.size > 10_000_000) return setError("The file is over 10 MB. Split it into shorter periods");
    const csv = await chosen.text();
    const found = preview(csv);
    if (found.rows === 0) return setError("This doesn't look like a CSV file with orders in it");
    setError("");
    setFile({ ...found, name: chosen.name, csv });
    setDateOrder(found.dateOrder ?? "dmy");
  }
  async function save() {
    if (!file) return;
    setSaving(true);
    try {
      setResult(await api.importSales({ csv: file.csv, mapping: file.mapping, dateOrder, channel }));
      setFile(null);
      changed();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  const check = file && readSales(file.csv, file.mapping, dateOrder, channel || "Other");

  return (
    <section>
      <h1>Import your orders</h1>
      <p>
        Export your orders from the marketplace as a CSV file and open it here. If an order is already in, it
        is updated, so files may overlap. <a href="example-orders.csv">Download an example file</a>
      </p>
      <label
        className="drop"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void pick(e.dataTransfer.files[0]);
        }}
      >
        <input type="file" accept=".csv,text/csv" onChange={(e) => void pick(e.target.files?.[0])} />
        <span>{file ? file.name : "Choose a CSV file, or drop one here"}</span>
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {result && <Result result={result} />}

      {file && check && (
        <>
          <h2>Check the columns</h2>
          <div className="mapping">
            {fields.map((key) => (
              <label key={key}>
                {FIELDS[key].label}
                {!FIELDS[key].required && " (optional)"}
                <select
                  value={file.mapping[key] ?? ""}
                  onChange={(e) =>
                    setFile({ ...file, mapping: { ...file.mapping, [key]: e.target.value || null } })
                  }
                >
                  <option value="">Not in the file</option>
                  {file.columns.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
            ))}
            {!file.mapping.channel && (
              <label>
                These orders came from
                <input value={channel} maxLength={60} onChange={(e) => setChannel(e.target.value)} />
              </label>
            )}
            <label>
              03/04 means
              <select value={dateOrder} onChange={(e) => setDateOrder(e.target.value as DateOrder)}>
                <option value="dmy">3 April</option>
                <option value="mdy">March 4</option>
              </select>
              {file.dateOrder === null && file.mapping.soldOn && (
                <small>The file doesn't make this clear, so check it</small>
              )}
            </label>
          </div>
          <h2>How it will be read</h2>
          {check.sales.length > 0 && (
            <div className="scroll">
              <table className="wide">
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col" className="left">
                      Product
                    </th>
                    <th scope="col">Quantity</th>
                    <th scope="col">Paid</th>
                    <th scope="col">Fees</th>
                    <th scope="col">Postage</th>
                  </tr>
                </thead>
                <tbody>
                  {check.sales.slice(0, 4).map((s) => (
                    <tr key={s.orderRef + s.sku}>
                      <th scope="row">{longDay(s.soldOn)}</th>
                      <td className="left">{s.name}</td>
                      <td>{s.quantity}</td>
                      <td>{money.exact(s.revenue)}</td>
                      <td>{money.exact(s.fees)}</td>
                      <td>{money.exact(s.postage)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Problems problems={check.problems} />
          <button
            type="button"
            disabled={saving || check.sales.length === 0 || !channel.trim()}
            onClick={() => void save()}
          >
            {saving ? "Importing" : `Import ${count(check.sales.length, "order line")}`}
          </button>
        </>
      )}
    </section>
  );
}

const Result = ({ result }: { result: ImportResult }) => (
  <div className="done" role="status">
    <p>
      <b>
        Added {count(result.added, "order line")}, updated {result.updated.toLocaleString("en-GB")}.
      </b>{" "}
      <a href="#products">Add what your products cost</a> to see what you keep.
    </p>
    <Problems problems={result.problems} />
  </div>
);

function Problems({ problems }: { problems: ImportResult["problems"] }) {
  if (problems.length === 0) return null;
  return (
    <div className="warning">
      <p>{count(problems.length, "line")} can't be used:</p>
      <ul>
        {problems.slice(0, 8).map((p) => (
          <li key={p.line}>
            Line {p.line}: {p.message}
          </li>
        ))}
      </ul>
      {problems.length > 8 && <p>And {problems.length - 8} more.</p>}
    </div>
  );
}

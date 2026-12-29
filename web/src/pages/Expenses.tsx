import { useState } from "react";
import { EXPENSE_KINDS } from "../../../core/contract.ts";
import { parseAmount } from "../../../core/csv.ts";
import type { PageProps } from "../App.tsx";
import { longDay, today, useMoney } from "../format.ts";
import { useLoad } from "../useLoad.ts";

export function Expenses({ api, range, version, changed }: PageProps) {
  const money = useMoney();
  const { data, error } = useLoad(JSON.stringify([range.from, range.to, version]), () => api.expenses(range));
  const [problem, setProblem] = useState("");

  async function add(form: HTMLFormElement) {
    const values = new FormData(form);
    const amount = parseAmount(String(values.get("amount")));
    if (!amount || amount < 0) return setProblem("Use an amount like 12.50");
    try {
      await api.addExpense({
        spentOn: String(values.get("spentOn")),
        category: String(values.get("category")) as (typeof EXPENSE_KINDS)[number],
        note: String(values.get("note")).trim(),
        amount,
      });
      setProblem("");
      form.reset();
      changed();
    } catch (e) {
      setProblem((e as Error).message);
    }
  }
  const total = data?.reduce((n, e) => n + e.amount, 0) ?? 0;
  return (
    <section>
      <h1>{data ? `${money.exact(total)} on running the shop` : "Expenses"}</h1>
      <p>Costs that belong to the whole business, not to one order.</p>
      <form
        className="inline"
        onSubmit={(e) => {
          e.preventDefault();
          void add(e.currentTarget);
        }}
      >
        <label>
          Date <input type="date" name="spentOn" required defaultValue={today()} />
        </label>
        <label>
          Kind
          <select name="category">
            {EXPENSE_KINDS.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <label>
          Amount <input name="amount" inputMode="decimal" required size={9} />
        </label>
        <label className="grow">
          Note <input name="note" maxLength={200} />
        </label>
        <button>Add expense</button>
      </form>
      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      {!data ? (
        <p role="status">{error ?? "Loading expenses."}</p>
      ) : data.length === 0 ? (
        <p>None in this period.</p>
      ) : (
        <div className="scroll">
          <table className="wide">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col" className="left">
                  Kind
                </th>
                <th scope="col" className="left">
                  Note
                </th>
                <th scope="col">Amount</th>
                <th scope="col">
                  <span className="hidden">Delete</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.map((e) => (
                <tr key={e.id}>
                  <th scope="row">{longDay(e.spentOn)}</th>
                  <td className="left">{e.category}</td>
                  <td className="left">{e.note}</td>
                  <td>{money.exact(e.amount)}</td>
                  <td>
                    <button
                      type="button"
                      className="quiet"
                      aria-label={`Delete ${e.category}, ${longDay(e.spentOn)}`}
                      onClick={() =>
                        void api.deleteExpense(e.id).then(changed, (x: Error) => setProblem(x.message))
                      }
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

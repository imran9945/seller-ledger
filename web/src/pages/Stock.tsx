import type { PageProps } from "../App.tsx";
import { count } from "../format.ts";
import { EditCell } from "../MoneyInput.tsx";
import { useLoad } from "../useLoad.ts";

/** About how long it takes to order more and have it arrive. */
const SOON = 14;

export function Stock({ api, version, changed }: PageProps) {
  const { data, error, loading } = useLoad(`${version}`, () => api.stock());
  if (!data) return <p role="status">{error ?? "Counting stock."}</p>;
  const soon = data.filter((p) => p.daysLeft !== null && p.daysLeft <= SOON).length;
  return (
    <section aria-busy={loading}>
      <h1>
        {soon > 0 ? `${count(soon, "product")} will run out within two weeks` : "Nothing is about to run out"}
      </h1>
      <p>
        Days left assumes the next weeks sell like the last 30 days. Imports don't lower the stock, so type in
        a fresh count when you have one.
      </p>
      {data.length === 0 ? (
        <p>
          <a href="#import">Import your orders</a> first, then add how many you have of each product.
        </p>
      ) : (
        <div className="scroll">
          <table className="wide">
            <thead>
              <tr>
                <th scope="col">Product</th>
                <th scope="col">In stock</th>
                <th scope="col">Sold in 30 days</th>
                <th scope="col">Days left</th>
              </tr>
            </thead>
            <tbody>
              {data.map((p) => (
                <tr key={p.sku}>
                  <th scope="row">
                    {p.name}
                    <small>{p.sku}</small>
                  </th>
                  <td>
                    <EditCell
                      label={`Stock of ${p.name}`}
                      kind="count"
                      value={p.stock}
                      save={async (stock) => {
                        await api.saveProduct(p.sku, { stock });
                        changed();
                      }}
                    />
                  </td>
                  <td>{p.soldIn30Days.toLocaleString("en-GB")}</td>
                  <td>
                    {p.daysLeft === null ? (
                      p.stock === null ? (
                        "Needs a count"
                      ) : (
                        "Not selling"
                      )
                    ) : (
                      <span className="days">
                        <span className="track" aria-hidden="true">
                          <i
                            data-soon={p.daysLeft <= SOON}
                            style={{ width: `${Math.min(100, (p.daysLeft / 90) * 100)}%` }}
                          />
                        </span>
                        {p.daysLeft <= SOON ? <b className="loss">{p.daysLeft}, order now</b> : p.daysLeft}
                      </span>
                    )}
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

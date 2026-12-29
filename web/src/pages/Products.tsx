import type { PageProps } from "../App.tsx";
import { useMoney } from "../format.ts";
import { EditCell } from "../MoneyInput.tsx";
import { useLoad } from "../useLoad.ts";

export function Products({ api, range, version, changed }: PageProps) {
  const money = useMoney();
  const { data, error, loading } = useLoad(JSON.stringify([range, version]), () => api.products(range));
  if (!data) return <p role="status">{error ?? "Loading your products."}</p>;
  const losing = data.filter((p) => p.profit !== null && p.profit < 0).length;
  const unknown = data.filter((p) => p.profit === null).length;
  return (
    <section aria-busy={loading}>
      <h1>{losing > 0 ? `${losing} of your products lost money` : "What each product earns"}</h1>
      <p>
        After stock, fees and postage. Shared expenses are not split between products.
        {unknown > 0 &&
          ` Fill in the ${unknown === 1 ? "empty cost" : `${unknown} empty costs`} to see the rest.`}
      </p>
      {data.length === 0 ? (
        <p>
          <a href="#import">Import your orders</a> and your products will show up here.
        </p>
      ) : (
        <div className="scroll">
          <table className="wide">
            <thead>
              <tr>
                <th scope="col">Product</th>
                <th scope="col">Cost each</th>
                <th scope="col">Sold</th>
                <th scope="col">Sales</th>
                <th scope="col">Profit</th>
                <th scope="col">Margin</th>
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
                      label={`Cost of ${p.name}`}
                      kind="money"
                      value={p.unitCost}
                      save={async (unitCost) => {
                        await api.saveProduct(p.sku, { unitCost });
                        changed();
                      }}
                    />
                  </td>
                  <td>{p.units.toLocaleString("en-GB")}</td>
                  <td>{money.exact(p.revenue)}</td>
                  <td className={p.profit !== null && p.profit < 0 ? "loss" : ""}>
                    {p.profit === null ? "Needs a cost" : money.exact(p.profit)}
                  </td>
                  <td>
                    {p.profit === null || p.revenue === 0
                      ? ""
                      : `${((p.profit / p.revenue) * 100).toFixed(1)}%`}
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

import type { Report, Totals } from "../../../core/ledger.ts";
import type { PageProps } from "../App.tsx";
import { count, longDay, useMoney } from "../format.ts";
import { TimeChart } from "../TimeChart.tsx";
import { useLoad } from "../useLoad.ts";

/** Fixed order and colour for each destination, checked for colour-blind readers side by side in this order. */
const PARTS = [
  { key: "stockCost", label: "Stock", color: "var(--c-stock)" },
  { key: "fees", label: "Marketplace fees", color: "var(--c-fees)" },
  { key: "postage", label: "Postage", color: "var(--c-postage)" },
  { key: "expenses", label: "Expenses", color: "var(--c-expenses)" },
  { key: "kept", label: "Kept", color: "var(--c-kept)" },
] as const satisfies { key: keyof Totals; label: string; color: string }[];

export function Overview({ api, range, version }: PageProps) {
  const { data, error, loading } = useLoad(JSON.stringify([range, version]), () => api.report(range));
  if (!data) return <p role="status">{error ?? "Adding it up."}</p>;
  if (data.totals.revenue === 0) {
    return (
      <section>
        <h1>No sales in this period</h1>
        <p>
          Choose a longer period, or <a href="#import">import your orders</a>.
        </p>
      </section>
    );
  }
  return (
    <div className={loading ? "loading" : ""} aria-busy={loading}>
      {error && <p className="error">{error}</p>}
      <Kept report={data} />
      <section>
        <h2>{{ day: "Day by day", week: "Week by week", month: "Month by month" }[data.step]}</h2>
        <TimeChart report={data} />
      </section>
      <Channels report={data} />
    </div>
  );
}

function Kept({ report }: { report: Report }) {
  const money = useMoney();
  const { totals: t, before } = report;
  const change = t.kept - before.kept;
  const share = (key: keyof Totals) => (t[key] / t.revenue) * 100;
  const symbol = money.round(10_000);
  return (
    <section className="kept">
      <h1>
        {t.kept >= 0 ? "You kept" : "You lost"} {money.round(Math.abs(t.kept))} of {money.round(t.revenue)}
      </h1>
      <p>
        {count(t.orders, "order")} from {longDay(report.from)} to {longDay(report.to)}.{" "}
        {before.revenue > 0 &&
          (change === 0
            ? "The same as the period before."
            : `${money.round(Math.abs(change))} ${change > 0 ? "more" : "less"} than the period before.`)}
      </p>
      {report.withoutCost > 0 && (
        <p className="warning">
          {count(report.withoutCost, "product")} you sold {report.withoutCost === 1 ? "has" : "have"} no cost,
          so the real figure is lower. <a href="#products">Add the missing cost</a>
        </p>
      )}
      <h2>{t.kept >= 0 ? `Where every ${symbol} went` : `What every ${symbol} of sales cost you`}</h2>
      <div className="split" aria-hidden="true">
        {PARTS.filter((p) => t[p.key] > 0).map((p) => (
          <i key={p.key} style={{ flexGrow: t[p.key], background: p.color }}>
            {share(p.key) >= 7 && <b>{money.round(share(p.key) * 100)}</b>}
          </i>
        ))}
      </div>
      <dl className="parts">
        {PARTS.map((p) => (
          <div key={p.key}>
            <dt>
              <i style={{ background: p.color }} /> {p.label}
            </dt>
            <dd>
              {money.round(t[p.key])}
              <small> {share(p.key).toFixed(1)}%</small>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Channels({ report }: { report: Report }) {
  const money = useMoney();
  if (report.channels.length < 2) return null;
  const top = report.channels[0]?.revenue ?? 1;
  return (
    <section>
      <h2>Sales by channel</h2>
      <ul className="bars">
        {report.channels.map((c) => (
          <li key={c.channel}>
            <span>{c.channel}</span>
            <span className="track">
              <i style={{ width: `${(c.revenue / top) * 100}%` }} />
            </span>
            <b>{money.round(c.revenue)}</b>
          </li>
        ))}
      </ul>
    </section>
  );
}

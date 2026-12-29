import { useEffect, useRef, useState } from "react";
import type { Report } from "../../core/ledger.ts";
import { shortDay, useMoney } from "./format.ts";

const H = 280;
const PAD = { left: 56, right: 56, top: 14, bottom: 30 };
const SERIES = [
  { key: "revenue", label: "Sales", color: "var(--c-sales)" },
  { key: "kept", label: "Kept", color: "var(--c-kept)" },
] as const;

export function TimeChart({ report }: { report: Report }) {
  const money = useMoney();
  const [at, setAt] = useState<number | null>(null);
  const [W, box] = useWidth(1000);
  const { points, step } = report;
  const values = points.flatMap((p) => [p.revenue, p.kept]);
  const ticks = niceTicks(Math.min(0, ...values), Math.max(100, ...values));
  const [low, high] = [ticks[0] ?? 0, ticks.at(-1) ?? 1];
  const x = (i: number) =>
    PAD.left + (points.length > 1 ? i / (points.length - 1) : 0.5) * (W - PAD.left - PAD.right);
  const y = (v: number) => PAD.top + ((high - v) / (high - low)) * (H - PAD.top - PAD.bottom);
  const line = (key: "revenue" | "kept") =>
    points.map((p, i) => `${x(i).toFixed(1)},${y(p[key]).toFixed(1)}`).join(" ");
  const name = (start: string) =>
    step === "day" ? shortDay(start) : step === "week" ? `Week of ${shortDay(start)}` : month(start);
  const shown = at === null ? null : points[at];
  const last = points.at(-1);
  const every = Math.ceil(points.length / Math.max(2, Math.floor(W / 150)));
  const apart = last ? Math.abs(y(last.revenue) - y(last.kept)) >= 18 : false;

  const move = (n: number) =>
    setAt((old) => Math.min(points.length - 1, Math.max(0, (old ?? points.length) + n)));
  return (
    <figure className="chart">
      <ul className="legend">
        {SERIES.map((s) => (
          <li key={s.key}>
            <i style={{ background: s.color }} /> {s.label}
          </li>
        ))}
      </ul>
      <div className="plot" ref={box}>
        <svg
          width={W}
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          tabIndex={0}
          aria-label={`Sales and money kept over ${points.length} ${step}s. Use the arrow keys to read each one, or open the table below.`}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") move(-1);
            else if (e.key === "ArrowRight") move(1);
            else if (e.key === "Escape") setAt(null);
            else return;
            e.preventDefault();
          }}
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            const px = ((e.clientX - box.left) / box.width) * W;
            const i = Math.round(((px - PAD.left) / (W - PAD.left - PAD.right)) * (points.length - 1));
            setAt(Math.min(points.length - 1, Math.max(0, i)));
          }}
          onPointerLeave={() => setAt(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line
                className={t === 0 ? "zero" : "grid"}
                x1={PAD.left}
                x2={W - PAD.right}
                y1={y(t)}
                y2={y(t)}
              />
              <text x={PAD.left - 8} y={y(t) + 4} textAnchor="end">
                {money.round(t)}
              </text>
            </g>
          ))}
          {points.map(
            (p, i) =>
              i % every === 0 && (
                <text key={p.start} x={x(i)} y={H - 8} textAnchor="middle">
                  {step === "month" ? month(p.start) : shortDay(p.start)}
                </text>
              ),
          )}
          {shown && at !== null && (
            <line className="cross" x1={x(at)} x2={x(at)} y1={PAD.top} y2={H - PAD.bottom} />
          )}
          {SERIES.map((s) => (
            <g key={s.key} style={{ color: s.color }}>
              <polyline points={line(s.key)} />
              {points.map(
                (p, i) =>
                  (i === at || (at === null && i === points.length - 1)) && (
                    <circle key={p.start} cx={x(i)} cy={y(p[s.key])} r="5" />
                  ),
              )}
              {last && apart && (
                <text x={x(points.length - 1) + 12} y={y(last[s.key]) + 4}>
                  {s.label}
                </text>
              )}
            </g>
          ))}
        </svg>
        {shown && at !== null && (
          <div
            className="tip"
            role="status"
            style={{ left: `${(x(at) / W) * 100}%` }}
            data-side={at > points.length / 2 ? "left" : "right"}
          >
            <strong>{name(shown.start)}</strong>
            <span>Sales {money.round(shown.revenue)}</span>
            <span>Kept {money.round(shown.kept)}</span>
          </div>
        )}
      </div>
      <details>
        <summary>Show as a table</summary>
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">{{ day: "Day", week: "Week of", month: "Month" }[step]}</th>
                <th scope="col">Sales</th>
                <th scope="col">Kept</th>
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.start}>
                  <th scope="row">{step === "month" ? month(p.start) : shortDay(p.start)}</th>
                  <td>{money.exact(p.revenue)}</td>
                  <td>{money.exact(p.kept)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

/** Draws at the real width, so text keeps its size on a phone instead of shrinking with the picture. */
function useWidth(initial: number) {
  const [width, setWidth] = useState(initial);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const observer = new ResizeObserver(
      ([entry]) => entry && setWidth(Math.max(260, entry.contentRect.width)),
    );
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [width, ref] as const;
}

const month = (day: string) =>
  new Date(day).toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" });

/** Round steps of 1, 2 or 5 times a power of ten, always including zero. Values are in pence. */
export function niceTicks(low: number, high: number): number[] {
  const rough = (high - low) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(100, [1, 2, 5, 10].map((n) => n * power).find((s) => s >= rough) ?? rough);
  const ticks: number[] = [];
  for (let t = Math.floor(low / step) * step; t < high + step; t += step) ticks.push(t);
  return ticks;
}

import { useEffect, useState } from "react";
import type { User } from "../../core/contract.ts";
import { addDays, type Range } from "../../core/ledger.ts";
import { httpApi, type Api } from "./api.ts";
import { Currency, today } from "./format.ts";
import { Expenses } from "./pages/Expenses.tsx";
import { Import } from "./pages/Import.tsx";
import { Overview } from "./pages/Overview.tsx";
import { Products } from "./pages/Products.tsx";
import { SignIn } from "./pages/SignIn.tsx";
import { Stock } from "./pages/Stock.tsx";
import { useLoad } from "./useLoad.ts";

const DEMO = Boolean(import.meta.env["VITE_DEMO"]);
const PAGES = ["Overview", "Products", "Stock", "Expenses", "Import"] as const;
type PageName = (typeof PAGES)[number];

export interface PageProps {
  api: Api;
  range: Range;
  /** Goes up after every change, so other screens load fresh figures. */
  version: number;
  changed: () => void;
}

export function App() {
  const [api, setApi] = useState<Api | null>(DEMO ? null : httpApi);
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [error, setError] = useState("");

  useEffect(() => {
    // The demo carries a whole database, so it is only downloaded when it is used.
    if (DEMO)
      import("./demo.ts").then(
        (m) => setApi(m.demoApi),
        (e: Error) => setError(e.message),
      );
  }, []);
  useEffect(() => {
    api?.me().then(setUser, (e: Error) => setError(e.message));
  }, [api]);

  if (error) return <Message title="Seller Ledger could not start" text={error} />;
  if (!api || user === undefined) {
    return (
      <Message title="Seller Ledger" text={DEMO ? "Setting up a database in your browser." : "Loading."} />
    );
  }
  if (!user) return <SignIn api={api} onDone={() => void api.me().then(setUser)} />;
  return (
    <Currency value={user.currency}>
      <Ledger api={api} user={user} onLogOut={() => void api.logOut().finally(() => setUser(null))} />
    </Currency>
  );
}

function Ledger({ api, user, onLogOut }: { api: Api; user: User; onLogOut: () => void }) {
  const [page, setPage] = useState<PageName>(fromHash);
  const [days, setDays] = useState(30);
  const [custom, setCustom] = useState<{ from: string; to: string } | null>(null);
  const [channel, setChannel] = useState("");
  const [version, setVersion] = useState(0);
  const channels = useLoad(`channels ${version}`, () => api.channels());

  useEffect(() => {
    const follow = () => setPage(fromHash());
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);

  const end = today();
  const range: Range = {
    ...(custom ?? { from: addDays(end, 1 - days), to: end }),
    ...(channel ? { channel } : {}),
  };
  const props: PageProps = { api, range, version, changed: () => setVersion((v) => v + 1) };
  const usesRange = page === "Overview" || page === "Products" || page === "Expenses";
  const usesChannel = page === "Overview" || page === "Products";

  return (
    <>
      <header className="top">
        <div className="wrap">
          <a className="brand" href="#overview">
            Seller Ledger
          </a>
          <nav aria-label="Main">
            {PAGES.map((name) => (
              <a key={name} href={`#${name.toLowerCase()}`} aria-current={page === name ? "page" : undefined}>
                {name}
              </a>
            ))}
          </nav>
          {!DEMO && (
            <button type="button" className="quiet" onClick={onLogOut} title={user.email}>
              Sign out
            </button>
          )}
        </div>
      </header>
      {DEMO && (
        <aside className="demo">
          <span className="wrap">
            This is a demo with an invented shop. It runs in your browser, so nothing you change is sent
            anywhere. Reload to start again.{" "}
            <a href="https://github.com/imran9945/seller-ledger">See the code</a>
          </span>
        </aside>
      )}
      <main className="wrap">
        {usesRange && (
          <div className="filters">
            <label>
              Period
              <select
                value={custom ? "custom" : days}
                onChange={(e) => {
                  if (e.target.value === "custom") setCustom({ from: range.from, to: range.to });
                  else {
                    setCustom(null);
                    setDays(Number(e.target.value));
                  }
                }}
              >
                <option value={7}>Last 7 days</option>
                <option value={30}>Last 30 days</option>
                <option value={90}>Last 90 days</option>
                <option value={365}>Last 12 months</option>
                <option value="custom">Choose dates</option>
              </select>
            </label>
            {custom && (
              <>
                {(["from", "to"] as const).map((side) => (
                  <label key={side}>
                    {side === "from" ? "From" : "To"}
                    <input
                      type="date"
                      required
                      value={custom[side]}
                      min={side === "to" ? custom.from : undefined}
                      max={side === "from" ? custom.to : undefined}
                      onChange={(e) => e.target.value && setCustom({ ...custom, [side]: e.target.value })}
                    />
                  </label>
                ))}
              </>
            )}
            {usesChannel && (
              <label>
                Sold through
                <select value={channel} onChange={(e) => setChannel(e.target.value)}>
                  <option value="">Everywhere</option>
                  {channels.data?.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}
        {page === "Overview" && <Overview {...props} />}
        {page === "Products" && <Products {...props} />}
        {page === "Stock" && <Stock {...props} />}
        {page === "Expenses" && <Expenses {...props} />}
        {page === "Import" && <Import {...props} />}
      </main>
    </>
  );
}

function fromHash(): PageName {
  return PAGES.find((name) => name.toLowerCase() === location.hash.slice(1)) ?? "Overview";
}

const Message = ({ title, text }: { title: string; text: string }) => (
  <main className="message">
    <h1>{title}</h1>
    <p role="status">{text}</p>
  </main>
);

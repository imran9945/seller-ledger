import { useState } from "react";
import { CURRENCIES } from "../../../core/contract.ts";
import type { Api } from "../api.ts";

export function SignIn({ api, onDone }: { api: Api; onDone: () => void }) {
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(form: HTMLFormElement) {
    const values = new FormData(form);
    const email = String(values.get("email"));
    const password = String(values.get("password"));
    setBusy(true);
    try {
      if (joining) {
        await api.signUp({
          email,
          password,
          currency: String(values.get("currency")) as (typeof CURRENCIES)[number],
        });
      } else await api.logIn({ email, password });
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <main className="message">
      <h1>See what you really keep</h1>
      <p>Import your orders, add what your products cost, and see where the money went.</p>
      <form
        className="signin"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(e.currentTarget);
        }}
      >
        <label>
          Email <input name="email" type="email" required autoComplete="email" />
        </label>
        <label>
          Password
          <input
            name="password"
            type="password"
            required
            minLength={joining ? 10 : undefined}
            autoComplete={joining ? "new-password" : "current-password"}
          />
          {joining && <small>At least 10 characters</small>}
        </label>
        {joining && (
          <label>
            Currency you sell in
            <select name="currency">
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button disabled={busy}>{joining ? "Create account" : "Sign in"}</button>
        <button
          type="button"
          className="quiet"
          onClick={() => {
            setJoining(!joining);
            setError("");
          }}
        >
          {joining ? "I already have an account" : "Create an account instead"}
        </button>
      </form>
    </main>
  );
}

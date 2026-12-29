import { createContext, useContext } from "react";

export const Currency = createContext("GBP");

export function useMoney() {
  const currency = useContext(Currency);
  const make = (digits: number) =>
    new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency,
      currencyDisplay: "narrowSymbol",
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
  const exact = make(2);
  const round = make(0);
  return { exact: (n: number) => exact.format(n / 100), round: (n: number) => round.format(n / 100) };
}

/** Today where the person is, not in London. */
export const today = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};
export const shortDay = (day: string) =>
  new Date(day).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
export const longDay = (day: string) =>
  new Date(day).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
export const count = (n: number, thing: string) =>
  `${n.toLocaleString("en-GB")} ${thing}${n === 1 ? "" : "s"}`;

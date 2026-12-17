import { formatInrFromPaise } from "@/lib/currency";

interface AnimatedCounterProps {
  value: number;
  format: "currency-paise" | "inr" | "integer";
}

export function AnimatedCounter({ value, format }: AnimatedCounterProps) {
  if (format === "currency-paise" || format === "inr") {
    return <span>{formatInrFromPaise(value)}</span>;
  }
  return <span>{Math.round(value).toLocaleString("en-IN")}</span>;
}

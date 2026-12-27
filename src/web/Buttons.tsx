import type { ComponentProps } from "react";

export function Button({ variant = "quiet", className = "", ...props }: ComponentProps<"button"> & {
  variant?: "quiet" | "choice" | "primary";
}) {
  return <button type="button" className={("button " + variant + " " + className).trim()} {...props} />;
}

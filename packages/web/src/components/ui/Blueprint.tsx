// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT
import type { HTMLAttributes } from "react";

type BlueprintProps = HTMLAttributes<HTMLDivElement>;

// The hairline frame of an in-app card. The corner marks are retired here
// (Ledger v2 design system: "Blueprint marks: MCP outer frame only"); the MCP
// Apps ViewShell draws its own four marks on the outer frame.
export function Blueprint({ className, children, ...rest }: BlueprintProps) {
  const classes = ["blueprint", className].filter(Boolean).join(" ");

  return (
    <div className={classes} {...rest}>
      {children}
    </div>
  );
}

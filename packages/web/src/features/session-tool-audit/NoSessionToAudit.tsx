// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

// The tool audit with no session open: where to pick one.
export function NoSessionToAudit() {
  return (
    <p className="text-muted text-sm">
      Select a session to audit its tool calls.
    </p>
  );
}

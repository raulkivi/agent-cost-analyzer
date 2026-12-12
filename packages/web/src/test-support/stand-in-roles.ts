// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

// Ledger v2 phase 5, step 4 follow-up (docs/plans/ledger-v2/design-system/migration.md,
// "Stand-in roles"): each stand-in custom property that theme.css and
// theme-vscode.css used to define for component rules, and the role that
// replaced it. Component rules read the roles; the stand-ins are gone.
// --control-active-wash and --ghost-active-wash have no role: the controls port
// draws pressed buttons from color-surface-sunken and has no ghost pressed fill.
export const STAND_IN_TO_ROLE: Record<string, string> = {
  "--alert-text": "--color-danger-text",
  "--alert-ground": "--color-danger-tint",
  "--dialog-scrim": "--color-scrim",
  "--text-on-strong-ground": "--color-on-severity-strong",
  "--text-on-pale-ground": "--color-on-severity-pale",
  "--selection-ground": "--color-selection-ground",
  "--listbox-ground": "--color-listbox-ground",
  "--listbox-alternative-ground": "--color-surface-alternative",
  "--listbox-excluded-ground": "--color-surface-excluded",
  "--listbox-excluded-text": "--color-on-surface-excluded",
  "--severity-critical-ground": "--color-severity-critical",
  "--severity-high-ground": "--color-severity-high",
  "--severity-medium-ground": "--color-severity-medium",
  "--severity-low-ground": "--color-severity-low",
  "--selection-wash": "--color-selection-wash",
  "--corner-mark-color": "--color-text-muted",
  "--control-hover-wash": "--color-wash-hover",
  "--control-active-wash": "--color-surface-sunken",
  "--ghost-hover-wash": "--color-wash-accent-hover",
  "--ghost-active-wash": "--color-surface-sunken",
  "--input-hover-border": "--color-border-strong",
  "--session-row-hover-wash": "--color-accent-tint",
  "--table-rule": "--color-border",
  "--table-row-hover-wash": "--color-wash-hover",
  "--list-row-hover-wash": "--color-wash-hover",
  "--bar-row-hover-wash": "--color-wash-hover",
  "--soft-value-text": "--color-text-muted",
  "--listbox-rule": "--color-border",
  "--sim-wash": "--color-wash-accent-hover",
  "--savings-pressed-wash": "--color-wash-accent-hover",
  "--ledger-grid-major": "--color-grid-major",
  "--ledger-grid-minor": "--color-grid-minor",
};

// Roles that exist only in tokens.css (not as an old theme.css name) and that
// component rules now read directly. theme-roles.test.ts lets these through.
export const ADOPTED_ROLES: string[] = [
  ...new Set(Object.values(STAND_IN_TO_ROLE)),
  "--color-wash-hover",
];

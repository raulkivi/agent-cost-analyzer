// SPDX-FileCopyrightText: 2026 Raul Kivi
// SPDX-License-Identifier: MIT

// The product glyph (design system, Logos/product-icon-ledger.svg): three
// rising bars on a baseline over a rounded square. Inline and decorative: the
// wordmark beside it names the product. Colors come from roles in theme.css
// (.nav-logo-ground, .nav-logo-bars), so every color mode and host adapter
// recolors it.
export function BrandGlyph({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <rect className="nav-logo-ground" width="24" height="24" rx="5" />
      <g className="nav-logo-bars" transform="translate(3.2 3.6) scale(0.7)" fill="none" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 20V10" />
        <path d="M10 20V4" />
        <path d="M16 20v-7" />
        <path d="M21 20H3" />
      </g>
    </svg>
  );
}

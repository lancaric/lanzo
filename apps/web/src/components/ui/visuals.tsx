import type { ReactNode } from "react";

const symbols = {
  arrow: <path d="M5 12h14m-6-6 6 6-6 6" />,
  diagonal: <path d="M6 18 18 6M8 6h10v10" />,
  external: <path d="M13 4h7v7m0-7-9 9m7-1v7H5V6h7" />,
  grid: (
    <g fill="currentColor" stroke="none">
      {[5.5, 12, 18.5].flatMap((y) =>
        [5.5, 12, 18.5].map((x) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r={2.15} />
        )),
      )}
    </g>
  ),
  down: <path d="M12 4v15m-6-6 6 6 6-6" />,
  chevron: <path d="m9 6 6 6-6 6" />,
  menu: <path d="M3 6h18M3 12h18M3 18h18" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
    </>
  ),
  moon: <path d="M20.8 14.2A9 9 0 0 1 9.8 3.2a9 9 0 1 0 11 11Z" />,
  screen: (
    <>
      <rect x="3" y="4" width="18" height="13" rx="2" />
      <path d="M8 21h8m-4-4v4" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <ellipse cx="12" cy="12" rx="4" ry="9" />
      <path d="M3 12h18" />
    </>
  ),
  pin: (
    <>
      <path d="M19 9c0 5-7 11-7 11S5 14 5 9a7 7 0 1 1 14 0Z" />
      <circle cx="12" cy="9" r="2" />
    </>
  ),
  code: <path d="m8 6-6 6 6 6m8-12 6 6-6 6m-3-14-2 16" />,
  network: (
    <>
      <circle cx="12" cy="5" r="2.5" />
      <circle cx="5" cy="18" r="2.5" />
      <circle cx="19" cy="18" r="2.5" />
      <path d="m11 7-5 8m7-8 5 8M8 18h8" />
    </>
  ),
  stack: (
    <>
      <rect x="3" y="3" width="18" height="7" rx="2" />
      <rect x="3" y="14" width="18" height="7" rx="2" />
      <path d="M7 6.5h1m-1 11h1" />
    </>
  ),
  ball: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m12 8 4 3-1.5 4.5h-5L8 11l4-3Zm0 0V3m4 8 4.7-1.5m-6.2 6L17 20m-7.5-4.5L7 20m1-9L3.3 9.5" />
    </>
  ),
  fitness: <path d="M2 9v6m20-6v6M5 6h3v12H5zm11 0h3v12h-3zM8 12h8" />,
  mail: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m4 7 8 6 8-6" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3 4 6v5c0 5 3 8 8 10 5-2 8-5 8-10V6l-8-3Z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  heart: <path d="M20 8c0 4-8 10-8 10S4 12 4 8c0-5 6-6 8-2 2-4 8-3 8 2Z" />,
};

export function Icon({ name }: { name: keyof typeof symbols }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {symbols[name]}
    </svg>
  );
}

export function Brand({
  inverse = false,
  decorative = false,
}: {
  inverse?: boolean;
  decorative?: boolean;
}) {
  return (
    <span
      className={`brand${inverse ? " brand--inverse" : ""}`}
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : "LANZO."}
      aria-hidden={decorative || undefined}
    >
      <img
        className="brand__ink"
        src="/media/lanzo.svg"
        width="2172"
        height="724"
        alt=""
      />
      <img
        className="brand__white"
        src="/media/lanzo-white.svg"
        width="2172"
        height="724"
        alt=""
      />
    </span>
  );
}

export function SectionTitle({
  id,
  eyebrow,
  title,
}: {
  id: string;
  eyebrow: string;
  title: string;
}) {
  return (
    <div className="section-title">
      <p className="eyebrow">{eyebrow}</p>
      <h2 id={id} tabIndex={-1}>
        {title}
      </h2>
    </div>
  );
}

export function ActionLink({
  href,
  children,
  outline = false,
}: {
  href: string;
  children: ReactNode;
  outline?: boolean;
}) {
  return (
    <a className={`pill${outline ? " pill--outline" : ""}`} href={href}>
      {children}
      <Icon name="diagonal" />
    </a>
  );
}

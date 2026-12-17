const paths: Record<string, string[]> = {
  home: ["m3 10 9-7 9 7", "M5 9v12h5v-7h4v7h5V9"],
  nodes: ["M4 3h16v7H4zM4 14h16v7H4z", "M7 6h.01M7 17h.01M11 6h6M11 17h6"],
  network: [
    "M12 4v5M5 19v-5h14v5M12 14v5",
    "M9 2h6v5H9zM2 19h6v3H2zM9 19h6v3H9zM16 19h6v3h-6z",
  ],
  validators: ["M12 2 3 6v6c0 5 9 10 9 10s9-5 9-10V6z", "m8 12 3 3 5-6"],
  explorer: ["M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16", "m16 16 6 6"],
  logs: ["M4 5h16M4 10h16M4 15h16M4 20h10"],
  wallet: ["M3 6h17v15H3zM3 6V3h15v3M15 11h7v6h-7zM18 14h.01"],
  settings: [
    "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8",
    "m9 3 1-2h4l1 2 3 2h3l2 4-2 2v3l2 2-2 4h-3l-3 2-1 2h-4l-1-2-3-2H3l-2-4 2-2v-3L1 9l2-4h3z",
  ],
  refresh: ["M20 7a9 9 0 1 0 1 10M20 2v6h-6"],
  help: [
    "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20",
    "M9 8a3 3 0 1 1 5 2c-2 1-2 2-2 4M12 18h.01",
  ],
  folder: ["M2 6h8l2 3h10l-2 12H2zM2 6V3h7l3 3"],
  power: ["M12 2v10M6 5a9 9 0 1 0 12 0"],
  chart: ["M3 3v18h18m-15-5 4-6 4 3 6-8"],
  check: ["m5 12 4 4 10-10"],
  clock: ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20", "M12 6v6l4 2"],
  upload: ["M12 16V3m-5 5 5-5 5 5M4 16v5h16v-5"],
  chip: [
    "M6 6h12v12H6zM9 9h6v6H9zM9 2v4m6-4v4m-6 12v4m6-4v4M2 9h4m-4 6h4m12-6h4m-4 6h4",
  ],
  arrow: ["m9 5 7 7-7 7"],
};
export function Icon({ name, size = 22 }: { name: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {(paths[name] || paths.nodes).map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}

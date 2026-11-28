import type { SVGProps } from 'react';

const paths: Record<string, string[]> = {
  home: ['M3 10.5 12 3l9 7.5', 'M5.5 9.5V21h13V9.5', 'M10 21v-7h4v7'],
  meter: ['M4 20a8 8 0 1 1 16 0', 'M12 20l5-7', 'M4 20h16'],
  invoice: ['M6 3h12v18l-3-2-3 2-3-2-3 2z', 'M9 8h6', 'M9 12h6', 'M9 16h3'],
  poll: ['M4 20V10', 'M10 20V4', 'M16 20v-7', 'M22 20V8'],
  ticket: ['M3 8a2 2 0 0 0 0 4v4h18v-4a2 2 0 0 0 0-4V4H3z', 'M12 4v3', 'M12 11v2', 'M12 16v3'],
  board: ['M4 4h16v16H4z', 'M4 9h16', 'M9 9v11'],
  profile: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8', 'M4 21a8 8 0 0 1 16 0'],
  bell: ['M18 8a6 6 0 1 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9', 'M10 21h4'],
  shield: ['M12 3 5 6v6c0 4.5 3 8 7 9 4-1 7-4.5 7-9V6z', 'M9 12l2 2 4-4'],
  plus: ['M12 5v14', 'M5 12h14'],
  logout: ['M10 4H5v16h5', 'M14 8l4 4-4 4', 'M18 12H9'],
  check: ['M5 12l4 4L19 6'],
  close: ['M6 6l12 12', 'M18 6L6 18'],
  copy: ['M8 8h11v12H8z', 'M16 8V4H5v12h3'],
  download: ['M12 3v12', 'M8 11l4 4 4-4', 'M4 19h16'],
  target: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18', 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8', 'M12 11v2'],
  file: ['M6 3h9l4 4v14H6z', 'M15 3v5h4', 'M9 13h7', 'M9 17h5'],
  proxy: ['M6 4h12v16H6z', 'M9 9h6', 'M9 13h6', 'M9 17h3'],
  car: ['M5 16v3', 'M19 16v3', 'M4 16h16v-5l-2-5H6l-2 5z', 'M7 13h2', 'M15 13h2'],
  checklist: ['M8 6h12', 'M8 12h12', 'M8 18h12', 'M3 6l1.5 1.5L7 5', 'M3 12l1.5 1.5L7 11', 'M3 18l1.5 1.5L7 17'],
  violation: ['M12 3 2 20h20L12 3z', 'M12 9v5', 'M12 17h.01'],
  chevronLeft: ['M15 18l-6-6 6-6'],
  chevronRight: ['M9 18l6-6-6-6'],
};

interface IconProps extends SVGProps<SVGSVGElement> {
  name: string;
  size?: number;
}

export function Icon({ name, size = 20, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {(paths[name] ?? paths.board).map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

import React from 'react';
const paths = {
  dashboard: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  user: 'M20 21a8 8 0 0 0-16 0 M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z',
  search: 'm21 21-4.3-4.3 M19 10.5a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0',
  briefcase: 'M3 8h18v12H3z M8 8V5h8v3 M3 13h18 M10 13v2h4v-2',
  medal: 'M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12Z M8 14l-1 8 5-3 5 3-1-8',
  settings:
    'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z M9 3h6l1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1Z',
  logout: 'M10 17l5-5-5-5 M15 12H3 M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6',
  arrow: 'M5 12h14 M12 5l7 7-7 7',
  chevron: 'm9 5 7 7-7 7',
  down: 'm6 9 6 6 6-6',
  clock: 'M12 8v4l3 2 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M8 13h8 M8 17h8',
  check: 'm5 12 4 4L19 6',
  plus: 'M12 5v14 M5 12h14',
  close: 'm6 6 12 12 M6 18 18 6',
  menu: 'M4 6h16 M4 12h16 M4 18h16',
  bell: 'M6 8a6 6 0 0 1 12 0v5l3 4H3l3-4Z M10 21h4',
  shield: 'm12 2 9 4v6c0 5-9 10-9 10S3 17 3 12V6Z M8 12l3 3 5-6',
  'check-circle': 'M22 11.1V12a10 10 0 1 1-5.9-9.1 M22 4 12 14l-3-3',
  info: 'M12 11v6 M12 7v.01 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  'alert-circle': 'M12 7v6 M12 17v.01 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  'alert-triangle': 'm12 3 10 18H2Z M12 9v5 M12 17v.01',
  'alert-octagon': 'm8 2 8 0 6 6v8l-6 6H8l-6-6V8Z M12 7v6 M12 17v.01',
  'shield-x': 'm12 2 9 4v6c0 5-9 10-9 10S3 17 3 12V6Z M9 9l6 6 M15 9l-6 6',
};
export function Icon({ name = 'dashboard', size = 20, ...props }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d={paths[name] || paths.dashboard} />
    </svg>
  );
}

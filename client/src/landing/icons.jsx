import React from 'react';

const paths = {
  spark: 'M12 3l1.8 6.2L20 11l-6.2 1.8L12 19l-1.8-6.2L4 11l6.2-1.8L12 3Z|M19 3v4|M17 5h4',
  briefcase: 'M3 8h18v12H3z|M8 8V5h8v3|M3 13h18|M10 13v2h4v-2',
  building:
    'M4 21V5l8-3 8 3v16|M2 21h20|M8 9v1|M12 9v1|M16 9v1|M8 13v1|M12 13v1|M16 13v1|M10 21v-4h4v4',
  graduation: 'M2 10l10-5 10 5-10 5L2 10Z|M6 12v5c3 2.5 9 2.5 12 0v-5|M22 10v6',
  code: 'm8 8-4 4 4 4|m16 8 4 4-4 4|m14 5-4 14',
  globe:
    'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z|M2 12h20|M12 2a15 15 0 0 1 0 20|M12 2a15 15 0 0 0 0 20',
  people:
    'M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2|M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z|M20 21v-2a4 4 0 0 0-3-3.87|M16 3.13a4 4 0 0 1 0 7.75',
  trophy:
    'M8 21h8|M12 17v4|M7 4h10v5a5 5 0 0 1-10 0V4Z|M7 6H4v3a4 4 0 0 0 4 4|M17 6h3v3a4 4 0 0 1-4 4',
  star: 'm12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z',
  rocket:
    'M4.5 16.5c-1.5 1.3-2 4.5-2 4.5s3.2-.5 4.5-2|M12 15l-3-3a22 22 0 0 1 2-3c3-3 7-4 10-4 0 3-1 7-4 10a22 22 0 0 1-3 2l-2-2Z|M9 12H5l-2 3h5|M12 15v4l3 2 2-4|M16 8h.01',
  compass: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z|m16.2 7.8-2.7 5.7-5.7 2.7 2.7-5.7 5.7-2.7Z',
  check: 'm5 12 4 4L19 6',
  shield: 'M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z|m9 12 2 2 4-4',
  payment: 'M3 6h18v12H3z|M3 10h18|M7 15h3',
  arrow: 'M5 12h14|m12 5 7 7-7 7',
  plus: 'M12 5v14|M5 12h14',
  mail: 'M3 5h18v14H3z|m3 7 9 6 9-6',
  phone:
    'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z',
  pin: 'M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12Z|M12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
};

export function Icon({ name, size = 20 }) {
  return (
    <svg
      className={`lv-ico lv-ico-${name}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {(paths[name] || paths.spark).split('|').map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

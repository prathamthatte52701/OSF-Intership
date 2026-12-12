// The panel's sections. Student, company, challenge and submission records need an ID, so they are opened from a
// request or from search rather than from a menu entry.
export const NAV = [
  { title: 'Overview', path: '/support', icon: 'grid' },
  { title: 'Contact requests', path: '/support/requests', icon: 'inbox' },
  { title: 'Search', path: '/support/search', icon: 'list' },
];

// Which menu entry a page belongs to. Overview is only the overview itself, and an investigation belongs to the
// request it was opened from; record pages belong to no entry.
export function activeSection(path) {
  const address = String(path).split('?')[0];
  const own = NAV.find((n) => (n.path === '/support' ? address === n.path : address === n.path || address.startsWith(`${n.path}/`)));
  return own ?? (address.startsWith('/support/investigations/') ? NAV.find((n) => n.path === '/support/requests') : undefined);
}

const paths = {
  search: '<circle cx="10.5" cy="10.5" r="7.3"/><path d="m16 16 5 5"/>',
  settings: '<path d="m9.7 2-.6 2.4-2.2 1.3-2.3-.6-2.3 4 1.7 1.7v2.4l-1.7 1.7 2.3 4 2.3-.6 2.2 1.3.6 2.4h4.6l.6-2.4 2.2-1.3 2.3.6 2.3-4-1.7-1.7v-2.4l1.7-1.7-2.3-4-2.3.6-2.2-1.3-.6-2.4Z"/><circle cx="12" cy="12" r="3.6"/>',
  left: '<path d="m15 6-6 6 6 6"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7.5 3v4M16.5 3v4M3 10h18M8 14h.1M12 14h.1M16 14h.1M8 17.5h.1M12 17.5h.1"/>',
  link: '<path d="m10 14 4-4m-6.8 1.3-2.5 2.5a4.3 4.3 0 0 0 6.1 6.1l3.7-3.7a4.3 4.3 0 0 0 0-6.1M16.8 12.7l2.5-2.5a4.3 4.3 0 0 0-6.1-6.1L9.5 7.8a4.3 4.3 0 0 0 0 6.1"/>',
  enter: '<path d="M20 5v8H4m5-5-5 5 5 5"/>',
  plus: '<path d="M5 12h14M12 5v14"/>',
  all: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  briefcase: '<rect x="2" y="7" width="20" height="14" rx="2.5"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M2 12q10 4 20 0M12 13v3"/>',
  user: '<circle cx="12" cy="7.5" r="4"/><path d="M4 21v-1a8 5.5 0 1 1 16 0v1Z"/>',
  bulb: '<path d="M9 17c0-3.4-4-4-4-8a7 7 0 0 1 14 0c0 4-4 4.6-4 8ZM10 21h4M12 17v-6m-2-1 2 2 2-2"/>',
  bookmark: '<path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-4Z"/>',
  heart: '<path d="M12 21 4 13C-3 5 7-1 12 6c5-7 15-1 8 7Z"/>',
  coffee: '<path d="M3 8h15v6a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6ZM18 9h1a3 3 0 0 1 0 6h-1M6 3v2m4-2v2m4-2v2"/>',
  book: '<rect x="5" y="2" width="15" height="20" rx="2"/><path d="M9 2v20M3 7h4m-4 5h4m-4 5h4m5-9h5"/>',
  tag: '<path d="M3 3h9l9 9a2 2 0 0 1 0 2l-7 7a2 2 0 0 1-2 0l-9-9Z"/><circle cx="8" cy="8" r="1.2"/>',
  star: '<path d="m12 2 3.1 6.45 7 .95-5.1 5 1.2 7.1-6.2-3.3-6.2 3.3L7 14.4l-5.1-5 7-.95Z"/>',
  check: '<path d="m4 12 5 5L20 6" stroke-width="3"/>',
  more: '<path d="M5 12h.1M12 12h.1M19 12h.1" stroke-width="3.5"/>',
  external: '<path d="M6 18 18 6M6 6h12v12" stroke-width="2.4"/>',
  cloud: '<path d="M6.5 18A4.6 4.6 0 0 1 6 9a6.5 6.5 0 0 1 12.6 1.7A3.7 3.7 0 0 1 18 18M9 16l2.5 2.5L16 14"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  trash: '<path d="M3 6h18m-12 0V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7"/>',
  edit: '<path d="m15 5 4 4M4 16 17 3a1.5 1.5 0 0 1 2 0l2 2a1.5 1.5 0 0 1 0 2L8 20l-5 1Z"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/>',
  note: '<path d="M5 3h14v13l-5 5H5ZM9 8h6m-6 4h5M14 21v-5h5"/>',
  github: '<path stroke="none" fill="#26242b" d="M12 .9a11.3 11.3 0 0 0-3.6 22c.6.1.8-.2.8-.6v-2.2c-3.2.7-3.9-1.4-3.9-1.4-.5-1.3-1.3-1.6-1.3-1.6-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.7 1.3 3.3 1 .1-.7.4-1.2.7-1.5-2.6-.3-5.3-1.3-5.3-5.7 0-1.2.5-2.3 1.2-3.1-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.2 1.2a11 11 0 0 1 5.8 0C17.1 4.9 18 5.2 18 5.2c.7 1.6.3 2.8.2 3.1.7.8 1.2 1.9 1.2 3.1 0 4.4-2.7 5.4-5.3 5.7.5.4.8 1 .8 2.1v3.1c0 .4.2.7.8.6A11.3 11.3 0 0 0 12 .9Z"/>',
  slack: '<g stroke-width="4.6"><path d="M3.2 9.1h5.9M9.1 3.2h-.1" stroke="#24b6df"/><path d="M14.9 3.2v5.9m5.9 0h.1" stroke="#27ad83"/><path d="M20.8 14.9h-5.9m0 5.9h.1" stroke="#edaf24"/><path d="M9.1 20.8v-5.9m-5.9 0h-.1" stroke="#df2359"/></g>'
};

export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [k, v] of Object.entries({
    viewBox: '0 0 24 24', 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor',
    'stroke-width': '1.9', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', class: 'icon'
  })) svg.setAttribute(k, v);
  svg.innerHTML = paths[name];
  return svg;
}

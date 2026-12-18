const paths = {
  back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7',
  collapseFiles: 'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM9 3v18m8-12-3 3 3 3',
  expandFiles: 'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM9 3v18m5-12 3 3-3 3',
  undo: 'M9 5 3 10l6 5M3 10h11q6 0 6 6v2',
  redo: 'm15 5 6 5-6 5m6-5H10q-6 0-6 6v2',
  sync: 'M20 5v5h-5M4 19v-5h5M5 9a7.4 7.4 0 0 1 12-3l3 3M4 15l3 3a7.4 7.4 0 0 0 12-3',
  inspector: 'M4 3.5h16q1.5 0 1.5 2v13q0 2-1.5 2H4q-1.5 0-1.5-2v-13q0-2 1.5-2zM14 4v16M17 8h1m-1 3h1',
  close: 'M6 6l12 12M6 18 18 6', plus:'M4 12h16M12 4v16', minus:'M4 12h16',
  relation: 'M3 15a9 9 0 0 1 18 0l-4-3m4 3 1-5M2 17h3v3H2z',
  summary: 'M3 3q4 0 4 4t4 5q-4 1-4 5t-4 4M14 9h7v6h-7z',
  boundary: 'M8 4H4v4m7-4h3m3 0h3v4m0 3v3m0 3v3h-4m-3 0h-3m-3 0H4v-4m0-3v-2',
  zone: 'M3 6q0-2 2-2h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2ZM3 9h8l2-5',
  labels: 'M3 13 13 3h7l1 8-10 10-8-8ZM16 7h.1v.1',
  task: 'M10 20H5q-2 0-2-2V6q0-2 2-2h12q2 0 2 2v4M7 8h8M7 12h4m2 5 3 3 6-7',
  marker: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM8 14q4 5 8 0M9 9h.1M15 9h.1',
  add: 'M3 12h18M12 3v18', addSibling: 'M5 3h14v5H5zM5 16h14v5H5zM12 9v6',
  edit: 'm15 5 4 4M4 20l4.5-1 12-12a2.8 2.8 0 0 0-4-4l-12 12Z',
  attach: 'm20.5 11.5-9 9a5.3 5.3 0 0 1-7.5-7.5L14 3a3.5 3.5 0 0 1 5 5L9 18a1.8 1.8 0 0 1-2.5-2.5l9-9',
  remove: 'M3 6h18M9 6V3h6v3M6 6l1 14h10l1-14M10 10v6m4-6v6',
  more: 'M5 12h.2M12 12h.2M19 12h.2', down: 'm6 9 6 6 6-6',
  fit: 'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
  overview: 'M7 6h14M7 12h14M7 18h14M3 6h.3M3 12h.3M3 18h.3',
  gantt: 'M3 3v18h18M7 6h7v2H7zM11 11h9v2h-9zM6 16h6v2H6z',
  zen: 'M8 3H5Q3 3 3 5v3m13-5h3q2 0 2 2v3M3 16v3q0 2 2 2h3m13-5v3q0 2-2 2h-3',
  play: 'M3 4h18v13H3zM7 21h10m-5 0v-4m-2-9 5 3-5 3Z',
  note: 'M4 3h16v12l-6 6H4zM14 21v-6h6M8 8h8m-8 4h4',
  photo: 'M3 4h18v16H3ZM3 17l6-6 5 5 3-3 4 4m-5-9h.1',
  audio: 'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 10a7 7 0 0 0 14 0M12 17v4m-3 0h6',
  link: 'M9 14l6-5m-5-1 3-3a4.5 4.5 0 1 1 6 6l-3 3m-2 2-3 3a4.5 4.5 0 1 1-6-6l3-3',
  todo: 'M4 4h16v16H4zm4 8 3 3 5-6',
  callout: 'M3 4h18v13h-9l-6 4v-4H3ZM7 9h10m-10 4h6',
  equation: 'M19 7V4H5l8 8-8 8h14v-3',
  sticker: 'M4 4h16v10l-6 6H4ZM14 20v-6h6M9 9h.1M15 9h.1',
  logic: 'M3 10h6v4H3zM9 12h3q1 0 2-4t3-4h4m-9 8q1 0 2 4t3 4h4m-9-8h9',
  org: 'M9 2h6v5H9zM3 16h6v5H3zm12 0h6v5h-6zM12 7v5M6 16v-4h12v4',
  both: 'M9 10h6v4H9zm0 2C6 12 6 5 2 5m7 7c-3 0-3 7-7 7m13-7c3 0 3-7 7-7m-7 7c3 0 3 7 7 7',
  copy: 'M9 9h12v12H9ZM4 15H3V3h12v2', cut: 'M4 3l16 18M4 21 20 3M6 7a3 3 0 1 1-3-3M6 17a3 3 0 1 0-3 3',
  paste: 'M7 5H4v16h16V5h-3M8 3h8v4H8zM8 12h8m-8 4h5',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',
  export: 'M12 16V3m-5 5 5-5 5 5M4 13v7h16v-7', check: 'M4 12l5 5L20 6',
  importMap: 'M12 3v13m-5-5 5 5 5-5M4 14v6h16v-6',
  alignLeft: 'M4 5h16M4 10h9M4 15h16M4 20h9', alignCenter: 'M4 5h16M7 10h10M4 15h16M7 20h10',
  alignRight: 'M4 5h16M11 10h9M4 15h16M11 20h9',
  multi: 'M8 8h13v13H8ZM4 15H3V3h12v2M11 14l3 3 4-5',
  duplicate: 'M9 9h12v12H9ZM4 15H3V3h12v2M12 15h6m-3-3v6',
  moveLeft: 'M21 12H3m7-7-7 7 7 7', moveRight: 'M3 12h18m-7-7 7 7-7 7',
};

export function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('viewBox', '0 0 24 24');
  path.setAttribute('d', paths[name] || paths.more);
  if (name === 'more') path.setAttribute('stroke-width', '3.5');
  svg.append(path);
  return svg;
}

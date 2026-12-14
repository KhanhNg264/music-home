const paths = {
  home: "m3 10 9-7 9 7v10H3zm6 10v-6h6v6",
  record: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Zm-7 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM5 12a7 7 0 0 1 7-7m7 7a7 7 0 0 1-7 7",
  heart: "M20.8 5.7a5.1 5.1 0 0 0-7.2 0L12 7.3l-1.6-1.6a5.1 5.1 0 0 0-7.2 7.2l1.6 1.6L12 22l7.2-7.5 1.6-1.6a5.1 5.1 0 0 0 0-7.2Z",
  search: "M16 16l4 4M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z",
  user: "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2",
  plus: "M12 5v14m-7-7h14",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4",
  arrow: "M4 12h15m-6-6 6 6-6 6",
  library: "M4 5v14m5-14v14m5-13 5 12",
  more: "M5 12h.01m6.99 0h.01m6.99 0h.01",
  previous: "M5 5v14m14-14L8 12l11 7z",
  next: "M19 5v14M5 5l11 7-11 7z",
  play: "M8 5l12 7-12 7z",
  pause: "M9 5v14m6-14v14",
  sound: "M3 9h4l5-4v14l-5-4H3zm13 0a4 4 0 0 1 0 6m2.5-8.5a8 8 0 0 1 0 11",
  muted: "M3 9h4l5-4v14l-5-4H3zm13 1 5 5m0-5-5 5",
  repeat: "m17 2 4 4-4 4m4-4H7a4 4 0 0 0-4 4m4 12-4-4 4-4m-4 4h14a4 4 0 0 0 4-4",
  shuffle: "M3 6h2c4 0 6 12 10 12h6m-4-4 4 4-4 4M3 18h2c4 0 6-12 10-12h6m-4-4 4 4-4 4",
  queue: "M3 6h18M3 12h12M3 18h12m3-5 3 2-3 2z",
  music: "M9 17V6l11-2v11M9 17a3 2 0 1 1-6 0 3 2 0 1 1 6 0zm11-2a3 2 0 1 1-6 0 3 2 0 1 1 6 0z",
};

export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={name === "more" ? 3.5 : 1.75} strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  );
}

const PATHS = {
  play: <path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none" />,
  pause: <path d="M8 5v14M16 5v14" strokeWidth="3" />,
  back: <><path d="M18 5.5v13L9 12z" fill="currentColor" stroke="none" /><path d="M6 5.5v13" strokeWidth="2.4" /></>,
  forward: <><path d="M6 5.5v13l9-6.5z" fill="currentColor" stroke="none" /><path d="M18 5.5v13" strokeWidth="2.4" /></>,
  restart: <><path d="M4.5 12a7.5 7.5 0 1 0 2.6-5.7" /><path d="M7.6 2.6 7 6.6l4 .5" /></>,
  left: <path d="M20 12H5m6-6.5L4.5 12l6.500 6.500" />,
  right: <path d="M4 12h15m-6-6.500L19.500 12 13 18.500" />,
  help: <><circle cx="12" cy="12" r="9" /><path d="M9.300 9.500a2.700 2.700 0 1 1 3.900 2.400c-.8.4-1.200.9-1.200 1.800M12 16.800v.1" /></>,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  tune: <path d="M12 3v3M12 18v3M4.200 7.500l2.600 1.500M17.200 15l2.600 1.500M4.200 16.500 6.800 15M17.200 9l2.600-1.500M15.500 12a3.500 3.500 0 1 1-7 0 3.500 3.500 0 0 1 7 0z" />,
  check: <path d="M5 12.500l4.500 4.500L19 7.500" />,
  stand: <path d="M12 20V8m-4.500 4L12 7.500 16.500 12M6 20h12M12 3.600v.1" />,
}
export const Icon = ({ name, size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {PATHS[name]}
  </svg>
)

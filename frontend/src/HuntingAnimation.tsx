import { useId } from "react";

// Decorative only: playback follows the experiment, never its numeric progress.
export function HuntingAnimation({ running }: { running: boolean }) {
  const id = useId().replace(/:/g, "");
  return <div className={`hunting-animation${running ? " is-running" : ""}`} aria-hidden="true">
    <svg viewBox="0 0 440 138" focusable="false">
      <defs>
        <linearGradient id={`${id}-sky`} x2="0" y2="1">
          <stop stopColor="#edf5f0" /><stop offset="1" stopColor="#fcfcf6" />
        </linearGradient>
        <linearGradient id={`${id}-fur`} x2="0" y2="1">
          <stop stopColor="#cb985f" /><stop offset="1" stopColor="#a87043" />
        </linearGradient>
        <clipPath id={`${id}-frame`}><rect x="1" y="1" width="438" height="136" rx="25" /></clipPath>
      </defs>
      <g clipPath={`url(#${id}-frame)`}>
        <path d="M0 0h440v138H0z" fill={`url(#${id}-sky)`} />
        <circle cx="343" cy="30" r="15" fill="#ebcf89" opacity=".65" />
        <g fill="#fff" opacity=".85" className="hunt-clouds">
          <path d="M59 32c-2-7 7-12 13-7 3-12 21-9 22 1 8-3 14 2 13 6z" />
          <path d="M227 20c0-6 8-8 12-4 5-8 15-5 17 1 6-1 10 1 10 3z" />
        </g>
        <path d="m-18 90 58-48 27 26 35-44 63 59 37-30 45 32 52-47 55 48 48-30 59 43v34H0z" fill="#dce9de" />
        <path d="m81 50 21-26 30 28-22-6-9 5-7-8z" fill="#f6f8f0" />
        <path d="M-20 100Q53 70 120 86t142-2 198 8v55H0z" fill="#b9cfbd" />
        <g fill="#87aa99">
          <path d="M25 100V56h3v44z" /><path d="m26 34-15 25h8L7 77h38L33 59h8z" />
          <path d="M406 102V63h3v39z" /><path d="m408 42-13 23h7l-12 18h35l-11-18h7z" />
          <path d="m374 61-9 17h5l-8 13h25l-8-13h4z" opacity=".65" />
        </g>
        <path d="M0 112q80-15 158-4t146-1 136 1v35H0z" fill="#e5e9d7" />
        <path d="M0 119q88-9 166-1t153-1 121 1" fill="none" stroke="#c8d4b9" strokeWidth="1.5" />
        <g className="hunt-terrain" fill="none" stroke="#9bb293" strokeWidth="1.3" strokeLinecap="round">
          <path d="m8 113 2-6 3 6m41 8 5-2m69 7 6-1m39-12 2-6 3 7m55 10 7-1m55-7 3-7 2 7m49 7 6-2m55-11 2-8 4 8m48 10 7-1m38-4 3-7 3 7m49 6 5-2" />
        </g>
        <ellipse cx="109" cy="116" rx="23" ry="3" fill="#58745d" opacity=".13" />
        <ellipse cx="188" cy="116" rx="23" ry="3" fill="#58745d" opacity=".13" />
        <ellipse cx="307" cy="116" rx="33" ry="3" fill="#58745d" opacity=".13" />
        <g transform="translate(64 23) scale(.82)"><HunterFigure secondary /></g>
        <g transform="translate(138 3)"><HunterFigure /></g>
        <g className="hunt-deer">
          <g className="hunt-deer-backlegs" fill="none" stroke="#826048" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="m286 92-10 13-8 9h-4m46-22 2 14 10 8h4" />
          </g>
          <path d="M276 82q-7-1-11-7 8 0 15 4" fill="#f1e2c9" stroke="#b68c61" strokeWidth="1.2" />
          <path d="M275 83c3-15 25-15 39-9l12-16 7 3-3 25c-4 15-21 16-36 12-11-1-18-6-19-15z" fill={`url(#${id}-fur)`} />
          <path d="M279 88q10 9 27 7l15-9q-7 15-26 11-12-1-16-9" fill="#ecd7b9" />
          <path d="m322 73 5-16 7 3-5 21" fill="#dfb887" />
          <path d="M325 61q-1-10 9-12l13 5 3 6q-10 8-20 4z" fill="#c99b6a" />
          <path d="m331 52-6-10q9 1 12 9m2 0 3-8q5 5 2 11" fill="#b18860" />
          <path d="m330 49-6-15 1-9m0 13-8-5m7-1-5-8m19 27 1-15 6-8m-7 12 10-4m-7-2 1-9" fill="none" stroke="#836d51" strokeWidth="2" strokeLinecap="round" />
          <circle cx="341" cy="55.5" r="1.6" fill="#393e32" />
          <path d="m348 56 3 2-2 2" fill="#4b4537" />
          <path d="M288 79q12-3 23 2" fill="none" stroke="#e1bd8e" strokeWidth="1.3" />
          <g fill="#ecd4ad"><ellipse cx="288" cy="81" rx="1.5" ry="1" /><ellipse cx="297" cy="83" rx="1.5" ry="1" /><ellipse cx="304" cy="79" rx="1.5" ry="1" /></g>
          <g className="hunt-deer-frontlegs" fill="none" stroke="#a47950" strokeWidth="3.7" strokeLinecap="round" strokeLinejoin="round">
            <path d="m287 94 5 12-7 9h-4m37-24 9 10 14 5h4" />
          </g>
        </g>
        <g className="hunt-dust" fill="#aebc9c" opacity=".6"><ellipse cx="75" cy="116" rx="4" ry="1.3" /><ellipse cx="151" cy="117" rx="4" ry="1.3" /><ellipse cx="263" cy="118" rx="5" ry="1.3" /></g>
        <path d="m16 138 3-14 3 14m4 0 1-8 4 8m382 0 3-12 3 12m4 0 4-17 3 17" fill="#7e9d81" />
      </g>
    </svg>
  </div>;
}

function HunterFigure({ secondary = false }: { secondary?: boolean }) {
  return <g className={`hunt-person${secondary ? " hunt-person-secondary" : ""}`}>
    <g className="hunt-leg-back" fill="none" stroke="#8d5739" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round"><path d="m43 79-6 18-15 10-6 1" /></g>
    <path d="m39 46-8 12-11-4" fill="none" stroke="#955c3e" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M39 40q9-6 17 2l-2 23-19 2z" fill="#bd8558" />
    <path d="m37 40 8-3 7 27-15 2-4-7z" fill={secondary ? "#6e8a75" : "#785240"} />
    <path d="m36 62 20-2 5 20-8-2-4 4-5-3-6 3-5-3z" fill={secondary ? "#668574" : "#a5794b"} />
    <path d="m35 63 21-1" stroke="#453d30" strokeWidth="2.5" /><path d="m42 67 2 5m7-6 2 7" stroke="#d9bc86" strokeWidth="1.5" />
    <g className="hunt-leg-front" fill="none" stroke="#b97f53" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round"><path d="m51 79 12 15 12 8 6-1" /></g>
    <path d="m42 31 1 8 8 1 1-10" fill="#ae704a" />
    <path d="M38 22q-1-10 9-11 10 0 12 12l-1 8-6 5-9-2z" fill="#c08a5d" />
    <path d="M37 25q-5-10 3-17 9-5 16 2 5 3 4 12l-5-3-3-5-7 6-2 8z" fill="#443e32" />
    <path d="m56 23 4 4-4 1m-5 2 5 1-3 5-7-2" fill="#704b36" />
    <circle cx="54" cy="22" r="1" fill="#343c30" />
    <path d="m38 16 18-3" stroke={secondary ? "#c3b989" : "#739b87"} strokeWidth="2" />
    <g className="hunt-spear-arm">
      <path d="m53 43 12 11 16-9" fill="none" stroke="#c08a5d" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="m71 49 43-27" stroke="#806549" strokeWidth="2.2" strokeLinecap="round" />
      <path d="m110 23 12-5-7 10-1-5z" fill="#4b6863" /><path d="m111 24 3 3m-6-1 3 3" stroke="#d8c49b" strokeWidth="1" />
    </g>
  </g>;
}

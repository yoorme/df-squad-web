import { useId } from "react";

// One vector scene across breakpoints. Use the current theme's tonal roles;
// the wide crop leaves the leading edge free for the page title.
export function Landscape({ wide = false }: { wide?: boolean }) {
  const id = useId().replace(/[^\w-]/g, "");
  const ref = (name: string) => "#" + id + name;
  const paint = (name: string) => "url(" + ref(name) + ")";
  return (
    <svg viewBox={wide ? "0 115 600 355" : "0 0 600 620"} preserveAspectRatio="xMidYMid slice"
      className="landscape" focusable="false" aria-hidden="true">
      <defs>
        <linearGradient id={id+"sky"} x2="0" y2="1">
          <stop stopColor="var(--sky)" />
          <stop offset=".61" stopColor="var(--horizon)" />
          <stop offset="1" stopColor="var(--ridge)" />
        </linearGradient>
        <linearGradient id={id+"mist"} x2="0" y2="1">
          <stop stopColor="var(--ridge)" />
          <stop offset="1" stopColor="var(--horizon)" />
        </linearGradient>
        <linearGradient id={id+"rock"} x2=".3" y2="1">
          <stop stopColor="var(--rock)" />
          <stop offset="1" stopColor="var(--ridge)" />
        </linearGradient>
        <path id={id+"tree"} d="M0 0 -3 12 -1 11 -6 22 -3 21 -9 34 -5 33 -12 46 -7 44 -14 56 -2 54 -2 61 2 61 2 54 14 56 8 43 12 45 5 32 9 33 3 20 6 21 1 10 3 11Z" />
        <g id={id+"grove"}>
          {[0.58,0.84,0.45,1,0.75,0.54,0.88,0.6,0.73,0.38].map((s,i) =>
            <use key={i} href={ref("tree")} transform={`translate(${i*11} ${-54*s}) scale(${s})`} />)}
        </g>
        <g id={id+"heli"} fill="currentColor">
          <path d="M-64-7h31l9-6h17l2-5h10l4 5h8l6 4 11 1 14 9 6 1c4 2 6 7 1 9L39 15 3 17l-6 2h-17l-13-9-39-11-8 5h-4l4-9-9-16h6l14 14z" />
          <path d="m-82-7-12 4v2l16-2zM-4-25h4v10h-4zM-10-25l5-2h7l6 2-5 2H-7zM-31-3l-12 7 18 1 8-7zm0-7 9-5 12-1-2 4z"/>
          <path fill="var(--window)" d="m31-6 10 7-9 1-4-8zm-7 0 3 8H16v-8zM3-6h9v8H3zm-13 0h9v8h-9zm-12 1h7v6h-7z"/>
          <path fill="none" stroke="currentColor" strokeWidth="2.5" d="M31 13l4 7m-53-7-2 7m-7 0h68l5-3"/>
          <path className="rotor" d="M-99-25.5-3-27l95 1.5v1L-3-24l-96-.5z" />
          <circle cx="-79" cy="-6" r="12" fill="none" stroke="currentColor" opacity=".3"/>
          <path stroke="currentColor" strokeWidth="2" d="m-87-15 16 18m-17-1 18-16" />
          <path stroke="#ffb170" strokeWidth="2" d="m-83-19-5-2m67 31h9"/>
        </g>
      </defs>
      <path fill={paint("sky")} d="M0 0h600v620H0z" />
      <g opacity=".39" stroke="var(--snow)" fill="none" strokeWidth="1.25">
        {Array.from({length:12},(_,i)=>
          <path key={i} transform={`translate(${i*11} ${-i*10})`} d="M242-12q-20 80 89 98c76 13 64 62 157 67 82 5 54 70 136 79" />)}
      </g>
      <circle cx="427" cy="286" r="108" fill="var(--sun)" opacity=".16" />
      <circle cx="427" cy="286" r="92" fill="var(--sun)" />
      <g className="mist" fill="var(--snow)" opacity=".55">
        <path d="M-24 233h224l-28-3-14-5-39 1-20-5-33 4-19-2-11 5zM320 307l77-2 34-5 15-7 50-1 49-13 78 2v26zM76 249l68-4 19 2 66 2z" />
        <path d="m275 264 39-3 20-5 20 3 17 1 20 4zm145-85 70-2 20-4 6 1 13-4 41 7 60 2z" />
      </g>
      <g color="var(--ink)" transform="translate(315 226) rotate(-9)">
        <g className="fly-in"><use href={ref("heli")} /></g>
      </g>
      <use className="wingman" href={ref("heli")} transform="translate(128 275) rotate(-6) scale(.38)" color="var(--rock)" />
      <path fill={paint("mist")} d="M0 348l47-18 31 7 66-34 36 17 46-19 17 5 28-12 54 38 43-13 36 22 19-4 35 16 142-81v348H0Z" />
      <path fill={paint("rock")} d="m0 284 52 36 11-2 30 13 35 27 39-8 47-29 18 4 63-49 42 33 16-1 28 19 7-3 40 31 54-14 61-40 57-16v335H0Z"/>
      <path fill="var(--snow)" opacity=".9" d="m232 325 63-49 42 33 16-1 28 19-42-11 16 21-38-27-6 4-16-26-21 36 9-25-23 19 2-6-43 35zm125 16 31-17 40 31-34-15-6-8zm-160-9 17-11 18 4-18 4-28 20z" />
      <path fill="var(--rock)" d="M0 302l60 32 50 11 85 44 41-5 23 10 58-23 28 8 60-16 41 4 72-42 39-3 43-28v326H0Z"/>
      <path fill={paint("mist")} d="M0 386l170 10 49 14 71-7 68 9 116-30 126-15v253H0z"/>
      <path fill="var(--pine)" d="M600 321l-82 45-38 6-23 11-32 8-29 21-50 14-39 23 148-12 145-34z" />
      <g fill="var(--pine)">
        {[0,1,2,3,4,5,6].map(i=><use key={i} href={ref("grove")} transform={`translate(${321+i*43} ${448-i*16}) rotate(-18) scale(.46)`} />)}
      </g>
      <path fill="var(--ink)" opacity=".82" d="M0 344l57 10 58 48 33 17 52 2 16 28 57 22 52 33L0 602z"/>
      <g fill="var(--ink)" transform="translate(170 413) rotate(4) scale(1.14)">
        <path d="M-28-6h62l9 5-9 7h-58l-11-8zm5-2 6-9 28 1 8 9zm13-10v-5h9v5zm24 2 18-2v4l-18 2zm14-1 42-4v3l-42 3z"/>
        <path stroke="var(--ink)" strokeWidth="1.2" d="m-19-15-3-22m9 20-1-11"/>
        <path d="M-27 6h58l-6 5h-47z"/>
        {Array.from({length:7},(_,i)=><circle key={i} fill="var(--rock)" cx={i*7-20} cy="6" r="2.4"/>)}
      </g>
      <g className="objective">
        <path d="M344 372v-35" stroke="var(--snow)" strokeDasharray="3 3" strokeWidth="2"/>
        <circle cx="344" cy="373" r="3" fill="var(--snow)"/>
        <path d="M344 300l20 20-20 20-20-20Z" fill="var(--ink)" stroke="var(--snow)" strokeWidth="2.5"/>
        <path d="M340 328v-16m1 2h10l-2 4 2 4h-10" stroke="white" strokeWidth="2" fill="white"/>
      </g>
      <g fill="var(--ink)">
        <use href={ref("grove")} transform="translate(-5 358) rotate(22) scale(.86)" />
        <use href={ref("grove")} transform="translate(60 390) rotate(19) scale(.58)" />
        <use href={ref("grove")} transform="translate(196 435) rotate(23) scale(.46)" />
      </g>
      <g stroke="var(--ink)" fill="var(--ink)" strokeLinejoin="round">
        <path d="M479 437l22-152 22 152h-44L516 396h-30l26-32h-22l19-24h-15l10-21h-6l11 21-19 24 26 32h-30l37 41M501 285v-38m-12 68h24m-18-13h12m-23 40h34" fill="none" strokeWidth="3"/>
        <path d="M501 271 423 447m78-176 74 176M501 315l-61 121m61-121 61 126" fill="none" strokeWidth="1"/>
        <path d="M494 262h3v24h-3zm11-6h3v23h-3zm-16 47h4v14h-4zm21 11h5v16h-5zm-52 110h43v16h-43zm78-13h45v13h-45z"/>
        <circle cx="510" cy="298" r="6" />
        <circle cx="501" cy="246" r="3.5" fill="#ff845b" stroke="none"/>
      </g>
      <path fill="var(--ink)" d="m600 384-39 27-78 16-29 5-47 30-61 19-41 37L0 569v51h600z"/>
      <path fill="var(--pine)" opacity=".62" d="m600 443-127 30-50 34-19 32-77 4-100 48 373 18Z"/>
      <g fill="var(--near)">
        <path d="M0 459l64 23 54 50 45 5 48 21 55 3 25 19 74-21 55-25 64-9 116-56v151H0Z"/>
        <use href={ref("grove")} transform="translate(-20 459) rotate(25) scale(1.8)" />
        <use href={ref("grove")} transform="translate(126 542) rotate(11) scale(.94)" />
        <use href={ref("grove")} transform="translate(363 565) rotate(-15) scale(1.12)" />
        <use href={ref("grove")} transform="translate(465 535) rotate(-23) scale(1.8)" />
        <use href={ref("tree")} transform="translate(559 336) scale(3.2)" />
        <use href={ref("tree")} transform="translate(28 362) scale(3.8)" />
      </g>
    </svg>
  );
}

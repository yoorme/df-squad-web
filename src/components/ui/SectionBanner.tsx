import { Landscape } from "@/components/theme/Landscape";

export function SectionBanner({ title, subtitle }: { title: string; subtitle: string }) {
  return <header className="section-banner">
    <svg className="banner-trail" viewBox="0 0 480 180" fill="none" aria-hidden>
      <path d="M0 134c86 50 93-73 193-49s97 87 166 21q35-34 106-34" stroke="currentColor" strokeWidth="1.6" strokeDasharray="5 6" />
      <path d="M185 84l9-9 9 9-9 9z" fill="var(--sky)" stroke="currentColor" strokeWidth="2"/>
      <path d="m370 96 12-6-13-2 2 3zm-11 4 11-7-12-1 2 3z" fill="currentColor"/>
      <path d="M145 15v13m-6.5-6.5h13m116 135v13m-6.5-6.5h13m-222-117v13m-6.5-6.5h13" stroke="currentColor" strokeWidth="1.5"/>
    </svg>
    <Landscape wide/>
    <div>
      <h1>{title}</h1>
      <p>{subtitle}<b>20v20</b></p>
    </div>
  </header>;
}

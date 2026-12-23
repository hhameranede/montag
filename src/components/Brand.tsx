import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

export function ArrowIcon(props: IconProps) {
  return <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" {...props}><path d="M5 15 15 5M6 5h9v9" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

export function SearchIcon(props: IconProps) {
  return <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}><circle cx="10.8" cy="10.8" r="6.8" stroke="currentColor" strokeWidth="1.7"/><path d="m16 16 4.2 4.2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"/></svg>;
}

export function PulseIcon(props: IconProps) {
  return <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}><path d="M3 12h4l2.3-6.2L14 18l2.4-6H21" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg>;
}

export function CheckIcon(props: IconProps) {
  return <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" {...props}><path d="m4.5 10.2 3.4 3.4 7.6-7.4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>;
}

export function SparkIcon(props: IconProps) {
  return <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}><path d="m12 2 1.9 6.1L20 10l-6.1 1.9L12 18l-1.9-6.1L4 10l6.1-1.9L12 2Z" stroke="currentColor" strokeWidth="1.45" strokeLinejoin="round"/><path d="m19 15 .9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z" fill="currentColor"/></svg>;
}

export function GridIcon(props: IconProps) {
  return <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}><rect x="3.7" y="3.7" width="6.2" height="6.2" rx="1.3" stroke="currentColor" strokeWidth="1.6"/><rect x="14.1" y="3.7" width="6.2" height="6.2" rx="1.3" stroke="currentColor" strokeWidth="1.6"/><rect x="3.7" y="14.1" width="6.2" height="6.2" rx="1.3" stroke="currentColor" strokeWidth="1.6"/><rect x="14.1" y="14.1" width="6.2" height="6.2" rx="1.3" stroke="currentColor" strokeWidth="1.6"/></svg>;
}

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <a className={`brand ${compact ? "brand-compact" : ""}`} href="#top" aria-label="OrgaRank home">
      <svg className="brand-symbol" viewBox="0 0 40 40" fill="none" aria-hidden="true">
        <rect x="1" y="1" width="38" height="38" rx="12" fill="#1B2B25"/>
        <path d="M10 25.5V14.5L20 9L30 14.5V25.5L20 31L10 25.5Z" stroke="#D9EC9B" strokeWidth="1.8" strokeLinejoin="round"/>
        <path d="M15.5 23V18.3L20 15.8L24.5 18.3V23" stroke="#D9EC9B" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
        <circle cx="20" cy="24.5" r="1.65" fill="#D9EC9B"/>
      </svg>
      {!compact && <span>Orga<span>Rank</span></span>}
    </a>
  );
}

import markSvg from '@/assets/logo-mark.svg?raw';

// Traspotify's mark: a simple beamed double-note, recoloured to currentColor
// so it follows the text colour it sits in. viewBox is 598 x 628.
const markup = markSvg.replace(/width="\d+" height="\d+"/, 'width="100%" height="100%"');

export function LogoMark({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={className}
      style={{ display: 'inline-flex', width: size, height: (size * 628) / 598 }}
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}

import logoIcon from '@/assets/logo-icon.svg';

// Traspotify's app icon: a white beamed double-note on a black rounded tile.
// The tile and its corner radius are baked into the SVG (the same artwork as
// the favicon and the Android launcher icon), so it reads as the app icon at
// any size, on any background.
export function LogoMark({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <img
      src={logoIcon}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      draggable={false}
      className={className}
      style={{ width: size, height: size, flex: 'none' }}
    />
  );
}

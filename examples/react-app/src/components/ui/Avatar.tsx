import type { CSSProperties } from "react";

import { initials } from "../../data";

/** A stable hue from a name, so a person keeps one color everywhere. */
const hue = (key: string) => {
  let h = 0;
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
};

export function Avatar({ name, size = 30, label }: { name: string; size?: number; label?: string }) {
  const style = { "--h": hue(name), width: size, height: size, fontSize: Math.round(size * 0.4) } as CSSProperties;
  return (
    <span className="avatar tinted" style={style} role="img" aria-label={label ?? name} title={label ?? name}>
      {initials(name)}
    </span>
  );
}

/** Up to four avatars that overlap, and a "+2" for the rest. */
export function AvatarStack({ names, max = 4 }: { names: string[]; max?: number }) {
  const shown = names.slice(0, max);
  return (
    <span className="avatar-stack">
      {shown.map((n) => (
        <Avatar key={n} name={n} size={26} />
      ))}
      {names.length > max && <span className="avatar more">+{names.length - max}</span>}
    </span>
  );
}

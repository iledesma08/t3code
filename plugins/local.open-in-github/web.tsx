import type { ThreadDetailsOpenInProps, WebPluginHost } from "@t3tools/plugin-sdk/web";

const CSS = `
.t3-oir-row { display: flex; height: 32px; min-width: 0; align-items: center; gap: 10px; padding: 0 10px; border-radius: 8px; font: inherit; font-size: 13px; font-weight: 500; color: color-mix(in srgb, var(--foreground) 80%, transparent); text-decoration: none; outline: none; }
.t3-oir-row:hover { background: color-mix(in srgb, var(--foreground) 6%, transparent); }
.t3-oir-row:focus-visible { box-shadow: inset 0 0 0 2px var(--ring, #888); }
.t3-oir-icon { width: 16px; height: 16px; flex-shrink: 0; color: var(--muted-foreground, #888); }
.t3-oir-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
`;

function ExternalLinkIcon() {
  return (
    <svg
      aria-hidden="true"
      className="t3-oir-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M15 3h6v6" />
      <path d="M10 14 21 3" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </svg>
  );
}

function OpenInRepository(props: ThreadDetailsOpenInProps) {
  if (props.repository === null) return null;
  const { Icon, label, url } = props.repository;
  return (
    <a className="t3-oir-row" href={url} target="_blank" rel="noopener noreferrer">
      {Icon ? <Icon className="t3-oir-icon" /> : <ExternalLinkIcon />}
      <span className="t3-oir-label">{label}</span>
    </a>
  );
}

export default function activate(host: WebPluginHost) {
  host.style(CSS);
  host.register([
    {
      slot: "thread-details.open-in",
      component: OpenInRepository,
    },
  ]);
}

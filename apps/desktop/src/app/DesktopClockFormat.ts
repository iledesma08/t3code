import * as HostProcess from "@t3tools/shared/HostProcess";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

export class DesktopClockFormat extends Context.Service<
  DesktopClockFormat,
  {
    readonly hourCycle: "h12" | "h23" | undefined;
  }
>()("@t3tools/desktop/app/DesktopClockFormat") {}

// GNOME and Cinnamon keep the 12h/24h choice apart from LC_TIME. A schema's default is what its
// own desktop's clock shows, so each is only read inside a session of that desktop.
const CLOCK_FORMATS = [
  {
    desktops: ["GNOME"],
    key: ["org.gnome.desktop.interface", "clock-format"],
    hourCycles: { "'24h'": "h23", "'12h'": "h12" },
  },
  {
    desktops: ["X-CINNAMON", "CINNAMON"],
    key: ["org.cinnamon.desktop.interface", "clock-use-24h"],
    hourCycles: { true: "h23", false: "h12" },
  },
] as const;

export const readDesktopHourCycle = Effect.gen(function* () {
  const env = yield* HostProcess.Environment;
  const session = env.XDG_CURRENT_DESKTOP?.toUpperCase().split(":") ?? [];
  const format = CLOCK_FORMATS.find(({ desktops }) =>
    desktops.some((desktop) => session.includes(desktop)),
  );
  if (!format) return undefined;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const output = yield* spawner.string(
    ChildProcess.make("gsettings", ["get", ...format.key], {
      stdin: "ignore",
      stderr: "ignore",
      forceKillAfter: "1 second",
    }),
  );
  const hourCycles: Partial<Record<string, "h12" | "h23">> = format.hourCycles;
  return hourCycles[output.trim()];
}).pipe(
  Effect.timeout("2 seconds"),
  Effect.orElseSucceed(() => undefined),
);

const make = Effect.gen(function* () {
  const platform = yield* HostProcess.Platform;
  // Resolved before any window exists because the renderer reads the locale synchronously.
  const hourCycle = platform === "linux" ? yield* readDesktopHourCycle : undefined;
  return DesktopClockFormat.of({ hourCycle });
});

export const layer = Layer.effect(DesktopClockFormat, make);

import { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { type RepositoryIdentity } from "@t3tools/contracts/environment";
import { SourceControlProviderKind } from "@t3tools/contracts/sourceControl";
import { expect, it } from "vite-plus/test";

import { buildThreadDetailsOpenInProps } from "./threadDetailsOpenInModel";

const environmentId = EnvironmentId.make("local");
const label = (providerName: string) => `Open in ${providerName}`;

function identity(input: {
  readonly remoteUrl: string;
  readonly canonicalKey?: string;
  readonly provider?: string;
}): RepositoryIdentity {
  return {
    canonicalKey: input.canonicalKey ?? "github.com/PingDotGG/T3Code",
    locator: { source: "git-remote", remoteName: "origin", remoteUrl: input.remoteUrl },
    ...(input.provider ? { provider: SourceControlProviderKind.make(input.provider) } : {}),
  };
}

it("opens a GitHub SSH remote on the web, keeping its casing", () => {
  const props = buildThreadDetailsOpenInProps({
    environmentId,
    identity: identity({ remoteUrl: "git@github.com:PingDotGG/T3Code.git", provider: "github" }),
    label,
  });
  expect(props.repository?.url).toBe("https://github.com/PingDotGG/T3Code");
  expect(props.repository?.label).toBe("Open in GitHub");
  expect(typeof props.repository?.Icon).toBe("function");
});

it("strips credentials and the .git suffix from an HTTPS remote", () => {
  const props = buildThreadDetailsOpenInProps({
    environmentId,
    identity: identity({
      remoteUrl: "https://token@github.com/pingdotgg/t3code.git",
      canonicalKey: "github.com/pingdotgg/t3code",
    }),
    label,
  });
  expect(props.repository?.url).toBe("https://github.com/pingdotgg/t3code");
});

it("recognizes the provider from the remote when the identity has none", () => {
  const props = buildThreadDetailsOpenInProps({
    environmentId,
    identity: identity({
      remoteUrl: "git@gitlab.com:acme/widgets.git",
      canonicalKey: "gitlab.com/acme/widgets",
    }),
    label,
  });
  expect(props.repository).toMatchObject({
    url: "https://gitlab.com/acme/widgets",
    label: "Open in GitLab",
  });
});

it("labels an SSH host alias by the forge its canonical key resolves to", () => {
  const props = buildThreadDetailsOpenInProps({
    environmentId,
    identity: identity({
      remoteUrl: "git@github-work:acme/widgets.git",
      canonicalKey: "github.com/acme/widgets",
      provider: "unknown",
    }),
    label,
  });
  expect(props.repository).toMatchObject({
    url: "https://github.com/acme/widgets",
    label: "Open in GitHub",
  });
});

it("has no repository without an identity or a web remote", () => {
  expect(
    buildThreadDetailsOpenInProps({ environmentId, identity: null, label }).repository,
  ).toBeNull();
  expect(
    buildThreadDetailsOpenInProps({
      environmentId,
      identity: identity({ remoteUrl: "/srv/local/repo.git", canonicalKey: "local" }),
      label,
    }).repository,
  ).toBeNull();
});

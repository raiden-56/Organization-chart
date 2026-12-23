import * as oidc from "openid-client";

export interface Sso {
  /** Shown on the button. */
  label: string;
  begin(): Promise<{ url: string; state: string }>;
  /** The verified work email address, or null when the provider didn't give one. */
  finish(search: string, state: string): Promise<string | null>;
}

export interface SsoSettings { issuer: string; clientId: string; clientSecret: string; baseUrl: string; label: string; insecure?: boolean }

const TEN_MINUTES = 600_000;
const MICROSOFT = /(^|\.)(microsoftonline\.(com|us)|partner\.microsoftonline\.cn)$/;

/** OpenID Connect: Microsoft Entra ID, Okta, Google Workspace, Keycloak and others. */
export function createSso(s: SsoSettings): Sso {
  // One company's own directory only. The shared Microsoft addresses let any tenant claim any email.
  if (/\/(common|organizations|consumers)(\/|$)/.test(new URL(s.issuer).pathname)) {
    throw new Error("OIDC_ISSUER must name your own tenant, such as https://login.microsoftonline.com/<tenant id>/v2.0");
  }
  const redirect = `${new URL(s.baseUrl).origin}/api/sso/callback`;
  let config: Promise<oidc.Configuration> | null = null;
  const ready = () => {
    config ??= oidc.discovery(new URL(s.issuer), s.clientId, s.clientSecret, undefined, {
      execute: [oidc.enableNonRepudiationChecks, ...(s.insecure ? [oidc.allowInsecureRequests] : [])],
    }).catch((e) => { config = null; throw e; });
    return config;
  };
  const waiting = new Map<string, { verifier: string; nonce: string; until: number }>();
  return {
    label: s.label,
    async begin() {
      const c = await ready();
      for (const [k, v] of waiting) if (v.until < Date.now()) waiting.delete(k);
      if (waiting.size > 10_000) waiting.clear();
      const state = oidc.randomState(), nonce = oidc.randomNonce(), verifier = oidc.randomPKCECodeVerifier();
      waiting.set(state, { verifier, nonce, until: Date.now() + TEN_MINUTES });
      const url = oidc.buildAuthorizationUrl(c, {
        redirect_uri: redirect, scope: "openid email profile", state, nonce,
        code_challenge: await oidc.calculatePKCECodeChallenge(verifier), code_challenge_method: "S256",
      });
      return { url: url.href, state };
    },
    async finish(search, state) {
      const w = waiting.get(state);
      waiting.delete(state);
      if (!w || w.until < Date.now()) throw new Error("This sign-in took too long or was already used.");
      const tokens = await oidc.authorizationCodeGrant(await ready(), new URL(`${redirect}${search}`), { expectedState: state, expectedNonce: w.nonce, pkceCodeVerifier: w.verifier, idTokenExpected: true });
      const claims = tokens.claims()!;
      if (claims.email_verified !== undefined && String(claims.email_verified) !== "true") return null;
      // Elsewhere people may choose their own user name. In Microsoft's directories only their admins set it.
      const email = claims.email ?? (MICROSOFT.test(new URL(s.issuer).hostname) ? claims.preferred_username : undefined);
      return typeof email === "string" && email.includes("@") ? email : null;
    },
  };
}

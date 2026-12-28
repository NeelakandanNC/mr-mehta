import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { OAuthClientProvider, OAuthDiscoveryState } from "@modelcontextprotocol/sdk/client/auth.js";
import type { OAuthClientInformationMixed, OAuthClientMetadata, OAuthTokens } from "@modelcontextprotocol/sdk/shared/auth.js";
import { eq } from "drizzle-orm";
import { APP_NAME } from "@/config";
import { getDb } from "@/db";
import { mcpConnections } from "@/db/schema";
import { seal, unseal } from "./vault";

type Secret = {
  redirect?: string;
  client?: OAuthClientInformationMixed;
  tokens?: OAuthTokens;
  verifier?: string;
  discovery?: OAuthDiscoveryState;
};

export const hashState = (state: string) => createHash("sha256").update(state).digest("hex");

/** Signs in to one connected app and keeps what that needs, encrypted. */
export class SignIn implements OAuthClientProvider {
  /** Where to send the person, once the app has asked for a sign-in. */
  goTo: URL | null = null;
  private secret: Secret;

  /** `origin` is given only while someone is connecting. Otherwise an expired sign-in just ends. */
  constructor(
    private readonly connection: { id: string; secret: string | null },
    private readonly origin?: string,
  ) {
    this.secret = (connection.secret && unseal<Secret>(connection.secret, connection.id)) || {};
    const redirect = origin && `${origin}/api/connections/callback`;
    if (redirect && this.secret.redirect !== redirect) this.secret = { redirect };
  }

  get redirectUrl() {
    return this.secret.redirect ?? "https://invalid.example/";
  }

  get clientMetadata(): OAuthClientMetadata {
    return {
      client_name: APP_NAME,
      redirect_uris: [this.redirectUrl],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    };
  }

  private async save(change: Partial<Secret>, stateHash?: string | null) {
    this.secret = { ...this.secret, ...change };
    await getDb()
      .update(mcpConnections)
      .set({ secret: seal(this.secret, this.connection.id), ...(stateHash !== undefined && { stateHash }) })
      .where(eq(mcpConnections.id, this.connection.id));
  }

  async state() {
    const state = randomBytes(24).toString("base64url");
    if (this.origin) await this.save({}, hashState(state));
    return state;
  }

  clientInformation() {
    return this.secret.client;
  }
  saveClientInformation(client: OAuthClientInformationMixed) {
    return this.save({ client });
  }
  tokens() {
    return this.secret.tokens;
  }
  saveTokens(tokens: OAuthTokens) {
    // A refresh does not always send the refresh token again.
    const refresh_token = tokens.refresh_token ?? this.secret.tokens?.refresh_token;
    return this.save({ tokens: { ...tokens, refresh_token }, verifier: undefined }, null);
  }
  async saveCodeVerifier(verifier: string) {
    if (this.origin) await this.save({ verifier });
  }
  codeVerifier() {
    if (!this.secret.verifier) throw new Error("no sign-in is under way");
    return this.secret.verifier;
  }
  redirectToAuthorization(url: URL) {
    this.goTo = url;
  }
  discoveryState() {
    return this.secret.discovery;
  }
  saveDiscoveryState(discovery: OAuthDiscoveryState) {
    return this.save({ discovery });
  }
  invalidateCredentials(scope: "all" | "client" | "tokens" | "verifier" | "discovery") {
    if (scope === "all") return this.save({ client: undefined, tokens: undefined, verifier: undefined, discovery: undefined });
    return this.save({ [scope]: undefined });
  }
}

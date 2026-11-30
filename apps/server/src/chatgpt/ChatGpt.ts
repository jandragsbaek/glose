import type {
  ChatGptAccountChoice,
  ChatGptProblem,
  ChatGptStatus,
  StorageError,
} from "@glose/contracts";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as FiberHandle from "effect/FiberHandle";
import * as HttpClient from "effect/http/HttpClient";
import * as Jwks from "effect/jose/Jwks";
import * as Jwt from "effect/jose/Jwt";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Signature from "effect/crypto/Signature";

import * as Settings from "../settings/Settings.ts";
import { Browser } from "./Browser.ts";
import { clientIdOf, codeOf, ConnectFailed, failed, listen } from "./callback.ts";
import {
  type Account,
  activeAccount,
  Credentials,
  type CredentialsData,
  putAccount,
  type Tokens,
} from "./Credentials.ts";
import {
  makeAttemptSecrets,
  requestTokens,
  scopesOf,
  type TokenResponse,
  UNUSABLE_REFRESH_CODES,
} from "./oauth.ts";
import {
  AGENT_NAME,
  CALLBACK_PATH,
  OpenAi,
  PLAN_SCOPE,
  REGISTRATION_CLIENT_ID,
  SCOPES,
} from "./OpenAi.ts";

export class ChatGptUnavailable extends Data.TaggedError("ChatGptUnavailable")<{
  readonly reason: "not-connected" | "plan-not-allowed" | "unavailable";
}> {}

export class ChatGpt extends Context.Service<
  ChatGpt,
  {
    readonly status: Stream.Stream<ChatGptStatus>;
    readonly connect: (input: {
      readonly account: ChatGptAccountChoice;
      readonly consent: boolean;
    }) => Effect.Effect<void, StorageError>;
    readonly cancel: Effect.Effect<void>;
    readonly disconnect: Effect.Effect<{ readonly revoked: boolean }, StorageError>;
    readonly beforeSignOut: (stop: Effect.Effect<void>) => Effect.Effect<void>;
    readonly dismissPlanNotice: Effect.Effect<void, StorageError>;
    readonly accessToken: Effect.Effect<Redacted.Redacted, ChatGptUnavailable>;
  }
>()("glose/chatgpt/ChatGpt") {}

const IdTokenClaims = Schema.Struct({
  sub: Schema.String,
  email: Schema.optionalKey(Schema.String),
  nonce: Schema.optionalKey(Schema.String),
});

type IdTokenClaims = typeof IdTokenClaims.Type;

const REFRESH_MARGIN_MS = 5 * 60 * 1000;

const SIGN_IN_TIME_LIMIT = "10 minutes";

interface ChatGptContext {
  readonly credentials: Credentials["Service"];
  readonly settings: Settings.Settings["Service"];
  readonly openAi: (typeof OpenAi)["Service"];
  readonly browser: (typeof Browser)["Service"];
  readonly http: HttpClient.HttpClient;
  readonly jwks: Jwks.Jwks["Service"];
  readonly signature: Signature.Signature["Service"];
  readonly status: SubscriptionRef.SubscriptionRef<ChatGptStatus>;
  readonly attempt: FiberHandle.FiberHandle<void, never>;
  readonly refreshLock: Semaphore.Semaphore;
  readonly signOutSteps: Array<Effect.Effect<void>>;
}

const statusOf = (data: CredentialsData, problem: ChatGptProblem | null): ChatGptStatus => {
  const account = activeAccount(data);
  if (account !== undefined && account.tokens !== null) {
    return {
      _tag: "Connected",
      email: account.email,
      planUsage: account.tokens.scopes.includes(PLAN_SCOPE),
      planNoticeSeen: account.planNoticeSeen,
    };
  }
  return { _tag: "Disconnected", email: account?.email ?? null, problem };
};

const tokensFrom = (response: TokenResponse, now: number, previous?: Tokens): Tokens | null => {
  const idToken = response.id_token ?? previous?.idToken;
  const refreshToken = response.refresh_token ?? previous?.refreshToken;
  if (idToken === undefined || refreshToken === undefined) return null;
  return {
    idToken,
    accessToken: response.access_token,
    refreshToken,
    expiresAt: now + response.expires_in * 1000,
    scopes: response.scope === undefined ? (previous?.scopes ?? []) : scopesOf(response.scope),
  };
};

const publish = (ctx: ChatGptContext, problem: ChatGptProblem | null) =>
  ctx.credentials.get.pipe(
    Effect.flatMap((data) => SubscriptionRef.set(ctx.status, statusOf(data, problem))),
    Effect.catch(() =>
      SubscriptionRef.set(ctx.status, { _tag: "Disconnected", email: null, problem: "failed" }),
    ),
  );

const verifyIdToken = (
  ctx: ChatGptContext,
  expected: { readonly idToken: string; readonly clientId: string; readonly nonce: string },
) =>
  Jwt.verifyWithKeySet(IdTokenClaims, expected.idToken, {
    algorithms: ["RS256"],
    issuer: ctx.openAi.issuer,
    audience: expected.clientId,
    requiredClaims: ["sub", "exp"],
    clockTolerance: "1 minute",
  }).pipe(
    Effect.provideService(Jwks.Jwks, ctx.jwks),
    Effect.provideService(Signature.Signature, ctx.signature),
    Effect.mapError((error) => failed(`ID token: ${String(error)}`)),
    Effect.flatMap(({ claims }) =>
      claims.nonce === expected.nonce
        ? Effect.succeed(claims)
        : Effect.fail(failed("ID token nonce")),
    ),
  );

interface Authorization {
  readonly data: CredentialsData;
  readonly saved: Account | undefined;
  readonly secrets: ReturnType<typeof makeAttemptSecrets>;
  readonly redirectUri: string;
  readonly consent: boolean;
}

const authorizeUrlOf = (ctx: ChatGptContext, authorization: Authorization) => {
  const { data, saved, secrets } = authorization;
  const query = new URLSearchParams({
    client_id: saved?.clientId ?? REGISTRATION_CLIENT_ID,
    response_type: "code",
    redirect_uri: authorization.redirectUri,
    scope: SCOPES.join(" "),
    resource: ctx.openAi.apiUrl,
    state: secrets.state,
    nonce: secrets.nonce,
    code_challenge: secrets.challenge,
    code_challenge_method: "S256",
    ext_agent_host_id: data.hostId,
  });
  if (saved === undefined) {
    query.set("agent_name_hint", AGENT_NAME);
  } else {
    query.set("login_hint", saved.email);
    if (saved.tokens !== null) query.set("id_token_hint", saved.tokens.idToken);
  }
  if (authorization.consent) query.set("prompt", "consent");
  return `${ctx.openAi.authorizeUrl}?${query.toString()}`;
};

const exchangeCode = Effect.fn("ChatGpt.exchangeCode")(function* (
  ctx: ChatGptContext,
  grant: {
    readonly clientId: string;
    readonly code: string;
    readonly verifier: string;
    readonly redirectUri: string;
  },
) {
  const response = yield* requestTokens(ctx.openAi.tokenUrl, {
    grant_type: "authorization_code",
    client_id: grant.clientId,
    code: grant.code,
    code_verifier: grant.verifier,
    redirect_uri: grant.redirectUri,
    resource: ctx.openAi.apiUrl,
  }).pipe(
    Effect.provideService(HttpClient.HttpClient, ctx.http),
    Effect.mapError((error) => failed(String(error))),
  );
  const tokens = tokensFrom(response, yield* Clock.currentTimeMillis);
  if (tokens === null) return yield* failed("token response without ID or refresh token");
  return tokens;
});

const confirmSubject = (saved: Account | undefined, claims: IdTokenClaims) =>
  saved !== undefined && claims.sub !== saved.subject
    ? Effect.fail(new ConnectFailed({ problem: "other-account", detail: "subject changed" }))
    : Effect.void;

const saveAccount = (
  ctx: ChatGptContext,
  signedIn: {
    readonly data: CredentialsData;
    readonly saved: Account | undefined;
    readonly claims: IdTokenClaims;
    readonly clientId: string;
    readonly tokens: Tokens;
  },
) => {
  const { data, saved, claims } = signedIn;
  const previous = data.accounts.find((account) => account.subject === claims.sub);
  return ctx.credentials.update((current) => ({
    ...putAccount(current, {
      subject: claims.sub,
      email: claims.email ?? previous?.email ?? saved?.email ?? "",
      clientId: signedIn.clientId,
      tokens: signedIn.tokens,
      planNoticeSeen: previous?.planNoticeSeen ?? false,
    }),
    active: claims.sub,
  }));
};

const signIn = Effect.fn("ChatGpt.signIn")(function* (
  ctx: ChatGptContext,
  choice: ChatGptAccountChoice,
  consent: boolean,
) {
  const data = yield* ctx.credentials.get;
  const saved: Account | undefined = choice === "saved" ? activeAccount(data) : undefined;
  const { language } = (yield* ctx.settings.get).settings;
  const secrets = makeAttemptSecrets();

  const listener = yield* listen(
    saved === undefined ? ctx.openAi.registrationPort : 0,
    secrets.state,
    language ?? "en",
  ).pipe(
    Effect.catchTags({
      PortBusy: () => Effect.fail(new ConnectFailed({ problem: "port-busy", detail: "" })),
      ListenFailed: (error) => Effect.fail(failed(String(error.cause))),
    }),
  );
  const redirectUri = `http://127.0.0.1:${listener.port}${CALLBACK_PATH}`;
  const authorizeUrl = authorizeUrlOf(ctx, { data, saved, secrets, redirectUri, consent });

  yield* SubscriptionRef.set(ctx.status, { _tag: "Connecting", authorizeUrl });
  yield* ctx.browser.open(authorizeUrl);

  const callback = yield* listener.callback.pipe(
    Effect.timeoutOrElse({
      duration: SIGN_IN_TIME_LIMIT,
      orElse: () => Effect.fail(new ConnectFailed({ problem: "timed-out", detail: "" })),
    }),
  );
  const code = yield* codeOf(callback);
  const clientId = yield* clientIdOf(callback, saved);
  const tokens = yield* exchangeCode(ctx, {
    clientId,
    code,
    verifier: secrets.verifier,
    redirectUri,
  });
  const claims = yield* verifyIdToken(ctx, {
    idToken: tokens.idToken,
    clientId,
    nonce: secrets.nonce,
  });
  yield* confirmSubject(saved, claims);
  yield* saveAccount(ctx, { data, saved, claims, clientId, tokens });
});

const runAttempt = (ctx: ChatGptContext, choice: ChatGptAccountChoice, consent: boolean) =>
  Effect.scoped(signIn(ctx, choice, consent)).pipe(
    Effect.andThen(publish(ctx, null)),
    Effect.catchTags({
      ConnectFailed: (error) =>
        Effect.logWarning("ChatGPT sign-in failed", error.detail).pipe(
          Effect.andThen(publish(ctx, error.problem)),
        ),
      StorageError: (error) =>
        Effect.logWarning("ChatGPT sign-in failed", error.detail).pipe(
          Effect.andThen(publish(ctx, "failed")),
        ),
    }),
    Effect.onInterrupt(() => publish(ctx, null)),
  );

const forgetTokens = (ctx: ChatGptContext) =>
  ctx.credentials.update((data) => {
    const account = activeAccount(data);
    return account === undefined ? data : putAccount(data, { ...account, tokens: null });
  });

const refresh = Effect.fn("ChatGpt.refresh")(function* (
  ctx: ChatGptContext,
  account: Account,
  tokens: Tokens,
) {
  const response = yield* requestTokens(ctx.openAi.tokenUrl, {
    grant_type: "refresh_token",
    client_id: account.clientId,
    refresh_token: tokens.refreshToken,
    resource: ctx.openAi.apiUrl,
  }).pipe(
    Effect.provideService(HttpClient.HttpClient, ctx.http),
    Effect.catchTags({
      TokenRejected: (error) =>
        UNUSABLE_REFRESH_CODES.has(error.code)
          ? forgetTokens(ctx).pipe(
              Effect.andThen(publish(ctx, "expired")),
              Effect.ignore,
              Effect.andThen(Effect.fail(new ChatGptUnavailable({ reason: "not-connected" }))),
            )
          : Effect.fail(new ChatGptUnavailable({ reason: "unavailable" })),
      TokenUnavailable: () => Effect.fail(new ChatGptUnavailable({ reason: "unavailable" })),
    }),
  );
  const next = tokensFrom(response, yield* Clock.currentTimeMillis, tokens);
  if (next === null) return yield* new ChatGptUnavailable({ reason: "unavailable" });
  yield* ctx.credentials
    .update((data) => putAccount(data, { ...account, tokens: next }))
    .pipe(Effect.mapError(() => new ChatGptUnavailable({ reason: "unavailable" })));
  return next;
});

const revokeAnswer = (status: number) => {
  if (status === 200) return Effect.succeed(true);
  if (status >= 500) return Effect.fail(status);
  return Effect.succeed(false);
};

const revoke = (ctx: ChatGptContext, account: Account, tokens: Tokens) =>
  ctx.http
    .execute(
      HttpClientRequest.post(ctx.openAi.revokeUrl).pipe(
        HttpClientRequest.bodyUrlParams({
          token: tokens.refreshToken,
          token_type_hint: "refresh_token",
          client_id: account.clientId,
        }),
      ),
    )
    .pipe(
      Effect.flatMap((response) => revokeAnswer(response.status)),
      Effect.retry({ schedule: Schedule.exponential("200 millis"), times: 2 }),
      Effect.orElseSucceed(() => false),
    );

const disconnect = Effect.fn("ChatGpt.disconnect")(function* (ctx: ChatGptContext) {
  yield* FiberHandle.clear(ctx.attempt);
  yield* Effect.all(ctx.signOutSteps, { discard: true });
  const account = activeAccount(yield* ctx.credentials.get);
  const revoked =
    account?.tokens === undefined || account.tokens === null
      ? true
      : yield* revoke(ctx, account, account.tokens);
  yield* forgetTokens(ctx);
  yield* publish(ctx, null);
  return { revoked };
});

const dismissPlanNotice = Effect.fn("ChatGpt.dismissPlanNotice")(function* (ctx: ChatGptContext) {
  yield* ctx.credentials.update((data) => {
    const account = activeAccount(data);
    return account === undefined ? data : putAccount(data, { ...account, planNoticeSeen: true });
  });
  yield* publish(ctx, null);
});

const currentAccessToken = Effect.fn("ChatGpt.accessToken")(function* (ctx: ChatGptContext) {
  const data = yield* ctx.credentials.get.pipe(
    Effect.mapError(() => new ChatGptUnavailable({ reason: "unavailable" })),
  );
  const account = activeAccount(data);
  if (account === undefined || account.tokens === null) {
    return yield* new ChatGptUnavailable({ reason: "not-connected" });
  }
  if (!account.tokens.scopes.includes(PLAN_SCOPE)) {
    return yield* new ChatGptUnavailable({ reason: "plan-not-allowed" });
  }
  const now = yield* Clock.currentTimeMillis;
  const tokens =
    account.tokens.expiresAt - REFRESH_MARGIN_MS > now
      ? account.tokens
      : yield* refresh(ctx, account, account.tokens);
  return Redacted.make(tokens.accessToken);
});

export const make = Effect.gen(function* () {
  const credentials = yield* Credentials;
  const settings = yield* Settings.Settings;
  const openAi = yield* OpenAi;
  const browser = yield* Browser;
  const http = yield* HttpClient.HttpClient;
  const jwks = yield* Jwks.Jwks;
  const signature = yield* Signature.Signature;

  const initial = yield* credentials.get.pipe(
    Effect.map((data) => statusOf(data, null)),
    Effect.orElseSucceed((): ChatGptStatus => ({
      _tag: "Disconnected",
      email: null,
      problem: null,
    })),
  );
  const ctx: ChatGptContext = {
    credentials,
    settings,
    openAi,
    browser,
    http,
    jwks,
    signature,
    status: yield* SubscriptionRef.make<ChatGptStatus>(initial),
    attempt: yield* FiberHandle.make<void, never>(),
    refreshLock: yield* Semaphore.make(1),
    signOutSteps: [],
  };

  return ChatGpt.of({
    status: SubscriptionRef.changes(ctx.status),

    connect: ({ account, consent }) =>
      FiberHandle.clear(ctx.attempt).pipe(
        Effect.andThen(FiberHandle.run(ctx.attempt, runAttempt(ctx, account, consent))),
        Effect.asVoid,
      ),

    cancel: FiberHandle.clear(ctx.attempt),

    disconnect: disconnect(ctx),

    beforeSignOut: (stop) => Effect.sync(() => void ctx.signOutSteps.push(stop)),

    dismissPlanNotice: dismissPlanNotice(ctx),

    accessToken: ctx.refreshLock.withPermit(currentAccessToken(ctx)),
  });
});

export const layerJwks = Layer.unwrap(
  Effect.gen(function* () {
    const { jwksUrl } = yield* OpenAi;
    return Jwks.layerRemote({ url: jwksUrl });
  }),
);

export const layerCrypto = Signature.layerWebCrypto.pipe(
  Layer.provide(SecureRandom.layerWebCrypto),
);

export const layer = Layer.effect(ChatGpt, make);

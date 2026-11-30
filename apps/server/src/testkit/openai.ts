import * as Effect from "effect/Effect";
import * as HttpClient from "effect/http/HttpClient";
import type * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as Jwk from "effect/jose/Jwk";
import * as Jwks from "effect/jose/Jwks";
import * as Jwt from "effect/jose/Jwt";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Signature from "effect/crypto/Signature";

import { layerCrypto } from "../chatgpt/ChatGpt.ts";
import { OpenAi } from "../chatgpt/OpenAi.ts";

export const FAKE_OPENAI = {
  ...OpenAi.defaultValue(),
  issuer: "https://auth.test",
  authorizeUrl: "https://auth.test/authorize",
  tokenUrl: "https://auth.test/token",
  revokeUrl: "https://auth.test/revoke",
  apiUrl: "https://api.test/v1",
  registrationPort: 0,
};

export interface Answer {
  readonly status: number;
  readonly body: unknown;
  readonly sse?: boolean;
  readonly open?: boolean;
}

const openStream = (text: string) =>
  new ReadableStream<Uint8Array>({
    start: (controller) => controller.enqueue(new TextEncoder().encode(text)),
  });

export interface RecordedRequest {
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
}

const IdClaims = Schema.Struct({
  iss: Schema.String,
  aud: Schema.String,
  sub: Schema.String,
  email: Schema.String,
  nonce: Schema.String,
  exp: Schema.Number,
});

export const sse = (events: ReadonlyArray<unknown>) =>
  events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");

const eventsOf = (body: unknown): ReadonlyArray<unknown> => {
  if (!Array.isArray(body)) throw new Error("an SSE answer's body is a list of events");
  return body;
};

const responseOf = (answer: Answer) => {
  if (answer.sse === true) {
    const text = sse(eventsOf(answer.body));
    return new Response(answer.open === true ? openStream(text) : text, {
      status: answer.status,
      headers: { "content-type": "text/event-stream" },
    });
  }
  return new Response(JSON.stringify(answer.body), {
    status: answer.status,
    headers: { "content-type": "application/json" },
  });
};

const bodyText = (request: HttpClientRequest.HttpClientRequest) =>
  request.body._tag === "Uint8Array" ? new TextDecoder().decode(request.body.body) : "";

export const makeFakeOpenAi = Effect.gen(function* () {
  const { publicKey, privateKey } = yield* Jwk.generateKeyPair({
    algorithm: "RS256",
    kid: "test",
  });
  const signingKey = yield* Jwk.importPrivate(privateKey, "RS256");
  const signature = yield* Signature.Signature;
  const queues = new Map<string, Array<Answer>>();
  const lanes: Array<{
    readonly url: string;
    readonly match: (body: string) => boolean;
    readonly answers: Array<Answer>;
  }> = [];
  const requests: Array<RecordedRequest> = [];

  const client = HttpClient.make((request, url) =>
    Effect.sync(() => {
      const target = `${url.origin}${url.pathname}`;
      const body = bodyText(request);
      requests.push({ url: target, headers: request.headers, body });
      const lane = lanes.find((other) => other.url === target && other.match(body));
      const queue = lane === undefined ? queues.get(target) : lane.answers;
      const answer = queue?.shift() ?? { status: 404, body: { detail: "no answer" } };
      return HttpClientResponse.fromWeb(request, responseOf(answer));
    }),
  );

  return {
    layer: Layer.mergeAll(
      Layer.succeed(HttpClient.HttpClient, client),
      Jwks.layerLocal({ keys: [publicKey] }),
      Layer.succeed(OpenAi, FAKE_OPENAI),
    ),
    requests,
    answer: (url: string, ...answers: ReadonlyArray<Answer>) => {
      queues.set(url, [...(queues.get(url) ?? []), ...answers]);
    },
    answerMatching: (
      url: string,
      match: (body: string) => boolean,
      ...answers: ReadonlyArray<Answer>
    ) => {
      const lane = lanes.find((other) => other.url === url && other.match === match);
      if (lane === undefined) lanes.push({ url, match, answers: [...answers] });
      else lane.answers.push(...answers);
    },
    idToken: (claims: {
      readonly clientId: string;
      readonly sub: string;
      readonly email: string;
      readonly nonce: string;
    }) =>
      Jwt.sign(
        IdClaims,
        {
          iss: FAKE_OPENAI.issuer,
          aud: claims.clientId,
          sub: claims.sub,
          email: claims.email,
          nonce: claims.nonce,
          exp: 4_000_000_000,
        },
        signingKey,
        { kid: "test" },
      ).pipe(Effect.map(Redacted.value), Effect.provideService(Signature.Signature, signature)),
  };
}).pipe(Effect.provide(layerCrypto));

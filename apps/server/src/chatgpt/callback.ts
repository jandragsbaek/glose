import type { ChatGptProblem, Language } from "@glose/contracts";
import * as Data from "effect/Data";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import type * as NodeNet from "node:net";
import * as NodeHttp from "node:http";

import type { Account } from "./Credentials.ts";
import { CALLBACK_PATH, REGISTRATION_CLIENT_ID } from "./OpenAi.ts";

export class PortBusy extends Data.TaggedError("PortBusy")<{ readonly port: number }> {}

export class ListenFailed extends Data.TaggedError("ListenFailed")<{ readonly cause: unknown }> {}

export class ConnectFailed extends Data.TaggedError("ConnectFailed")<{
  readonly problem: ChatGptProblem;
  readonly detail: string;
}> {}

export const failed = (detail: string) => new ConnectFailed({ problem: "failed", detail });

export const codeOf = (callback: URLSearchParams) => {
  const error = callback.get("error");
  if (error !== null) {
    return Effect.fail(
      new ConnectFailed({
        problem: error === "access_denied" ? "declined" : "failed",
        detail: `callback error ${error}`,
      }),
    );
  }
  const code = callback.get("code");
  if (code === null) return Effect.fail(failed("callback without code"));
  return Effect.succeed(code);
};

export const clientIdOf = (callback: URLSearchParams, saved: Account | undefined) => {
  const returnedClientId = callback.get("client_id");
  const clientId = saved?.clientId ?? returnedClientId;
  if (clientId === null || clientId === REGISTRATION_CLIENT_ID) {
    return Effect.fail(failed("registration returned no client ID"));
  }
  if (returnedClientId !== null && returnedClientId !== clientId) {
    return Effect.fail(
      new ConnectFailed({ problem: "other-account", detail: "client ID changed" }),
    );
  }
  return Effect.succeed(clientId);
};

const PAGES: Record<Language, { readonly title: string; readonly body: string }> = {
  en: {
    title: "Glose",
    body: "Glose received the answer from ChatGPT. You can close this tab and go back to Glose.",
  },
  da: {
    title: "Glose",
    body: "Glose har fået svaret fra ChatGPT. Du kan lukke denne fane og gå tilbage til Glose.",
  },
};

const page = (language: Language) => {
  const { title, body } = PAGES[language];
  // oxlint-disable-next-line jandragsbaek/no-explanatory-comments -- every value comes from the constant PAGES.
  // nosemgrep: html-in-template-string
  return `<!doctype html><html lang="${language}"><meta charset="utf-8"><title>${title}</title><p>${body}</p></html>`;
};

export interface Listener {
  readonly port: number;
  readonly callback: Effect.Effect<URLSearchParams>;
}

const portOf = (server: NodeNet.Server) => {
  const address = server.address();
  if (address === null || typeof address === "string") {
    return Effect.fail(new ListenFailed({ cause: address }));
  }
  return Effect.succeed(address.port);
};

export const listen = (port: number, state: string, language: Language) =>
  Effect.acquireRelease(
    Effect.callback<NodeHttp.Server, PortBusy | ListenFailed>((resume) => {
      const server = NodeHttp.createServer();
      server.once("error", (cause: NodeJS.ErrnoException) =>
        resume(
          Effect.fail(
            cause.code === "EADDRINUSE" ? new PortBusy({ port }) : new ListenFailed({ cause }),
          ),
        ),
      );
      server.listen(port, "127.0.0.1", () => resume(Effect.succeed(server)));
    }),
    (server) =>
      Effect.callback<void>((resume) => {
        server.closeAllConnections();
        server.close(() => resume(Effect.void));
      }),
  ).pipe(
    Effect.flatMap((server) => {
      const received = Deferred.makeUnsafe<URLSearchParams>();
      server.on("request", (request, response) => {
        const url = new URL(request.url ?? "/", "http://127.0.0.1");
        if (url.pathname !== CALLBACK_PATH || url.searchParams.get("state") !== state) {
          response.writeHead(404).end();
          return;
        }
        response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(page(language));
        Deferred.doneUnsafe(received, Effect.succeed(url.searchParams));
      });
      return Effect.map(portOf(server), (port): Listener => ({
        port,
        callback: Deferred.await(received),
      }));
    }),
  );

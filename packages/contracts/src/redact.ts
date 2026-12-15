const HIDDEN = "[hidden]";

const SECRETS: ReadonlyArray<RegExp> = [
  /\bgh[pousr]_[A-Za-z0-9]{20,}/gu,
  /\bgithub_pat_\w{20,}/gu,
  /\bsk-[\w-]{20,}/gu,
  /\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}/gu,
];

const AUTHORIZATION = /\b((?:Bearer|Basic)\s+)[\w.~+/-]+=*/giu;
const TOKEN_WORD = /\b(token\s+)[\w.~+/-]{16,}=*/giu;
const URL_USER = /\b([a-z][\d+.a-z-]*:\/\/)[^\s/?#@"']+@/giu;
const SECRET_NAMES = [
  "access_?token",
  "refresh_?token",
  "id_?token",
  "client_?secret",
  "api_?key",
  "password",
  "secret",
  "token",
  "key",
  "auth",
].join("|");
const SECRET_NAME = String.raw`(?:\b|(?<=[a-z]))(?:${SECRET_NAMES})`;
const ESCAPED_QUOTED_SECRETS = new RegExp(
  String.raw`(${SECRET_NAME}(?:\\["'])?\s*[:=]\s*\\(["']))(?:\\{3}.|\\\\|(?!\\\2)[^\n])*`,
  "giu",
);
const QUOTED_SECRETS = new RegExp(
  String.raw`(${SECRET_NAME}["']?\s*[:=]\s*(["']))(?:\\.|(?!\2)[^\\\n])*`,
  "giu",
);
const SECRET_FIELDS = new RegExp(
  String.raw`(${SECRET_NAME}["']?\s*[:=]\s*)(?!\[hidden\])(?!["'\\])[^\s&#"',;}]+`,
  "giu",
);
const QUERY_CODE = /([?&;]code=)[^\s&#"']+/giu;

const SLASHES = String.raw`(?:/|\\{1,4})`;
const PATH_START = String.raw`(?<![\w.~/\\-])`;
const NAME_PART = String.raw`[^\s/\\"\u0060]+`;
const HOME_FOLDERS = new RegExp(
  String.raw`${PATH_START}(?:[A-Za-z]:${SLASHES}Users|${SLASHES}Users|${SLASHES}home)${SLASHES}(?:${NAME_PART}(?: ${NAME_PART})+(?=[/\\"'\u0060])|${NAME_PART})`,
  "gu",
);

const escape = (text: string) => text.replaceAll(/[$()*+.?[\\\]^{|}]/gu, "\\$&");

const withoutHome = (text: string, homeDir: string) => {
  const parts = homeDir.split(/[/\\]+/u);
  while (parts.at(-1) === "") parts.pop();
  if (parts.join("/").length < 2) return text;
  const pattern = parts.map(escape).join(SLASHES);
  return text.replaceAll(new RegExp(`${pattern}(?![\\w.-])`, "giu"), "~");
};

export const redact = (text: string, homeDir: string | null): string =>
  SECRETS.reduce(
    (hidden, secret) => hidden.replaceAll(secret, HIDDEN),
    (homeDir === null ? text : withoutHome(text, homeDir))
      .replaceAll(URL_USER, `$1${HIDDEN}@`)
      .replaceAll(HOME_FOLDERS, "~")
      .replaceAll(AUTHORIZATION, `$1${HIDDEN}`)
      .replaceAll(TOKEN_WORD, `$1${HIDDEN}`)
      .replaceAll(ESCAPED_QUOTED_SECRETS, `$1${HIDDEN}`)
      .replaceAll(QUOTED_SECRETS, `$1${HIDDEN}`)
      .replaceAll(SECRET_FIELDS, `$1${HIDDEN}`)
      .replaceAll(QUERY_CODE, `$1${HIDDEN}`),
  );

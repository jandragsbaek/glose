const withoutCredentials = (url: string) => {
  if (!URL.canParse(url)) return url;
  const parsed = new URL(url);
  if (parsed.username === "" && parsed.password === "") return url;
  parsed.username = "";
  parsed.password = "";
  return parsed.toString().replace(/\/$/u, url.endsWith("/") ? "/" : "");
};

export const remotePlace = (url: string): { label: string; href: string | null } => {
  const github =
    /^https:\/\/github\.com\/([^/\s]+\/[^/\s]+?)(?:\.git)?\/?$/iu.exec(url) ??
    /^(?:ssh:\/\/)?git@github\.com[:/]([^/\s]+\/[^/\s]+?)(?:\.git)?$/iu.exec(url);
  if (github !== null) {
    return { label: `github.com/${github[1]}`, href: `https://github.com/${github[1]}` };
  }
  return { label: withoutCredentials(url).replace(/^https?:\/\//iu, ""), href: null };
};

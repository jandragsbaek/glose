# Glose-hjemmeside / Glose website

**Dansk.** Dette er skabelonen til en hjemmeside, som Glose
udgiver blogindlæg og anmeldelser til. Glose laver en kopi af skabelonen, slår GitHub Pages til og
sender hvert indlæg som en Markdown-fil. GitHub Actions bygger siden med
[Bridgetown](https://www.bridgetownrb.com/) og lægger den på nettet.

- Glose styrer `glose-site.json` og mappen `src/_posts`. Ret ikke i dem med hånden.
- Designet vælges med feltet `design` i `glose-site.json`: `"anbefaling"`, `"klaedebind"` eller
  `"koptisk"`. Ret værdien på GitHub, så bygges siden igen med det nye design.
- Teksten på siden "Om" står i `src/om.md`.

**English.** This is the template for a website that Glose
publishes Blog posts and book reviews to. Glose copies the template, turns on GitHub Pages and
sends each post as one Markdown file. GitHub Actions builds the site with
[Bridgetown](https://www.bridgetownrb.com/) and publishes it.

- Glose manages `glose-site.json` and the `src/_posts` folder. Do not edit them by hand.
- Change the design with the `design` field in `glose-site.json`: `"anbefaling"`, `"klaedebind"`
  or `"koptisk"`. Edit it on GitHub and the site is built again in the new design.
- The address and base path come from GitHub Pages at build time, so a project site
  (`https://owner.github.io/repo/`) and a custom domain need no change to any file.
- The "Om" page text is in `src/om.md`.

Build locally: `bundle install && bundle exec bridgetown build` (output in `output/`).

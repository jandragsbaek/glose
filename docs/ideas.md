# Ideas

Working notes from early conversations. Nothing here is final.

## Users

- Two users now: Jan (primary language English, Windows) and his girlfriend (primary language
  Danish, macOS).
- A public release may come later. The app must be clear to other readers and students too.

## Running locally

- Glose runs locally on the user's own computer. There is no Glose account and no login screen.
  The app opens straight into the user's work.
- Connecting a ChatGPT subscription (see "AI provider") is not a login to Glose.

## Interface language

- The interface ships in English and Danish. The user selects the language.
- Every user-facing string is translated, from the first feature on. No string is hard-coded.
- Notes, Cards and Writing projects can be in any language, independent of the interface
  language.
- The lint rule `jandragsbaek/no-untranslated-ui-text` rejects JSX text and user-facing attributes
  (`aria-label`, `title`, `placeholder`, `alt`, `label`) that bypass the catalogs in
  `apps/web/src/i18n`.
- Danish interface terms, first version (to be reviewed by a Danish user): Kilde (Source), Note,
  Graf (Graph), Arkiv (Vault), Link, Kort (Card), Genkaldelse (Recall), Skriveprojekt (Writing project), Fri
  tekst (Free text), Udtræk (Extraction), Sondering (Probe), Læsning (the Reading Stage),
  AI-tekst (AI text), Kildehenvisning (Citation), Kortudtræk (Card Extraction), Foreslået kort
  (Proposed Card), Tjek (Check), Vurdering (Grade), Gennemgang (Review), Glemt / Husket
  (Forgot / Recalled), Med besvær, Normalt, Med det samme (With effort, Normal, At once), and
  Punkt, Kernepunkter (Point, Core points), Placering (Location), and Video, Se (Watch) and
  Tidsstempel (timestamp).

## First start

- A short setup in steps: interface language and look, Vault, how Glose works, an optional
  ChatGPT connection (it can also be made later in Settings) and an optional first book. See
  "Decided, first open as steps".
- The Vault is the folder that holds the Graph, the Sources, the Cards, the Writing projects and
  the Sessions, like an Obsidian vault. The setup either starts a new Vault (suggested: `Glose` in
  the home folder; the folder must be missing or empty) or opens a folder that exists.
  An existing Vault opens with its own settings; any other folder (Markdown from another editor,
  say) becomes a Vault as it is.
- Vault settings travel with the folder, in a hidden `.glose/settings.json`. Moving the folder or
  sharing it through Dropbox or git takes the settings along. No Vault settings exist yet; the file
  marks the folder as a Vault.
- Computer settings stay outside the Vault, in a `settings.json` in the OS's app data folder: the
  path of the open Vault and the interface language. The language is per computer so that
  two people who share one Vault each read the interface in their own language.
  `GLOSE_DATA_DIR` overrides the folder.
- The setup can also copy a Vault from GitHub or another git remote; see "Decided, a Vault from
  GitHub at first start".
- Switching between Vaults, adding one and finding a missing one: see "Decided, switching Vaults
  and adding a Vault". Not built yet: noticing that a Vault moved while Glose runs.
- Decided, the Vault (November 2026): Jan renamed the folder from Graph to Vault ("I like that
  terminology much better"). Graph stays the name of the Notes and their Links, and of the
  Section that draws them. Danish: Arkiv. Computer settings saved under the old key `graphFolder`
  still open their Vault; the backup name Glose suggests is now `glose-vault`.

## Shape

The app has three sections with different rules for the AI.

| Section              | What it holds                                                               | May the AI write text?                                              |
| -------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| **Graph**            | Notes and rich notes (authors and so on), all interlinked.                  | Yes. AI text is marked so the human rewrites it later.              |
| **Writing projects** | Prose texts. Each writing project is isolated and is not part of the graph. | No. The AI only references and suggests. It never writes the prose. |
| **Recall**           | Quiz cards made from notes, scheduled by spaced repetition.                 | Yes. AI-written cards are marked, the same as notes.                |

The core loop depends on the stage the user is in. Stages known so far:

1. **Reading** (graph) — add a book (a source) and turn it into notes.
2. **Writing** (writing projects) — to be described.
3. More stages to come (recall).

## Decided, Settings as a window (November 2026)

- Settings is a window over the page the user is on, not a page of its own, after the settings
  window in T3 Code. The rail's Settings item opens it, and so does every "Open Settings" where
  the AI needs ChatGPT. Esc, the close button or a click beside the window puts the user back on
  the same page.
- The window shows one page of settings at a time, after T3 Code's settings pages: Interface
  language, Appearance, Text, Vault, Backup, ChatGPT, Your website and Debug. The list of pages at its
  side marks the page shown and opens another on a click. Jan asked for pages in place of the
  first design, one scrolling column of every section (November 2026).
- A page the user leaves keeps its state while the window is open, so a ChatGPT sign-in and its
  outcome stay while the user looks at another page.
- The address keeps the window: `?settings=<page>` on any page with the rail (not the Review
  focus screen) opens it at that page (`language`, `appearance`, `text`, `vault-folder`,
  `backup`, `chatgpt`, `site`, `debug`). There is no `/settings` page.

## Decided, themes with light and dark (November 2026)

- Glose has themes, after T3 Code: every theme comes in a light and a dark variant, and the user
  picks the theme and the mode (Light, Dark, or Same as the computer) in Settings, under
  Appearance. Jan uses dark.
- Three themes, each a book binding: Lapis (the default, the design so far), Murex (purple) and
  Sepia (brown leather with blue-black ink). The default mode follows the computer.
- The choice belongs to the computer, not the Vault: it is kept in the app's local storage, and
  the desktop app remembers it so the window opens in the right colors.
- Every color is a theme token. A test fails on a color value outside the theme files, on a theme
  without both variants, and on text that loses its contrast; the shared lint plugin gets a rule
  (`no-raw-color`) for colors in code.

## Sources

- Every note in the graph must have a source.
- Most sources are books. YouTube videos and other kinds of sources also count.
- A writing project can read from the graph and use notes as references. The link is one-way: the graph does not contain the writing project.
- Because every note has a source, a reference from a writing project can be followed back to the original source.

Decided, the Sources page (November 2026):

- The rail has a Sources item under Today and above the rule: a place like Today, not a fourth
  Section. `/sources` lists every Source; a Source's own pages (`/sources/new`,
  `/sources/<Source>`) keep it current in the rail.
- Jan chose "The Accession Register" with impeccable over a faceted catalogue and a shelf with a
  record beside it. "On the desk" shows the Sources in progress, with Continue. "The register"
  lists all Sources in one table: call number, title and author, the Reading steps as marks,
  Notes, Notes with a Location, Links to other Sources, and whether a Citation has its data. It
  searches title, author, call number, publisher and translator; it sorts by when a Source was
  added (grouped by month, newest first), by call number or by author (grouped by first letter,
  in the interface language's alphabet); it filters by Reading step and by Citation data.
- Two Sources share Links when a Link runs between a Note of one (or its Source file) and a Note
  of the other, either way. Choosing a Source's count of linked Sources marks every row it shares
  Links with and says how many Links; the chosen Source is in the address (`/sources?source=…`).
- A Source file holds `added` (a date, `2026-11-13`), written when Glose creates the Source. A
  Source without it counts from the file's creation time, else its last change; Glose writes that
  date into the file the next time it saves the Source.
- The register has a Kind column (Book, Article, Course lesson, Video) and a Kind filter beside
  the Reading step filter (December 2026).

## Writing projects

- A writing project has a type (see "Decided, Writing project types" below). Practice writing and
  university assignments share the same writing desk; the type decides how References look and
  what the Publication is.
- A writing project holds one or more files. Files can be re-ordered and joined together.
- A writing project ends in a Publication: a PDF, or a post published to a blog or website.
- Jan's use: practise writing and publish to his own website/blog.
- Girlfriend's use: university assignments, most likely as PDF.
- Writing practice has no curriculum and no set exercises. Jan writes about whatever inspires him that day. The practice is the writing itself, with the AI suggesting and referencing.

Decided, Writing project types (November 2026):

- Two types: **Blog post** and **University assignment**. Blog post is built first and in full;
  University assignment can be created and set up (citation style, PDF), and reuses the Blog
  post's desk until its own flow is designed.
- Blog post: the References appear as footnotes, as links with a list of sources at the end, or as
  side notes. The user chooses per post; footnotes are the default. The form is a setting of the
  post and can change until it is published without rewriting the text.
- Blog post Publication: a Markdown file for Jan's Bridgetown site (YAML frontmatter, kramdown
  footnotes `[^1]`), written into the site's `src/_posts/` as `YYYY-MM-DD-<slug>.md`. The site
  folder is chosen on first use and kept in Settings.
- Writing projects live in a `Writing` folder inside the Vault, so Versions and the GitHub
  backup keep them. The Graph does not read that folder as Notes.
- The AI in a Blog post may suggest Notes to cite for the paragraph being written, flag a claim
  that states a fact from a Source but cites nothing, check that a quote matches its Note and that
  a Reference has a page, and ask questions about the argument before publishing. It never writes
  the prose.
- Missing data (no page, a claim without a Reference) warns; it does not stop a Publication.

Decided, the Blog post flow (November 2026), chosen with impeccable:

- The Writing projects page: a "Start a new piece" panel at the top shows each type as a small
  finished page (a post with footnotes, an assignment page with a bibliography) with its own start
  button ("Specimen leaves"); "Your pieces" lists every project under it: title, type, words,
  References, Citation state, last change.
- The desk is "The Glossed Manuscript": one Paper leaf in the middle. A Reference is a superscript
  number in the text; its Citation (the short citation, the Note and the call number with page)
  sits in the right margin beside its line. The AI's flags (no page, no Reference, Notes for this
  paragraph) sit in the left margin, marked in Rubric. A thin bar holds the title, the type,
  Write | Preview, Cite a Note (`[[` or ⌘K) and Publish. Below a wide window the margins fold under
  their paragraph.
- Publishing happens in Preview ("Publish from Preview"): the leaf shows the post as readers will see
  it, in the chosen Reference form. The left margin lists the checks before publishing, the right
  margin the AI's closing questions, and the bar names the target file with "Write to site".
- After "Ask the AI to check", the line under the bar counts only the flags the margins show (a
  claim or Note whose excerpt is not word for word in the text is not counted). The questions stay
  in Preview; in Write the line links to them ("Read it in Preview"), so a counted question is never
  out of sight (November 2026).
- The second mode is called Preview (Danish: Forhåndsvisning), not Proof: Jan did not know what
  Proof meant (November 2026). The code still calls the mode `proof`.
- A Writing project is one Markdown file, `Writing/<Title>.md`, with frontmatter `glose:
  writing-project`, `title`, `type`, `language`, `reference-form` (Blog post) or `citation-style`
  (assignment), and after publishing `published`, with `published-file` when Glose wrote the post
  and `published-url` when the user gave the post's web address. A new piece is saved at
  once as "Untitled blog post"; a new title renames the file.
- A Reference in the prose is a wikilink to a Note or a Source, then its Location in braces:
  `[[Busyness is a proxy for productivity]]{p. 64}`. Without braces it takes the Note's own page.
  `[[` or ⌘K in the text opens "Cite a Note" (see "Decided, writing and citing on the desk").
- The Bridgetown post has `layout: post`, `title` and `date`; footnotes and side notes are kramdown
  footnotes (a theme sets side notes in the margin), links are short Citations linked to a list of
  Sources at the end. The post keeps its first date, so publishing again names the same file, and
  Glose asks before it replaces a file that is there. The site folder is a setting of each
  computer (Settings, "Your website"), and must hold `src`.
- Code checks each Reference at once: a missing file, a Note without a Source, no page, a Source
  without year or publisher, and a quote the Note does not hold word for word. The AI review runs
  on request.
  Decided, writing and citing on the desk (November 2026), after an impeccable critique and a
  three-model council:

- Write shows basic formatting as it will read: headings (`##`, `###`), bold and italic. The
  Markdown marks stay in the file and show faintly only where the caret is. Keys: ⌘B, ⌘I, ⌥⌘2 and
  ⌥⌘3 (Ctrl+B, Ctrl+I, Ctrl+Shift+2 and 3 on Windows), and a small format bar over a selection.
- Citing opens a slip under the line being written instead of a sheet: find by title, author or
  Note text, arrow keys and Enter, the Page field in the same slip. A Reference in the text is
  changed or removed from the same slip (click its number or its gloss, or ⌘K on it).
- The right margin holds each Reference's Note, call number and its problem with the fix ("No
  page · Add the page"). The left margin holds only the AI review's flags.
- A new Reference sits against the word before it, after end punctuation (`word.[[Note]]`), as
  footnote numbers do in Chicago.

Decided, a post published elsewhere (December 2026), after a three-model council (Claude Opus,
GPT Sol, Muse Wonder Full) and chosen with impeccable ("Bar and sheet"):

- Jan published a post on his blog by a route Glose did not see, so Glose still showed it as not
  published. A Blog post can now be marked as published by hand.
- There is one end state, published. The council cut a separate "done" or "abandoned" state. A
  University assignment gets its own end with its PDF flow, not now.
- In Preview, "Published elsewhere…" (Danish: "Udgivet et andet sted…") is a quiet button
  before the post's path and "Write to site", shown only while the piece is not published. It
  opens a sheet: the date published (today, editable) and the post's web address (optional, with
  https:// added to a bare site name), then "Mark as published".
- The file gets `published: <date>` and `published-url` when given; no `published-file`. A
  `published` date with no file, also one typed by hand in another editor, now reads as
  published (before, Glose dropped it and the next save removed it).
- After the mark the Preview bar shows "Published 28 Nov" and "Open on website" (when there is
  an address) in place of "Write to site", and the server refuses to write the post, so Glose
  never makes a second post under another file name. The line under the desk bar, in Write and
  Preview, says "Published elsewhere on 28 November. Changes here do not change the post on your
  site." with "Remove publish mark", which asks first and touches only the file in the Vault.
- The text stays editable and the mark stays through edits. In "Your pieces", "Published
  <date>" now shows before a count of References to fix, for every published piece.
- Cut: a "changed since publishing" state, checking or fetching the address, finding the post in
  the site's `src/_posts`, locking the text, and an action in "Your pieces".

Decided, a website on GitHub (December 2026), after a three-model council (Claude Opus, GPT Sol,
Muse Wonder Full) and chosen with impeccable ("Status bar dispatch"). Built: connecting the
website, publishing a Blog post to it, and the Website item; the book review is not built yet:

- Jan's girlfriend wants to publish Blog posts and book reviews to her own static website. She
  uses no git, no terminal and no local site folder. Jan sets the website up once (repository,
  design, GitHub Actions workflow, GitHub Pages); after that Glose publishes to it directly.
- How: Glose sends the Blog post's Markdown to the website's repository on GitHub in one commit
  through GitHub's contents API (one file, so one PUT; on a race with another commit it reads the
  file again and tries once more). A cover photo, when it comes, needs the Git Data API (blobs,
  tree, commit, then move the branch without force) to keep post and photo in one commit. The site's own Actions workflow builds it
  and Pages serves it. No local checkout. Cut: a local clone pushed with the user's git (git on
  macOS, a second folder with conflicts she cannot fix), Glose writing finished HTML to a
  `gh-pages` branch (Glose would become a site generator, and the design would leave Jan's
  repository), and the site's content inside the Vault (the Vault is private; a free Pages site
  needs a public repository).
- The contract: a `glose-site.json` at the root of the website's repository, written by whoever
  sets the site up. Built: `glose` (1), `name`, `url` (https, a path allowed for a project site such as `https://owner.github.io/repo/`), `branch` (optional; the
  repository's default branch without it), `posts` (a folder inside the repository) and
  `postUrl` (the post's path on the site with `{year}`, `{month}`, `{day}` and `{slug}`). The file
  name is `{date}-{slug}.md`, as for a folder. Later, with the book review: images folder and its
  address, Markdown dialect and a layout for a book review. Glose reads it on connect and on each
  publish, and writes only inside the posts folder it names.
- Site generator: Bridgetown, as Jan's site, so the kramdown footnotes and side notes Glose
  writes today work unchanged. Another generator comes later through the dialect field.
- Connect: Settings, "Your website", gets "Website on GitHub" beside today's "Folder on this
  computer". It signs in with the GitHub code, as Backup does, then lists the user's repositories
  that hold `glose-site.json` ("Ready for Glose"). The website path allows a public repository
  (Backup refuses one and keeps refusing it). The sheet says that the GitHub sign-in reaches all
  of the user's repositories.
- A book review is a Blog post about one book Source, not a new Writing project type. The Writing
  project file gets `about: [[<Source>]]` and an optional `rating` (1 to 5). The published front
  matter adds `book` (title, author, year, publisher from the Source), `rating` and `cover`. The
  cover is the user's own photo, kept in the Vault and sent in the same commit. ISBN and a
  Catalog cover come later. The English name for it must not be "review" alone (see Review in
  GLOSSARY.md); Danish "anmeldelse" is free.
- Publishing ("Status bar dispatch"): in Preview, "Publish to <site name>" sends the Blog post
  and turns to "Sent" (Danish "Udgiv på <site name>", "Sendt"). The progress lives in the status bar beside Versions: "<site name> ·
  being built…" with a Lapis dot, then "online 14:32". Its panel shows the Blog post, Sent →
  Being built → On your website with times, the address, and the latest Blog posts. Glose checks
  the Actions run for its commit, then asks the post's address, and only then calls it online:
  the file gets `published`, and the Preview bar shows "Published <date>" and "Open on website".
- Sent but not online is its own state, never published. A failed build: "Sent, but your
  website could not be built. The last version is still online, and your text is safe here."
  The status bar item turns Rubric with its icon; the panel says to publish again from Preview
  and offers Copy details (a plain report, as for a failed sync). It has no Try again of its own:
  after a Vault or website change it could send another piece, or send to another site. Offline: nothing is sent; try again later. A revoked
  sign-in: "Connect GitHub again". No access or a broken `glose-site.json`: ask the person who
  set up the website, with Copy details. Publishing again updates the same file; a file Glose
  did not write asks first, as today.
- The Publication record's `published-file` is `github.com/<owner>/<repo>/<path>`, so a Blog post on
  the website is not read as "published elsewhere", and publishing again updates the same file
  without asking. A retry after a failed build updates the file Glose sent in this run; a file
  Glose did not send asks first, as for a folder. Glose watches the Actions runs for its commit
  every 10 seconds; with no run after 90 seconds it asks the post's address straight away; it
  stops after 20 minutes. Only the latest Blog post sent is watched, and only while Glose runs. The record goes into the
  Vault the post was sent from; a piece renamed while its website builds gets no record (the
  next publish sends it again).
- Risk chosen knowingly: the status bar is small and far from the text, so a failed build may go
  unseen. A failure opens the Website panel by itself, and the publish button is back.
- Cut for now: removing a Blog post from the website in Glose, an offline queue, several
  websites, scheduled posts, tags, images inside the text, Preview in the site's own design, a
  GitHub App or fine-grained token. (A custom domain is now decided; see the next section.)
- Open for Jan: does she own the repository on her own GitHub account (suggested) or write to
  Jan's as a collaborator; is a public repository acceptable (or GitHub Pro); the English term for
  a book review; the rating scale; who gets GitHub's e-mails about a failed build.

Decided, creating the website and its own address (December 2026), after a three-model council
(Claude Opus, GPT Sol, Muse Wonder Full) and chosen with impeccable ("Create in a sheet, address
as a later card", then the three site designs). Built: the template in `site-template/`, which
Jan publishes as the public template repository `jandragsbaek/glose-website`, "Create a
website…" and "Your own address":

- Where the design lives: a public template repository that Jan owns, with Bridgetown, its
  Actions workflow, `glose-site.json`, a Blog post layout (and the book review layout later), an
  index, a feed, a 404 page and Danish labels and dates. The workflow takes the site's address
  and base path from `actions/configure-pages`, so a new address needs no change to the site's
  files. Cut: a skeleton inside Glose (it would write `.github/workflows`, which needs the
  `workflow` scope, and every design fix would need a Glose release) and a script only Jan runs.
  The workflow skips the first push of a new website, which comes before Pages is on, so she gets
  no "failed run" e-mail.
- Create: Settings, "Your website", with no website yet offers "Create a website…" beside "Use a
  website I have" and the folder. A sheet (after the GitHub code, as Connect) asks for the
  website's name and its design, shows the address (`<login>.github.io/<name>`) and says the
  website's text is public on GitHub while the Vault stays private. "Create" copies the template
  into her account (`POST /repos/{template}/generate`, public), turns Pages on with the workflow
  (`POST /repos/{o}/{r}/pages`, `build_type: workflow`), writes her name and address into
  `glose-site.json` (which starts the first build), and watches it. The sheet shows the steps
  Copying the Glose design → Turning on your website → Building the first page → Online, as the
  Website panel does. "Close, and keep going" lets the work go on behind it. The `repo` scope is
  enough; Glose's GitHub client sends POST. The sheet asks for the progress every 1.5 seconds with
  a short request, not a stream: a browser keeps only six connections to one server, and the
  open streams already use most of them, so one more stream stalls every other request. A name
  that is taken, a missing template or being offline offer "Try again"; a website that was made
  but did not build says so with Copy details, as a failed publish does.
- The line: Glose creates the website once, sets its address once and writes Blog posts. It never
  edits the design, never talks to a DNS provider and never hosts anything.
- Three designs to choose from when the website is created, all calm pages for an author, each in
  the pigment of one Glose binding (the sketches are in `.impeccable/mocks/decision/t-*.html`):
  - **Anbefalingen** (Lapis): a white page; beside the title a small card is clipped on, with a
    one-line verdict in ink handwriting, the rating as hand-drawn dots and the book under it.
  - **Klædebind** (Sepia): the top of every page is book cloth with the site name stamped in
    gilt; below it a centred page like a chapter's first page, with a large initial.
  - **Koptisk bind** (Murex): the page is a leaf sewn into a book; a chain stitch down its left
    edge is the only ornament, and a slip beside the text holds the book and the notes.
    Every design keeps a calm reading column (a book serif, about 18px, 64ch) and Glose's footnotes.
    The template holds all three; the choice is `design` in `glose-site.json`, so Jan can change it
    later in the repository. Open: whether each design also follows the other two pigments (her
    Glose theme), dark mode, and whether Anbefalingen's verdict line is a new field of a Blog post.
- Her own address: a second, optional card under "Your website", "Your own address". She (or Jan)
  types the domain; Glose sets it on GitHub (`PUT …/pages {cname}`) and asks `GET …/pages` every
  minute while the card shows, until the certificate is `approved`; then it sets `https_enforced`
  and the card says "Your website is at bogreolen.dk", with "Open your website" and "Remove".
  Setting or removing the address starts the website's workflow again (`workflow_dispatch`),
  because the site's base path changes with it. Copy details names full DNS names: the bare
  domain gets the four `A` records and `www` a `CNAME`; any other subdomain gets one `CNAME`.
  While the new domain has no certificate, a Blog post counts as online once its build succeeds,
  because GitHub already sends the old address to the new domain. The card says
  "waiting for the address" and that Blog posts go to the old address until the new one works (up
  to a day). She never sees DNS records: "Copy details for the person who set up the domain"
  gives the records (the four GitHub `A` records for the bare domain, a `CNAME` for `www`) and
  what is missing. Jan buys the domain, verifies it in her GitHub account (a TXT record; there is
  no API for it) and adds the records. GitHub ignores a `CNAME` file when Actions builds the site.
- During the change of address: Glose reads the address from the Pages API (`html_url`) and keeps
  `url` in `glose-site.json` only as a fallback, and refreshes it on each publish. Until the
  certificate is ready the old address still counts, so a publish never ends as "timed out" only
  because the new address has no HTTPS yet. Old Publication records keep their github.io
  addresses; GitHub redirects them.
- A project site (`<login>.github.io/<name>`), not a user site: a domain on a user site also
  moves her other project sites.
- Cut: DNS providers, buying a domain in Glose, design updates from Glose, several websites.
- Open for Jan: the bare domain or `www` as the main address; who owns and renews the domain.

Decided, the Graph beside the desk (November 2026), chosen with impeccable ("Trail of Slips"):

- A "Graph" toggle in the desk bar (⌘G, Ctrl+G off the Mac) splits the window down the middle:
  the leaf on the left, a Graph panel on the right. Each piece remembers whether it is open. Wide
  windows only; there is no panel on a narrow window or a phone.
- The panel is the Graph on top and a Note reader under it. Every Note the user opens (a node, or
  a Link in the open Note) joins a numbered trail: the Notes before it fold to one-line slips
  (number, title, call number) above the open Note, and the trail is drawn on the Graph as a Lapis
  line with numbered stops. A slip opens its Note again. Notes cited in the piece carry a ring.
- The panel is for reading only. Citing stays in the Cite Slip (⌘K).
- The panel shows in Write and in Preview. The trail lasts while the piece is open and is not saved.
- While the panel is open, the References' glosses fold under the leaf, as on a narrow window.
- Built and reviewed by a three-model council (Claude Opus, GPT Sol, Muse Wonder Full; five rounds,
  all at 9.0 or more). From the review: the stops sit in their own strip above the open Note so the
  way back stays in view; the Graph frames the newest stops after each Note; only the trail is Lapis;
  Find lists its matches to choose from; a small legend names the marks; and ⌘G keeps the writer's
  line and focus. A Note opened from the Graph, a Link or Find joins the trail; reopening a stop does
  not add it again.
- The line between the desk and the Graph is the crease of an open book: each page darkens into the
  fold (the "Gutter", chosen by Jan with impeccable in November 2026 over a silk headband, sewing
  thread and a strip of the binding; the idea came from his girlfriend). The shade keeps the Note
  text in the Graph clean.

Decided, Tries on the desk (November 2026), chosen with impeccable ("Tries Slip"):

- The idea comes from Jason Fried's Write_On, seen through its unofficial replica
  (`joeysim/write-on-replica`, AGPL-3.0, ideas only): words keep every try the writer made, and
  the writer flips through them in place instead of deleting.
- A Try is a word or a few words inside one paragraph, never a whole paragraph (Jan: "I will
  never select a full paragraph, but maybe a few words"). It holds no Reference.
- Rest the pointer on words with Tries and press ← → to flip them in the text; a small label
  over them shows the other Tries. Typing in them edits the Try that shows.
- The Format Bar's "Tries" button, or Ctrl+Shift+A (⇧⌘A), opens the Tries Slip under the line,
  like the Cite Slip: the Tries as rows (click one to show it, × to remove it), a field for
  another Try (Enter adds it, ↑ ↓ show the others), and Esc to close.
- The AI suggests words for up to six words, under the AI Text mark, never a sentence. A word
  from the AI keeps a Rubric underline in the text until the writer edits it.
- A flip puts the new Try in as written, and only when the bold and italic around it stay as they
  are. A flip that would change them (bold that starts outside the words and ends inside them, or
  a `*` that would pair with one outside) is refused, and the slip says to change the marks first.
  Glose never moves bold or italic marks on its own.
- The text holds the Try that shows. The others wait in an HTML comment at the end of the file
  (`<!-- glose:tries … -->`, YAML), so the prose stays plain Markdown for every other tool, and
  Preview, the post and the AI review read only the text. A Try whose words were changed in
  another editor moves to the nearest place that still holds them, or is dropped.
- When the text ends inside an open code fence or HTML comment and has Tries, saving adds the
  closing line before the Tries block, so the block never lands inside the fence or comment.
- A word for a Try includes an apostrophe, hyphen or underscore between letters (`can't`,
  `AI-genereret`, `user_id`). Bold or italic that covers only words of a Try becomes part of it.

Decided, web links in a piece (November 2026), after a three-model council (Claude Opus, GPT Sol,
Muse Wonder Full) and chosen with impeccable ("Lapis underline"):

- A piece can link to a page on the web with plain Markdown, `[words](https://…)` or
  `<https://…>`. The post keeps the Markdown as written, so kramdown publishes it as a link. A
  bare address stays text, as kramdown leaves it. Working name: web link (Danish: weblink), to
  keep it apart from a Link between Notes; not yet in the glossary.
- In Write the words are Lapis with a thin underline and the marks hide until the caret is in the
  link. Resting the pointer shows the address and "⌘-click opens it" (Ctrl-click off the Mac); a
  plain click places the caret. Preview shows a real link.
- Ways to add one: paste an address over chosen words; the Format Bar's link button or ⇧⌘K
  (Ctrl+Shift+K) opens the Link Slip under the line (address, with https:// added to a bare site
  name; words too when none are chosen). On a link the same key opens it with Open, Remove link
  (keeps the words) and Save. ⌘K stays Cite a Note.
- A new Reference cited from inside a link goes just after it, so it never breaks the link. A Try
  may cover words inside a link, never its marks or address. Bold, italic and the Pencil ignore
  the address. The AI review counts a link as a source for its sentence.
- Follow-ups: links in Notes, a check for a Reference typed inside a link's words in another
  editor, `mailto:` and site-relative addresses from the slip, and links to the writer's own
  published posts.
- Web links are counted apart from References, never as References (council, November 2026): a
  Reference has a number, a Location, a Citation and checks, and a web link has none of these.
  The desk's meta line reads "812 words · 3 References · 2 Web links"; in "Your pieces" the
  References cell reads "3 · 2 Web links" (chosen with impeccable). The web link part shows only
  when there is one. The count is every `http` or `https` link, each time it appears. Citation
  state, Checks and the Overview read References only, so a piece with only web links still shows
  "No References".

Decided, the Pencil (November 2026), chosen with impeccable ("Pencil as you go"):

- The idea comes from a screenshot of another writing app's "Prose Assist": groups of rules that
  mark weak spots in prose as you write. In Glose it is the **Pencil** (Danish: Blyant). Code
  runs it at once and offline; it never writes or changes the prose, so it keeps the Writing
  projects rule.
- Four groups, each on or off in a slip under the "Pencil" button in the desk bar (Write only),
  which shows how many marks are in view. Habits: crutch words (just, actually), filtered verbs
  (decided to), words that say it twice (whispered quietly), an intensifier on an adverb (very
  quickly), the passive voice, "There is" openings, and three sentences or paragraphs in a row
  that open on the same word. Clichés: a written list. Repetition: words in the caret's paragraph
  that match the word at the caret. Mechanics: doubled words, and quotes, brackets, bold or italic
  left open.
- Habits and Clichés know English and Danish, from the piece's language; other languages get
  Repetition and Mechanics. The word lists are Glose's own.
- Marks show in a paragraph once the writer leaves it, never while they type in it; clicking into
  a paragraph keeps its marks. A habit is a graphite underline, a cliché sits in graphite corner
  brackets, and an echo of the caret's word is Lapis Tint. Rubric stays for AI text and the dotted
  Mute underline for Tries.
- A slip on a mark (hover, or ⌘. / Ctrl+. at the caret) names the rule, says why it may be weak,
  quotes the words and offers "Try other words" (the Tries Slip on those words), "Keep it here"
  and the Pencil settings. "Keep it here" hides that mark until its sentence changes.
- The groups that are on are a setting of this computer for every piece; the marks kept are a
  setting of this computer for one piece. Neither is in the file.

- Not yet for the Pencil: turning single rules off or adding your own crutch words, marks in
  Preview or in the AI review, a daily count of words written, and settings that differ by
  Writing project type (passive voice in a University assignment).

Decided, the text in Write and Focus (November 2026), brainstormed and cut by a three-model
council (Claude Opus, GPT Sol, Muse Wonder Full), then chosen from three impeccable sketches:

- Jan asked for settings for the font, its size, the width of the writing area and other options
  for a distraction-free desk. The council kept three settings and one mode, and cut the rest.
- **Settings → Text** (Danish: Tekst; `?settings=text`), after Appearance. Not "Writing", which the
  rail already uses for Writing projects. A sample leaf drawn with the chosen text (a Reference
  number, its gloss, æ ø å) and a ruler with the line length in characters, then:
  - Typeface, named by look: Plain (Public Sans, the default), Book (Source Serif 4) and
    Typewriter (IBM Plex Mono). Each has its own line height (1.65, 1.6, 1.7).
  - Text size: 15, 16 (the default, as before), 18, 20 and 22. Headings and Reference numbers
    scale with it. App zoom (Ctrl +) covers anyone who needs more.
  - Width: Narrow, Standard (as before: a 680px leaf at 16) and Wide, set in em so a line keeps
    its number of characters when the size grows.
- The three belong to the computer, like the theme (local storage), not to the Vault or a piece.
  They apply in Write only; Preview shows the post as readers will see it.
- The margins fold by the leaf's real width, not a fixed window width: both beside the leaf from
  424px more than the leaf, the glosses alone from 184px more, else both under it.
- **Focus** (Danish: Fokus): a button in the desk bar in Write, or Ctrl+Shift+F (⇧⌘F). It hides
  the rail, the status bar, the desk bar, both margins and the Pencil's marks; the leaf lies on
  the Ground. Reference numbers stay, and a click on one opens the Cite Slip; ⌘K and Tries work.
  A foot at the bottom right holds the save state, the words and "Leave Focus" (Esc, once no slip
  takes the key). Preview and ⌘G end it (⌘G opens the Graph beside the desk). Not saved: the desk
  always opens as normal.
- F11 turns full screen on and off in the desktop app on Windows, which has no menu for it; macOS
  keeps its own full screen.
- Cut: a word target and Danish normalsider (a follow-up for the University assignment flow),
  dimming the other paragraphs and a typewriter line (they fight Pencil, Tries and the Cite
  Slip), line-height and spacing sliders, sounds, caret options, streaks and timers, paper
  colours, the user's own fonts, and text settings for each piece.

Decided, the Overview (November 2026), after VS Code's minimap: a three-model council (Claude
Opus, GPT Sol, Muse Wonder Full) shaped it, three impeccable sketches were drawn on the real desk,
the council chose "Fore-edge" (round 3: 8, passed at 9, 9), and Jan approved it:

- **Overview** (Danish: Overblik): a 56px strip at the desk's right edge, under the desk bar, that
  draws the whole piece small. "Minimap" is not used in the interface.
- It draws each wrapped line as a graphite hairline at its real length, headings as Lapis tabs
  that reach out of the strip like a thumb index, and each Reference as a Lapis dot. Pencil
  marks, Tries, AI flags and search hits are not drawn.
- A box shows the part in view: a Lapis wash between two Lapis rules, with a Gilt bar on the outer
  edge. A click puts that place a third of the way down the screen; dragging the box scrolls; the
  wheel scrolls the desk. The caret and selection never move. Resting the pointer on a tab shows
  the heading.
- The scale is fixed (proportional, as VS Code's default): when the picture is taller than the
  strip, it moves with the text, so its ends meet the piece's ends.
- Write only. Hidden in Preview, in Focus and with the Graph beside the desk, and when the desk
  has no room for it beside the leaf and both margins (it never folds a margin). The normal
  scrollbar stays. Not on the Rewrite desk, Free text or the Reader.
- One checkbox in Settings → Text, "Show an overview beside the text", kept on this computer like
  the other text settings. Off by default.
- The strip is hidden from screen readers and is not in the Tab order; the page keys scroll.
- It is drawn from CodeMirror's height map, not from the page, since CodeMirror puts only the
  lines on screen into the page.
- Cut: tiny letters, a map that never scrolls ("fill"), settings for scale, side and size, keyboard
  focus on the strip, a magnified preview on hover, and Rubric for flagged References.

- Not yet: the University assignment's own flow and PDF, a Writing project of several files,
  publishing straight into the site's git repository (designed, see "Decided, a website on
  GitHub"), removing the old post file when a published
  title changes, and the AI's suggestions shown while typing (today the writer asks for a review).

## Recall

- A separate section that quizzes the user on cards.
- Scheduling follows the modern Anki approach (FSRS): the user's answers decide how long until a card comes back.
- A review does not lean on the AI. The FSRS algorithm, the same one Anki uses, does the scheduling.
- Cards can be extracted from notes.
- Cards are editable.
- A card shows whether it is AI-written or human-written, the same as notes.

Decided, the Card file (November 2026):

- One file per Card, `Cards/<question>.md` in a `Cards` folder of the Vault. The file
  name is the question, made file-safe; a name that is taken (in any case) gets ` 2`, ` 3`. A
  question with nothing a file name may hold is named by its id. Editing the question does not
  rename the file.
- Frontmatter `glose: card`, `id`, `from` and, while it is AI text, `ai: true`. Then the
  question, a `---` line, and the answer:

  ```md
  ---
  glose: card
  id: c-3f9a2c1d
  from: "[[Attention residue lowers performance after switching]]"
  ai: true
  ---

  What does attention residue do?

  ---

  It lowers performance on the next task after a switch.
  ```

- `from` is a wikilink to the file the Card is made from (a Note, a Rich note, or a Source), so
  Obsidian links the Card to it. The Graph view does not show Cards: Glose reads only the top of
  the Vault as the Graph.
- `id` stays for the life of the Card, so Reviews keep pointing at it when the file is renamed.
  A Card written by hand without an `id` gets one when Glose next writes it.
- Glose keeps every other frontmatter field (tags, comments) when it edits a Card.
- The AI mark on a Card is `ai: true`. Keeping a proposed Card, edited or not, saves it with the
  mark. The user clears it with "I rewrote it" when the Card is in their own words.
- Glose reads the `Cards` folder once and then only the files whose modification time or size
  changed, so thousands of Cards stay quick. The index lives in memory and is rebuilt from the
  files.

Decided, Card Extraction (November 2026):

- An agentic Session of kind `card-extraction` on one Note (the Session's `subject`; Session
  files from before keep working: `sourceId` reads as `subject`). One Session per Note;
  reopening the Note continues it.
- The user starts it from the whole Note or from a passage they select in it, and can send more
  passages later. The page is `/notes/<Note>/cards`; the Graph's Note panel links to it.
- The agent has `read_note` (any Note by name: text, Source, Links), `list_cards` (the Cards
  already made from this Note) and `propose_cards`. Proposed Cards appear in the Session; the
  user keeps, edits or drops each one. Only kept Cards become files. The next turn tells the AI
  what was kept, changed and dropped.
- The AI must make every Card answerable from the Note or the passage, and may not add facts.
- The user can also write a Card in their own words on the same page; it has no AI mark.
- Recall is a desk (decided with Jan, 13 November 2026): today's Review on top, then every Card
  sorted into three trays by the work it needs. To fix holds the Cards with a Check that fails
  or warns (Needs work first); AI text to rewrite holds good Cards with an AI mark; Good holds
  the rest and stays folded until asked for. A Card with both a fault and an AI mark goes to To
  fix, since fixing it rewrites it. Each Card shows its question, answer, and its first fault in
  words; "I rewrote it" sits on the slips in the AI tray. A Card opens in a sheet to read its
  Checks, edit, clear the AI mark, or delete. One search reaches every tray (and opens Good);
  each tray shows 50 Cards at a time. The trays replace the Grade and AI-text filters.

Decided, Card Checks (November 2026):

- Every Card and every open Proposed Card is checked automatically against what research says a
  good Card is. Each Check passes, warns or fails; the Grade is poor with a failed Check, fix
  with a warning, else good. Glose only shows them: the user fixes the Card, and the AI never
  changes it on its own. Recall sorts Cards into trays by Grade (see "Recall is a desk").
- Rule Checks run in code, at once and offline, also while the user writes a Card:
  - `has-answer`: the Card has an answer.
  - `recall`: no yes/no, true/false or either/or question, and no yes/no answer. Recall beats
    recognition (the testing effect: Roediger & Karpicke 2006), and a yes or a no can be guessed.
  - `not-broad`: no essay prompt ("Explain…", "Describe…", "Forklar…").
  - `concise`: question and answer each at most 30 words (warn), 60 (fail). Wozniak's minimum
    information principle.
  - `no-list`: no list to recite (Wozniak: avoid sets and enumerations).
  - `no-giveaway`: the question does not hold most of the answer's words (Matuschak: effortful).
  - `distinct`: no near-identical question among the Cards from the same Note (Wozniak: combat
    interference).
    English and Danish words are known; Cards in other languages get the language-free rules.
- AI Checks need the meaning of the words: `one-answer` (one exact answer, the one on the Card),
  `specific` (precise, not broad or vague), `self-contained` (clear without the Note),
  `one-idea` (one fact or idea), `true-to-note` (no wrong or added facts; Cards without a Note
  skip it). After Matuschak's focused, precise and consistent prompts.
- An AI judge that sees the expected answer is poor at "many correct answers possible"
  (Memory Machines' 2025 study of 1,500 rated cards: F1 0.32–0.50 for that fault, while
  "lacks context" reached 0.85). So `one-answer` works blind: a first call sees only the
  questions and the Note and writes every answer a fair grader would accept; the judge then
  compares those with the Card's answer. Ten Cards per pair of calls.
- AI Checks are advice. The same study found AI judges agree with people on about two Cards in
  three; the interface says so.
- AI Checks run on Proposed Cards as soon as the AI proposes them, and on saved Cards when
  Recall or the Note's Card page shows them (the shown page, not all Cards at once). They are
  kept per computer in the app data folder, by a hash of the question, answer, Note text and
  interface language; changed words or a changed Note are checked again. A failed AI Check
  waits ten minutes before it is tried again.
- Not yet: Checks across the set of a Note's Cards (does it cover the Note's main point, is
  there enough "why" and "how"), and lapses from Reviews as evidence of a weak Card.

Decided, Reviews (November 2026):

- FSRS through ts-fsrs 6 (open-spaced-repetition, MIT; healthy: 400k weekly downloads, active
  in November 2026). Glose pins the FSRS-6 model, which Anki 26.09 uses. ts-fsrs 6 defaults to
  FSRS-7, which reached fsrs-rs on 10 November 2026 and is not in Anki yet. The scheduling runs
  on the server only.
- Every Review is appended as one JSON line to `.glose/recall/reviews/<computer id>/<yyyy-mm>.jsonl`
  (month in UTC): `{"card":"c-…","at":"<ISO time>","rating":"good","answerMs":3100}`. The rating
  is `again`, `hard`, `good` or `easy`. Each computer writes only its own folder, so a Vault shared
  through Dropbox or git has no conflicts, and git sees only added lines. A line Glose cannot read
  is skipped, so one cut-off line does not lose the record.
- The computer id is a random id in `computer.json` in the app data folder, made on first use.
- The log is the record. Each Card's FSRS state is replayed from the logs of every computer, in
  time order. Changed: the replayed state is cached in memory only, not in `.glose/recall/`,
  because a cache file in a shared Vault would conflict between computers. A new Review
  is applied to the cache at once; a changed log file (a sync) or changed settings replays the
  whole log (50,000 Reviews take about 0.6 s).
- Because the state is replayed, a changed setting applies to past Reviews too, like Anki's
  "Reschedule cards on change".
- Fuzz is on, as in Anki. ts-fsrs seeds it with the Card id and its number of Reviews, so a
  replay gives the same dates.
- A Card written by hand without an `id` gets one before its first Review is kept.

Decided, Recall settings (November 2026):

- They travel with the Vault, in `.glose/settings.json` under `recall`, because the Reviews they
  schedule travel with it too. The file holds only what the user changed; a missing field takes
  its default, so a later Glose can improve a default the user never set. Until the Settings
  panel edits them, they can be changed by hand in that file.
- Defaults are Anki's for a new deck with FSRS on: `desiredRetention` 0.9 (0.7 to 0.99),
  `learningSteps` `["1m", "10m"]`, `relearningSteps` `["10m"]`, `maximumInterval` 36500 days,
  `newCardsPerDay` 20, `maximumReviewsPerDay` 200, `nextDayStartsAt` 4 (local hour), `weights`
  null (FSRS-6's defaults; later, parameters fitted to the user's log). A step is a number and
  `m`, `h` or `d`.
- Fixed for now, as Anki has them: fuzz on, and a learn ahead limit of 20 minutes.

Decided, the Review queue (November 2026):

- Anki's order: due learning steps first, then due Cards past learning (oldest due first, up to
  the daily limit), then new Cards (up to the daily limit). With nothing else due, a learning step
  due within 20 minutes comes early. The daily limits count Reviews since the day started at
  `nextDayStartsAt`, on every computer.
- New Cards start in file name order, since a Card does not record when it was made.
- Recall shows what is due today and a "Start Review" button. A Review has its own screen at
  `/review`, without the rail: one Card (a white leaf) on the desk, with the Cards still to come
  as paper edges under it, a quiet count, and Stop (Esc). The leaf shows the question, then
  "Show answer" opens the answer below the pen flourish. The keyboard drives it, and each button
  shows its key: Space shows the answer; 1 Forgot, 2 Recalled; then 1, 2, 3 for how it went,
  Backspace for Back. The time to answer counts from showing the question to choosing the
  rating. With nothing due, the desk says when a learning step comes back, and asks again then,
  or that the day is done.
- The rating comes in two steps, not Anki's four buttons. People press Hard when they forgot, but
  FSRS reads Hard as a pass ("recalled, with effort"); only Again is a fail, and FSRS cannot
  adapt to that habit. So Recall first asks "Did you recall it?" with Forgot (Again) and Recalled.
  After Recalled it asks "How did it go?" with With effort (Hard), Normal (Good) and At once
  (Easy), and Back. Each button that rates shows when the Card would come back. The log and FSRS
  keep Anki's names: `again`, `hard`, `good`, `easy`. The price is one more click per Review.
- Undo the last Review (December 2026): after a rating, the Review screen's bar shows "Undo the
  last Review" (Ctrl+Z, ⌘Z on a Mac). It takes that Review's line out of this computer's log, so
  the Card is scheduled as if it was never rated and comes back in the queue. One step only, and
  only for a Review made on this visit to the screen; a wrong click is not worth keeping.
- Not yet: leeches (Cards forgotten often), fitting FSRS parameters to the log, retention
  numbers, and the order new Cards start in.

## Probe and Review

The Probe and Review are different things with different goals.

|        | Probe                                             | Review                                       |
| ------ | ------------------------------------------------- | -------------------------------------------- |
| Goal   | Gauge comprehension. Clarify and learn concepts.  | Practise active recall. Keep retention high. |
| When   | While adding a source, once.                      | Repeatedly, on a schedule.                   |
| Form   | A conversation that adapts to the user's answers. | Fixed cards.                                 |
| Result | Understanding, and notes.                         | A new interval for each card.                |

## Storage

- Core writing is Markdown: plain files on disk.
- The reason: plain files are extremely easy to store, back up and version with Dropbox or git.
- The files are the truth. Anything else the app keeps (an index, a search database) must be rebuildable from the files.
- References, AI marks and links must therefore be expressed in the Markdown itself, in a form that still reads well in any other editor.
- The folder structure is mostly flat, as Obsidian practice recommends. Structure comes from links, not from folders.
- Notes link to each other with wikilinks (`[[note name]]`).
- The exact layout is not fixed now. It will be worked out along the way.
- First decision, the Source file: `<Family name> <year> <Title>.md` in the Vault,
  with YAML frontmatter (`glose: source`, `author-family`, `author-given`, `title`,
  `first-published`, `edition`, `edition-year`, `publisher`, `translator`, `reading-step`,
  `reading-start`) and the user's Free text as the body (see "Decided, the first page of a
  Source"). Empty fields are left out. Glose reads any Markdown file
  with `glose: source` as a Source, so a Source can be written or fixed by hand.
- File names drop characters Windows forbids, and two names that differ only in case count as
  the same file.
- Add Source can search a Catalog, an outside book database, and fill the form from a chosen
  book. The first Catalog is Open Library (open data, no key; Google Books refuses calls without
  one). One result per work, with the edition Open Library matches best; editions in the interface
  language come first, and an ISBN finds the exact edition. The work gives the year of first
  publication; the edition gives the title as printed, the publisher and the edition year. Edition
  and translator stay for the user. Each result leads with the call number it would get and names
  its edition; an ISBN search is the way to the user's exact copy. Choosing a result fills only
  empty fields and fields an earlier choice filled, never what the user typed, and can be undone.
  Filled fields are marked until the user edits them, and the user is told to check them against
  their copy: Open Library's data has errors. The search runs on the server, which names
  Glose and a contact address in its `User-Agent`, as Open Library asks.
- A Source's call number (`ARE 1958`) is the first three letters of the family name and the
  year of first publication. It is shown, not stored.
- The Note file: `<Note title>.md` in the Vault, with frontmatter `glose: note`,
  `source: "[[<Source file name>]]"` and, when the user gives one, the Location as `page` (a string,
  so "47–49" and "xii" work too), then the Note text with wikilinks. The `source` field is itself a
  wikilink, so Obsidian links a Note to its Source too. AI text in it carries the AI mark (see
  "AI-written text in the graph"). Extraction writes Notes in this form (see "Decided,
  Extraction from a Source"); a title another file has, in any case, is refused, not numbered.
- Any other Markdown file in the Vault is a Note without a Source. Links follow Obsidian:
  `[[name]]`, `[[name|shown words]]`, `[[name#heading]]` and embeds count, names match without
  regard to case, a wikilink inside code is not a Link, and a wikilink to a missing file draws no
  Link.

Decided, Versions (November 2026):

- Glose keeps a full history of the Vault in git. Each Version is a commit. The Vault is
  the repository; Glose runs the user's own `git`, so their remotes, SSH keys and
  credential helpers work as they do in a terminal. Without git, Glose keeps no Versions and
  says so.
- A Vault that is no repository gets `git init` (branch `main`) and a `.gitignore` for
  half-written temporaries, OS litter and Obsidian's layout files. A Vault inside another
  repository is left alone.
- Glose looks at the folder every 30 seconds. A change is saved once the folder has been quiet
  for 5 minutes, so edits from Obsidian count too. The message is `Auto-save: N files` with the
  files listed. What changed while Glose was closed is saved when it opens, and what is unsaved
  when it closes is saved then (on Windows the server is killed, so the next start saves it).
- End of day is the user's active choice: one line about the day names a Version, made even
  without changes. The automatic Versions stay.
- Sync: after each save and when Glose opens, Glose fetches, rebases this computer's Versions on
  the remote's, and pushes. Opening pulls, so the user starts on the latest Vault. The remote is
  the branch's own, else `origin`, else the only one. When both sides changed the same lines,
  Glose undoes the rebase, keeps every Version, and shows the conflict; the user joins the
  changes with git. Without a remote the Versions stay on the computer.
- Glose's commits are never signed (no prompt nobody is there to answer) and skip hooks. Without
  a git name and e-mail, they are signed with the computer's user and host name.
- A bar along the bottom of the window shows the time of the last Version ("Saved 14:32") with a
  git icon at its right end, a mark while changes are unsaved, and a warning icon on a problem.
  It opens a panel with the details and "End the day". Review's focus screen has no bar.
- Not yet: browsing or restoring old Versions, resolving a conflict in Glose, refreshing open
  pages after a pull, and a periodic pull while nothing changes.

Decided, Backup (November 2026):

- Settings has a Backup panel: a short list of where the Versions are. Without a remote it says
  "Only on this computer" and what that risks, and offers Back up to GitHub (suggested: free, and
  private) and, quieter, Use another git remote. The setup runs once, in a sheet over the page;
  the Versions panel in the status bar opens the same sheet. Jan chose this ("Ledger and sheet")
  with impeccable over a step list in the panel and a choice followed by the step bar.
- GitHub: Glose connects with GitHub's device flow. It shows a code; the user types it on
  github.com, and Glose continues by itself. Then Glose makes a private repository of the name the
  user gives (suggested `glose-vault`), or uses the user's own private one of that name, and
  pushes every Version. It never pushes to a public repository.
- The GitHub sign-in is per computer, in `github.json` beside the computer settings, readable only
  by the user. It needs the `repo` scope, so it can reach all of the user's repositories; GitHub
  has no narrower scope for making one. Git gets it per run through the environment, so it never
  lands in `.git/config` or the process list. Disconnecting forgets it; the user revokes it on
  GitHub's page of applications.
- Another git remote: the user gives its address, and Glose uses their own git sign-in (SSH key
  or credential helper). Glose checks that git reaches it first.
- Glose refuses a remote that holds another history, so two Vaults never mix. Stop backing up
  removes the remote; the Versions stay here and on the old remote.
- Glose's OAuth app on GitHub is registered under Jan's account (Device Flow on; the callback URL
  is the unused `http://127.0.0.1/`). Its public client ID is in
  `apps/server/src/github/GitHubApi.ts`; `GLOSE_GITHUB_CLIENT_ID` replaces it.
- Opening a backup on a second computer: see "Decided, a Vault from GitHub at first start".

Decided, why a sync failed (November 2026), chosen by a three-model council (Claude Opus, GPT Sol,
Muse Wonder Full) at Jan's request; two of three picked "The notice explains" over a sheet and a
diagnosis in the Sync fact:

- A failed sync keeps git's own words, without any sign-in, token or home folder path, and sorts
  them into a cause: offline, timed out, sign-in, no permission, repository not found, push
  refused, file too large, git busy, a rebase or merge not finished, or other. Git runs with
  English messages (`LANGUAGE=en`), so a Danish computer is read the same way; git's tracing
  variables are dropped, as they print the sign-in.
- The Versions panel and Settings, Backup show the same warning notice: the cause as its title,
  that the Versions are safe on this computer, what to do, and when Glose tried and at which step.
  Then the fix: "Connect GitHub again" (it forgets the old sign-in first, as GitHub may have
  revoked it) for a sign-in, permission or missing repository on GitHub, and "Sync now", which
  saves waiting changes and syncs at once. A new GitHub sign-in syncs by itself.
- "Technical details" folds git's words away. "Copy details" beside it copies a plain English
  report (cause, step, remote, times, git and system versions, git's words) for a helper or an AI
  agent; it is not translated.
- A rebase or merge someone started in the Vault is never aborted by Glose; sync stops and says
  so. A push refused because another computer pushed meanwhile is tried once more at once.
- Not yet: keeping the failure across a restart (the first sync after opening shows it again),
  a size check before a file too large for GitHub is saved, and Sync now for a conflict.

Decided, first open as steps (November 2026), chosen with impeccable ("Steps on a leaf") after a
three-model council (Claude Opus, GPT Sol, Muse Wonder Full):

- First open is five steps, listed at the left with what was chosen in each, one step at a time at
  the right: 1 Language and look (interface language, theme and Light/Dark; both change the page
  at once), 2 Vault, 3 How Glose works (the three Sections and the AI rule of each, with the real
  AI mark), 4 ChatGPT (optional), 5 Your first book (optional; the Add Source book form, and the
  new Source opens at its Reading Start). Jan's scope: no sample Vault.
- The council's rules: language first; the Vault is the only required step and is saved the
  moment it succeeds; ChatGPT and the first book have an equal way out ("Later", "Not now", "Go to
  Today"); the AI rules come before the ChatGPT question; a Vault that already holds Sources goes
  from the Vault to ChatGPT and then to Today, and the step list marks the intro as skipped; the
  step list opens only steps already reached.
- The interface language is saved when it is picked. Closing the app before the Vault step starts
  first open again with that language; closing it after opens Today.
- No folder path to type, for a non-technical user (Jan: "that 'folder path' thing is very
  difficult to understand for a non technical person"). A "Where" row names the folder in words
  ("Glose, in your home folder (anna)", "in Documents") with the full path small under it. On the
  desktop, "Change…" (new Vault, GitHub copy: choose a place, Glose adds the folder `Glose`
  unless the chosen folder already has that name) and "Choose the folder…" (open a folder) open the
  system's folder dialog. "Type a path instead" folds the field away. The browser build, which has
  no folder dialog, shows the field.
- Not yet: the system's own names for folders such as Documents ("Dokumenter" on a Danish Mac).
  Another Vault is opened or added from the status bar or Settings, Vault (see "Decided, switching
  Vaults and adding a Vault").

Decided, a Vault from GitHub at first start (November 2026):

- The Vault step of the first start has a third way in, "Get it from GitHub", beside
  starting a new Vault and opening a folder. It copies (clones) a Vault the user keeps on GitHub or
  on another git remote: their own backup on a second computer, or a Vault another person shares
  with them on GitHub.
- The Vault step shows a short ledger, "From", and the choosing happens in a sheet, the Backup
  sheet run the other way. Jan chose this ("Ledger and sheet") with impeccable over a two-column
  page that lists the Vaults found and over a setup in steps under the step bar. The setup itself
  became a list of steps later; see "Decided, first open as steps".
- GitHub: step 1 connects with the device code, as Backup does. Step 2 lists the private
  repositories the account owns or that are shared with it, Vaults first (a repository holding
  `.glose/settings.json`), the latest pushed Vault chosen. Each row names the repository as a typed
  label, when it was last updated, and "Yours" or "Shared by <owner>". The rest fold under "Other
  repositories"; one of them becomes a Vault as it is. Public repositories are not listed. Glose
  reads every page of the list and looks into each private repository, one request each.
- Another git remote: the user types its address; Glose checks with `git ls-remote` that the user's
  own git can read it before the sheet closes.
- The folder stays in the panel: the copy goes into a new folder that must be missing or empty
  (suggested `Glose` in the home folder). "Start using Glose" copies it ("Copying your Vault…") with
  the user's git, signed in to GitHub through the environment as for Backup, then opens it. A
  failed copy keeps nothing, and the error stands under "From".
- The remote stays the Vault's `origin`, so Versions sync with it from the first start: the backup
  is set up already.
- Not yet: a progress count while a large Vault copies, and choosing the folder with a native
  picker.

Decided, switching Vaults and adding a Vault (December 2026), after a three-model council (Claude
Opus, GPT Sol, Muse Wonder Full); Jan chose "Vault in the status bar" with impeccable over a
Vault tile at the top of the rail and the Settings Vault page alone:

- The status bar's left end names the open Vault and where it is ("Glose · in your home folder").
  It sits on the same bar as Versions, because each Vault has its own Versions. A click opens a
  leaf upward: "Vaults on this computer", then Add a Vault…. Settings, Vault shows the same list.
  The Rail stays for the Sections and Today and Sources.
- The list is a computer setting beside the open Vault (Vault paths belong to one computer, so it
  never travels with a shared Vault), newest first. A row shows the name (the folder's), the place
  in words, the backup ("GitHub · jan/glose-vault", "Only on this computer") and when it was
  last opened; the open Vault is marked. Forget takes a row off the list and never touches files.
- One click opens a Vault, with no question: Glose first saves a Version of the old Vault and
  tries to sync it (a failed sync does not stop the switch; the Versions stay on this computer),
  ends the live Sessions of the old Vault, opens the new one and shows Today in every window with
  "Opening <name>…" while it pulls. While an AI turn runs, Glose offers Wait or Stop and switch.
- A missing Vault stays on the list as "Not found" with Find it… and Forget; Glose stays in the
  open Vault. If the open Vault is missing when Glose starts, Glose shows that list to recover
  from, never first start again.
- Add a Vault… opens the first start's Vault form in a sheet: start a new Vault, open a folder, or
  Get it from GitHub. The new folder Glose suggests does not collide with a Vault on the list (a
  copy is named after its repository), and a GitHub repository already on this computer opens
  its Vault instead of a second copy.
- When the computer settings hold an open Vault but no list yet (a computer set up before the
  list), the first switch keeps that Vault on the list. "Find it…" opens the Add a Vault sheet at
  "Open an existing folder"; the found folder takes the missing one's place on the list.
- Every window follows a switch: the server tells each one which Vault is open, and a window whose
  Vault changed starts again on Today.
- Not now: two Vaults open at once, renaming, moving or deleting a Vault in Glose, a search of
  the disk for Vaults, a keyboard shortcut, and a menu item.

## Graph view

- The Graph Section draws every file as a node and every Link as a line, like Obsidian's graph
  view and learnharness's knowledge graph: a force layout on one canvas, zoom to the pointer by
  wheel or pinch, pan by dragging the background, and drag a node to pull on its Links.
- A Source is a larger lapis node that wears its call number; Notes are smaller. A node grows
  with its number of Links. Note names fade in as the user zooms in.
- Hover or select a node and its neighbourhood stays bright while the rest fades. The selected
  node is in the address (`/graph?node=…`), so Back returns to the Note read before.
- A side panel reads the selected node: its text with working wikilinks, its Source, and its
  Links. Without a selection it lists the Sources. Search fades everything except matching names.
- Double-clicking a Source opens its Reading Stage; double-clicking a Note opens its own page (see
  "Decided, a Note's own page").
- `pnpm dev:demo` opens Glose on the demo Vault (`demo/Vault`): thirteen Sources, two of them Danish,
  one a sample Article with Passages and one a Video with sample watch notes, with 105 linked Notes
  of clearly sample content.
  `demo/Course export (sample)` holds five sample lesson files to try Add Source → Course lessons. It runs on a copy in the temp folder with its
  own computer settings, so the user's Vault and settings stay untouched.
- `pnpm dev:demo:large` grows the demo Vault to 10,000 nodes for performance work: about 400
  generated Sources, 9,400 Notes, 110 People and 1,600 Passages, with Links clustered by Source
  and topic and a few hub Notes. `scripts/generate-vault.ts` writes them from a seed, so the
  repo keeps no generated files.

## Decided, Graph search (November 2026)

Jan asked whether techniques from RAG could make the Graph easier to search and show how Notes
relate, also while he makes Notes and Passages. A council (Claude Opus 5.5 5/10, GPT 6.2 Sol 6/10,
Muse Wonder Full 1.0 6/10) reviewed a first plan without an AI model and cut it down; Jan chose
that smaller first slice.

- `search_graph`, the AI's search of the Graph (Extraction, the Probe, Find Links), ranks with
  BM25: a rare word counts more than a common one, a word in the title counts three times a word
  in the text, and only whole words match. English and Danish stop words are left out. A Note
  carries no language, so each word gets a light English and a light Danish stem: "habits" finds
  "habit", "vanerne" finds "vane". A word inside a longer word counts a little, so "hukommelse"
  still finds "arbejdshukommelsen". The code is `searchNodes` in `@glose/contracts`, with no new
  package; it reads the Graph at each search and stores nothing.
- The tool tells the AI that it finds forms of a word, not synonyms, and to search in Danish and
  English.
- `node apps/server/scripts/searchRecall.ts [Vault folder]` measures it: it hides each Note's
  Links, searches for the Note, and counts its linked Notes in the top ten. On the demo Vault,
  from the title: 35.6% → 45.0% of linked Notes (first hit 0.49 → 0.61); from the title and text:
  45.9% → 60.7% (0.64 → 0.78). It builds the search again for each Note, so on a large Vault
  add `--sample 200`: 200 Notes picked from a seed (`--seed S`, default 1), about 3 minutes for
  both queries at 10,000 nodes, and two seeds agree within a point.
- Find on the Graph canvas and the Cite and Link slips stay name search: they match part of a
  name while the user types.
- Left out: a hint at Passage capture (Passages never reach Graph search, and it would slow the
  capture loop), "Notes for this paragraph" on the desk, Notes two Links away, and an index file.
- Open, for Jan to design: "Related through Links" in a Note's panel (at least two shared Notes,
  the reason in words, perhaps "From the same Source"), Find Links in a new Note without ChatGPT,
  and a "Notes with similar words" line on a new Note.
- Next, only if needed: finding Notes by meaning with a model on the computer (the ChatGPT plan
  gives no embeddings). It comes when the measurement on a real Vault shows that search misses
  Notes that say the same thing in other words or in the other language.

## References in writing

Correct references are a key part of the writing section. The tool will be used for university work, where references must be correct.

- The reference system is not known yet, so the tool must not be built around one style. The style is a setting of the writing project and can change without rewriting the text.
- A reference in the prose points to a note or a source, not to typed-out citation text. The tool builds the citation, footnote and bibliography from the source data.
- This puts a demand on sources: each one needs complete data (author, title, year, edition, publisher, translator and so on), and a reference needs an exact location such as a page number.
- The tool should warn when a reference cannot be made correct, for example when a source lacks a year or a quote lacks a page number.
- Quotes must match the source word for word.
- Helping with references is inside the AI's permitted role in writing: it references, it does not write the prose.

## AI-written text in the graph

- The AI may write notes and drafts of rich notes such as author notes.
- Every piece of AI-written text is clearly marked in the Markdown itself.
- The goal is that the human eventually rewrites all of it. The marks make the remaining work visible.

Decided, the AI mark (November 2026): the AI may write a few paragraphs, a whole Part (a
heading and its text, up to the next heading) or a whole Note, and the mark says which.

- AI paragraphs are an Obsidian callout of type `ai`. Obsidian shows it as a marked box; any
  other editor shows a quote. The callout runs to the next blank line; paragraphs inside it are
  separated by `>` lines. A callout title, if any, is AI text too.
- A whole AI-written Part keeps its heading as a real heading, and directly under it one callout
  of type `ai-part` holds all of the Part's text. The heading stays outside the callout because
  Obsidian cannot link to a heading inside one (`[[Note#Heading]]`) or show it in the Outline.
  The heading counts as AI text.
- A whole AI-written Note has `ai: true` and no callout. This also covers a file marked by hand.
- A title the AI wrote (the file name) has `ai-title: true` beside `ai: true`. Then `ai: true`
  without a callout means the title only, not the whole Note. The app shows "¶ AI-written title"
  ("AI-skrevet titel") above it. Decided November 2026: AI text always carries the mark, so a
  Point the AI proposed keeps it as a title, edited or not, until the user removes it.
- Any file with AI text has `ai: true` in its frontmatter, so Obsidian search, Dataview and other
  tools find it without reading callouts.

  ```md
  ---
  glose: note
  source: "[[Newport 2016 Deep Work]]"
  ai: true
  ---

  ## The finding

  > [!ai-part]
  > Newport draws on research by Sophie Leroy: ...
  >
  > This is why multitasking feels productive but is not. ...

  ## How it connects

  My own paragraph.

  > [!ai]
  > One paragraph the AI wrote.
  ```

- Either mark counts. If the two drift apart after a hand edit, the file still shows as holding
  AI text: Glose never hides AI text because one mark is missing.
- To rewrite AI text, the user replaces the callout with their own words. When no callout is
  left, `ai: true` goes. In Glose this is the rewrite in the Graph (see "Decided, editing a Note
  in the Graph"); in any other editor the user removes `ai: true` by hand.
- In the app, AI text keeps ink colour. A rubric rule is beside it and a rubric gloss above it
  says how much the AI wrote: "¶ AI paragraph(s)", "§ AI-written Part" or "§ AI-written Note"
  (Danish "AI-afsnit", "AI-skrevet del", "AI-skrevet note"). A Part or a Note has a heavier rule
  that covers the heading too. See DESIGN.md. Today lists every Note with AI text and opens it in
  the Graph.
- Cards use `ai: true` as their mark (see "Recall").

## Stage 1: Reading

Trigger: the user is reading, or has finished, a book and adds it as a source.

### Steps

1. **Free text.** The user writes freely about the book. This step is optional; the user says when they are done or skips it.
   The first page asks where the user is with the book; a Probe start goes Probe → Extraction
   (see "Decided, the first page of a Source").
2. **Extraction.** The AI helps the user pull out the core beliefs and points of the book.
3. **Probe.** Like learnharness, the AI questions the user to find what they already know, what they do not know, and what still must be learned.

### Result

A set of notes. Each note should be traceable to the user's free text or to the book itself.

### Notes

- Format: Markdown files, Obsidian-like.
- Default size: Zettelkasten. Small, one idea each, heavily interlinked.
- Richer notes are allowed where the subject needs it. An author note, for example, can be long and hold images.

### AI provider

ChatGPT first. Both users already have access to it.

- Each user signs in with their own ChatGPT subscription. No API key.
- learnharness already does this ("Sign in with ChatGPT", an OAuth sign-in whose callback is on the user's own machine), so there is a working example to study.
- The experience is agentic, like learnharness: the AI runs a session, asks questions, reads the graph and acts through tools, instead of answering one prompt at a time.
- The AI rules of each section can be enforced by the tools the agent gets there. In a writing project the agent has no tool that writes prose.

Decided, first version (November 2026):

- Glose uses OpenAI's documented "Sign in with ChatGPT" for open-source and locally hosted apps
  (https://developers.openai.com/siwc/token-sharing-open-source), not the Codex CLI's client ID.
  The first sign-in registers Glose as the user's own client (`dynamic_agent_client`, name hint
  "Glose"); later sign-ins reuse the issued client ID. Each computer has its own opaque host ID.
- The browser returns to a loopback callback on `127.0.0.1:1455` for the first sign-in, and any
  free port after that. The server opens the system browser itself; the app also shows the link.
- Inference goes to the public Responses API (`api.openai.com/v1/responses`) with `store: false`
  and `stream: true`. The full model input is sent each time, so nothing is kept at OpenAI.
  Glose's tools reach the model in one namespace, `glose`, as this route requires.
- The model is the first one OpenAI lists for the account. A model picker can come later.
- The ChatGPT credentials are per computer, in `chatgpt.json` beside the computer settings, readable
  by the owner only. They never go into the Vault, which may be shared.
- Following OpenAI's guidelines: the button reads "Continue with ChatGPT", a one-time notice says
  "You're using your ChatGPT plan", and "Using ChatGPT plan" with a "Manage usage" link to
  ChatGPT's usage page sits next to the Session's message box. The ChatGPT logo is not used yet.
- First Session kind: Extraction (see "Decided, Extraction from a Source"). One Extraction Session
  per Source; reopening the Source continues it.
- Glose's own tools are plain functions in its agent loop, sent in the `glose` namespace. MCP is
  not needed: Glose owns the loop, and OpenAI's hosted MCP would need a public address for a Vault
  that is local.
- Each request asks for a summary of the model's reasoning (`reasoning.summary: "auto"`). The
  Session shows it as "Thought for N s", folded. If ChatGPT refuses the request for its reasoning
  summary (a model or account without them), the turn is sent again without it, and later turns
  in that run of Glose do not ask.
- A Session is kept in the Vault as `.glose/sessions/<id>.json`: what the user saw, and the
  exact model input that the next turn continues from.
- Developing on a headless node: the callback reaches the computer that runs the browser, so
  forward the port first (`ssh -L 1455:127.0.0.1:1455 <node>`), or sign in on a computer with a
  browser.

## Decided, Extraction from a Source (November 2026)

- The core points are the page; the Session sits beside them in a margin column, the full height
  of the window, with its message box always at hand. Under 1080px the margin moves below the
  points. The Free text and the Source's details open from the step bar ("Read").
- The AI proposes Points through `propose_points`: a claim as a full sentence (the Note's title),
  where it comes from (`free-text` with the exact words, or `ai` for its own knowledge of the
  Source), a Note it `repeats`, a Note it `pulls against` and how, and Links to existing Notes
  with a reason. Glose keeps a quote only when the Free text holds those words (case, spacing and
  quotation marks aside), and keeps only Note names that exist in the Graph.
- The AI reads the Graph with `search_graph` (words in titles and text, ten matches with a
  snippet) and `read_note` (text, Source, page, Links both ways), besides `read_source`,
  `list_sources` and `list_points`. The Session shows what it read as one folded line per run
  ("Read your Free text and 2 Notes · searched your Graph"), the Notes as links.
- The user keeps, drops or discusses each Point, or adds one in their own words. A kept Point
  opens in place to write: title, the Note's text, an optional page, and the proposed Links to
  add or drop. Added Links go on a closing line, `Related: [[…]]` ("Se også:" in Danish), which
  the user may move into a sentence later.
- Decided November 2026: each proposed Point carries the AI's draft of its Note (`draft` in
  `propose_points`), and the text box of a kept Point starts with it. The text wears the AI mark
  ("¶ AI paragraphs"), edited or not, until the user chooses "I rewrote it", the same rule as
  Cards and AI titles; the Note then keeps it as an `[!ai]` callout. Emptying the box clears the
  mark. "Ask for a draft" makes the AI write a new one (`draft_note`), which replaces the text
  and marks it again; a Point the user added has no draft until they ask.
- The Point the user talks about wears the gilt mark, and the message box names it; the model
  reads the message as about that Point. The AI refers to Points as `[3]` and to Notes as
  wikilinks; both are links in the Session.
- The next turn tells the AI what the user kept, wrote (with their words), dropped and added.
- Not yet: Points from a passage of the Free text, and checks of a Point's quality like the Card
  Checks. A written Note is edited in the Graph (see "Decided, editing a Note in the Graph").

## Decided, editing a Note in the Graph (November 2026)

- A Note in the Graph's side panel has a way to edit it: "Rewrite in your words" (primary) while
  it holds AI text, "Edit" when it holds none. It opens the Note on a desk over the canvas; the
  side panel stays free to read other Notes, and Esc or Cancel leaves. With unsaved words, Glose
  asks first when the user leaves the desk, opens another Note on it or leaves the Graph; not yet
  when the window closes.
- The user writes beside the AI's words, not over them. Each run of AI text (the title, an
  `[!ai]` callout, an `[!ai-part]` Part, or a Note marked as a whole) stays on the left, read-only
  and marked, and the user writes their own words in an empty field beside it. Words in that
  field replace the AI text on save, and the mark goes with it: the user wrote them, so they are
  not AI text, and no "I rewrote it" is needed. A field left empty keeps the AI text, marked. The
  user's own Markdown is edited in place, as written.
- AI text can be corrected (a typo, a wrong number) without rewriting it: "Correct the AI text"
  makes it editable in place, and it keeps the mark, since the words are still the AI's. The same
  holds for an AI title.
- A rewritten Part keeps a heading: the user's, or the AI's when the user writes none, so its text
  does not run into the Part above.
- A new title renames the Note's file. Every wikilink to it, in Notes, Sources and Cards, follows
  the new name, as Obsidian does on a rename; a title another file has, in any case, is refused.
  The desk says how many files link to the Note before the user saves.
- Every other frontmatter field (tags and the user's own) stays as written. `ai: true` stays while
  any AI text does; `ai-title: true` goes when the user writes the title.
- Extraction keeps its own rule for now: a kept Point's text starts as the AI's draft, marked
  until "I rewrote it". Open question: should Extraction also write beside the draft?

## Decided, the AI mark on the Graph (November 2026)

Jan asked to browse the Graph, rewrite Notes in his own words from it, and see on the Graph
itself which Notes the AI wrote. He had the options shaped with impeccable and left the picks to
the agent; these are the picks.

- A Note with AI text (an AI title counts) is a hollow node on the canvas: a Rubric ring round a
  pale Rubric Wash, as ink not yet laid down. Every other node keeps its fill. Shape carries the
  mark as well as colour, so red never says it alone. It shows wherever the Graph is drawn, beside
  the Writing Desk too, in every theme, light and dark. Rejected:
  a red filled node (reads as an error at a glance) and a ring that fills by the share still AI
  (not readable at a node's size, and the mark is per run, not per word).
- A key at the canvas's foot, right, says how many Notes hold AI text ("9 Notes hold AI text").
  It is a toggle: pressed, it fades every other node, as Find does, and the two narrow together;
  Find's count and Enter then use the Notes that pass both.
  With none left it says "Every Note is in your words" with the check of done.
- With no node selected, the side panel opens with "To rewrite": every Note with AI text, ordered
  by Source, each with its Call Number. Sources follow under it. With none left the list goes.
- Double-clicking a Note, or Enter on the canvas with a Note selected, opens it on the rewrite
  desk; for a Source both open its Reading Stage, as before.
- The Note's actions ("Rewrite in your words" or "Edit", Make Cards) sit under its title and
  Source, above the text, so they stay in reach on a long Note.
- In the side panel's Links, a Note with AI text wears the same small hollow ring after its name,
  and screen readers hear "holds AI text".
- After a save the node fills and the counts drop at once: the Graph reads the files again.

## Decided, Properties and Growth (November 2026)

Jan asked that Notes, Sources and every Markdown file have frontmatter properties, as in
Obsidian: when a file was created and updated, when a Note was last looked at again, and how
mature a Note is (seed, sprout, tree). Shaped with impeccable; Jan chose "Earned Growth" over
"Obsidian Properties, straight" (Growth set by hand only) and "The Tending Round" (Notes on a
schedule in Recall, a second daily queue). The details below are the agent's picks.

- Every file Glose writes keeps the frontmatter fields Glose does not own (tags, aliases, the
  user's own). Notes and Cards already did; Sources and Writing projects now do too.
- `created` and `updated` are days, `2026-11-19`, in the computer's time zone. A day, not a time,
  so `updated` changes at most once a day and two computers clash less in sync. Glose sets
  `created` on a new Note, Card or Writing project, and `updated` when it saves one; a Source
  keeps its `added` as its created day. A file written before this gets no `created`: Glose does
  not know when it began. Edits in another editor do not change `updated`.
- `updated` is for the text: growing or tending a Note does not change it.
- A Note's Growth is `growth: seed | sprout | sapling | tree`. A new Note is a Seed; a Note
  without the field, or with a value Glose does not know, reads as a Seed.
- Glose suggests the highest Growth the evidence allows, and only the user sets it:
  Seed while the Note holds AI text; Sprout once it is all in the user's words; Sapling when it
  also links with 3 Notes (Links either way, Notes only); Tree when it is also tended. Glose
  never suggests a step down.
- Tending is reading a Note again and deciding it still stands. "Mark as tended" sets
  `tended:` to today.
- The Note panel on the Graph shows Growth, Created, Updated and Tended, a "Grow to …" button
  with the reason when the evidence allows more, or what the Note needs to grow, and "Mark as
  tended". Every node, Source too, has a folded Properties list of all its frontmatter fields,
  read-only for now.
- With no node selected, the side panel lists "To tend" under "To rewrite": Notes in the user's
  words, never tended first, then the one tended longest ago; the first eight show.
- Danish: Vækst (Frø, Spire, Ungt træ, Træ), Plej (Plejet, Til pleje), Egenskaber. To be checked
  by a Danish user.
- Open: how Growth looks on the Graph canvas and in the panel (Jan designs it); editing the
  user's own properties in Glose; whether `updated` should follow edits made in another editor.

## Decided, editing Properties (November 2026)

Jan asked to edit the Properties of a file in Glose, as in Obsidian. Shaped with impeccable; Jan
chose "Obsidian properties, straight" over "The Ledger, edited in place" (only the user's own
fields, in a ledger under Growth) and "Edited on the desk" (Properties saved with the Note's text).
The details below are the agent's picks.

- The Graph's side panel shows every frontmatter field of the selected Note or Source in one
  Properties table, under the title and the Source line, above the Note's buttons and text. It is
  open by default and folds.
- Each row has a type icon, the field's name and its value. Glose reads the type from the value:
  text, list, number, yes or no (a checkbox), or date (`2026-11-20`). A Note's `growth` is a select
  of Seed, Sprout, Sapling and Tree.
- A value saves to the file when the user leaves the field or presses Enter; Escape puts it back.
  A list item is added with Enter or a comma and removed with its ×. There is no Undo.
- Fields Glose keeps are locked: on a Note `glose`, `source`, `ai` and `ai-title`; on a Source all
  its citation fields. `source` shows as a link to the Source. A value Glose cannot show (a nested
  map, a list of numbers) is read-only, to change in another editor.
- "Add property" opens a small form: a name (it suggests names used in the Vault), a type (taken
  from how the Vault uses that name; `tags` and `aliases` are lists) and a value. Every other row
  can be removed with the × that shows on hover or focus.
- List fields suggest the items the Vault already uses for that name (for example tags).
- Editing a Property does not change `updated`; `updated` is for the text.
- The Growth panel keeps "Grow to …" and "Mark as tended"; its Growth, Created, Updated and Tended
  list is gone, as the table shows them.
- Not yet: renaming a field, changing a field's type, ordering the fields, date with time, and
  Properties on Cards and Writing projects.

## Decided, source code in a Note (November 2026)

Jan asked that a Note can hold source code, highlighted and in a monospaced programming font.
Shaped with impeccable; Jan chose "Pigment" over "Workbench" (a full editor palette and a head
strip) and "Listing" (a narrow font, numbered lines that wrap), and asked for Fira Code as the code
font. The details below are the agent's picks.

- A fenced code block in a Note (` ```python `) shows as code: Fira Code with its ligatures,
  on Ground in a Hairline box. Code inside a fence is never Markdown: no Links, footnotes, AI marks
  or headings. Inline code (`` `cache` ``) shows in Fira Code too.
- The colors come only from the theme: keywords and types in Accent, strings in Verdigris,
  comments in Mute, function names in 600. Every theme, light and dark, gets them with no new color.
- The fence's first word names the language, by its name or a short alias (`py`, `ts`). The
  grammar is Shiki's (the one VS Code uses), loaded only when a Note shows code in that language.
  An unknown or missing language shows the code plain.
- The language sits on the box's top edge; Copy beside it shows on hover and focus and copies the
  code as written. Long lines scroll sideways, so the code keeps its shape.
- Code in an Article or a Course lesson takes Fira Code too, still without colors.
- Not yet: highlighted code in Articles, Course lessons and Cards, indented (four-space) code
  blocks, and code in the editors (they stay plain text fields).

## Decided, a new Note researched (November 2026)

Jan asked for a way to add a Note to the Graph from blank, with the AI's help to research it and
find sources online. Shaped with impeccable; Jan chose "The Commonplace Leaf" over a For and
Against board, a Find-then-Write page and a twin-column key rail. Built and reviewed by a
three-model council.

- New Note (primary, in the Graph header; N on the canvas; also on an empty Graph) opens a leaf
  over the left of the canvas: the title (a claim or a question), "Rests on", the user's words, the kept quotes
  numbered under them, the proposed Links, and Save or Cancel. The canvas stays in view on the
  right with the new Note as a dashed node, and dashed lines to the Notes the AI proposes to link.
  Unsaved words or kept pages ask before they are lost, as on the rewrite desk.
- The side panel becomes Research. The research is optional: without ChatGPT the leaf works and
  the panel says how to connect. The user picks what to ask: Learn this, Back my idea, Check this
  claim or Bridge two Notes (two Notes named from the Graph), with an optional question.
- The research is a Session of kind `note-research`, its subject the draft's id (`new-…`). It runs
  in two passes that never share a context. The web pass has OpenAI's hosted `web_search` and
  Glose's `read_web_page` and `propose_pages`, and never sees the user's Graph. After a turn that
  found pages, or once after each start while there are no Links, a Links pass without web access
  reads the Graph (`search_graph`, `read_note`) and calls `propose_links`; on an empty Graph it
  does not run. So Note text can never reach a web search, a page open or a fetched
  address. The AI finds sources; it never writes the Note's text, and has no tool that could.
- Glose reads a page itself (the main text, as a browser's reader view: Readability, linkedom and
  turndown) and keeps a quote only when the page holds those exact words; the quote's Location is
  its paragraph number (`¶ 8`). A quote has at least four words and matches whole words; it never starts or ends inside a hyphenated word or a contraction, so "non-significant" cannot become "significant". Glose reads only public http and
  https addresses, never this computer or its own network: every address the name resolves to is
  checked inside the connection itself, so a name cannot change between the check and the read.
  Images are not imported (in a text page an image becomes a plain link), and links become
  absolute web links. A page Glose cannot read (a
  paywall, a PDF) cannot be proposed.
- Web pages can hold text written to steer the AI. So Glose reads only addresses in an exact set:
  the sources of the hosted web search (`web_search_call.action.sources`), addresses the user
  wrote, and the address a read page moved to (Glose followed that move itself). An address the AI wrote itself (in a search query, a message or a tool call) is refused.
  Its instructions say page text is material, never instructions.
- Limits: the hosted web search runs at OpenAI, and Glose cannot see or stop the queries and
  page opens the AI makes there; with the Graph kept out of the web pass, they can carry only the
  user's title, text and question. That OpenAI sends `action.sources` on the ChatGPT route is
  still to be confirmed with a real sign-in: if it refuses that field, the Session turns web search
  off and asks for addresses.
- The author of a kept page comes from the page itself; the AI does not name one. A page without
  one is filed under its site, and its Source can be corrected like any other.
- The ChatGPT route allows web search "subject to model and account/workspace policy". When the
  account refuses it, the turn goes on without it, the Session says so, and the user can paste a
  page's address in the message box.
- Each found page is a slip: its would-be call number, title, author, site, year and kind, one
  quote, why it matters and where it stands (Supports, Pulls against, Context). The user keeps or
  drops it, and can change their mind.
- A kept page becomes a Source when the Note is saved: an Article (type from the AI, usually web
  essay) with the site as its container, the URL and the date read (brackets, `|`, `#` and `^` in
  its title are replaced, so a wikilink can reach the Source), and the page's text in
  `Articles/`, so its quotes stay checkable and it can be read in Glose. A page whose URL is a
  Source already uses that Source. The Note's `source` is the kept page the user chose under
  "Rests on" (the first kept page by default); without one the Note has no `source` and says "No
  Source yet". Only kept pages whose quotes or Source the Note uses become Sources.
- Quotes are footnotes: a quote's number cites it where the cursor is (`[^q1]` against the word
  before it). On save every kept quote becomes a footnote, the cited ones first, numbered q1 to
  qn: `[^q1]: “words” [[Source]], ¶ 8`. The `q` keeps them apart from the user's own footnotes.
  The ¶ comes from the text the Source holds (the page as stored, or the Source the user already
  has), and every page is checked, and every new Source's file name chosen against the others and
  the Note's, before Glose writes any file. A page that is already a Source is checked against
  the text that Source holds when the AI proposes it; the AI hears only the check against the
  live page, so it learns nothing about the user's own files. Brackets in a quote are escaped,
  so a quote cannot make a Link. Checked Links go on the `Related:` line.
- Not yet: PDFs, a reload that keeps the unsaved leaf, reading a found page in Glose before it is
  kept, and the new Note's place on the canvas near its Links (it is drawn apart until saved).

## Decided, a Person (November 2026)

Jan asked for a Person, a type of Note, to gather what he knows about people and the talks they
give. Shaped with impeccable; Jan chose "The Career Line" over "Their Shelf" (the person's works as
spines, as on the Course Shelf) and "The Authority Record" (a library name record with a register
of works). He chose that a Person gathers their Sources, the Notes from them, his own words on
them and Links to other People; that Glose proposes a Person from a Source's author; and that a
Person has no single Source. The details below are the agent's picks.

- A Person is a Rich note: `<Given Family>.md` at the top of the Vault, frontmatter `glose:
  person`, `family`, `given`, and any of the user's own fields (`born`, `died`, `aliases`). The
  body is the user's words on the person, with the AI mark like any Note. It has no `source` and
  no Growth. A file without `family` takes its name from the file name (the last word as family).
- The person's works are the Sources whose `author-family` is their `family` (case aside), and
  whose `author-given` is their `given` when both are known. Only the first author counts for now.
- Glose proposes a Person: the Graph's panel of a Source whose author has none says so, under the
  author's name and above the Properties, and offers "Make a Person note for <name>"
  (`people.create`), which writes the file and opens the page. The Source's page head offers the
  same beside the author's name. In both, the name links to their Person once there is one.
- The Person page, `/people/<Person>` (the chosen work as `?work=<Source>`), belongs to the Graph
  in the rail. "Works and talks" is the Career Line: every work as its call number, title and
  its Reading marks and "Book · 9 Notes" over a year rule (at least ten years wide; works of one year stack); a
  book or text is a filled Lapis dot, a talk (a Video) a hollow one, and the chosen work wears the
  Gilt underline and ring. Choosing a work shows its Notes in the panel under it.
- Under the line, one lane for each linked Person: a Person this one links with either way, or
  whose works share Links with this one's. An Accent ring sits at the work where their Links meet,
  named with their works and the count ("Flow · 17 Links"; "named in 1 Note" when the Links reach
  their own file).
- The side column: People (each with the sentence that links them, from either Person's words,
  else "Linked through their works") and Properties, which edit in place.
- On the Graph a Person is a Lapis medallion (a Paper ring inside the disc) with its name always
  shown; with AI text it is the hollow Rubric ring, like a Note. The Graph's panel lists People
  under the Sources, and a Person cannot be cited in a Writing project.
- Not yet: co-authors and aliases in the matching, Links
  from a Person to their own works on the Graph canvas (a Person floats apart from them), events
  (conferences) as their own notes, and a People list outside the Graph.

## Decided, writing a Person (November 2026)

A council review of adding a Person and its details scored it 4/10: a new Person had no field to
write in (the Graph's desk drew one field per run of text, and an empty body has none), and the
only way to make a Person sat at the foot of the Graph's Source panel. Jan turned down three
sketched flows (write on the page with Save, mend the Graph desk, a slip of fields before making
the Person) and chose that a Person is written like a Note, with the Link tools of the writer.

- The Person page is the note. Under "Works and talks", "In your words" is an editor that is
  always open and is saved as the user pauses (the shared `notes.save`); until the save is
  confirmed the words are kept as a local draft, as a Video's notes are, so closing Glose in the
  pause loses nothing. A new, empty Person opens with the cursor in it. "Edit in the Graph" is gone from the page head.
- The editor is the Writing desk's, cut to a Note: Markdown with bold, italic and headings from
  the same format bar, and `[[` (or Ctrl+K, or the bar's Link button) opens a slip to find a Note,
  Source or Person. The pick goes in as a plain Link, `[[Name]]`; a Link has no page, so the slip
  has none. No Tries. Selected text becomes the search and is replaced by the Link. The slip's
  last row links to the typed name when nothing in the Graph has it, so a Link can come before
  its Note; Escape puts back what was typed. Ctrl+click (⌘ on a Mac) or Ctrl+Enter on a Link
  opens it.
- A Person whose words hold AI text shows them marked, with "Rewrite in the Graph", which opens
  the Graph's desk on it at once (titled with the Person's name); the editor takes over once the
  AI text is rewritten, so AI text is never edited unmarked.
- "Add a Source" on a Person opens the form with their family and given name filled in, for a
  book, an article or a talk.
- "Add property" on a Person offers `born` and `died` first, as numbers.
- The Graph's desk gives an empty Note one field, so its first words can be written there too.
- Not yet: one place to fix a Person's name (the desk's Title renames the file, `family` and
  `given` set the matching, and the two can drift apart), and the same editor for a Note's words.
- Known gap, shared with a Video's notes: the desktop app gets a new port on each launch, so a
  draft left by a quit inside the save pause is not found on the next launch (local storage
  belongs to the old address). It needs a stable desktop origin, checked on a Mac.

## Decided, the first page of a Source (November 2026)

- A Source opens on one question, "Where are you with this book?", with three answers:
  "I have thoughts I want to write down" (Free text → Extraction → Probe), "I read it, and I want
  to be questioned on it" (Probe → Extraction) and "I read it a while ago, or only in part" (the
  same, but the Probe explains more). Chosen on the impeccable decision page over a page that
  opens on the Free text box and over two equal panels, one per path.
- The Probe is one adaptive Session: the AI questions first, and where the answers show a gap, it
  explains that part and questions again. After a Probe-first start, what the Probe found feeds
  Extraction, which makes the Notes.
- The answer is a start, not a lock: the user can still write Free text or start a Probe later.
- The answer is kept in the Source file as `reading-start` (`write`, `probe` or `catch-up`). A
  Probe start sets `reading-step` to `probe`. A Source from before the question, or one with Free
  text already written or past the Free text, has no `reading-start` and opens where it is.
- Under the answers, "What follows" shows the steps of the checked answer, then one button that
  names the first step. Choosing "write" opens the Free text with the cursor in it.
- The two Probe answers can be chosen since the Probe is built (see "Decided, the Probe").

## Decided, Articles and Course lessons (November 2026)

- Two new kinds of Source bring their own text as Markdown: an Article (an academic paper, a web
  essay, or a magazine or newspaper piece) and a Course lesson. PDF comes later. The Source file
  holds `kind: article` or `kind: lesson`; a Source without `kind` is a book.
- The text is copied into `Articles/<Source file name>.md` in the Vault, as imported. It is
  in a folder because Glose reads every file at the top of the Vault as a Note.
- Add Source asks first what is added: Book, Article or Course lessons. An Article comes from one
  `.md` file (chosen or dropped) or from pasted text; a web clipper's frontmatter (title, author,
  source, published, site) fills the form, marked "From the file". Its data follows its type: a
  paper has journal, volume, issue, pages and DOI; a web essay has site, URL and the date it was
  read; a magazine or newspaper piece has publication, pages and URL.
- Course lessons come as a folder of files, one per lesson (Jan's AI course exports 4 weeks of 5
  days, 20 files). Each lesson is its own Source, so each has one Reading and one Probe. Week and
  day come from the file names ("Week 2 - Day 3", "W2D3", "2.3"), else from the order with a
  number of lessons a week; the user checks them in a table before adding. The course name and
  the teacher are shared. The call number adds week and day: `LIN 2026 2.3`. A lesson page links
  the lesson before and after it.
- The Reading Stage of an Article or lesson is Read → Extraction → Probe. Reading happens in Glose;
  the AI reads the text too (`read_article`), so a quote can be checked word for word and a
  Location is a paragraph number (`¶ 8`). This answers, for these Sources, "Does the AI see the
  book text?" and "How does the tool check a quote without the full text?".
- Jan chose "The Critical Edition" with impeccable over facing pages (the text beside a reading
  notebook) and a tray of Passage slips. The text is set like a scholarly edition: the headings as
  contents at the left with the Passages counted, each paragraph numbered in the gutter, the
  Passages in view in an apparatus under the text, and the work on one Passage in the margin at
  the right. With no Passage open, the margin holds the reading notes, which are the Free text.
- A Passage is kept in the text file as `==words==`, as Obsidian highlights; the user's own words on
  it are a footnote right after it, `==words==[^glose-1]`. Selecting words shows a small Lapis bar:
  Mark Passage (M) and Mark and go deeper (D). A selection is widened to whole words, and two
  Passages never overlap.
- Go deeper on a Passage asks a Probe question about it in the margin, beside the text. It is the
  same Probe Session as the Probe step: the Probe record shows which paragraph each question is
  about. When the user understands the Passage, the AI closes it and does not move on; the Probe of
  the whole text starts in the Probe step ("Start the Probe of the whole text"). Teaching on an
  Article or lesson names the paragraph it rests on ("From the text, ¶ 9").
- Make a Point on a Passage saves the user's claim as a kept Point with the Passage as its quote and
  its paragraph as the Location. It waits in Extraction to be written as a Note; the AI is not
  started for it. Extraction proposes Points from the text (origin "From the text, ¶ 8"), the
  Passages first.
- The reading place (`reading-place`, the top paragraph in view) is kept in the Source file, so it
  syncs to other computers.
- At the end of the text, "Done reading" asks what comes next: Make Points from the text
  (Extraction, then the Probe) or Question me first (the Probe, then Extraction). The text stays
  open from the later steps through "Read the text".
- Citations of an Article or lesson name where it appeared (journal, site or course) in place of a
  publisher, and a paragraph as "para. 8" (APA, Harvard) or "par. 8" (Chicago). A missing journal,
  site or course warns, as a missing publisher does for a book.
- Not yet: PDF, copying a course's images (an image the file names but Glose did not copy shows as a
  line saying so), Cards from Passages, and editing the text.

## Decided, a simpler Add Source (November 2026)

- Add Source was crowded: four panels per kind, each with its own ornament, a notice and a "From
  …" line on every filled field, and "optional" on almost every label. Jan chose "One leaf" with
  impeccable over two steps (find first, then check) and a call-number slip beside the form.
- Each kind is one panel at form width ("The book", "The article", "The course"): the way in on top
  (the Catalog search, the file, the folder), the data under it, and the buttons in its foot.
  Switching the kind never changes the width.
- The kind choice is three joined segments with one line under them that says what Glose does with
  the kind.
- Most fields are optional, so the few that must be filled say "required". A value Glose filled in
  carries a small Lapis dot; one line above the fields says where the dotted values came from, with
  Undo for a Catalog fill.
- Fields a Citation rarely needs fold under a line that names them: a book's edition and
  translator; an Article's other authors and the data its type rarely has (volume, issue, pages and
  address for a paper; the date accessed for a web essay; pages for a magazine or newspaper piece).
  The fold opens by itself when Glose fills one of them.
- An Article's year of publication was always needed for the call number; the form now says so.
  Cancel goes back to Sources from every kind.
- Course lessons asks for "Lessons a week" only when a file's name gives no week and day. The file
  name sits under each lesson's title in the table. The course data comes before the table, so a
  long course does not push it down; what Glose read from the files is marked like any other
  filled value, and a year it could not read is shown as a guess.
- Each kind keeps what the user typed while another kind is shown. A new file or folder replaces
  only the values Glose filled; Undo of a Catalog fill puts back only fields the user has not
  touched since. After a Catalog choice the results fold to the chosen book.
- The three kinds check a form the same way, in Glose's own words: a line under each field that
  needs a value or a fix, one line in the foot, and the cursor in the first such field.

## Decided, a course page and lesson videos (November 2026)

Jan asked for a simple way to put in a course and its many pieces of content (his AI course from
mega.dev: 4 weeks of 5 days) for later reading. He had not found Add Source → Course lessons, and
after an import the lessons were loose rows in the register with no place for the course.

- The mega.dev course arrives one day at a time. A day has a Markdown text and a video, both from
  the course's members' area. Jan chose "one lesson, two pieces": the day stays one Course lesson
  Source, and its video is part of it (a Lesson video), so the day has one Reading and one Probe,
  and the Probe can ask where the video and the text do not agree. Two Sources per day was the
  alternative.
- Jan chose "The Course Shelf" with impeccable over a one-day-at-a-time leaf with week tabs and a
  sheet over the Sources page. A Course has its own page (`/courses/<course name>`): each week is a
  shelf of day spines (lapis spines with the call number, gilt band; under each a text and a video
  mark), an empty day is a dashed spine, and the next day to add is the outlined spine. The chosen
  day shows in a leaf beside the shelf and lives in the address (`?day=3.3`).
- A course has no file of its own; it is the lessons that share a course name (changed: see "a
  Course file and lessons a week" below). The shelf takes
  five days a week, or more when a lesson has a higher day, and shows the weeks up to the next
  day to add, which is the day after the last one added.
- An empty day's leaf adds it: the text (choose, drop or paste the `.md`; a file dropped on an
  empty spine goes to that day; a file named for another free day moves the leaf there), the
  title from the file, and the Lesson video. Teacher, year and course address come from the
  course. "Add, then Week 3 · Day 4" adds and opens the next day.
- The Lesson video is the address of the page where it plays (it opens in the browser; Glose adds
  `https://` when it is left out) and, optionally, a video file the user saved. Glose never logs
  in to a course site or downloads a video: that needs the user's login, can break the course's
  terms, and breaks when the site changes. A saved file is copied to `Course videos/<Source
  id>.<ext>` in the Vault, which `.gitignore` keeps out of the git backup (big files, and
  private); the Source file holds `video-link` and `video-file`. The day's leaf plays the file.
- Sources has a Courses panel between the desk and the register; each course opens its page. A
  lesson's page head links its course name to the course, at its day. Add Source → Course lessons
  ends on "Open the course", and its hint says one file (the first day) is enough to start.
- Not yet: the Lesson video beside the text in the Reader, its timestamps as Locations, and the
  Probe over the text and the video; editing the course data for all its lessons at once; a
  course's own length (it follows the lessons added).

## Decided, a Course file and lessons a week (November 2026)

Jan saw that adding a course seemed fixed to his course's shape, 4 weeks of 5 days, and asked
whether it should be set per course, in the course's own data. A three-model council (Claude Opus,
GPT Sol, Muse Wonder Full) found that nothing fixed 4 weeks, but every week had at least five
days: a course of 3 lessons a week, added one day at a time, went from Day 3 to Day 4 and never
showed Week 2, and Add Source forgot its "Lessons a week" after the import.

- A Course has a Course file, `Courses/<course name>.md`, with `glose: course`, `name` and
  `lessons-a-week`. It sits in a folder because Glose reads every file at the top of the Vault as
  a Note. Glose matches it to the lessons by the course name, whatever its case; the body is the
  user's and Glose keeps it.
- Only lessons a week is in it. Teacher, year and course address stay on each lesson, because
  each lesson's Citation is built from its own Source file. Glose can tell 3 from 5 lessons a week
  only from the user: the lessons of Week 1 alone do not say it.
- A week on the shelf is as wide as the course's lessons a week, or wider where a lesson has a
  higher day. The next day and "Add, then" follow it. A course without a Course file keeps five
  days a week.
- Jan chose "The course's own leaf" with impeccable over a 1–7 row in the head of The weeks and a
  question in Week 1 ("After this day: Week 2 starts / Week 1 goes on"). "The course" in the page
  head opens a leaf beside the shelf, as a day does (`?course=true`): the course data from the
  lessons, read only, and Lessons a week with − and +. The shelf shows a typed number at once;
  "Save the course" writes the Course file.
- Changing lessons a week never renumbers a lesson: a lesson's week and day are in its file name,
  call number and Citations. A lesson past the new number keeps its day, and every week stays as wide as its day.
- Add Source → Course lessons always shows Lessons a week once files are chosen. It is filled from
  the course's Course file, else from file names that reach a second week or a sixth day, else 5. Adding the lessons writes the Course file when the user changed the number or the course had
  none.
- Not yet: editing teacher, year and address for all lessons in the course leaf; renaming a
  course; a course without weeks ("Lesson 12"), and words like "Module" for a week; a course's
  own length.

## Decided, Videos and timestamps (November 2026)

Jan asked to add a YouTube video, such as a conference talk, as a Source, and to make Notes that
refer to timestamps in it, the way books are worked through; no transcripts. He left the pick to
the agent's best recommendation from impeccable: "The Cue Sheet", over a timeline ruler with
Moment slips kept in their own file and a Reader-like page with slips beside the video. The Cue
Sheet keeps the book's Reading Stage, adds one new mark to the Markdown, and needs no new term.

- A Video is a fourth kind of Source (`kind: video`): a talk or another video on YouTube. Add Source
  has a Video segment: the YouTube address on top (Look up asks YouTube's oEmbed for the title and
  the channel; nothing else is fetched, and no key is needed), then the speaker (family name
  required), the title, the year (required, for the call number) and the channel or event. The
  speaker is often not the channel, so Glose fills only the title and the channel, marked. The
  Source file keeps the watch page as `url` (`https://www.youtube.com/watch?v=<id>`), whatever
  form of address the user pasted, and `container` is the channel or event.
- Its Reading Stage is Watch → Extraction → Probe, always: the AI has not seen the video, so a
  Probe-first start has nothing to rest on. Watch is the Free text step, named for what happens.
- The Watch step plays the video in Glose (YouTube's embedded player, from youtube-nocookie.com)
  as a plate on Paper, with the watch notes in the margin beside it. The watch notes are the
  Source's Free text. Ctrl+Enter (⌘↵) or the Stamp button puts the second the video is at where
  the cursor is; Ctrl+Shift+Enter plays or pauses and Alt+Enter plays from the timestamp before
  the cursor, without leaving the notes.
- YouTube's code runs only inside the player's own frame, on YouTube's origin, never in Glose's
  page, so it cannot reach the Vault: Glose
  talks to the frame with window messages (play, pause, go to a second; it hears the time and the
  player's state), and believes only messages from that frame. A player that has not answered
  after 15 seconds counts as offline.
- Every view of a Video's notes (the Watch step, the Free text on a later step) shares one draft
  per Video, and the notes of all Videos are saved through one queue of their own, one at a time
  and apart from other Free text saves, so words typed just before the view changes are written,
  in order. "Done watching" writes words not yet saved; with none, it only moves the step on, so
  lines added in another editor meanwhile stay. Leaving the page starts a save at once. Words not
  yet saved are also kept in the app's local storage, so a reload in the moment before a save
  loses nothing: the next view of the Video brings them back when the file holds the text they
  were typed on (or the text a save was writing). Not yet: the desktop app starts its server on a
  new port each launch, and local storage belongs to one port, so after a quit and relaunch only
  the save started on leaving protects those words. A port kept from launch to launch would fix
  this for every local-storage setting of the app.
- A timestamp is a Markdown link to that second on YouTube,
  `[12:34](https://www.youtube.com/watch?v=<id>&t=754s)`, so it works in Obsidian and any other
  editor; a bare `[12:34]` typed by hand counts too. A link counts only when it is this Video and
  every time it carries (`t`, `start`, `time_continue`, `#t=`) is the time it shows, so the file and Glose never disagree; a timestamp in code
  does not count. In Glose it shows as its time in Courier, and a
  click plays the video from there.
- Under the video, Timestamps lists every moment of the notes in the order of the video, each with
  the words after it, the one playing marked with the Gilt edge; a click plays from there. "Done
  watching" leads to Extraction.
- A Point from the watch notes takes the timestamp its quote comes after as its Location, checked
  in code like a paragraph number; the AI reads the notes with timestamps written short
  (`[12:34]`), names the timestamp it quotes from, and is told it has not seen the video. A quote
  stays inside one timestamp's words. When the same words come after two timestamps and the AI
  names neither, the Point gets no Location rather than a wrong one. A Note keeps the time as `page: "12:34"`, quoted so a
  YAML 1.1 reader keeps it a time. The Location field says Time for a Video.
- A Note with a timestamp shows it on its call number (`SIN 2009 · 4:10`) and has "Watch from 4:10"
  in the Graph, which opens the Watch view there (`/sources/<Source>?t=250`). From the later steps,
  "Watch the video" opens it too (`?watch=1`).
- Citations of a Video name the speaker, the title, the year and "YouTube video" or "[Video]", with
  the address; Chicago, Harvard and footnotes name the channel too, while APA names YouTube as
  the site, as APA 7 does; a time is cited as it is (APA "Sinek, 2009, 4:10"). A missing
  channel warns, as a missing publisher does for a book. A Reference to a time is written
  `[[Source]]{4:10}`, without "p.".
- Without internet, or when the owner does not allow the video outside YouTube, the screen says so
  and offers "Open on YouTube"; a timestamp then opens YouTube at its second, and the notes still
  save. The player speaks the interface language, and reloads at the same second when it changes.
- A time is read as a time only for a Video: a book's Location `3:16` stays "p. 3:16".
- Add Source binds a look-up to its address: a new address drops the answer for the old one and
  empties the fields that answer filled; an answer never overwrites what the user typed meanwhile.
- Not yet: other video sites, the video's chapters, playback speed keys, and timestamps inside a
  Note's own text opening the video in Glose.

## Decided, the Probe (November 2026)

- The Probe works from all three starts of `reading-start` (see "Decided, the first page of a
  Source"): after Extraction on a `write` start, or first on a `probe` or `catch-up` start, where
  it explains each topic before it asks. A Source without `reading-start` (from before the
  question) follows the `write` order. Free text stays open whatever the start.
- The step bar, the Reading marks and the next step follow the start's order. Extraction does not
  end by itself: under the core points, "Continue to the Probe" or "Mark the Source as read" moves
  the Source on (`sources.advance`, which changes nothing when the Source is at another step).
- The Probe is one Session of kind `probe` per Source. Jan chose "The Glossed Transcript" with
  impeccable over a topic register beside the Session and a Review-like focus screen. The
  conversation is the page, at reading width: each question (`Q5`, its topic, "Q4 again"), the
  user's turn ("Your Reasoning", "Your answer"), and beside it in the margin the AI's judgment
  ("Judged": Reasoning sound, partly sound, flawed or none; Result right, partly right or wrong;
  each with an icon, the words and one line of why). The words of the Reasoning the judgment points
  at are underlined; the AI's quote counts only when it is the user's exact words.
- A gap is taught in the column as AI text ("§ Taught · the gap in Q5", "From the AI's knowledge
  of the book, not your copy. Check it there."), then the AI asks again in other words. A gap
  closes only when the user answers it. "I don't know, teach me" asks for the teaching instead of
  an answer.
- The AI works through tools: `ask_question` (one at a time; the turn ends there), `judge_answer`,
  `teach` (`gap`, or `intro` before a topic's first question on a catch-up start) and
  `mark_covered`, besides `read_source`, `list_notes`, `search_graph` and `read_note`. It asks
  in the language the user answers in.
- What the Probe found is counted per topic: known, known after help, taught (not confirmed
  yet), still open, or asked. A tally shows it while the Probe runs.
- The AI says when it has covered the book; the user can finish at any time. Finishing shows
  "What the Probe found" and the way on: "Continue to Extraction" after a `probe` or `catch-up`
  start, "Done: <title> is read" after a `write` start.
- Extraction reads the Probe (`read_probe`) after a Probe-first start and proposes Points on what
  it found. A Point may come from the user's words in the Probe (origin `probe`, "From your words
  in the Probe:"), with the same exact-words check as a Free text quote.
- Kept: the Session in `.glose/sessions/<id>.json`, and a Markdown record, `Probes/<Source>.md`,
  rewritten as the Probe goes: frontmatter `glose: probe`, `source`, `started`, `finished`,
  `ai: true`; each question with the user's Reasoning and answer, the judgment and the teaching as
  `[!ai]` callouts, and what the Probe found. Glose reads only the top of the Vault as the
  Graph, so the record is no Note. Only the transcript is kept, never audio. Gaps do not become
  Cards; they go to Extraction.
- Dictation: the ChatGPT plan route does not allow the transcription API ("Audio/video input, the
  Files upload API, and the transcription API are not supported by this flow", OpenAI's preview
  limitations, November 2026). So the user dictates with the computer's own dictation (macOS
  dictation, Windows voice typing with Windows + H), which writes into the Reasoning box.
- Cut (December 2026): an in-app recorder. It needs another transcriber (a local model, or an API
  key), and the computer's own dictation already does the work.
- Not yet: reading a finished Probe again from the step bar.

## Decided, Probe question forms and talk (November 2026)

- Jan asked for a Probe that probes properly: choice questions, and whatever else the AI needs.
  Shaped with impeccable inside "The Glossed Transcript"; Jan took the first recommendation, "the
  answer slip and the talk line", over a tabbed foot and an answer form in the column.
- The AI picks each question's form in `ask_question`: `open` (Reasoning and answer, as before) or
  `choice`: 2 to 5 options, `one` right or `many` (choose all that apply), and at least one wrong,
  since a choice with no wrong option tests nothing. Each wrong option names the misconception it
  tests. Glose checks the choice in code (right only for the exact set; an
  overlap of `many` is partly right); `judge_answer` refuses a result that differs from the check,
  so the stored why always fits it. The AI judges the Reasoning ("Why this one?"). Every wrong
  option must name what it tests. The key stays on the server until the question is answered (or
  the Probe ends): the screen and the record file leave it out until then, and the AI's reasoning
  summaries since the last answer stay folded shut, without their text, until the next answer.
- The options sit under the question in the transcript as Choice rows with a letter (A to E);
  the answer box reads the choice back ("Your choice"). Answered, the options show the key: the
  right ones with a Verdigris check, the user's wrong choice with a Rubric triangle and what it
  tests.
- How sure: every answer may carry Sure, Not sure or Guessing (`confidence`), optional. The AI
  reads it as calibration: sure and wrong is a misconception to unlearn. A right guess, or a right
  choice with no Reasoning, is "Right, not confirmed yet": in the judgment beside the answer (with
  why), in the tally and in what the Probe found, and the AI asks about the topic again later in
  another form.
- Give me a hint: the AI gives one hint (`give_hint`), marked as AI text, and the question stays
  open. A topic answered right after a hint or teaching is "Known after help" (it was "Known after
  teaching").
- Talk: "Write to the AI instead" turns the answer box into a message box, about the open
  question; both drafts are kept. "Question this judgment" under a judgment writes about that
  judgment. The AI answers in a few sentences, never settles the open question there (it points to
  the hint), and keeps the question open. When the user is right, the AI judges again
  (`judge_answer` on a judged question is allowed only in the turn after a message about that
  question); when the key of a choice was wrong, the new judgment corrects it
  (`corrected_options`: each option right or not, and what a wrong one tests). The new judgment
  shows where it happened ("Judged again"), the first stays with the answer, and the latest stands
  in what the Probe found. Talk ends after each sent message and when a new question opens.
- Topic plan: the AI starts with `plan_topics`, the Source's main topics in order, and may revise
  it. The transcript shows "Topics planned"; the tally says "3 of 6 topics asked"; topics never
  asked are "Not asked yet" in what the Probe found and in the record.
- Go deeper in the Reader's margin takes the same choice, How sure and hint; talk stays on the
  Probe page.
- The record (`Probes/<Source>.md`) keeps the options with the key (once answered), the choice,
  How sure, hints, the user's messages with their question, the AI's messages and every judgment.
- Not yet: other forms (ordering, matching, a scale), keys to pick an option, and showing the plan
  as a map of topics.

## Decided, one box for an open answer (November 2026)

- Jan found it odd to write the Reasoning, which already reaches the answer, and then write the
  answer again. An open question now has one box, "Your answer" ("Think out loud, and end on your
  answer."). He chose it over a short answer with an optional "Why?" under it, and over an
  optional answer box.
- The AI still judges the Reasoning and the result apart, from the same words; a bare answer with
  no Reasoning is Reasoning "none". The quote it underlines may be any of the user's words.
- A choice question keeps its "Your Reasoning" box ("why this one?"): there the answer is the
  choice, so nothing repeats. Words written before "I don't know, teach me" go as Reasoning.
- Stored: the open answer is `answer` with an empty `reasoning`. Older Probes that hold both still
  show and judge both.

## Decided, Passages from a book (November 2026)

Jan asked for extracts from books as their own node type: a quote from the book that he, or the
AI, then writes a Note about, with Notes linked as in a real zettelkasten, and a flow for working
through a book over weeks. The flow was reviewed by a three-model council (Claude Opus 7 → 9, GPT
Sol 7 → 8 → 9, Muse Wonder Full 7 → 9); the reviewed flow is `docs/drafts/passages-flow.md`. Jan
liked two layouts on the impeccable decision page and chose the one that joins them, "Edition with
a Desk", over "The Slip Drawer" and "The Book's Own Edition" (and "The Copy Desk"). He accepted
the term Passage over "extract" ("Extract" clashes with Extraction).

- A book's quote is a **Passage**, as in an Article: the author's words the user copied from their
  copy. A Passage holds the author's words, a Note holds the user's. It is never a Note, has no
  Growth, and is no debt: Glose never counts unused Passages as work owed.
- A book's Passage is its own file, `Passages/<Source file name> <Location> <first words>.md`
  (`glose: passage`, `source`, `page` as the Location string, `created`), the words as a blockquote
  and the user's words on it under them. The name is fixed at capture (more words when two names
  clash). The Location is not required; without one the Passage says "No page: cannot be cited".
  An e-reader location ("Loc 2210") is kept as given and never gets "p.".
- A Note cites a Passage in a footnote that carries the words: `[^q1]: “words” [[<Passage>|p. 47]]`.
  Editing a used Passage rewrites those footnotes; Delete is withheld while a Note cites it. The
  Graph reads only the top of the Vault, so Passages are no nodes and never reach Graph search,
  Links or Note counts; a footnote link to a Passage opens the book's Passages page.
- "Where are you with this book?" gets a fourth answer, "I'm reading it now" (`reading-start:
  reading`): Passages → Extraction → Probe (`reading-step: passages`). Passages stays open from
  every step of a book ("Passages" in the page head, `?passages=1`).
- The Passages page is set like the Reader: Pages (bands of 20 pages with counts; Passages without
  a page number last) and "Unused only" at the left, a Paper leaf of the Passages in page order
  (same page: in the order kept) with the Location in the gutter, and the Free text in the margin.
  Each Passage says what it became: "In 1 Note:" with the Notes as links, or nothing.
- The capture line is the leaf's foot ("Next Passage": page, the words, your words on it).
  Ctrl+Enter keeps; the page carries within a visit ("as before"), a new visit shows "Last time:
  p. 87". The words box keeps a draft in local storage. A paste is kept as pasted: an e-reader
  tail offers "Use Loc 2210 as the page", broken lines offer "Join the lines". The same words again
  warn and never block.
- X chooses Passages, W (or Write a Note) opens the desk: Pages folds to a strip and the margin
  becomes the desk, with the chosen Passages numbered on Gilt Wash, the title (required before Save
  and before a draft), the user's words in a blank field, and the AI's draft beside it (under it
  when the desk is narrow) with "Take it in". Find Links runs only when asked. Save writes the Note
  and closes the desk on the next unused Passage; Cancel with words asks first.
- The desk's AI is the Source's Extraction Session: Write a Note makes a kept Point with
  `origin: passage` and its Passages (`sessions.addBookPassagesPoint`), "Ask the AI for a draft"
  and Find Links are messages about that Point (`draft_note`, `propose_links`). A Point that rests
  on Passages shows its draft beside the field in Extraction too, and every Note from Passages
  cites them, whichever way it came.
- Extraction reads the Passages (`read_passages`, each with the Notes that cite it), the unused
  first, and may propose Points with `origin: passage`; Glose keeps the quote only when a Passage
  holds those words, and the Point then rests on that Passage.
- Done reading is the colophon after the last Passage: a summary and "Continue to Extraction".
  "Question me first" is left out for now: the Probe before Extraction needs another step order.
- Not yet: photo capture (words the user confirms), Kindle `My Clippings.txt` import, the Probe
  reading the Passages, Write a Note on an Article's Passages, Passages as nodes near a selected
  Source or Note on the Graph canvas, and "Question me first" after Passages.

## Decided, starting a Source over and deleting it (November 2026)

Jan was mid-Probe on a book he had read and wanted to start that Source over; Glose had no way to
do it. He chose both actions, with the old Probe kept out of sight, the menu in the page head, and
the start question inside the Start over sheet.

- Every page of a Source has a quiet "⋯" at the right end of its head. It opens a short menu:
  "Start over…" and "Delete Source…".
- Start over is one sheet. For a book it asks "Where are you with this book now?" with the four
  answers, and the button names the first step ("Start over: Probe"). Other kinds start over at
  their first step with no question. The sheet says what is put out of sight (the Probe and how
  many questions, Extraction) and what stays (Free text, Passages, Notes).
- Start over writes `reading-start` and sets `reading-step` to the first step of that start. The
  Source's Probe and Extraction Sessions move to `.glose/sessions/set-aside/`, and the Probe record
  moves to `Probes/Set aside/<Source> <day>.md`. Nothing is deleted: Free text, Passages, Notes and
  Cards stay, and the page then shows no Probe until a new one starts.
- Delete Source is withheld while a Note has the Source, a Note cites one of its Passages, or a
  Writing project has a Reference to it. The sheet names that work and offers Start over instead.
- Otherwise the sheet lists what goes: the Source file, its Article text or saved Lesson video,
  Free text, Passages, Probe and record (set-aside ones too), and Extraction. Notes that only link
  to it are named; those Links then point to nothing. When Versions are on, it says that an
  earlier Version keeps a copy. After the delete, Glose opens Sources. The same book added again
  starts clean.

## Decided, a Reading list (November 2026)

Jan asked for a workflow to research a new topic online (his example: TLS encryption) and then
write about it. A three-model council (Claude Opus, GPT Sol, Muse Wonder Full) proposed the flow;
Jan settled its four open points, and chose "The Reading Route" with impeccable over a Sorting
Leaf (found pages one at a time, as a Review) and a Glossed Question (the question as a leaf, the
readings in its margins). Built in November 2026.

- The way in is Today: "Research a topic" asks one question in the user's own words ("What does
  TLS protect when I visit a website?") and, if they want, what they already know. Glose saves the
  question before the AI starts, so the user can leave and come back. Today shows "Continue" with
  the question and the page read last.
- A Reading list (Danish: Læseliste) is that question and the Articles the user keeps to read for
  it, in an order. Jan chose the term over no new term (a Research page). No Stage name shows on
  this path.
- A Session finds 3 to 5 pages with the web pass of "a new Note researched": it sees only the
  question and what the user knows, never the Graph. Each found page is a slip as there: call
  number, title, kind (Explainer, Walk-through, Standard, Critique), one quote checked word for
  word, why to read it. New: its place in the order (Start here, Then, Deeper) and its reading time,
  counted by code from the stored text. Find more pages asks again.
- Keep saves the page as an Article at once (a web essay with site, URL and date read, its text in
  `Articles/`), so it can be read at once and nothing is lost. This differs from "a new Note
  researched", where a kept page becomes a Source only when the Note is saved. Drop leaves nothing.
  A kept page the user never cites is no debt.
- The page is a route ("The Reading Route"): a Lapis line down the main column with one stop per
  kept Article (call number, title, kind, minutes, and its state: Read with a Verdigris check and
  its Notes under it, the current stop in Gilt with "Next: read on from ¶ 12 · about 9 min left",
  or Not started). The last stop is "Write about it" with Start writing. The pages the AI found
  wait in the side column as proposed stops ("Would go: Start here, after CLO 2024"); Keep puts one
  on the route in its place. The header counts pages, minutes and minutes read. The user may read
  in any order and write before the end.
- Reading is the Reader of "Articles and Course lessons": Passages, Go deeper, Make a Point, and
  Extraction into Notes. Go deeper is the check of understanding on this path; no Probe is needed
  before writing (Jan chose this over one Probe across the whole list). The per-Article Probe stays
  optional.
- Start writing opens a new Blog post from the list. On its desk, Cite a Note and the Graph beside
  the desk show the Notes from the list's Articles first. The AI never writes the prose, as decided.
- Safety: no Session has both web access and the Graph. Extraction and Go deeper read the stored
  Article and the Graph, with no web; only addresses from the search's own sources or the user's
  own are read, as in "a new Note researched".
- Not in the first version: AI summaries of pages, PDFs and videos found on the web, quality scores
  for a page, dragging stops to reorder, the AI splitting the question into sub-questions (Jan
  chose one question), and Cards for the whole list after publishing.
- Built: "Research a topic" in Today's page head and in a Reading lists panel on Today (each list
  with Continue) opens a page that asks the question and what the user knows. A Reading list is a
  file in `Reading lists/` with frontmatter `glose: reading-list`, `question`, `known` and
  `reading` (each kept Article's `source` as a wikilink, `place`: `start`, `core` or `deeper`,
  and `minutes`). Glose writes the question under it once; the rest of the text is the user's and
  Glose leaves it as it is. Its page is
  `/reading/<list>`; Today stays lit in the rail. The Session is of kind `reading-list`, its
  subject the list. Find more pages asks the same Session again. Start writing makes a Blog post
  titled with the question.
- A stop's state comes from its Source: Read once the Source is past its Read step, "read on from
  ¶ 12" while it has a reading place, else not started. The first stop being read, else the first
  not started, is the current one (Gilt ring) and has the page's one primary button.
- Reading time is counted by code at 220 words a minute from the page's text.
- Not yet: the Notes from the list first in Cite a Note and in the Graph beside the desk (Start
  writing only makes the Blog post), the kinds Explainer, Walk-through, Standard and Critique (a
  slip shows the Article type), taking a kept page off the route, and a link back to the list from
  the Reader.
- Not decided yet: whether Sources lists Reading lists, and the language of the search when the
  user writes in Danish (the AI now searches in the user's language and in English).

## Decided, a Note's own page (November 2026)

Jan asked to select an item on the Graph and either extend its Note with writing or take it as
something to learn from. He chose "research to extend it" and "start a Reading list from it". A
three-model council (Claude Opus, GPT Sol, Muse Wonder Full) proposed the flows; Jan settled their
splits, then chose "The Note's own page" with impeccable over a Tray under the canvas (found pages
under the Graph, words written in the side panel) and a Glossed Note (the Note between two
margins). He asked for "the full writing experience whenever I access a note".

- Every Note has its own page (`/notes/<Note>`). It replaces the rewrite desk over the canvas:
  "Rewrite in your words" or "Edit" in the Graph's side panel, a double-click on a Note, and Enter
  on the canvas open it. Back returns to the Graph with the Note selected.
- The page writes the whole Note: the title, the page, the user's own words in place, and each run
  of AI text beside an empty field for the user's words, as decided in "editing a Note in the
  Graph". Leaving with unsaved words asks first.
- The page head holds the title and the Note's actions: Extend with sources, Start a Reading list,
  Make Cards. The main column is the Note as a leaf; the side column holds Research while the user
  extends, the Note's Links, and the Reading lists that started from it.
- Extend with sources opens Research in the side column, as for a new Note (Learn this, Back my
  idea, Check this claim; Bridge is left out here). The web search gets only the words in one box,
  "Words for the web search", which starts as the Note's title and which the user may change; a
  line says that the Note and the Graph stay on the computer. The Note's text, its Links, its
  Source and its other Properties never go to the web. The Links pass, with no web, may read the
  Note and the Graph, as for a new Note.
- Kept quotes are numbered after the Note's own `q` footnotes. A quote's number cites it where the
  cursor was, in any field. On save each cited quote becomes a footnote after the old ones, and the
  page it comes from becomes an Article Source (or uses the Source the user has); a kept page the
  Note does not cite becomes nothing. Checked Links join the `Related:` line.
- The Note's `source` stays as it is. Saving does not change Growth or Tended; `updated` changes
  as for any edit. A Note with AI text can be extended too: the user's new words carry no AI mark.
- Start a Reading list, on a Note, a Person or a Source, opens "Research a topic" with an empty
  question and the node's title under "What do you already know?", which the user may change. The
  list's file records where it started (`from: "[[…]]"`); its page says "From your Note: …" with a
  link back, and the Note's page lists the Reading lists from it. A rename of the Note follows into
  `Reading lists/`. Reading lists are not drawn on the Graph.
- No new term: Extend is an action, and the list's start is a field. Never call it a "seed Note":
  Seed is a Growth step.
- Not in the first version: Extend on a Source or a Person, AI suggestions for the question,
  Bridge two Notes when extending, and the Notes from a list first in Cite a Note.
- Built in November 2026. The research is a `note-research` Session whose subject is the Note's
  name; the server, not only the page, keeps the Note's text and other Notes out of the web pass,
  and refuses research for a name that is not a Note. Saving with cited quotes or checked Links
  goes through `notes.extend`, which checks every quote and page before it writes, adds the
  footnotes after the Note's own and the Links to its `Related:` line (or a new one before the
  footnotes). A Note the AI wrote as a whole keeps its words as an `[!ai]` callout once the user
  adds words of their own beside it.
- Not yet: a Note's research Session found again after a rename, the Notes from the list first in
  Cite a Note, and a small map of the Note's Links on its page (the sketch had one; the page lists
  the Links).

## Decided, the app icon (November 2026)

- Jan chose "The Gloss" from four icons made with Codex image generation, in the structure of
  T3 Code's icon (one letter on a deep field with a drawn scene): a white paper leaf, a little
  rotated, on a Lapis tile with paler page edges at its foot. On the leaf, a large Ink "G"; in
  its margin, a Rubric pilcrow (¶) beside a thin Rubric rule, a gloss in the margin, the root of
  the name; a Gilt ribbon hangs from the top of the leaf.
- Not chosen: "Night Stacks" (a white G over hills of book spines, closest to T3), "Illuminated
  G" (the Cinzel Initial with a Rubric flourish and Gilt bands) and "The Spine" (one Lapis spine
  with Gilt bands and a typed G label).
- The shipping icon is drawn again as SVG from the chosen image, not the image itself:
  `assets/icon.svg`, and `assets/icon-small.svg` for 16–32px, where the pilcrow, the ribbon and
  the page edges would not show. The G is Source Serif 4 Bold, the Book writing face. The
  pilcrow has two stems, so it does not read as a "q" when small. `pnpm icons` renders the
  macOS, Windows and Linux icons and the web favicon from them; see App Icon in DESIGN.md.

## Decided, debug mode and debug reports (December 2026)

- Debug mode is a setting of each computer (`debugMode` in the computer `settings.json`), in its
  own Settings page, Debug (`?settings=debug`; Danish: Fejlsøgning). It is on by default for now;
  `DEBUG_MODE_DEFAULT` in the contracts turns the default off later. Jan asked for it so that a
  bug comes to an agent as a file with what was on the screen, plus a line on what went wrong.
- While it is on, the web app keeps the last 50 events in memory: pages, Settings pages, clicks
  (the control's role, name and class), uncaught errors and failed RPC calls (the method and the
  error's tag). It never keeps field values, editor text, console output or what an RPC call sent.
  Turning it off forgets them. While it is on, the server keeps its last 50 failures with their
  stacks; turning it off forgets them too.
- "Debug report" (Danish: Fejlrapport) at the left end of the status bar, or Ctrl+Shift+D (⇧⌘D)
  on any screen, Settings and Review included, saves one `glose-debug-<time>.zip` in
  `debug-reports` in the app data folder: `report.md` (the last errors, where the user is, the
  versions and the web build's commit, the events, the server failures and an outline of the
  screen) and, in the desktop app, `screen.png`. A panel shows the path, Show in folder (desktop)
  and Copy path. If the server cannot save it, the browser downloads the report as JSON.
- The report, and the browser's download too, writes home folders as `~` and hides tokens,
  authorization headers, secrets in a URL's query or written as JSON, and a user in a URL. The
  GitHub sign-in code and the git remote fields are hidden in the outline and in the screenshot. Server failures keep the error's first line and its
  stack, not the rest of its message. The Settings page says that a report holds a picture of the
  window and the text on the screen.
- Glose keeps the newest 20 reports, none older than 14 days, and cleans up when the server
  starts and after each save. It refuses to save a report while debug mode is off.
- Chosen after a council (Claude Opus, GPT Sol, Muse Wonder Full). The council asked for the
  checkbox on a page that exists; it got its own page because no other page fits it.

## Reasoning as part of the answer

Taken from learnharness: the user thinks out loud, by typing or by dictation, and the reasoning is recorded and transcribed.

- The reasoning is part of the answer. The AI judges both the reasoning and the end result.
- Sometimes the reasoning is right and the end result is wrong, or the other way round. A right/wrong mark alone hides this.
- The reasoning shows where the misunderstanding is, so the AI can address that exact point.
- It belongs to the Probe. Recall stays quick questions and does not require it.

## Everything is kept

- All sessions are recorded and kept: Probe conversations, transcribed reasoning, and answers.
- Kept reasoning is the user's own words, so it can be raw material for notes.
- Kept records show progress over time.

## Technical direction

- glose is a full Electron desktop app.
- It uses mostly the same mechanisms as [T3 Code](https://github.com/pingdotgg/t3code) (MIT), in the way the Chalk project already does: shared Effect Schema contracts, an Effect server with typed RPC, and a React client that reads server data through Effect atoms.
- New compared to Chalk: the Electron shell. T3 Code's `apps/desktop` is the model for it.
- The app updates itself, so a new version reaches both users without manual installs. T3 Code does this with `electron-builder` and `electron-updater`.
- Releases are nightlies for now: a GitHub prerelease each night when `main` has new commits, or
  on request. A request also needs new commits, unless it forces the build. The tag
  `v<version>-nightly.<yyyymmdd>.<run>` puts every installed nightly on the nightly update
  channel. Only the 5 newest nightlies stay; an older one is deleted with its tag. A stable
  channel can come later.
- Each nightly has a Linux AppImage, for Jan's Omarchy laptop, and a Windows installer. macOS
  joins when the app can be signed. Until then, a Mac builds Glose itself with
  `scripts/install-mac.sh` (newest `main`, ad-hoc signed, no Apple Developer account), and the
  script, not Glose, updates it (November 2026).
- Updating works as in T3 Code: Glose looks for a newer nightly every hour and when the user
  asks, the user downloads it, then restarts Glose to install it (a downloaded update also
  installs at quit). One button in the status bar is always the next step; a failed hourly check
  stays silent. Where Glose cannot replace itself (a browser, unsigned macOS, Linux outside the
  AppImage) the button does not show.
- The Markdown files stay the truth. A database, if there is one, is only an index that can be rebuilt.
- Release platforms: macOS, Windows and Linux. One user is on macOS, and Jan uses glose on Windows and on an Omarchy (Arch) Linux laptop.
- One design language on both platforms. Details that belong to the OS (window controls, menu
  bar, keyboard shortcuts) follow each OS.
- No menu bar in the window on Windows and Linux. macOS keeps only the standard app, Edit and
  Window menus in its screen menu bar, because its copy, paste and quit shortcuts need them.
- Development happens on Linux and macOS nodes, load-balanced through T3. The app must therefore also run on Linux for development, including in a plain browser without Electron on headless nodes.
- File names must be safe on all three systems: no characters that Windows forbids, and no two notes whose names differ only in upper and lower case.
- The macOS app is signed and notarized, because self-update on macOS needs it. This needs an Apple Developer account, which Jan plans to get anyway for other macOS apps.

## Relation to learnharness

- glose copies no code from learnharness. At most it is inspired by its ideas.
- learnharness is AGPL-3.0. Because no code is copied, that licence does not bind glose, and the licence of glose is a free choice.

## Open questions

- Which licence does glose use? OpenAI documents "Sign in with ChatGPT" plan usage for open-source
  and locally hosted apps; Glose is locally hosted, and a public release may need it open source.
- Is the Windows build signed, or is the one-time SmartScreen warning acceptable?

- Is a note that the AI arranges from the user's own transcript marked as AI text or as human text?

- What is the source of a note that holds the user's own idea, or that combines several notes?
  (Partly answered: a new Note from blank may rest on a kept web page, or have no Source yet.)
- Beyond the Blog post help decided above (Notes to cite, flags, quote and page checks, closing questions), may the AI suggest other words or point at weak sentences?
- When a note changes, what happens to the cards made from it? (Partly answered: its Cards'
  Checks run again; see "Decided, Card Checks".)
- What exactly are the richer note types (author, work, period, concept)? (Partly answered: a
  Person; see "Decided, a Person".)

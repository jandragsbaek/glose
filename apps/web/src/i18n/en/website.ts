import type { CreationProblem, SiteDesign, WebsiteUnavailableReason } from "@glose/contracts";

import { clockTime } from "./format.ts";

export const websiteMessages = {
  website: {
    onGitHub: "Website on GitHub",
    folder: "Folder on this computer",
    name: "Website",
    address: "Address",
    keptOn: "Kept on",
    keptOnGitHub: (repository: string) => `GitHub · ${repository}`,
    hint: "Glose sends a Blog post to this website when you publish. The website's design is kept on GitHub, not in Glose.",
    notChosenHint:
      "Publish to a website that is set up for Glose on GitHub, or write Blog posts into a site folder on this computer.",
    create: "Create a website…",
    useExisting: "Use a website I have",
    createTitle: "Create your website",
    createIntro:
      "Glose makes a website for your Blog posts on GitHub, with a ready design. Sign in to GitHub first. Glose can then reach all of your repositories, and writes only into the new website.",
    nameLabel: "Name of your website",
    addressWillBe: (address: string) => `Address: ${address}. You can use your own address later.`,
    designLabel: "Design",
    designs: {
      anbefaling: {
        name: "Anbefalingen",
        text: "A white page, with your verdict on a small card beside the title.",
      },
      klaedebind: {
        name: "Klædebind",
        text: "Book cloth at the top with your website's name in gilt, and a centred page.",
      },
      koptisk: {
        name: "Koptisk bind",
        text: "A page sewn into a book, with the stitch down its left edge.",
      },
    } satisfies Record<SiteDesign, { readonly name: string; readonly text: string }>,
    publicNote:
      "The text of your website is public on GitHub, as on the website itself. Your Vault stays private.",
    createButton: "Create website",
    creating: "Creating…",
    creatingAt: (url: string) => `Your website: ${url.replace(/^https:\/\//u, "")}`,
    closeKeepGoing: "Close, and keep going",
    createSteps: {
      copying: "Copying the design",
      "turning-on": "Turning on your website",
      building: "Building the first page",
      online: "Online",
    },
    created: (name: string) => `${name} is online. Glose sends your Blog posts there.`,
    openWebsite: "Open your website",
    done: "Done",
    tryAgain: "Try again",
    notCreated: {
      "name-taken":
        "You already have a repository with this name on GitHub. Try again with another name.",
      "no-template":
        "Glose could not find the website design on GitHub. Ask the person who set up Glose.",
      "not-connected": "Glose is no longer signed in to GitHub. Connect GitHub again.",
      "no-access": "Your GitHub account cannot create this website.",
      offline: "Glose could not reach GitHub. Try again when you are online.",
      "build-failed":
        "Your website was made, but its first page could not be built. Ask the person who helps you, with Copy details.",
      "timed-out":
        "Your website was made, but Glose stopped waiting for it. Ask the person who helps you, with Copy details.",
      failed:
        "Glose could not create your website. Ask the person who helps you, with Copy details.",
    } satisfies Record<CreationProblem, string>,
    ownTitle: "Your own address",
    ownHint:
      "Use an address of your own, such as bogreolen.dk, in place of the GitHub address. The person who bought the domain must also add it there.",
    ownLabel: "Your own address",
    ownPlaceholder: "bogreolen.dk",
    ownInvalid: "Type a domain, such as bogreolen.dk.",
    ownUse: "Use this address",
    ownWaiting: (domain: string) => `${domain} · waiting for the address`,
    ownWaitingHint: (address: string) =>
      `Your Blog posts go to ${address} until the new address works. It can take up to a day.`,
    ownCopy: "Copy details for the person who set up the domain",
    ownSecure: (domain: string) => `Your website is at ${domain}`,
    ownRemove: "Remove",
    ownFailed: "Glose could not read your website's address on GitHub.",
    change: "Change website…",
    useFolder: "Write to a folder on this computer instead",
    useGitHub: "Use a website on GitHub instead",
    sheetTitle: "Connect your website",
    intro:
      "Glose publishes to a website you keep on GitHub. Sign in to GitHub first. Glose can then reach all of your repositories, and writes only into the website's posts folder.",
    codeIntro: "Type this code on GitHub. Glose continues by itself.",
    choose:
      "Choose the website Glose sends your Blog posts to. A website is listed when it has been set up for Glose.",
    ready: "Ready for Glose",
    none: "None of your repositories on GitHub is set up for Glose yet. The person who set up your website adds a glose-site.json file to it.",
    listFailed: "Glose could not read your repositories on GitHub.",
    use: (name: string) => `Use ${name}`,
    chooseFailed: {
      "not-chosen": "Choose a website first.",
      "not-connected": "Glose is no longer signed in to GitHub. Connect GitHub again.",
      "no-access": "Your GitHub account cannot publish to this website.",
      "not-set-up": "This website is not set up for Glose.",
      offline: "Glose could not reach GitHub. Try again when you are online.",
      failed: "Glose could not connect this website. Try again.",
    } satisfies Record<WebsiteUnavailableReason, string>,
    publishTo: (name: string) => `Publish to ${name}`,
    sending: "Sending…",
    sent: "Sent",
    notSent: {
      "not-chosen": "Not sent. Choose your website in Settings.",
      "not-connected": "Not sent. Glose is no longer signed in to GitHub.",
      "no-access":
        "Not sent. Glose cannot publish to your website. Ask the person who set up your website.",
      "not-set-up":
        "Not sent. Your website is not set up for Glose any more. Ask the person who set up your website.",
      offline: "Not sent. Glose could not reach GitHub. Try again when you are online.",
      failed: "Not sent. Something went wrong on GitHub. Try again.",
    } satisfies Record<WebsiteUnavailableReason, string>,
    openSettings: "Open Settings",
    building: (site: string) => `${site} · being built…`,
    online: (site: string, at: Date) => `${site} · online ${clockTime.format(at)}`,
    notBuilt: (site: string) => `${site} · not built`,
    panelTitle: "Your website",
    post: "Blog post",
    now: "Now",
    stepSent: "Sent",
    stepBuilding: "Being built",
    stepOnline: "On your website",
    aboutAMinute: "about a minute",
    keepWriting: "You can keep writing. Glose tells you when it is on your website.",
    onlineSince: (at: Date) => `On your website since ${clockTime.format(at)}`,
    openOnWebsite: "Open on website",
    buildFailed: "Sent, but your website could not be built.",
    timedOut: "Sent, but Glose stopped waiting for your website.",
    stillSafe: "The last version is still online, and your text is safe here.",
    publishAgain: "Publish it again from Preview when you are ready.",
    copyDetails: "Copy details",
    copied: "Copied",
    statusTitle: "Your website: the latest Blog post you published",
  },
};

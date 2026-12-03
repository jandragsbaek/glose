import type { WebsiteUnavailableReason } from "@glose/contracts";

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
    connect: "Connect a website on GitHub",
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

import { coreMessages } from "./en/core.ts";
import { sourceMessages } from "./en/sources.ts";
import { readingMessages } from "./en/reading.ts";
import { graphMessages } from "./en/graph.ts";
import { writingMessages } from "./en/writing.ts";
import { triesMessages } from "./en/tries.ts";
import { webLinkMessages } from "./en/webLink.ts";
import { recallMessages } from "./en/recall.ts";
import { settingsMessages } from "./en/settings.ts";
import { articleMessages } from "./en/article.ts";
import { videoMessages } from "./en/video.ts";
import { courseMessages } from "./en/course.ts";
import { peopleMessages } from "./en/people.ts";
import { passageMessages } from "./en/passages.ts";
import { readingListMessages } from "./en/readingList.ts";
import { vaultMessages } from "./en/vaults.ts";
import { websiteMessages } from "./en/website.ts";
import { debugMessages } from "./en/debug.ts";

export const en = {
  ...coreMessages,
  ...sourceMessages,
  ...readingMessages,
  ...graphMessages,
  ...writingMessages,
  ...triesMessages,
  ...webLinkMessages,
  ...recallMessages,
  ...settingsMessages,
  ...articleMessages,
  ...videoMessages,
  ...courseMessages,
  ...peopleMessages,
  ...passageMessages,
  ...readingListMessages,
  ...vaultMessages,
  ...websiteMessages,
  ...debugMessages,
};

export type Messages = typeof en;

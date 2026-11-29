import { RPC_METHODS } from "@glose/contracts";

import { GloseClient } from "../rpc/client.ts";

export const COURSE_KEYS = { courses: ["courses"] } as const;

export const courseFilesAtom = GloseClient.query(RPC_METHODS.coursesList, undefined, {
  reactivityKeys: COURSE_KEYS.courses,
});

export const saveCourseAtom = GloseClient.mutation(RPC_METHODS.coursesSave);

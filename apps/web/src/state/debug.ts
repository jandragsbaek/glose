import { RPC_METHODS } from "@glose/contracts";

import { GloseClient } from "../rpc/client.ts";

export const setDebugModeAtom = GloseClient.mutation(RPC_METHODS.settingsSetDebugMode);
export const saveDebugReportAtom = GloseClient.mutation(RPC_METHODS.debugSaveReport);

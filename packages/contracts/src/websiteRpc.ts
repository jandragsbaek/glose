import * as Rpc from "effect/rpc/Rpc";
import * as RpcGroup from "effect/rpc/RpcGroup";
import * as Schema from "effect/Schema";

import { SettingsView, StorageError } from "./settings.ts";
import {
  ChooseWebsite,
  CreateWebsite,
  OwnAddress,
  OwnAddressOf,
  SetOwnAddress,
  WebsiteCreation,
  WebsiteOnGitHub,
  WebsiteStatus,
  WebsiteUnavailable,
} from "./website.ts";

export const WEBSITE_METHODS = {
  websiteWatch: "website.watch",
  websiteSites: "website.sites",
  websiteChoose: "website.choose",
  websiteCreate: "website.create",
  websiteCreation: "website.creation",
  websiteAddress: "website.address",
  websiteSetAddress: "website.setAddress",
  websiteRemoveAddress: "website.removeAddress",
} as const;

export const WebsiteRpcGroup = RpcGroup.make(
  Rpc.make(WEBSITE_METHODS.websiteWatch, { success: WebsiteStatus, stream: true }),
  Rpc.make(WEBSITE_METHODS.websiteSites, {
    success: Schema.Array(WebsiteOnGitHub),
    error: WebsiteUnavailable,
  }),
  Rpc.make(WEBSITE_METHODS.websiteChoose, {
    payload: ChooseWebsite,
    success: SettingsView,
    error: Schema.Union([WebsiteUnavailable, StorageError]),
  }),
  Rpc.make(WEBSITE_METHODS.websiteCreate, { payload: CreateWebsite }),
  Rpc.make(WEBSITE_METHODS.websiteCreation, { success: WebsiteCreation }),
  Rpc.make(WEBSITE_METHODS.websiteAddress, {
    payload: OwnAddressOf,
    success: OwnAddress,
    error: WebsiteUnavailable,
  }),
  Rpc.make(WEBSITE_METHODS.websiteSetAddress, {
    payload: SetOwnAddress,
    success: OwnAddress,
    error: WebsiteUnavailable,
  }),
  Rpc.make(WEBSITE_METHODS.websiteRemoveAddress, {
    payload: OwnAddressOf,
    success: OwnAddress,
    error: WebsiteUnavailable,
  }),
);

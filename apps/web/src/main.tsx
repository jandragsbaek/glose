import { RegistryProvider } from "@effect/atom-react";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { installRecorder, recordLocation } from "./debug/recorder.ts";
import { router } from "./router.ts";
import "./theme/appearance.ts";

installRecorder();
recordLocation(router.state.location);
router.subscribe("onResolved", ({ toLocation }) => recordLocation(toLocation));

const root = document.getElementById("root");
if (root === null) throw new Error("Missing #root element.");

createRoot(root).render(
  <StrictMode>
    <RegistryProvider>
      <RouterProvider router={router} />
    </RegistryProvider>
  </StrictMode>,
);

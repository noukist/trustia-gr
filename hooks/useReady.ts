// =============================================================
// hooks/useReady.ts
// =============================================================
// False while the page is only HTML, true once its code runs. For a form
// that starts with saved values: <fieldset disabled={!ready}> stops people
// from typing something that React would write over a moment later.
// =============================================================
"use client";

import { useSyncExternalStore } from "react";

const never = () => () => {};

export const useReady = () => useSyncExternalStore(never, () => true, () => false);

/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_DEMO_CONTROLS?: string;
  /** Approved Arth business support line in E.164 (e.g. set by Arth at build time). Unset = calling shows "not set up". */
  readonly VITE_ARTH_SUPPORT_PHONE?: string;
  /** Optional, shown under the number, e.g. "Mon to Sat, 9 AM to 7 PM". */
  readonly VITE_ARTH_SUPPORT_HOURS?: string;
}

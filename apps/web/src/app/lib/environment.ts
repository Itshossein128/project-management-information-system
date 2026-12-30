// The develop hostname was previously a production alias. Never reuse that
// origin's production session or queued offline operations after cutover.
export const isDevelop = import.meta.env?.VITE_VELORA_ENV === "develop";
export const storagePrefix = isDevelop ? "develop_" : "";

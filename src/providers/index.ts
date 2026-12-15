import { Branding } from "../branding";
import { CbnProvider, getProvider, setProviderSecret } from "@churchapps/content-providers";
import { getActiveSite, type SiteEntry } from "../sites";

setProviderSecret("gocurriculum", process.env.EXPO_PUBLIC_GOCURRICULUM_CLIENT_SECRET || "");

/**
 * A2: the one place that points the CBN provider at a Superbook site.
 * Runs when this module is first imported, before any screen or helper
 * makes a request, and can be called again if the site changes later.
 */
export function configureProvidersForSite(site: SiteEntry): void {
  const cbn = getProvider("cbn");
  if (!(cbn instanceof CbnProvider)) {
    console.warn("[providers] cbn provider missing; site addresses not applied");
    return;
  }
  cbn.configure({ apiBase: site.apiBase, oauthBase: site.oauthBase, clientId: site.clientId });
}

configureProvidersForSite(getActiveSite());

export {
  getProvider,
  getAllProviders,
  registerProvider,
  getProviderConfig,
  getAvailableProviders,
  type IProvider,
  type Instructions,
  type InstructionItem,
  type ContentFile,
  type ContentFolder,
  type ContentItem
} from "@churchapps/content-providers";

/** Provider IDs shown in the FreePlay app. Sourced from branding.json so forks can lock to one. */
export const FREEPLAY_PROVIDER_IDS: string[] = Branding.providerIds;

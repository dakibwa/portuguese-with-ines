"use client";

import { PolicyInformationBody } from "@/components/PolicyInformationBody";
import { useLiveSiteConfig } from "@/lib/live-config";

export function TermsPrivacyInformation({ hydrate = true }: { hydrate?: boolean } = {}) {
  const live = useLiveSiteConfig(hydrate);
  return <PolicyInformationBody values={live} />;
}

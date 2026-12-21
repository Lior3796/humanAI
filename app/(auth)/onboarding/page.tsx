import type { Metadata } from "next";
import { OnboardingWizard } from "@/components/onboarding/onboarding-wizard";

export const metadata: Metadata = { title: "יצירת Workspace · HumanAI" };

/** Screen 02 (design/screens/02-onboarding.html): create a workspace, invite the team. */
export default function OnboardingPage() {
  return <OnboardingWizard />;
}

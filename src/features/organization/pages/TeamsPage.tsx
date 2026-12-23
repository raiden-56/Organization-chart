import { Page } from "../components/bits";
import { TeamList } from "../components/TeamList";
import { useOrg } from "../hooks/useOrganization";

export default function TeamsPage() {
  const { view } = useOrg();
  return <Page fill title="Teams" intro="Every team and who runs it. Managers with several teams are listed first."><TeamList editable={view === "plan"} /></Page>;
}

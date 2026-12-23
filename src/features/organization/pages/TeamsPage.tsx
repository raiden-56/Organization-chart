import { Page } from "../components/bits";
import { TeamList } from "../components/TeamList";

export function TeamsPage() {
  return <Page title="Teams" intro="Every team and who runs it. Managers with several teams are listed first."><TeamList /></Page>;
}

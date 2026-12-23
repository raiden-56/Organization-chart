import { Page } from "../components/bits";
import { plural } from "../utils/text";
import { PeopleTable } from "../components/PeopleTable";
import { useOrg } from "../hooks/useOrganization";

export function PeoplePage() {
  const { data } = useOrg();
  return (
    <Page title="People" intro={`${plural(Object.keys(data.people).length, "person", "people")}. Choose a name for contact details, teams and reporting line.`}>
      <PeopleTable />
    </Page>
  );
}

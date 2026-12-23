import { useLocation, useNavigate } from "react-router-dom";
import { Page } from "../components/bits";
import { plural } from "../utils/text";
import { PeopleTable } from "../components/PeopleTable";
import { useOrg } from "../hooks/useOrganization";

export default function PeoplePage() {
  const { data, view } = useOrg();
  const navigate = useNavigate();
  const only = (useLocation().state as { ids?: string[]; from?: string } | null)?.ids;
  return (
    <Page fill title="People" intro={`${plural(Object.keys(data.people).length, "person", "people")}. Choose a name for contact details, teams and reporting line.`}>
      <PeopleTable editable={view === "plan"} onlyIds={only} onlyFrom="Insights" onClearOnly={() => navigate("/people", { replace: true, state: null })} />
    </Page>
  );
}

import { useOutletContext } from "react-router-dom";
import { OrganizationChart } from "../components/OrganizationChart";

export function OrganizationPage() {
  const { dialogOpen } = useOutletContext<{ dialogOpen: boolean }>();
  return <OrganizationChart dialogOpen={dialogOpen} />;
}

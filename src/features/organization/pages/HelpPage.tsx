import { Box, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from "@mui/material";
import { Check } from "@mui/icons-material";
import { Page } from "../components/bits";
import { useOrg } from "../hooks/useOrganization";

const CAN: [string, boolean, boolean, boolean][] = [
  ["Browse the chart, people and teams", true, true, true],
  ["Search, open contact details and share a link to someone", true, true, true],
  ["Save the chart as an image or PDF", true, true, true],
  ["Edit your own phone, location, photo and introduction", true, true, true],
  ["Move people between your own teams", false, true, true],
  ["Create and edit your own teams", false, true, true],
  ["Ask to add, move or remove someone below you", false, true, true],
  ["See insights", false, true, true],
  ["Edit anyone, any team and any reporting line", false, false, true],
  ["Rearrange the chart by dragging", false, false, true],
  ["Import and export with Excel", false, false, true],
  ["Plan a reorganization privately and publish it", false, false, true],
  ["Approve requests, see history and past charts, undo", false, false, true],
];

const topics = (server: boolean): [string, string[]][] => [
  ["Find someone", ["Press / and type a name, job title, department, location or team.", "Choose a result and the chart opens down to that person.", "Find me takes you to your own place in the chart.", "To point a colleague to someone, open the person and choose Copy link in the ⋮ menu."]],
  ["Read the chart", ["The number under a card is how many direct reports it opens.", "The Levels bars open or close the whole chart at once. Each bar is one level, and pale bars are open only in places.", "In a large organization, open a person, then choose Show only their group in the ⋮ menu."]],
  ["Use the keyboard", ["Press Tab until you are on a card, then use the arrow keys: down to someone's reports, up to their manager, left and right to people beside them.", "Enter opens the details. Plus and minus open and close a card. Home goes to the top."]],
  ["Your own profile", ["Open the menu with your name at the top right and choose Edit your profile.", "Light and dark appearance are in the same menu."]],
  ["Managers with several teams", ["When a manager runs two or more teams, each team gets its own card under them. Turn this off with Group by team.", "A manager with one team has no extra card.", "A member who reports to someone else is counted on the team card and stays under their own manager in the chart."]],
  ["Second managers", ["Everyone has one manager in the chart. Extra managers are added as dotted lines when editing a person.", "Choose a person to see their dotted lines."]],
  ["Plan a reorganization", ["In Admin, open Plans and start one. You work on a private copy that only admins see.", "People you move or add are marked in the chart. Review changes lists everything that would be different.", "The live chart can keep changing in the meantime. If both changed the same thing, you choose which to keep.", "Publish makes all of it live at once, and one Undo takes it back."]],
  ["Look back", ["In Admin, open Change history and pick a day to see the chart as it was.", "Compare with today lists who joined, left or moved since."]],
  ["Update from Excel", ["In Admin, open Import and export. Download the current chart, edit it and bring it back.", "Files from other systems work too. You match their columns to ours.", "You see every addition, change and removal before anything is saved."]],
  ["When someone leaves", ["Choose Remove, then pick who takes over their reports and teams.", "If the position will be filled again, keep it as an open position and nothing else has to move.", ...(server ? ["Either way, they are signed out and can't sign in again."] : [])]],
  server
    ? ["Signing in", ["Admins create a sign-in link for each person in Admin, under Sign-in access. The link works once.", "Forgot your password? Ask an admin for a new link.", "Everyone sees changes as soon as they are made."]]
    : ["Where changes are saved", ["In this browser, on this computer. Other people don't see them.", "To pass the chart on, download it from Import and export and have the other person import the file.", "To share one chart with everyone and have people sign in, run the server that comes with the app."]],
  ["Fix a mistake", ["Choose Undo in the message after a change.", "Admins can undo any recent change in Change history, as long as nothing it touched has changed again."]],
];

export default function HelpPage() {
  const { server } = useOrg();
  return (
    <Page textOnly title="Help" intro="What you can do here and how.">
      <TableContainer component={Paper} variant="outlined" sx={{ mb: 4 }}>
        <Table size="small" sx={{ "& th": { fontWeight: 700 }, "& td, & th": { py: 1 } }}>
          <TableHead><TableRow><TableCell>What you can do</TableCell><TableCell align="center">Employee</TableCell><TableCell align="center">Manager</TableCell><TableCell align="center">Admin</TableCell></TableRow></TableHead>
          <TableBody>
            {CAN.map(([label, ...who]) => (
              <TableRow key={label}><TableCell>{label}</TableCell>{who.map((yes, i) => <TableCell key={i} align="center">{yes ? <Check fontSize="small" color="primary" titleAccess="Yes" /> : <Typography component="span" variant="body2" color="textSecondary">No</Typography>}</TableCell>)}</TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      <Box sx={{ columnCount: { md: 2 }, columnGap: 6 }}>
        {topics(server).map(([title, lines]) => (
          <Box key={title} sx={{ breakInside: "avoid", mb: 3 }}>
            <Typography component="h2" sx={{ fontWeight: 700, mb: 0.5 }}>{title}</Typography>
            <Box component="ul" sx={{ m: 0, pl: 2.5, "& li": { mb: 0.5 } }}>{lines.map((l) => <li key={l}><Typography variant="body2">{l}</Typography></li>)}</Box>
          </Box>
        ))}
      </Box>
    </Page>
  );
}

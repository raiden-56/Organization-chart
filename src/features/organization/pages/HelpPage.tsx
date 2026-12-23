import { Box, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from "@mui/material";
import { Check } from "@mui/icons-material";
import { Page } from "../components/bits";

const CAN: [string, boolean, boolean, boolean][] = [
  ["Browse the chart, people and teams", true, true, true],
  ["Search and open contact details", true, true, true],
  ["Save the chart as an image", true, true, true],
  ["Move people between your own teams", false, true, true],
  ["Create and edit your own teams", false, true, true],
  ["Ask to add, move or remove someone below you", false, true, true],
  ["Edit anyone, any team and any reporting line", false, false, true],
  ["Rearrange the chart by dragging", false, false, true],
  ["Import and export with Excel", false, false, true],
  ["Approve requests, see history and undo", false, false, true],
];

const TOPICS: [string, string[]][] = [
  ["Find someone", ["Press / and type a name, job title, department, location or team.", "Choose a result and the chart opens down to that person.", "Find me takes you to your own place in the chart."]],
  ["Read the chart", ["The number under a card is how many direct reports it opens.", "Levels opens or closes the whole chart at once.", "In a large organization, open a person, then choose Show only their group in the ⋮ menu."]],
  ["Managers with several teams", ["When a manager runs two or more teams, each team gets its own card under them. Turn this off with Group by team.", "A manager with one team has no extra card.", "A member who reports to someone else is counted on the team card and stays under their own manager in the chart."]],
  ["Second managers", ["Everyone has one manager in the chart. Extra managers are added as dotted lines when editing a person.", "Choose a person to see their dotted lines."]],
  ["Update from Excel", ["In Admin, open Import and export. Download the current chart, edit it and bring it back.", "Files from other systems work too. You match their columns to ours.", "You see every addition, change and removal before anything is saved."]],
  ["When someone leaves", ["Choose Remove, then pick who takes over their reports and teams.", "If the position will be filled again, keep it as an open position and nothing else has to move."]],
  ["Where changes are saved", ["In this browser, on this computer. Other people don't see them yet.", "To pass the chart on, download it from Import and export and have the other person import the file."]],
  ["Fix a mistake", ["Choose Undo in the message after a change.", "Admins can step back through the latest changes in Change history."]],
];

export function HelpPage() {
  return (
    <Page title="Help" intro="What you can do here and how.">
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
        {TOPICS.map(([title, lines]) => (
          <Box key={title} sx={{ breakInside: "avoid", mb: 3 }}>
            <Typography component="h2" sx={{ fontWeight: 700, mb: 0.5 }}>{title}</Typography>
            <Box component="ul" sx={{ m: 0, pl: 2.5, "& li": { mb: 0.5 } }}>{lines.map((l) => <li key={l}><Typography variant="body2">{l}</Typography></li>)}</Box>
          </Box>
        ))}
      </Box>
    </Page>
  );
}

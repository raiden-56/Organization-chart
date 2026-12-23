import { Autocomplete, Box, TextField, Typography } from "@mui/material";
import type { OrgData, Person } from "../types/org";
import { searchPeople } from "../model/view";
import { PersonAvatar } from "./bits";

const SHOWN = 40;

interface Shared {
  data: OrgData;
  label: string;
  helperText?: string;
  /** People who can't be picked. */
  hide?: (person: Person) => boolean;
  autoFocus?: boolean;
}

function base({ data, label, helperText, hide, autoFocus }: Shared) {
  return {
    options: Object.values(data.people),
    getOptionLabel: (p: Person) => p.name,
    getOptionKey: (p: Person) => p.id,
    isOptionEqualToValue: (a: Person, b: Person) => a.id === b.id,
    // Only the best matches are drawn, so this stays quick for any size of organization.
    filterOptions: (all: Person[], { inputValue }: { inputValue: string }) => {
      const found = inputValue.trim() ? searchPeople(data, inputValue) : all;
      return (hide ? found.filter((p) => !hide(p)) : found).slice(0, SHOWN);
    },
    noOptionsText: "Nobody matches",
    renderInput: (params: object) => <TextField {...params} label={label} helperText={helperText} autoFocus={autoFocus} />,
    renderOption: ({ key, ...props }: React.HTMLAttributes<HTMLLIElement> & { key: React.Key }, p: Person) => (
      <Box component="li" key={key} {...props} sx={{ gap: 1.25 }}>
        <PersonAvatar data={data} person={p} size={28} />
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="body2" noWrap>{p.name}</Typography>
          <Typography variant="caption" color="textSecondary" noWrap sx={{ display: "block" }}>
            {[p.title, p.department].filter(Boolean).join(", ")}
          </Typography>
        </Box>
      </Box>
    ),
  };
}

export function PersonPicker({ value, onChange, ...shared }: Shared & { value: string | null; onChange: (id: string | null) => void }) {
  return <Autocomplete {...base(shared)} value={value ? (shared.data.people[value] ?? null) : null} onChange={(_, p) => onChange(p?.id ?? null)} />;
}

export function PeoplePicker({ value, onChange, ...shared }: Shared & { value: string[]; onChange: (ids: string[]) => void }) {
  return (
    <Autocomplete
      {...base(shared)} multiple disableCloseOnSelect limitTags={6}
      value={value.flatMap((id) => (shared.data.people[id] ? [shared.data.people[id]] : []))}
      onChange={(_, list) => onChange(list.map((p) => p.id))}
    />
  );
}

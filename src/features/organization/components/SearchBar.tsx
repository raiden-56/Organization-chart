import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Autocomplete, Box, InputAdornment, TextField, Typography } from "@mui/material";
import { GroupsOutlined, Search } from "@mui/icons-material";
import { useOrg } from "../hooks/useOrganization";
import { revealPerson, selectPerson, selectTeam } from "../store/organizationSlice";
import { searchPeople } from "../model/view";
import type { Person, Team } from "../types/org";
import { PersonAvatar } from "./bits";
import { plural } from "../utils/text";

type Hit = { kind: "person"; person: Person } | { kind: "team"; team: Team };

export function SearchBar() {
  const { data, index, dispatch } = useOrg();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const deferred = useDeferredValue(query);

  const hits = useMemo<Hit[]>(() => {
    const q = deferred.trim().toLowerCase();
    if (!q) return [];
    const teams = Object.values(data.teams).filter((t) => t.name.toLowerCase().includes(q)).slice(0, 5);
    return [...teams.map((team) => ({ kind: "team" as const, team })), ...searchPeople(data, q, 30).map((person) => ({ kind: "person" as const, person }))];
  }, [data, deferred]);

  // "/" jumps to search from anywhere, unless the person is typing somewhere else.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key !== "/" || e.ctrlKey || e.metaKey || t.closest("input, textarea, [contenteditable], [role=dialog]")) return;
      e.preventDefault();
      input.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const pick = (hit: Hit | null) => {
    if (!hit) return;
    if (hit.kind === "team") dispatch(selectTeam(hit.team.id));
    else {
      dispatch(selectPerson(hit.person.id));
      dispatch(revealPerson(hit.person.id));
      navigate("/organization");
    }
    setQuery("");
    input.current?.blur();
  };

  return (
    <Autocomplete<Hit>
      options={hits} value={null} inputValue={query} filterOptions={(x) => x} onChange={(_, hit) => pick(hit)}
      onInputChange={(_, value, reason) => { if (reason !== "selectOption" && reason !== "blur") setQuery(value); }}
      open={query.trim().length > 0 && deferred === query} popupIcon={null} autoHighlight blurOnSelect
      noOptionsText={`Nobody and no team matches "${query.trim()}"`}
      getOptionLabel={(h) => (h.kind === "team" ? h.team.name : h.person.name)} getOptionKey={(h) => (h.kind === "team" ? `t${h.team.id}` : `p${h.person.id}`)}
      isOptionEqualToValue={() => false} sx={{ width: "100%", maxWidth: 360 }}
      renderOption={({ key, ...props }, h) => (
        <Box component="li" key={key} {...props} sx={{ gap: 1.25 }}>
          {h.kind === "team" ? <GroupsOutlined color="action" /> : <PersonAvatar data={data} person={h.person} size={30} />}
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body2" noWrap>{h.kind === "team" ? `${h.team.name} team` : h.person.name}</Typography>
            <Typography variant="caption" color="textSecondary" noWrap sx={{ display: "block" }}>
              {h.kind === "team" ? plural(index.members.get(h.team.id)?.length ?? 0, "member") : [h.person.title, h.person.department].filter(Boolean).join(", ")}
            </Typography>
          </Box>
        </Box>
      )}
      renderInput={(params) => {
        const slot = params.slotProps;
        return (
          <TextField {...params} size="small" placeholder="Search people and teams" inputRef={input}
            slotProps={{ ...slot, htmlInput: { ...slot.htmlInput, "aria-label": "Search people and teams" }, input: { ...slot.input, startAdornment: <InputAdornment position="start"><Search fontSize="small" /></InputAdornment> } }} />
        );
      }}
    />
  );
}

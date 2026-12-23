import type { ReactNode } from "react";
import { Avatar, Box, ButtonBase, Typography } from "@mui/material";
import type { OrgData, Person } from "../types/org";
import { colorOf, initials } from "../model/view";

export function PersonAvatar({ data, person, size = 36 }: { data: OrgData; person: Person; size?: number }) {
  const open = person.status === "open";
  const color = colorOf(data, person.department);
  return (
    <Avatar
      src={person.image || undefined}
      alt="" aria-hidden
      sx={{
        width: size, height: size, fontSize: size * 0.36, fontWeight: 600,
        bgcolor: open ? "transparent" : color, color: open ? "text.secondary" : "#fff",
        border: open ? "1px dashed" : 0, borderColor: "text.disabled",
      }}
    >
      {open ? "?" : initials(person.name)}
    </Avatar>
  );
}

/** A person as a clickable line, used in panels and lists. */
export function PersonRow({ data, person, onClick, note, action }: {
  data: OrgData; person: Person; onClick?: () => void; note?: ReactNode; action?: ReactNode;
}) {
  const text = (
    <>
      <PersonAvatar data={data} person={person} size={32} />
      <Box sx={{ minWidth: 0, flex: 1, textAlign: "left" }}>
        <Typography variant="body2" noWrap sx={{ fontWeight: 600 }}>{person.name}</Typography>
        <Typography variant="caption" color="textSecondary" noWrap sx={{ display: "block" }}>{note ?? (person.title || "No job title")}</Typography>
      </Box>
    </>
  );
  const sx = { display: "flex", alignItems: "center", gap: 1.25, px: 1, py: 0.75, flex: 1, minWidth: 0, borderRadius: 1 };
  return (
    <Box sx={{ display: "flex", alignItems: "center", mx: -1 }}>
      {onClick ? <ButtonBase onClick={onClick} sx={{ ...sx, "&:hover": { bgcolor: "action.hover" } }}>{text}</ButtonBase> : <Box sx={sx}>{text}</Box>}
      {action}
    </Box>
  );
}

/** Heard by screen readers, not seen. */
export const OnlyRead = ({ children }: { children: ReactNode }) => (
  <Box component="span" sx={{ position: "absolute", width: "1px", height: "1px", overflow: "hidden", clipPath: "inset(50%)", whiteSpace: "nowrap" }}>{children}</Box>
);

export function Tag({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "blue" | "amber" | "green" | "red" }) {
  const color = `chart.tag${{ neutral: "Neutral", blue: "Blue", amber: "Amber", green: "Green", red: "Red" }[tone]}`;
  return (
    <Box component="span" sx={{ bgcolor: color, color: `${color}Text`, px: 0.75, py: 0.25, borderRadius: 0.75, fontSize: 12, fontWeight: 600, lineHeight: 1.4, whiteSpace: "nowrap" }}>
      {children}
    </Box>
  );
}

/** `textOnly` pages have nothing to tab to, so the page itself must take focus to be scrolled from the keyboard. */
export function Page({ title, intro, actions, textOnly, children }: { title: string; intro?: ReactNode; actions?: ReactNode; textOnly?: boolean; children: ReactNode }) {
  return (
    <Box tabIndex={textOnly ? 0 : undefined} sx={{ height: "100%", overflow: "auto", position: "relative" }}>
      <Box sx={{ maxWidth: 1240, mx: "auto", px: { xs: 2, md: 4 }, py: 3 }}>
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2, alignItems: "flex-start", justifyContent: "space-between", mb: 3 }}>
          <Box sx={{ maxWidth: 720 }}>
            <Typography variant="h5" component="h1" sx={{ fontWeight: 700 }}>{title}</Typography>
            {intro && <Typography color="textSecondary" sx={{ mt: 0.5 }}>{intro}</Typography>}
          </Box>
          {actions && <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>{actions}</Box>}
        </Box>
        {children}
      </Box>
    </Box>
  );
}

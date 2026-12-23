import { useLayoutEffect, useRef } from "react";
import type { ReactNode } from "react";
import { Avatar, Box, ButtonBase, InputAdornment, Paper, TextField, Typography } from "@mui/material";
import { Search } from "@mui/icons-material";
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

/** Narrows the list below it, unlike the search at the top of the app, which goes to someone. */
export const SearchField = ({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) => (
  <TextField size="small" type="search" placeholder={label} value={value} onChange={(e) => onChange(e.target.value)} sx={{ flex: "1 1 160px", minWidth: 0, maxWidth: { sm: 310 } }}
    slotProps={{ htmlInput: { "aria-label": label, title: label, sx: { textOverflow: "ellipsis" } }, input: { startAdornment: <InputAdornment position="start"><Search fontSize="small" /></InputAdornment> } }} />
);

/** Too low for anything to stay put, such as a phone on its side or a page zoomed to 400%. Then the whole page scrolls. */
const LOW = "@media (max-height: 480px)";
const focusInside = { "&:focus-visible": { outline: "2px solid var(--mui-palette-primary-main)", outlineOffset: -2 } };

/**
 * The title, actions and tabs stay put and only what is below them scrolls.
 * A new `start` value (another tab) begins at the top again. With `fill` that part is as tall as the window, so a ScrollPaper in it scrolls while the filters above it stay.
 */
export function Page({ title, intro, actions, tabs, fill, start, children }: { title: string; intro?: ReactNode; actions?: ReactNode; tabs?: ReactNode; fill?: boolean; start?: string; children: ReactNode }) {
  const column = { width: "100%", maxWidth: 1240, mx: "auto", px: { xs: 2, md: 4 } };
  // Both parts leave room for a scrollbar, so they line up whether or not there is one.
  return (
    <Box className="unroll" sx={{ height: "100%", display: "flex", flexDirection: "column", overflow: "hidden", [LOW]: { display: "block", overflow: "auto" } }}>
      <Box sx={{ flexShrink: 0, overflow: "hidden", scrollbarGutter: "stable" }}>
        <Box sx={{ ...column, pt: { xs: 2, md: 3 }, pb: tabs ? 1 : { xs: 1, md: 1.5 } }}>
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: { xs: 1, md: 2 }, alignItems: "flex-start", justifyContent: "space-between" }}>
            <Box sx={{ maxWidth: 720 }}>
              <Typography variant="h5" component="h1" sx={{ fontWeight: 700 }}>{title}</Typography>
              {intro && <Typography color="textSecondary" sx={{ mt: 0.5, display: fill ? { xs: "none", sm: "block" } : undefined }}>{intro}</Typography>}
            </Box>
            {actions && <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>{actions}</Box>}
          </Box>
          {tabs}
        </Box>
      </Box>
      <Box key={start} className="unroll" {...(!fill && { tabIndex: 0, role: "region", "aria-label": title })}
        sx={{ flex: 1, minHeight: 0, overflow: "auto", scrollbarGutter: "stable", position: "relative", ...focusInside, [LOW]: { overflow: "visible" } }}>
        <Box className="unroll" sx={{ ...column, pt: 1, pb: { xs: 2, md: 3 }, ...(fill && { height: "100%", display: "flex", flexDirection: "column", gap: 2, "& > *": { flexShrink: 0 }, [LOW]: { height: "auto" } }) }}>{children}</Box>
      </Box>
    </Box>
  );
}

/**
 * A framed table or list that scrolls by itself inside a `fill` page, with `footer` always in sight below it.
 * It is only as tall as its rows need. `rows` keeps a long one from being squeezed to nothing: then the page scrolls too.
 * A new `start` value (another page, filter or order) goes back to the first row.
 */
export function ScrollPaper({ label, rows, top, footer, start, children }: { label: string; rows: number; top?: ReactNode; footer?: ReactNode; start?: string; children: ReactNode }) {
  const scroller = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { if (scroller.current) scroller.current.scrollTop = 0; }, [start]);
  return (
    <Paper variant="outlined" className="unroll" sx={{ display: "flex", flexDirection: "column", overflow: "hidden", container: "list / inline-size", "&&": rows > 4 ? { flexShrink: 1, minHeight: 260 } : { flexShrink: 0 } }}>
      {top}
      <Box ref={scroller} className="unroll" tabIndex={0} role="region" aria-label={label}
        sx={{
          flex: "0 1 auto", minHeight: 0, overflow: "auto", scrollPaddingTop: 48, position: "relative", ...focusInside,
          "&::-webkit-scrollbar": { width: 10, height: 10 }, "&::-webkit-scrollbar-thumb": { borderRadius: 5, border: "2px solid transparent", backgroundClip: "padding-box" },
          "& thead th": { position: "sticky", top: 0, zIndex: 2, bgcolor: "background.paper", fontWeight: 700, whiteSpace: "nowrap" },
          "& tbody tr:last-of-type td": { borderBottom: 0 },
        }}>
        {children}
      </Box>
      {footer && <Box sx={{ flexShrink: 0, borderTop: 1, borderColor: "divider" }}>{footer}</Box>}
    </Paper>
  );
}

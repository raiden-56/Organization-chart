import { createTheme, responsiveFontSizes } from "@mui/material/styles";

interface ChartColors { line: string; border: string; team: string; dots: string; bar: string; tint: string; tagNeutral: string; tagNeutralText: string; tagBlue: string; tagBlueText: string; tagAmber: string; tagAmberText: string; tagGreen: string; tagGreenText: string; tagRed: string; tagRedText: string; deptOwn: string }
declare module "@mui/material/styles" {
  interface Palette { chart: ChartColors }
  interface PaletteOptions { chart?: ChartColors }
}

/** Both sets were chosen by hand and checked for contrast; dark is not light turned upside down. */
const light: ChartColors = {
  line: "#a3afbc", border: "#c9d1da", team: "#eaf0f7", dots: "#d5dbe2", bar: "#1565c0", tint: "#eef4fc",
  tagNeutral: "#eceff3", tagNeutralText: "#3d4854", tagBlue: "#e2edfa", tagBlueText: "#0d47a1", tagAmber: "#fdf0d9", tagAmberText: "#7a4a00",
  tagGreen: "#e0f2e4", tagGreenText: "#1b5e20", tagRed: "#fde7e7", tagRedText: "#a31515", deptOwn: "100%",
};
const dark: ChartColors = {
  line: "#5d6a79", border: "#3b4653", team: "#223041", dots: "#2a333d", bar: "#5e9fe6", tint: "#1c2b3c",
  tagNeutral: "#2f3843", tagNeutralText: "#cdd5de", tagBlue: "#1d3a5c", tagBlueText: "#b9d6f7", tagAmber: "#4a3512", tagAmberText: "#f7d79b",
  tagGreen: "#1d3f26", tagGreenText: "#b3e0be", tagRed: "#512121", tagRedText: "#f8c1c1", deptOwn: "42%",
};

const theme = responsiveFontSizes(createTheme({
  cssVariables: { colorSchemeSelector: "data-theme" },
  colorSchemes: {
    light: {
      palette: {
        primary: { main: "#1565c0", light: "#1e88e5", dark: "#0d47a1" },
        secondary: { main: "#7b1fa2", light: "#ae52d4", dark: "#4a0072" },
        background: { default: "#f5f7fa", paper: "#ffffff" },
        text: { primary: "#212121", secondary: "#5a6066", disabled: "#6b7278" },
        info: { main: "#0277bd" },
        chart: light,
      },
    },
    dark: {
      palette: {
        primary: { main: "#7db4f0", light: "#a5cbf5", dark: "#5e9fe6", contrastText: "#0c1a29" },
        secondary: { main: "#ce93d8" },
        background: { default: "#12171d", paper: "#1a2129" },
        text: { primary: "#e6eaee", secondary: "#a9b3be", disabled: "#95a0ab" },
        divider: "#333d48",
        chart: dark,
      },
    },
  },
  typography: {
    fontFamily: '"Inter", "Roboto", "Helvetica", "Arial", sans-serif',
    h4: { fontWeight: 700 },
    h6: { fontWeight: 600 },
    subtitle2: { fontWeight: 500 },
  },
  shape: { borderRadius: 8 },
  components: {
    MuiButton: { defaultProps: { disableElevation: true }, styleOverrides: { root: { textTransform: "none", fontWeight: 600 } } },
    MuiOutlinedInput: { styleOverrides: { root: ({ theme: t }) => ({ backgroundColor: t.vars!.palette.background.paper }) } },
    // The lighter shade MUI lays over dark surfaces would make cards and inputs different greys.
    MuiPaper: { styleOverrides: { root: { backgroundImage: "none" } } },
    // Solid, so text underneath doesn't show through.
    MuiTooltip: { styleOverrides: { tooltip: { backgroundColor: "#37424e" } } },
    // MUI's own line is darker than the surface in dark mode.
    MuiTableCell: { styleOverrides: { root: ({ theme: t }) => ({ borderBottomColor: t.vars!.palette.divider }) } },
    MuiTab: { styleOverrides: { root: { textTransform: "none", fontWeight: 600 } } },
    MuiLink: { defaultProps: { underline: "hover" } },
  },
}));

export default theme;

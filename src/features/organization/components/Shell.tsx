import { useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle } from "@mui/material";
import type { Result } from "../types/org";

/** A form in a dialog. It stays open, with the reason, when saving doesn't work. */
export function Shell({ title, submit, danger, disabled, onClose, onSubmit, children }: {
  title: string; submit: string; danger?: boolean; disabled?: boolean; onClose: () => void; onSubmit: () => Promise<Result>; children: ReactNode;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const handle = async (e: FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (busy) return;
    setBusy(true);
    const result = await onSubmit();
    setBusy(false);
    if (result.ok) onClose();
    else setError(result.error);
  };
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="dialog-title">
      <form onSubmit={(e) => void handle(e)} noValidate>
        <DialogTitle id="dialog-title" sx={{ fontWeight: 700 }}>{title}</DialogTitle>
        <DialogContent sx={{ display: "grid", gap: 2, pt: "8px !important" }}>
          {children}
          {error && <Alert severity="error">{error}</Alert>}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="contained" color={danger ? "error" : "primary"} disabled={disabled || busy}>{submit}</Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

// In-app confirmation sheet (instead of window.confirm), rendered once by App.svelte.

interface Question {
  message: string;
  confirmLabel: string;
  destructive: boolean;
  resolve: (ok: boolean) => void;
}

class ConfirmState {
  current = $state<Question | null>(null);

  answer(ok: boolean): void {
    this.current?.resolve(ok);
    this.current = null;
  }
}

export const confirmState = new ConfirmState();

export function ask(message: string, confirmLabel: string, destructive = false): Promise<boolean> {
  confirmState.current?.resolve(false);
  return new Promise((resolve) => {
    confirmState.current = { message, confirmLabel, destructive, resolve };
  });
}

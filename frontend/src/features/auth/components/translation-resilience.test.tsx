import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import type { ReactNode } from "react";

import { deferred, underBrowserTranslation } from "@/test/dom-mutations";
import LoginPage from "./Login";
import ActivateAccountPage from "./ActivateAccountPage";
import { FirstLoginPasswordGate } from "./FirstLoginPasswordGate";

/**
 * Pantallas de auth bajo un traductor de navegador "en vivo". Todas tienen un
 * botón que alterna entre su texto y un estado "cargando": el patrón que rompió
 * el portal del cliente (removeChild). Cada flujo cubre éxito y error.
 */

const mocks = vi.hoisted(() => ({
  login: vi.fn(),
  activate: vi.fn(),
  changePassword: vi.fn(),
  activationInfo: vi.fn(),
}));

vi.mock("@/features/auth/hooks/use-auth", async () => {
  const { useMutation: useMut } = await import("@tanstack/react-query");
  return {
    useAuth: () => ({
      isAuthenticated: false,
      isBootstrapping: false,
      user: { name: "Ana García", must_change_password: true },
    }),
    useLogin: () => useMut({ mutationFn: mocks.login }),
    useActivateAccount: () => useMut({ mutationFn: mocks.activate }),
    useChangePassword: () => useMut({ mutationFn: mocks.changePassword }),
  };
});
vi.mock("@/features/auth/api/auth.api", () => ({
  authApi: { activationInfo: mocks.activationInfo },
}));
vi.mock("@/features/auth/api/revalidate", () => ({ revalidateUser: vi.fn() }));

function wrapper(initialEntry = "/") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>{children}</MemoryRouter>
    </QueryClientProvider>
  );
}

describe("auth screens under browser auto-translation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("Login", () => {
    const fill = () => {
      fireEvent.change(screen.getByPlaceholderText("nombre@empresa.com"), {
        target: { value: "ana@empresa.com" },
      });
      fireEvent.change(screen.getByPlaceholderText("••••••••"), {
        target: { value: "Clave12345" },
      });
    };

    it.each([
      ["succeeds", "resolve"],
      ["is rejected", "reject"],
    ] as const)("keeps working while the login request %s", async (_label, outcome) => {
      const d = deferred<unknown>();
      mocks.login.mockReturnValue(d.promise);
      const { container } = render(<LoginPage />, { wrapper: wrapper() });

      await underBrowserTranslation(container, async () => {
        fill();
        fireEvent.click(screen.getByRole("button", { name: /ingresar/i }));
        await waitFor(() => {
          expect(screen.getByRole("button", { name: /verificando/i })).toBeDisabled();
        });

        if (outcome === "resolve") {
          d.resolve({});
        } else {
          d.reject(new Error("Credenciales inválidas"));
        }
        // Vuelve al estado inicial (botón "Ingresar") sin que React se caiga.
        await waitFor(() => {
          expect(screen.getByRole("button", { name: /ingresar/i })).toBeEnabled();
        });
      });
    });
  });

  describe("ActivateAccountPage", () => {
    it.each([
      ["succeeds", "resolve"],
      ["is rejected", "reject"],
    ] as const)("keeps working while the activation %s", async (_label, outcome) => {
      mocks.activationInfo.mockResolvedValue({ name: "Ana García", email: "ana@empresa.com" });
      const d = deferred<unknown>();
      mocks.activate.mockReturnValue(d.promise);
      const { container } = render(<ActivateAccountPage />, {
        wrapper: wrapper("/activar?token=abc"),
      });

      await underBrowserTranslation(container, async () => {
        const first = await screen.findByPlaceholderText("Mínimo 8 caracteres, con un número");
        fireEvent.change(first, { target: { value: "Clave12345" } });
        fireEvent.change(document.getElementById("confirm-password")!, {
          target: { value: "Clave12345" },
        });
        fireEvent.click(screen.getByRole("button", { name: /activar cuenta/i }));
        await waitFor(() => {
          expect(mocks.activate).toHaveBeenCalled();
        });

        if (outcome === "resolve") {
          d.resolve({});
        } else {
          d.reject(new Error("Enlace caducado"));
        }
        await waitFor(() => {
          expect(screen.getByRole("button", { name: /activar cuenta/i })).toBeEnabled();
        });
      });
    });

    it("survives the loading → error transition for an invalid link", async () => {
      const d = deferred<unknown>();
      mocks.activationInfo.mockReturnValue(d.promise);
      const { container } = render(<ActivateAccountPage />, {
        wrapper: wrapper("/activar?token=malo"),
      });

      await underBrowserTranslation(container, async () => {
        expect(await screen.findByText(/comprobando el enlace/i)).toBeInTheDocument();
        d.reject(new Error("caducó"));
        expect(await screen.findByText(/no es válido o ya caducó|caducó/i)).toBeInTheDocument();
      });
    });
  });

  describe("FirstLoginPasswordGate", () => {
    it.each([
      ["succeeds", "resolve"],
      ["is rejected", "reject"],
    ] as const)("keeps working while the password change %s", async (_label, outcome) => {
      const d = deferred<unknown>();
      mocks.changePassword.mockReturnValue(d.promise);
      const { container } = render(<FirstLoginPasswordGate />, { wrapper: wrapper() });

      await underBrowserTranslation(container, async () => {
        fireEvent.change(screen.getByLabelText("Contraseña provisional"), {
          target: { value: "Temporal123" },
        });
        fireEvent.change(screen.getByLabelText("Nueva contraseña"), {
          target: { value: "Nueva12345" },
        });
        fireEvent.change(screen.getByLabelText("Confirmar contraseña"), {
          target: { value: "Nueva12345" },
        });
        fireEvent.click(screen.getByRole("button", { name: /guardar y entrar/i }));
        await waitFor(() => {
          expect(mocks.changePassword).toHaveBeenCalled();
        });

        if (outcome === "resolve") {
          d.resolve({});
          expect(await screen.findByText(/contraseña actualizada/i)).toBeInTheDocument();
        } else {
          d.reject(new Error("Contraseña provisional incorrecta"));
          await waitFor(() => {
            expect(screen.getByRole("button", { name: /guardar y entrar/i })).toBeEnabled();
          });
        }
      });
    });
  });
});

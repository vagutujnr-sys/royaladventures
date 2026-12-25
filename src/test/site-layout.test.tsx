import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SiteLayout } from "@/components/site-layout";

const { useRouterStateMock } = vi.hoisted(() => ({
  useRouterStateMock: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  useRouterState: useRouterStateMock,
}));

afterEach(() => {
  cleanup();
  document.getElementById("tawk-to-script")?.remove();
  delete window.Tawk_API;
  delete window.Tawk_LoadStart;
  vi.resetAllMocks();
});

describe("Site layout chat widget", () => {
  it("loads the Tawk.to script in the public site head", async () => {
    useRouterStateMock.mockReturnValue("/");

    render(
      <SiteLayout>
        <p>Page content</p>
      </SiteLayout>,
    );

    const script = await waitFor(() => {
      const element = document.getElementById("tawk-to-script");
      expect(element).not.toBeNull();
      return element as HTMLScriptElement;
    });

    expect(script.parentElement).toBe(document.head);
    expect(script.src).toBe("https://embed.tawk.to/686109cf3819e5190c8b7e22/1iutgsljg");
    expect(script.async).toBe(true);
    expect(script.charset).toBe("UTF-8");
    expect(script.crossOrigin).toBe("*");
    expect(window.Tawk_API).toEqual({});
    expect(window.Tawk_LoadStart).toBeInstanceOf(Date);
  });

  it("does not load the widget in the admin area", () => {
    useRouterStateMock.mockReturnValue("/admin");

    render(
      <SiteLayout>
        <p>Admin content</p>
      </SiteLayout>,
    );

    expect(document.getElementById("tawk-to-script")).toBeNull();
  });
});

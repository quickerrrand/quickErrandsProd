import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { WelcomeScreen } from "./welcome-screen";
describe("WelcomeScreen", () => {
  it("provides clear account and guest entry routes", () => {
    render(<WelcomeScreen />);
    expect(screen.getByRole("link", { name: /get started/i })).toHaveAttribute(
      "href",
      "/signup",
    );
    expect(
      screen.getByRole("link", { name: /explore as guest/i }),
    ).toHaveAttribute("href", "/home?guest=1");
    expect(screen.getAllByRole("link", { name: /log in/i })).toHaveLength(2);
  });
});

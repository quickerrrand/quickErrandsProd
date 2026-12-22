import axe from "axe-core";

/**
 * Runs axe-core on a rendered container and returns readable violations.
 * color-contrast needs real layout, which jsdom lacks; check it in a browser.
 */
export async function axeViolations(container: Element): Promise<string[]> {
  const results = await axe.run(container, {
    rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
  });
  return results.violations.map((violation) => `${violation.id}: ${violation.help} → ${violation.nodes.map((node) => node.target.join(" ")).join(" | ")}`);
}

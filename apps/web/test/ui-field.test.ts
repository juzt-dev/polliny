import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Field } from "@/components/ui/Field";

type FieldProps = Parameters<typeof Field>[0];

function render(props: Partial<FieldProps>, input: Record<string, unknown> = {}) {
  // The input goes in as createElement's third argument, so the props object has no `children` yet.
  const fieldProps = { id: "amount", label: "Amount", ...props } as FieldProps;
  return renderToStaticMarkup(
    createElement(Field, fieldProps, createElement("input", { id: "amount", className: "pl-input", ...input })),
  );
}

describe("Field", () => {
  it("leaves a bare input undescribed and valid", () => {
    const html = render({});
    expect(html).not.toContain("aria-describedby");
    expect(html).not.toContain("aria-invalid");
  });

  it("describes the input by unit, hint and error, and marks it invalid", () => {
    const html = render({ hint: "Wallet holds 5 USDC", error: "Too much.", suffix: "USDC" });
    expect(html).toContain('aria-describedby="amount-unit amount-hint amount-error"');
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('<span id="amount-unit" class="muted">USDC</span>');
    expect(html).toContain('<p id="amount-hint" class="pl-field__hint">');
    expect(html).toContain('<p id="amount-error" role="alert" class="pl-field__error">');
  });

  it("keeps the caller's aria-invalid and aria-describedby", () => {
    const html = render({ error: "Too much." }, { "aria-invalid": false, "aria-describedby": "note" });
    expect(html).toContain('aria-describedby="note amount-error"');
    expect(html).toContain('aria-invalid="false"');
  });
});

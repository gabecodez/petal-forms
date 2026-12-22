import { decodeForm, validateForm } from "./schema.js";
import { renderForm } from "./runner.js";

const container = document.querySelector("#public-form");
const id = new URL(location.href).searchParams.get("id");
try {
  let form;
  let submit;
  if (id) {
    if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/.test(id)) throw new Error();
    const endpoint = new URL(`../api/forms/${id}`, location.href);
    const response = await fetch(endpoint);
    if (!response.ok) throw new Error();
    form = validateForm(await response.json());
    submit = async answers => {
      const result = await fetch(new URL(`../api/forms/${id}/responses`, location.href), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers })
      });
      if (!result.ok) throw new Error("Your response could not be saved. Please try again.");
    };
  } else {
    form = decodeForm(location.hash.slice(1));
  }
  document.title = `${form.title} — Petal Forms`;
  document.querySelector("#form-name").textContent = id ? form.title : `${form.title} · Preview only`;
  renderForm(container, form, { submit, local: !submit });
} catch {
  container.textContent = "This form link is invalid or the form is unavailable.";
}


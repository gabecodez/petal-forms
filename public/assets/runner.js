import { validateAnswer } from "./schema.js";

export function element(tag, attributes = {}, content = "") {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  node.textContent = content;
  return node;
}

export function renderForm(container, form, { submit, restart = false, local = false } = {}) {
  let index = 0;
  let answers = form.questions.map(() => "");
  const prefix = container.id || "petal-form";

  function reset() {
    index = 0;
    answers = form.questions.map(() => "");
    draw(true);
  }

  function draw(focus = false) {
    const question = form.questions[index];
    const step = element("div", { class: "question" });
    const progressLine = element("div", { class: "progress-line" });
    progressLine.append(element("span", {}, `Question ${index + 1} of ${form.questions.length}`));
    const progress = element("progress", { value: index + 1, max: form.questions.length, "aria-label": "Form progress" });
    const heading = element("h2", { id: `${prefix}-heading`, tabindex: "-1" }, question.prompt);
    const fields = element("form", { class: "form-step", novalidate: "" });
    step.append(progressLine, progress, heading);
    if (!question.required) step.append(element("p", { class: "hint" }, "Optional"));

    if (question.type === "choice") {
      const options = element("div", { class: "form-step", role: "radiogroup", "aria-labelledby": heading.id, "aria-required": question.required });
      question.options.forEach((option, optionIndex) => {
        const label = element("label", { class: "option" });
        const input = element("input", { type: "radio", name: "answer", value: option });
        input.checked = answers[index] === option;
        label.append(input, element("span", { class: "option-key", "aria-hidden": "true" }, String.fromCharCode(65 + optionIndex)), element("span", {}, option));
        options.append(label);
      });
      fields.append(options);
    } else {
      const input = element(question.type === "textarea" ? "textarea" : "input", {
        name: "answer", "aria-labelledby": heading.id, "aria-required": question.required, maxlength: "5000",
        ...(question.type === "textarea" ? { rows: "4" } : { type: question.type })
      });
      if (question.type === "number") input.step = "any";
      input.value = answers[index];
      fields.append(input);
    }

    const error = element("div", { class: "question-error", role: "alert" });
    const actions = element("div", { class: "step-actions" });
    const last = index === form.questions.length - 1;
    const next = element("button", { type: "submit", class: "button small" }, last ? "Submit" : "Continue →");
    const back = element("button", { type: "button", class: "text-button" }, "Back");
    if (index) actions.append(back);
    actions.append(next);
    fields.append(error, actions);
    step.append(fields);
    container.replaceChildren(step);
    if (focus) heading.focus();

    const current = () => new FormData(fields).get("answer") ?? "";
    back.addEventListener("click", () => {
      answers[index] = current();
      index -= 1;
      draw(true);
    });
    fields.addEventListener("submit", async event => {
      event.preventDefault();
      if (next.disabled) return;
      try {
        if (fields.elements.answer.validity?.badInput) throw new Error("Enter a valid number.");
        answers[index] = validateAnswer(question, current());
        if (!last) {
          index += 1;
          draw(true);
          return;
        }
        next.disabled = true;
        back.disabled = true;
        await submit?.(answers);
        const completion = element("div", { class: "completion" });
        const message = element("h2", { tabindex: "-1" }, form.thanks);
        completion.append(message);
        if (local) completion.append(element("p", {}, "Your answers stayed in this browser and were not saved."));
        if (restart) {
          const again = element("button", { type: "button", class: "button small secondary" }, "Start again");
          again.addEventListener("click", reset);
          completion.append(again);
        }
        container.replaceChildren(completion);
        message.focus();
      } catch (failure) {
        error.textContent = failure.message;
        next.disabled = false;
        back.disabled = false;
      }
    });
  }

  draw();
}


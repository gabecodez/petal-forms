import { encodeForm, sample, types, validateForm } from "./schema.js";
import { element, renderForm } from "./runner.js";

const get = id => document.getElementById(id);
const storageKey = "petal-forms/draft-v1";
const status = get("builder-status");
const questionList = get("questions");
const api = new URL("../api/", location.href);
let draft = structuredClone(sample);
let hosted = false;
try {
  const saved = JSON.parse(localStorage.getItem(storageKey));
  if (saved && typeof saved.title === "string" && typeof saved.thanks === "string" &&
      Array.isArray(saved.questions) && saved.questions.every(q =>
        typeof q?.prompt === "string" && Object.hasOwn(types, q.type) && Array.isArray(q.options))) {
    draft = saved;
  }
} catch {
  status.textContent = "The saved draft could not be loaded.";
}

function remember() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(draft));
  } catch {
    status.textContent = "Browser storage is unavailable. Export JSON to keep a copy of your draft.";
  }
}

function refreshPreview() {
  const target = get("preview-form");
  try {
    renderForm(target, validateForm(draft), { local: true, restart: true });
  } catch (error) {
    target.replaceChildren(element("p", {}, error.message));
  }
}

function editField(labelText, input, onInput) {
  const label = element("label", { class: "field" }, labelText);
  label.append(input);
  input.addEventListener("input", () => {
    onInput(input.value);
    remember();
  });
  input.addEventListener("change", refreshPreview);
  return label;
}

function editQuestion(question, index) {
  const group = element("fieldset", { class: "edit-question" });
  const prompt = element("input", { maxlength: "240" });
  prompt.value = question.prompt;
  const select = element("select");
  for (const [value, label] of Object.entries(types)) select.append(element("option", { value }, label));
  select.value = question.type;
  const typeLabel = element("label", { class: "field" }, "Answer type");
  typeLabel.append(select);
  select.addEventListener("change", () => {
    question.type = select.value;
    if (question.type === "choice" && question.options.length < 2) question.options = ["Option 1", "Option 2"];
    redraw(index, "select");
  });
  group.append(element("legend", {}, `Question ${index + 1}`),
    editField("Prompt", prompt, value => { question.prompt = value; }), typeLabel);

  if (question.type === "choice") {
    const options = element("textarea", { rows: "3", maxlength: "1451" });
    options.value = question.options.join("\n");
    group.append(editField("Choices (one per line)", options, value => {
      question.options = value.split("\n").map(option => option.trim()).filter(Boolean);
    }));
  }

  const required = element("input", { type: "checkbox" });
  required.checked = question.required;
  const requiredLabel = element("label", { class: "field-check" });
  requiredLabel.append(required, "Required");
  required.addEventListener("change", () => {
    question.required = required.checked;
    remember();
    refreshPreview();
  });
  const controls = element("div", { class: "question-controls" });
  for (const [label, offset] of [["Move up", -1], ["Move down", 1]]) {
    const move = element("button", { type: "button", class: "text-button" }, label);
    const destination = index + offset;
    move.disabled = destination < 0 || destination >= draft.questions.length;
    move.addEventListener("click", () => {
      [draft.questions[index], draft.questions[destination]] = [draft.questions[destination], draft.questions[index]];
      redraw(destination);
    });
    controls.append(move);
  }
  const remove = element("button", { type: "button", class: "text-button" }, "Remove");
  remove.addEventListener("click", () => {
    draft.questions.splice(index, 1);
    redraw(Math.min(index, draft.questions.length - 1));
    if (!draft.questions.length) get("add-question").focus();
  });
  controls.append(remove);
  group.append(requiredLabel, controls);
  return group;
}

function drawEditor() {
  get("form-title").value = draft.title;
  get("form-thanks").value = draft.thanks;
  questionList.replaceChildren(...draft.questions.map(editQuestion));
  get("add-question").disabled = draft.questions.length >= 30;
  refreshPreview();
}

function redraw(focusIndex, selector = "input") {
  remember();
  drawEditor();
  questionList.children[focusIndex]?.querySelector(selector)?.focus();
}

for (const [id, key] of [["form-title", "title"], ["form-thanks", "thanks"]]) {
  get(id).addEventListener("input", event => {
    draft[key] = event.target.value;
    remember();
  });
  get(id).addEventListener("change", refreshPreview);
}
get("add-question").addEventListener("click", () => {
  draft.questions.push({ prompt: "", type: "text", required: true, options: [] });
  redraw(draft.questions.length - 1);
});
get("refresh").addEventListener("click", refreshPreview);

get("download").addEventListener("click", () => {
  try {
    const form = validateForm(draft);
    const url = URL.createObjectURL(new Blob([JSON.stringify(form, null, 2)], { type: "application/json" }));
    element("a", { href: url, download: "petal-form.json" }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status.textContent = "Form exported.";
  } catch (error) {
    status.textContent = error.message;
  }
});

get("import").addEventListener("change", async event => {
  try {
    const file = event.target.files[0];
    if (!file) return;
    if (file.size > 512 * 1024) throw new Error("Choose a form JSON file under 512 KB.");
    draft = validateForm(JSON.parse(await file.text()));
    remember();
    drawEditor();
    status.textContent = "Form imported.";
  } catch (error) {
    status.textContent = `Import failed. ${error.message}`;
  } finally {
    event.target.value = "";
  }
});

get("share").addEventListener("click", async event => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    const form = validateForm(draft);
    const link = new URL("../form/", location.href);
    if (hosted) {
      const response = await fetch(new URL("admin/forms", api), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form)
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Publishing failed.");
      link.searchParams.set("id", result.id);
      status.textContent = "Form published. Anyone with this link can respond.";
      await loadPublished(result.id);
    } else {
      const encoded = encodeForm(form);
      if (encoded.length > 40000) throw new Error("This form is too large for a preview link. Export it as JSON or self-host it.");
      link.hash = encoded;
      status.textContent = "Preview link created. Self-host Petal to collect responses.";
    }
    get("share-box").hidden = false;
    get("share-url").value = link.href;
    get("open-form").href = link.href;
  } catch (error) {
    status.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

get("copy").addEventListener("click", async () => {
  const input = get("share-url");
  try {
    await navigator.clipboard.writeText(input.value);
    status.textContent = "Link copied.";
  } catch {
    input.select();
    status.textContent = "Copy the selected link to share it.";
  }
});

async function loadPublished(selected) {
  const response = await fetch(new URL("admin/forms", api));
  if (!response.ok) return;
  const forms = await response.json();
  const select = get("published");
  select.replaceChildren(...forms.map(form =>
    element("option", { value: form.id }, `${form.title} · ${new Date(form.created).toLocaleString()}`)));
  if (selected) select.value = selected;
  get("responses").hidden = forms.length === 0;
  updateCsv();
}

function updateCsv() {
  get("csv").href = new URL(`admin/forms/${get("published").value}/responses.csv`, api);
}

get("published").addEventListener("change", updateCsv);
drawEditor();
get("editor").inert = false;
if (!location.hostname.endsWith(".github.io")) {
  try {
    const response = await fetch(new URL("mode", api));
    if (response.ok && (await response.json()).collection === true) {
      hosted = true;
      get("builder-mode").textContent = "Drafts are saved in this browser. Publish a form to collect responses.";
      get("share").textContent = "Publish form";
      await loadPublished();
    }
  } catch {
    status.textContent = "The response server is unavailable. You can still export your form or create a preview link.";
  }
}
get("builder-actions").inert = false;

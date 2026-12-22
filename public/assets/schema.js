export const types = {
  text: "Short text",
  textarea: "Long text",
  email: "Email",
  number: "Number",
  choice: "Multiple choice"
};

export const sample = {
  title: "Customer feedback",
  thanks: "Thanks for sharing your feedback!",
  questions: [
    { prompt: "How was your experience?", type: "choice", required: true,
      options: ["Loved it", "Pretty good", "Could be better"] },
    { prompt: "What mattered most to you?", type: "choice", required: true,
      options: ["Ease of use", "Design", "Something else"] },
    { prompt: "Anything else you’d like us to know?", type: "textarea", required: false, options: [] }
  ]
};

export function validateForm(value) {
  const title = readText(value?.title, 120, "Enter a form title of up to 120 characters.");
  const thanks = readText(value?.thanks, 240, "Enter a thank-you message of up to 240 characters.");
  if (!Array.isArray(value.questions) || !value.questions.length || value.questions.length > 30) {
    throw new Error("Add between 1 and 30 questions.");
  }
  const questions = value.questions.map((question, index) => {
    const label = `Question ${index + 1}`;
    const prompt = readText(question?.prompt, 240, `${label} needs a prompt of up to 240 characters.`);
    const { type, required } = question;
    if (!Object.hasOwn(types, type) || typeof required !== "boolean") {
      throw new Error(`${label} has invalid settings.`);
    }
    let options = [];
    if (type === "choice") {
      if (!Array.isArray(question.options) || question.options.length < 2 || question.options.length > 12) {
        throw new Error(`${label} needs between 2 and 12 choices.`);
      }
      options = question.options.map(option => readText(option, 120, `${label} has an invalid choice.`));
      if (new Set(options).size !== options.length) throw new Error(`${label} has duplicate choices.`);
    }
    return { prompt, type, required, options };
  });
  return { title, thanks, questions };
}

function readText(value, max, message) {
  if (typeof value !== "string" || !value.trim() || value.length > max) throw new Error(message);
  return value.trim();
}

export function validateAnswer(question, value) {
  if (typeof value !== "string") throw new Error("Enter a valid answer.");
  const answer = value.trim();
  if (!answer) {
    if (question.required) throw new Error("Please answer this question to continue.");
    return "";
  }
  if (answer.length > 5000) throw new Error("Use 5,000 characters or fewer.");
  if (question.type === "choice" && !question.options.includes(answer)) throw new Error("Choose one of the listed answers.");
  if (question.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(answer)) throw new Error("Enter a valid email address.");
  if (question.type === "number" && (!/^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(answer) || !Number.isFinite(Number(answer)))) {
    throw new Error("Enter a valid number.");
  }
  return answer;
}

export function encodeForm(form) {
  const bytes = new TextEncoder().encode(JSON.stringify(form));
  return btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(""))
    .replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function decodeForm(encoded) {
  if (!encoded || encoded.length > 40000 || !/^[\w-]+$/.test(encoded)) throw new Error("This form link is invalid.");
  const binary = atob(encoded.replaceAll("-", "+").replaceAll("_", "/"));
  return validateForm(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(binary, char => char.charCodeAt(0)))));
}


import { sample } from "./schema.js";
import { renderForm } from "./runner.js";

renderForm(document.querySelector("#demo-form"), sample, { restart: true, local: true });


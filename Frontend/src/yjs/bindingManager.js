import { MonacoBinding } from "y-monaco";
import { getAwareness } from "./awarenessManager";
export function createBinding(room, file, yText, editor) {
  const model = editor.getModel();
  if (!model) throw new Error("Monaco model is not ready");
  return new MonacoBinding(yText, model, new Set([editor]), getAwareness(room, file));
}

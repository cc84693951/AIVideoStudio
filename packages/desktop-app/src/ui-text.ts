import english from "./ui.en.json";
const englishLabels: Record<string, string> = english;
const chineseLabels:Record<string,string>=Object.fromEntries(Object.entries(englishLabels).map(([zh,en])=>[en.replace(/\s+/g," ").trim(),zh]));
function templateEntries(labels:Record<string,string>){return Object.entries(labels).filter(([key]) => /\{\d+\}/.test(key)).map(([key, translation]) => {
  const pieces = key.split(/(\{\d+\})/);
  const slots: string[] = [];
  const pattern = pieces.map(piece => {
    if (/^\{\d+\}$/.test(piece)) { slots.push(piece); return "([\\s\\S]*?)"; }
    return piece.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }).join("");
  return {expression: new RegExp("^" + pattern + "$"), translation, slots};
});}
const englishTemplates=templateEntries(englishLabels),chineseTemplates=templateEntries(chineseLabels);
export function uiText(text: string): string {
  let englishMode = false;
  try { englishMode = localStorage.getItem("studio-interface-preferences")?.split("|")[1] === "en"; } catch {}
  const labels=englishMode?englishLabels:chineseLabels,templates=englishMode?englishTemplates:chineseTemplates;
  const key = text.replace(/\s+/g, " ").trim();
  let translation = labels[key];
  if (translation === undefined) {
    for (const template of templates) {
      const match = template.expression.exec(key);
      if (match) { translation = template.translation.replace(/\{\d+\}/g, slot => match[template.slots.indexOf(slot) + 1] ?? slot); break; }
    }
  }
  if (translation === undefined) return text;
  return (text.match(/^\s+/)?.[0] ?? "") + translation + (text.match(/\s+$/)?.[0] ?? "");
}

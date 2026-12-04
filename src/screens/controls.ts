// Controllo segmentato (radio nascosti): direzione, Normale/Facile, Tema.
export function segmented(
  label: string,
  name: string,
  items: { value: string; label: string }[],
  current: string,
  onChange: (value: string) => void,
): HTMLElement {
  const group = document.createElement("div");
  group.className = "segmented";
  group.setAttribute("role", "radiogroup");
  group.setAttribute("aria-label", label);
  for (const item of items) {
    const option = document.createElement("label");
    option.className = "segmented__option";
    const input = document.createElement("input");
    input.type = "radio";
    input.name = name;
    input.value = item.value;
    input.checked = item.value === current;
    const text = document.createElement("span");
    text.textContent = item.label;
    option.append(input, text);
    group.append(option);
  }
  group.addEventListener("change", (event) => {
    onChange((event.target as HTMLInputElement).value);
  });
  return group;
}

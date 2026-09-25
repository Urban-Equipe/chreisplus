const select = document.querySelector("#start-kreis");
if (select instanceof HTMLSelectElement) {
  select.addEventListener("change", () => {
    const href = select.selectedOptions[0]?.dataset.href;
    if (href) {
      location.href = href;
    }
  });
}

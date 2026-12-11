export function printDocument(target) {
  const previousTarget = document.body.dataset.printTarget;
  const cleanup = () => {
    window.removeEventListener("afterprint", cleanup);
    if (previousTarget === undefined) delete document.body.dataset.printTarget;
    else document.body.dataset.printTarget = previousTarget;
  };

  document.body.dataset.printTarget = target;
  window.addEventListener("afterprint", cleanup, { once: true });
  try {
    window.print();
  } catch (error) {
    cleanup();
    throw error;
  }
}

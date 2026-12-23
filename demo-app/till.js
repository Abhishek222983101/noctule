// Corner Till: a one-screen till for a small grocer.
// The day's data lives in localStorage so it survives a reload; with nothing
// stored it starts from the same fixed stock every time.

const STORAGE_KEY = "corner-till:v1";

// The days before today sold a few things; their lines are fixed, so
// yesterday's list always says whose it is.
const YESTERDAY_SALES = [
  { time: "09:12", qty: 2, total: 3.25 },
  { time: "10:05", qty: 1, total: 1.85 },
  { time: "12:40", qty: 4, total: 8.6 },
];

const SALE_DAYS = ["Today", "Yesterday"];

const INITIAL_ITEMS = [
  { name: "Oat milk", stock: 12, price: 1.85 },
  { name: "Sourdough loaf", stock: 6, price: 2.4 },
  { name: "Free-range eggs", stock: 9, price: 3.15 },
  { name: "Cheddar cheese", stock: 4, price: 4.6 },
  { name: "Bramley apples", stock: 15, price: 0.8 },
  { name: "Dark chocolate", stock: 11, price: 1.95 },
  { name: "Sparkling water", stock: 20, price: 0.95 },
  { name: "Basmati rice", stock: 7, price: 2.25 },
];

function seedState() {
  return { items: structuredClone(INITIAL_ITEMS), basket: [], sales: [] };
}

function loadState() {
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
  } catch {
    saved = null;
  }
  if (saved && Array.isArray(saved.items) && Array.isArray(saved.basket) && Array.isArray(saved.sales)) {
    return saved;
  }
  return seedState();
}

let state = loadState();
// Which day's sales are open, or null when the list is closed.
let salesOpen = null;

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function money(amount) {
  return `£${amount.toFixed(2)}`;
}

function findItem(name) {
  return state.items.find((item) => item.name === name);
}

function basketLine(name) {
  return state.basket.find((line) => line.name === name);
}

function basketTotal() {
  return state.basket.reduce((sum, line) => sum + findItem(line.name).price * line.qty, 0);
}

function dayTotals() {
  return state.sales.reduce(
    (totals, sale) => ({ items: totals.items + sale.qty, taken: totals.taken + sale.total }),
    { items: 0, taken: 0 },
  );
}

function clockTime() {
  return new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function announce(message) {
  document.getElementById("status").textContent = message;
}

function controlKey(node) {
  return node.getAttribute("aria-label") ?? node.dataset.testid ?? "";
}

function rememberFocus() {
  const node = document.activeElement;
  if (!node || (node.tagName !== "BUTTON" && node.tagName !== "INPUT")) return null;
  if (node.id === "take-payment") return { area: "payment", name: "", id: "take-payment" };
  const row = node.closest("[data-testid='row']");
  if (row) {
    return { area: "item", name: row.querySelector(".item-name").textContent, id: controlKey(node) };
  }
  const line = node.closest("[data-testid='line']");
  if (line) {
    return { area: "line", name: line.querySelector(".line-name").textContent, id: controlKey(node) };
  }
  return null;
}

function usable(node) {
  return node && !node.disabled ? node : null;
}

function findRow(memory) {
  const rowSelector = memory.area === "item" ? "[data-testid='row']" : "[data-testid='line']";
  const nameSelector = memory.area === "item" ? ".item-name" : ".line-name";
  for (const row of document.querySelectorAll(rowSelector)) {
    if (row.querySelector(nameSelector).textContent === memory.name) return row;
  }
  return null;
}

function findControl(row, id) {
  if (!id) return null;
  return row.querySelector(`[aria-label="${id}"]`) ?? row.querySelector(`[data-testid="${id}"]`);
}

function focusFallback(memory) {
  const id = memory.area === "item" ? "items-heading" : "basket-heading";
  document.getElementById(id).focus();
}

function restoreFocus(memory) {
  if (!memory) return;
  let target = null;
  if (memory.area === "payment") {
    target = usable(document.getElementById("take-payment"));
  } else {
    const row = findRow(memory);
    if (row) target = usable(findControl(row, memory.id));
  }
  if (target) target.focus();
  else focusFallback(memory);
}

function addToBasket(name) {
  const item = findItem(name);
  if (!item || item.stock < 1) return;
  const line = basketLine(name);
  if (line) line.qty += 1;
  else state.basket.push({ name, qty: 1 });
  item.stock -= 1;
  const units = state.basket.reduce((sum, entry) => sum + entry.qty, 0);
  save();
  render(rememberFocus());
  announce(`${name} added. ${units} in basket.`);
}

function changeQty(name, step) {
  const item = findItem(name);
  const line = basketLine(name);
  if (!item || !line) return;
  if (step > 0) {
    if (item.stock < 1) return;
    line.qty += 1;
    item.stock -= 1;
  } else {
    line.qty -= 1;
    item.stock += 1;
    if (line.qty < 1) state.basket = state.basket.filter((entry) => entry.name !== name);
  }
  save();
  render(rememberFocus());
}

function removeLine(name) {
  const item = findItem(name);
  const line = basketLine(name);
  if (!item || !line) return;
  item.stock += line.qty;
  state.basket = state.basket.filter((entry) => entry.name !== name);
  save();
  render(rememberFocus());
}

function takePayment() {
  if (state.basket.length === 0) return;
  const total = basketTotal();
  const qty = state.basket.reduce((sum, line) => sum + line.qty, 0);
  state.sales.push({ time: clockTime(), qty, total });
  state.basket = [];
  save();
  render(rememberFocus());
  announce(`Payment of ${money(total)} taken.`);
}

function priceCell(item) {
  const cell = el("div", "item-price", money(item.price));
  cell.dataset.testid = "price";
  cell.addEventListener("click", () => openPriceInput(cell, item));
  return cell;
}

function openPriceInput(cell, item) {
  const input = document.createElement("input");
  input.type = "text";
  input.inputMode = "decimal";
  input.className = "price-input";
  input.value = item.price.toFixed(2);
  input.setAttribute("aria-label", `New price for ${item.name}`);
  const close = () => input.replaceWith(priceCell(item));
  const settle = () => document.getElementById("items-heading").focus();
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      const value = Number(input.value);
      if (Number.isFinite(value) && value > 0) {
        item.price = value;
        save();
        render(rememberFocus());
        announce(`Price of ${item.name} is now ${money(value)}.`);
      } else {
        close();
        settle();
      }
    } else if (event.key === "Escape") {
      close();
      settle();
    }
  });
  input.addEventListener("blur", close);
  cell.replaceWith(input);
  input.focus();
  input.select();
}

function qtyButton(label, text, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = text;
  button.setAttribute("aria-label", label);
  button.addEventListener("click", onClick);
  return button;
}

function crossSvg() {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 12 12");
  svg.setAttribute("width", "10");
  svg.setAttribute("height", "10");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", "M1 1 L11 11 M11 1 L1 11");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "1.5");
  svg.append(path);
  return svg;
}

function renderItemRow(item) {
  const row = el("li", "item-row");
  row.dataset.testid = "row";
  // The price is the row's last control in the tab order, so a later fix
  // that adds a control can never move an earlier one. The grid's order
  // keeps it between the stock and the button on screen.
  row.append(el("span", "item-name", item.name));
  row.append(el("span", "item-stock", `${item.stock} in stock`));
  const add = document.createElement("button");
  add.type = "button";
  add.className = "add-button";
  add.dataset.testid = "add";
  add.textContent = "Add";
  add.setAttribute("aria-label", `Add ${item.name} to basket`);
  add.disabled = item.stock < 1;
  add.addEventListener("click", () => addToBasket(item.name));
  row.append(add);
  row.append(priceCell(item));
  return row;
}

function renderBasketLine(line) {
  const item = findItem(line.name);
  const row = el("li", "basket-line");
  row.dataset.testid = "line";
  row.append(el("span", "line-name", line.name));
  const qtyBox = el("span", "line-qty");
  qtyBox.append(qtyButton(`Decrease ${line.name} quantity`, "-", () => changeQty(line.name, -1)));
  qtyBox.append(el("span", "line-count", String(line.qty)));
  const plus = qtyButton(`Increase ${line.name} quantity`, "+", () => changeQty(line.name, 1));
  plus.disabled = !item || item.stock < 1;
  qtyBox.append(plus);
  row.append(qtyBox);
  row.append(el("span", "line-total", money(item.price * line.qty)));
  const remove = el("span", "line-remove");
  remove.dataset.testid = "remove";
  remove.append(crossSvg());
  remove.addEventListener("click", () => removeLine(line.name));
  row.append(remove);
  return row;
}

function renderItems() {
  const list = document.getElementById("item-list");
  list.replaceChildren(...state.items.map(renderItemRow));
}

function renderBasket() {
  const list = document.getElementById("basket-lines");
  if (state.basket.length === 0) {
    list.replaceChildren(el("li", "basket-empty", "Basket is empty."));
  } else {
    list.replaceChildren(...state.basket.map(renderBasketLine));
  }
  document.getElementById("basket-total").textContent = money(basketTotal());
  document.getElementById("take-payment").disabled = state.basket.length === 0;
}

function toggleDay(name) {
  salesOpen = salesOpen === name ? null : name;
  renderDay();
}

function saleDayRow(name) {
  const row = el("li", "sale-day");
  row.dataset.testid = "row";
  row.append(el("span", "sale-day-name", name));
  // The same mouse-only control for every day: reachable by Tab, but only a
  // click listener, so Enter and Space open nothing.
  const open = el("div", "open-sales", `Open ${name.toLowerCase()}'s sales`);
  open.dataset.testid = "open-sales";
  open.tabIndex = 0;
  open.setAttribute("role", "button");
  open.addEventListener("click", () => toggleDay(name));
  row.append(open);
  return row;
}

function renderSaleDays() {
  document.getElementById("sale-days").replaceChildren(...SALE_DAYS.map(saleDayRow));
}

function salesOfDay(name) {
  return name === "Yesterday" ? YESTERDAY_SALES : state.sales;
}

function renderDay() {
  const totals = dayTotals();
  document.getElementById("items-sold").textContent = String(totals.items);
  document.getElementById("money-taken").textContent = money(totals.taken);
  renderSaleDays();
  const list = document.getElementById("sales-lines");
  document.getElementById("sales-panel").hidden = salesOpen === null;
  if (salesOpen === null) {
    list.replaceChildren();
    return;
  }
  document.getElementById("sales-heading").textContent = `${salesOpen}'s sales`;
  const sales = salesOfDay(salesOpen);
  if (sales.length === 0) {
    list.replaceChildren(el("li", "sale-line", `No sales yet ${salesOpen.toLowerCase()}.`));
  } else {
    list.replaceChildren(
      ...sales.map((sale) =>
        el(
          "li",
          "sale-line",
          `${sale.time} · ${sale.qty} ${sale.qty === 1 ? "item" : "items"} · ${money(sale.total)}`,
        ),
      ),
    );
  }
}

function render(memory) {
  renderItems();
  renderBasket();
  renderDay();
  restoreFocus(memory);
}

document.getElementById("today").textContent = new Date().toLocaleDateString("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

document.getElementById("reset").addEventListener("click", () => {
  localStorage.removeItem(STORAGE_KEY);
  state = seedState();
  salesOpen = null;
  render();
});

document.getElementById("take-payment").addEventListener("click", takePayment);

render();

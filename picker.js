function normalizePickerQuery(value) {
  return value.trim().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('臺', '台').toLowerCase();
}

function matchPickerLabels(options, query) {
  if (!query) return options;
  const matches = options.filter(({ label }) => normalizePickerQuery(label).includes(query));
  return matches.sort((a, b) => Number(normalizePickerQuery(b.label) === query) - Number(normalizePickerQuery(a.label) === query));
}

function createSuggestionPicker(selector, getLabel, getMatches, onSelect, { clearSelector, onToggle } = {}) {
  const input = document.querySelector(selector);
  const group = input.closest('.suggestion-picker');
  const popup = group.querySelector('.picker-suggestions');
  const list = group.querySelector('[role="listbox"]');
  const status = group.querySelector('[role="status"]');
  const clear = clearSelector ? group.querySelector(clearSelector) : null;
  let activeIndex = -1;
  let editing = false;

  function setActive(index) {
    list.children[activeIndex]?.setAttribute('aria-selected', 'false');
    const option = list.children[index];
    activeIndex = option ? index : -1;
    if (option) {
      option.setAttribute('aria-selected', 'true');
      input.setAttribute('aria-activedescendant', option.id);
    } else input.removeAttribute('aria-activedescendant');
  }

  function show() {
    const query = editing ? normalizePickerQuery(input.value) : '';
    const { options, message } = getMatches(query);
    const wasClosed = popup.hidden;
    popup.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    if (wasClosed) onToggle?.();
    list.replaceChildren(...options.map(({ value, label }, index) => {
      const option = document.createElement('li');
      option.id = `${list.id}-${index}`;
      option.dataset.value = value;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false');
      option.textContent = label;
      return option;
    }));
    list.scrollTop = 0;
    activeIndex = -1;
    setActive(query && options.length ? 0 : -1);
    status.textContent = message;
    if (clear) clear.hidden = !input.value && !getLabel();
  }

  function refresh() {
    if (!popup.hidden) {
      show();
      return;
    }
    input.value = getLabel();
    if (clear) clear.hidden = !input.value;
  }

  function close() {
    if (popup.hidden) return;
    popup.hidden = true;
    editing = false;
    input.setAttribute('aria-expanded', 'false');
    setActive(-1);
    refresh();
    onToggle?.();
  }

  function open() {
    input.select();
    show();
  }

  function choose(value) {
    close();
    onSelect(value);
  }

  input.addEventListener('focus', open);
  input.addEventListener('click', () => {
    if (popup.hidden) open();
  });
  input.addEventListener('input', () => {
    editing = true;
    show();
  });
  input.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'Escape' && !popup.hidden) {
      event.preventDefault();
      close();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (popup.hidden) show();
      const offset = event.key === 'ArrowDown' ? 1 : -1;
      setActive(Math.max(0, Math.min(list.children.length - 1, activeIndex + offset)));
      list.children[activeIndex]?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter' && !popup.hidden && activeIndex >= 0) {
      event.preventDefault();
      choose(list.children[activeIndex].dataset.value);
    }
  });
  list.addEventListener('mousedown', event => {
    if (event.target.closest('[role="option"]')) event.preventDefault();
  });
  list.addEventListener('click', event => {
    const option = event.target.closest('[role="option"]');
    if (option) choose(option.dataset.value);
  });
  group.addEventListener('focusout', event => {
    if (!group.contains(event.relatedTarget)) close();
  });
  document.addEventListener('pointerdown', event => {
    if (!group.contains(event.target)) close();
  });
  clear?.addEventListener('click', () => {
    choose('');
    input.focus();
  });
  return { close, refresh, enable() { input.disabled = false; refresh(); } };
}

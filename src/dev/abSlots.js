// Snapshots contain the same nested data as export JSON, plus slider positions.
// A null position means the raw values own that group.
export function snapshot(config, feel) {
  return { config: JSON.parse(JSON.stringify(config)), feel: { ...feel } };
}

export function createSlots(capture, restore, saved) {
  const slots = saved ?? { active: 'A', A: capture(), B: capture() };
  return {
    get active() { return slots.active; },
    copy(slot) { slots[slot] = capture(); },
    switchTo(slot) {
      if (slot === slots.active) return;
      slots[slots.active] = capture();
      slots.active = slot;
      restore(slots[slot]);
    },
    save() {
      slots[slots.active] = capture();
      return slots;
    },
  };
}

const prefix = 'hesination.dev.preset.';

export function savePreset(name, data) {
  localStorage.setItem(prefix + name, JSON.stringify(data));
}

export function loadPreset(name) {
  const data = JSON.parse(localStorage.getItem(prefix + name));
  if (!data?.config || !data.feel) throw new Error('Missing preset');
  return data;
}

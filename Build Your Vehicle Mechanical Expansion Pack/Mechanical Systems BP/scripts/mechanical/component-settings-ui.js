import { CustomForm, ObservableBoolean, ObservableNumber } from "@minecraft/server-ui";

const SETTINGS = Object.freeze({
  "mechanical_systems:power_source": {
    title: "Power Source - Settings",
    description: "§7Set the abstract power output supplied to connected machines.",
    fields: [{ key: "output", label: "Power output", min: 0, max: 200, step: 5, initial: 100, suffix: " game units" }]
  },
  "mechanical_systems:rotary_motor": {
    title: "Rotary Motor - Settings",
    description: "§7Adjust the motor's target speed and rated torque.",
    fields: [
      { key: "ratedSpeed", label: "Target speed", min: 1, max: 30, step: 1, initial: 10, suffix: " game units" },
      { key: "ratedTorque", label: "Rated torque", min: 5, max: 40, step: 1, initial: 20, suffix: " game units" }
    ]
  },
  "mechanical_systems:rotary_device": {
    title: "Rotary Device - Settings",
    description: "§7Set how much abstract torque this device requires from its motor.",
    fields: [{ key: "loadTorque", label: "Load torque", min: 0, max: 40, step: 1, initial: 8, suffix: " game units" }]
  },
  "mechanical_systems:control_console": {
    title: "Control Console - Settings",
    description: "§7Enable or disable the command sent to an adjacent rotary motor.",
    toggle: { key: "enabled", label: "Send activation command", initial: true }
  }
});

/**
 * Opens the familiar Build Your Vehicle custom-form layout.
 * Settings are saved as the player changes the controls.
 */
export function openComponentSettings(player, record, store) {
  const definition = SETTINGS[record.typeId];
  if (!definition) {
    player.sendMessage("[Mechanical Systems] This component has no configurable settings.");
    return;
  }

  try {
    const config = store.getConfig(record.configId ?? record.instanceId);
    const form = new CustomForm(player, `§l§9${definition.title}`);
    const section = { visible: new ObservableBoolean(true) };

    form.spacer(section);
    form.label(definition.description, section);
    form.spacer(section);
    form.divider(section);
    form.header("Settings", section);
    form.spacer(section);

    for (const field of definition.fields ?? []) {
      const value = new ObservableNumber(
        clamp(config[field.key] ?? field.initial, field.min, field.max),
        { clientWritable: true }
      );
      let previous = value.getData();
      value.subscribe(() => {
        const next = Math.round(Number(value.getData()) / field.step) * field.step;
        if (next === previous) return;
        previous = next;
        saveSetting(player, store, record.configId ?? record.instanceId, { [field.key]: next });
      });
      form.slider(
        `${field.label} §8(${config[field.key] ?? field.initial}${field.suffix})`,
        value,
        field.min,
        field.max,
        { step: field.step }
      );
      form.spacer(section);
    }

    if (definition.toggle) {
      const field = definition.toggle;
      const value = new ObservableBoolean(config[field.key] ?? field.initial, { clientWritable: true });
      let previous = value.getData();
      value.subscribe(() => {
        const next = Boolean(value.getData());
        if (next === previous) return;
        previous = next;
        saveSetting(player, store, record.instanceId, { [field.key]: next });
      });
      form.toggle(field.label, value, section);
      form.spacer(section);
    }

    form.divider(section);
    form.button("Close", () => {
      try { form.close(); } catch {}
    }, section);
    form.show().catch((error) => {
      player.sendMessage(`[Mechanical Systems] Could not open settings: ${error.message}`);
    });
  } catch (error) {
    player.sendMessage(`[Mechanical Systems] Settings error: ${error.message}`);
  }
}

function saveSetting(player, store, instanceId, patch) {
  try {
    store.updateConfig(instanceId, patch);
  } catch (error) {
    player.sendMessage(`[Mechanical Systems] Could not save setting: ${error.message}`);
  }
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, Number(value)));
}

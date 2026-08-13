import { useState, type FormEvent } from "react";
import { MOCK_SETTINGS } from "@/data";
import { useTheme } from "@/context/ThemeContext";

export function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const [form, setForm] = useState(MOCK_SETTINGS);
  const [saved, setSaved] = useState(false);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2000);
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="page-title">Settings</h1>
        <p className="page-subtitle">Organization preferences. Changes are local mock state only.</p>
      </header>

      <form onSubmit={onSubmit} className="grid gap-6 lg:grid-cols-2">
        <section className="panel panel-dark-shadow space-y-4 p-5">
          <h2 className="font-display text-sm font-semibold text-ink">Organization</h2>
          <label className="block text-sm">
            <span className="mb-1.5 block text-ink-muted">Organization name</span>
            <input
              className="input-field"
              value={form.organization}
              onChange={(e) => setForm((f) => ({ ...f, organization: e.target.value }))}
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1.5 block text-ink-muted">Timezone</span>
            <input
              className="input-field"
              value={form.timezone}
              onChange={(e) => setForm((f) => ({ ...f, timezone: e.target.value }))}
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1.5 block text-ink-muted">Default environment</span>
            <select
              className="input-field"
              value={form.defaultEnvironment}
              onChange={(e) => setForm((f) => ({ ...f, defaultEnvironment: e.target.value }))}
            >
              <option value="development">development</option>
              <option value="staging">staging</option>
              <option value="production">production</option>
            </select>
          </label>
        </section>

        <section className="panel panel-dark-shadow space-y-4 p-5">
          <h2 className="font-display text-sm font-semibold text-ink">Automation & alerts</h2>
          <Toggle
            label="Email notifications"
            checked={form.notificationsEmail}
            onChange={(v) => setForm((f) => ({ ...f, notificationsEmail: v }))}
          />
          <Toggle
            label="Slack notifications"
            checked={form.notificationsSlack}
            onChange={(v) => setForm((f) => ({ ...f, notificationsSlack: v }))}
          />
          <Toggle
            label="Enable automatic self-healing"
            checked={form.autoHealEnabled}
            onChange={(v) => setForm((f) => ({ ...f, autoHealEnabled: v }))}
          />
          <label className="block text-sm">
            <span className="mb-1.5 block text-ink-muted">
              Risk threshold for auto-heal ({form.riskThreshold})
            </span>
            <input
              type="range"
              min={40}
              max={95}
              value={form.riskThreshold}
              onChange={(e) =>
                setForm((f) => ({ ...f, riskThreshold: Number(e.target.value) }))
              }
              className="w-full accent-brand"
            />
          </label>
        </section>

        <section className="panel panel-dark-shadow space-y-4 p-5 lg:col-span-2">
          <h2 className="font-display text-sm font-semibold text-ink">Appearance</h2>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Theme">
            <button
              type="button"
              className={theme === "light" ? "btn-primary" : "btn-secondary"}
              onClick={() => setTheme("light")}
            >
              Light
            </button>
            <button
              type="button"
              className={theme === "dark" ? "btn-primary" : "btn-secondary"}
              onClick={() => setTheme("dark")}
            >
              Dark
            </button>
          </div>
        </section>

        <div className="flex items-center gap-3 lg:col-span-2">
          <button type="submit" className="btn-primary">
            Save settings
          </button>
          {saved ? (
            <p className="text-sm text-success" role="status">
              Saved locally (mock).
            </p>
          ) : null}
        </div>
      </form>
    </div>
  );
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-line px-3 py-3">
      <span className="text-sm text-ink">{label}</span>
      <input
        type="checkbox"
        className="h-4 w-4 accent-brand"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}

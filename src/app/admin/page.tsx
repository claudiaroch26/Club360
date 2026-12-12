"use client";

import { useState } from "react";

export default function AdminPage() {
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState("");

  async function run(path: string) {
    setBusy(true);
    setOutput("Working...");
    try {
      const res = await fetch(path, { method: "POST", headers: { "x-admin-token": token } });
      const data = await res.json();
      setOutput(JSON.stringify(data, null, 2));
    } catch (e) {
      setOutput(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-3xl px-6 py-16">
      <p className="text-sm font-semibold uppercase tracking-[0.3em] text-tiger">Madrid Tigers</p>
      <h1 className="mt-2 text-4xl font-black">
        CLUB<span className="text-tiger">360</span> admin
      </h1>
      <p className="mt-3 text-steel">
        Data tools. They need the admin token, so only the project owner can run them.
      </p>

      <label className="mt-10 block text-sm font-semibold" htmlFor="token">
        Admin token
      </label>
      <input
        id="token"
        type="password"
        value={token}
        onChange={(e) => setToken(e.target.value)}
        className="mt-2 w-full rounded border border-steel bg-transparent px-3 py-2 text-white outline-none focus:border-tiger"
        autoComplete="off"
      />

      <div className="mt-6 flex gap-3">
        <button
          onClick={() => run("/api/admin/seed")}
          disabled={busy || !token}
          className="rounded bg-tiger px-5 py-2 font-bold text-ink disabled:opacity-40"
        >
          Load synthetic data
        </button>
      </div>

      {output && (
        <pre className="mt-8 max-h-[28rem] overflow-auto rounded border border-steel p-4 text-xs text-white">
          {output}
        </pre>
      )}
    </main>
  );
}
